import { expect } from '@playwright/test';
import { test } from './standalone-fixture.mjs';
test('standalone owner creates an account from empty, demo is isolated and restart keeps data', async ({
  standalone: { page, start, origin },
}) => {
  await expect(page.getByText('当前没有可用账户。')).toBeVisible();
  await expect(page.getByLabel('预算归类（选填）')).toBeVisible();
  const panel = page.locator('.account-admin');
  await panel.locator('summary').click();
  await panel.getByLabel('新账户名称').fill('独立账户');
  await panel.getByText('创建账户').click();
  await expect(page.locator('.account-list')).toContainText('独立账户');
  expect((await page.request.get(origin + '/auth')).status()).toBe(404);
  await start(true);
  await expect(page.locator('.account-list')).toContainText('日常账户');
  await expect(page.locator('.account-list')).not.toContainText('独立账户');
  await start();
  await expect(page.locator('.account-list li')).toHaveCount(1);
  await expect(page.locator('.account-list')).toContainText('独立账户');
});
