import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const corpus = JSON.parse(readFileSync(process.argv[2], 'utf8'));
assert.equal(corpus.format_version, 1);
delete corpus.format_version;

const data = readFileSync(new URL('./unicode-15.1.0.tsv', import.meta.url), 'utf8')
  .split('\n').filter((line) => line && !line.startsWith('#'));
const [unicodeVersion, ...rows] = data;
assert.equal(unicodeVersion, '15.1.0');
const fold = new Map();
const whitespace = new Set();
const decimalDigits = new Set();
for (const row of rows) {
  const [kind, value, mapping] = row.split('\t');
  if (kind === 'F') {
    fold.set(parseInt(value, 16), String.fromCodePoint(...mapping.split(' ').map((point) => parseInt(point, 16))));
  } else {
    assert.ok(kind === 'W' || kind === 'N');
    const [first, last = first] = value.split('-').map((point) => parseInt(point, 16));
    const category = kind === 'W' ? whitespace : decimalDigits;
    for (let point = first; point <= last; point++) category.add(point);
  }
}
assert.ok(fold.size && whitespace.size && decimalDigits.size);

const trim = (value) => {
  let start = 0;
  let end = value.length;
  // All Unicode 15.1 White_Space code points are in the BMP.
  while (start < end && whitespace.has(value.charCodeAt(start))) start++;
  while (end > start && whitespace.has(value.charCodeAt(end - 1))) end--;
  return value.slice(start, end);
};
const atom = "[a-zA-Z0-9!#$%&'*+/=?^_`{|}~-]+";
const label = '(?![xX][nN]--)[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?';
const domain = `${label}(?:\\.${label})+`;
const address = new RegExp(`^${atom}(?:\\.${atom})*@${domain}$(?![\\s\\S])`);
const hint = new RegExp(`^(?:[a-z0-9])?•••@${domain}$(?![\\s\\S])`);
const accept = (outcome, value) => ({ outcome, value });

function recoveryEmail(input) {
  const email = trim(input);
  return email.length <= 254 && email.indexOf('@') <= 64 && address.test(email)
    ? email.toLowerCase()
    : null;
}

function validate(section, input, confirmation) {
  switch (section) {
    case 'username': {
      const username = trim(input);
      return username.includes('@')
        ? null
        : [...username].map((character) => fold.get(character.codePointAt(0)) ?? character).join('') || null;
    }
    case 'recovery_email':
      return recoveryEmail(input);
    case 'recovery_mask': {
      const email = recoveryEmail(input);
      if (!email) return null;
      const [local, host] = email.split('@');
      const first = local.length >= 2 && /^[a-z0-9]/.test(local) ? local[0] : '';
      return `${first}•••@${host}`;
    }
    case 'account_hint':
      return hint.test(input) && input.length - input.indexOf('@') - 1 <= 252 && input === input.toLowerCase() ? input : null;
    case 'recovery_token': {
      if (!/^[A-Za-z0-9_-]{43}$(?![\s\S])/.test(input)) return null;
      const bytes = Buffer.from(input, 'base64url');
      return bytes.length === 32 && bytes.toString('base64url') === input ? input : null;
    }
    case 'legacy_password':
      return input ? accept('accept_unchanged', input) : { outcome: 'required' };
    case 'reset_password': {
      if (!input.isWellFormed() || !confirmation.isWellFormed()) return { outcome: 'invalid_unicode' };
      const points = [...input].map((character) => character.codePointAt(0));
      if (points.length < 8) return { outcome: 'too_short' };
      if (points.length > 128) return { outcome: 'too_long' };
      if (points.every((point) => decimalDigits.has(point))) return { outcome: 'all_decimal_digits' };
      if (points.every((point) => whitespace.has(point))) return { outcome: 'all_whitespace' };
      if (/[\r\n]/.test(input)) return { outcome: 'invalid_format' };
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
console.log(`PASS: ${count} cases (Node ${process.version}, pinned Unicode ${unicodeVersion})`);
