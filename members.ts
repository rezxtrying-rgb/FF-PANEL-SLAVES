import { db } from '@/db';
import { accounts, requests, sessions, type Account } from '@/db/schema';
import { and, count, eq, or } from 'drizzle-orm';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { email, password, username } from './validation';
import {
  assertStore,
  digest,
  hashPassword,
  inviteCode,
  matches,
  requester,
  signIn,
  throttle,
} from './security';
import { changed } from './live';
import { getConfig } from './database';
import { isVIP, toPaise } from './catalog-types';
import { alertOffice, getBotToken } from './services';
import type { Result } from './model';

export async function register(data: unknown, req: Request) {
  throttle('signups-' + requester(req), 12, 600000);
  const input = z
    .object({
      username,
      email,
      password,
      confirm: password,
      invite: z.string().trim().toUpperCase().max(32).optional(),
    })
    .parse(data);
  assertStore(input.password === input.confirm, 'Passwords do not match.');
  assertStore(
    input.email !== process.env.STORE_ADMIN_EMAIL?.toLowerCase() && input.username !== 'store-owner',
    'Username or email already registered.',
    409,
  );
  let invitedBy: string | undefined;
  if (input.invite) {
    const [ref] = await db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.invite, input.invite));
    assertStore(ref, 'Invite code not found. Check it or leave it blank.');
    invitedBy = ref.id;
  }
  const [member] = await db
    .insert(accounts)
    .values({
      username: input.username,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      invite: inviteCode(),
      invitedBy,
    })
    .onConflictDoNothing()
    .returning({ id: accounts.id });
  assertStore(member, 'That username or email is taken. Try signing in instead.', 409);
  await signIn(member.id, req);
  await changed(invitedBy || 'staff');
  return { message: 'Account created. Welcome to FF PANEL SLAVES!' };
}
export async function login(data: unknown, req: Request) {
  const input = z.object({ identity: z.string().trim().toLowerCase().min(1).max(254), password }).parse(data);
  throttle(`login-${requester(req)}`, 30);
  throttle('login-id-' + input.identity, 10);
  const [member] = await db
    .select()
    .from(accounts)
    .where(or(eq(accounts.email, input.identity), eq(accounts.username, input.identity)))
    .limit(1);
  const valid = await matches(input.password, member?.passwordHash);
  assertStore(
    member && valid && (!member.admin || input.identity === member.email),
    'Incorrect username, email or password.',
    401,
  );
  assertStore(!member.suspended, 'Your account is paused. Contact support.', 403);
  await signIn(member.id, req);
  return { message: 'Signed in successfully.' };
}
export async function memberAction(
  member: Account,
  action: string,
  data: unknown,
  req: Request,
): Promise<Result | null> {
  let result: Result = { message: 'Saved.' };
  switch (action) {
    case 'password': {
      const { current, next, confirm } = z
        .object({ current: password, next: password, confirm: password })
        .parse(data);
      throttle('pw-' + member.id, 6);
      assertStore(await matches(current, member.passwordHash), 'Current password is incorrect.');
      assertStore(next === confirm, 'Passwords do not match.');
      const passwordHash = await hashPassword(next);
      await db.transaction(async (tx) => {
        await tx.update(accounts).set({ passwordHash }).where(eq(accounts.id, member.id));
        await tx.delete(sessions).where(eq(sessions.userId, member.id));
      });
      await signIn(member.id, req);
      result = { message: 'Password changed. Other sessions have been signed out.' };
      break;
    }
    case 'coupon': {
      throttle('coupon-' + member.id, 6);
      const { code } = z.object({ code: z.string().trim().toUpperCase().min(1).max(40) }).parse(data);
      const config = await getConfig();
      assertStore(config.coupon && config.coupon === code, 'This coupon is invalid or expired.');
      await db.update(accounts).set({ vip: true }).where(eq(accounts.id, member.id));
      result = { message: 'VIP Reseller access activated.' };
      break;
    }
    case 'change-access': {
      const { revoke } = z.object({ revoke: z.boolean() }).parse(data);
      assertStore(isVIP(member) || revoke, 'VIP Reseller access is required (deposit ₹50+).', 403);
      const token = 'ffs_live_' + randomBytes(20).toString('hex');
      await db
        .update(accounts)
        .set({ accessHash: revoke ? null : digest(token), accessHint: revoke ? null : token.slice(-5) })
        .where(eq(accounts.id, member.id));
      result = revoke ? { message: 'API access revoked.' } : { accessKey: token };
      break;
    }
    case 'request-verify': {
      assertStore(!member.verified, 'Your account is already verified.');
      throttle('req-verify-' + member.id, 3, 600000);
      const [existing] = await db
        .select({ id: requests.id })
        .from(requests)
        .where(
          and(
            eq(requests.userId, member.id),
            eq(requests.kind, 'verification'),
            eq(requests.status, 'pending'),
          ),
        )
        .limit(1);
      assertStore(!existing, 'Your verification request is already pending review.', 409);
      await db.insert(requests).values({
        userId: member.id,
        kind: 'verification',
        subject: 'Account Verification Request',
        message: `User ${member.username} (${member.email}) requested manual account verification.`,
      });
      void alertOffice(`New verification request from ${member.username} (${member.email}).`);
      result = { message: 'Verification request sent for manual review.' };
      break;
    }
    case 'submit-request': {
      throttle('req-other-' + member.id, 5, 600000);
      const input = z
        .object({
          subject: z.string().trim().min(3, 'Enter a short subject.').max(100),
          message: z.string().trim().min(5, 'Describe your request.').max(1000),
        })
        .parse(data);
      const [{ total }] = await db
        .select({ total: count() })
        .from(requests)
        .where(and(eq(requests.userId, member.id), eq(requests.status, 'pending')));
      assertStore(total < 5, 'You already have 5 pending requests. Wait for review first.', 409);
      await db.insert(requests).values({
        userId: member.id,
        kind: 'other',
        subject: input.subject,
        message: input.message,
      });
      void alertOffice(`New user request from ${member.username}: ${input.subject}`);
      result = { message: 'Request submitted for manual review.' };
      break;
    }
    case 'tg-link': {
      throttle('tg-link-' + member.id, 10);
      const config = await getConfig();
      assertStore(
        config.botUsername && getBotToken(config),
        'Telegram bot is not configured yet. Please check back later.',
        503,
      );
      const token = randomBytes(16).toString('hex');
      await db
        .update(accounts)
        .set({ tgLinkToken: token, tgLinkExpires: new Date(Date.now() + 30 * 60 * 1000) })
        .where(eq(accounts.id, member.id));
      return {
        linkUrl: `https://t.me/${encodeURIComponent(config.botUsername)}?start=link_${token}`,
        botUsername: config.botUsername,
      };
    }
    case 'tg-prefs': {
      const input = z
        .object({
          purchases: z.boolean(),
          deposits: z.boolean(),
          lowBalance: z.boolean(),
          lowBalanceThreshold: z.coerce.number().min(1).max(100000),
        })
        .parse(data);
      await db
        .update(accounts)
        .set({
          tgPrefs: {
            purchases: input.purchases,
            deposits: input.deposits,
            lowBalance: input.lowBalance,
            lowBalanceThreshold: toPaise(input.lowBalanceThreshold),
          },
        })
        .where(eq(accounts.id, member.id));
      result = { message: 'Telegram alert preferences saved.' };
      break;
    }
    case 'tg-unlink': {
      await db
        .update(accounts)
        .set({
          tgChatId: null,
          tgUsername: '',
          tgFirstName: '',
          tgLinkToken: null,
          tgLinkExpires: null,
        })
        .where(eq(accounts.id, member.id));
      result = { message: 'Telegram bot disconnected.' };
      break;
    }
    default:
      return null;
  }
  await changed(member.id);
  return result;
}
