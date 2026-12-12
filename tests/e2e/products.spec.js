import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

const product = 'Тестовий цукор';

async function fillProductForm(page, name) {
  await page.getByLabel('Назва продукту').fill(name);
  await page.getByLabel('Категорія продукту').selectOption('GROCERY');
  await page.getByLabel('Одиниця виміру').selectOption('KG');
  await page.getByLabel('Постачальник').selectOption('1');
  await page.getByLabel('Розмір упаковки').fill('1');
  await page.getByLabel('Початкова витрата за день').fill('0');
}

for (const [size, viewport] of Object.entries(viewports)) {
  test(`Owner creates one zero-stock product on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);
    await page.goto('/login');
    await page.getByRole('textbox', { name: 'Логін' }).fill('owner.fixture');
    await page.getByLabel('Пароль', { exact: true }).fill(' Owner fixture ');
    await page.getByRole('button', { name: 'Увійти' }).click();
    await expect(page).toHaveURL(/\/$/);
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
    await fillProductForm(page, product);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
    ).toBe(true);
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
    const saved = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        new globalThis.URL(response.url()).pathname === '/api/products',
    );
    await page.getByRole('button', { name: 'Зберегти продукт' }).press('Enter');
    const response = await saved;
    expect(response.status()).toBe(201);
    expect(await response.json()).toMatchObject({
      name: product,
      currentStock: 0,
      dailyConsumption: 0,
    });
    expect(posts).toHaveLength(1);
    expect(posts[0]).not.toHaveProperty('defaultShelfLifeDays');
    await expect(page.getByText('Продукт створено.')).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Продукти' })).toBeFocused();
    await expect(
      page.getByRole('row').filter({ hasText: product }),
    ).toHaveCount(1);

    await page.goto('/stock');
    const stockRow = page.getByRole('row').filter({ hasText: product });
    await expect(stockRow).toContainText(/0\s*кг/);

    await page.goto('/receive');
    const selection = page.locator('#receive-product');
    await selection.selectOption({ label: product });
    await expect(selection.locator('option:checked')).toHaveText(product);

    await page.goto('/products');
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
    await addProduct.press('Enter');
    await fillProductForm(page, secondProduct);
    await page.getByRole('button', { name: 'Зберегти продукт' }).press('Enter');
    await page
      .getByRole('button', { name: 'Перевірити каталог' })
      .press('Enter');
    await expect(page.getByRole('heading', { name: 'Продукти' })).toBeFocused();
    await expect(
      page.getByRole('row').filter({ hasText: secondProduct }),
    ).toHaveCount(1);
    expect(posts).toHaveLength(2);
  });
}
