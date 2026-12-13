import { serve } from '@hono/node-server';
import {
  legacyLocalDatabasePath,
  prepareLocalPath,
  openLocalLedger,
} from '@finpath/persistence/local-sqlite';
import { createApp } from './index.ts';
import { loadLocalWeb, localHandler } from './local-web.ts';
import { createAuthProvider } from './auth.ts';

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
  const config = {
    runtime: 'local-node' as const,
    appEnv: process.env.APP_ENV,
    nodeEnv: process.env.NODE_ENV,
    mockAuth: process.env.MOCK_AUTH,
  };
  createAuthProvider(config);
  ledger = openLocalLedger({
    databasePath: await prepareLocalPath(legacyLocalDatabasePath()),
    seedDemoWorkspace: config.mockAuth === 'true',
  });
  const api = createApp(config, { ...ledger, loopbackPort: port });
  const server = serve({ hostname, port, fetch: localHandler(origin, api.fetch, web) }, () =>
    console.log('FinPath local: ' + origin + '/'),
  );
  server.on('error', () => {
    ledger?.close();
    console.error('FinPath: unable to listen. Check the local port.');
    process.exitCode = 1;
  });
  const close = () => server.close(() => ledger?.close());
  process.once('SIGINT', close);
  process.once('SIGTERM', close);
} catch {
  ledger?.close();
  console.error('FinPath: check pnpm build, local configuration and data directory.');
  process.exitCode = 1;
}
