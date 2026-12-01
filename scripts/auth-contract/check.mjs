import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const corpus = JSON.parse(readFileSync(process.argv[2], 'utf8'));
assert.equal(corpus.format_version, 1);
delete corpus.format_version;

const [unicodeVersion, ...folds] = readFileSync(0, 'utf8').trimEnd().split('\n');
assert.ok(unicodeVersion && folds.length, 'Reference case-fold table unavailable');
const fold = new Map(folds.map((line) => {
  const [point, utf16] = line.split('\t');
  return [String.fromCodePoint(parseInt(point, 16)),
    String.fromCharCode(...utf16.match(/.{4}/g).map((unit) => parseInt(unit, 16)))];
}));

const trim = (value) => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
const atom = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+";
const label = '[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?';
const address = new RegExp(`^${atom}(?:\\.${atom})*@${label}(?:\\.${label})+$(?![\\s\\S])`);
const accept = (outcome, value) => ({ outcome, value });

function validate(section, input, confirmation) {
  switch (section) {
    case 'username':
      return [...trim(input)].map((character) => fold.get(character) ?? character).join('') || null;
    case 'recovery_email': {
      const email = trim(input);
      return email.length <= 254 && address.test(email) ? email.toLowerCase() : null;
    }
    case 'legacy_password':
      return input ? accept('accept_unchanged', input) : { outcome: 'required' };
    case 'reset_password': {
      if (!input.isWellFormed() || !confirmation.isWellFormed()) return { outcome: 'invalid_unicode' };
      const length = [...input].length;
      if (length < 8) return { outcome: 'too_short' };
      if (length > 128) return { outcome: 'too_long' };
      if ([...input].every((character) => /\p{Nd}/u.test(character))) {
        return { outcome: 'all_decimal_digits' };
      }
      if ([...input].every((character) => /\p{White_Space}/u.test(character))) return { outcome: 'all_whitespace' };
      if (input !== confirmation) return { outcome: 'confirmation_mismatch' };
      return accept('accept', input);
    }
    default:
      throw new Error(`Unknown corpus section ${section}`);
  }
}

let count = 0;
for (const [section, cases] of Object.entries(corpus)) {
  assert.ok(cases.length, section);
  for (const vector of cases) {
    const result = validate(section, vector.input, vector.confirmation ?? vector.input);
    let expected = vector.key;
    if (Object.hasOwn(vector, 'expected')) {
      expected = { outcome: vector.expected };
      if (['accept', 'accept_unchanged'].includes(vector.expected)) expected.value = vector.input;
    }
    assert.deepEqual(result, expected, `${section} case ${count + 1}`);
    count += 1;
  }
}
console.log(`PASS: ${count} cases (Node ${process.version}, native Unicode ${process.versions.unicode}, reference folds Unicode ${unicodeVersion})`);
