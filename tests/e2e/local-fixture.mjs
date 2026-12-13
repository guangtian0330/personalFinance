import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test as base } from '@playwright/test';
import { createApp } from '../../apps/api/dist/index.js';
import { openLocalLedger } from '../../packages/persistence/dist/local-sqlite.js';
export const test = base.extend({
  localPage: async ({ page }, use) => {
    const folder = mkdtempSync(join(tmpdir(), 'finpath-ui-'));
    const store = openLocalLedger({
      databasePath: join(folder, 'ledger.sqlite3'),
      seedDemoWorkspace: true,
    });
    try {
      const app = createApp(
        { runtime: 'local-node', appEnv: 'development', mockAuth: 'true' },
        store,
      );
      await page.route('**/api/v1/private/**', async (route) => {
        const req = route.request();
        const response = await app.request(req.url(), {
          method: req.method(),
          headers: req.headers(),
          ...(req.postData() ? { body: req.postData() } : {}),
        });
        await route.fulfill({
          status: response.status,
          headers: Object.fromEntries(response.headers),
          body: await response.text(),
        });
      });
      await page.goto('/');
      await use(page);
    } finally {
      store.close();
      rmSync(folder, { recursive: true, force: true });
    }
  },
});
