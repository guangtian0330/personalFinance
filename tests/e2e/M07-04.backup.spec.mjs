import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';

test('financial backup downloads and validates without writing', async ({ page }) => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m07-04-browser-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  let fixture;
  try {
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
    await page.getByText('数据导出与备份', { exact: true }).click();
    const panel = page.getByRole('region', { name: '数据导出与备份' });
    const downloadWait = page.waitForEvent('download');
    await panel.getByRole('button', { name: '下载 JSON 备份' }).click();
    const download = await downloadWait;
    expect(download.suggestedFilename()).toBe('finpath-backup-v1.json');
    const downloadPath = join(folder, 'download.json');
    await download.saveAs(downloadPath);
    await panel.getByLabel('本地 JSON 备份').setInputFiles(downloadPath);
    await panel.getByRole('button', { name: '校验备份' }).click();
    await expect(panel.getByRole('status')).toHaveText(
      '校验通过。目标工作区已有数据，未写入数据。',
    );
    await expect(panel.getByText(/交易 0，分录 0/)).toBeVisible();
    await panel.getByLabel('本地 JSON 备份').setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"schemaVersion":99}'),
    });
    await panel.getByRole('button', { name: '校验备份' }).click();
    await expect(panel.getByRole('status')).toHaveText(
      '校验失败。请检查文件大小、备份版本、工作区和数据完整性。',
    );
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
