import { expect } from '@playwright/test';
import { test } from './local-fixture.mjs';
test('goal reservations expose totals, shortfall and explicit confirmation', async ({
  localPage: page,
}) => {
  const admin = page.locator('.account-admin');
  await admin.locator('summary').click();
  await admin.getByLabel('新账户名称').fill('预留专户');
  await admin.getByLabel('期初余额').fill('100');
  await admin.getByText('创建账户').click();
  await expect(page.locator('.account-list')).toContainText('预留专户');
  await page.getByRole('button', { name: '更多', exact: true }).click();
  await page.getByRole('button', { name: '打开目标管理预览' }).click();
  const panel = page.getByRole('region', { name: '目标管理' });
  await panel.getByLabel('目标模板').selectOption('car');
  await panel.getByLabel('目标金额').fill('12000');
  await panel.getByLabel('目标期限').fill('2030-08-01');
  await panel.getByRole('button', { name: '保存目标' }).click();
  const car = panel.getByRole('article', { name: '购车' });
  for (const name of ['加入队列', '激活目标', '确认激活'])
    await car.getByRole('button', { name }).click();
  await expect(car.getByText(/活跃 ·/)).toBeVisible();
  await car.getByText('资金预览', { exact: true }).click();
  await car.getByLabel('预览账户').selectOption({ label: '预留专户 · CAD' });
  await car.getByLabel('预览金额').fill('120');
  await car.getByText('检查可预留金额').click();
  await expect(car.getByText('缺口 CAD 20.00')).toBeVisible();
  await car.getByLabel('预览金额').fill('90');
  await car.getByText('检查可预留金额').click();
  await car.getByText('确认预留').click();
  await expect(car.getByText(/账户已预留 CAD 90.00/)).toBeVisible();
  await car.getByLabel('预留操作').selectOption('release');
  await car.getByLabel('预览金额').fill('30');
  await car.getByText('检查释放金额').click();
  await car.getByText('确认释放').click();
  await expect(car.getByText(/账户已预留 CAD 60.00/)).toBeVisible();
});
