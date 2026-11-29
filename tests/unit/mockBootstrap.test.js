import { describe, expect, it, vi } from 'vitest';
import viteConfig from '../../vite.config.js';
import { startBrowserMocks } from '../../src/api/mocks/browser.js';

const { setupWorker, start } = vi.hoisted(() => {
  const start = vi.fn();
  return { start, setupWorker: vi.fn(() => ({ start })) };
});

vi.mock('msw/browser', () => ({ setupWorker }));

describe('browser mock bootstrap', () => {
  it('waits for the worker with no registered application handlers', async () => {
    const { promise, resolve } = Promise.withResolvers();
    start.mockReturnValueOnce(promise);

    const finished = vi.fn();
    const startup = startBrowserMocks().then(finished);

    expect(setupWorker).toHaveBeenLastCalledWith();
    expect(start).toHaveBeenLastCalledWith({ onUnhandledRequest: 'bypass' });
    await Promise.resolve();
    expect(finished).not.toHaveBeenCalled();

    resolve();
    await startup;
    expect(finished).toHaveBeenCalledOnce();
  });

  it('propagates startup failures', async () => {
    const error = new Error('Worker registration failed');
    start.mockRejectedValueOnce(error);

    await expect(startBrowserMocks()).rejects.toBe(error);
  });

  it.each([
    ['serve', false, true],
    ['serve', true, false],
    ['build', false, false],
  ])(
    'gates the worker and asset for %s with preview %s',
    (command, isPreview, allowed) => {
      const config = viteConfig({ command, isPreview, mode: 'development' });

      expect(config.define['import.meta.env.MOCK_SERVE']).toBe(String(allowed));
      expect(config.publicDir).toBe(allowed ? 'dev-public' : false);
    },
  );
});
