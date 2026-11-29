import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

test('M02-05 displays the selected month independently of an active annual budget', async ({
  page,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m02-05-e2e-'));
  const base = 'http://127.0.0.1:8788';
  const endpoint = `${base}/api/v1/private`;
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

  async function post(path, body) {
    return fetch(`${endpoint}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  async function budget(periodType, periodStart, periodEnd, amountMinor) {
    const response = await post('/budgets', {
      periodType,
      periodStart,
      periodEnd,
      currency: 'CAD',
      lines: [{ categoryId: 'default:expense:food', planned: { amountMinor, currency: 'CAD' } }],
    });
    expect(response.status).toBe(201);
    const { id, revision } = await response.json();
    expect((await post(`/budgets/${id}/activate`, { expectedVersion: revision })).status).toBe(200);
  }

  try {
    await expect.poll(() => output.includes(`${base}/health`), { timeout: 10000 }).toBe(true);
    expect((await fetch(`${endpoint}/categories`)).status).toBe(200);
    await budget('annual', '2028-01-01', '2029-01-01', '600000');
    await budget('monthly', '2028-01-01', '2028-02-01', '50000');
    await budget('monthly', '2028-02-01', '2028-03-01', '35000');

    await page.route('**/api/v1/private/**', async (route) => {
      const target = new URL(route.request().url());
      target.port = '8788';
      await route.fulfill({ response: await route.fetch({ url: target.toString() }) });
    });
    await page.goto('/');
    await page.getByText('月度预算', { exact: true }).click();
    const month = page.getByLabel('预算月份');
    const panel = page.getByRole('region', { name: '月度预算' });
    await month.fill('2028-01');
    await expect(panel.getByText('计划 CAD 500.00', { exact: true })).toBeVisible();
    await month.fill('2028-02');
    await expect(panel.getByText('计划 CAD 350.00', { exact: true })).toBeVisible();
    await month.fill('2028-03');
    await expect(panel.getByText('本月暂无生效预算。')).toBeVisible();
    await month.fill('2028-01');
    await expect(panel.getByText('计划 CAD 500.00', { exact: true })).toBeVisible();
  } catch (error) {
    throw new Error(`Budget milestone scenario failed. API output: ${output}`, { cause: error });
  } finally {
    if (fixture.exitCode === null) {
      const exited = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
