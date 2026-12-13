import { expect } from '@playwright/test';
import { test } from './local-fixture.mjs';
test('local owner manages accounts and opening balances', async ({ localPage: page }) => {
  const panel = page.locator('.account-admin');
  await panel.locator('summary').click();
  const name = panel.getByLabel('新账户名称');
  await name.fill('本地现金');
  await panel.getByLabel('期初余额').fill('12.34');
  await panel.getByText('创建账户').click();
  await expect(page.locator('.account-list li').filter({ hasText: '本地现金' })).toContainText(
    'CAD 12.34',
  );
  await name.fill('备用账户');
  await panel.getByText('创建账户').click();
  const row = panel.locator('form').filter({ hasText: '备用账户' });
  await row.locator('input').fill('新名称');
  await row.getByText('保存名称').click();
  await panel.locator('form').filter({ hasText: '新名称' }).getByText('归档').click();
  await panel.getByText(/恢复账户 新名称/).click();
  await page.reload();
  await expect(page.locator('.account-list')).toContainText('新名称');
});
