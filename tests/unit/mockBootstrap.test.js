import { afterEach, describe, expect, it, vi } from 'vitest';
import process from 'node:process';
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
      '/.+/ /api/*',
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

  const savedEnv = { ...process.env };
  afterEach(() => {
    for (const key of ['VITE_USE_MOCKS', 'BACKEND_TARGET']) {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    }
    vi.unstubAllEnvs();
  });

  const pluginNames = (config) =>
    (config.plugins ?? []).flatMap((plugin) =>
      Array.isArray(plugin)
        ? plugin.map((entry) => entry?.name)
        : [plugin?.name],
    );

  it('serves mock facilities only for strict true on the dev server', () => {
    process.env.VITE_USE_MOCKS = 'true';
    delete process.env.BACKEND_TARGET;
    const config = viteConfig({
      command: 'serve',
      isPreview: false,
      mode: 'development',
    });
    expect(config.define['import.meta.env.MOCK_SERVE']).toBe('true');
    expect(config.publicDir).toBe('dev-public');
    expect(config.server.proxy).toBeUndefined();
    expect(pluginNames(config)).toContain('mock-session-middleware');
  });

  it.each(['false', undefined])(
    'proxies same-origin API requests in live development when the flag is %s',
    (flag) => {
      if (flag === undefined) delete process.env.VITE_USE_MOCKS;
      else process.env.VITE_USE_MOCKS = flag;
      delete process.env.BACKEND_TARGET;
      const config = viteConfig({
        command: 'serve',
        isPreview: false,
        mode: 'development',
      });
      expect(config.define['import.meta.env.MOCK_SERVE']).toBe('true');
      expect(config.publicDir).toBe(false);
      expect(pluginNames(config)).not.toContain('mock-session-middleware');
      expect(config.server.proxy).toEqual({
        '^/api(/|$)': {
          target: 'http://localhost:8080',
          configure: expect.any(Function),
        },
      });
    },
  );

  it('uses a validated custom backend target only in live development', () => {
    process.env.VITE_USE_MOCKS = 'false';
    process.env.BACKEND_TARGET = 'http://127.0.0.1:18081/';
    const config = viteConfig({
      command: 'serve',
      isPreview: false,
      mode: 'development',
    });
    expect(config.server.proxy['^/api(/|$)'].target).toBe(
      'http://127.0.0.1:18081',
    );
  });

  it.each([
    '',
    'not a url',
    'ftp://127.0.0.1/',
    'http://user:secret-canary@127.0.0.1:9/',
    'http://127.0.0.1:9/path',
    'http://127.0.0.1:9/?x=1',
    'http://127.0.0.1:9/#frag',
    'http://127.0.0.1:99999/',
    'http://127.0.0.1:0/',
  ])(
    'rejects malformed BACKEND_TARGET without echoing the value: %j',
    (value) => {
      process.env.VITE_USE_MOCKS = 'false';
      process.env.BACKEND_TARGET = value;
      let error;
      try {
        viteConfig({ command: 'serve', isPreview: false, mode: 'development' });
      } catch (caught) {
        error = caught;
      }
      expect(error).toBeInstanceOf(Error);
      expect(error.message).toContain('BACKEND_TARGET');
      if (value) expect(error.message).not.toContain(value);
      expect(error.message).not.toContain('secret-canary');
    },
  );

  it('ignores BACKEND_TARGET outside live development', () => {
    process.env.VITE_USE_MOCKS = 'true';
    process.env.BACKEND_TARGET = 'http://user:secret-canary@127.0.0.1:9/path';
    const mockDev = viteConfig({
      command: 'serve',
      isPreview: false,
      mode: 'development',
    });
    expect(mockDev.server.proxy).toBeUndefined();
    process.env.VITE_USE_MOCKS = 'false';
    const preview = viteConfig({
      command: 'serve',
      isPreview: true,
      mode: 'development',
    });
    expect(preview.define['import.meta.env.MOCK_SERVE']).toBe('false');
    expect(preview.publicDir).toBe(false);
    expect(preview.server.proxy).toBeUndefined();
    const build = viteConfig({
      command: 'build',
      isPreview: false,
      mode: 'production',
    });
    expect(build.define['import.meta.env.MOCK_SERVE']).toBe('false');
    expect(build.publicDir).toBe(false);
    expect(build.server.proxy).toBeUndefined();
  });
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
