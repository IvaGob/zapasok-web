import { expect } from '@playwright/test';
import { discoveryPath, discoveryResponse } from '../fixtures/discovery.js';
import { viewports } from '../e2e/fixtures/viewports.js';
import { shellContext, shellTime } from './shellCapture.js';
import { sha256Hex } from './captureManifest.js';

// Deterministic auth capture fixtures (T024). The dev MSW worker only
// dispatches session routes, so (as in tests/e2e/auth-recovery.spec.js and
// auth-reset.spec.js) captures run on a mock-disabled origin and every API
// response is stubbed at the Playwright network layer, mirroring the
// approved recovery contracts. No approved baseline is ever written here:
// callers attach PNGs and validate them through captureManifest.js.

export const authOrigin = 'http://127.0.0.1:5178';

export const authServer = {
  command:
    'npm run dev -- --host 127.0.0.1 --port 5178 --strictPort --bypass-lock',
  url: authOrigin,
  env: { VITE_USE_MOCKS: 'false' },
  timeout: 30_000,
  reuseExistingServer: false,
};

// Reuse the approved shell environment verbatim (browser, locale, timezone,
// reduced motion) so auth candidates stay comparable with shell baselines.
export const authContext = shellContext;
export const authTime = shellTime;

// The recovery-sent countdown starts at the stubbed retryAfterSeconds (60)
// and the capture steps the mocked clock forward by 15 s, freezing the
// view at the documented example "0:45" (60 - 15 = 45). The brief's 0:45 is
// illustrative, so this fixed step is the documented freeze point. Fixed
// views freeze the installed clock at authTime; the stepped view resumes,
// fast-forwards and pauses again so the countdown stays byte-stable.
export const AUTH_RETRY_AFTER_SECONDS = 60;
export const AUTH_COUNTDOWN_STEP_MS = 15_000;
export const AUTH_COUNTDOWN_EXAMPLE = '0:45';
export const authSteppedTime = '2026-11-29T12:00:15.000Z';

// Synthetic-only fixture data. The token must satisfy the app's recovery
// token shape (43 characters, restricted final character); the hint is the
// masked form of the synthetic address and matches the app's hint pattern.
// None of these values may appear in a capture manifest.
export const AUTH_SYNTHETIC_EMAIL = 'iryna.koval@example.test';
export const AUTH_MASKED_HINT = 'i•••@example.test';
export const AUTH_SYNTHETIC_TOKEN =
  'AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8';
export const AUTH_SYNTHETIC_PASSWORD = 'Zamistka1!';
export const AUTH_LOGIN_USERNAME = 'iryna.capture';

// Stateless server stubs. verifyMode 'unusable' flips verify to the 410
// RECOVERY_LINK_UNUSABLE problem used by the invalid-link view.
export async function installAuthStubs(page, { verifyMode = 'ok' } = {}) {
  await page.route('**/api/auth/me', (route) =>
    route.fulfill(discoveryResponse()),
  );
  await page.route('**/api/auth/csrf', (route) =>
    route.fulfill({
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      json: { token: 'auth-capture-token' },
    }),
  );
  await page.route('**/api/auth/recovery/requests', (route) =>
    route.fulfill({
      status: 202,
      headers: { 'Cache-Control': 'no-store' },
      json: { retryAfterSeconds: AUTH_RETRY_AFTER_SECONDS },
    }),
  );
  await page.route('**/api/auth/recovery/verify', (route) => {
    if (verifyMode === 'unusable') {
      return route.fulfill({
        status: 410,
        headers: { 'Content-Type': 'application/problem+json' },
        json: {
          type: 'about:blank',
          title: 'Gone',
          status: 410,
          code: 'RECOVERY_LINK_UNUSABLE',
        },
      });
    }
    return route.fulfill({
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': 'no-store',
      },
      json: { accountHint: AUTH_MASKED_HINT },
    });
  });
  await page.route('**/api/auth/recovery/reset', (route) =>
    route.fulfill({
      status: 204,
      headers: { 'Content-Length': '0' },
    }),
  );
}

const viewDefinitions = [
  {
    view: 'login',
    heading: 'Вхід',
    path: '/login',
    clock: authTime,
  },
  {
    view: 'forgot-password',
    heading: 'Відновлення пароля',
    path: '/forgot-password',
    clock: authTime,
  },
  {
    view: 'recovery-email-sent',
    heading: 'Перевірте пошту',
    path: '/forgot-password/sent',
    clock: authSteppedTime,
  },
  {
    view: 'new-password',
    heading: 'Новий пароль',
    path: '/reset-password',
    clock: authTime,
  },
  {
    view: 'password-changed',
    heading: 'Пароль змінено',
    path: '/reset-password/done',
    clock: authTime,
  },
  {
    view: 'invalid-recovery-link',
    heading: 'Посилання недійсне',
    path: '/reset-password',
    clock: authTime,
  },
];

export const authCaptures = viewDefinitions.flatMap((definition) =>
  Object.entries(viewports).map(([viewportName, viewport]) => ({
    ...definition,
    name: `${definition.view}-${viewportName}.png`,
    viewportName,
    viewport,
  })),
);

