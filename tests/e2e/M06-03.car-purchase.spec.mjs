import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';

test('car cost proposal can be declined or saved as a future draft', async ({ page }) => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m06-03-browser-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const ws = 'synthetic-local-workspace';
  const actor = 'synthetic-local-developer';
  const at = '2025-01-01T12:00:00.000Z';
  let fixture;
  try {
    const category = (await store.categories.list(ws)).find(
      ({ flowType }) => flowType === 'expense',
    );
    await store.goals.create(
      ws,
      actor,
      {
        id: 'car',
        title: 'Synthetic car',
        goalType: 'simple',
        deadline: null,
        components: [],
        target: { currency: 'CAD', amountMinor: 200000n },
      },
      at,
    );
    for (const [version, state] of [
      [1, 'queued'],
      [2, 'active'],
      [3, 'funded'],
    ]) {
      await store.goals.transition(ws, actor, 'car', version, state, 'Synthetic fixture', at);
    }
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
    await page.getByText('目标管理（预览）', { exact: true }).click();
    const car = page.getByRole('article', { name: 'Synthetic car' });
    await car.getByText('购车与运营费用').click();
    await car.getByRole('button', { name: '记录购车已完成' }).click();
    await car.getByRole('button', { name: '确认购车完成', exact: true }).click();
    await expect(car.getByText(/已完成 · CAD/)).toBeVisible();
    await car.getByLabel('费用开始月份').fill('2099-02');
    await car.getByLabel('保险月费').fill('120');
    await car.getByLabel('保险预算分类').selectOption(category.id);
    const preview = car.getByRole('button', { name: '预览运营费用' });
    await preview.click();
    await expect(car.getByText(/确认创建 2099-02/)).toBeFocused();
    await expect(car.getByText(/CAD 120.00/)).toBeVisible();
    await car.getByRole('button', { name: '取消费用预览' }).click();
    await expect(preview).toBeFocused();
    expect(await store.budgets.list(ws)).toEqual([]);
    await preview.click();
    await car.getByRole('button', { name: '接受并创建预算草稿' }).click();
    await expect(car.getByText('已创建运营费用预算草稿。')).toBeVisible();
    expect(await store.budgets.list(ws)).toMatchObject([
      { state: 'draft', periodStart: '2099-02-01' },
    ]);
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
