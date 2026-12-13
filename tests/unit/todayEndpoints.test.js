import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { createApiClient } from '../../src/api/client.js';
import { sessionCookieName } from '../../src/api/mocks/authHandlers.js';
import { createAuthScenario } from '../../src/api/mocks/authScenarios.js';
import {
  createTodayHandlers,
  emptyToday,
  populatedToday,
} from '../../src/api/mocks/todayHandlers.js';
import { createTodayEndpoints } from '../../src/api/todayEndpoints.js';
import { createMockBrowser, server } from '../fixtures/mswServer.js';

const origin = 'https://today-fixture.test';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function setup({ response, serviceErrorFailures } = {}) {
  let time = Date.UTC(2026, 11, 11);
  let id = 0;
  const scenario = createAuthScenario({
    now: () => time,
    nextId: () => `opaque-fixture-${++id}`,
  });
  server.use(
    ...createTodayHandlers(scenario, {
      origin,
      response,
      serviceErrorFailures,
    }),
  );
  const onUnauthorized = vi.fn();
  const browser = {
    employee: createMockBrowser(origin),
    owner: createMockBrowser(origin),
  };
  function client(role) {
    const mockBrowser = browser[role];
    const request = createApiClient({
      fetchImpl: mockBrowser.fetch,
      onUnauthorized,
    });
    return { ...createTodayEndpoints(request), browser: mockBrowser };
  }
  function open(role = 'Owner') {
    const sessionId = scenario.initialize(role);
    const jar = createMockBrowser(origin, { [sessionCookieName]: sessionId });
    const request = createApiClient({
      fetchImpl: jar.fetch,
      onUnauthorized,
    });
    return createTodayEndpoints(request);
  }
  return { scenario, client, open, onUnauthorized };
}

function validResponse(body = populatedToday) {
  return new globalThis.Response(JSON.stringify(body), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    },
  });
}

describe('today endpoint over MSW', () => {
  it('returns the owner populated snapshot unchanged, preserving backend order', async () => {
    const { open, onUnauthorized } = setup();
    const today = open('Owner');
    await expect(today.getToday()).resolves.toEqual(populatedToday);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('returns the empty snapshot for an owner', async () => {
    const { open } = setup({ response: 'empty' });
    await expect(open('Owner').getToday()).resolves.toEqual(emptyToday);
  });

  it('omits purchase fields for employees but keeps daysRemaining', async () => {
    const { open } = setup();
    const payload = await open('Employee').getToday();
    expect(payload).not.toHaveProperty('purchaseBanner');
    for (const alert of payload.lowStock) {
      expect(alert).not.toHaveProperty('recommendedOrderQuantity');
    }
    expect(payload.lowStock[0]).toMatchObject({ daysRemaining: 1 });
    expect(payload.expiringToday).toEqual(populatedToday.expiringToday);
    expect(payload.businessDate).toBe(populatedToday.businessDate);
  });

  it('returns 401 SESSION_REQUIRED and invalidates unauthenticated sessions', async () => {
    const { client, onUnauthorized } = setup();
    await expect(client('owner').getToday()).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REQUIRED',
    });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it('returns 403 FORBIDDEN without unauthorized invalidation', async () => {
    const { open, onUnauthorized } = setup({ response: 'forbidden' });
    await expect(open('Owner').getToday()).rejects.toMatchObject({
      status: 403,
      code: 'FORBIDDEN',
    });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('recovers after a service error on retry with a fresh request', async () => {
    const { open } = setup({ serviceErrorFailures: 1 });
    const today = open('Owner');
    await expect(today.getToday()).rejects.toMatchObject({
      status: 500,
      code: 'INTERNAL_ERROR',
    });
    await expect(today.getToday()).resolves.toEqual(populatedToday);
  });
});

describe('today request shape and cancellation', () => {
  it('sends one credentialed GET without CSRF through the protected path', async () => {
    const calls = [];
    const fetchImpl = async (url, options) => {
      calls.push({ url, options });
      return validResponse();
    };
    const request = createApiClient({ fetchImpl, onUnauthorized: vi.fn() });
    const { getToday } = createTodayEndpoints(request);
    await expect(getToday()).resolves.toEqual(populatedToday);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe('/api/today');
    expect(calls[0].options.method).toBe('GET');
    expect(calls[0].options.credentials).toBe('include');
    expect(
      new globalThis.Headers(calls[0].options.headers).get('X-XSRF-TOKEN'),
    ).toBeNull();
  });

  it('does not call fetch when the signal is already aborted', async () => {
    const fetchImpl = vi.fn(async () => validResponse());
    const request = createApiClient({ fetchImpl });
    const { getToday } = createTodayEndpoints(request);
    const controller = new globalThis.AbortController();
    controller.abort();
    await expect(getToday({ signal: controller.signal })).rejects.toMatchObject(
      {
        name: 'AbortError',
      },
    );
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejects with AbortError when aborted in flight without invalidating', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = (_url, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener(
          'abort',
          () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          { once: true },
        );
      });
    const request = createApiClient({ fetchImpl, onUnauthorized });
    const { getToday } = createTodayEndpoints(request);
    const controller = new globalThis.AbortController();
    const promise = getToday({ signal: controller.signal });
    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: 'AbortError' });
    expect(onUnauthorized).not.toHaveBeenCalled();
  });
});

