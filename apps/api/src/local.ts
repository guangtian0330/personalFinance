import { serve } from '@hono/node-server';
import {
  defaultLocalDatabasePath,
  legacyLocalDatabasePath,
  prepareLocalPath,
  openLocalLedger,
} from '@finpath/persistence/local-sqlite';
import { standaloneApi } from './local-recovery.ts';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadLocalWeb, localHandler } from './local-web.ts';
import { resolve } from 'node:path';

const hostname = '127.0.0.1';
const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('FinPath: invalid PORT.');
  process.exit(1);
}
const origin = new URL('http://' + hostname + ':' + port).origin;
let lock: DatabaseSync | undefined;
let ledger: ReturnType<typeof openLocalLedger> | undefined;
try {
  const web = loadLocalWeb();
  if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production')
    throw new Error('Local use only');
  const demo = process.env.FINPATH_DEMO === 'true';
  const databasePath = demo
    ? resolve(process.env.FINPATH_SQLITE_PATH || defaultLocalDatabasePath()) + '.demo.sqlite3'
    : await prepareLocalPath(legacyLocalDatabasePath());
  mkdirSync(dirname(databasePath), { recursive: true, mode: 0o700 });
  lock = new DatabaseSync(databasePath + '.instance');
  lock.exec('BEGIN IMMEDIATE');
  ledger = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const standaloneOwner = await ledger.initializeOwner(demo);
  const api = standaloneApi(ledger, standaloneOwner, port);
  const server = serve({ hostname, port, fetch: localHandler(origin, api.handle, web) }, () =>
    console.log('FinPath local: ' + origin + '/'),
  );
  server.on('error', () => {
    close();
    console.error('FinPath: unable to listen. Check the local port.');
    process.exitCode = 1;
  });
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    const drained = api.stop();
    // Browser preconnects can leave a TCP socket with no HTTP request to drain.
    const deadline = setTimeout(() => {
      if ('closeAllConnections' in server) server.closeAllConnections();
    }, 5000);
    deadline.unref();
    server.close(() => {
      clearTimeout(deadline);
      void drained.then(() => {
        ledger?.close();
        lock?.close();
      });
    });
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
} catch {
  ledger?.close();
  lock?.close();
  console.error('FinPath: check pnpm build, local configuration and data directory.');
  process.exitCode = 1;
}
