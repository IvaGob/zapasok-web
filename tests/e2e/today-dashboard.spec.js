import { expect, test } from '@playwright/test';
import { viewports } from './fixtures/viewports.js';

for (const [size, viewport] of Object.entries(viewports)) {
  test(`signed-in Owner sees the populated Today dashboard on ${size} @dev-only`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize(viewport);

    const discovery = page.waitForResponse('**/api/auth/me');
    await page.goto('/login');
    expect((await discovery).status()).toBe(401);
    await page
      .getByRole('textbox', { name: 'Логін' })
      .fill('  OWNER.FIXTURE  ');
    await page.getByLabel('Пароль', { exact: true }).fill(' Owner fixture ');
    const login = page.waitForResponse('**/api/auth/login');
    await page.getByRole('button', { name: 'Увійти' }).click();
    expect((await login).status()).toBe(200);

    await expect(page).toHaveURL(/\/$/);
    await expect(
      page.getByRole('heading', { name: 'Сьогодні', exact: true }),
    ).toBeVisible();
    const updatedAt = page.getByText(/дані оновлено о 08:30/);
    if (size === 'desktop') {
      await expect(updatedAt).toBeVisible();
    } else {
      await expect(updatedAt).toBeHidden();
    }
    await expect(
      page.getByRole('link', { name: 'Перейти до сповіщень: 5' }),
    ).toBeVisible();
    await expect(page.getByText('Молоко пастеризоване')).toBeVisible();
    await expect(page.getByText(/прострочено на 2 дні/)).toBeVisible();
    await expect(page.getByText('Йогурт натуральний')).toBeVisible();
    await expect(page.getByText(/Не встигнете 1 шт з 6/)).toBeVisible();
    await expect(page.getByText('Цукор білий')).toBeVisible();
    await expect(page.getByText(/купити 20 кг/)).toBeVisible();
    await expect(
      page.getByText('Список закупівель готовий: 2 постачальника, 5 позицій'),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', {
        name: 'Витрата Борошно пшеничне за 14 днів',
      }),
    ).toBeVisible();
    await expect(
      page.getByText('Середнє за 7 днів: 2 кг на день'),
    ).toBeVisible();

    const workflow = page.getByRole('link', { name: 'Відкрити список' });
    await expect(workflow).toHaveAttribute('href', '/purchase');
    if (size === 'desktop') {
      const shift = page.getByRole('link', { name: 'Закрити зміну' });
      await expect(shift).toBeVisible();
      await expect(shift).toHaveAttribute('href', '/shift');
    } else {
      await expect(
        page.getByRole('navigation', { name: 'Нижня навігація' }),
      ).toBeVisible();
      await expect(
        page.getByRole('link', { name: 'Зміна' }).first(),
      ).toBeVisible();
    }

    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    const screenshot = testInfo.outputPath(`today-dashboard-${size}.png`);
    await page.screenshot({ path: screenshot });
    await testInfo.attach(`today-dashboard-${size}`, {
      path: screenshot,
      contentType: 'image/png',
    });
    await testInfo.attach(`today-dashboard-${size}-measurements`, {
      body: JSON.stringify(
        {
          route: '/',
          viewport: page.viewportSize(),
          workflowHref: await workflow.getAttribute('href'),
        },
        null,
        2,
      ),
      contentType: 'application/json',
    });

    await workflow.click();
    await expect(page).toHaveURL(/\/purchase$/);
    await expect(
      page.getByRole('heading', { name: 'Закупівля' }),
    ).toBeVisible();
  });
}
