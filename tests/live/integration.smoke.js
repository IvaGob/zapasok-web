import { Buffer } from 'node:buffer';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import { URL } from 'node:url';

const productionLikeHost = /(^|[.-])prod([.-]|$)|production/i;
const restrictedFields = ['purchaseBanner', 'recommendedOrderQuantity'];

function parseRootOrigin(value) {
  if (typeof value !== 'string' || value.trim() === '') return null;
  let url;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    return null;
  }
  return url.origin;
}

function accountFrom(env, prefix, label, expectedRole) {
  const username = env[`${prefix}_USERNAME`];
  const password = env[`${prefix}_PASSWORD`];
  if (!username || !password) return null;
  return { label, username, password, expectedRole };
}

export function resolveLiveSmokePlan(env = process.env) {
  const base = { mode: 'anonymous' };
  if (env.LIVE_SMOKE !== 'true') {
    return { ...base, action: 'refuse', reason: 'live smoke is not enabled' };
  }
  const target = parseRootOrigin(env.BACKEND_TARGET);
  const verified = parseRootOrigin(env.VERIFIED_TEST_UPSTREAM);
  if (!target || !verified) {
    return {
      ...base,
      action: 'refuse',
      reason: 'backend target and verified upstream are required',
    };
  }
  if (target !== verified) {
    return {
      ...base,
      action: 'refuse',
      reason: 'backend target does not match the verified upstream',
    };
  }
  if (productionLikeHost.test(new URL(target).hostname)) {
    return {
      ...base,
      action: 'refuse',
      reason: 'production-like targets are refused',
    };
  }
  const origin = parseRootOrigin(env.LIVE_ORIGIN) ?? target;

  const employee = accountFrom(env, 'LIVE_EMPLOYEE', 'employee', 'Employee');
  const owner = accountFrom(env, 'LIVE_OWNER', 'owner', 'Owner');
  const accounts = [employee, owner].filter(Boolean);

  if (accounts.length === 0 && env.LIVE_USERNAME && env.LIVE_PASSWORD) {
    accounts.push({
      label: 'account',
      username: env.LIVE_USERNAME,
      password: env.LIVE_PASSWORD,
      expectedRole: null,
    });
  }

  if (env.LIVE_ISOLATED_WRITES === 'true') {
    if (accounts.length === 0) {
      return {
        ...base,
        action: 'refuse',
        reason: 'isolated writes require disposable test credentials',
      };
    }
    return {
      action: 'authenticated',
      mode: 'authenticated',
      origin,
      target,
      accounts,
      isolatedWrites: true,
    };
  }

  if (accounts.length > 0) {
    return {
      action: 'authenticated',
      mode: 'authenticated',
      origin,
      target,
      accounts,
      isolatedWrites: false,
    };
  }

  return { ...base, action: 'run', origin, target };
}

const smokeRequest = (url, options = {}) =>
  globalThis.fetch(url, {
    redirect: 'manual',
    signal: globalThis.AbortSignal.timeout(10000),
    ...options,
  });

function createCookieJar() {
  const jar = new Map();
  return {
    absorb(response) {
      const headers = response.headers;
      let values = [];
      if (headers && typeof headers.getSetCookie === 'function') {
        values = headers.getSetCookie();
      } else if (headers) {
        const single = headers.get('set-cookie');
        if (single) values = [single];
      }
      for (const value of values) {
        const pair = String(value).split(';')[0].trim();
        const eq = pair.indexOf('=');
        if (eq <= 0) continue;
        jar.set(pair.slice(0, eq).trim(), pair);
      }
    },
    header() {
      return [...jar.values()].join('; ');
    },
  };
}

