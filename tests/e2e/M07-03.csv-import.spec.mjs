import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';

test('CSV preview can be canceled and confirmed rows become duplicate candidates', async ({
  page,
}) => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m07-03-browser-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const ws = 'synthetic-local-workspace';
  let fixture;
  try {
    const categories = await store.categories.list(ws);
    const income = categories.find(({ flowType }) => flowType === 'income');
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
    await page.getByText('CSV 导入', { exact: true }).click();
    const panel = page.getByRole('region', { name: 'CSV 导入', exact: true });
    await panel.getByLabel('CSV 内容').fill(
      `Date,Memo,Amount,Currency,Category
2028-01-01,Synthetic payroll,10,CAD,${income.slug}`,
    );
    await panel.getByLabel('资产账户').selectOption('demo-checking-cad');
    await panel.getByLabel('正金额对方科目').selectOption('demo-salary-cad');
    await panel.getByLabel('负金额对方科目').selectOption('demo-food-cad');
    const preview = panel.getByRole('button', { name: '预览 CSV 导入' });
    await preview.click();
    await expect(panel.getByText('将写入 2 条分录。')).toBeVisible();
    await panel.getByRole('button', { name: '取消导入' }).click();
    await expect(preview).toBeFocused();
    expect((await store.ledger.listTransactions(ws, 10)).items).toEqual([]);
    await preview.click();
    await panel.getByRole('button', { name: '确认导入' }).click();
    await expect(panel.getByRole('status')).toHaveText('已导入 1 条，跳过 0 条重复记录。');
    await preview.click();
    await expect(panel.getByText('第 2 行 · 重复，将跳过')).toBeVisible();
    await expect(panel.getByText('重复候选标识', { exact: true })).toBeVisible();
    await expect(panel.getByRole('button', { name: '确认导入' })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
  } finally {
    if (fixture?.exitCode === null) {
      const closed = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([closed, delay(3000)]);
    }
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
