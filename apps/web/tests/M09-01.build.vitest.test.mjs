import { test, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { rmSync } from 'node:fs';
test('M09-01 reproducible offline staging assets', () => {
  const outputs = [];
  try {
    for (let i = 0; i < 2; i++) {
      const result = execFileSync(
        process.execPath,
        [fileURLToPath(new URL('../staging-build.mjs', import.meta.url))],
        { encoding: 'utf8' },
      );
      outputs.push(JSON.parse(result));
    }
    expect(outputs[0].manifest).toEqual(outputs[1].manifest);
    expect(outputs[0].manifest.some(([path]) => path.endsWith('.js'))).toBe(true);
  } finally {
    for (const output of outputs) rmSync(output.outDir, { recursive: true, force: true });
  }
}, 90000);
