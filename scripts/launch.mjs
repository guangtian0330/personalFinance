import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
async function ready(origin) {
  let response;
  try {
    response = await fetch(origin + '/health', {
      redirect: 'manual',
      signal: AbortSignal.timeout(2500),
    });
  } catch (error) {
    if (error.cause?.code === 'ECONNREFUSED') return false;
    throw error;
  }
  if (response.status !== 200 || response.headers.get('x-finpath-local') !== '1')
    throw new Error('Port already occupied');
  const body = await response.json();
  if (body.status !== 'ok' || body.service !== 'finpath-api') throw new Error('Unknown service');
  return true;
}
export async function launch(env, open) {
  const port = Number(env.PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid port');
  const origin = 'http://127.0.0.1:' + port;
  // An OS-backed SQLite lock serializes double-clicks and is released on process exit.
  const lock = new DatabaseSync(join(tmpdir(), 'finpath-launch-' + port + '.sqlite3'));
  let child;
  try {
    lock.exec('PRAGMA busy_timeout=60000; BEGIN IMMEDIATE');
    if (!(await ready(origin))) {
      if (
        !existsSync(join(root, 'apps/api/dist/local.js')) ||
        !existsSync(join(root, 'apps/web/build/index.html'))
      )
        throw new Error('Run pnpm build first');
      child = spawn(process.execPath, ['apps/api/dist/local.js'], {
        cwd: root,
        env,
        stdio: 'inherit',
      });
      await once(child, 'spawn');
      const until = Date.now() + 55000;
      while (!(await ready(origin))) {
        if (child.exitCode !== null || child.signalCode !== null || Date.now() > until)
          throw new Error('Service did not start');
        await delay(250);
      }
    }
  } catch (error) {
    if (child && child.exitCode === null) child.kill();
    throw error;
  } finally {
    lock.close();
  }
  console.log('FinPath ' + origin + '/');
  try {
    await open(origin + '/');
  } catch {
    console.warn('Please open ' + origin);
  }
  return child;
}
if (import.meta.main) {
  try {
    const child = await launch(process.env, async (url) => {
      if (process.env.FINPATH_NO_BROWSER === '1') return;
      const browser = spawn('cmd.exe', ['/d', '/c', 'start', '', url], { windowsHide: true });
      const [code] = await once(browser, 'exit');
      if (code) console.warn('Please open ' + url);
    });
    if (child) {
      console.log('Keep this window open. Press Ctrl+C to stop.');
      process.once('SIGINT', () => child.kill());
      process.once('SIGTERM', () => child.kill());
      if (child.exitCode === null && child.signalCode === null) await once(child, 'exit');
      if (child.exitCode) process.exitCode = 1;
    }
  } catch {
    console.error(
      'FinPath cannot start. Check the build and whether another application is using this port.',
    );
    process.exitCode = 1;
  }
}
