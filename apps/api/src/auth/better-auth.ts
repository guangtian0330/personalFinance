import type { AuthContext, AuthProvider } from '@finpath/core';

export interface SessionDependencies {
  readonly origin?: string;
  handle?(request: Request): Promise<Response>;
  api: {
    getSession(input: { headers: Headers; query: { disableCookieCache: true } }): Promise<{
      user: { id: string };
      session: { userId: string; expiresAt: Date };
    } | null>;
  };
  resolveActiveMembership(subject: string): Promise<AuthContext | null>;
}

function validId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.trim() === value &&
    !value.startsWith('synthetic-local-')
  );
}

export function betterAuthProvider(dependencies: SessionDependencies): AuthProvider {
  return {
    async authenticate(cookie) {
      if (!cookie) return null;
      const result = await dependencies.api.getSession({
        headers: new Headers({ cookie }),
        query: { disableCookieCache: true },
      });
      if (
        !result ||
        !validId(result.user.id) ||
        result.session.userId !== result.user.id ||
        !(
          result.session.expiresAt instanceof Date &&
          result.session.expiresAt.getTime() > Date.now()
        )
      )
        return null;
      const membership = await dependencies.resolveActiveMembership(result.user.id);
      if (!membership || !validId(membership.actorId) || !validId(membership.workspaceId))
        return null;
      return { actorId: membership.actorId, workspaceId: membership.workspaceId };
    },
  };
}
