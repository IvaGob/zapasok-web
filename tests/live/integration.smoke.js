import { Buffer } from 'node:buffer';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { URL } from 'node:url';

const productionLikeHost = /(^|[.-])prod([.-]|$)|production/i;

function parseRootOrigin(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    return null;
  }
  return url.origin;
}

export function resolveLiveSmokePlan(env = process.env) {
  const base = { mode: 'anonymous' };
  if (env.LIVE_SMOKE !== 'true') {
    return { ...base, action: 'refuse', reason: 'live smoke is not enabled' };
  }
  const target = parseRootOrigin(env.BACKEND_TARGET);
  const verified = parseRootOrigin(env.VERIFIED_TEST_UPSTREAM);
  if (!target || !verified) {
    return {
      ...base,
      action: 'refuse',
      reason: 'backend target and verified upstream are required',
    };
  }
  if (target !== verified) {
    return {
      ...base,
      action: 'refuse',
      reason: 'backend target does not match the verified upstream',
    };
  }
  if (productionLikeHost.test(new URL(target).hostname)) {
    return {
      ...base,
      action: 'refuse',
      reason: 'production-like targets are refused',
    };
  }
  const origin = parseRootOrigin(env.LIVE_ORIGIN) ?? target;
  if (env.LIVE_ISOLATED_WRITES === 'true') {
    if (!env.LIVE_USERNAME || !env.LIVE_PASSWORD) {
      return {
        ...base,
        action: 'refuse',
        reason: 'isolated writes require disposable test credentials',
      };
    }
    return {
      action: 'authenticated',
      mode: 'authenticated',
      origin,
      target,
      username: env.LIVE_USERNAME,
      password: env.LIVE_PASSWORD,
    };
  }
  return { ...base, action: 'run', origin, target };
}

const smokeRequest = (url, options = {}) =>
  globalThis.fetch(url, {
    redirect: 'manual',
    signal: globalThis.AbortSignal.timeout(10000),
    ...options,
  });

async function run(plan) {
  if (plan.action === 'authenticated') {
    const csrfResponse = await smokeRequest(`${plan.origin}/api/auth/csrf`, {
      headers: { Accept: 'application/json' },
    });
    if (!csrfResponse.ok) return false;
    const csrfBody = Buffer.from(await csrfResponse.arrayBuffer()).toString(
      'utf8',
    );
    let token;
    try {
      token = JSON.parse(csrfBody).token;
    } catch {
      return false;
    }
    if (typeof token !== 'string' || token === '') return false;
    const loginResponse = await smokeRequest(`${plan.origin}/api/auth/login`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'X-XSRF-TOKEN': token,
      },
      body: JSON.stringify({
        username: plan.username,
        password: plan.password,
      }),
    });
    if (!loginResponse.ok) return false;
    const setCookie =
      typeof loginResponse.headers.getSetCookie === 'function'
        ? loginResponse.headers.getSetCookie()
        : [];
    const cookie = setCookie
      .map((value) => String(value).split(';')[0].trim())
      .filter(Boolean)
      .join('; ');
    const meResponse = await smokeRequest(`${plan.origin}/api/auth/me`, {
      headers: {
        Accept: 'application/json',
        ...(cookie ? { Cookie: cookie } : {}),
      },
    });
    if (!meResponse.ok) return false;
    const logoutResponse = await smokeRequest(
      `${plan.origin}/api/auth/logout`,
      {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'X-XSRF-TOKEN': token,
          ...(cookie ? { Cookie: cookie } : {}),
        },
      },
    );
    return logoutResponse.ok;
  }

  const response = await smokeRequest(`${plan.origin}/api/auth/me`, {
    headers: { Accept: 'application/json' },
  });
  return response.status === 200 || response.status === 401;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const plan = resolveLiveSmokePlan();
  if (plan.action === 'refuse') {
    process.stderr.write(`Refused: ${plan.reason}\n`);
    process.exitCode = 2;
  } else {
    try {
      const passed = await run(plan);
      process.exitCode = passed ? 0 : 1;
    } catch {
      process.exitCode = 1;
    }
  }
}
