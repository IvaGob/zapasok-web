import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

const milkName = 'Молоко пастеризоване 2,5%';
const milkId = 42;
const flourName = 'Борошно пшеничне';
const usedQuantity = '1,5';
const spoiledQuantity = '0,5';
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
  await page.screenshot({ path: screenshot, fullPage: true });
  await testInfo.attach(name, { path: screenshot, contentType: 'image/png' });
  await testInfo.attach(`${name}-measurements`, {
    body: JSON.stringify(measurements, null, 2),
    contentType: 'application/json',
  });
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`signed-out visitors are redirected from shift closing to login on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);

    await page.goto('/shift');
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
    test(`${credentials.label} closes a mixed shift and revisits fresh inventory on ${size} @dev-only`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(30_000);
      await page.setViewportSize(viewport);
      await signIn(page, credentials);
      const performedBy = expectedPerformedBy[roleKey];

      if (roleKey === 'employee') {
        await expect(
          page.locator(
            'a[href="/purchase"], a[href="/products"], a[href="/suppliers"]',
          ),
        ).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Адмінка' })).toHaveCount(
          0,
        );
        await page.goto('/purchase');
        await expect(page).toHaveURL(/\/$/);
        await expect(
          page
            .getByRole('main')
            .getByRole('heading', { name: 'Сьогодні', exact: true }),
        ).toBeVisible();
      } else {
        const navigationName =
          size === 'desktop' ? 'Основна навігація' : 'Нижня навігація';
        await expect(
          page
            .getByRole('navigation', { name: navigationName })
            .getByRole('link', { name: 'Закупівля' }),
        ).toBeVisible();
      }

      await page.goto('/shift');
      await expect(page).toHaveURL(/\/shift$/);
      const main = page.getByRole('main');
      await expect(
        main.getByRole('heading', { name: 'Закриття зміни', exact: true }),
      ).toBeVisible();
      await expect(
        main.locator('p').filter({ hasText: performedBy }),
      ).toBeVisible();

      const milkRow = main.locator('li').filter({ hasText: milkName });
      await expect(milkRow).toHaveCount(1);
      await expect(milkRow).toContainText('л · є 18');
      const usedInput = milkRow.getByLabel(`${milkName} — використано`);
      const spoiledInput = milkRow.getByLabel(`${milkName} — зіпсовано`);
      await usedInput.fill(usedQuantity);
      await spoiledInput.fill(spoiledQuantity);
      await expect(
        main.locator('p').filter({ hasText: 'Заповнено 1 з 6' }),
      ).toContainText('Заповнено 1 з 6 · зіпсовано 1 позицію');

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      await capture(page, testInfo, `shift-${roleKey}-${size}`, {
        role: credentials.label,
        size,
        viewport: page.viewportSize(),
        route: '/shift',
        productName: milkName,
        usedQuantity,
        spoiledQuantity,
        stockBefore: '18 л',
        stockAfter: '16 л',
        overflow,
      });
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

      const shiftPosts = [];
      page.on('request', (request) => {
        const url = new globalThis.URL(request.url());
        if (
          request.method() === 'POST' &&
          url.pathname === '/api/shift-close'
        ) {
          shiftPosts.push(request);
        }
      });

      const submitButton = main.getByRole('button', {
        name: 'Зберегти зміну',
      });
      await expect(submitButton).toBeEnabled();
      await submitButton.evaluate((button) => {
        button.click();
        button.click();
        button.click();
      });

      const confirmation = main
        .getByRole('status')
        .filter({ hasText: 'Підтверджено:' });
      await expect(confirmation).toContainText('Підтверджено: закрито 11.12');
      await expect(confirmation).toContainText(performedBy);
      await expect(confirmation).toContainText('оброблено 1 позицію');
      await expect(confirmation).toContainText('зіпсовано 1 позицію');
      expect(shiftPosts).toHaveLength(1);

      await expect(milkRow).toContainText('л · є 16');
      await expect(usedInput).toHaveValue('');
      await expect(spoiledInput).toHaveValue('');
      await expect(submitButton).toBeDisabled();

      await page.goto('/stock');
      await expect(page).toHaveURL(/\/stock$/);
      await expect(
        main.getByRole('heading', { name: 'Склад', exact: true }),
      ).toBeVisible();
      await expect(
        main.getByText('6 продуктів · 5 потребують уваги'),
      ).toBeVisible();
      await expect(main.getByText('Показано 6 з 6')).toBeVisible();

      const rows = page
        .getByRole('table', { name: 'Продукти на складі' })
        .locator('tbody tr');
      await expect(rows).toHaveCount(6);
      const milkLink = rows
        .filter({ has: page.getByRole('link', { name: milkName }) })
        .getByRole('link', { name: milkName });
      await expect(milkLink).toHaveAttribute('href', `/stock/${milkId}`);
      const milkStockRow = rows.filter({
        has: page.getByRole('link', { name: milkName }),
      });
      await expect(milkStockRow).toHaveCount(1);
      const flourStockRow = rows.filter({
        has: page.getByRole('link', { name: flourName }),
      });
      await expect(flourStockRow).toHaveCount(1);
      if (size === 'desktop') {
        await expect(
          milkStockRow.getByRole('cell', { name: '16 л' }),
        ).toBeVisible();
        await expect(
          milkStockRow.getByRole('cell', { name: 'Мало' }),
        ).toBeVisible();
        await expect(
          flourStockRow.getByRole('cell', { name: '20 кг' }),
        ).toBeVisible();
      } else {
        await expect(
          milkStockRow.getByText('16 л · вистачить на 4 дн', { exact: true }),
        ).toBeVisible();
        await expect(
          flourStockRow.getByText('20 кг · вистачить на 2 дн', {
            exact: true,
          }),
        ).toBeVisible();
      }

      await milkLink.click();
      await expect(page).toHaveURL(new RegExp(`/stock/${milkId}$`));
      await expect(
        main.getByRole('heading', { name: milkName, exact: true }),
      ).toBeVisible();
      await expect(main.locator('dd')).toHaveText(['16 л', '4 л', '4 дн']);

      const batchesSection = main.getByRole('region', { name: 'Партії' });
      const batchItems = batchesSection.locator('li');
      await expect(batchItems).toHaveCount(2);
      await expect(batchItems.nth(0)).toContainText('Отримано 08.12.2026');
      await expect(batchItems.nth(0)).toContainText('8 л з 20 л');
      await expect(batchItems.nth(0)).toContainText('Термін до: 14.12.2026');
      await expect(batchItems.nth(1)).toContainText('Отримано 10.12.2026');
      await expect(batchItems.nth(1)).toContainText('8 л з 10 л');
      await expect(batchItems.nth(1)).toContainText('Термін до: —');

      const movementsSection = main.getByRole('region', {
        name: 'Останні рухи',
      });
      const movementItems = movementsSection.locator('li');
      await expect(movementItems).toHaveCount(5);
      await expect(movementItems.nth(0)).toContainText('Зіпсовано');
      await expect(movementItems.nth(0)).toContainText('0,5 л');
      await expect(movementItems.nth(0)).toContainText('11.12.2026, 12:00');
      await expect(movementItems.nth(0)).toContainText(performedBy);
      await expect(movementItems.nth(1)).toContainText('Використано');
      await expect(movementItems.nth(1)).toContainText('1,5 л');
      await expect(movementItems.nth(1)).toContainText('11.12.2026, 12:00');
      await expect(movementItems.nth(1)).toContainText(performedBy);
      await expect(movementItems.nth(2)).toContainText('Використано');
      await expect(movementItems.nth(2)).toContainText('2 л');
      await expect(movementItems.nth(2)).toContainText('11.12.2026, 08:00');
      await expect(movementItems.nth(2)).toContainText('Олена Коваль');

      await page.goto('/');
      await expect(page).toHaveURL(/\/$/);
      await expect(
        main.getByRole('heading', { name: 'Сьогодні', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Перейти до сповіщень: 6' }),
      ).toBeVisible();

      const lowStockSection = main.getByRole('region', {
        name: 'Закінчується',
      });
      await expect(lowStockSection.locator('li')).toHaveCount(3);
      await expect(lowStockSection).toContainText(milkName);
      await expect(lowStockSection).toContainText(flourName);

      await page.goto('/shift');
      await expect(page).toHaveURL(/\/shift$/);
      await expect(
        main.getByRole('heading', { name: 'Закриття зміни', exact: true }),
      ).toBeVisible();
      await expect(
        main.locator('li').filter({ hasText: milkName }),
      ).toContainText('л · є 16');
    });
  }
}

for (const [roleKey, credentials] of Object.entries(roles)) {
  for (const [size, viewport] of Object.entries(viewports)) {
    test(`${credentials.label} seeded 5l to 3l shift crosses low-stock threshold on ${size} @dev-only`, async ({
      page,
    }, testInfo) => {
      test.setTimeout(30_000);
      const partition = randomUUID();
      await page.addInitScript(
        ({ partition: partitionSelector, seed }) => {
          globalThis.sessionStorage.setItem(
            'zapasok-mock-partition',
            partitionSelector,
          );
          globalThis.sessionStorage.setItem('zapasok-mock-seed', seed);
        },
        { partition, seed: 'shift-5l' },
      );
      await page.setViewportSize(viewport);
      await signIn(page, credentials);
      const performedBy = expectedPerformedBy[roleKey];
      const main = page.getByRole('main');

      await expect(
        page.getByRole('link', { name: 'Перейти до сповіщень: 5' }),
      ).toBeVisible();
      const baselineLowStock = main.getByRole('region', {
        name: 'Закінчується',
      });
      await expect(baselineLowStock.locator('li')).toHaveCount(2);
      await expect(baselineLowStock).not.toContainText(milkName);

      await page.goto('/stock');
      await expect(page).toHaveURL(/\/stock$/);
      await expect(
        main.getByText('6 продуктів · 4 потребують уваги'),
      ).toBeVisible();
      const baselineRows = page
        .getByRole('table', { name: 'Продукти на складі' })
        .locator('tbody tr');
      const baselineMilkRow = baselineRows.filter({
        has: page.getByRole('link', { name: milkName }),
      });
      await expect(baselineMilkRow).toHaveCount(1);
      if (size === 'desktop') {
        await expect(
          baselineMilkRow.getByRole('cell', { name: '5 л' }),
        ).toBeVisible();
        await expect(
          baselineMilkRow.getByRole('cell', { name: '1 л' }),
        ).toBeVisible();
        await expect(
          baselineMilkRow.getByRole('cell', { name: '5 дн' }),
        ).toBeVisible();
      } else {
        await expect(
          baselineMilkRow.getByText('5 л · вистачить на 5 дн', {
            exact: true,
          }),
        ).toBeVisible();
      }

      await page.goto('/shift');
      await expect(page).toHaveURL(/\/shift$/);
      await expect(
        main.getByRole('heading', { name: 'Закриття зміни', exact: true }),
      ).toBeVisible();
      const milkRow = main.locator('li').filter({ hasText: milkName });
      await expect(milkRow).toHaveCount(1);
      await expect(milkRow).toContainText('л · є 5');
      const usedInput = milkRow.getByLabel(`${milkName} — використано`);
      const spoiledInput = milkRow.getByLabel(`${milkName} — зіпсовано`);
      await usedInput.fill(usedQuantity);
      await spoiledInput.fill(spoiledQuantity);
      await expect(
        main.locator('p').filter({ hasText: 'Заповнено 1 з 6' }),
      ).toContainText('Заповнено 1 з 6 · зіпсовано 1 позицію');

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      await capture(page, testInfo, `shift-5l-${roleKey}-${size}`, {
        role: credentials.label,
        size,
        viewport: page.viewportSize(),
        route: '/shift',
        productName: milkName,
        usedQuantity,
        spoiledQuantity,
        stockBefore: '5 л',
        stockAfter: '3 л',
        seed: 'shift-5l',
        partition,
        overflow,
      });
      expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth);

      const shiftPosts = [];
      page.on('request', (request) => {
        const url = new globalThis.URL(request.url());
        if (
          request.method() === 'POST' &&
          url.pathname === '/api/shift-close'
        ) {
          shiftPosts.push(request);
        }
      });
      const submitButton = main.getByRole('button', {
        name: 'Зберегти зміну',
      });
      await expect(submitButton).toBeEnabled();
      await submitButton.evaluate((button) => {
        button.click();
        button.click();
        button.click();
      });

      const confirmation = main
        .getByRole('status')
        .filter({ hasText: 'Підтверджено:' });
      await expect(confirmation).toContainText('Підтверджено: закрито 11.12');
      await expect(confirmation).toContainText(performedBy);
      await expect(confirmation).toContainText('оброблено 1 позицію');
      await expect(confirmation).toContainText('зіпсовано 1 позицію');
      expect(shiftPosts).toHaveLength(1);

      await expect(milkRow).toContainText('л · є 3');
      await expect(usedInput).toHaveValue('');
      await expect(spoiledInput).toHaveValue('');
      await expect(submitButton).toBeDisabled();

      await page.goto('/stock');
      await expect(page).toHaveURL(/\/stock$/);
      await expect(
        main.getByRole('heading', { name: 'Склад', exact: true }),
      ).toBeVisible();
      await expect(
        main.getByText('6 продуктів · 5 потребують уваги'),
      ).toBeVisible();
      await expect(main.getByText('Показано 6 з 6')).toBeVisible();

      const rows = page
        .getByRole('table', { name: 'Продукти на складі' })
        .locator('tbody tr');
      await expect(rows).toHaveCount(6);
      const milkLink = rows
        .filter({ has: page.getByRole('link', { name: milkName }) })
        .getByRole('link', { name: milkName });
      await expect(milkLink).toHaveAttribute('href', `/stock/${milkId}`);
      const milkStockRow = rows.filter({
        has: page.getByRole('link', { name: milkName }),
      });
      await expect(milkStockRow).toHaveCount(1);
      const flourStockRow = rows.filter({
        has: page.getByRole('link', { name: flourName }),
      });
      await expect(flourStockRow).toHaveCount(1);
      if (size === 'desktop') {
        await expect(
          milkStockRow.getByRole('cell', { name: '3 л' }),
        ).toBeVisible();
        await expect(
          milkStockRow.getByRole('cell', { name: '1 л' }),
        ).toBeVisible();
        await expect(
          milkStockRow.getByRole('cell', { name: 'Мало' }),
        ).toBeVisible();
        await expect(
          flourStockRow.getByRole('cell', { name: '20 кг' }),
        ).toBeVisible();
      } else {
        await expect(
          milkStockRow.getByText('3 л · вистачить на 3 дн', { exact: true }),
        ).toBeVisible();
        await expect(
          flourStockRow.getByText('20 кг · вистачить на 2 дн', {
            exact: true,
          }),
        ).toBeVisible();
      }

      await milkLink.click();
      await expect(page).toHaveURL(new RegExp(`/stock/${milkId}$`));
      await expect(
        main.getByRole('heading', { name: milkName, exact: true }),
      ).toBeVisible();
      await expect(main.locator('dd')).toHaveText(['3 л', '1 л', '3 дн']);

      const batchItems = main
        .getByRole('region', { name: 'Партії' })
        .locator('li');
      await expect(batchItems).toHaveCount(2);
      await expect(batchItems.nth(0)).toContainText('Отримано 08.12.2026');
      await expect(batchItems.nth(0)).toContainText('1 л з 3 л');
      await expect(batchItems.nth(0)).toContainText('Термін до: 14.12.2026');
      await expect(batchItems.nth(1)).toContainText('Отримано 10.12.2026');
      await expect(batchItems.nth(1)).toContainText('2 л з 2 л');
      await expect(batchItems.nth(1)).toContainText('Термін до: —');

      const movementItems = main
        .getByRole('region', { name: 'Останні рухи' })
        .locator('li');
      await expect(movementItems).toHaveCount(2);
      await expect(movementItems.nth(0)).toContainText('Зіпсовано');
      await expect(movementItems.nth(0)).toContainText('0,5 л');
      await expect(movementItems.nth(0)).toContainText('11.12.2026, 12:00');
      await expect(movementItems.nth(0)).toContainText(performedBy);
      await expect(movementItems.nth(1)).toContainText('Використано');
      await expect(movementItems.nth(1)).toContainText('1,5 л');
      await expect(movementItems.nth(1)).toContainText('11.12.2026, 12:00');
      await expect(movementItems.nth(1)).toContainText(performedBy);

      await page.goto('/');
      await expect(page).toHaveURL(/\/$/);
      await expect(
        main.getByRole('heading', { name: 'Сьогодні', exact: true }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Перейти до сповіщень: 6' }),
      ).toBeVisible();
      const lowStockSection = main.getByRole('region', {
        name: 'Закінчується',
      });
      await expect(lowStockSection.locator('li')).toHaveCount(3);
      await expect(lowStockSection).toContainText(milkName);
      await expect(lowStockSection).toContainText(flourName);

      await page.goto('/shift');
      await expect(page).toHaveURL(/\/shift$/);
      await expect(
        main.getByRole('heading', { name: 'Закриття зміни', exact: true }),
      ).toBeVisible();
      await expect(
        main.locator('li').filter({ hasText: milkName }),
      ).toContainText('л · є 3');
    });
  }
}