export function buildAuthCaptureEntry(capture, image, repeatCapture = false) {
  return {
    name: capture.name,
    width: capture.viewport.width,
    height: capture.viewport.height,
    viewport: capture.viewport,
    view: capture.view,
    heading: capture.heading,
    repeat: repeatCapture,
    url: capture.path,
    role: 'anonymous',
    clock: capture.clock,
    target: 'viewport',
    sha256: sha256Hex(image),
    ...authContext,
  };
}

async function gotoAnonymous(page, path) {
  const [discovery, response] = await Promise.all([
    page.waitForResponse(authOrigin + discoveryPath),
    page.goto(authOrigin + path, { waitUntil: 'domcontentloaded' }),
  ]);
  // Role/session partitioning proof: every capture starts from the
  // anonymous 401 discovery response on the mock-disabled origin.
  expect(discovery.status()).toBe(401);
  expect(response.ok()).toBe(true);
}

async function expectEmptyStorage(page) {
  expect(await page.evaluate(() => globalThis.localStorage.length)).toBe(0);
  expect(await page.evaluate(() => globalThis.sessionStorage.length)).toBe(0);
}

async function expectInterLoaded(page) {
  const interLoaded = await page.evaluate(async () => {
    await document.fonts.ready;
    return [...document.fonts].some(
      (font) =>
        font.family === 'Inter Variable' &&
        font.status === 'loaded' &&
        font.unicodeRange.includes('U+400-45F'),
    );
  });
  expect(interLoaded, 'The bundled Inter font must load before capture').toBe(
    true,
  );
}

// The installed Playwright clock helper is unavailable in this runtime,
// so capture freezes time by patching Date.now in page context from the
// fixed authTime constant. This only affects the capture page; the app
// code under test is untouched. The countdown deadline is computed from
// the same frozen now, so stepping it forward yields a stable 0:45.
async function installFrozenNow(page, frozenMs) {
  await page.addInitScript((frozen) => {
    globalThis.__authCaptureNow = frozen;
    const realDateNow = Date.now.bind(Date);
    Date.now = () => globalThis.__authCaptureNow;
    void realDateNow;
  }, frozenMs);
}

async function seedLogin(page) {
  await gotoAnonymous(page, '/login');
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();
  await page.locator('#login-username').fill(AUTH_LOGIN_USERNAME);
  await page.locator('#login-password').fill(AUTH_SYNTHETIC_PASSWORD);
  await expect(page.locator('#login-username')).toHaveValue(
    AUTH_LOGIN_USERNAME,
  );
  await expect(page.locator('#login-password')).toHaveValue(
    AUTH_SYNTHETIC_PASSWORD,
  );
  await expect(page.getByRole('button', { name: 'Увійти' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Забули пароль?' }),
  ).toBeVisible();
}

async function seedForgotPassword(page) {
  await gotoAnonymous(page, '/forgot-password');
  await expect(
    page.getByRole('heading', { name: 'Відновлення пароля' }),
  ).toBeVisible();
  await page.locator('#forgot-password-email').fill(AUTH_SYNTHETIC_EMAIL);
  await expect(page.locator('#forgot-password-email')).toHaveValue(
    AUTH_SYNTHETIC_EMAIL,
  );
  await expect(
    page.getByRole('button', { name: 'Надіслати посилання' }),
  ).toBeVisible();
}

async function seedRecoveryEmailSent(page) {
  await gotoAnonymous(page, '/forgot-password');
  await page.locator('#forgot-password-email').fill(AUTH_SYNTHETIC_EMAIL);
  const [request] = await Promise.all([
    page.waitForResponse('**/api/auth/recovery/requests'),
    page.getByRole('button', { name: 'Надіслати посилання' }).click(),
  ]);
  expect(request.status()).toBe(202);
  await expect(page).toHaveURL(`${authOrigin}/forgot-password/sent`);
  await expect(
    page.getByRole('heading', { name: 'Перевірте пошту' }),
  ).toBeVisible();
  await expect(page.getByText(AUTH_MASKED_HINT)).toBeVisible();
  await expect(
    page.getByText(
      'Посилання діє 1 годину. Якщо листа немає, перевірте папку «Спам».',
    ),
  ).toBeVisible();
  // The full synthetic address must never reach this view; only the
  // masked hint derived from the in-memory recovery context is shown.
  expect(await page.locator('body').innerText()).not.toContain(
    AUTH_SYNTHETIC_EMAIL,
  );
  await page.evaluate((stepMs) => {
    globalThis.__authCaptureNow += stepMs;
  }, AUTH_COUNTDOWN_STEP_MS);
  await expect(
    page.getByText(`Повторно можна через ${AUTH_COUNTDOWN_EXAMPLE}`),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Надіслати ще раз' }),
  ).toHaveAttribute('aria-disabled', 'true');
}

function newPasswordFields(page) {
  return {
    password: page.locator('#new-password'),
    confirmation: page.locator('#new-password-confirmation'),
    submit: page.getByRole('button', { name: 'Зберегти пароль' }),
  };
}

async function fillMatchingPasswords(page) {
  const fields = newPasswordFields(page);
  await fields.password.fill(AUTH_SYNTHETIC_PASSWORD);
  await fields.confirmation.fill(AUTH_SYNTHETIC_PASSWORD);
  await expect(fields.password).toHaveValue(AUTH_SYNTHETIC_PASSWORD);
  await expect(fields.confirmation).toHaveValue(AUTH_SYNTHETIC_PASSWORD);
  for (const rule of [
    'Щонайменше 8 символів',
    'Не складається лише з цифр',
    'Не складається лише з пробільних символів',
    'Паролі збігаються',
  ]) {
    await expect(page.locator('li', { hasText: rule })).toContainText(
      '— виконано',
    );
  }
  return fields;
}

async function seedNewPassword(page) {
  await gotoAnonymous(page, `/reset-password?token=${AUTH_SYNTHETIC_TOKEN}`);
  await expect(
    page.getByRole('heading', { name: 'Новий пароль' }),
  ).toBeVisible();
  await expect(page.getByText(`Для акаунта ${AUTH_MASKED_HINT}`)).toBeVisible();
  expect(await page.locator('body').innerText()).not.toContain(
    AUTH_SYNTHETIC_EMAIL,
  );
  await fillMatchingPasswords(page);
}

async function seedPasswordChanged(page) {
  await gotoAnonymous(page, `/reset-password?token=${AUTH_SYNTHETIC_TOKEN}`);
  const fields = await fillMatchingPasswords(page);
  const [reset] = await Promise.all([
    page.waitForResponse('**/api/auth/recovery/reset'),
    fields.submit.click(),
  ]);
  expect(reset.status()).toBe(204);
  await expect(page).toHaveURL(`${authOrigin}/reset-password/done`);
  expect(page.url()).not.toContain(AUTH_SYNTHETIC_TOKEN);
  await expect(
    page.getByRole('heading', { name: 'Пароль змінено' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Тепер увійдіть із новим паролем. На інших пристроях вхід доведеться повторити.',
    ),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Увійти' })).toBeVisible();
}

async function seedInvalidRecoveryLink(page) {
  await gotoAnonymous(page, `/reset-password?token=${AUTH_SYNTHETIC_TOKEN}`);
  await expect(
    page.getByRole('heading', { name: 'Посилання недійсне' }),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Посилання діє 1 годину і спрацьовує лише один раз. Запросіть нове, це займе хвилину.',
    ),
  ).toBeVisible();
  await expect(page.locator('#new-password')).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Надіслати нове посилання' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Повернутися до входу' }),
  ).toBeVisible();
}

