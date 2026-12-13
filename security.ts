import {
  createHash,
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cookies } from 'next/headers';
import { and, eq, gt, lt } from 'drizzle-orm';
import { ZodError } from 'zod';
import { db } from '@/db';
import { accounts, sessions } from '@/db/schema';

export class StoreError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export function assertStore(ok: unknown, message: string, status = 400): asserts ok {
  if (!ok) throw new StoreError(message, status);
}
export function failure(e: unknown) {
  let message = 'Something went wrong. Please try again.';
  let status = 500;
  if (e instanceof StoreError) ({ message, status } = e);
  else if (e instanceof ZodError) {
    const issue = e.issues[0];
    message = `${issue.path.join(' · ') || 'Form'}: ${issue.message}`;
    status = 400;
  } else if (e instanceof SyntaxError) {
    message = 'Invalid request.';
    status = 400;
  } else if ((e as { cause?: { code?: string } })?.cause?.code === '23505') {
    message = 'That value is already in use. Check the details and try again.';
    status = 409;
  } else console.error('Store operation failed', e instanceof Error ? e.name : 'unexpected error');
  return Response.json({ status: 'error', message }, { status, headers: { 'Cache-Control': 'no-store' } });
}
export function sameSite(req: Request) {
  assertStore(
    req.headers.get('sec-fetch-site') !== 'cross-site',
    'This request must originate from the store.',
    403,
  );
  const origin = req.headers.get('origin');
  const host = (req.headers.get('x-forwarded-host') || req.headers.get('host'))?.split(',')[0].trim();
  if (origin && host)
    assertStore(
      new URL(origin).host === host || new URL(origin).host === req.headers.get('host'),
      'Request origin not allowed.',
      403,
    );
}
export const digest = (value: string) => createHash('sha256').update(value).digest('hex');
export const inviteCode = () => randomBytes(5).toString('hex').toUpperCase();
const derive = (value: string, salt: string) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(value, salt, 64, { N: 32768, maxmem: 64 * 1024 * 1024 }, (err, key) =>
      err ? reject(err) : resolve(key),
    );
  });
export async function hashPassword(value: string) {
  const salt = randomBytes(20).toString('hex');
  return salt + ':' + (await derive(value, salt)).toString('hex');
}
export async function matches(value: string, hash?: string) {
  const [salt, hex] = (hash || '').split(':');
  const key = await derive(value, salt || 'no-account');
  return Boolean(hex?.length === 128 && timingSafeEqual(key, Buffer.from(hex, 'hex')));
}
let cachedKey: Buffer | null = null;
function key() {
  if (cachedKey) return cachedKey;
  const raw = process.env.STORE_ENCRYPTION_KEY?.trim();
  if (raw) {
    cachedKey = /^[a-f0-9]{64}$/i.test(raw)
      ? Buffer.from(raw, 'hex')
      : createHash('sha256').update(raw).digest();
    return cachedKey;
  }
  const keyFile = join(process.cwd(), '.store.key');
  try {
    if (existsSync(keyFile)) {
      const stored = readFileSync(keyFile, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(stored)) {
        cachedKey = Buffer.from(stored, 'hex');
        return cachedKey;
      }
    }
    const generated = randomBytes(32).toString('hex');
    writeFileSync(keyFile, generated, { mode: 0o600, flag: 'w' });
    cachedKey = Buffer.from(generated, 'hex');
    return cachedKey;
  } catch {
    const seed = process.env.DATABASE_URL || '';
    assertStore(seed, 'Secure key storage has not been configured.', 503);
    cachedKey = createHash('sha256').update('ff-panel-slaves:' + seed).digest();
    return cachedKey;
  }
}
export function seal(value: string) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), nonce);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64');
}
export function unseal(value: string) {
  const bytes = Buffer.from(value, 'base64');
  const cipher = createDecipheriv('aes-256-gcm', key(), bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8');
}
const cookieName = 'ff_store';
export async function currentAccount() {
  const token = (await cookies()).get(cookieName)?.value;
  if (!token) return null;
  const [row] = await db
    .select({ member: accounts })
    .from(sessions)
    .innerJoin(accounts, eq(sessions.userId, accounts.id))
    .where(
      and(eq(sessions.hash, digest(token)), gt(sessions.expires, new Date()), eq(accounts.suspended, false)),
    )
    .limit(1);
  return row?.member ?? null;
}
export async function signOut() {
  const jar = await cookies();
  const token = jar.get(cookieName)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.hash, digest(token)));
  jar.delete(cookieName);
}
export async function signIn(id: string, req: Request) {
  const jar = await cookies();
  const previous = jar.get(cookieName)?.value;
  const token = randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + 14 * 86400000);
  await db.transaction(async (tx) => {
    if (previous) await tx.delete(sessions).where(eq(sessions.hash, digest(previous)));
    await tx.delete(sessions).where(lt(sessions.expires, new Date()));
    await tx.insert(sessions).values({ userId: id, hash: digest(token), expires });
  });
  const secure =
    (req.headers.get('x-forwarded-proto') || new URL(req.url).protocol).startsWith('https') ||
    req.headers.get('origin')?.startsWith('https://') === true;
  // Allow a secure, top-level-site partitioned session when the shop is embedded in a preview frame.
  jar.set(cookieName, token, {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    partitioned: secure,
    path: '/',
    expires,
  });
}
const limits = new Map<string, { until: number; count: number }>();
export function throttle(label: string, max: number, period = 60000) {
  const now = Date.now();
  if (limits.size > 1000) for (const [k, v] of limits) if (v.until < now) limits.delete(k);
  let rate = limits.get(label);
  if (!rate || now >= rate.until) {
    rate = { until: now + period, count: 0 };
    limits.set(label, rate);
  }
  assertStore(++rate.count <= max, 'Too many requests. Please try again in a minute.', 429);
}
export const requester = (req: Request) =>
  req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'local';
