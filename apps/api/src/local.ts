import { serve } from '@hono/node-server';
import {
  defaultLocalDatabasePath,
  legacyLocalDatabasePath,
  prepareLocalPath,
  openLocalLedger,
} from '@finpath/persistence/local-sqlite';
import { createApp } from './index.ts';
import { loadLocalWeb, localHandler } from './local-web.ts';
import { resolve } from 'node:path';

const hostname = '127.0.0.1';
const port = Number(process.env.PORT ?? 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error('FinPath: invalid PORT.');
  process.exit(1);
}
const origin = new URL('http://' + hostname + ':' + port).origin;
let ledger: ReturnType<typeof openLocalLedger> | undefined;
try {
  const web = loadLocalWeb();
  if (process.env.NODE_ENV === 'production' || process.env.APP_ENV === 'production')
    throw new Error('Local use only');
  const demo = process.env.FINPATH_DEMO === 'true';
  const databasePath = demo
    ? resolve(process.env.FINPATH_SQLITE_PATH || defaultLocalDatabasePath()) + '.demo.sqlite3'
    : await prepareLocalPath(legacyLocalDatabasePath());
  ledger = openLocalLedger({ databasePath, seedDemoWorkspace: false });
  const standaloneOwner = await ledger.initializeOwner(demo);
  const api = createApp(
    { runtime: 'local-node' },
    { ...ledger, loopbackPort: port, standaloneOwner },
  );
  const server = serve({ hostname, port, fetch: localHandler(origin, api.fetch, web) }, () =>
    console.log('FinPath local: ' + origin + '/'),
  );
  server.on('error', () => {
    ledger?.close();
    console.error('FinPath: unable to listen. Check the local port.');
    process.exitCode = 1;
  });
  const close = () => {
    // Browser preconnects can leave a TCP socket with no HTTP request to drain.
    const deadline = setTimeout(() => {
      if ('closeAllConnections' in server) server.closeAllConnections();
    }, 5000);
    deadline.unref();
    server.close(() => {
      clearTimeout(deadline);
      ledger?.close();
    });
  };
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
} catch {
  ledger?.close();
  console.error('FinPath: check pnpm build, local configuration and data directory.');
  process.exitCode = 1;
}
