import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { createExpenseRefundTransaction } from '../../packages/core/dist/index.js';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';

test('M02-04: saves an active monthly category budget and traces its overspend', async ({
  page,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m02-04-e2e-'));
  const api = spawn(process.execPath, ['apps/api/dist/dev.js'], {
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
  for (const stream of [api.stdout, api.stderr]) {
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      output += chunk;
    });
  }
  try {
    const base = 'http://127.0.0.1:8788';
    await expect
      .poll(() => api.exitCode === null && output.includes(`${base}/health`), {
        timeout: 10000,
        message: 'Start the separate synthetic budget API process',
      })
      .toBe(true);
    await page.route('**/api/v1/private/**', async (route) => {
      const url = new URL(route.request().url());
      url.port = '8788';
      await route.fulfill({ response: await route.fetch({ url: url.toString() }) });
    });
    await page.goto('/');
    const open = page.getByText('月度预算', { exact: true });
    await open.focus();
    await page.keyboard.press('Enter');
    await page.getByLabel('预算月份').fill('2028-01');
    await expect(page.getByText('本月暂无生效预算。')).toBeVisible();
    await page.getByLabel('预算分类', { exact: true }).selectOption('default:expense:food');
    await page.getByLabel('计划金额（CAD）').fill('700');
    await page.getByRole('button', { name: '保存预算' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('预算已保存。')).toBeVisible();

    await page.getByLabel('金额（CAD）', { exact: true }).fill('720');
    await page.getByLabel('预算归类（选填）').selectOption('default:expense:groceries');
    await page.getByLabel('日期与时间').fill('2028-01-15T15:00');
    await page.getByLabel('备注').fill('合成食品支出');
    const posting = page.waitForResponse(
      (response) =>
        response.request().method() === 'POST' &&
        response.url().endsWith('/transactions') &&
        response.status() === 201,
    );
    await page.getByRole('button', { name: '保存记录' }).click();
    const { id: transactionId } = await (await posting).json();

    const budgetSection = page.getByRole('region', { name: '月度预算' });
    await expect(budgetSection.getByText('超支 +CAD 20.00').first()).toBeVisible();
    const linked = budgetSection.getByText('计入的交易（1）');
    await linked.focus();
    await page.keyboard.press('Enter');
    await expect(budgetSection.getByText('合成食品支出', { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );

    const versions = await (await fetch(`${base}/api/v1/private/budgets`)).json();
    const active = versions.find((version) => version.state === 'active');
    const endpoint = `${base}/api/v1/private/budgets/${active.id}/variance`;
    const defaultReport = await (await fetch(endpoint)).json();
    expect(defaultReport.lines).toEqual([
      {
        categoryId: 'default:expense:food',
        plannedMinor: '70000',
        actualMinor: '72000',
        varianceMinor: '2000',
      },
    ]);
    const traced = await (await fetch(`${endpoint}?includeTransactions=true`)).json();
    expect(traced.lines[0].transactionIds).toEqual([transactionId]);
    expect((await fetch(`${endpoint}?includeTransactions=false`)).status).toBe(400);

    async function post(path, payload, baseVersion) {
      return fetch(`${base}/api/v1/private/budgets${path}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(baseVersion === undefined ? {} : { 'If-Match': `"${baseVersion}"` }),
        },
        body: JSON.stringify(payload),
      });
    }
    const draftInput = {
      periodType: 'monthly',
      periodStart: '2028-01-01',
      periodEnd: '2028-02-01',
      currency: 'CAD',
      lines: active.lines,
    };
    const externalResponse = await post('', {
      ...draftInput,
      lines: [
        ...active.lines,
        {
          categoryId: 'default:expense:housing',
          planned: { amountMinor: '5000', currency: 'CAD' },
        },
      ],
    });
    expect(externalResponse.status).toBe(201);
    const external = await externalResponse.json();
    const stale = await (await post('', draftInput)).json();
    expect(
      (await post(`/${external.id}/activate`, { expectedVersion: external.revision }, 1)).status,
    ).toBe(200);
    expect(
      (await post(`/${stale.id}/activate`, { expectedVersion: stale.revision }, 1)).status,
    ).toBe(409);

    await page.getByLabel('计划金额（CAD）').fill('800');
    await page.getByRole('button', { name: '保存预算' }).click();
    await expect(budgetSection.getByText('低于计划 CAD -80.00', { exact: true })).toBeVisible();
    const updated = await (await fetch(`${base}/api/v1/private/budgets`)).json();
    expect(updated).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ state: 'superseded', lines: active.lines }),
        expect.objectContaining({
          state: 'active',
          version: 4,
          lines: expect.arrayContaining([
            expect.objectContaining({
              categoryId: 'default:expense:housing',
              planned: { amountMinor: '5000', currency: 'CAD' },
            }),
          ]),
        }),
      ]),
    );

    const local = openLocalLedger({
      databasePath: join(directory, 'ledger.sqlite3'),
      seedDemoWorkspace: false,
    });
    try {
      const workspaceId = 'synthetic-local-workspace';
      const originalExpense = await local.ledger.getTransaction(workspaceId, transactionId);
      const accounts = await local.ledger.listAccounts(workspaceId);
      const transaction = createExpenseRefundTransaction(
        {
          id: 'fixture-February-refund',
          workspaceId,
          actorId: 'synthetic-local-developer',
          occurredAt: '2028-02-01T05:00:00Z',
          description: '合成二月退款',
          amount: { amountMinor: 5000n, currency: 'CAD' },
          originalExpense,
          expenseAccountId: 'demo-food-cad',
          refundAccountId: 'demo-checking-cad',
          priorTransactions: [],
        },
        accounts,
      );
      await local.ledger.createAtomically(
        transaction,
        'fixture-February-refund',
        'fixture-February-refund',
      );
    } finally {
      local.close();
    }
    await page.getByRole('button', { name: '重新检查' }).click();
    await expect(page.getByRole('heading', { name: '服务已连接' })).toBeVisible();
    await page.getByLabel('预算月份').fill('2028-02');
    await page.getByLabel('预算分类', { exact: true }).selectOption('default:expense:food');
    await page.getByLabel('计划金额（CAD）').fill('0');
    await page.getByRole('button', { name: '保存预算' }).click();
    await expect(budgetSection.getByText('实际 CAD -50.00')).toBeVisible();
    await budgetSection.getByText('计入的交易（1）').click();
    await expect(budgetSection.getByText('合成二月退款', { exact: false })).toBeVisible();
  } catch (error) {
    throw new Error(`Budget browser scenario failed. API output: ${output}`, { cause: error });
  } finally {
    if (api.exitCode === null) {
      const exited = new Promise((resolve) => api.once('exit', resolve));
      api.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
