import { connect } from 'node:net';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, test } from 'vitest';
import { launch } from '../scripts/launch.mjs';
test('launcher refuses unrelated service and reuses only a ready local instance', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'launcher-'));
  const server = createServer((_req, res) => res.end('other'));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = server.address().port;
  const env = {
    ...process.env,
    PORT: String(port),
    FINPATH_SQLITE_PATH: join(dir, 'ledger.sqlite3'),
  };
  const opened = [];
  let child;
  try {
    await expect(launch(env, (url) => opened.push(url))).rejects.toThrow('Port already occupied');
    expect(opened).toEqual([]);
    await new Promise((resolve) => server.close(resolve));
    child = await launch(env, (url) => opened.push(url));
    expect(child.pid).toBeGreaterThan(0);
    expect(await launch(env, (url) => opened.push(url))).toBeUndefined();
    if (process.platform === 'win32') {
      const output = execFileSync('cmd.exe', ['/d', '/c', 'scripts\\FinPath.bat'], {
        env: { ...env, FINPATH_NO_BROWSER: '1' },
        encoding: 'utf8',
        timeout: 20000,
      });
      expect(output).toContain('FinPath http://127.0.0.1:' + port + '/');
    }
    expect(opened).toEqual(Array(2).fill('http://127.0.0.1:' + port + '/'));
    const preconnect = connect(port, '127.0.0.1');
    await once(preconnect, 'connect');
    preconnect.on('error', () => preconnect.destroy());
    const stopped = once(child, 'close');
    child.kill();
    await stopped;
    preconnect.destroy();
  } finally {
    if (server.listening) server.close();
    if (child && child.exitCode === null && child.signalCode === null) {
      const exit = once(child, 'close');
      child.kill();
      await exit;
    }
    rmSync(dir, { recursive: true, force: true });
  }
}, 75000);
