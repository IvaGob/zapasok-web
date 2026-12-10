import { createHash } from 'node:crypto';
import { URL, fileURLToPath } from 'node:url';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import {
  AUTH_SYNTHETIC_EMAIL,
  AUTH_SYNTHETIC_PASSWORD,
  AUTH_SYNTHETIC_TOKEN,
  authCaptures,
  authContext,
  buildAuthCaptureEntry,
  captureAuth,
  installAuthStubs,
} from './authCapture.js';
import {
  AUTH_CAPTURE_KIND,
  REFERENCE_ENVIRONMENT,
  buildCaptureManifest,
  pngDimensions,
  validateCaptureManifest,
} from './captureManifest.js';

// Helper smoke test for the deterministic auth capture fixtures. It
// attaches PNG evidence only (never toMatchSnapshot), so no approved
// baseline can be adopted or overwritten from this project. Baseline
// integrity is asserted around the whole file: the names on disk and
// their hashes must be identical before and after every capture.

const baselinesDir = fileURLToPath(new URL('./baselines/', import.meta.url));

function snapshotBaselines() {
  return readdirSync(baselinesDir)
    .sort()
    .map((name) => ({
      name,
      sha256: createHash('sha256')
        .update(readFileSync(join(baselinesDir, name)))
        .digest('hex'),
    }));
}

let baselinesBefore = [];

test.beforeAll(() => {
  baselinesBefore = snapshotBaselines();
  expect(baselinesBefore.length).toBeGreaterThan(0);
});

test.afterAll(() => {
  expect(snapshotBaselines()).toEqual(baselinesBefore);
});

function verifyModeFor(capture) {
  return capture.view === 'invalid-recovery-link' ? 'unusable' : 'ok';
}

function forbiddenLiterals() {
  return [AUTH_SYNTHETIC_TOKEN, AUTH_SYNTHETIC_EMAIL, AUTH_SYNTHETIC_PASSWORD];
}

for (const capture of authCaptures) {
  test(`${capture.view} ${capture.viewportName}`, async ({
    page,
  }, testInfo) => {
    expect(
      testInfo.config.updateSnapshots,
      'Approved baselines are read-only. Run with --update-snapshots=none.',
    ).toBe('none');

    await installAuthStubs(page, { verifyMode: verifyModeFor(capture) });
    const image = await captureAuth(page, capture);
    expect(pngDimensions(image)).toEqual({
      width: capture.viewport.width,
      height: capture.viewport.height,
    });
    await testInfo.attach(capture.name, {
      body: image,
      contentType: 'image/png',
    });
  });
}

test('manifest accepts genuine captures and rejects tampering', async ({
  page,
  browser,
}, testInfo) => {
  const chosen = authCaptures.filter((capture) =>
    ['login-desktop', 'recovery-email-sent-mobile'].includes(
      `${capture.view}-${capture.viewportName}`,
    ),
  );
  expect(chosen).toHaveLength(2);

  const entries = [];
  for (const capture of chosen) {
    await installAuthStubs(page, { verifyMode: verifyModeFor(capture) });
    const image = await captureAuth(page, capture);
    entries.push(buildAuthCaptureEntry(capture, image));
  }

  const manifest = buildCaptureManifest({
    kind: AUTH_CAPTURE_KIND,
    environment: { ...REFERENCE_ENVIRONMENT, chromium: browser.version() },
    captures: entries,
  });
  const options = {
    expectedCaptures: chosen,
    context: authContext,
    forbiddenLiterals: forbiddenLiterals(),
  };
  expect(validateCaptureManifest(manifest, options)).toEqual([]);
  await testInfo.attach('auth-capture-manifest.json', {
    body: JSON.stringify(manifest, null, 2),
    contentType: 'application/json',
  });

  const malformedSha = JSON.parse(JSON.stringify(manifest));
  malformedSha.captures[0].sha256 = 'not-a-sha256';
  expect(validateCaptureManifest(malformedSha, options).length).toBeGreaterThan(
    0,
  );

  const wrongWidth = JSON.parse(JSON.stringify(manifest));
  wrongWidth.captures[0].width += 1;
  expect(validateCaptureManifest(wrongWidth, options).length).toBeGreaterThan(
    0,
  );

  const missing = JSON.parse(JSON.stringify(manifest));
  missing.captures.pop();
  expect(validateCaptureManifest(missing, options).length).toBeGreaterThan(0);

  const tokenUrl = JSON.parse(JSON.stringify(manifest));
  tokenUrl.captures[0].url = `/reset-password?token=${AUTH_SYNTHETIC_TOKEN}`;
  const tokenErrors = validateCaptureManifest(tokenUrl, options);
  expect(tokenErrors.length).toBeGreaterThan(0);
  expect(tokenErrors.join(' ')).toMatch(/forbidden literal/);
});

test('stepped-clock capture is byte-identical on repeat', async ({
  page,
  browser,
}) => {
  const capture = authCaptures.find(
    (item) =>
      item.view === 'recovery-email-sent' && item.viewportName === 'desktop',
  );
  expect(capture).toBeTruthy();

  await installAuthStubs(page);
  const first = await captureAuth(page, capture);

  const secondPage = await browser.newPage({ ...authContext });
  try {
    await installAuthStubs(secondPage);
    const second = await captureAuth(secondPage, capture);
    expect(second.equals(first)).toBe(true);
  } finally {
    await secondPage.close();
  }
});
