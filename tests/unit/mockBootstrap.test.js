import { describe, expect, it, vi } from 'vitest';
import viteConfig from '../../vite.config.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import { createSessionPartitions } from '../../src/api/mocks/sessionFixture.js';
import {
  createBrowserSessionHandlers,
  startBrowserMocks,
} from '../../src/api/mocks/browser.js';

const { setupWorker, start } = vi.hoisted(() => {
  const start = vi.fn();
  return { start, setupWorker: vi.fn(() => ({ start })) };
});

vi.mock('msw/browser', () => ({ setupWorker }));

describe('browser mock bootstrap', () => {
  it('waits for the worker with the authentication contract handlers registered', async () => {
    const { promise, resolve } = Promise.withResolvers();
    start.mockReturnValueOnce(promise);

    const finished = vi.fn();
    const handlers = createBrowserSessionHandlers();
    const startup = startBrowserMocks(...handlers).then(finished);

    expect(setupWorker).toHaveBeenLastCalledWith(...handlers);
    expect(handlers.map(({ info }) => info.header)).toEqual([
      'GET /api/auth/csrf',
      'POST /api/auth/login',
      'GET /api/auth/me',
      'POST /api/auth/logout',
      'GET /api/today',
      'GET /api/products',
      'POST /api/products',
      'GET /api/suppliers',
      'POST /api/suppliers',
      'PUT /api/suppliers/:id',
      'DELETE /api/suppliers/:id',
      'GET /api/products/:id',
      'PUT /api/products/:id',
      'DELETE /api/products/:id',
      'POST /api/receipts',
      'POST /api/shift-close',
      'GET /api/purchase',
      'GET /api/purchase/csv',
    ]);
    expect(start).toHaveBeenLastCalledWith({
      onUnhandledRequest: 'bypass',
      quiet: true,
    });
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

describe('development session partitions', () => {
  it('shares recovery state with a peer and keeps another partition isolated', () => {
    const partitions = createSessionPartitions('Owner', createAuthScenario);
    const shared = 'shared:group-a';
    const isolated = 'shared:group-b';
    const firstSession = partitions.initialize(shared);
    const first = partitions.get(shared).scenario;
    first.recovery.cooldowns.set('owner@example.invalid', 60_000);
    first.recovery.tokens.set('synthetic-token', { expiresAt: 3_600_000 });

    expect(partitions.initialize(shared)).toBeNull();
    const peer = partitions.get(shared).scenario;
    expect(peer.recovery.cooldowns.get('owner@example.invalid')).toBe(60_000);
    expect(peer.recovery.tokens.get('synthetic-token')).toEqual({
      expiresAt: 3_600_000,
    });
    peer.recovery.tokens.delete('synthetic-token');
    expect(first.recovery.tokens.size).toBe(0);

    const otherSession = partitions.initialize(isolated);
    const other = partitions.get(isolated).scenario;
    expect(other.recovery.cooldowns.size).toBe(0);
    expect(other.recovery.tokens.size).toBe(0);
    expect(other.discover(firstSession)).toBeNull();
    expect(first.discover(otherSession)).toBeNull();
  });
});
