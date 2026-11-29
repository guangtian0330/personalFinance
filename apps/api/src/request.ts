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
