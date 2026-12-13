import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import corpus from '../../docs/api/authentication-validation.json';
import {
  maskRecoveryEmail,
  validateLegacyPassword,
  validateRecoveryEmail,
  validateResetPassword,
  validateUsername,
} from '../../src/auth/validation.js';

const unicodeRows = readFileSync(
  'scripts/auth-contract/unicode-15.1.0.tsv',
  'utf8',
).split('\n');
const caseFolds = new Map(
  unicodeRows
    .filter((row) => row.startsWith('F\t'))
    .map((row) => {
      const [, point, mapping] = row.split('\t');
      return [
        String.fromCodePoint(Number.parseInt(point, 16)),
        String.fromCodePoint(
          ...mapping.split(' ').map((value) => Number.parseInt(value, 16)),
        ),
      ];
    }),
);

// See specs/002-authentication/data-model.md, Shared rules and test vectors.
describe('Account.username and Account.canonical username key', () => {
  it.each(corpus.username)(
    'validates the submitted spelling for $input',
    ({ input, key }) => {
      const username = validateUsername(input);
      if (key === null) {
        expect(username).toBeNull();
        return;
      }

      const expectedSpelling = input === '\u00A0IRINA\u0085' ? 'IRINA' : input;
      expect(username).toBe(expectedSpelling);
      // Test-only reference for backend case equivalence.
      expect(
        Array.from(username, (char) => caseFolds.get(char) ?? char).join(''),
      ).toBe(key);
    },
  );

  it('trims each pinned White_Space range and preserves excluded characters', () => {
    for (const row of unicodeRows.filter((line) => line.startsWith('W\t'))) {
      const [, range] = row.split('\t');
      const [first, last = first] = range
        .split('-')
        .map((point) => Number.parseInt(point, 16));
      for (let point = first; point <= last; point++) {
        const space = String.fromCodePoint(point);
        expect(validateUsername(`${space}Ira${space}`)).toBe('Ira');
      }
    }
    expect(validateUsername('\uFEFFIra\u200B')).toBe('\uFEFFIra\u200B');
    expect(validateUsername('')).toBeNull();
  });
});

describe('Login input.exact legacy password', () => {
  it.each(corpus.legacy_password)(
    'checks the corpus outcome $expected',
    ({ input, expected }) => {
      expect(validateLegacyPassword(input)).toBe(
        expected === 'accept_unchanged' ? input : null,
      );
    },
  );

  it('preserves case, spelling and surrounding spaces', () => {
    expect(validateLegacyPassword('  PaSSe\u0301\u00A0 ')).toBe(
      '  PaSSe\u0301\u00A0 ',
    );
    expect(validateLegacyPassword('123')).toBe('123');
  });
});

describe('Recovery admission.validated submitted address and canonical throttle key', () => {
  it.each(
    corpus.recovery_email.map((vector, index) => ({
      ...vector,
      caseNumber: index + 1,
    })),
  )('checks recovery syntax corpus case $caseNumber', ({ input, key }) => {
    const email = validateRecoveryEmail(input);
    if (key === null) {
      expect(email).toBeNull();
      expect(maskRecoveryEmail(input)).toBeNull();
      return;
    }

    const expectedSpelling =
      input === '\u0085Person.Tag+Alias@Example.test\u00A0'
        ? 'Person.Tag+Alias@Example.test'
        : input;
    expect(email).toBe(expectedSpelling);
    expect(email.toLowerCase()).toBe(key);
  });

  it.each([
    '',
    'a@example',
    'a@a.-example.test',
    'a@a.example-.test',
    'a@x.Xn--example.test',
    `a@${'x'.repeat(64)}.test`,
    'a@example.test\u200B',
    '\uFEFFa@example.test',
  ])('rejects an invalid recovery address %j', (input) =>
    expect(validateRecoveryEmail(input)).toBeNull(),
  );
});

describe('Account.verified recovery email and local confirmation', () => {
  it.each(corpus.recovery_mask)(
    'masks $input deterministically',
    ({ input, key }) => {
      expect(maskRecoveryEmail(input)).toBe(key);
    },
  );

  it.each([
    ['known', ' Known.Fixture@Example.TEST ', 'k•••@example.test'],
    ['unknown', ' Unknown.Fixture@Example.TEST ', 'u•••@example.test'],
  ])(
    'applies the same submitted-address rule to a %s fixture',
    (_account, input, mask) => {
      expect(maskRecoveryEmail(input)).toBe(mask);
    },
  );
});

// See specs/002-authentication/data-model.md, Password change.exact new password
// and Password change.exact confirmation.
describe('Password change', () => {
  it.each(corpus.reset_password)(
    'checks the shared reset corpus outcome $expected',
    ({ input, confirmation = input, expected }) => {
      expect(validateResetPassword(input, confirmation)).toEqual(
        expected === 'accept'
          ? { outcome: expected, value: input }
          : { outcome: expected },
      );
    },
  );

  it('rejects every pinned decimal digit and whitespace code point in an otherwise homogeneous password', () => {
    for (const row of unicodeRows.filter((line) => /^[NW]\t/.test(line))) {
      const [kind, range] = row.split('\t');
      const [first, last = first] = range
        .split('-')
        .map((point) => Number.parseInt(point, 16));
      const outcome = kind === 'N' ? 'all_decimal_digits' : 'all_whitespace';
      for (let point = first; point <= last; point++) {
        const input = String.fromCodePoint(point).repeat(8);
        expect(validateResetPassword(input, input)).toEqual({
          outcome: /[\r\n]/u.test(input) ? 'invalid_format' : outcome,
        });
      }
    }
  });

  it.each([0xfeff, 0x200b, 0x10d40, 0x00b2])(
    'preserves repeated characters outside the pinned categories (%i)',
    (point) => {
      const input = String.fromCodePoint(point).repeat(8);
      expect(validateResetPassword(input, input)).toEqual({
        outcome: 'accept',
        value: input,
      });
    },
  );

  it('requires confirmation even for a valid new password', () => {
    expect(validateResetPassword('a👍b c!dé', '')).toEqual({
      outcome: 'confirmation_mismatch',
    });
  });
});
