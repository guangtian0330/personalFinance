import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

test('M03-04 personalizes Home and retains disabled module data', async ({ page }) => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m03-04-e2e-'));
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

    const base = 'http://127.0.0.1:8788/api/v1/private';
    await fetch(`${base}/categories`);
    const created = await fetch(`${base}/budgets`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        periodType: 'monthly',
        periodStart: '2028-01-01',
        periodEnd: '2028-02-01',
        currency: 'CAD',
        lines: [
          {
            categoryId: 'default:expense:food',
            planned: { currency: 'CAD', amountMinor: '70000' },
          },
        ],
      }),
    });
    expect(created.status).toBe(201);
    const fixtureBudget = await created.json();

    await page.route(
      '**/api/v1/private/preferences?includeFeatures=true',
      (route) => route.abort(),
      { times: 1 },
    );
    const preferenceFailure = page.waitForEvent('requestfailed', (request) =>
      request.url().endsWith('/preferences?includeFeatures=true'),
    );
    await page.goto('/');
    await preferenceFailure;
    await page.getByRole('button', { name: '更多', exact: true }).click();
    await expect(
      page.getByText('登录并连接服务后可以管理功能。若已连接，请重新检查。'),
    ).toBeVisible();
    await page.getByRole('button', { name: '重新检查' }).click();
    const dashboard = page.getByRole('main', { name: '财务概览' });
    const nav = page.getByRole('navigation', { name: '主要导航' });
    await expect(dashboard.getByText('CAD 0.00')).toBeVisible();
    await expect(dashboard.getByRole('heading', { name: '储蓄目标' })).toHaveCount(0);
    const budgetLink = nav.getByRole('button', { name: '预算', exact: true });
    await budgetLink.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('预算月份')).toBeVisible();

    await page.getByRole('button', { name: '跳过本题' }).click();
    await page.getByRole('checkbox', { name: '为目标储蓄' }).check();
    await page.getByRole('button', { name: '下一步' }).click();
    await page.getByRole('button', { name: '完成引导' }).click();
    const goal = dashboard.getByRole('article').filter({ hasText: '储蓄目标' });
    await expect(goal).toContainText('目标模块即将推出');

    const more = nav.getByRole('button', { name: '更多' });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('功能目录', { exact: true })).toBeFocused();
    const catalog = page.locator('#feature-catalog');
    await expect(catalog.getByRole('heading', { name: '报告' })).toBeVisible();
    await catalog.getByRole('button', { name: '停用预算' }).click();
    await expect(budgetLink).toHaveCount(0);
    await catalog.getByRole('button', { name: '停用收支账本' }).click();
    await expect(nav.getByRole('link', { name: '收支' })).toHaveCount(0);
    await expect(catalog.getByRole('button', { name: '启用预算' })).toBeDisabled();
    await expect(catalog.getByText('可发现 · 需启用收支账本')).toBeVisible();

    await page.reload();
    await expect(goal).toBeVisible();
    await expect(budgetLink).toHaveCount(0);
    await more.click();
    await expect(catalog.getByRole('button', { name: '启用预算' })).toBeDisabled();
    await catalog.getByRole('button', { name: '启用收支账本' }).click();
    await catalog.getByRole('button', { name: '启用预算' }).click();
    await expect(budgetLink).toBeVisible();
    expect(await (await fetch(`${base}/budgets`)).json()).toEqual([fixtureBudget]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
  } catch (error) {
    throw new Error(`Dashboard scenario failed. API output: ${output}`, { cause: error });
  } finally {
    if (fixture.exitCode === null) {
      const exited = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
