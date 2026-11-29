import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

test('M05-05 compares, cancels and explicitly confirms a durable plan version', async ({
  page,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m05-05-e2e-'));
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
  const initialHistory = Promise.withResolvers();
  const historyServed = Promise.withResolvers();
  let deferHistory = true;
  const submittedScenarios = [];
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
      if (deferHistory && target.pathname.endsWith('/funding-plans')) {
        deferHistory = false;
        await initialHistory.promise;
        await route.fulfill({ json: [] });
        historyServed.resolve();
        return;
      }
      if (target.pathname.endsWith('/funding-plans/preview')) {
        submittedScenarios.push(route.request().postDataJSON().overrides.cashFlow);
      }
      target.port = '8788';
      await route.fulfill({ response: await route.fetch({ url: target.toString() }) });
    });
    await page.goto('/');
    const open = page.getByText('目标管理（预览）', { exact: true });
    await open.click();
    const panel = page.getByRole('region', { name: '目标管理' });
    await panel.getByLabel('目标模板').selectOption('car');
    await panel.getByLabel('目标金额').fill('12000');
    await panel.getByLabel('目标期限').fill('2028-12-31');
    await panel.getByRole('button', { name: '保存目标' }).click();
    const goal = panel.getByRole('article', { name: '购车' });
    await goal.getByRole('button', { name: '加入队列' }).click();

    const plans = panel.getByText('资金计划比较与历史', { exact: true });
    await plans.click();
    await panel.getByLabel('工作区计划日期').fill('2028-01-01');
    await panel.getByLabel('基准月净收入').fill('2000');
    await panel.getByLabel('替代月净收入').fill('1500');
    await panel.getByLabel('每月必要支出').fill('1000');
    await panel.getByLabel('每月强制债务').fill('0');
    await panel.getByLabel('储备月数').fill('0');
    await panel.getByLabel('储备预警缓冲').fill('50');
    await panel.getByRole('checkbox', { name: '储备不足视为严重风险' }).uncheck();
    await panel.getByRole('checkbox', { name: '购车' }).check();
    await panel.getByRole('button', { name: '比较资金计划' }).click();

    await expect(panel.getByText(/购车 · 2028-01 · CAD 1,000.00/)).toBeVisible();
    await expect(panel.getByText(/购车 · 2028-01 · CAD 500.00 · 缺口 CAD 500.00/)).toBeVisible();
    expect(submittedScenarios).toHaveLength(2);
    for (const scenario of submittedScenarios) {
      expect(scenario).toMatchObject({ warningBuffer: '5000', floorViolationCritical: false });
    }
    await panel.getByRole('button', { name: '选择替代方案' }).click();
    await panel.getByRole('button', { name: '取消计划确认' }).click();
    await expect(panel.getByRole('button', { name: '选择替代方案' })).toBeFocused();
    await expect(panel.getByText(/资金计划版本 1 ·/)).toHaveCount(0);

    await panel.getByRole('button', { name: '选择基准方案' }).click();
    await expect(
      panel.getByText('保存基准方案为新的资金计划版本？此操作只记录计划。'),
    ).toBeFocused();
    await panel.getByRole('button', { name: '确认保存资金计划' }).click();
    await expect(panel.getByText('已保存资金计划版本 1。')).toBeVisible();
    initialHistory.resolve();
    await historyServed.promise;
    await expect(panel.getByText('正在加载资金计划历史。')).toHaveCount(0);
    await expect(panel.getByText(/资金计划版本 1 ·/)).toBeVisible();
    await expect(goal.getByText('排队中 · CAD 12,000.00')).toBeVisible();

    await page.reload();
    await open.click();
    await plans.click();
    await panel.getByText(/资金计划版本 1 ·/).click();
    await expect(
      panel.getByText(/GOAL_ALLOC_RULES 1.0.0 · 确认人 synthetic-local-developer/),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
  } catch (error) {
    throw new Error(`Funding plan browser scenario failed. API output: ${output}`, {
      cause: error,
    });
  } finally {
    initialHistory.resolve();
    if (fixture.exitCode === null) {
      const exited = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([exited, delay(3000)]);
    }
    rmSync(directory, { recursive: true, force: true });
  }
});
