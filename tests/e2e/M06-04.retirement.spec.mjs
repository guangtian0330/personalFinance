import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';

test('retirement preview cancels cleanly and confirms a future template', async ({ page }) => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m06-04-browser-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const ws = 'synthetic-local-workspace';
  let fixture;
  try {
    const category = (await store.categories.list(ws)).find(
      ({ flowType }) => flowType === 'expense',
    );
    fixture = spawn(process.execPath, ['apps/api/dist/dev.js'], {
      env: {
        ...process.env,
        APP_ENV: 'development',
        NODE_ENV: 'development',
        MOCK_AUTH: 'true',
        PORT: '8788',
        FINPATH_SQLITE_PATH: databasePath,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    for (const stream of [fixture.stdout, fixture.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data', (chunk) => {
        output += chunk;
      });
    }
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
    await open.click();
    const disclosure = page.getByText('退休过渡预算', { exact: true });
    await disclosure.click();
    const panel = page.getByRole('region', { name: '退休过渡方案' });
    await panel.getByLabel('退休过渡生效月').fill('2099-02');
    await panel.getByLabel('退休提取开始日').fill('2099-05-01');
    await panel.getByLabel('养老金').fill('1200');
    await panel.getByLabel('工作收入').fill('800');
    await panel.getByLabel('食品月预算').fill('320');
    await panel.getByLabel('食品费用分类').selectOption(category.id);
    const preview = panel.getByRole('button', { name: '预览退休过渡' });
    await preview.click();
    await expect(panel.getByText(/确认安排 2099-02-01/)).toBeFocused();
    await expect(panel.getByText('预计月收入 CAD 2,000.00')).toBeVisible();
    await expect(panel.getByText('当前阶段：积累')).toBeVisible();
    await panel.getByRole('button', { name: '取消退休预览' }).click();
    await expect(preview).toBeFocused();
    expect(await store.budgets.list(ws)).toEqual([]);
    await preview.click();
    await panel.getByRole('button', { name: '确认退休过渡预算' }).click();
    await expect(panel.getByText('已安排退休过渡预算。')).toBeVisible();
    expect(await store.budgets.list(ws)).toMatchObject([
      { periodStart: '2099-02-01', state: 'active' },
    ]);
    await page.reload();
    await open.click();
    await disclosure.click();
    await expect(panel.getByText('退休过渡计划 · 2099-02-01')).toBeVisible();
    await page.getByText('月度预算', { exact: true }).click();
    const budget = page.getByRole('region', { name: '月度预算' });
    await budget.getByLabel('预算月份').fill('2099-02');
    await expect(budget.getByText(/未来预算版本 1 已安排/)).toBeVisible();
    await expect(budget.getByRole('button', { name: '保存预算' })).toBeDisabled();
    await page.clock.setFixedTime(new Date('2099-02-01T05:00:00.000Z'));
    await page.reload();
    await page.getByText('月度预算', { exact: true }).click();
    await budget.getByLabel('预算月份').fill('2099-02');
    await expect(budget.getByText(/未来预算版本 1 已安排/)).toHaveCount(0);
    await expect(budget.getByText('CAD 320.00', { exact: true }).first()).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
  } finally {
    if (fixture?.exitCode === null) {
      const ready = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([ready, delay(3000)]);
    }
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
