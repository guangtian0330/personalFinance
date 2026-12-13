import { lstatSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, extname } from 'node:path';

const types = new Map([
  ['.js', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.woff2', 'font/woff2'],
]);

// Read a fixed allowlist at startup. Request paths never reach filesystem APIs.
export function loadLocalWeb(root = fileURLToPath(new URL('../../web/build/', import.meta.url))) {
  const assets = join(root, 'assets');
  if (
    !lstatSync(root).isDirectory() ||
    !lstatSync(assets).isDirectory() ||
    !lstatSync(join(root, 'index.html')).isFile()
  )
    throw new Error('Invalid web build');
  const index = readFileSync(join(root, 'index.html'), 'utf8').replace(
    '<html ',
    '<html data-finpath-local="true" ',
  );
  const files = new Map<string, { type: string; bytes: Uint8Array<ArrayBuffer> }>();
  for (const entry of readdirSync(assets, { withFileTypes: true })) {
    const type = types.get(extname(entry.name));
    if (entry.isFile() && type)
      files.set('/assets/' + entry.name, { type, bytes: readFileSync(join(assets, entry.name)) });
  }
  const references = [...index.toString().matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)];
  if (!references.length || references.some((m) => !files.has(m[1] ?? '')))
    throw new Error('Incomplete web build');
  return (request: Request) => {
    if (!['GET', 'HEAD'].includes(request.method))
      return new Response(null, { status: 405, headers: { Allow: 'GET, HEAD' } });
    const path = new URL(request.url).pathname;
    const file = files.get(path);
    if (
      !file &&
      path !== '/' &&
      path !== '/index.html' &&
      (path === '/assets' ||
        path.startsWith('/assets/') ||
        /[.%]/.test(path) ||
        !request.headers.get('Accept')?.includes('text/html'))
    )
      return new Response(null, { status: 404 });
    return new Response(request.method === 'HEAD' ? null : (file?.bytes ?? index), {
      headers: {
        'Content-Type': file?.type ?? 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
      },
    });
  };
}

export function localHandler(
  origin: string,
  api: (request: Request) => Response | Promise<Response>,
  web: ReturnType<typeof loadLocalWeb>,
) {
  const host = new URL(origin).host;
  return (req: Request) => {
    const url = new URL(req.url);
    const source = req.headers.get('Origin');
    const site = req.headers.get('Sec-Fetch-Site');
    if (
      url.origin !== origin ||
      req.headers.get('host') !== host ||
      (source !== null && source !== origin) ||
      (site !== null && site !== 'same-origin' && site !== 'none') ||
      Array.from(req.headers.keys()).some(
        (name) => name === 'forwarded' || name.startsWith('x-forwarded-'),
      )
    )
      return new Response(null, { status: 403 });
    if (url.pathname === '/health' && req.method === 'GET')
      return Promise.resolve(api(req)).then((response) => {
        response.headers.set('X-FinPath-Local', '1');
        return response;
      });
    if (/^\/(api|health)(\/|$)/.test(url.pathname)) return api(req);
    if (url.pathname === '/auth') return new Response(null, { status: 404 });
    return web(req);
  };
}
