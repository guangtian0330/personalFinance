import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { expect, test } from 'vitest';
import { standaloneApi } from '../src/local-recovery.ts';

test('shutdown drains a pending restore even if the HTTP client disconnects', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'drain-'));
  const store = openLocalLedger({
    databasePath: join(dir, 'ledger.sqlite3'),
    seedDemoWorkspace: false,
  });
  try {
    const owner = await store.initializeOwner(false);
    const { id } = store.recovery.download(owner);
    const { token } = store.recovery.preview(id, owner);
    const entered = Promise.withResolvers();
    const resume = Promise.withResolvers();
    const api = standaloneApi(
      {
        ...store,
        recovery: {
          ...store.recovery,
          async restore(...args) {
            entered.resolve();
            await resume.promise;
            return store.recovery.restore(...args);
          },
        },
      },
      owner,
      8787,
    );
    const origin = 'http://127.0.0.1:8787';
    const abort = new AbortController();
    const pending = api.handle(
      new Request(origin + '/api/v1/private/backups/local/restore', {
        method: 'POST',
        headers: { Origin: origin, 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, token }),
        signal: abort.signal,
      }),
    );
    await entered.promise;
    abort.abort();
    expect((await api.handle(new Request(origin + '/health'))).status).toBe(503);
    let closed = false;
    const drained = api.stop().then(() => {
      closed = true;
    });
    await Promise.resolve();
    expect(closed).toBe(false);
    resume.resolve();
    expect((await pending).status).toBe(200);
    await drained;
    expect(closed).toBe(true);
    expect((await api.handle(new Request(origin + '/health'))).status).toBe(503);
  } finally {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
