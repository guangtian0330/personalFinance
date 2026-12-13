import { expect, test } from 'vitest';
import { serve } from '@hono/node-server';
import { createApp } from '../src/index.ts';
import { loadLocalWeb, localHandler } from '../src/local-web.ts';
test('one loopback server serves the real build and API, without sending HTML for API and asset errors', async () => {
  const web = loadLocalWeb();
  const app = createApp({ runtime: 'local-node' });
  let handle;
  const server = serve({ hostname: '127.0.0.1', port: 0, fetch: (req) => handle(req) });
  try {
    await new Promise((resolve) => server.once('listening', resolve));
    const origin = 'http://127.0.0.1:' + server.address().port;
    handle = localHandler(origin, app.fetch, web);
    const html = await (await fetch(origin)).text();
    expect(html).toContain('FinPath');
    const js = html.match(/src="([^"]+\.js)"/)[1];
    expect((await fetch(origin + js)).headers.get('content-type')).toContain('javascript');
    expect((await fetch(origin + js, { method: 'HEAD' })).status).toBe(200);
    const navigate = (path) => fetch(origin + path, { headers: { Accept: 'text/html' } });
    expect(await (await navigate('/goals/detail')).text()).toBe(html);
    for (const path of [
      '/assets/missing',
      '/assets/missing.js',
      '/.local-data/finpath.sqlite3',
      '/package.json',
      '/api/v1/missing',
    ]) {
      const response = await navigate(path);
      expect(response.status).toBe(404);
      expect(await response.text()).not.toContain('<html');
    }
    expect((await (await fetch(origin + '/health')).json()).service).toBe('finpath-api');
    expect((await navigate('/api/v1/private/accounts')).status).toBe(401);
    expect((await fetch(origin + '/', { method: 'POST' })).status).toBe(405);
    expect(
      (await fetch(origin + '/health', { headers: { Origin: 'https://external.invalid' } })).status,
    ).toBe(403);
    expect(
      (await handle(new Request(origin, { headers: { host: 'external.invalid' } }))).status,
    ).toBe(403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('explicit local dev identity works only on the configured alternate origin', async () => {
  const port = 32998;
  const app = createApp(
    { runtime: 'local-node', appEnv: 'development', mockAuth: 'true' },
    { loopbackPort: port, ledger: { listAccounts: async () => [] } },
  );
  const origin = 'http://127.0.0.1:' + port;
  const handle = localHandler(origin, app.fetch, loadLocalWeb());
  const read = (headers = {}) =>
    handle(
      new Request(origin + '/api/v1/private/accounts', {
        headers: { host: '127.0.0.1:' + port, ...headers },
      }),
    );
  expect((await read()).status).toBe(200);
  expect((await read({ Origin: 'http://127.0.0.1:5173' })).status).toBe(403);
  expect((await read({ Host: 'foreign.invalid' })).status).toBe(403);
  expect((await app.request('http://127.0.0.1:8787/api/v1/private/accounts')).status).toBe(401);
});
