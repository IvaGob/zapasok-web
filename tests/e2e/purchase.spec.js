import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

const milkSupplier = 'Молочна ферма «Луг»';
const coffeeSupplier = 'Кава Плюс';
const bakerySupplier = 'Пекарня «Колос»';
const milkMessage =
  'Доброго дня! Просимо привезти:\n- Йогурт натуральний: 1 шт';
const coffeeMessage = 'Доброго дня! Просимо привезти:\n- Кава мелена: 3 кг';
const flourMessage =
  'Доброго дня! Просимо привезти:\n- Борошно пшеничне: 25 кг';
const copyAllText = [
  `${milkSupplier}\n${milkMessage}`,
  `${coffeeSupplier}\n${coffeeMessage}`,
  `${bakerySupplier}\n${flourMessage}`,
].join('\n\n');
const expectedCsv =
  [
    'Постачальник,Телефон,Днів доставки,Продукт,Кількість,Одиниця,Терміново',
    'Молочна ферма «Луг»,+380442010001,2,Йогурт натуральний,1,шт,Ні',
    'Кава Плюс,+380442010002,3,Кава мелена,3,кг,Так',
    'Пекарня «Колос»,+380442010003,1,Борошно пшеничне,25,кг,Так',
  ].join('\n') + '\n';
const subtitle = 'Сформовано 11 грудня о 08:30 · 3 постачальника, 3 позиції';

async function installControls(page) {
  await page.addInitScript(() => {
    globalThis.__copied = [];
    globalThis.__copyFailNext = false;
    globalThis.__purchaseAttempts = 0;
    globalThis.__csvStarted = false;
    globalThis.__holdCsv = false;
    globalThis.__failPurchaseOnce = false;
    try {
      if (
        globalThis.sessionStorage.getItem('t005-fail-purchase-once') === '1'
      ) {
        globalThis.__failPurchaseOnce = true;
        globalThis.sessionStorage.removeItem('t005-fail-purchase-once');
      }
    } catch {
      globalThis.__failPurchaseOnce = false;
    }
    globalThis.__csvGate = new Promise((resolve) => {
      globalThis.__releaseCsv = resolve;
    });
    try {
      Object.defineProperty(globalThis.navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: async (text) => {
            if (globalThis.__copyFailNext) {
              globalThis.__copyFailNext = false;
              throw new Error('Clipboard unavailable in fixture');
            }
            globalThis.__copied.push(text);
          },
        },
      });
    } catch {
      // The copied-text assertions surface a missing stub immediately.
    }
    const originalFetch = globalThis.fetch.bind(globalThis);
    globalThis.fetch = async (...args) => {
      const target = args[0]?.url ?? args[0];
      let pathname;
      try {
        pathname = new globalThis.URL(String(target), globalThis.location.href)
          .pathname;
      } catch {
        pathname = String(target);
      }
      if (pathname === '/api/purchase') {
        globalThis.__purchaseAttempts += 1;
        if (globalThis.__failPurchaseOnce) {
          globalThis.__failPurchaseOnce = false;
          return new globalThis.Response(
            JSON.stringify({
              type: 'about:blank',
              title: 'Service Unavailable',
              status: 503,
              code: 'SERVICE_UNAVAILABLE',
            }),
            {
              status: 503,
              headers: {
                'Content-Type': 'application/problem+json',
                'Cache-Control': 'no-store',
              },
            },
          );
        }
      }
      if (pathname === '/api/purchase/csv' && globalThis.__holdCsv) {
        globalThis.__csvStarted = true;
        await globalThis.__csvGate;
      }
      return originalFetch(...args);
    };
  });
}

async function signIn(page, username, password) {
  const discovery = page.waitForResponse('**/api/auth/me');
  await page.goto('/login');
  expect((await discovery).status()).toBe(401);
  await page.getByRole('textbox', { name: 'Логін' }).fill(username);
  await page.getByLabel('Пароль', { exact: true }).fill(password);
  const login = page.waitForResponse('**/api/auth/login');
  await page.getByRole('button', { name: 'Увійти' }).click();
  expect((await login).status()).toBe(200);
  await expect(page).toHaveURL(/\/$/);
}

function signInOwner(page) {
  return signIn(page, '  OWNER.FIXTURE  ', ' Owner fixture ');
}

function signInEmployee(page) {
  return signIn(page, '  EMPLOYEE.FIXTURE  ', ' Employee fixture ');
}

function supplierCard(page, name) {
  return page.getByRole('main').getByRole('region', { name });
}