const seeders = {
  login: seedLogin,
  'forgot-password': seedForgotPassword,
  'recovery-email-sent': seedRecoveryEmailSent,
  'new-password': seedNewPassword,
  'password-changed': seedPasswordChanged,
  'invalid-recovery-link': seedInvalidRecoveryLink,
};

export async function captureAuth(page, capture) {
  await page.setViewportSize(capture.viewport);
  await installFrozenNow(page, new Date(authTime).getTime());
  const seeder = seeders[capture.view];
  if (!seeder) {
    throw new Error(`unknown auth capture view: ${capture.view}`);
  }
  await seeder(page);
  await expectEmptyStorage(page);
  await expectInterLoaded(page);
  // Warm-up screenshot before the zoom cycles (T028 repair): without
  // it, forgot-password-mobile flips 3 anti-aliased pixels at x=282,
  // rows 774-776 in ~25% of fresh-page captures (interleaved probe:
  // captureAuth as-is 15/30 vs warm-up 20/20 matched the baseline;
  // geometry identical in both variants). The warm-up locks the
  // fractional-edge raster to the baseline variant before repaints.
  await page.screenshot({
    type: 'png',
    fullPage: false,
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  });
  // Force full repaints before capture. Fresh pages can rasterize
  // fractional-edge borders (e.g. new-password-desktop input corners,
  // new-password-mobile bottom corners) differently per page load even
  // at identical layout geometry; a transient zoom change invalidates
  // the cached raster so the restored frame repaints deterministically.
  // Two cycles are required: a single cycle still left
  // new-password-mobile split between two rasters (T026 probe).
  // Four cycles: forgot-password-mobile showed a 3-pixel
  // fractional-edge flip at x=282, rows 774-776 across runs (T026
  // attempt-2 raster diff); extra cycles keep it stable.
  for (let cycle = 0; cycle < 4; cycle += 1) {
    await page.evaluate(async () => {
      document.documentElement.style.zoom = '1.001';
      await document.fonts.ready;
    });
    await page.evaluate(async () => {
      document.documentElement.style.zoom = '';
      await document.fonts.ready;
      await new Promise((resolve) => {
        globalThis.requestAnimationFrame(() =>
          globalThis.requestAnimationFrame(() =>
            globalThis.requestAnimationFrame(resolve),
          ),
        );
      });
    });
  }
  return page.screenshot({
    type: 'png',
    fullPage: false,
    animations: 'disabled',
    caret: 'hide',
    scale: 'css',
  });
}
