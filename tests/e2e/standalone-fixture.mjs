import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base, expect } from '@playwright/test';
export const test = base.extend({
  standalone: async ({ page }, use) => {
    const dir = mkdtempSync(join(tmpdir(), 'standalone-'));
    const origin = 'http://127.0.0.1:18787';
    const databasePath = join(dir, 'owner.sqlite3');
    let child;
    async function stop() {
      if (child && child.exitCode === null && child.signalCode === null) {
        const closed = once(child, 'close');
        child.kill();
        await closed;
      }
    }
    async function start(demo = false) {
      await stop();
      const env = {
        ...process.env,
        PORT: '18787',
        FINPATH_SQLITE_PATH: databasePath,
        FINPATH_DEMO: String(demo),
      };
      delete env.MOCK_AUTH;
      child = spawn(process.execPath, ['apps/api/dist/local.js'], {
        env,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
      let output = '';
      child.stdout.on('data', (data) => {
        output += data;
      });
      await expect
        .poll(() => output.includes('FinPath local: ' + origin + '/'), { timeout: 12000 })
        .toBe(true);
      await page.goto(origin);
    }
    try {
      await start();
      await use({ page, origin, start, databasePath });
    } finally {
      await stop();
      rmSync(dir, { recursive: true, force: true });
    }
  },
});
