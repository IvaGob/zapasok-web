import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { machine, platform, version } from 'node:os';
import { stdout, versions } from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { test } from '@playwright/test';
import playwrightPackage from '@playwright/test/package.json' with { type: 'json' };
import {
  captureShell,
  shellCaptures,
  shellContext,
  shellServer,
  shellTime,
  shellUrl,
} from './shellCapture.js';

const candidates = new URL('../../.visual-candidates/', import.meta.url);

for (const capture of shellCaptures) {
  test(`capture ${capture.name}`, async ({ page, browser }, testInfo) => {
    const osRelease =
      platform() === 'linux' ? await readFile('/etc/os-release', 'utf8') : null;
    const image = await captureShell(page, capture);
    const path = fileURLToPath(new URL(capture.name, candidates));
    await mkdir(candidates, { recursive: true });
    await writeFile(path, image);
    await testInfo.attach(capture.name, {
      body: image,
      contentType: 'image/png',
    });

    const details = {
      path,
      sha256: createHash('sha256').update(image).digest('hex'),
      viewport: capture.viewport,
      target: 'viewport',
      url: shellUrl,
      role: shellServer.env.VITE_MOCK_ROLE,
      clock: shellTime,
      ...shellContext,
      playwright: playwrightPackage.version,
      chromium: browser.version(),
      platform: platform(),
      osRelease,
      kernelBuild: version(),
      architecture: machine(),
      node: versions.node,
    };
    const evidence = JSON.stringify(details, null, 2);
    stdout.write(evidence + '\n');
    await testInfo.attach('capture-environment', {
      body: evidence,
      contentType: 'application/json',
    });
  });
}
