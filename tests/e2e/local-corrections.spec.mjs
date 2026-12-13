import { expect } from '@playwright/test';
import { test } from './local-fixture.mjs';
test('record a card expense, refund, payment and reversal', async ({ localPage: page }) => {
  await page.getByLabel('付款账户').selectOption('demo-card-cad');
  await page.getByLabel('金额（CAD）').fill('100');
  await page.getByLabel('备注').fill('合成消费');
  await page.getByRole('button', { name: '保存记录' }).click();
  await expect(page.getByText(/记录已保存/)).toBeVisible();
  const panel = page.locator('details').filter({ hasText: '退款、冲正与信用卡还款' }).first();
  await panel.locator('summary').first().click();
  await panel.getByLabel('退款金额').fill('20');
  await panel.getByLabel('退回账户').selectOption('demo-card-cad');
  await panel.getByLabel('操作说明').fill('合成退款');
  await panel.getByText('记录退款').click();
  await expect(panel.getByRole('status')).toContainText('已记入账本');
  await panel.getByLabel('账务操作').selectOption('card-settlement');
  await panel.getByLabel('还款金额').fill('80');
  await panel.getByLabel('还款来源').selectOption('demo-checking-cad');
  await panel.getByLabel('操作说明').fill('合成还款');
  await panel.getByText('记录还款').click();
  await expect(panel.getByRole('status')).toContainText('已记入账本');
  await panel.getByLabel('账务操作').selectOption('reverse');
  const original = panel.getByRole('combobox', { name: '原交易' });
  const option = original.locator('option').filter({ hasText: '合成还款' });
  await original.selectOption(await option.getAttribute('value'));
  await panel.getByLabel('操作说明').fill('合成冲正');
  await panel.getByRole('checkbox').check();
  await panel.getByText('确认冲正', { exact: true }).click();
  await expect(panel.getByRole('status')).toContainText('已记入账本');
  await page.reload();
  await expect(page.locator('.account-list li').filter({ hasText: '信用卡' })).toContainText(
    'CAD 80.00',
  );
});