describe('today decode failures', () => {
  it.each([
    [
      'summary count mismatch',
      (body) => {
        body.summary.lowStockCount = 99;
      },
    ],
    [
      'extra top-level field',
      (body) => {
        body.unexpected = true;
      },
    ],
    [
      'invalid calendar date',
      (body) => {
        body.businessDate = '2026-02-31';
      },
    ],
    [
      'chart with 13 points',
      (body) => {
        body.consumptionChart.points.pop();
      },
    ],
  ])('rejects %s as a decode error', async (_label, mutate) => {
    const body = globalThis.structuredClone(populatedToday);
    mutate(body);
    const fetchImpl = async () => validResponse(body);
    const request = createApiClient({ fetchImpl });
    const { getToday } = createTodayEndpoints(request);
    await expect(getToday()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });
});

describe('today owner-only fields gate', () => {
  function endpointsWithRole(fetchImpl, role) {
    const request = createApiClient({ fetchImpl });
    return createTodayEndpoints(request, { getRole: () => role });
  }

  function employeeToday() {
    const body = globalThis.structuredClone(populatedToday);
    delete body.purchaseBanner;
    for (const alert of body.lowStock) {
      delete alert.recommendedOrderQuantity;
    }
    return body;
  }

  it('rejects Owner snapshot for Employee role', async () => {
    const fetchImpl = async () => validResponse();
    const { getToday } = endpointsWithRole(fetchImpl, 'Employee');
    await expect(getToday()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('accepts Employee snapshot without owner-only fields', async () => {
    const body = employeeToday();
    const fetchImpl = async () => validResponse(body);
    const { getToday } = endpointsWithRole(fetchImpl, 'Employee');
    await expect(getToday()).resolves.toEqual(body);
  });

  it('rejects when only purchaseBanner is removed', async () => {
    const body = globalThis.structuredClone(populatedToday);
    delete body.purchaseBanner;
    const fetchImpl = async () => validResponse(body);
    const { getToday } = endpointsWithRole(fetchImpl, 'Employee');
    await expect(getToday()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects when only recommendedOrderQuantity is removed', async () => {
    const body = globalThis.structuredClone(populatedToday);
    for (const alert of body.lowStock) {
      delete alert.recommendedOrderQuantity;
    }
    const fetchImpl = async () => validResponse(body);
    const { getToday } = endpointsWithRole(fetchImpl, 'Employee');
    await expect(getToday()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects recommendedOrderQuantity injected into summary', async () => {
    const body = employeeToday();
    // Injecting an extra summary key is already shape-invalid; assert the
    // restricted gate also rejects it rather than returning the payload.
    body.summary.recommendedOrderQuantity = 2;
    const fetchImpl = async () => validResponse(body);
    const { getToday } = endpointsWithRole(fetchImpl, 'Employee');
    await expect(getToday()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('rejects purchaseBanner injected into a low-stock alert', async () => {
    const body = employeeToday();
    body.lowStock[0].purchaseBanner = {};
    const fetchImpl = async () => validResponse(body);
    const { getToday } = endpointsWithRole(fetchImpl, 'Employee');
    await expect(getToday()).rejects.toMatchObject({
      kind: 'decode',
      status: 200,
    });
  });

  it('accepts Owner snapshot for Owner role', async () => {
    const fetchImpl = async () => validResponse();
    const { getToday } = endpointsWithRole(fetchImpl, 'Owner');
    await expect(getToday()).resolves.toEqual(populatedToday);
  });

  it('keeps legacy no-getter behaviour for Owner snapshot', async () => {
    const fetchImpl = async () => validResponse();
    const request = createApiClient({ fetchImpl });
    const { getToday } = createTodayEndpoints(request);
    await expect(getToday()).resolves.toEqual(populatedToday);
  });
});
