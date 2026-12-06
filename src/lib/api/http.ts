import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import { redact } from '@/lib/db';
import { HttpError } from '@/lib/rate-limit';

/** JSON request bodies are small forms; anything larger is refused before it is parsed. */
const JSON_LIMIT = 20_000;

/** Reads the request body, refusing it as soon as it passes `limit` bytes so nothing large is buffered. */
export async function boundedBody(request: NextRequest, limit: number) {
  if (Number(request.headers.get('content-length')) > limit) throw new Error('Request exceeds the size limit');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Missing request body');
  const pieces: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw new Error('Request exceeds the size limit');
    }
    pieces.push(value);
  }
  return Buffer.concat(pieces);
}

/** Parses a bounded JSON body and validates it against `schema`. */
export async function parseJson<T>(request: NextRequest, schema: z.ZodType<T>): Promise<T> {
  return schema.parse(JSON.parse((await boundedBody(request, JSON_LIMIT)).toString('utf8')));
}

/** A file download. Never cached: reports, traces and notes can contain source excerpts. */
export function attachment(body: string, filename: string, contentType: string) {
  return new NextResponse(body, {
    headers: {
      'Content-Type': `${contentType}; charset=utf-8`,
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store',
    },
  });
}

/** A pretty-printed JSON download, for traces and exports. */
export function jsonAttachment(value: unknown, filename: string) {
  return attachment(JSON.stringify(value, null, 2), filename, 'application/json');
}

/**
 * Turns any thrown error into a JSON error response. Messages are written for users and are redacted
 * of configured secrets. HttpError carries its own status and headers; otherwise a missing item is 404,
 * an oversized body 413 and everything else 400.
 */
export function errorResponse(error: unknown) {
  const message = error instanceof z.ZodError ? 'Invalid request. Check the required fields and supported limits.' : error instanceof Error ? error.message : 'Request failed';
  const status = error instanceof HttpError ? error.status : message.includes('not found') ? 404 : /size limit/.test(message) ? 413 : 400;
  return NextResponse.json({ error: redact(message) }, { status, headers: error instanceof HttpError ? error.headers : undefined });
}
