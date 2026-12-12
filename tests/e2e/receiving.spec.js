import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

const flourName = 'Борошно пшеничне';
const receivedDateValue = '2026-12-11';
const expectedConfirmation = 'Підтверджено: Борошно пшеничне — 50 кг.';
const expectedPerformedBy = {
  employee: 'employee.fixture',
  owner: 'owner.fixture',
};

const roles = {
  employee: {
    label: 'Employee',
    username: '  EMPLOYEE.FIXTURE  ',
    password: ' Employee fixture ',
  },
  owner: {
    label: 'Owner',
    username: '  OWNER.FIXTURE  ',
    password: ' Owner fixture ',
  },
};

async function signIn(page, credentials) {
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

for (const [size, viewport] of Object.entries(viewports)) {
  test(`signed-out visitors are redirected from receiving to login on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);

    await page.goto('/receive');
    await expect(page).toHaveURL(/\/login$/);
    await expect(
      page.getByRole('main').getByRole('heading', {
        name: 'Вхід',
        exact: true,
      }),
    ).toBeVisible();
  });
}

for (const [roleKey, credentials] of Object.entries(roles)) {
  for (const [size, viewport] of Object.entries(viewports)) {
    test(`${credentials.label} receives flour #14 to sufficient stock on ${size} @dev-only`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(30_000);
      await page.setViewportSize(viewport);
      await signIn(page, credentials);

      await page.goto('/receive');
      await expect(page).toHaveURL(/\/receive$/);
      const main = page.getByRole('main');
      await expect(
        main.getByRole('heading', { name: 'Надходження', exact: true }),
      ).toBeVisible();

      const productSelect = main.locator('#receive-product');
      const quantityInput = main.locator('#receive-quantity');
      const receivedDateInput = main.locator('#receive-received-date');
      const expiryInput = main.locator('#receive-expiry-date');
      await expect(productSelect).toBeEnabled();
      await productSelect.selectOption({ label: flourName });
      await quantityInput.fill('30');
      await receivedDateInput.fill(receivedDateValue);
      await expect(expiryInput).toHaveValue('');

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      await capture(page, testInfo, `receiving-${roleKey}-${size}`, {
        role: credentials.label,
        size,
        viewport: page.viewportSize(),
        route: '/receive',
        productName: flourName,
        quantity: '30',
        receivedDate: receivedDateValue,
        expiryDate: '',
        overflow,
        fields: ['Продукт', 'Кількість', 'Дата надходження', 'Придатне до'],
      });
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

      const receiptPosts = [];
      page.on('request', (request) => {
        const url = new globalThis.URL(request.url());
        if (request.method() === 'POST' && url.pathname === '/api/receipts') {
          receiptPosts.push(request);
        }
      });

      const submitButton = main.getByRole('button', {
        name: 'Зберегти надходження',
      });
      await expect(submitButton).toBeEnabled();
      await submitButton.evaluate((button) => {
        button.click();
        button.click();
        button.click();
      });

      await expect(main.getByRole('status')).toContainText(
        expectedConfirmation,
      );
      await expect(
        main.getByText(expectedConfirmation, { exact: true }),
      ).toBeVisible();
      expect(receiptPosts).toHaveLength(1);

      await main.getByRole('link', { name: /Назад/ }).click();
      await expect(page).toHaveURL(/\/stock$/);
      await expect(
        main.getByRole('heading', { name: 'Склад', exact: true }),
      ).toBeVisible();
      await expect(
        main.getByText('6 продуктів · 3 потребують уваги'),
      ).toBeVisible();
      await expect(main.getByText('Показано 6 з 6')).toBeVisible();

      const rows = page
        .getByRole('table', { name: 'Продукти на складі' })
        .locator('tbody tr');
      await expect(rows).toHaveCount(6);
      const flourLink = rows
        .filter({ has: page.getByRole('link', { name: flourName }) })
        .getByRole('link', { name: flourName });
      await expect(flourLink).toHaveAttribute('href', '/stock/14');
      const flourRow = rows.filter({
        has: page.getByRole('link', { name: flourName }),
      });
      await expect(flourRow).toHaveCount(1);
      if (size === 'desktop') {
        await expect(
          flourRow.getByRole('cell', { name: '50 кг' }),
        ).toBeVisible();
        await expect(
          flourRow.getByRole('cell', { name: '5 дн' }),
        ).toBeVisible();
        await expect(
          flourRow.getByRole('cell', { name: 'Норма' }),
        ).toBeVisible();
        await expect(
          flourRow.getByText('50 кг · вистачить на 5 дн', { exact: true }),
        ).toBeHidden();
      } else {
        await expect(
          flourRow.getByText('50 кг · вистачить на 5 дн', { exact: true }),
        ).toBeVisible();
        await expect(
          flourRow.getByRole('cell', { name: 'Норма' }),
        ).toBeVisible();
      }

      await flourLink.click();
      await expect(page).toHaveURL(/\/stock\/14$/);
      await expect(
        main.getByRole('heading', { name: flourName, exact: true }),
      ).toBeVisible();
      await expect(main.locator('dd')).toHaveText(['50 кг', '10 кг', '5 дн']);

      const batchesSection = main.getByRole('region', { name: 'Партії' });
      const batchItems = batchesSection.locator('li');
      await expect(batchItems).toHaveCount(2);
      await expect(batchItems.nth(0)).toContainText('Отримано 20.11.2026');
      await expect(batchItems.nth(0)).toContainText('20 кг з 25 кг');
      const newBatch = batchItems.nth(1);
      await expect(newBatch).toContainText('Отримано 11.12.2026');
      await expect(newBatch).toContainText('Норма');
      await expect(newBatch).toContainText('30 кг з 30 кг');
      await expect(newBatch).toContainText('Термін до: —');

      const movementsSection = main.getByRole('region', {
        name: 'Останні рухи',
      });
      const movementItems = movementsSection.locator('li');
      await expect(movementItems).toHaveCount(2);
      const newMovement = movementItems.nth(0);
      await expect(newMovement).toContainText('Надійшло');
      await expect(newMovement).toContainText('30 кг');
      await expect(newMovement).toContainText('11.12.2026, 09:00');
      await expect(newMovement).toContainText(expectedPerformedBy[roleKey]);
      await expect(movementItems.nth(1)).toContainText('Використано');
      await expect(movementItems.nth(1)).toContainText('11.12.2026, 07:00');
      await expect(movementItems.nth(1)).toContainText('Іван Петренко');

      await page.goto('/');
      await expect(page).toHaveURL(/\/$/);
      const todayMain = page.getByRole('main');
      await expect(
        todayMain.getByRole('heading', { name: 'Сьогодні', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Перейти до сповіщень: 4' }),
      ).toBeVisible();

      const lowStockSection = todayMain.getByRole('region', {
        name: 'Закінчується',
      });
      await expect(lowStockSection).toContainText('1');
      const lowStockItems = lowStockSection.locator('li');
      await expect(lowStockItems).toHaveCount(1);
      await expect(lowStockItems.first()).toContainText('Цукор білий');
      await expect(lowStockItems.first()).not.toContainText(flourName);
      expect(await lowStockSection.getByText(flourName)).toHaveCount(0);

      if (roleKey === 'owner') {
        await expect(
          todayMain.getByText(
            'Список закупівель готовий: 2 постачальника, 5 позицій',
          ),
        ).toBeVisible();
        expect(
          await todayMain.getByText(/Борошно пшеничне: постачальник везе/),
        ).toHaveCount(0);
      }
    });
  }
}
