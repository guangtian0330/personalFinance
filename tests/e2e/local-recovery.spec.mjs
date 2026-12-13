import { expect } from '@playwright/test';
import { test } from './standalone-fixture.mjs';
import { readFileSync } from 'node:fs';

test('download, cancel, confirm and undo a full local snapshot', async ({
  standalone: { page, origin },
}) => {
  test.setTimeout(90000);
  const open = () => page.getByText('数据导出与备份', { exact: true }).click();
  await open();
  const section = page.getByRole('region', { name: '单机完整备份' });
  const pending = page.waitForEvent('download');
  await section.getByText('下载完整 SQLite 备份').click();
  const download = await pending;
  expect(
    readFileSync(await download.path())
      .subarray(0, 15)
      .toString(),
  ).toBe('SQLite format 3');
  const admin = page.locator('.account-admin');
  await admin.locator('summary').click();
  await admin.getByLabel('新账户名称').fill('恢复测试');
  await admin.getByText('创建账户').click();
  await expect(page.locator('.account-list')).toContainText('恢复测试');
  const select = section.getByLabel('选择快照');
  await select.selectOption(download.suggestedFilename());
  const check = section.getByText('校验所选快照');
  await check.click();
  await expect(section.getByText(/校验通过。账户 0/)).toBeVisible();
  await section.getByText('取消恢复').click();
  await expect(page.locator('.account-list')).toContainText('恢复测试');
  expect(
    (
      await page.request.post(origin + '/api/v1/private/backups/local/restore', { data: {} })
    ).status(),
  ).toBe(401);
  async function confirm() {
    await check.click();
    await section.getByRole('checkbox').check();
    await Promise.all([page.waitForEvent('load'), section.getByText('备份当前库并恢复').click()]);
  }
  await confirm();
  await expect(page.getByText('当前没有可用账户。')).toBeVisible();
  await open();
  await section.getByText('查看可恢复备份').click();
  const rollback = await select
    .locator('option')
    .filter({ hasText: '恢复前' })
    .first()
    .getAttribute('value');
  await select.selectOption(rollback);
  await confirm();
  await expect(page.locator('.account-list')).toContainText('恢复测试');
});
