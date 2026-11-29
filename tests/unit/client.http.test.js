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
import { controlledResponse } from '../fixtures/httpHandlers.js';
import { server } from '../fixtures/mswServer.js';

const url = 'https://frontend-fixture.test/controlled-response';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('API client over HTTP', () => {
  it('decodes a successful JSON response for the matching method and path', async () => {
    const body = { result: 'fixture' };
    server.use(
      controlledResponse({ method: 'GET', url, status: 500 }),
      controlledResponse({ method: 'POST', url: url + '/other', status: 500 }),
      controlledResponse({ method: 'POST', url, status: 201, body }),
    );

    await expect(createApiClient()(url, { method: 'POST' })).resolves.toEqual(
      body,
    );
  });

  it('returns undefined for an empty response', async () => {
    server.use(controlledResponse({ method: 'GET', url, status: 204 }));

    await expect(createApiClient()(url)).resolves.toBeUndefined();
  });

  it('maps a synthetic validation response to field errors', async () => {
    server.use(
      controlledResponse({
        method: 'POST',
        url,
        status: 422,
        body: { field: 'example', message: 'Fixture value required' },
      }),
    );

    await expect(
      createApiClient()(
        url,
        { method: 'POST' },
        {
          mapFieldErrors: ({ field, message }) => ({ [field]: message }),
        },
      ),
    ).rejects.toMatchObject({
      kind: 'http',
      status: 422,
      fieldErrors: { example: 'Fixture value required' },
    });
  });

  it.each([
    [401, 1],
    [403, 0],
    [500, 0],
  ])(
    'preserves HTTP %i and signals unauthorized only for 401',
    async (status, signals) => {
      server.use(controlledResponse({ method: 'GET', url, status }));
      const onUnauthorized = vi.fn();

      await expect(
        createApiClient({ onUnauthorized })(url),
      ).rejects.toMatchObject({
        kind: 'http',
        status,
      });
      expect(onUnauthorized).toHaveBeenCalledTimes(signals);
    },
  );

  it('distinguishes network failure from an HTTP error', async () => {
    const onTransportFailure = vi.fn();
    server.use(
      controlledResponse({
        method: 'GET',
        url,
        transportFailure: true,
        onTransportFailure,
      }),
    );

    await expect(createApiClient()(url)).rejects.toMatchObject({
      kind: 'transport',
      status: undefined,
    });
    expect(onTransportFailure).toHaveBeenCalledTimes(1);
  });
});
