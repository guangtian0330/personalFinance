import { expect } from '@playwright/test';
import { test } from './local-fixture.mjs';
test('annual history survives reload and remains separate from January', async ({
  localPage: page,
}) => {
  const open = async () => {
    await page.getByText('月度预算', { exact: true }).click();
    await page.getByLabel('预算期间').selectOption('annual');
    await page.getByLabel('预算年份').fill('2024');
  };
  const save = async (amount) => {
    await page.getByLabel('预算分类', { exact: true }).selectOption('default:expense:food');
    await page.getByLabel('计划金额（CAD）').fill(amount);
    await page.getByRole('button', { name: '保存预算' }).click();
    await expect(page.getByText('预算已保存。')).toBeVisible();
    await expect(page.locator('.budget-totals')).toContainText('CAD ' + amount + '.00');
  };
  await open();
  await save('800');
  await save('900');
  await page.getByLabel('预算期间').selectOption('monthly');
  await page.getByLabel('预算月份').fill('2024-01');
  await expect(page.getByText('本月暂无生效预算。')).toBeVisible();
  await save('50');
  await page.reload();
  await open();
  await page.getByText('预算版本历史', { exact: true }).click();
  const version = (n) => page.getByRole('article', { name: '预算版本 ' + n });
  await expect(version(1)).toContainText('已替代');
  await expect(version(1)).toContainText('CAD 800.00');
  await expect(version(2)).toContainText('生效中');
  await expect(version(2)).toContainText('CAD 900.00');
  await page.getByLabel('预算期间').selectOption('monthly');
  await page.getByLabel('预算月份').fill('2024-01');
  await expect(page.locator('.budget-totals')).toContainText('CAD 50.00');
});
