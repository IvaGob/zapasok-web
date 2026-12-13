import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

const milkProductName = 'Молоко пастеризоване 2,5%';
const yoghurtProductName = 'Йогурт натуральний';
const linkedSupplierId = 1;
const linkedSupplierOriginalName = 'Молочна ферма «Луг»';
const linkedSupplierRenamedName = 'Молочна ферма «Лугова»';
const createdSupplierName = 'Тестовий постачальник';
const createdSupplierPhone = '+380449999999';
const createdSupplierDeliveryDays = '4';
const supplierNote = 'Дзвонити вранці';
const supplierNoteLabel = 'Примітка (необов’язково)';
const blockedArchiveMessage =
  'Активні продукти досі використовують цього постачальника, тому його не можна архівувати. Дані постачальника та продуктів не змінено.';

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

async function fillSupplierForm(
  page,
  { name, phone, deliveryDays, note = '' },
) {
  await page.getByLabel('Назва постачальника').fill(name);
  await page.getByLabel('Телефон').fill(phone);
  await page.getByLabel('Термін доставки (днів)').fill(deliveryDays);
  await page.getByLabel(supplierNoteLabel).fill(note);
}

function suppliersTable(page) {
  return page.getByRole('table', { name: 'Постачальники' });
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`signed-out visitors are redirected from suppliers to login on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto('/suppliers');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page
        .getByRole('main')
        .getByRole('heading', { name: 'Вхід', exact: true }),
    ).toBeVisible();
  });

  test(`Owner manages suppliers through create, edit, note clearing and archival on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    testInfo.setTimeout(60_000);
    await page.setViewportSize(viewport);
    await signIn(page, 'owner');
    await page.goto('/suppliers');

    const main = page.getByRole('main');
    await expect(
      main.getByRole('heading', { name: 'Постачальники', exact: true }),
    ).toBeVisible();
    await expect(
      main.getByText('6 постачальників', { exact: true }),
    ).toBeVisible();
    const rows = suppliersTable(page).locator('tbody tr');
    await expect(rows).toHaveCount(6);
    await expect(main).toContainText(linkedSupplierOriginalName);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `suppliers-list-${size}`, {
      size,
      viewport: page.viewportSize(),
      supplierRows: 6,
    });

    const addSupplier = page.getByRole('button', {
      name: 'Додати постачальника',
    });
    await addSupplier.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Новий постачальник' }),
    ).toBeFocused();
    await page.getByRole('button', { name: 'Скасувати' }).press('Enter');
    await expect(addSupplier).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(
      page.getByRole('heading', { name: 'Новий постачальник' }),
    ).toBeFocused();
    await fillSupplierForm(page, {
      name: createdSupplierName,
      phone: createdSupplierPhone,
      deliveryDays: createdSupplierDeliveryDays,
    });
    await expect(page.getByLabel(supplierNoteLabel)).toHaveValue('');
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `supplier-create-form-${size}`, {
      size,
      viewport: page.viewportSize(),
      createWithoutNote: true,
    });

    const createPosts = [];
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        new globalThis.URL(request.url()).pathname === '/api/suppliers'
      ) {
        createPosts.push(request.postDataJSON());
      }
    });
    const created = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new globalThis.URL(response.url()).pathname === '/api/suppliers' &&
        response.status() === 201,
    );
    await page.getByRole('button', { name: 'Зберегти постачальника' }).click();
    const createdResponse = await created;
    expect(createdResponse.status()).toBe(201);
    const createdSupplier = await createdResponse.json();
    expect(createdSupplier.id).toBeTruthy();
    expect(createPosts).toHaveLength(1);
    expect(createPosts[0].name).toBe(createdSupplierName);
    expect(createPosts[0].phone).toBe(createdSupplierPhone);
    expect(Object.hasOwn(createPosts[0], 'deliveryNote')).toBe(false);
    await expect(main.getByText('Постачальника створено.')).toBeVisible();
    await expect(
      main.getByRole('heading', { name: 'Постачальники', exact: true }),
    ).toBeFocused();
    await expect(rows).toHaveCount(7);
    await expect(
      main.getByText('7 постачальників', { exact: true }),
    ).toBeVisible();
    const createdRow = rows.filter({ hasText: createdSupplierName });
    await expect(createdRow).toHaveCount(1);

    await page.goto('/products');
    await page.getByRole('button', { name: 'Додати продукт' }).click();
    const supplierSelect = page.getByLabel('Постачальник');
    await expect
      .poll(() => supplierSelect.locator('option').allTextContents())
      .toContain(createdSupplierName);
    await supplierSelect.selectOption({ label: createdSupplierName });
    await expect(supplierSelect).toHaveValue(String(createdSupplier.id));

    await page.goto('/suppliers');
    await createdRow
      .getByRole('button', { name: `Редагувати ${createdSupplierName}` })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Редагувати постачальника' }),
    ).toBeFocused();
    const noteInput = page.getByLabel(supplierNoteLabel);
    await expect(noteInput).toHaveValue('');
    await noteInput.fill(supplierNote);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `supplier-edit-form-${size}`, {
      size,
      viewport: page.viewportSize(),
      noteAdded: supplierNote,
    });
    const noted = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new globalThis.URL(response.url()).pathname ===
          `/api/suppliers/${createdSupplier.id}` &&
        response.status() === 200,
    );
    await page.getByRole('button', { name: 'Зберегти зміни' }).click();
    expect((await noted).status()).toBe(200);
    await expect(main.getByText('Постачальника оновлено.')).toBeVisible();
    await expect(
      main.getByRole('heading', { name: 'Постачальники', exact: true }),
    ).toBeFocused();
    await expect(createdRow).toContainText(supplierNote);

    await createdRow
      .getByRole('button', { name: `Редагувати ${createdSupplierName}` })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Редагувати постачальника' }),
    ).toBeFocused();
    await expect(noteInput).toHaveValue(supplierNote);
    await noteInput.fill('');
    const cleared = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new globalThis.URL(response.url()).pathname ===
          `/api/suppliers/${createdSupplier.id}` &&
        response.status() === 200,
    );
    await page.getByRole('button', { name: 'Зберегти зміни' }).click();
    expect((await cleared).status()).toBe(200);
    await expect(main.getByText('Постачальника оновлено.')).toBeVisible();

    await createdRow
      .getByRole('button', { name: `Редагувати ${createdSupplierName}` })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Редагувати постачальника' }),
    ).toBeFocused();
    await expect(noteInput).toHaveValue('');
    await expect(main).not.toContainText(supplierNote);
    await page.getByRole('button', { name: 'Скасувати' }).click();
    await expect(
      main.getByRole('heading', { name: 'Постачальники', exact: true }),
    ).toBeVisible();

    await page.goto('/purchase');
    await expect(page.getByRole('main')).toContainText(
      linkedSupplierOriginalName,
    );
    await expect(page.getByRole('main')).toContainText(yoghurtProductName);

    await page.goto('/suppliers');
    const linkedRow = rows.filter({
      hasText: linkedSupplierOriginalName,
    });
    await linkedRow
      .getByRole('button', {
        name: `Редагувати ${linkedSupplierOriginalName}`,
      })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Редагувати постачальника' }),
    ).toBeFocused();
    await page
      .getByLabel('Назва постачальника')
      .fill(linkedSupplierRenamedName);
    const renamed = page.waitForResponse(
      (response) =>
        response.request().method() === 'PUT' &&
        new globalThis.URL(response.url()).pathname ===
          `/api/suppliers/${linkedSupplierId}` &&
        response.status() === 200,
    );
    await page.getByRole('button', { name: 'Зберегти зміни' }).click();
    expect((await renamed).status()).toBe(200);
    await expect(main.getByText('Постачальника оновлено.')).toBeVisible();
    await expect(
      main.getByRole('heading', { name: 'Постачальники', exact: true }),
    ).toBeFocused();
    await expect(
      main.getByText('7 постачальників', { exact: true }),
    ).toBeVisible();
    await expect(main).toContainText(linkedSupplierRenamedName);
    await expect(main).not.toContainText(linkedSupplierOriginalName);

    await page.goto('/products');
    const milkProductRow = page
      .getByRole('table', { name: 'Продукти' })
      .locator('tbody tr')
      .filter({ hasText: milkProductName });
    await expect(milkProductRow).toHaveCount(1);
    await expect(milkProductRow).toContainText(linkedSupplierRenamedName);

    await page.goto('/stock/42');
    await expect(
      page.getByRole('main').getByRole('heading', { name: milkProductName }),
    ).toBeVisible();
    await expect(page.getByRole('main').locator('dd')).toHaveText([
      '18 л',
      '4 л',
      '4,5 дн',
    ]);
    await expect(page.getByRole('main')).toContainText(
      linkedSupplierRenamedName,
    );
    await expect(page.getByRole('main')).not.toContainText(
      linkedSupplierOriginalName,
    );
    await expect(
      page
        .locator('section')
        .filter({
          has: page.getByRole('heading', { name: 'Партії', exact: true }),
        })
        .locator('li'),
    ).toHaveCount(2);
    await expect(
      page
        .locator('section')
        .filter({
          has: page.getByRole('heading', {
            name: 'Останні рухи',
            exact: true,
          }),
        })
        .locator('li'),
    ).toHaveCount(3);

    await page.goto('/receive');
    await expect(
      page.getByRole('main').getByRole('heading', {
        name: 'Надходження',
        exact: true,
      }),
    ).toBeVisible();
    const receiveOptions = page.locator('#receive-product option');
    await expect
      .poll(() => receiveOptions.allTextContents())
      .toContain(milkProductName);
    await page.locator('#receive-product').selectOption({
      label: milkProductName,
    });
    await expect(page.locator('#receive-product')).toHaveValue('42');

    await page.goto('/purchase');
    await expect(page.getByRole('main')).toContainText(
      linkedSupplierRenamedName,
    );
    await expect(page.getByRole('main')).toContainText(yoghurtProductName);
    await expect(page.getByRole('main')).not.toContainText(
      linkedSupplierOriginalName,
    );

    await page.goto('/shift');
    const shiftMilkRow = page
      .getByRole('main')
      .locator('li')
      .filter({ hasText: milkProductName });
    await expect(shiftMilkRow).toHaveCount(1);
    await expect(shiftMilkRow).toContainText('л · є 18');

    await page.goto('/suppliers');
    const renamedRow = rows.filter({
      hasText: linkedSupplierRenamedName,
    });
    const blockedArchiveTrigger = renamedRow.getByRole('button', {
      name: `Архівувати ${linkedSupplierRenamedName}`,
    });
    const linkedDeletes = [];
    page.on('request', (request) => {
      if (
        request.method() === 'DELETE' &&
        new globalThis.URL(request.url()).pathname ===
          `/api/suppliers/${linkedSupplierId}`
      ) {
        linkedDeletes.push(request.url());
      }
    });
    await blockedArchiveTrigger.click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      `Постачальника «${linkedSupplierRenamedName}» буде архівовано.`,
    );
    const cancelButton = dialog.getByRole('button', {
      name: 'Скасувати',
      exact: true,
    });
    await expect(cancelButton).toBeFocused();
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `supplier-archive-blocked-dialog-${size}`, {
      size,
      viewport: page.viewportSize(),
      supplierId: linkedSupplierId,
    });
    const blocked = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new globalThis.URL(response.url()).pathname ===
          `/api/suppliers/${linkedSupplierId}`,
    );
    await dialog
      .getByRole('button', { name: 'Архівувати', exact: true })
      .click();
    expect((await blocked).status()).toBe(409);
    await expect(dialog).toContainText(blockedArchiveMessage);
    await expect(dialog).toBeVisible();
    await expect(renamedRow).toHaveCount(1);
    expect(linkedDeletes).toHaveLength(1);
    await expect(dialog).toContainText(
      `Постачальника «${linkedSupplierRenamedName}» буде архівовано.`,
    );
    await cancelButton.click();
    await expect(dialog).toBeHidden();
    await expect(blockedArchiveTrigger).toBeFocused();

    const createdArchiveTrigger = createdRow.getByRole('button', {
      name: `Архівувати ${createdSupplierName}`,
    });
    const createdDeletes = [];
    page.on('request', (request) => {
      if (
        request.method() === 'DELETE' &&
        new globalThis.URL(request.url()).pathname ===
          `/api/suppliers/${createdSupplier.id}`
      ) {
        createdDeletes.push(request.url());
      }
    });
    await createdArchiveTrigger.click();
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      `Постачальника «${createdSupplierName}» буде архівовано.`,
    );
    await expect(cancelButton).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(createdArchiveTrigger).toBeFocused();
    expect(createdDeletes).toHaveLength(0);
    await expect(createdRow).toHaveCount(1);

    await createdArchiveTrigger.click();
    await expect(dialog).toBeVisible();
    await expect(cancelButton).toBeFocused();
    const archived = page.waitForResponse(
      (response) =>
        response.request().method() === 'DELETE' &&
        new globalThis.URL(response.url()).pathname ===
          `/api/suppliers/${createdSupplier.id}` &&
        response.status() === 204,
    );
    await dialog
      .getByRole('button', { name: 'Архівувати', exact: true })
      .click();
    expect((await archived).status()).toBe(204);
    await expect(main.getByText('Постачальника архівовано.')).toBeVisible();
    await expect(
      main.getByRole('heading', { name: 'Постачальники', exact: true }),
    ).toBeFocused();
    await expect(createdRow).toHaveCount(0);
    await expect(rows).toHaveCount(6);
    await expect(
      main.getByText('6 постачальників', { exact: true }),
    ).toBeVisible();
    expect(createdDeletes).toHaveLength(1);
    await expectNoHorizontalOverflow(page);
    await capture(page, testInfo, `supplier-archived-${size}`, {
      size,
      viewport: page.viewportSize(),
      supplierRows: 6,
    });
  });

  test(`Employee is denied suppliers administration on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await signIn(page, 'employee');
    await expect(
      page.locator(
        'a[href="/purchase"], a[href="/products"], a[href="/suppliers"]',
      ),
    ).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Адмінка' })).toHaveCount(0);

    await page.goto('/suppliers');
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

    const denial = await page.evaluate(async () => {
      const suppliers = await globalThis.fetch('/api/suppliers');
      const created = await globalThis.fetch('/api/suppliers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Заборонений постачальник',
          phone: '+380440000000',
          deliveryDays: 1,
        }),
      });
      const updated = await globalThis.fetch('/api/suppliers/1', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Заборонений постачальник',
          phone: '+380440000000',
          deliveryDays: 1,
        }),
      });
      const archived = await globalThis.fetch('/api/suppliers/1', {
        method: 'DELETE',
      });
      return {
        suppliers: suppliers.status,
        created: created.status,
        updated: updated.status,
        archived: archived.status,
      };
    });
    expect(denial).toEqual({
      suppliers: 403,
      created: 403,
      updated: 403,
      archived: 403,
    });
  });
}
