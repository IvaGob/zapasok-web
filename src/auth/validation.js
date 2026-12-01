// Unicode 15.1.0 White_Space, including NEL and excluding BOM and zero-width space.
const surroundingWhitespace =
  /^[\t\n\v\f\r\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+|[\t\n\v\f\r\u0020\u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+$/gu;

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
