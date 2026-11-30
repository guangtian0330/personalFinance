import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { expect, test } from '@playwright/test';
import { createJournalTransaction } from '../../packages/core/dist/index.js';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';

test('reports workspace as-of values and renders currencies independently', async ({ page }) => {
  const folder = mkdtempSync(join(tmpdir(), 'finpath-m07-01-browser-'));
  const databasePath = join(folder, 'fixture.sqlite3');
  const store = openLocalLedger({ databasePath, seedDemoWorkspace: true });
  const native = new DatabaseSync(databasePath);
  const ws = 'synthetic-local-workspace';
  let fixture;
  try {
    const add = native.prepare(
      'INSERT INTO accounts (id,workspace_id,name,account_kind,currency) VALUES (?,?,?,?,?)',
    );
    add.run('yen', ws, 'Synthetic yen', 'asset', 'JPY');
    add.run('yen-equity', ws, 'Synthetic equity', 'equity', 'JPY');
    const deposit = createJournalTransaction(
      {
        id: 'opening',
        workspaceId: ws,
        actorId: 'synthetic-local-developer',
        kind: 'opening_balance',
        occurredAt: '2028-01-02T04:59:59.999Z',
        description: 'Synthetic opening',
        postings: [
          {
            accountId: 'demo-checking-cad',
            side: 'debit',
            amount: { currency: 'CAD', amountMinor: 10000n },
          },
          {
            accountId: 'demo-opening-equity-cad',
            side: 'credit',
            amount: { currency: 'CAD', amountMinor: 10000n },
          },
          { accountId: 'yen', side: 'debit', amount: { currency: 'JPY', amountMinor: 100n } },
          {
            accountId: 'yen-equity',
            side: 'credit',
            amount: { currency: 'JPY', amountMinor: 100n },
          },
        ],
      },
      await store.ledger.listAccounts(ws),
    );
    await store.ledger.createAtomically(deposit, 'opening', 'opening');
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
    await page.getByText('净资产历史（预览）', { exact: true }).click();
    const panel = page.getByRole('region', { name: '净资产历史', exact: true });
    await panel.getByLabel('净资产截至日期').fill('2028-01-01');
    await panel.getByRole('button', { name: '查看净资产' }).click();
    await expect(panel.getByText('截至 2028-01-01 · America/Toronto')).toBeVisible();
    await expect(
      panel.getByRole('region', { name: 'CAD 净资产' }).getByText('CAD 100.00', { exact: true }),
    ).toHaveCount(2);
    await expect(
      panel.getByRole('region', { name: 'JPY 净资产' }).getByText('JPY 100', { exact: true }),
    ).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      page.viewportSize().width,
    );
  } finally {
    if (fixture?.exitCode === null) {
      const closed = new Promise((resolve) => fixture.once('exit', resolve));
      fixture.kill('SIGTERM');
      await Promise.race([closed, delay(3000)]);
    }
    native.close();
    store.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
