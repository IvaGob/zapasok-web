import unicodeData from '../../../scripts/auth-contract/unicode-15.1.0.tsv?raw';
import {
  maskRecoveryEmail,
  validateRecoveryEmail,
  validateResetPassword,
  validateUsername,
} from '../../auth/validation.js';

const idleLifetime = 30 * 60 * 1000;
const absoluteLifetime = 12 * 60 * 60 * 1000;
// Recovery admission.retry interval: account-neutral 60-second minimum after
// every accepted admission, initial and resend alike.
const recoveryCooldown = 60 * 1000;
// Stricter abuse limit: at most this many accepted admissions per canonical
// throttle key inside the window; later attempts wait out the window.
const recoveryWindowLimit = 3;
const recoveryWindow = 15 * 60 * 1000;
// Recovery token.expiry: sixty minutes from committed activation.
const recoveryTokenLifetime = 60 * 60 * 1000;
const recoveryTokenBytes = 32;
const recoveryTokenAlphabet =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
// Canonical encoding: 32 bytes unpadded-base64url-encode to 43 characters and
// the final sextet carries only four meaningful bits, so its alphabet index
// must be a multiple of four.
const canonicalRecoveryToken = /^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/;

const caseFold = new Map(
  unicodeData
    .split('\n')
    .filter((row) => row.startsWith('F\t'))
    .map((row) => {
      const [, source, target] = row.split('\t');
      const points = target.split(' ').map((point) => parseInt(point, 16));
      return [parseInt(source, 16), String.fromCodePoint(...points)];
    }),
);

function mockUsernameKey(input) {
  const username = validateUsername(input);
  return username === null
    ? null
    : Array.from(
        username,
        (char) => caseFold.get(char.codePointAt(0)) ?? char,
      ).join('');
}

const syntheticAccounts = [
  {
    username: 'employee.fixture',
    role: 'Employee',
    password: ' Employee fixture ',
    email: 'employee.fixture@example.test',
  },
  {
    username: 'owner.fixture',
    role: 'Owner',
    password: ' Owner fixture ',
    email: 'owner.fixture@example.test',
  },
];

// Recovery admission.canonical throttle key: validated address lowercased.
// Dots and plus aliases are preserved, so only case and surrounding
// whitespace variants share one key.
function recoveryKey(input) {
  const validated = validateRecoveryEmail(input);
  return validated === null ? null : validated.toLowerCase();
}

function encodeRecoveryToken(bytes) {
  let token = '';
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index];
    const second = bytes[index + 1];
    const third = bytes[index + 2];
    token += recoveryTokenAlphabet[first >> 2];
    token += recoveryTokenAlphabet[((first & 3) << 4) | (second >> 4)];
    if (third === undefined) {
      token += recoveryTokenAlphabet[(second & 15) << 2];
      break;
    }
    token += recoveryTokenAlphabet[((second & 15) << 2) | (third >> 6)];
    token += recoveryTokenAlphabet[third & 63];
  }
  return token;
}

