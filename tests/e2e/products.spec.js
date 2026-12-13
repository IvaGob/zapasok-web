import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

const milkProductName = 'Молоко пастеризоване 2,5%';
const flourProductName = 'Борошно пшеничне';
const createdProductName = 'Тестовий цукор';

const credentialsByRole = {
  owner: { username: '  OWNER.FIXTURE  ', password: ' Owner fixture ' },
  employee: {
    username: '  EMPLOYEE.FIXTURE  ',
    password: ' Employee fixture ',
  },
};

async function signIn(page, role) {
  const credentials = credentialsByRole[role];
  const discovery = page.waitForResponse('**/api/auth/me');
  await page.goto('/login');
  expect((await discovery).status()).toBe(401);
  await page.getByRole('textbox', { name: 'Логін' }).fill(credentials.username);
  await page.getByLabel('Пароль', { exact: true }).fill(credentials.password);
  const login = page.waitForResponse('**/api/auth/login');
  await page.getByRole('button', { name: 'Увійти' }).click();
  expect((await login).status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
}

async function capture(page, testInfo, name, measurements) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const screenshot = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path: screenshot });
  await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });
  await testInfo.attach(`${name}-measurements`, {
    body: JSON.stringify(measurements, null, 2),
    contentType: 'application/json',
  });
}

async function expectNoHorizontalOverflow(page) {
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
}

async function fillProductForm(page, name, packageSize = '1') {
  await page.getByLabel('Назва продукту').fill(name);
  await page.getByLabel('Категорія продукту').selectOption('GROCERY');
  await page.getByLabel('Одиниця виміру').selectOption('KG');
  await page.getByLabel('Постачальник').selectOption('1');
  await page.getByLabel('Розмір упаковки').fill(packageSize);
  await page.getByLabel('Початкова витрата за день').fill('0');
}

