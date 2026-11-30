import { ApiFailure } from './errors.ts';

export async function readJson(request: Request): Promise<unknown> {
  if (
    request.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  ) {
    throw new ApiFailure('INVALID_REQUEST');
  }
  try {
    return await request.json();
  } catch {
    throw new ApiFailure('INVALID_REQUEST');
  }
}

export function hasDatabaseMessage(error: unknown, message: string): boolean {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (current.message.includes(message)) return true;
  }
  return false;
}

export async function readBoundedJson(request: Request, byteLimit: number) {
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !==
      'application/json' ||
    !request.body
  ) {
    throw new ApiFailure('INVALID_REQUEST');
  }
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let body = '';
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > byteLimit) {
        await reader.cancel();
        throw new ApiFailure('INVALID_REQUEST');
      }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode()) as unknown;
  } catch {
    throw new ApiFailure('INVALID_REQUEST');
  } finally {
    reader.releaseLock();
  }
}