function copiedTexts(page) {
  return page.evaluate(() => globalThis.__copied);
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

test('Owner follows Today to the purchase list, copies, downloads and prints @dev-only', async ({
  page,
}, testInfo) => {
  await page.setViewportSize(viewports.desktop);
  await installControls(page);
  await signInOwner(page);

  const openList = page.getByRole('link', { name: 'Відкрити список' });
  await expect(openList).toHaveAttribute('href', '/purchase');
  await openList.click();
  await expect(page).toHaveURL(/\/purchase$/);

  const main = page.getByRole('main');
  await expect(
    main.getByRole('heading', { name: 'Закупівля', exact: true }),
  ).toBeVisible();
  await expect(main.getByText(subtitle, { exact: true })).toBeVisible();

  const cardLabels = await main
    .locator('section[aria-label]')
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('aria-label')),
    );
  expect(cardLabels).toEqual([
    milkSupplier,
    coffeeSupplier,
    bakerySupplier,
    'Текст для постачальника',
  ]);

  const milk = supplierCard(page, milkSupplier);
  await expect(
    milk.getByText('+380442010001 · везуть 2 дні', { exact: true }),
  ).toBeVisible();
  await expect(
    milk.getByText('Йогурт натуральний', { exact: true }),
  ).toBeVisible();
  await expect(milk.getByText('1 шт', { exact: true })).toBeVisible();
  await expect(milk.getByText('Терміново', { exact: true })).toHaveCount(0);

  const coffee = supplierCard(page, coffeeSupplier);
  await expect(
    coffee.getByText('+380442010002 · везуть 3 дні', { exact: true }),
  ).toBeVisible();
  await expect(coffee.getByText('Кава мелена', { exact: true })).toBeVisible();
  await expect(coffee.getByText('3 кг', { exact: true })).toBeVisible();
  await expect(coffee.getByText('Терміново', { exact: true })).toBeVisible();

  const bakery = supplierCard(page, bakerySupplier);
  await expect(
    bakery.getByText('+380442010003 · везуть 1 день', { exact: true }),
  ).toBeVisible();
  await expect(
    bakery.getByText('Борошно пшеничне', { exact: true }),
  ).toBeVisible();
  await expect(bakery.getByText('25 кг', { exact: true })).toBeVisible();
  await expect(bakery.getByText('Терміново', { exact: true })).toBeVisible();
  await expect(main.getByText('Терміново', { exact: true })).toHaveCount(2);

  const preview = main.getByRole('region', {
    name: 'Текст для постачальника',
  });
  await preview.locator('select').selectOption({ label: coffeeSupplier });
  const previewText = main.getByRole('textbox', {
    name: 'Попередній перегляд тексту для постачальника',
  });
  await expect(previewText).toHaveValue(coffeeMessage);
  await preview
    .getByRole('button', { name: 'Скопіювати текст', exact: true })
    .click();
  await expect(main.getByText('Текст скопійовано.')).toBeVisible();
  await expect.poll(() => copiedTexts(page)).toEqual([coffeeMessage]);

  const downloadPromise = page.waitForEvent('download');
  await main.getByRole('button', { name: 'CSV' }).first().click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('purchase-2026-12-11.csv');
  const csvPath = await download.path();
  expect(readFileSync(csvPath, 'utf8')).toBe(expectedCsv);

  await capture(page, testInfo, 'purchase-desktop', {
    route: '/purchase',
    viewport: page.viewportSize(),
    suppliers: cardLabels.slice(0, 3),
    urgentPills: 2,
    copiedPreview: coffeeMessage,
    csvFilename: 'purchase-2026-12-11.csv',
    csvBytes: Buffer.byteLength(expectedCsv, 'utf8'),
  });

  try {
    await page.emulateMedia({ media: 'print' });
    await expect(
      page.getByRole('complementary', { name: 'Бічна панель' }),
    ).toBeHidden();
    await expect(
      page.getByRole('navigation', { name: 'Нижня навігація' }),
    ).toBeHidden();
    await expect(page.locator('header').first()).toBeHidden();
    await expect(preview).toBeHidden();
    await expect(main.getByRole('button', { name: 'Друк' })).toBeHidden();
    await expect(
      coffee.getByRole('button', {
        name: 'Скопіювати текст для постачальника Кава Плюс',
      }),
    ).toBeHidden();
    for (const name of [milkSupplier, coffeeSupplier, bakerySupplier]) {
      await expect(supplierCard(page, name)).toBeVisible();
    }
    await capture(page, testInfo, 'purchase-desktop-print', {
      route: '/purchase',
      media: 'print',
      viewport: page.viewportSize(),
      suppliers: [milkSupplier, coffeeSupplier, bakerySupplier],
      chromeHidden: ['sidebar', 'bottom-nav', 'header', 'preview'],
    });
  } finally {
    await page.emulateMedia({ media: 'screen' });
  }
});

