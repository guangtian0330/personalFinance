import { SessionRequests } from '@finpath/contracts';
export function sessionOperation(request: Request, origin?: string) {
  const url = new URL(request.url);
  const path = url.pathname.slice('/api/v1/auth/'.length);
  if (
    !origin ||
    url.origin !== origin ||
    request.headers.get('origin') !== origin ||
    request.method !== 'POST' ||
    !Object.hasOwn(SessionRequests, path) ||
    url.search ||
    request.headers.get('content-type')?.split(';')[0] !== 'application/json'
  )
    return null;
  return path;
}
