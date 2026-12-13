import {
  API_PREFIX,
  LocalRestoreRequestSchema,
  LocalRestoreConfirmSchema,
} from '@finpath/contracts';
import type { openLocalLedger } from '@finpath/persistence/local-sqlite';
import { getAuthContext } from './auth.ts';
import { createApp } from './index.ts';
import { ApiFailure } from './errors.ts';
import { readBoundedJson } from './request.ts';

export function standaloneApi(
  ledger: ReturnType<typeof openLocalLedger>,
  standaloneOwner: { workspaceId: string; actorId: string },
  port: number,
) {
  const base = API_PREFIX + '/private/backups/local';
  const recovery = ledger.recovery;
  let active = 0,
    restoring = false;
  function build() {
    const app = createApp(
      { runtime: 'local-node' },
      { ...ledger, loopbackPort: port, standaloneOwner },
    );
    app.get(base, (c) => c.json(recovery.list()));
    app.post(base + '/download', (c) => {
      const { bytes, id } = recovery.download(getAuthContext(c));
      return c.body(bytes, 200, {
        'Content-Type': 'application/vnd.sqlite3',
        'Content-Disposition': 'attachment; filename="' + id + '"',
        'X-Content-Type-Options': 'nosniff',
      });
    });
    app.post(base + '/preview', async (c) => {
      const input = LocalRestoreRequestSchema.safeParse(await readBoundedJson(c.req.raw, 1024));
      if (!input.success) throw new ApiFailure('INVALID_REQUEST');
      try {
        return c.json(recovery.preview(input.data.id, getAuthContext(c)));
      } catch {
        throw new ApiFailure('UNPROCESSABLE_ENTITY');
      }
    });
    app.post(base + '/restore', async (c) => {
      const input = LocalRestoreConfirmSchema.safeParse(await readBoundedJson(c.req.raw, 1024));
      if (!input.success) throw new ApiFailure('INVALID_REQUEST');
      if (active !== 1 || restoring) throw new ApiFailure('CONFLICT');
      restoring = true;
      try {
        const result = await recovery.restore(input.data.id, input.data.token, getAuthContext(c));
        api = build();
        return c.json(result);
      } catch {
        throw new ApiFailure(recovery.blocked() ? 'SERVICE_UNAVAILABLE' : 'CONFLICT');
      } finally {
        restoring = false;
      }
    });
    return app;
  }
  let api = build();
  let stopping = false;
  let drained: () => void;
  const done = new Promise<void>((resolve) => {
    drained = resolve;
  });
  return {
    stop() {
      stopping = true;
      if (!active) drained();
      return done;
    },
    async handle(req: Request) {
      if (stopping || restoring || recovery.blocked()) return new Response(null, { status: 503 });
      active++;
      try {
        return await api.fetch(req);
      } finally {
        active--;
        if (stopping && !active) drained();
      }
    },
  };
}
