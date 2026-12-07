import unicodeData from '../../../scripts/auth-contract/unicode-15.1.0.tsv?raw';
import { validateUsername } from '../../auth/validation.js';

const idleLifetime = 30 * 60 * 1000;
const absoluteLifetime = 12 * 60 * 60 * 1000;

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
  },
  { username: 'owner.fixture', role: 'Owner', password: ' Owner fixture ' },
];

// specs/002-authentication/data-model.md describes the mock authority modeled here.
// Account.backend account ID and Account.credential version are private to this store.
export function createAuthScenario({
  accounts = syntheticAccounts,
  now = Date.now,
  nextId = () => globalThis.crypto.randomUUID(),
} = {}) {
  const accountsById = new Map();
  const accountIdsByKey = new Map();
  const sessions = new Map();
  const csrfContexts = new Map();
  for (const { username, role, password } of accounts) {
    if (role !== 'Employee' && role !== 'Owner') {
      throw new Error('Expected a synthetic account role of Employee or Owner');
    }
    const key = mockUsernameKey(username);
    if (key === null || accountIdsByKey.has(key)) {
      throw new Error('Expected distinct valid synthetic usernames');
    }
    const id = nextId();
    accountsById.set(id, { username, role, password, credentialVersion: 1 });
    accountIdsByKey.set(key, id);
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

  return {
    recovery: { cooldowns: new Map(), tokens: new Map() },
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
    allowsCsrf(sessionId, contextId, token) {
      const context = inspectCsrf(contextId, sessionId, now());
      return context !== null && context.token === token;
    },
  };
}
