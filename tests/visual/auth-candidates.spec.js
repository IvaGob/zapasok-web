import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { env, stdout } from 'node:process';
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

// Opt-in auth candidate capture (T025/T026). Writes only ignored
// evidence under .sdd/artifacts/auth/; approved baselines are never
// written (asserted by the before/after hash snapshot below) and the
// run is reachable solely through the visual-auth-candidates project,
// so normal verification never sees these tests. Two isolated
// scenarios produce capture-manifest.json and repeat-manifest.json.

const authCandidateDir = new URL('../../.sdd/artifacts/auth/', import.meta.url);
const isRepeatCapture = env.PLAYWRIGHT_AUTH_CAPTURE_REPEAT === '1';
const captureOutputDir = isRepeatCapture
  ? new URL('repeat/', authCandidateDir)
  : authCandidateDir;
const captureManifestName = isRepeatCapture
  ? 'repeat-manifest.json'
  : 'capture-manifest.json';
const baselinesDir = fileURLToPath(new URL('./baselines/', import.meta.url));
const manifestEntries = [];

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

test.afterAll(async ({ browser }, testInfo) => {
  expect(snapshotBaselines()).toEqual(baselinesBefore);
  expect(manifestEntries).toHaveLength(authCaptures.length);
  const manifest = buildCaptureManifest({
    kind: AUTH_CAPTURE_KIND,
    environment: { ...REFERENCE_ENVIRONMENT, chromium: browser.version() },
    captures: manifestEntries,
    repeatCapture: isRepeatCapture,
    captureIndex: isRepeatCapture ? 2 : 1,
  });
  const errors = validateCaptureManifest(manifest, {
    expectedCaptures: authCaptures,
    context: authContext,
    forbiddenLiterals: [
      AUTH_SYNTHETIC_TOKEN,
      AUTH_SYNTHETIC_EMAIL,
      AUTH_SYNTHETIC_PASSWORD,
    ],
  });
  expect(errors, errors.join('; ')).toEqual([]);
  await mkdir(fileURLToPath(authCandidateDir), { recursive: true });
  const manifestPath = fileURLToPath(
    new URL(captureManifestName, authCandidateDir),
  );
  const manifestBody = JSON.stringify(manifest, null, 2) + '\n';
  await writeFile(manifestPath, manifestBody);
  await testInfo.attach(captureManifestName, {
    body: manifestBody,
    contentType: 'application/json',
  });
  stdout.write(
    JSON.stringify({
      manifest: manifestPath,
      captures: manifestEntries.length,
    }) + '\n',
  );
});

function verifyModeFor(capture) {
  return capture.view === 'invalid-recovery-link' ? 'unusable' : 'ok';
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
    const path = fileURLToPath(new URL(capture.name, captureOutputDir));
    await mkdir(fileURLToPath(captureOutputDir), { recursive: true });
    await writeFile(path, image);
    await testInfo.attach(capture.name, {
      body: await readFile(path),
      contentType: 'image/png',
    });
    manifestEntries.push(
      buildAuthCaptureEntry(capture, image, isRepeatCapture),
    );
  });
}
