import { sessionOperation } from './auth/operation.ts';
import { API_PREFIX, DeletionRequestSchema, DeletionReceiptSchema } from '@finpath/contracts';
import type { Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment, errorResponse } from './errors.ts';
import { readBoundedJson } from './request.ts';

export const retentionPolicy = { retention: 'manual-review', auditCapacity: 512 } as const;
type Event = { action: string; status: number; at: number; requestId: string };
export type PrivacyDependencies = {
  readonly setDeletionRequest?: (
    workspaceId: string,
    actorId: string,
    state: 'pending' | 'cancelled',
  ) => boolean;
  readonly securityClock?: () => number;
  readonly securityAudit?: Event[];
};

export function registerPrivacy(
  app: Hono<ApiEnvironment>,
  deps: PrivacyDependencies,
  origin?: string,
) {
  const now = deps.securityClock ?? Date.now;
  const events = deps.securityAudit ?? [];
  const windows = new Map<string, { end: number; count: number }>();
  const prefix = `${API_PREFIX}/private/`;
  const deletion = `${prefix}deletion-request`;
  app.use(`${API_PREFIX}/*`, async (c, next) => {
    const path = c.req.path;
    const auth = path.startsWith(`${API_PREFIX}/auth/`);
    const action = auth
      ? 'auth'
      : path.startsWith(`${prefix}exports/`)
        ? 'export'
        : path.startsWith(`${prefix}imports/`)
          ? 'import'
          : path.startsWith(`${prefix}backups/`)
            ? 'backup'
            : path === deletion
              ? 'deletion'
              : undefined;
    if (!action) return next();
    const at = now();
    const operation = auth ? sessionOperation(c.req.raw, origin) : null;
    if (!auth || (operation && operation !== 'sign-out')) {
      const key = auth
        ? 'auth'
        : JSON.stringify([getAuthContext(c).workspaceId, getAuthContext(c).actorId]);
      for (const [id, bucket] of windows) if (at >= bucket.end) windows.delete(id);
      const bucket = windows.get(key) ?? { end: at + 60000, count: 0 };
      windows.set(key, bucket);
      if (++bucket.count > (auth ? 20 : 60)) {
        c.header('Retry-After', String(Math.ceil((bucket.end - at) / 1000)));
        c.res = auth ? c.body(null, 429) : errorResponse(c, 'RATE_LIMITED');
      }
    }
    if (!c.finalized) await next();
    events.push({ action, status: c.res.status, at, requestId: c.get('requestId') });
    if (events.length > retentionPolicy.auditCapacity) events.shift();
  });
  app.post(deletion, async (c) => {
    const input = DeletionRequestSchema.safeParse(await readBoundedJson(c.req.raw, 512));
    if (!input.success) throw new ApiFailure('INVALID_REQUEST');
    const { workspaceId, actorId } = getAuthContext(c);
    const state = input.data.action === 'request' ? 'pending' : 'cancelled';
    if (!deps.setDeletionRequest) throw new ApiFailure('SERVICE_UNAVAILABLE');
    if (!deps.setDeletionRequest(workspaceId, actorId, state)) throw new ApiFailure('NOT_FOUND');
    return c.json(DeletionReceiptSchema.parse({ state, retention: retentionPolicy.retention }));
  });
}