test('Owner recovers from one failed purchase load in one retry and a copy failure leaves the list usable @dev-only', async ({
  page,
}) => {
  await page.setViewportSize(viewports.desktop);
  await installControls(page);
  await signInOwner(page);
  await page.evaluate(() =>
    globalThis.sessionStorage.setItem('t005-fail-purchase-once', '1'),
  );
  await page.goto('/purchase');

  const main = page.getByRole('main');
  await expect(
    main.getByText('Не вдалося завантажити дані. Спробуйте ще раз.'),
  ).toBeVisible();
  const retry = main.getByRole('button', { name: 'Спробувати ще раз' });
  await expect(retry).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => globalThis.__purchaseAttempts))
    .toBe(1);

  await page.evaluate(() => {
    globalThis.__t005marker = 'still-here';
  });
  await retry.click();

  await expect(main.getByText(subtitle, { exact: true })).toBeVisible();
  await expect(page).toHaveURL(/\/purchase$/);
  expect(await page.evaluate(() => globalThis.__t005marker)).toBe('still-here');
  await expect
    .poll(() => page.evaluate(() => globalThis.__purchaseAttempts))
    .toBe(2);
  await expect(supplierCard(page, coffeeSupplier)).toBeVisible();

  await page.evaluate(() => {
    globalThis.__copyFailNext = true;
  });
  const coffeeCopy = supplierCard(page, coffeeSupplier).getByRole('button', {
    name: `Скопіювати текст для постачальника ${coffeeSupplier}`,
  });
  await coffeeCopy.click();
  await expect(
    main.getByText('Не вдалося скопіювати текст. Спробуйте ще раз.'),
  ).toBeVisible();
  await expect(supplierCard(page, milkSupplier)).toBeVisible();
  await expect(supplierCard(page, bakerySupplier)).toBeVisible();
  await expect(main.getByText(subtitle, { exact: true })).toBeVisible();

  await coffeeCopy.click();
  await expect(main.getByText('Текст скопійовано.')).toBeVisible();
  await expect.poll(() => copiedTexts(page)).toEqual([coffeeMessage]);
});

test('Employee has no purchase link, is redirected home and makes no purchase requests @dev-only', async ({
  page,
}) => {
  const purchaseRequests = [];
  page.on('request', (request) => {
    const pathname = new globalThis.URL(request.url()).pathname;
    if (pathname === '/api/purchase' || pathname.startsWith('/api/purchase/')) {
      purchaseRequests.push(request.url());
    }
  });
  await installControls(page);
  await signInEmployee(page);

  await expect(page.getByRole('link', { name: 'Закупівля' })).toHaveCount(0);
  await page.goto('/purchase');
  await expect(page).toHaveURL(/\/$/);
  await expect(
    page
      .getByRole('main')
      .getByRole('heading', { name: 'Сьогодні', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Закупівля', exact: true }),
  ).toHaveCount(0);
  expect(purchaseRequests).toEqual([]);
});

test('session loss prevents a pending CSV download @dev-only', async ({
  page,
}) => {
  await page.setViewportSize(viewports.desktop);
  await installControls(page);
  await signInOwner(page);
  await page.goto('/purchase');

  const main = page.getByRole('main');
  await expect(main.getByText(subtitle, { exact: true })).toBeVisible();

  await page.evaluate(() => {
    globalThis.__holdCsv = true;
  });
  await main.getByRole('button', { name: 'CSV' }).first().click();
  await expect
    .poll(() => page.evaluate(() => globalThis.__csvStarted))
    .toBe(true);

  const signOut = page
    .getByRole('complementary', { name: 'Бічна панель' })
    .getByRole('button', { name: /Вийти|Виходимо/ });
  await expect(signOut).toBeVisible();
  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('heading', { name: 'Вхід' })).toBeVisible();

  const downloadOutcome = page
    .waitForEvent('download', { timeout: 3000 })
    .then((download) => `downloaded:${download.suggestedFilename()}`)
    .catch(() => 'none');
  await page.evaluate(() => {
    globalThis.__holdCsv = false;
    globalThis.__releaseCsv();
  });
  expect(await downloadOutcome).toBe('none');
  await expect(
    page.getByRole('heading', { name: 'Закупівля', exact: true }),
  ).toHaveCount(0);
});

test('Owner copies all purchase messages from mobile actions @dev-only', async ({
  page,
}, testInfo) => {
  await page.setViewportSize(viewports.mobile);
  await installControls(page);
  await signInOwner(page);
  await page.goto('/purchase');

  const main = page.getByRole('main');
  await expect(main.getByText(subtitle, { exact: true })).toBeVisible();
  for (const name of [milkSupplier, coffeeSupplier, bakerySupplier]) {
    await expect(supplierCard(page, name)).toBeVisible();
  }
  await expect(
    main.getByRole('region', { name: 'Текст для постачальника' }),
  ).toBeHidden();

  const copyAll = main.getByRole('button', { name: 'Скопіювати все' });
  await expect(copyAll).toBeVisible();
  await copyAll.click();
  await expect(main.getByText('Текст скопійовано.')).toBeVisible();
  await expect.poll(() => copiedTexts(page)).toEqual([copyAllText]);

  await capture(page, testInfo, 'purchase-mobile', {
    route: '/purchase',
    viewport: page.viewportSize(),
    copiedChars: copyAllText.length,
  });
});
