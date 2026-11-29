import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

test('M03-05 protects onboarding privacy and keeps hidden data accessible only with authorization', async ({
  page,
  baseURL,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m03-05-e2e-'));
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

    const telemetry = [];
    page.on('console', (message) => telemetry.push(message.text()));
    page.on('request', (request) => {
      const url = new URL(request.url());
      telemetry.push(url.pathname, url.search, url.hash);
      if (
        request.method() !== 'POST' ||
        url.href !== new URL('/api/v1/private/onboarding', baseURL).href
      ) {
        telemetry.push(request.postData() ?? '');
      }
    });

    const endpoint = 'http://127.0.0.1:8788/api/v1/private';
    expect((await fetch(`${endpoint}/categories`)).status).toBe(200);
    const draft = await fetch(`${endpoint}/budgets`, {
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
            planned: { currency: 'CAD', amountMinor: '30000' },
          },
        ],
      }),
    });
    expect(draft.status).toBe(201);
    const budget = await draft.json();

    await page.goto('/goals/preview');
    await expect(page.getByText('此模块尚不可用。请在「更多」查看状态。')).toBeVisible();
    await expect(page).toHaveURL(/\/#dashboard-title$/);
    await page.getByRole('button', { name: '跳过引导' }).click();
    await expect(page.getByText('引导已完成。你可以继续使用账本。')).toBeVisible();
    await page.getByRole('button', { name: '编辑使用引导' }).click();
    await page.getByRole('button', { name: '修改已保存答案' }).click();
    await page.getByRole('radio', { name: '共同管理' }).check();
    await page.getByRole('button', { name: '下一步' }).click();
    await expect(page.getByText('第 2 步，共 3 步')).toBeVisible();
    await page.reload();
    await expect(page.getByText('第 2 步，共 3 步')).toBeVisible();
    await page.getByRole('checkbox', { name: '为目标储蓄' }).check();
    await page.getByRole('button', { name: '下一步' }).click();
    await page.getByRole('radio', { name: '计划一笔购买' }).check();
    await page.getByRole('button', { name: '完成引导' }).click();
    await expect(page.getByRole('heading', { name: '储蓄目标' })).toBeVisible();

    const more = page.getByRole('button', { name: '更多', exact: true });
    await more.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('功能目录', { exact: true })).toBeFocused();
    await page.getByRole('button', { name: '拒绝目标建议' }).click();
    await expect(page.getByRole('status').filter({ hasText: '已拒绝这项建议。' })).toBeVisible();
    await page.getByRole('button', { name: '停用预算' }).click();
    await expect(page.getByRole('button', { name: '预算', exact: true })).toHaveCount(0);
    await page.goto('/budgets');
    await expect(page.getByText('此模块尚不可用。请在「更多」查看状态。')).toBeVisible();
    await expect(page.getByRole('heading', { name: '储蓄目标' })).toHaveCount(0);
    expect(await (await fetch(`${endpoint}/budgets`)).json()).toEqual([budget]);
    expect((await fetch('http://127.0.0.1:8787/api/v1/private/budgets')).status).toBe(401);
    await more.click();
    await expect(page.getByRole('button', { name: '拒绝目标建议' })).toHaveCount(0);
    await page.getByRole('button', { name: '启用预算' }).click();
    await expect(page.getByRole('button', { name: '预算', exact: true })).toBeVisible();
    expect(await (await fetch(`${endpoint}/budgets`)).json()).toEqual([budget]);

    await page.unrouteAll({ behavior: 'wait' });
    await page.goto('/reports/preview');
    await expect(page.getByText('此模块尚不可用。请在「更多」查看状态。')).toBeVisible();
    await expect(page).toHaveURL(/\/#dashboard-title$/);
    await expect(page.getByRole('button', { name: '保存记录' })).toBeDisabled();

    const stored = await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
    const observed = [...telemetry, stored, output].join(' ');
    expect(observed).not.toMatch(
      /householdScope|nearGoal|save-for-goal|planned-purchase|declinedFeatureIds/,
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
  } catch (error) {
    throw new Error(`Onboarding scenario failed. API output: ${output}`, { cause: error });
  } finally {
    if (fixture.exitCode === null) {
      const exited = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