function productsTable(page) {
  return page.getByRole('table', { name: 'Продукти' });
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`signed-out visitors are redirected from products to login on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/products');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Вхід', exact: true }),
    ).toBeVisible();
  });

  test(`Owner searches and clears product filters on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'owner');
    await page.goto('/products');

    const main = page.getByRole('main');
    await expect(
      main.getByRole('heading', { name: 'Продукти', exact: true }),
    ).toBeVisible();
    await expect(main.getByText('6 продуктів', { exact: true })).toBeVisible();
    const rows = productsTable(page).locator('tbody tr');
    await expect(rows).toHaveCount(6);
    await expect(main.getByText('Показано 6 з 6')).toBeVisible();

    const search = page.getByLabel('Пошук продукту', { exact: true });
    const categoryGroup = page.getByRole('group', { name: 'Категорія' });
    await search.fill('ур');
    await categoryGroup.getByRole('button', { name: 'Молочка' }).click();
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toContainText('Йогурт натуральний');
    await expect(main.getByText('Показано 1 з 6')).toBeVisible();
    await expect(main.getByText('6 продуктів', { exact: true })).toBeVisible();
    await expect(
      categoryGroup.getByRole('button', { name: 'Молочка' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `products-search-${size}`, {
      size,
      viewport: page.viewportSize(),
      visibleRows: 1,
      footer: 'Показано 1 з 6',
    });

    await search.fill('молоко');
    await categoryGroup.getByRole('button', { name: 'Кава' }).click();
    await expect(main.getByText('Продуктів не знайдено')).toBeVisible();
    await main
      .getByRole('button', { name: 'Очистити фільтри' })
      .first()
      .click();
    await expect(rows).toHaveCount(6);
    await expect(search).toHaveValue('');
    await expect(
      categoryGroup.getByRole('button', { name: 'Усі' }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(main.getByText('Показано 6 з 6')).toBeVisible();
  });

  test(`Owner recovers from a visible rejection and creates one zero-stock product on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'owner');
    await page.goto('/products');

    const addProduct = page.getByRole('button', { name: 'Додати продукт' });
    await addProduct.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Новий продукт' }),
    ).toBeFocused();
    await page.getByRole('button', { name: 'Скасувати' }).press('Enter');
    await expect(addProduct).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Новий продукт' }),
    ).toBeFocused();
    await fillProductForm(page, createdProductName, '2');
    await expectNoHorizontalOverflow(page);
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await page.screenshot({
      fullPage: true,
      path: testInfo.outputPath(`product-form-${size}.png`),
    });

    const posts = [];
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        new globalThis.URL(request.url()).pathname === '/api/products'
      ) {
        posts.push(request.postDataJSON());
      }
    });
    await page.evaluate(() => {
      const fetch = globalThis.fetch;
      const serverPosts = [];
      globalThis.__t005ServerPosts = serverPosts;
      globalThis.fetch = async (resource, options) => {
        const url = new globalThis.URL(resource, globalThis.location.href);
        const method = options?.method ?? 'GET';
        if (url.pathname === '/api/products' && method === 'POST') {
          serverPosts.push(JSON.parse(options.body));
          if (serverPosts.length === 1) {
            return new globalThis.Response(
              JSON.stringify({
                type: 'https://zapasok.example/problems/validation',
                title: 'Validation failed',
                code: 'VALIDATION_FAILED',
                status: 422,
                fieldErrors: { packageSize: ['INVALID_SIZE'] },
              }),
              {
                status: 422,
                headers: { 'content-type': 'application/json' },
              },
            );
          }
        }
        return fetch(resource, options);
      };
    });

    await page.getByRole('button', { name: 'Зберегти продукт' }).click();
    await expect(
      page.getByText('Перевірте дані продукту та повторіть збереження.'),
    ).toBeVisible();
    await expect(page.getByText('Введіть число від 0,001.')).toBeVisible();
    await expect(page.getByLabel('Назва продукту')).toHaveValue(
      createdProductName,
    );
    const serverPostsAfterReject = await page.evaluate(
      () => globalThis.__t005ServerPosts,
    );
    expect(serverPostsAfterReject).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `product-rejected-${size}`, {
      size,
      viewport: page.viewportSize(),
      postAttempts: serverPostsAfterReject.length,
      retainedName: createdProductName,
    });

    await page.getByLabel('Розмір упаковки').fill('1');
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new globalThis.URL(response.url()).pathname === '/api/products' &&
        response.status() === 201,
    );
    await page.getByRole('button', { name: 'Зберегти продукт' }).click();
    const response = await saved;
    expect(await response.json()).toMatchObject({
      name: createdProductName,
      currentStock: 0,
      dailyConsumption: 0,
    });
    const serverPosts = await page.evaluate(() => globalThis.__t005ServerPosts);
    expect(serverPosts).toHaveLength(2);
    expect(serverPosts[1]).not.toHaveProperty('defaultShelfLifeDays');
    expect(posts).toHaveLength(1);
    await expect(page.getByText('Продукт створено.')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Продукти' }),
    ).toBeFocused();
    await expect(
      productsTable(page).locator('tbody tr').filter({
        hasText: createdProductName,
      }),
    ).toHaveCount(1);

    await page.goto('/stock');
    const stockRow = productsTable(page)
      .locator('tbody tr')
      .filter({ hasText: createdProductName });
    await expect(stockRow).toHaveCount(1);
    await expect(stockRow).toContainText(/0\s*кг/);

    await page.goto('/receive');
    const selection = page.locator('#receive-product');
    await selection.selectOption({ label: createdProductName });
    await expect(selection.locator('option:checked')).toHaveText(
      createdProductName,
    );
  });

  test(`Owner recovers from a failed catalog refresh after create on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'owner');
    await page.goto('/products');
    await expect(productsTable(page).locator('tbody tr')).toHaveCount(6);

    await page.evaluate(() => {
      const fetch = globalThis.fetch;
      let failNextList = false;
      globalThis.__t005ArmFailedList = () => {
        failNextList = true;
      };
      globalThis.fetch = async (resource, options) => {
        const url = new globalThis.URL(resource, globalThis.location.href);
        const method = options?.method ?? 'GET';
        if (
          failNextList &&
          url.pathname === '/api/products' &&
          method === 'GET'
        ) {
          failNextList = false;
          return new globalThis.Response(
            JSON.stringify({
              type: 'https://zapasok.example/problems/server',
              title: 'Server error',
              code: 'SERVER_ERROR',
              status: 500,
            }),
            { status: 500, headers: { 'content-type': 'application/json' } },
          );
        }
        return fetch(resource, options);
      };
    });
    await page.evaluate(() => globalThis.__t005ArmFailedList());

    await page.getByRole('button', { name: 'Додати продукт' }).click();
    await fillProductForm(page, 'Блискучий рис');
    await page.getByRole('button', { name: 'Зберегти продукт' }).click();
    const main = page.getByRole('main');
    await expect(
      main.getByText('Не вдалося завантажити дані. Спробуйте ще раз.'),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: 'Повторити' })).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `product-failed-refresh-${size}`, {
      size,
      viewport: page.viewportSize(),
      failedRefresh: true,
    });

    await page.getByRole('button', { name: 'Повторити' }).click();
    await expect(
      productsTable(page)
        .locator('tbody tr')
        .filter({ hasText: 'Блискучий рис' }),
    ).toHaveCount(1);
  });

  test(`Owner checks the catalog after a lost create response without replay on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'owner');
    await page.goto('/products');
    await expect(productsTable(page).locator('tbody tr')).toHaveCount(6);

    const posts = [];
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        new globalThis.URL(request.url()).pathname === '/api/products'
      ) {
        posts.push(request.postDataJSON());
      }
    });

    await page.evaluate(() => {
      const fetch = globalThis.fetch;
      globalThis.fetch = async (resource, options) => {
        const response = await fetch(resource, options);
        const url = new globalThis.URL(resource, globalThis.location.href);
        if (url.pathname === '/api/products' && options?.method === 'POST') {
          throw new TypeError('Simulated lost creation response');
        }
        return response;
      };
    });
    const secondProduct = 'Тестове борошно';
    await page.getByRole('button', { name: 'Додати продукт' }).press('Enter');
    await fillProductForm(page, secondProduct);
    await page.getByRole('button', { name: 'Зберегти продукт' }).press('Enter');
    await page
      .getByRole('button', { name: 'Перевірити каталог' })
      .press('Enter');
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Продукти' }),
    ).toBeFocused();
    await expect(
      productsTable(page)
        .locator('tbody tr')
        .filter({ hasText: secondProduct }),
    ).toHaveCount(1);
    expect(posts).toHaveLength(1);
  });

  test(`Owner edits a stocked product and shared pages reflect it on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'owner');
    await page.goto('/stock/42');

    const main = page.getByRole('main');
    await expect(
      main.getByRole('heading', { name: milkProductName, exact: true }),
    ).toBeVisible();
    await expect(main.locator('dd')).toHaveText(['18 л', '4 л', '4,5 дн']);
    await expect(main.getByText('Молочна ферма «Луг»')).toBeVisible();
    const batchesBefore = main
      .getByRole('region', { name: 'Партії' })
      .locator('li');
    const movementsBefore = main
      .getByRole('region', { name: 'Останні рухи' })
      .locator('li');
    await expect(batchesBefore).toHaveCount(2);
    await expect(movementsBefore).toHaveCount(3);

    await page.goto('/products');
    await expect(productsTable(page).locator('tbody tr')).toHaveCount(6);
    const puts = [];
    page.on('request', (request) => {
      if (
        request.method() === 'PUT' &&
        new globalThis.URL(request.url()).pathname === '/api/products/42'
      ) {
        puts.push(request.postDataJSON());
      }
    });

    await page
      .getByRole('button', {
        name: `Редагувати ${milkProductName}`,
      })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Редагувати продукт' }),
    ).toBeFocused();
    await expect(page.getByLabel('Назва продукту')).toHaveValue(
      milkProductName,
    );
    await expect(page.getByLabel('Одиниця виміру')).toHaveValue('L');
    await expect(page.getByLabel('Постачальник')).toHaveValue('1');
    await expect(page.getByLabel(/Початкова витрата за день/)).toHaveValue('4');
    await expect(page.getByLabel(/Термін придатності/)).toHaveValue('5');

    await page.getByLabel('Одиниця виміру').selectOption('KG');
    await page.getByLabel('Постачальник').selectOption('6');
    await page.getByLabel(/Термін придатності/).fill('');
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `product-edit-form-${size}`, {
      size,
      viewport: page.viewportSize(),
      productId: 42,
      consumptionPreserved: '4',
    });

    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new globalThis.URL(response.url()).pathname === '/api/products/42' &&
        response.status() === 200,
    );
    await page.getByRole('button', { name: 'Зберегти зміни' }).click();
    expect((await saved).status()).toBe(200);
    expect(puts).toHaveLength(1);
    expect(puts[0]).toMatchObject({
      unit: 'KG',
      supplierId: 6,
      initialDailyConsumption: 4,
    });
    expect(puts[0]).not.toHaveProperty('defaultShelfLifeDays');
    await expect(page.getByText('Продукт оновлено.')).toBeVisible();
    await expect(
      page.getByRole('main').getByRole('heading', { name: 'Продукти' }),
    ).toBeFocused();

    await page.goto('/stock/42');
    await expect(main.locator('dd')).toHaveText(['18 кг', '4 кг', '4,5 дн']);
    await expect(main.getByText('ГуртПродукт')).toBeVisible();
    await expect(main.getByText('Молочна ферма «Луг»')).toHaveCount(0);
    const batchesAfter = main
      .getByRole('region', { name: 'Партії' })
      .locator('li');
    await expect(batchesAfter).toHaveCount(2);
    await expect(batchesAfter.first()).toContainText('10 кг з 20 кг');
    await expect(batchesAfter.nth(1)).toContainText('8 кг з 10 кг');
    const movementsAfter = main
      .getByRole('region', { name: 'Останні рухи' })
      .locator('li');
    await expect(movementsAfter).toHaveCount(3);
    await expect(movementsAfter.nth(0)).toContainText('2 кг');
    await expect(movementsAfter.nth(1)).toContainText('10 кг');

    await page.goto('/receive');
    const selection = page.locator('#receive-product');
    await selection.selectOption({ label: milkProductName });
    await expect(selection.locator('option:checked')).toHaveText(
      milkProductName,
    );

    await page.goto('/shift');
    const shiftRow = page
      .getByRole('main')
      .locator('li')
      .filter({ hasText: milkProductName });
    await expect(shiftRow).toHaveCount(1);
    await expect(shiftRow).toContainText('кг · є 18');
    await expect(
      shiftRow.getByLabel(`${milkProductName} — використано`),
    ).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });

  test(`Owner cancels then confirms archival and shared pages drop the product on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'owner');
    await page.goto('/products');

    const main = page.getByRole('main');
    const rows = productsTable(page).locator('tbody tr');
    await expect(rows).toHaveCount(6);
    const flourRow = rows.filter({ hasText: flourProductName });
    const archiveTrigger = flourRow.getByRole('button', {
      name: `Архівувати ${flourProductName}`,
    });
    const deletes = [];
    page.on('request', (request) => {
      if (
        request.method() === 'DELETE' &&
        new globalThis.URL(request.url()).pathname === '/api/products/14'
      ) {
        deletes.push(request.url());
      }
    });

    await archiveTrigger.click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      `Продукт «${flourProductName}» буде архівовано. Залишок: 20 кг.`,
    );
    const cancelButton = dialog.getByRole('button', {
      name: 'Скасувати',
      exact: true,
    });
    await expect(cancelButton).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `product-archive-dialog-${size}`, {
      size,
      viewport: page.viewportSize(),
      productId: 14,
      remainingBalance: '20 кг',
    });

    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(archiveTrigger).toBeFocused();
    expect(deletes).toHaveLength(0);
    await expect(flourRow).toHaveCount(1);

    await archiveTrigger.click();
    await expect(dialog).toBeVisible();
    await expect(cancelButton).toBeFocused();
    const deleted = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new globalThis.URL(response.url()).pathname === '/api/products/14' &&
        response.status() === 204,
    );
    await dialog
      .getByRole('button', { name: 'Архівувати', exact: true })
      .click();
    expect((await deleted).status()).toBe(204);
    await expect(main.getByText('Продукт архівовано.')).toBeVisible();
    await expect(
      main.getByRole('heading', { name: 'Продукти', exact: true }),
    ).toBeFocused();
    await expect(rows).toHaveCount(5);
    expect(deletes).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `product-archived-${size}`, {
      size,
      viewport: page.viewportSize(),
      remainingRows: 5,
    });

    await page.goto('/stock');
    await expect(
      page
        .getByRole('table', { name: 'Продукти на складі' })
        .locator('tbody tr'),
    ).toHaveCount(5);
    await expect(page.getByRole('main')).not.toContainText(flourProductName);

    await page.goto('/receive');
    await expect(
      page.getByRole('heading', { name: 'Надходження', exact: true }),
    ).toBeVisible();
    const receiveOptions = page.locator('#receive-product option');
    await expect(receiveOptions).toHaveCount(6);
    await expect
      .poll(() => receiveOptions.allTextContents())
      .not.toContain(flourProductName);

    await page.goto('/shift');
    await expect(page.getByRole('main')).not.toContainText(flourProductName);

    await page.goto('/purchase');
    await expect(page.getByRole('main')).not.toContainText(flourProductName);
  });

  test(`Employee keeps shared reads, sees no administration and is denied direct writes on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'employee');

    await expect(
      page.locator(
        'a[href="/purchase"], a[href="/products"], a[href="/suppliers"]',
      ),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Адмінка' })).toHaveCount(0);

    await page.goto('/products');
    await expect(page).toHaveURL(/\/$/);
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();

    await page.goto('/stock');
    await expect(
      page
        .getByRole('table', { name: 'Продукти на складі' })
        .locator('tbody tr'),
    ).toHaveCount(6);
    await expect(page.getByRole('main')).toContainText(milkProductName);

    await page.goto('/receive');
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Надходження', exact: true }),
    ).toBeVisible();
    const receiveOptions = page.locator('#receive-product option');
    await expect(receiveOptions).toHaveCount(7);
    expect(await receiveOptions.allTextContents()).toContain(milkProductName);

    await page.goto('/shift');
    await expect(
      page.getByRole('main').locator('li').filter({ hasText: milkProductName }),
    ).toHaveCount(1);

    const denial = await page.evaluate(async () => {
      const suppliers = await globalThis.fetch('/api/suppliers');
      const created = await globalThis.fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Заборонений продукт',
          category: 'GROCERY',
          unit: 'KG',
          supplierId: 1,
          packageSize: 1,
          initialDailyConsumption: 0,
        }),
      });
      return { suppliers: suppliers.status, created: created.status };
    });
    expect(denial).toEqual({ suppliers: 403, created: 403 });
  });
}
