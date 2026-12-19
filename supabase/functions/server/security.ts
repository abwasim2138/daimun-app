// Request hardening shared by both deployed functions (`server` for the web,
// `make-server-ccfc9a6d` for the iOS app). Keep the two copies identical:
//   supabase/functions/server/security.ts
//   src/app/supabase/functions/server/security.ts

import * as kv from './kv_store.tsx';

/** Largest request body accepted anywhere. A masjid with a full year of
 *  events and scheduled changes is well under this; the cap stops anyone
 *  bloating the public masjid list every user downloads. */
export const MAX_BODY_BYTES = 256 * 1024;

/** Global middleware: reject oversized bodies before a handler parses them. */
export async function bodyLimit(c: any, next: any) {
  const len = Number(c.req.header('content-length') || 0);
  if (len > MAX_BODY_BYTES) return c.json({ error: 'Request too large' }, 413);
  await next();
}

/** True when a parsed body is over the cap (covers bodies sent without a
 *  Content-Length header). */
export function tooLarge(body: unknown): boolean {
  try { return JSON.stringify(body).length > MAX_BODY_BYTES; } catch { return true; }
}

/** The caller's IP as Supabase's edge reports it. */
export function clientIp(c: any): string {
  const forwarded = String(c.req.header('x-forwarded-for') || '').split(',')[0].trim();
  return forwarded || String(c.req.header('cf-connecting-ip') || '') || 'unknown';
}

/**
 * Fixed-window counter in the KV store. Returns true once `id` has been seen
 * more than `limit` times in the current `windowSec` window. Fails open: if
 * the store errors, the request goes through rather than breaking a form.
 * One key per (route, caller), overwritten each window.
 */
export async function overLimit(id: string, limit: number, windowSec: number): Promise<boolean> {
  try {
    const key = `ratelimit:${id}`;
    const now = Date.now();
    const rec: any = await kv.get(key);
    const fresh = !rec || now - Number(rec.start) >= windowSec * 1000;
    const next = fresh ? { count: 1, start: now } : { count: Number(rec.count) + 1, start: Number(rec.start) };
    await kv.set(key, next);
    return next.count > limit;
  } catch (err) {
    console.log(`[ratelimit] store error, allowing: ${err}`);
    return false;
  }
}

export function tooManyRequests(c: any, windowSec: number) {
  return c.json(
    { error: 'Too many requests. Please try again later.' },
    429,
    { 'Retry-After': String(windowSec) },
  );
}

/** Route middleware: at most `limit` requests per IP per `windowSec`. */
export function rateLimit(name: string, limit: number, windowSec: number) {
  return async (c: any, next: any) => {
    if (await overLimit(`${name}:ip:${clientIp(c)}`, limit, windowSec)) return tooManyRequests(c, windowSec);
    await next();
  };
}

/** Per-address limit for routes that send email, so one inbox can't be
 *  flooded from many IPs. */
export async function emailOverLimit(name: string, email: unknown, limit: number, windowSec: number) {
  const addr = String(email || '').toLowerCase().trim();
  if (!addr) return false;
  return overLimit(`${name}:email:${addr}`, limit, windowSec);
}

/**
 * Fields a masjid-scoped admin may not set through `PUT /mosques/:id`:
 * identity and timestamps the server owns, and sync settings (time sync has
 * its own endpoint; event and janaza sync are set up by an unrestricted
 * admin). Unrestricted admins are not filtered.
 */
export const SCOPED_ADMIN_PROTECTED_FIELDS = [
  'id', 'createdAt', 'updatedAt', 'autoUpdatedAt', 'timeSync', 'eventSync', 'janazaSync',
];

export function stripProtectedFields(updates: Record<string, unknown>) {
  const clean: Record<string, unknown> = {};
  const dropped: string[] = [];
  for (const [k, v] of Object.entries(updates || {})) {
    if (SCOPED_ADMIN_PROTECTED_FIELDS.includes(k)) dropped.push(k);
    else clean[k] = v;
  }
  return { clean, dropped };
}
