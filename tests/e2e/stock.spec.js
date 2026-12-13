import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

const allProductNames = [
  'Молоко пастеризоване 2,5%',
  'Сир твердий',
  'Йогурт натуральний',
  'Кава мелена',
  'Борошно пшеничне',
  'Сироп карамель',
];
const dairyProductNames = [
  'Молоко пастеризоване 2,5%',
  'Сир твердий',
  'Йогурт натуральний',
];
const milkProductName = 'Молоко пастеризоване 2,5%';
const globalSubtitle = '6 продуктів · 4 потребують уваги';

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

function stockTable(page) {
  return page.getByRole('table', { name: 'Продукти на складі' });
}

async function visibleProductNames(page) {
  return stockTable(page).getByRole('link').allTextContents();
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`signed-out visitors are redirected from stock routes to login on ${size} @dev-only`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);

    for (const path of ['/stock', '/stock/42']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
      await expect(
        page.getByRole('main').getByRole('heading', {
          name: 'Вхід',
          exact: true,
        }),
      ).toBeVisible();
    }
  });
}

for (const [roleKey, credentials] of Object.entries(roles)) {
  for (const [size, viewport] of Object.entries(viewports)) {
    test(`${credentials.label} completes sign-in to stock search, category, product and back on ${size} @dev-only`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize(viewport);
      await signIn(page, credentials);

      const navName =
        size === 'desktop' ? 'Основна навігація' : 'Нижня навігація';
      const nav = page.getByRole('navigation', { name: navName });
      const stockNavLink = nav.getByRole('link', {
        name: 'Склад',
        exact: true,
      });
      await expect(stockNavLink).toBeVisible();
      await stockNavLink.click();
      await expect(page).toHaveURL(/\/stock$/);

      const main = page.getByRole('main');
      await expect(
        main.getByRole('heading', { name: 'Склад', exact: true }),
      ).toBeVisible();
      await expect(main.getByText(globalSubtitle)).toBeVisible();
      await expect(main.getByText('Показано 6 з 6')).toBeVisible();

      const rows = stockTable(page).locator('tbody tr');
      await expect(rows).toHaveCount(6);
      expect(await visibleProductNames(page)).toEqual(allProductNames);

      const milkRow = rows.first();
      await expect(milkRow.getByRole('link')).toHaveAttribute(
        'href',
        '/stock/42',
      );
      const receiveLink = main.getByRole('link', { name: /Надходження/ });
      if (size === 'desktop') {
        await expect(
          milkRow.getByRole('cell', { name: 'Молочка' }),
        ).toBeVisible();
        await expect(milkRow.getByRole('cell', { name: '18 л' })).toBeVisible();
        await expect(milkRow.getByRole('cell', { name: '4 л' })).toBeVisible();
        await expect(
          milkRow.getByRole('cell', { name: '4,5 дн' }),
        ).toBeVisible();
        await expect(
          milkRow.getByRole('cell', { name: '14.12.2026' }),
        ).toBeVisible();
        await expect(
          milkRow.getByRole('cell', { name: 'Норма' }),
        ).toBeVisible();
        await expect(milkRow.getByText('вистачить на 4,5 дн')).toBeHidden();
        await expect(receiveLink).toBeVisible();
        await expect(receiveLink).toHaveAttribute('href', '/receive');
      } else {
        await expect(
          milkRow.getByRole('cell', { name: 'Молочка' }),
        ).toBeHidden();
        await expect(
          milkRow.getByText('18 л · вистачить на 4,5 дн', { exact: true }),
        ).toBeVisible();
        await expect(receiveLink).toBeHidden();
      }

      await capture(page, testInfo, `stock-${roleKey}-${size}`, {
        role: credentials.label,
        size,
        viewport: page.viewportSize(),
        subtitle: globalSubtitle,
        totalCount: 6,
        attentionCount: 4,
        productNames: allProductNames,
        firstProductHref: '/stock/42',
      });

      const categoryGroup = main.getByRole('group', { name: 'Категорія' });
      const dairyButton = categoryGroup.getByRole('button', {
        name: 'Молочка',
        exact: true,
      });
      const allButton = categoryGroup.getByRole('button', {
        name: 'Усі',
        exact: true,
      });
      await dairyButton.click();
      await expect(dairyButton).toHaveAttribute('aria-pressed', 'true');
      await expect(rows).toHaveCount(3);
      expect(await visibleProductNames(page)).toEqual(dairyProductNames);
      await expect(main.getByText(globalSubtitle)).toBeVisible();
      await expect(main.getByText('Показано 3 з 6')).toBeVisible();

      const search = main.getByLabel('Пошук продукту', { exact: true });
      await search.fill('Молоко');
      await expect(rows).toHaveCount(1);
      expect(await visibleProductNames(page)).toEqual([milkProductName]);
      await expect(main.getByText(globalSubtitle)).toBeVisible();
      await expect(main.getByText('Показано 1 з 6')).toBeVisible();

      await allButton.click();
      await expect(allButton).toHaveAttribute('aria-pressed', 'true');
      await expect(dairyButton).toHaveAttribute('aria-pressed', 'false');
      await expect(search).toHaveValue('Молоко');
      await expect(rows).toHaveCount(1);
      expect(await visibleProductNames(page)).toEqual([milkProductName]);

      await search.fill('');
      await expect(rows).toHaveCount(6);
      expect(await visibleProductNames(page)).toEqual(allProductNames);
      await expect(main.getByText('Показано 6 з 6')).toBeVisible();

      if (roleKey === 'employee') {
        await expect(
          page.locator(
            'a[href="/purchase"], a[href="/products"], a[href="/suppliers"]',
          ),
        ).toHaveCount(0);
        await expect(page.getByRole('button', { name: 'Адмінка' })).toHaveCount(
          0,
        );
        for (const ownerPath of ['/purchase', '/products', '/suppliers']) {
          await page.goto(ownerPath);
          await expect(page).toHaveURL(/\/$/);
          await expect(
            page
              .getByRole('main')
              .getByRole('heading', { name: 'Сьогодні', exact: true }),
          ).toBeVisible();
        }
        await stockNavLink.click();
        await expect(page).toHaveURL(/\/stock$/);
        await expect(rows).toHaveCount(6);
      } else {
        const purchaseLink = page
          .getByRole('navigation', { name: navName })
          .getByRole('link', { name: 'Закупівля' });
        await expect(purchaseLink).toBeVisible();
        await expect(purchaseLink).toHaveAttribute('href', '/purchase');
      }

      await milkRow.getByRole('link', { name: milkProductName }).click();
      await expect(page).toHaveURL(/\/stock\/42$/);
      await expect(
        main.getByRole('heading', { name: milkProductName, exact: true }),
      ).toBeVisible();
      await expect(main.getByText('Молочка')).toBeVisible();
      await expect(main.getByText('Молочна ферма «Луг»')).toBeVisible();
      await expect(main.getByText(/Доставка:\s*2 дні/)).toBeVisible();
      await expect(
        main.getByText('Норма', { exact: true }).first(),
      ).toBeVisible();
      await expect(main.locator('dd')).toHaveText(['18 л', '4 л', '4,5 дн']);

      const batchesSection = main.getByRole('region', { name: 'Партії' });
      await expect(
        main.getByRole('heading', { name: 'Партії', exact: true }),
      ).toBeVisible();
      const batchItems = batchesSection.locator('li');
      await expect(batchItems).toHaveCount(2);
      const earliestBatch = batchItems.first();
      await expect(earliestBatch).toContainText('Отримано 08.12.2026');
      await expect(earliestBatch).toContainText('Спливає');
      await expect(earliestBatch).toContainText('10 л з 20 л');
      await expect(earliestBatch).toContainText('Термін до: 14.12.2026');
      await expect(batchItems.nth(1)).toContainText('Отримано 10.12.2026');
      await expect(batchItems.nth(1)).toContainText('8 л з 10 л');
      await expect(batchItems.nth(1)).toContainText('Термін до: —');

      const movementsSection = main.getByRole('region', {
        name: 'Останні рухи',
      });
      await expect(
        main.getByRole('heading', { name: 'Останні рухи', exact: true }),
      ).toBeVisible();
      const movementItems = movementsSection.locator('li');
      await expect(movementItems).toHaveCount(3);
      await expect(movementItems.nth(0)).toContainText('Використано');
      await expect(movementItems.nth(0)).toContainText('2 л');
      await expect(movementItems.nth(0)).toContainText('11.12.2026, 08:00');
      await expect(movementItems.nth(0)).toContainText('Олена Коваль');
      await expect(movementItems.nth(1)).toContainText('Надійшло');
      await expect(movementItems.nth(1)).toContainText('10 л');
      await expect(movementItems.nth(1)).toContainText('10.12.2026, 09:30');
      await expect(movementItems.nth(1)).toContainText('Іван Петренко');
      await expect(movementItems.nth(2)).toContainText('Зіпсовано');
      await expect(movementItems.nth(2)).toContainText('0,5 л');
      await expect(movementItems.nth(2)).toContainText('09.12.2026, 15:00');
      await expect(movementItems.nth(2)).toContainText('Олена Коваль');

      await capture(page, testInfo, `stock-product-42-${roleKey}-${size}`, {
        role: credentials.label,
        size,
        viewport: page.viewportSize(),
        route: '/stock/42',
        productName: milkProductName,
        measures: ['18 л', '4 л', '4,5 дн'],
        earliestBatch: {
          receivedDate: '08.12.2026',
          status: 'Спливає',
          balance: '10 л з 20 л',
          expiryDate: '14.12.2026',
        },
        movementCount: 3,
      });

      await main.getByRole('link', { name: /Склад/ }).click();
      await expect(page).toHaveURL(/\/stock$/);
      await expect(rows).toHaveCount(6);
      expect(await visibleProductNames(page)).toEqual(allProductNames);
      await expect(main.getByText(globalSubtitle)).toBeVisible();
      await expect(main.getByText('Показано 6 з 6')).toBeVisible();
      await expect(search).toHaveValue('');
    });
  }
}
