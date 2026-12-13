import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { machine, platform, version } from 'node:os';
import { env, stdout, versions } from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { test } from '@playwright/test';
import playwrightPackage from '@playwright/test/package.json' with { type: 'json' };
import {
  captureShell,
  chromiumRevisionFromExecutablePath,
  shellCandidateDir,
  shellCaptureManifestName,
  shellCaptures,
  shellContext,
  shellRepeatManifestName,
  shellServer,
  shellTime,
  shellUrl,
} from './shellCapture.js';

const isRepeatCapture = env.PLAYWRIGHT_CAPTURE_REPEAT === '1';
const manifestName = isRepeatCapture
  ? shellRepeatManifestName
  : shellCaptureManifestName;
const manifestEntries = [];

function pngDimensions(image) {
  return { width: image.readUInt32BE(16), height: image.readUInt32BE(20) };
}

for (const capture of shellCaptures) {
  test(`capture ${capture.name}`, async ({ page, browser }, testInfo) => {
    const osReleaseText =
      platform() === 'linux' ? await readFile('/etc/os-release', 'utf8') : null;
    const prettyName =
      osReleaseText
        ?.split('\n')
        .find((line) => line.startsWith('PRETTY_NAME='))
        ?.slice('PRETTY_NAME='.length)
        .replace(/^"|"$/g, '') ?? null;
    const image = await captureShell(page, capture);
    const path = fileURLToPath(new URL(capture.name, shellCandidateDir));
    const chromiumExecutablePath = browser.browserType().executablePath();
    await mkdir(shellCandidateDir, { recursive: true });
    await writeFile(path, image);
    await testInfo.attach(capture.name, {
      body: image,
      contentType: 'image/png',
    });

    const sha256 = createHash('sha256').update(image).digest('hex');
    const dimensions = pngDimensions(image);
    manifestEntries.push({
      name: capture.name,
      path,
      sha256,
      ...dimensions,
      viewport: capture.viewport,
      navigation: capture.navigation,
      target: 'viewport',
      url: shellUrl,
      role: shellServer.env.VITE_MOCK_ROLE,
      clock: shellTime,
      ...shellContext,
      repeat: isRepeatCapture,
    });

    const details = {
      path,
      sha256,
      dimensions,
      viewport: capture.viewport,
      navigation: capture.navigation,
      target: 'viewport',
      url: shellUrl,
      role: shellServer.env.VITE_MOCK_ROLE,
      clock: shellTime,
      ...shellContext,
      playwright: playwrightPackage.version,
      chromium: browser.version(),
      chromiumRevision: chromiumRevisionFromExecutablePath(
        chromiumExecutablePath,
      ),
      chromiumExecutablePath,
      platform: platform(),
      osRelease: prettyName,
      kernelBuild: version(),
      architecture: machine(),
      node: versions.node,
      repeatCapture: isRepeatCapture,
      captureIndex: isRepeatCapture ? 2 : 1,
      manifest: fileURLToPath(new URL(manifestName, shellCandidateDir)),
    };
    const evidence = JSON.stringify(details, null, 2);
    stdout.write(evidence + '\n');
    await testInfo.attach('capture-environment', {
      body: evidence,
      contentType: 'application/json',
    });
  });
}

test.afterAll(async ({ browser }, testInfo) => {
  if (manifestEntries.length !== shellCaptures.length) {
    throw new Error(
      `Expected ${shellCaptures.length} captures, got ${manifestEntries.length}`,
    );
  }
  const osReleaseText =
    platform() === 'linux' ? await readFile('/etc/os-release', 'utf8') : null;
  const prettyName =
    osReleaseText
      ?.split('\n')
      .find((line) => line.startsWith('PRETTY_NAME='))
      ?.slice('PRETTY_NAME='.length)
      .replace(/^"|"$/g, '') ?? null;
  const manifest = {
    schemaVersion: 1,
    kind: 'shell-candidate-manifest',
    repeatCapture: isRepeatCapture,
    captureIndex: isRepeatCapture ? 2 : 1,
    generatedAt: new Date().toISOString(),
    environment: {
      osRelease: prettyName,
      platform: platform(),
      architecture: machine(),
      kernelBuild: version(),
      node: versions.node,
      playwright: playwrightPackage.version,
      chromium: browser.version(),
      chromiumRevision: chromiumRevisionFromExecutablePath(
        browser.browserType().executablePath(),
      ),
      ...shellContext,
    },
    captures: manifestEntries,
  };
  await mkdir(shellCandidateDir, { recursive: true });
  const manifestPath = fileURLToPath(new URL(manifestName, shellCandidateDir));
  const manifestBody = JSON.stringify(manifest, null, 2) + '\n';
  await writeFile(manifestPath, manifestBody);
  await testInfo.attach(manifestName, {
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