// Recovery token.server-side digest: the mock store keys tokens by this
// digest and never retains the random secret itself.
function recoveryTokenDigest(token) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a-${hash.toString(16).padStart(8, '0')}`;
}

function isCanonicalRecoveryToken(token) {
  return typeof token === 'string' && canonicalRecoveryToken.test(token);
}

// specs/002-authentication/data-model.md describes the mock authority modeled here.
// Account.backend account ID and Account.credential version are private to this store.
export function createAuthScenario({
  accounts = syntheticAccounts,
  now = Date.now,
  nextId = () => globalThis.crypto.randomUUID(),
  randomBytes = () =>
    globalThis.crypto.getRandomValues(new Uint8Array(recoveryTokenBytes)),
  deliverRecoveryToken,
} = {}) {
  const accountsById = new Map();
  const accountIdsByKey = new Map();
  const accountIdsByEmailKey = new Map();
  const sessions = new Map();
  const csrfContexts = new Map();
  for (const { username, role, password, email } of accounts) {
    if (role !== 'Employee' && role !== 'Owner') {
      throw new Error('Expected a synthetic account role of Employee or Owner');
    }
    const key = mockUsernameKey(username);
    if (key === null || accountIdsByKey.has(key)) {
      throw new Error('Expected distinct valid synthetic usernames');
    }
    let emailKey = null;
    if (email !== undefined) {
      emailKey = recoveryKey(email);
      if (emailKey === null || accountIdsByEmailKey.has(emailKey)) {
        throw new Error('Expected distinct valid synthetic recovery emails');
      }
    }
    const id = nextId();
    accountsById.set(id, {
      username,
      role,
      password,
      // Canonical recovery address enables the masked verification hint.
      email: emailKey,
      credentialVersion: 1,
    });
    accountIdsByKey.set(key, id);
    if (emailKey !== null) accountIdsByEmailKey.set(emailKey, id);
  }

  function issueSession(accountId) {
    const id = nextId();
    const issuedAt = now();
    // Session.backend opaque identifier, account reference, credential version,
    // issue and activity timestamps and expiry policy.
    sessions.set(id, {
      accountId,
      credentialVersion: accountsById.get(accountId).credentialVersion,
      issuedAt,
      lastActivityAt: issuedAt,
    });
    return id;
  }

  function liveSession(id, at) {
    const session = sessions.get(id);
    if (!session) return null;
    const account = accountsById.get(session.accountId);
    if (
      account.credentialVersion !== session.credentialVersion ||
      at >= session.issuedAt + absoluteLifetime ||
      at >= session.lastActivityAt + idleLifetime
    ) {
      sessions.delete(id);
      return null;
    }
    return session;
  }

  function currentSessionId(id, at) {
    return liveSession(id, at) ? id : null;
  }

  function inspectCsrf(contextId, sessionId, at) {
    const context = csrfContexts.get(contextId);
    return context?.sessionId === currentSessionId(sessionId, at) &&
      at < context.expiresAt
      ? context
      : null;
  }

  const recovery = { cooldowns: new Map(), tokens: new Map() };
  // Fixture delivery capture (account, sequence, raw token). This models the
  // provider handoff for tests; token records below hold only the digest.
  recovery.outbox = [];
  const issuanceSequences = new Map();
  const committedSequences = new Map();
  const deliverToken =
    deliverRecoveryToken ??
    (({ token, accountId, sequence }) => {
      recovery.outbox.push({ accountId, sequence, token });
      return true;
    });

  // Recovery token.random secret issuance: the per-account issuance sequence
  // is reserved first, durable provider acceptance must succeed, and only
  // then does activation commit Recovery token.committed issue time and
  // Recovery token.expiry while atomically superseding predecessors. A
  // provider failure, or a sequence already overtaken by a newer committed
  // issuance, leaves the current token untouched.
  async function issueRecoveryToken(accountId) {
    const sequence = (issuanceSequences.get(accountId) ?? 0) + 1;
    issuanceSequences.set(accountId, sequence);
    const secret = randomBytes();
    if (
      !(secret instanceof Uint8Array) ||
      secret.length !== recoveryTokenBytes
    ) {
      throw new Error('Expected 32 random bytes for a recovery token');
    }
    const token = encodeRecoveryToken(secret);
    let accepted;
    try {
      accepted = await deliverToken({ token, accountId, sequence });
    } catch {
      return false;
    }
    if (accepted === false) return false;
    if (sequence <= (committedSequences.get(accountId) ?? 0)) return false;

    const committedAt = now();
    for (const record of recovery.tokens.values()) {
      if (record.accountId === accountId && record.disposition === 'active') {
        record.disposition = 'superseded';
      }
    }
    const tokenDigest = recoveryTokenDigest(token);
    recovery.tokens.set(tokenDigest, {
      tokenDigest,
      accountId,
      sequence,
      committedAt,
      expiresAt: committedAt + recoveryTokenLifetime,
      disposition: 'active',
    });
    committedSequences.set(accountId, sequence);
    return true;
  }

  return {
    recovery,
    initialize(role = null) {
      if (role === null) return null;
      for (const [id, account] of accountsById) {
        if (account.role === role) return issueSession(id);
      }
      throw new Error('Unknown synthetic account preset');
    },
    login(username, password, previousSessionId, contextId) {
      const accountId = accountIdsByKey.get(mockUsernameKey(username));
      const account = accountsById.get(accountId);
      if (!account || account.password !== password) return null;
      const sessionId = issueSession(accountId);
      sessions.delete(previousSessionId);
      csrfContexts.delete(contextId);
      return sessionId;
    },
    discover(sessionId) {
      const session = liveSession(sessionId, now());
      if (!session) return null;
      const { username, role } = accountsById.get(session.accountId);
      return {
        account: { username, role },
        expiresAt: new Date(session.issuedAt + absoluteLifetime).toISOString(),
      };
    },
    refreshActivity(sessionId) {
      const at = now();
      const session = liveSession(sessionId, at);
      if (session) session.lastActivityAt = at;
    },
    logout(sessionId, contextId) {
      sessions.delete(sessionId);
      csrfContexts.delete(contextId);
    },
    acquireCsrf(sessionId, contextId) {
      const at = now();
      const existing = inspectCsrf(contextId, sessionId, at);
      if (existing) return { contextId, token: existing.token };

      // Rotate expired or differently bound proofs within this simulated context.
      csrfContexts.delete(contextId);
      const id = nextId();
      const token = nextId();
      csrfContexts.set(id, {
        token,
        sessionId: currentSessionId(sessionId, at),
        expiresAt: at + idleLifetime,
      });
      return { contextId: id, token };
    },
    // Recovery admission: one account-neutral policy for initial requests and
    // resends. Acceptance records Recovery admission.backend receipt (the
    // admission timestamps and retry interval below) in the scenario store, so
    // the deadline survives reloads and new browser contexts sharing this
    // scenario. Throttled admission issues nothing and preserves any current
    // token; an accepted admission for a known account then attempts issuance
    // (issueRecoveryToken), and the observable result does not depend on
    // whether an account matches.
    async requestRecovery(email) {
      const key = recoveryKey(email);
      if (key === null) return null;
      const at = now();
      const previous = recovery.cooldowns.get(key);
      const admissions = (previous?.admissions ?? []).filter(
        (admittedAt) => at - admittedAt < recoveryWindow,
      );
      const receipt = { admissions, retryAt: previous?.retryAt ?? 0 };

      let retryAt = receipt.retryAt;
      if (admissions.length >= recoveryWindowLimit) {
        retryAt = Math.max(retryAt, admissions[0] + recoveryWindow);
      }
      if (at < retryAt) {
        recovery.cooldowns.set(key, receipt);
        return {
          outcome: 'throttled',
          retryAfterSeconds: Math.ceil((retryAt - at) / 1000),
        };
      }

      admissions.push(at);
      receipt.retryAt = at + recoveryCooldown;
      recovery.cooldowns.set(key, receipt);
      const accountId = accountIdsByEmailKey.get(key);
      if (accountId !== undefined) await issueRecoveryToken(accountId);
      return {
        outcome: 'accepted',
        retryAfterSeconds: recoveryCooldown / 1000,
      };
    },
    // Recovery token verification reads validity only: it never consumes or
    // extends the token, issues a replacement, or touches session state.
    verifyRecoveryToken(token) {
      if (!isCanonicalRecoveryToken(token)) return null;
      const tokenDigest = recoveryTokenDigest(token);
      const record = recovery.tokens.get(tokenDigest);
      if (
        !record ||
        record.tokenDigest !== tokenDigest ||
        record.disposition !== 'active' ||
        now() >= record.expiresAt
      ) {
        return null;
      }
      const account = accountsById.get(record.accountId);
      const accountHint = account?.email
        ? maskRecoveryEmail(account.email)
        : null;
      return accountHint ? { accountHint } : null;
    },
    // Password change.token, Password change.exact new password and
    // Password change.exact confirmation: the token is revalidated at commit
    // time before any new-password validation runs. A validation failure
    // leaves the token, credential and sessions untouched. On success the
    // token consumption, exact password replacement and Account.credential
    // version increment (revoking every prior session for the account)
    // commit together, synchronously, so exactly one concurrent reset can
    // win. Raising the committed sequence also blocks a stale issuance that
    // was still pending when the reset committed.
    resetPassword(token, password, passwordConfirmation, presentedSessionId) {
      if (!isCanonicalRecoveryToken(token)) return { outcome: 'unusable' };
      const tokenDigest = recoveryTokenDigest(token);
      const record = recovery.tokens.get(tokenDigest);
      if (
        !record ||
        record.tokenDigest !== tokenDigest ||
        record.disposition !== 'active' ||
        now() >= record.expiresAt
      ) {
        return { outcome: 'unusable' };
      }
      const account = accountsById.get(record.accountId);
      if (!account) return { outcome: 'unusable' };
      const clearSessionCookie =
        sessions.get(presentedSessionId)?.accountId === record.accountId;

      if (!password.isWellFormed() || !passwordConfirmation.isWellFormed()) {
        const fieldErrors = {};
        if (!password.isWellFormed())
          fieldErrors.password = ['INVALID_UNICODE'];
        if (!passwordConfirmation.isWellFormed())
          fieldErrors.passwordConfirmation = ['INVALID_UNICODE'];
        return { outcome: 'validation_failed', fieldErrors };
      }

      const validation = validateResetPassword(password, passwordConfirmation);
      if (validation.outcome !== 'accept') {
        const fieldByOutcome = {
          invalid_format: ['password', 'INVALID_FORMAT'],
          too_short: ['password', 'TOO_SHORT'],
          too_long: ['password', 'TOO_LONG'],
          all_decimal_digits: ['password', 'ALL_DECIMAL_DIGITS'],
          all_whitespace: ['password', 'ALL_WHITESPACE'],
          confirmation_mismatch: ['passwordConfirmation', 'MISMATCH'],
        };
        const [field, code] = fieldByOutcome[validation.outcome];
        return {
          outcome: 'validation_failed',
          fieldErrors: { [field]: [code] },
        };
      }

      record.disposition = 'consumed';
      account.password = password;
      account.credentialVersion += 1;
      for (const [id, session] of sessions) {
        if (session.accountId === record.accountId) sessions.delete(id);
      }
      committedSequences.set(
        record.accountId,
        Math.max(
          issuanceSequences.get(record.accountId) ?? 0,
          committedSequences.get(record.accountId) ?? 0,
          record.sequence,
        ),
      );
      return { outcome: 'reset', clearSessionCookie };
    },
    allowsCsrf(sessionId, contextId, token) {
      const context = inspectCsrf(contextId, sessionId, now());
      return context !== null && context.token === token;
    },
  };
}
