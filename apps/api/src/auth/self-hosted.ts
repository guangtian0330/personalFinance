import { SessionRequests, SessionStatusSchema } from '@finpath/contracts';
import { readBoundedJson } from '../request.ts';
import { betterAuth, type BetterAuthOptions } from 'better-auth';
import type { SessionDependencies } from './better-auth.ts';

export function createSessionHost(options: {
  origin: string;
  database: NonNullable<BetterAuthOptions['database']>;
  secret: string;
  deliverReset: (email: string, token: string) => Promise<void>;
  resolveActiveMembership: SessionDependencies['resolveActiveMembership'];
}) {
  const { origin, database, secret, deliverReset, resolveActiveMembership } = options;
  if (
    !origin.startsWith('https://') ||
    new URL(origin).origin !== origin ||
    secret.trim().length < 32
  )
    throw new Error('Invalid session host configuration');
  const provider = betterAuth({
    baseURL: origin,
    basePath: '/api/v1/auth',
    database,
    secret,
    telemetry: { enabled: false },
    logger: { disabled: true },
    advanced: { useSecureCookies: true },
    session: { cookieCache: { enabled: false } },
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ user, token }) => deliverReset(user.email, token),
    },
  });
  return {
    origin,
    api: provider.api,
    resolveActiveMembership,
    async handle(request: Request) {
      const url = new URL(request.url);
      const path = url.pathname.slice('/api/v1/auth/'.length);
      if (
        url.origin !== origin ||
        request.headers.get('origin') !== origin ||
        request.method !== 'POST' ||
        !Object.hasOwn(SessionRequests, path) ||
        url.search ||
        request.headers.get('content-type')?.split(';')[0] !== 'application/json'
      )
        return new Response(null, { status: 403 });
      const schema = SessionRequests[path as keyof typeof SessionRequests];
      const parsed = schema.safeParse(await readBoundedJson(request, 8192).catch(() => null));
      if (!parsed.success) return new Response(null, { status: 400 });
      const inputHeaders = new Headers(request.headers);
      inputHeaders.delete('content-length');
      const result = await provider.handler(
        new Request(url, {
          method: 'POST',
          headers: inputHeaders,
          body: JSON.stringify(parsed.data),
        }),
      );
      const headers = new Headers({ 'Cache-Control': 'no-store' });
      for (const cookie of result.headers.getSetCookie()) headers.append('Set-Cookie', cookie);
      const generic = path === 'sign-up/email' || path === 'request-password-reset';
      const status =
        result.status >= 500 ? 503 : result.status === 429 ? 429 : generic || result.ok ? 204 : 400;
      return new Response(null, { status: SessionStatusSchema.parse(status), headers });
    },
  };
}
