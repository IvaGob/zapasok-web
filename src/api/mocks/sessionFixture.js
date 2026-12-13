const fixturePath = '/__fixtures__/auth-session';
const fixtureOrigin = 'http://mock.invalid';
const cookieAttributes = `Path=${fixturePath}; HttpOnly; SameSite=Strict`;

function applyShiftFiveLiterSeed(inventory) {
  const product = inventory.products.find((item) => item.id === 42);
  const detail = inventory.details[42];
  if (!product || !detail) return;

  Object.assign(product, {
    currentStock: 5,
    dailyConsumption: 1,
    daysRemaining: 5,
    status: 'OK',
    nearestExpiryDate: '2026-12-14',
  });

  Object.assign(detail, {
    currentStock: 5,
    dailyConsumption: 1,
    daysRemaining: 5,
    status: 'OK',
    batches: [
      {
        id: 4201,
        receivedDate: '2026-12-08',
        expiryDate: '2026-12-14',
        remainingQuantity: 3,
        initialQuantity: 3,
        status: 'EXPIRING',
      },
      {
        id: 4202,
        receivedDate: '2026-12-10',
        expiryDate: null,
        remainingQuantity: 2,
        initialQuantity: 2,
        status: 'OK',
      },
    ],
    recentMovements: [],
  });
}

export function createSessionPartitions(role, createScenario) {
  const partitions = new Map();
  return {
    get(key) {
      return partitions.get(key);
    },
    initialize(key) {
      const existing = partitions.get(key);
      if (existing) return null;

      const partition = { elapsed: 0 };
      partition.scenario = createScenario({
        now: () => Date.now() + partition.elapsed,
      });
      const session = partition.scenario.initialize(role);
      partitions.set(key, partition);
      return session;
    },
  };
}

