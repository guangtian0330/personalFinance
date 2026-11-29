import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';

test('M03-02 resumes optional onboarding, skips an answer, and edits the saved profile', async ({
  page,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'finpath-m03-02-e2e-'));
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
    await expect(page.getByText('第 1 步，共 3 步')).toBeVisible();
    await page.getByRole('button', { name: '跳过引导' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByText('引导已完成。你可以继续使用账本。')).toBeVisible();
    const skipped = await fetch('http://127.0.0.1:8788/api/v1/private/preferences');
    expect((await skipped.json()).onboarding).toEqual({ needs: [], step: 3, completed: true });
    await page.getByRole('button', { name: '编辑使用引导' }).click();
    await page.getByRole('button', { name: '修改已保存答案' }).click();
    await page.route('**/api/v1/private/onboarding', (route) => route.abort(), { times: 1 });
    await page.getByRole('radio', { name: '个人' }).check();
    await page.getByRole('button', { name: '下一步' }).click();
    await expect(page.getByRole('alert')).toContainText('无法保存引导');
    await expect(page.getByRole('radio', { name: '个人' })).toBeChecked();
    await page.getByRole('button', { name: '下一步' }).click();
    await expect(page.getByText('第 2 步，共 3 步')).toBeVisible();

    await page.reload();
    await expect(page.getByText('第 2 步，共 3 步')).toBeVisible();
    await page.getByRole('button', { name: '跳过本题' }).click();
    await expect(page.getByText('第 3 步，共 3 步')).toBeVisible();
    await page.getByRole('radio', { name: '计划一笔购买' }).check();
    await page.getByRole('button', { name: '完成引导' }).click();
    await expect(page.getByText('引导已完成。你可以继续使用账本。')).toBeVisible();

    await page.getByRole('button', { name: '编辑使用引导' }).click();
    await page.getByRole('button', { name: '修改已保存答案' }).click();
    await expect(page.getByRole('radio', { name: '个人' })).toBeChecked();
    await page.getByRole('radio', { name: '共同管理' }).check();
    await page.getByRole('button', { name: '下一步' }).click();
    await page.getByRole('checkbox', { name: '规划每月预算' }).check();
    await page.getByRole('button', { name: '下一步' }).click();
    await expect(page.getByRole('radio', { name: '计划一笔购买' })).toBeChecked();
    await page.getByRole('button', { name: '完成引导' }).click();
    await expect(page.getByText('引导已完成。你可以继续使用账本。')).toBeVisible();
    const result = await fetch('http://127.0.0.1:8788/api/v1/private/preferences');
    expect(result.status).toBe(200);
    expect((await result.json()).onboarding).toEqual({
      householdScope: 'shared',
      needs: ['plan-budget'],
      nearGoal: 'planned-purchase',
      step: 3,
      completed: true,
    });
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
