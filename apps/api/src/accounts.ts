import {
  API_PREFIX,
  AccountResponseSchema,
  NewAccountSchema,
  EditAccountSchema,
} from '@finpath/contracts';
import type { openLocalLedger } from '@finpath/persistence/local-sqlite';
import type { Hono } from 'hono';
import { getAuthContext } from './auth.ts';
import { ApiFailure, type ApiEnvironment } from './errors.ts';
import { hashInputs } from './audit-hash.ts';
import { readBoundedJson } from './request.ts';
export type AccountAdmin = ReturnType<typeof openLocalLedger>['accountAdmin'];
export function registerAccounts(app: Hono<ApiEnvironment>, admin?: AccountAdmin) {
  const path = `${API_PREFIX}/private/accounts`;
  function result(write: () => unknown) {
    try {
      return AccountResponseSchema.parse(write());
    } catch (e) {
      if (e instanceof Error && e.message === 'ACCOUNT_CONFLICT') throw new ApiFailure('CONFLICT');
      if (e instanceof Error && e.message === 'ACCOUNT_DENIED') throw new ApiFailure('NOT_FOUND');
      throw e;
    }
  }
  app.get(`${path}/archived`, (c) => {
    if (!admin) throw new ApiFailure('SERVICE_UNAVAILABLE');
    return c.json(
      AccountResponseSchema.array().parse(admin.archived(getAuthContext(c).workspaceId)),
    );
  });
  app.post(path, async (c) => {
    const { workspaceId, actorId } = getAuthContext(c);
    if (!admin) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const key = c.req.header('Idempotency-Key');
    const input = NewAccountSchema.safeParse(await readBoundedJson(c.req.raw, 4096));
    if (!input.success || !key || !/^[!-~]{1,128}$/.test(key))
      throw new ApiFailure('INVALID_REQUEST');
    const { name, kind, currency, liquidityClass, openingMinor } = input.data;
    const prefix = `acct-${(await hashInputs([workspaceId, actorId, key])).slice(0, 32)}-`;
    const id = prefix + (await hashInputs(input.data)).slice(0, 32);
    return c.json(
      result(() =>
        admin.create(
          {
            id,
            workspaceId,
            name,
            kind,
            currency,
            liquidityClass: kind === 'asset' ? (liquidityClass ?? 'liquid') : null,
            archivedAt: null,
          },
          actorId,
          prefix,
          BigInt(openingMinor),
        ),
      ),
      201,
    );
  });
  app.patch(`${path}/:id`, async (c) => {
    const { workspaceId, actorId } = getAuthContext(c);
    if (!admin) throw new ApiFailure('SERVICE_UNAVAILABLE');
    const input = EditAccountSchema.safeParse(await readBoundedJson(c.req.raw, 4096));
    if (!input.success) throw new ApiFailure('INVALID_REQUEST');
    return c.json(result(() => admin.edit(workspaceId, actorId, c.req.param('id'), input.data)));
  });
}
