import { expect, test } from '@playwright/test';
import { captureShell, shellCaptures } from './shellCapture.js';

for (const capture of shellCaptures) {
  test(`compare ${capture.name}`, async ({ page }, testInfo) => {
    expect(
      testInfo.config.updateSnapshots,
      'Approved baselines are read-only. Run with --update-snapshots=none.',
    ).toBe('none');

    const image = await captureShell(page, capture);
    expect(image).toMatchSnapshot(capture.name, {
      maxDiffPixels: 0,
      threshold: 0,
    });
    await testInfo.attach(capture.name, {
      body: image,
      contentType: 'image/png',
    });
  });
}