async function readJson(response) {
  const text = Buffer.from(await response.arrayBuffer()).toString('utf8');
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function countRestricted(value) {
  let count = 0;
  const stack = [value];
  while (stack.length > 0) {
    const current = stack.pop();
    if (Array.isArray(current)) {
      stack.push(...current);
    } else if (current !== null && typeof current === 'object') {
      for (const field of restrictedFields) {
        if (Object.hasOwn(current, field)) count += 1;
      }
      stack.push(...Object.values(current));
    }
  }
  return count;
}

function isSafeId(value) {
  return Number.isSafeInteger(value) && value >= 1;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.length > 0;
}

function record(results, label, ok) {
  results.push({ label, ok: Boolean(ok) });
  process.stdout.write(`${ok ? 'ok' : 'not-ok'} ${label}\n`);
}

async function fetchCsrf(origin, jar) {
  const response = await smokeRequest(`${origin}/api/auth/csrf`, {
    headers: { Accept: 'application/json', Cookie: jar.header() },
  });
  jar.absorb(response);
  if (!response.ok) return null;
  const body = await readJson(response);
  return isNonEmptyString(body?.token) ? body.token : null;
}

function authHeaders(jar, token) {
  const headers = { Accept: 'application/json' };
  const cookie = jar.header();
  if (cookie) headers.Cookie = cookie;
  if (token) headers['X-XSRF-TOKEN'] = token;
  return headers;
}

async function getJson(origin, jar, path) {
  const response = await smokeRequest(`${origin}${path}`, {
    headers: authHeaders(jar),
  });
  jar.absorb(response);
  return {
    status: response.status,
    headers: response.headers,
    body: await readJson(response),
  };
}

const purchaseCsvHeader =
  'Постачальник,Телефон,Днів доставки,Продукт,Кількість,Одиниця,Терміново';

function isValidSupplierItem(supplier) {
  return (
    supplier !== null &&
    typeof supplier === 'object' &&
    isSafeId(supplier.id) &&
    typeof supplier.name === 'string' &&
    supplier.name.trim() !== '' &&
    typeof supplier.phone === 'string' &&
    supplier.phone.trim() !== '' &&
    Number.isSafeInteger(supplier.deliveryDays) &&
    (supplier.deliveryNote == null || typeof supplier.deliveryNote === 'string')
  );
}

function isValidProductSummary(product) {
  return (
    product !== null &&
    typeof product === 'object' &&
    isSafeId(product.id) &&
    isNonEmptyString(product.name) &&
    isNonEmptyString(product.category) &&
    isNonEmptyString(product.unit) &&
    isSafeId(product.supplierId) &&
    isNonEmptyString(product.supplierName) &&
    isFiniteNumber(product.packageSize) &&
    isFiniteNumber(product.currentStock) &&
    isFiniteNumber(product.dailyConsumption) &&
    (product.daysRemaining === null || isFiniteNumber(product.daysRemaining)) &&
    isNonEmptyString(product.status)
  );
}

function purchasePlanValid(body) {
  if (
    body === null ||
    typeof body !== 'object' ||
    !Array.isArray(body.suppliers)
  ) {
    return false;
  }
  if (
    !isNonEmptyString(body.generatedAt) ||
    Number.isNaN(Date.parse(body.generatedAt)) ||
    body.suppliersCount !== body.suppliers.length
  ) {
    return false;
  }
  const supplierIds = new Set();
  let itemsCount = 0;
  for (const group of body.suppliers) {
    if (
      group === null ||
      typeof group !== 'object' ||
      !isSafeId(group.supplierId) ||
      supplierIds.has(group.supplierId) ||
      !isNonEmptyString(group.supplierName) ||
      !isNonEmptyString(group.phone) ||
      !Number.isSafeInteger(group.deliveryDays) ||
      !Array.isArray(group.items) ||
      group.items.length === 0 ||
      !isNonEmptyString(group.formattedMessage)
    ) {
      return false;
    }
    supplierIds.add(group.supplierId);
    itemsCount += group.items.length;
    for (const item of group.items) {
      if (
        item === null ||
        typeof item !== 'object' ||
        !isSafeId(item.productId) ||
        !isNonEmptyString(item.productName) ||
        !isFiniteNumber(item.quantity) ||
        !['KG', 'L', 'PCS'].includes(item.unit) ||
        typeof item.urgent !== 'boolean'
      ) {
        return false;
      }
    }
  }
  return body.itemsCount === itemsCount;
}

async function getRaw(origin, jar, path) {
  const response = await smokeRequest(`${origin}${path}`, {
    headers: authHeaders(jar),
  });
  jar.absorb(response);
  return {
    status: response.status,
    headers: response.headers,
    bytes: new Uint8Array(await response.arrayBuffer()),
  };
}

function problemCode(body) {
  return typeof body?.code === 'string' ? body.code : null;
}

// Authorization denial is proven only by an application/problem+json FORBIDDEN
// whose body status matches the HTTP 403; any malformed, missing or other-code
// 403 (including CSRF_REJECTED) cannot prove authorization.
function isForbiddenProblem(status, headers, body) {
  const mediaType = (headers?.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  return (
    status === 403 &&
    mediaType === 'application/problem+json' &&
    body !== null &&
    typeof body === 'object' &&
    body.status === 403 &&
    body.code === 'FORBIDDEN' &&
    typeof body.type === 'string' &&
    body.type.trim() !== '' &&
    typeof body.title === 'string' &&
    body.title.trim() !== ''
  );
}

function isForbiddenProblemFromBytes(status, headers, bytes) {
  let body = null;
  try {
    body = JSON.parse(
      new globalThis.TextDecoder('utf-8', { fatal: true }).decode(bytes),
    );
  } catch {
    // invalid UTF-8 or non-JSON stays null and fails the strict gate
  }
  return isForbiddenProblem(status, headers, body);
}

// Exactly one dispatch per write with a freshly fetched CSRF proof; never retries.
async function writeOnce(origin, jar, method, path, payload) {
  const token = await fetchCsrf(origin, jar);
  if (!token) {
    return {
      csrfOk: false,
      status: 0,
      body: null,
      bytes: new Uint8Array(),
      code: null,
    };
  }
  const options = { method, headers: authHeaders(jar, token) };
  if (payload !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(payload);
  }
  const response = await smokeRequest(`${origin}${path}`, options);
  jar.absorb(response);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let body = null;
  try {
    body = JSON.parse(new globalThis.TextDecoder('utf-8').decode(bytes));
  } catch {
    // empty or non-JSON body stays null
  }
  return {
    csrfOk: true,
    status: response.status,
    body,
    bytes,
    code: problemCode(body),
  };
}

async function runEmployeeRestrictedReads(
  origin,
  jar,
  prefix,
  results,
  checkRestricted,
) {
  const purchase = await getJson(origin, jar, '/api/purchase');
  record(
    results,
    `${prefix}-purchase-forbidden`,
    isForbiddenProblem(purchase.status, purchase.headers, purchase.body),
  );
  checkRestricted(
    `${prefix}-purchase-forbidden-restricted-zero`,
    purchase.body,
  );

  const csv = await getRaw(origin, jar, '/api/purchase/csv');
  const disposition = csv.headers.get('content-disposition') || '';
  record(
    results,
    `${prefix}-purchase-csv-forbidden`,
    !/attachment/i.test(disposition) &&
      isForbiddenProblemFromBytes(csv.status, csv.headers, csv.bytes),
  );

  const suppliers = await getJson(origin, jar, '/api/suppliers');
  record(
    results,
    `${prefix}-suppliers-forbidden`,
    isForbiddenProblem(suppliers.status, suppliers.headers, suppliers.body),
  );
  checkRestricted(
    `${prefix}-suppliers-forbidden-restricted-zero`,
    suppliers.body,
  );
}

async function runOwnerReads(origin, jar, prefix, results, checkRestricted) {
  const purchase = await getJson(origin, jar, '/api/purchase');
  record(results, `${prefix}-purchase-status`, purchase.status === 200);
  const planValid = purchase.status === 200 && purchasePlanValid(purchase.body);
  record(results, `${prefix}-purchase-shape`, planValid);
  checkRestricted(`${prefix}-purchase-restricted-zero`, purchase.body);

  const csv = await getRaw(origin, jar, '/api/purchase/csv');
  const mediaType = (csv.headers.get('content-type') || '')
    .split(';')[0]
    .trim()
    .toLowerCase();
  const disposition = csv.headers.get('content-disposition') || '';
  const cacheControl = csv.headers.get('cache-control') || '';
  let text = null;
  try {
    text = new globalThis.TextDecoder('utf-8', { fatal: true }).decode(
      csv.bytes,
    );
  } catch {
    // invalid UTF-8 stays null
  }
  const lines =
    text === null
      ? []
      : text
          .split(/\r?\n/)
          .filter(
            (line, index, all) => !(index === all.length - 1 && line === ''),
          );
  record(results, `${prefix}-purchase-csv-status`, csv.status === 200);
  record(
    results,
    `${prefix}-purchase-csv-headers`,
    csv.status === 200 &&
      mediaType === 'text/csv' &&
      /no-store/i.test(cacheControl) &&
      /attachment/i.test(disposition) &&
      /filename=/i.test(disposition),
  );
  record(
    results,
    `${prefix}-purchase-csv-utf8-header`,
    text !== null && lines[0] === purchaseCsvHeader,
  );
  record(
    results,
    `${prefix}-purchase-csv-rows`,
    planValid && lines.length - 1 === purchase.body.itemsCount,
  );

  const suppliers = await getJson(origin, jar, '/api/suppliers');
  const items = suppliers.body?.items;
  record(results, `${prefix}-suppliers-status`, suppliers.status === 200);
  record(
    results,
    `${prefix}-suppliers-shape`,
    suppliers.status === 200 &&
      Array.isArray(items) &&
      items.every(isValidSupplierItem) &&
      new Set(items.map((item) => item.id)).size === items.length,
  );
  checkRestricted(`${prefix}-suppliers-restricted-zero`, suppliers.body);
}

async function runEmployeeDenials(
  origin,
  jar,
  prefix,
  results,
  productId,
  supplierId,
) {
  const targetSupplierId = isSafeId(supplierId) ? supplierId : 1;
  const productDraft = {
    name: 'Smoke denied product',
    category: 'DAIRY',
    unit: 'KG',
    supplierId: targetSupplierId,
    packageSize: 1,
    initialDailyConsumption: 0,
  };
  const supplierDraft = {
    name: 'Smoke denied supplier',
    phone: '+380000000000',
    deliveryDays: 1,
  };
  const operations = [
    ['product-create', 'POST', '/api/products', productDraft],
    ['product-update', 'PUT', `/api/products/${productId}`, productDraft],
    ['product-archive', 'DELETE', `/api/products/${productId}`, undefined],
    ['supplier-create', 'POST', '/api/suppliers', supplierDraft],
    [
      'supplier-update',
      'PUT',
      `/api/suppliers/${targetSupplierId}`,
      supplierDraft,
    ],
    [
      'supplier-archive',
      'DELETE',
      `/api/suppliers/${targetSupplierId}`,
      undefined,
    ],
  ];
  for (const [name, method, path, payload] of operations) {
    const result = await writeOnce(origin, jar, method, path, payload);
    // A CSRF rejection (CSRF_REJECTED) cannot prove authorization denial.
    record(
      results,
      `${prefix}-${name}-forbidden`,
      result.csrfOk &&
        isSafeId(productId) &&
        result.status === 403 &&
        result.code === 'FORBIDDEN',
    );
  }
}

async function runOwnerWrites(origin, jar, prefix, results) {
  const suffix = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000000).toString(36)}`;
  const supplierDraft = {
    name: `Smoke Supplier ${suffix}`,
    phone: '+380000000000',
    deliveryDays: 2,
    deliveryNote: 'smoke isolated',
  };
  const supplierIdsNow = async () => {
    const list = await getJson(origin, jar, '/api/suppliers');
    return {
      status: list.status,
      ids: Array.isArray(list.body?.items)
        ? list.body.items.map((item) => item?.id)
        : [],
    };
  };

  const createdSupplier = await writeOnce(
    origin,
    jar,
    'POST',
    '/api/suppliers',
    supplierDraft,
  );
  record(
    results,
    `${prefix}-supplier-create`,
    createdSupplier.csrfOk &&
      createdSupplier.status === 201 &&
      isValidSupplierItem(createdSupplier.body),
  );
  const supplierId =
    createdSupplier.status === 201 && isSafeId(createdSupplier.body?.id)
      ? createdSupplier.body.id
      : null;

  let productId = null;
  if (supplierId !== null) {
    const createdProduct = await writeOnce(
      origin,
      jar,
      'POST',
      '/api/products',
      {
        name: `Smoke Product ${suffix}`,
        category: 'GROCERY',
        unit: 'PCS',
        supplierId,
        packageSize: 1,
        initialDailyConsumption: 0,
      },
    );
    record(
      results,
      `${prefix}-product-create`,
      createdProduct.csrfOk &&
        createdProduct.status === 201 &&
        isValidProductSummary(createdProduct.body) &&
        createdProduct.body.currentStock === 0 &&
        createdProduct.body.supplierId === supplierId,
    );
    productId = isSafeId(createdProduct.body?.id)
      ? createdProduct.body.id
      : null;
  } else {
    record(results, `${prefix}-product-create`, false);
  }

  if (supplierId !== null) {
    const updated = await writeOnce(
      origin,
      jar,
      'PUT',
      `/api/suppliers/${supplierId}`,
      {
        ...supplierDraft,
        deliveryDays: 3,
      },
    );
    record(
      results,
      `${prefix}-supplier-update`,
      updated.csrfOk &&
        updated.status === 200 &&
        isValidSupplierItem(updated.body) &&
        updated.body.id === supplierId,
    );
  } else {
    record(results, `${prefix}-supplier-update`, false);
  }

  if (productId !== null && supplierId !== null) {
    const updated = await writeOnce(
      origin,
      jar,
      'PUT',
      `/api/products/${productId}`,
      {
        name: `Smoke Product ${suffix} edited`,
        category: 'GROCERY',
        unit: 'PCS',
        supplierId,
        packageSize: 1,
        initialDailyConsumption: 1,
      },
    );
    record(
      results,
      `${prefix}-product-update`,
      updated.csrfOk &&
        updated.status === 200 &&
        isValidProductSummary(updated.body) &&
        updated.body.id === productId &&
        updated.body.supplierId === supplierId,
    );
  } else {
    record(results, `${prefix}-product-update`, false);
  }

  const refreshedSuppliers = await supplierIdsNow();
  record(
    results,
    `${prefix}-supplier-refreshed`,
    refreshedSuppliers.status === 200 &&
      supplierId !== null &&
      refreshedSuppliers.ids.includes(supplierId),
  );

  if (productId !== null) {
    const refreshed = await getJson(origin, jar, `/api/products/${productId}`);
    record(
      results,
      `${prefix}-product-refreshed-association`,
      refreshed.status === 200 && refreshed.body?.supplier?.id === supplierId,
    );
  } else {
    record(results, `${prefix}-product-refreshed-association`, false);
  }

  const invalidSupplier = await writeOnce(
    origin,
    jar,
    'POST',
    '/api/suppliers',
    {
      name: '',
      phone: '',
      deliveryDays: 0,
    },
  );
  record(
    results,
    `${prefix}-supplier-invalid-422`,
    invalidSupplier.csrfOk &&
      invalidSupplier.status === 422 &&
      invalidSupplier.body !== null,
  );

  const invalidProduct = await writeOnce(origin, jar, 'POST', '/api/products', {
    name: '',
    category: 'SMOKE',
    unit: 'SMOKE',
    supplierId: 0,
    packageSize: 0,
    initialDailyConsumption: -1,
  });
  record(
    results,
    `${prefix}-product-invalid-422`,
    invalidProduct.csrfOk &&
      invalidProduct.status === 422 &&
      invalidProduct.body !== null,
  );

  if (supplierId !== null) {
    const archived = await writeOnce(
      origin,
      jar,
      'DELETE',
      `/api/suppliers/${supplierId}`,
    );
    record(
      results,
      `${prefix}-supplier-archive-409`,
      archived.csrfOk &&
        archived.status === 409 &&
        archived.code === 'SUPPLIER_HAS_ACTIVE_PRODUCTS',
    );
    const preserved = await supplierIdsNow();
    record(
      results,
      `${prefix}-supplier-preserved-409`,
      preserved.status === 200 && preserved.ids.includes(supplierId),
    );
  } else {
    record(results, `${prefix}-supplier-archive-409`, false);
    record(results, `${prefix}-supplier-preserved-409`, false);
  }

  if (productId !== null) {
    const archived = await writeOnce(
      origin,
      jar,
      'DELETE',
      `/api/products/${productId}`,
    );
    record(
      results,
      `${prefix}-product-archive`,
      archived.csrfOk &&
        archived.status === 204 &&
        archived.bytes.byteLength === 0,
    );
  } else {
    record(results, `${prefix}-product-archive`, false);
  }

  if (supplierId !== null) {
    const archived = await writeOnce(
      origin,
      jar,
      'DELETE',
      `/api/suppliers/${supplierId}`,
    );
    record(
      results,
      `${prefix}-supplier-archive`,
      archived.csrfOk &&
        archived.status === 204 &&
        archived.bytes.byteLength === 0,
    );
  } else {
    record(results, `${prefix}-supplier-archive`, false);
  }

  const finalSuppliers = await supplierIdsNow();
  record(
    results,
    `${prefix}-supplier-archived-refreshed`,
    finalSuppliers.status === 200 &&
      supplierId !== null &&
      !finalSuppliers.ids.includes(supplierId),
  );
}

async function runAccount(origin, account, isolatedWrites, results) {
  const jar = createCookieJar();
  const prefix = account.label;
  try {
    const csrf = await fetchCsrf(origin, jar);
    record(results, `${prefix}-csrf`, csrf !== null);
    if (!csrf) return;

    const loginResponse = await smokeRequest(`${origin}/api/auth/login`, {
      method: 'POST',
      headers: {
        ...authHeaders(jar, csrf),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        username: account.username,
        password: account.password,
      }),
    });
    jar.absorb(loginResponse);
    record(results, `${prefix}-login`, loginResponse.ok);
    if (!loginResponse.ok) return;

    const me = await getJson(origin, jar, '/api/auth/me');
    const role = me.body?.account?.role ?? null;
    const roleOk =
      (role === 'Employee' || role === 'Owner') &&
      (account.expectedRole === null || role === account.expectedRole);
    record(results, `${prefix}-me-role`, roleOk);
    if (!roleOk) return;
    const restrictedAllowed = role === 'Owner';

    const checkRestricted = (label, body) => {
      if (restrictedAllowed) {
        record(results, label, true);
      } else {
        record(results, label, countRestricted(body) === 0);
      }
    };

    // Today: totals, alerts, chart, restricted omission.
    const today = await getJson(origin, jar, '/api/today');
    record(results, `${prefix}-today-status`, today.status === 200);
    const summary = today.body?.summary;
    const todayOk =
      today.body !== null &&
      typeof today.body === 'object' &&
      summary !== null &&
      typeof summary === 'object' &&
      summary.expiringTodayCount === today.body.expiringToday?.length &&
      summary.useFirstCount === today.body.useFirst?.length &&
      summary.lowStockCount === today.body.lowStock?.length &&
      (today.body.alertsCount === undefined ||
        today.body.alertsCount ===
          summary.expiringTodayCount +
            summary.useFirstCount +
            summary.lowStockCount) &&
      (today.body.consumptionChart === undefined ||
        Array.isArray(today.body.consumptionChart));
    record(results, `${prefix}-today-shape`, todayOk);
    checkRestricted(`${prefix}-today-restricted-zero`, today.body);

    // Stock list: counts, search, category.
    const list = await getJson(origin, jar, '/api/products');
    record(results, `${prefix}-stock-list-status`, list.status === 200);
    const listOk =
      list.body !== null &&
      isFiniteNumber(list.body.totalCount) &&
      isFiniteNumber(list.body.attentionCount) &&
      Array.isArray(list.body.items) &&
      list.body.totalCount >= list.body.items.length;
    record(results, `${prefix}-stock-list-shape`, listOk);
    checkRestricted(`${prefix}-stock-list-restricted-zero`, list.body);

    const firstItem = list.body?.items?.[0];
    const firstCategory = isNonEmptyString(firstItem?.category)
      ? firstItem.category
      : 'DAIRY';

    const emptySearch = await getJson(
      origin,
      jar,
      '/api/products?search=smoke-nonexistent-term-zzz',
    );
    record(
      results,
      `${prefix}-stock-empty-search`,
      emptySearch.status === 200 &&
        Array.isArray(emptySearch.body?.items) &&
        emptySearch.body.items.length === 0 &&
        (emptySearch.body.totalCount === undefined ||
          emptySearch.body.totalCount === 0),
    );
    checkRestricted(`${prefix}-stock-empty-restricted-zero`, emptySearch.body);

    const category = await getJson(
      origin,
      jar,
      `/api/products?category=${encodeURIComponent(firstCategory)}`,
    );
    record(
      results,
      `${prefix}-stock-category`,
      category.status === 200 &&
        Array.isArray(category.body?.items) &&
        category.body.items.every((item) => item.category === firstCategory),
    );
    checkRestricted(`${prefix}-stock-category-restricted-zero`, category.body);

    // Stock detail: supplier, batches, movements; missing ID.
    const productId = firstItem?.id;
    let detail = null;
    if (isSafeId(productId)) {
      detail = await getJson(origin, jar, `/api/products/${productId}`);
      record(
        results,
        `${prefix}-stock-detail`,
        detail.status === 200 &&
          detail.body?.id === productId &&
          detail.body.supplier !== null &&
          typeof detail.body.supplier === 'object' &&
          Array.isArray(detail.body.batches) &&
          Array.isArray(detail.body.recentMovements),
      );
      checkRestricted(`${prefix}-stock-detail-restricted-zero`, detail.body);
    } else {
      record(results, `${prefix}-stock-detail`, false);
      record(results, `${prefix}-stock-detail-restricted-zero`, false);
    }

    const missing = await getJson(origin, jar, '/api/products/999999999');
    record(results, `${prefix}-stock-missing-404`, missing.status === 404);

    if (role === 'Employee') {
      await runEmployeeRestrictedReads(
        origin,
        jar,
        prefix,
        results,
        checkRestricted,
      );
      if (isolatedWrites) {
        await runEmployeeDenials(
          origin,
          jar,
          prefix,
          results,
          productId,
          detail?.body?.supplier?.id,
        );
      }
    } else if (role === 'Owner') {
      await runOwnerReads(origin, jar, prefix, results, checkRestricted);
      if (isolatedWrites) {
        await runOwnerWrites(origin, jar, prefix, results);
      }
    }

    if (isolatedWrites) {
      await runWrites(origin, jar, prefix, productId, checkRestricted, results);
    }
  } finally {
    try {
      const token = await fetchCsrf(origin, jar);
      if (token) {
        const logout = await smokeRequest(`${origin}/api/auth/logout`, {
          method: 'POST',
          headers: authHeaders(jar, token),
        });
        jar.absorb(logout);
      }
    } catch {
      // Best-effort cleanup must not mask earlier results.
    }
  }
}

async function runWrites(
  origin,
  jar,
  prefix,
  productId,
  checkRestricted,
  results,
) {
  if (!isSafeId(productId)) {
    record(results, `${prefix}-receipt-valid`, false);
    record(results, `${prefix}-receipt-invalid-422`, false);
    record(results, `${prefix}-shift-valid`, false);
    return;
  }

  const todayISO = new Date().toISOString().slice(0, 10);
  const expiry = new Date(Date.now() + 30 * 86400000)
    .toISOString()
    .slice(0, 10);

  // Exactly one valid receipt dispatch.
  let receiptToken = await fetchCsrf(origin, jar);
  record(results, `${prefix}-receipt-csrf`, receiptToken !== null);
  let confirmation = null;
  if (receiptToken) {
    const response = await smokeRequest(`${origin}/api/receipts`, {
      method: 'POST',
      headers: {
        ...authHeaders(jar, receiptToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        productId,
        quantity: 1,
        receivedDate: todayISO,
        expiryDate: expiry,
      }),
    });
    jar.absorb(response);
    confirmation = await readJson(response);
    record(
      results,
      `${prefix}-receipt-valid`,
      response.status === 201 &&
        isSafeId(confirmation?.batchId) &&
        isSafeId(confirmation?.movementId) &&
        confirmation?.productId === productId &&
        isFiniteNumber(confirmation?.newStock) &&
        isFiniteNumber(confirmation?.daysRemaining) &&
        isNonEmptyString(confirmation?.status),
    );
    checkRestricted(`${prefix}-receipt-restricted-zero`, confirmation);
  } else {
    record(results, `${prefix}-receipt-valid`, false);
    record(results, `${prefix}-receipt-restricted-zero`, false);
  }

  // Refreshed detail must expose the created batch and movement.
  if (confirmation && isSafeId(confirmation.batchId)) {
    const refreshed = await getJson(origin, jar, `/api/products/${productId}`);
    const batchIds = Array.isArray(refreshed.body?.batches)
      ? refreshed.body.batches.map((batch) => batch?.id)
      : [];
    const movementIds = Array.isArray(refreshed.body?.recentMovements)
      ? refreshed.body.recentMovements.map((movement) => movement?.id)
      : [];
    record(
      results,
      `${prefix}-receipt-refreshed`,
      refreshed.status === 200 &&
        batchIds.includes(confirmation.batchId) &&
        movementIds.includes(confirmation.movementId),
    );
    checkRestricted(
      `${prefix}-receipt-refreshed-restricted-zero`,
      refreshed.body,
    );
  } else {
    record(results, `${prefix}-receipt-refreshed`, false);
    record(results, `${prefix}-receipt-refreshed-restricted-zero`, false);
  }

  // Exactly one invalid receipt dispatch; validation error, no retry.
  let invalidToken = await fetchCsrf(origin, jar);
  record(results, `${prefix}-receipt-invalid-csrf`, invalidToken !== null);
  if (invalidToken) {
    const response = await smokeRequest(`${origin}/api/receipts`, {
      method: 'POST',
      headers: {
        ...authHeaders(jar, invalidToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        productId,
        quantity: 0,
        receivedDate: todayISO,
      }),
    });
    jar.absorb(response);
    const body = await readJson(response);
    record(
      results,
      `${prefix}-receipt-invalid-422`,
      response.status === 422 && body !== null,
    );
    checkRestricted(`${prefix}-receipt-invalid-restricted-zero`, body);
  } else {
    record(results, `${prefix}-receipt-invalid-422`, false);
    record(results, `${prefix}-receipt-invalid-restricted-zero`, false);
  }

  // Exactly one valid shift dispatch; quantities zero so stock is unchanged.
  let shiftToken = await fetchCsrf(origin, jar);
  record(results, `${prefix}-shift-csrf`, shiftToken !== null);
  if (shiftToken) {
    const response = await smokeRequest(`${origin}/api/shift-close`, {
      method: 'POST',
      headers: {
        ...authHeaders(jar, shiftToken),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        items: [{ productId, usedQuantity: 0, spoiledQuantity: 0 }],
      }),
    });
    jar.absorb(response);
    const body = await readJson(response);
    record(
      results,
      `${prefix}-shift-valid`,
      response.status === 200 &&
        isNonEmptyString(body?.closedAt) &&
        !Number.isNaN(Date.parse(body.closedAt)) &&
        isNonEmptyString(body?.performedBy) &&
        body?.processedItemsCount === 1 &&
        body?.spoiledItemsCount === 0,
    );
    checkRestricted(`${prefix}-shift-restricted-zero`, body);
  } else {
    record(results, `${prefix}-shift-valid`, false);
    record(results, `${prefix}-shift-restricted-zero`, false);
  }
}

async function run(plan) {
  const results = [];
  if (plan.action === 'authenticated') {
    for (const account of plan.accounts) {
      try {
        await runAccount(plan.origin, account, plan.isolatedWrites, results);
      } catch {
        record(results, `${account.label}-error`, false);
      }
    }
    return results.every((result) => result.ok);
  }

  const response = await smokeRequest(`${plan.origin}/api/auth/me`, {
    headers: { Accept: 'application/json' },
  });
  return response.status === 200 || response.status === 401;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const plan = resolveLiveSmokePlan();
  if (plan.action === 'refuse') {
    process.stderr.write(`Refused: ${plan.reason}\n`);
    process.exitCode = 2;
  } else {
    try {
      const passed = await run(plan);
      process.exitCode = passed ? 0 : 1;
    } catch {
      process.exitCode = 1;
    }
  }
}
