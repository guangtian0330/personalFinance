import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

test('M04-05 creates goal presets and previews funding without changing state', async ({
  page,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m04-05-e2e-'));
  const fixture = spawn(process.execPath, ['apps/api/dist/dev.js'], {
    env: {
      ...process.env,
      APP_ENV: 'development',
      NODE_ENV: 'development',
      MOCK_AUTH: 'true',
      PORT: '8788',
      FINPATH_SQLITE_PATH: join(directory, 'ledger.sqlite3'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  for (const stream of [fixture.stdout, fixture.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (data) => {
      output += data;
    });
  }
  try {
    await expect
      .poll(() => output.includes('http://127.0.0.1:8788/health'), { timeout: 10000 })
      .toBe(true);
    await page.route('**/api/v1/private/**', async (route) => {
      const target = new URL(route.request().url());
      target.port = '8788';
      await route.fulfill({ response: await route.fetch({ url: target.toString() }) });
    });

    await page.goto('/');
    const open = page.getByText('目标管理（预览）', { exact: true });
    await page.getByRole('button', { name: '更多', exact: true }).click();
    await page.getByRole('button', { name: '打开目标管理预览' }).focus();
    await page.keyboard.press('Enter');
    await expect(open).toBeFocused();
    const panel = page.getByRole('region', { name: '目标管理' });
    await panel.getByLabel('目标模板').selectOption('car');
    await panel.getByLabel('目标金额').fill('12000');
    await panel.getByLabel('目标期限').fill('2028-08-01');
    await panel.getByRole('button', { name: '保存目标' }).click();
    const car = panel.getByRole('article', { name: '购车' });
    await expect(car.getByText('期限 2028-08-01')).toBeVisible();
    await car.getByRole('button', { name: '加入队列' }).click();
    await car.getByRole('button', { name: '激活目标' }).click();
    await expect(panel.getByText('激活「购车」？')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(panel.getByRole('button', { name: '确认激活' })).toBeFocused();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(car.getByRole('button', { name: '激活目标' })).toBeFocused();
    await expect(car.getByText('排队中 · CAD 12,000.00')).toBeVisible();
    await car.getByRole('button', { name: '激活目标' }).click();
    await panel.getByRole('button', { name: '确认激活' }).click();
    await expect(panel.getByText('活跃目标 1 / 3')).toBeVisible();

    await car.getByText('资金预览', { exact: true }).click();
    await car.getByLabel('预览账户').selectOption('demo-card-cad');
    await car.getByLabel('预览金额').fill('50');
    await car.getByRole('button', { name: '检查可预留金额' }).click();
    await expect(car.getByText('该账户的资金不可用于预留。')).toBeVisible();
    await car.getByLabel('预览账户').selectOption('demo-checking-cad');
    await car.getByRole('button', { name: '检查可预留金额' }).click();
    await expect(car.getByText('账户可预留余额不足。')).toBeVisible();
    await expect(car.getByText('活跃 · CAD 12,000.00')).toBeVisible();

    await panel.getByLabel('目标模板').selectOption('wedding');
    await panel.getByLabel('目标金额').fill('3000');
    await panel.getByLabel('目标期限').fill('2028-10-21');
    await panel.getByLabel('组件 1 金额').fill('2000');
    await panel.getByLabel('组件 2 金额').fill('1000');
    await panel.getByRole('button', { name: '保存目标' }).click();
    const wedding = panel.getByRole('article', { name: '婚礼' });
    await expect(wedding.getByText('仪式 · CAD 2,000.00')).toBeVisible();
    await expect(wedding.getByText('蜜月 · CAD 1,000.00')).toBeVisible();
    await expect(wedding.getByText('期限 2028-10-21')).toBeVisible();

    await page.reload();
    await open.click();
    await expect(car.getByText('活跃 · CAD 12,000.00')).toBeVisible();
    await expect(wedding.getByText('蜜月 · CAD 1,000.00')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
  } catch (error) {
    throw new Error(`Goal management scenario failed. API output: ${output}`, { cause: error });
  } finally {
    if (fixture.exitCode === null) {
      const exited = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