export async function createSessionMiddleware(role) {
  const [
    { createHash },
    { getResponse },
    { createAuthHandlers, sessionCookieName },
    { createAuthScenario },
    { createTodayHandlers },
    { createStockHandlers },
    { createMockInventory, createReceiptHandlers },
    { createShiftHandlers },
    { createPurchaseHandlers },
    { createProductAdminHandlers },
    { createSupplierAdminHandlers },
  ] = await Promise.all([
    import('node:crypto'),
    import('msw'),
    import('./authHandlers.js'),
    import('./authScenarios.js'),
    import('./todayHandlers.js'),
    import('./stockHandlers.js'),
    import('./receiptHandlers.js'),
    import('./shiftHandlers.js'),
    import('./purchaseHandlers.js'),
    import('./productAdminHandlers.js'),
    import('./supplierAdminHandlers.js'),
  ]);
  const partitions = createSessionPartitions(role, createAuthScenario);

  return async (incoming, outgoing, next) => {
    const path = incoming.url.slice(fixturePath.length);
    // The bridge is only called by same-origin MSW handlers and their bootstrap.
    if (
      incoming.headers['x-zapasok-mock'] !== '1' ||
      (incoming.headers['sec-fetch-site'] &&
        incoming.headers['sec-fetch-site'] !== 'same-origin')
    ) {
      return next();
    }

    const cookies = new Map(
      (incoming.headers.cookie ?? '')
        .split('; ')
        .map((pair) => pair.split('=')),
    );
    const selector = incoming.headers['x-zapasok-mock-partition'];
    const shared =
      typeof selector === 'string' && /^[a-z0-9-]{1,80}$/.test(selector);
    // Browsers share cookies across ports on the same hostname.
    const protocol = incoming.socket.encrypted ? 'https' : 'http';
    const originKey = createHash('sha256')
      .update(`${protocol}://${incoming.headers.host}`)
      .digest('hex');
    const bridgeCookieName = (name) =>
      `${name.replace('__Host-', 'mock-')}.${originKey}${shared ? `.${selector}` : ''}`;
    const partitionCookie = bridgeCookieName('zapasok-mock-partition');
    const key = shared ? `shared:${selector}` : cookies.get(partitionCookie);

    if (path === '/initialize' && incoming.method === 'POST') {
      const partitionKey = key ?? globalThis.crypto.randomUUID();
      const session = partitions.initialize(partitionKey);
      const initialCookies = [];
      if (!shared && !key) {
        initialCookies.push(
          `${partitionCookie}=${partitionKey}; ${cookieAttributes}`,
        );
      }
      if (session) {
        initialCookies.push(
          `${bridgeCookieName(sessionCookieName)}=${session}; ${cookieAttributes}`,
        );
      }
      if (initialCookies.length)
        outgoing.setHeader('Set-Cookie', initialCookies);
      outgoing.setHeader('Cache-Control', 'no-store');
      outgoing.statusCode = 204;
      return outgoing.end();
    }

    const partition = partitions.get(key);
    if (!partition) return next();
    const isNewInventory = !partition.inventory;
    const seed = incoming.headers['x-zapasok-mock-seed'];
    partition.inventory ??= createMockInventory();
    if (
      shared &&
      isNewInventory &&
      seed === 'shift-5l' &&
      !partition.shift5lSeeded
    ) {
      applyShiftFiveLiterSeed(partition.inventory);
      partition.shift5lSeeded = true;
    }
    partition.handlers ??= [
      ...createAuthHandlers(partition.scenario, { origin: fixtureOrigin }),
      ...createTodayHandlers(partition.scenario, {
        origin: fixtureOrigin,
        inventory: partition.inventory,
      }),
      ...createStockHandlers(partition.scenario, {
        origin: fixtureOrigin,
        inventory: partition.inventory,
      }),
      ...createReceiptHandlers(partition.scenario, {
        origin: fixtureOrigin,
        inventory: partition.inventory,
      }),
      ...createShiftHandlers(partition.scenario, {
        origin: fixtureOrigin,
        inventory: partition.inventory,
      }),
      ...createProductAdminHandlers(partition.scenario, {
        origin: fixtureOrigin,
        inventory: partition.inventory,
      }),
      ...createSupplierAdminHandlers(partition.scenario, {
        origin: fixtureOrigin,
        inventory: partition.inventory,
      }),
      ...createPurchaseHandlers(partition.scenario, {
        origin: fixtureOrigin,
        inventory: partition.inventory,
      }),
    ];

    // Test-owned partitions can advance the server clock without waiting 30 minutes.
    const elapsed = Number(incoming.headers['x-zapasok-mock-elapsed']);
    if (shared && Number.isSafeInteger(elapsed)) {
      partition.elapsed = Math.max(partition.elapsed, elapsed);
    }

    const headers = new globalThis.Headers();
    for (const name of ['content-type', 'x-xsrf-token']) {
      if (incoming.headers[name]) headers.set(name, incoming.headers[name]);
    }
    const authCookies = [];
    for (const name of [sessionCookieName, '__Host-zapasok-csrf']) {
      const value = cookies.get(bridgeCookieName(name));
      if (value) authCookies.push(`${name}=${value}`);
    }
    headers.set('cookie', authCookies.join('; '));
    const method = incoming.method;
    const request = new globalThis.Request(`${fixtureOrigin}${path}`, {
      method,
      headers,
      credentials: 'omit',
      ...(['POST', 'PUT', 'PATCH'].includes(method) && {
        body: incoming,
        duplex: 'half',
      }),
    });
    const response = await getResponse(partition.handlers, request);
    if (!response) return next();

    const outputCookies = [];
    // Use loopback development cookies at the bridge path and leave production names untouched.
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...attributes] = cookie.split('; ');
      const [name, value] = pair.split('=');
      const expiry = attributes.includes('Max-Age=0') ? '; Max-Age=0' : '';
      outputCookies.push(
        `${bridgeCookieName(name)}=${value}; ${cookieAttributes}${expiry}`,
      );
    }
    for (const [name, value] of response.headers) {
      if (name !== 'set-cookie') outgoing.setHeader(name, value);
    }
    if (outputCookies.length) outgoing.setHeader('Set-Cookie', outputCookies);
    outgoing.statusCode = response.status;
    if (response.body === null) return outgoing.end();
    outgoing.end(new Uint8Array(await response.arrayBuffer()));
  };
}

export function resolveMockRole(value) {
  switch (value) {
    case 'employee':
      return 'Employee';
    case 'owner':
      return 'Owner';
    default:
      return null;
  }
}
