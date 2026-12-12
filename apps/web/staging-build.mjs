import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
export async function stage() {
  const outDir = mkdtempSync(join(tmpdir(), 'finpath-stage-'));
  await build({
    root,
    configFile: join(root, 'vite.config.mjs'),
    mode: 'staging',
    envFile: false,
    envPrefix: [],
    logLevel: 'error',
    build: { outDir, emptyOutDir: false },
  });
  const files = readdirSync(outDir, { recursive: true })
    .filter((f) => statSync(join(outDir, f)).isFile())
    .sort();
  if (!files.includes('index.html')) throw new Error('Missing entrypoint');
  const manifest = files.map((f) => [
    f.replaceAll('\\', '/'),
    createHash('sha256')
      .update(readFileSync(join(outDir, f)))
      .digest('hex'),
  ]);
  return { outDir, manifest };
}
if (import.meta.main) console.log(JSON.stringify(await stage()));
