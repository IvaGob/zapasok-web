// Unicode 15.1.0 White_Space, including NEL and excluding BOM and zero-width space.
const surroundingWhitespace =
  /^[\t\n\v\f\r\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+|[\t\n\v\f\r\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+$/gu;

// Unicode 15.1.0 General_Category=Nd from scripts/auth-contract/unicode-15.1.0.tsv.
const decimalDigitsOnly = new RegExp(
  '^(?:[' +
    String.raw`\u{0030}-\u{0039}\u{0660}-\u{0669}\u{06F0}-\u{06F9}\u{07C0}-\u{07C9}` +
    String.raw`\u{0966}-\u{096F}\u{09E6}-\u{09EF}\u{0A66}-\u{0A6F}\u{0AE6}-\u{0AEF}` +
    String.raw`\u{0B66}-\u{0B6F}\u{0BE6}-\u{0BEF}\u{0C66}-\u{0C6F}\u{0CE6}-\u{0CEF}` +
    String.raw`\u{0D66}-\u{0D6F}\u{0DE6}-\u{0DEF}\u{0E50}-\u{0E59}\u{0ED0}-\u{0ED9}` +
    String.raw`\u{0F20}-\u{0F29}\u{1040}-\u{1049}\u{1090}-\u{1099}\u{17E0}-\u{17E9}` +
    String.raw`\u{1810}-\u{1819}\u{1946}-\u{194F}\u{19D0}-\u{19D9}\u{1A80}-\u{1A89}` +
    String.raw`\u{1A90}-\u{1A99}\u{1B50}-\u{1B59}\u{1BB0}-\u{1BB9}\u{1C40}-\u{1C49}` +
    String.raw`\u{1C50}-\u{1C59}\u{A620}-\u{A629}\u{A8D0}-\u{A8D9}\u{A900}-\u{A909}` +
    String.raw`\u{A9D0}-\u{A9D9}\u{A9F0}-\u{A9F9}\u{AA50}-\u{AA59}\u{ABF0}-\u{ABF9}` +
    String.raw`\u{FF10}-\u{FF19}\u{104A0}-\u{104A9}\u{10D30}-\u{10D39}\u{11066}-\u{1106F}` +
    String.raw`\u{110F0}-\u{110F9}\u{11136}-\u{1113F}\u{111D0}-\u{111D9}\u{112F0}-\u{112F9}` +
    String.raw`\u{11450}-\u{11459}\u{114D0}-\u{114D9}\u{11650}-\u{11659}\u{116C0}-\u{116C9}` +
    String.raw`\u{11730}-\u{11739}\u{118E0}-\u{118E9}\u{11950}-\u{11959}\u{11C50}-\u{11C59}` +
    String.raw`\u{11D50}-\u{11D59}\u{11DA0}-\u{11DA9}\u{11F50}-\u{11F59}\u{16A60}-\u{16A69}` +
    String.raw`\u{16AC0}-\u{16AC9}\u{16B50}-\u{16B59}\u{1D7CE}-\u{1D7FF}\u{1E140}-\u{1E149}` +
    String.raw`\u{1E2F0}-\u{1E2F9}\u{1E4F0}-\u{1E4F9}\u{1E950}-\u{1E959}\u{1FBF0}-\u{1FBF9}` +
    '])+$',
  'u',
);

const emailAtom = "[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+";
const dnsLabel = '(?![Xx][Nn]--)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?';
const recoveryEmailPattern = new RegExp(
  `^${emailAtom}(?:\\.${emailAtom})*@${dnsLabel}(?:\\.${dnsLabel})+$`,
);

// Account.username preserves spelling. The backend owns Account.canonical username key.
export function validateUsername(input) {
  const username = input.replace(surroundingWhitespace, '');
  return username && !username.includes('@') ? username : null;
}

// Login input.exact legacy password is exempt from the new-password policy.
export function validateLegacyPassword(input) {
  return input === '' ? null : input;
}

// See specs/002-authentication/data-model.md, Password change.exact new password
// and Password change.exact confirmation.
export function validateResetPassword(input, confirmation) {
  if (!input.isWellFormed() || !confirmation.isWellFormed()) {
    return { outcome: 'invalid_unicode' };
  }

  if (/[\r\n]/u.test(input)) return { outcome: 'invalid_format' };

  const length = [...input].length;
  if (length < 8) return { outcome: 'too_short' };
  if (length > 128) return { outcome: 'too_long' };

  if (decimalDigitsOnly.test(input)) return { outcome: 'all_decimal_digits' };
  if (input.replace(surroundingWhitespace, '') === '') {
    return { outcome: 'all_whitespace' };
  }

  if (input !== confirmation) return { outcome: 'confirmation_mismatch' };
  return { outcome: 'accept', value: input };
}

// Recovery admission.validated submitted address retains its trimmed spelling.
export function validateRecoveryEmail(input) {
  const email = input.replace(surroundingWhitespace, '');
  return email.length <= 254 &&
    email.indexOf('@') <= 64 &&
    recoveryEmailPattern.test(email)
    ? email
    : null;
}

export function maskRecoveryEmail(input) {
  const email = validateRecoveryEmail(input);
  if (email === null) return null;

  const [local, domain] = email.toLowerCase().split('@');
  const prefix = local.length >= 2 && /^[a-z0-9]/.test(local) ? local[0] : '';
  return `${prefix}•••@${domain}`;
}
