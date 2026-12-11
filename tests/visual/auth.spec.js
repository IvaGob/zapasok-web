import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { authCaptures, captureAuth, installAuthStubs } from './authCapture.js';
import { compareAuthPngs } from './authPixels.js';

function verifyModeFor(capture) {
  return capture.view === 'invalid-recovery-link' ? 'unusable' : 'ok';
}

for (const capture of authCaptures) {
  test(`compare ${capture.name}`, async ({ page }, testInfo) => {
    expect(
      testInfo.config.updateSnapshots,
      'Approved baselines are read-only. Run with --update-snapshots=none.',
    ).toBe('none');

    await installAuthStubs(page, { verifyMode: verifyModeFor(capture) });
    const image = await captureAuth(page, capture);
    if (capture.name === 'forgot-password-mobile.png') {
      // Approved 0.01% allowance for glyph rendering drift on this capture only.
      const baseline = await readFile(
        testInfo.snapshotPath('auth', capture.name),
      );
      expect(compareAuthPngs(baseline, image)).toMatchObject({ ok: true });
    } else {
      expect(image).toMatchSnapshot(['auth', capture.name], {
        maxDiffPixels: 0,
        threshold: 0,
      });
    }
    await testInfo.attach(capture.name, {
      body: image,
      contentType: 'image/png',
    });
  });
}
