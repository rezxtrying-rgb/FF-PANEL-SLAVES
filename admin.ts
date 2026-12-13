import { db } from '@/db';
import {
  accounts,
  deposits,
  entries,
  images,
  inventory,
  orders,
  products,
  requests,
  sessions,
  settings,
} from '@/db/schema';
import { and, count, eq, inArray, ne } from 'drizzle-orm';
import { z } from 'zod';
import { assertStore, digest, hashPassword, seal, StoreError } from './security';
import { getConfig } from './database';
import { changed } from './live';
import { reviewDeposit, post } from './wallet';
import { resolveOrder } from './purchase';
import {
  assertSafeHttpsUrl,
  escapeHtml,
  fetchBotUsername,
  notifyUser,
  registerBotWebhook,
  reseller,
  syncCatalog,
  testBot,
} from './services';
import { type Result } from './model';
import { isVIP, money, toPaise } from './catalog-types';
import { email, password, username } from './validation';

const media = z
  .string()
  .max(1600)
  .refine(
    (v) =>
      !v ||
      /^\/images\/products\/\d+\.webp$/.test(v) ||
      /^\/api\/media\/[a-f0-9-]{36}$/.test(v) ||
      /^https:\/\/[^\s]+$/i.test(v),
    'Upload an image or enter an HTTPS URL.',
  );
const optionalHttps = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => !v || /^https:\/\/[^\s]+$/i.test(v), 'Use a valid https:// URL.')
  .default('');
const price = z.number().int().min(1).max(100000000);
const plan = z.object({
  duration: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .refine((v) => !['__proto__', 'constructor', 'prototype'].includes(v)),
  price,
  vipPrice: price.nullish(),
  stock: z.number().int().min(0).max(9999999),
  maintenance: z.boolean(),
});
const productInput = z.object({
  id: z.uuid().optional(),
  pid: z.number().int().min(1).max(2147483647),
  name: z.string().trim().min(1).max(100),
  subtitle: z.string().trim().max(180),
  image: media,
  categories: z.array(z.string().min(1).max(60)).max(40),
  maintenance: z.boolean(),
  delivery: z.enum(['reseller', 'inventory']),
  downloadUrl: optionalHttps,
  tutorialUrl: optionalHttps,
  plans: z.array(plan).min(1).max(40),
  keys: z.array(z.string().max(50000)).optional(),
});
async function saveProduct(input: unknown) {
  const { id, keys, ...record } = productInput.parse(input);
  const durations = record.plans.map((p) => p.duration);
  assertStore(new Set(durations).size === durations.length, 'Each duration must have a unique name.');
  await db.transaction(async (tx) => {
    const [config] = await tx.select().from(settings).where(eq(settings.id, 1)).for('share');
    assertStore(
      record.categories.every((id) => config.categories.some((g) => g.id === id)),
      'A category has been removed. Select another one.',
    );
    const [conflict] = await tx.select().from(products).where(eq(products.pid, record.pid));
    assertStore(!conflict || conflict.id === id, 'That PID already belongs to another product.', 409);
    let productId = id;
    if (productId) {
      const [existing] = await tx.select().from(products).where(eq(products.id, productId)).for('update');
      assertStore(existing, 'Product not found.', 404);
      const stored = await tx
        .selectDistinct({ duration: inventory.duration })
        .from(inventory)
        .where(eq(inventory.productId, productId));
      assertStore(
        stored.every((row) => durations.includes(row.duration)),
        'You cannot remove or rename a plan with remaining license keys.',
      );
    } else {
      const [created] = await tx.insert(products).values(record).returning({ id: products.id });
      productId = created.id;
    }
    if (record.delivery === 'inventory') {
      for (const [index, option] of record.plans.entries()) {
        const lines = (keys?.[index] || '')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        assertStore(
          lines.length <= 500 && lines.every((code) => code.length <= 2000),
          'Add up to 500 keys per plan at a time.',
        );
        if (lines.length)
          await tx.insert(inventory).values(
            lines.map((value) => ({
              productId: productId!,
              duration: option.duration,
              secret: seal(value),
              digest: digest(value),
            })),
          );
      }
      const stored = await tx
        .select({ duration: inventory.duration, quantity: count() })
        .from(inventory)
        .where(eq(inventory.productId, productId))
        .groupBy(inventory.duration);
      record.plans = record.plans.map((option) => ({
        ...option,
        stock: stored.find((r) => r.duration === option.duration)?.quantity || 0,
      }));
    }
    await tx.update(products).set(record).where(eq(products.id, productId));
  });
}
const rules = z.record(
  z.uuid(),
  z.object({ hidden: z.boolean(), prices: z.record(z.string().max(64), price) }),
);
export async function manage(action: string, data: unknown): Promise<Result> {
  // This dispatcher is reached only after checking the server-side account role.
  let target = 'all';
  let message = 'Changes saved.';
  switch (action) {
    case 'product':
      await saveProduct(data);
      message = 'Product saved.';
      break;
    case 'remove-product': {
      const { id } = z.object({ id: z.uuid() }).parse(data);
      await db.delete(products).where(eq(products.id, id));
      message = 'Product deleted.';
      break;
    }
    case 'groups': {
      const { categories } = z
        .object({
          categories: z
            .array(
              z.object({ id: z.string().regex(/^[\w-]{1,60}$/), name: z.string().trim().min(1).max(42) }),
            )
            .max(40),
        })
        .parse(data);
      const ids = categories.map((c) => c.id);
      assertStore(
        new Set(ids).size === ids.length &&
          new Set(categories.map((c) => c.name.toLowerCase())).size === ids.length &&
          !ids.includes('all'),
        'Use distinct category names.',
      );
      await db.transaction(async (tx) => {
        await tx.update(settings).set({ categories }).where(eq(settings.id, 1));
        const list = await tx.select().from(products).orderBy(products.pid).for('update');
        for (const p of list) {
          const keep = p.categories.filter((c) => ids.includes(c));
          if (keep.length !== p.categories.length)
            await tx.update(products).set({ categories: keep }).where(eq(products.id, p.id));
        }
      });
      message = 'Categories updated.';
      break;
    }
    case 'account': {
      const { id, granted, newPassword, deposited, unlinkTelegram, ...input } = z
        .object({
          id: z.uuid(),
          username,
          email,
          suspended: z.boolean(),
          verified: z.boolean(),
          granted: z.boolean(),
          deposited: z.number().int().min(0).max(2000000000).optional(),
          newPassword: z.union([password, z.literal('')]).optional(),
          unlinkTelegram: z.boolean().optional(),
        })
        .parse(data);
      assertStore(input.email !== process.env.STORE_ADMIN_EMAIL?.toLowerCase(), 'That email is reserved.');
      const [existing] = await db
        .select()
        .from(accounts)
        .where(and(eq(accounts.id, id), eq(accounts.admin, false)));
      assertStore(existing, 'Customer not found.', 404);
      const passwordHash = newPassword ? await hashPassword(newPassword) : undefined;
      await db.transaction(async (tx) => {
        await tx
          .update(accounts)
          .set({
            ...input,
            vip: granted,
            ...(deposited !== undefined ? { deposited } : {}),
            ...(passwordHash ? { passwordHash } : {}),
            ...(input.suspended ? { accessHash: null, accessHint: null } : {}),
            ...(unlinkTelegram
              ? { tgChatId: null, tgUsername: '', tgFirstName: '', tgLinkToken: null, tgLinkExpires: null }
              : {}),
          })
          .where(and(eq(accounts.id, id), ne(accounts.admin, true)));
        if (input.verified && !existing.verified) {
          await tx
            .update(requests)
            .set({ status: 'approved', reply: 'Verified by admin.' })
            .where(
              and(eq(requests.userId, id), eq(requests.kind, 'verification'), eq(requests.status, 'pending')),
            );
        }
        if (input.suspended || existing.email !== input.email || passwordHash)
          await tx.delete(sessions).where(eq(sessions.userId, id));
      });
      if (input.verified && !existing.verified) {
        void notifyUser(
          id,
          'always',
          `✅ <b>Account Verified!</b>\n\nYour FF PANEL SLAVES account <b>${escapeHtml(input.username)}</b> has been verified by the store admin.`,
        );
      }
      target = id;
      message = 'Account updated.';
      break;
    }
    case 'delete-account': {
      const { id } = z.object({ id: z.uuid() }).parse(data);
      await db.transaction(async (tx) => {
        const [existing] = await tx
          .select({ id: accounts.id })
          .from(accounts)
          .where(and(eq(accounts.id, id), eq(accounts.admin, false)));
        assertStore(existing, 'Customer not found.', 404);
        await tx.delete(orders).where(eq(orders.userId, id));
        await tx.delete(deposits).where(eq(deposits.userId, id));
        await tx.delete(entries).where(eq(entries.userId, id));
        await tx.delete(requests).where(eq(requests.userId, id));
        await tx.delete(images).where(eq(images.privateOwner, id));
        await tx.delete(sessions).where(eq(sessions.userId, id));
        await tx.delete(accounts).where(eq(accounts.id, id));
      });
      target = 'all';
      message = 'User account deleted.';
      break;
    }
    case 'pricing': {
      const { id, overrides } = z.object({ id: z.uuid(), overrides: rules }).parse(data);
      const ids = Object.keys(overrides);
      if (ids.length) {
        const items = await db.select().from(products).where(inArray(products.id, ids));
        for (const key of ids) {
          const item = items.find((i) => i.id === key);
          if (!item) {
            delete overrides[key];
            continue;
          }
          const prices = overrides[key].prices;
          for (const duration of Object.keys(prices))
            if (!item.plans.some((p) => p.duration === duration)) delete prices[duration];
        }
      }
      const [updated] = await db
        .update(accounts)
        .set({ rules: overrides })
        .where(and(eq(accounts.id, id), eq(accounts.admin, false)))
        .returning({ id: accounts.id });
      assertStore(updated, 'Customer not found.', 404);
      target = id;
      message = 'Personal catalog saved.';
      break;
    }
    case 'adjust': {
      const { id, amount, note, asDeposit } = z
        .object({
          id: z.uuid(),
          amount: z.number().int().min(-100000000).max(100000000).refine(Boolean),
          note: z.string().trim().max(160),
          asDeposit: z.boolean().optional().default(false),
        })
        .parse(data);
      const kind = amount > 0 && asDeposit ? 'deposit' : 'adjustment';
      const outcome = await db.transaction(async (tx) => {
        const [before] = await tx
          .select()
          .from(accounts)
          .where(and(eq(accounts.id, id), eq(accounts.admin, false)));
        assertStore(before, 'Customer not found.', 404);
        const wasVip = isVIP(before);
        const balance = await post(
          tx,
          id,
          amount,
          kind,
          note || (kind === 'deposit' ? 'Manual deposit credit' : 'Wallet adjustment'),
        );
        const [after] = await tx.select().from(accounts).where(eq(accounts.id, id));
        return { balance, upgraded: !wasVip && Boolean(after && isVIP(after)) };
      });
      void notifyUser(
        id,
        'deposits',
        `${amount > 0 ? '💰' : '➖'} <b>Wallet ${amount > 0 ? 'Credited' : 'Debited'}</b>\n\n` +
          `Amount: <b>${amount > 0 ? '+' : '−'}${money(Math.abs(amount))}</b>\n` +
          `New Balance: <b>${money(outcome.balance)}</b>` +
          (note ? `\nNote: ${escapeHtml(note)}` : '') +
          (outcome.upgraded
            ? `\n\n👑 <b>Congratulations!</b> Your account has been automatically upgraded to <b>VIP Reseller</b>!`
            : ''),
      );
      target = id;
      message = outcome.upgraded ? 'Balance credited & user upgraded to VIP Reseller.' : 'Balance adjusted.';
      break;
    }
    case 'review': {
      const input = z
        .object({ id: z.uuid(), approve: z.boolean(), note: z.string().trim().max(180) })
        .parse(data);
      target = await reviewDeposit(input.id, input.approve, input.note);
      message = input.approve ? 'Deposit approved and credited.' : 'Deposit rejected.';
      break;
    }
    case 'review-request': {
      const input = z
        .object({ id: z.uuid(), approve: z.boolean(), reply: z.string().trim().max(300) })
        .parse(data);
      const updated = await db.transaction(async (tx) => {
        const [row] = await tx
          .update(requests)
          .set({ status: input.approve ? 'approved' : 'rejected', reply: input.reply })
          .where(and(eq(requests.id, input.id), eq(requests.status, 'pending')))
          .returning();
        assertStore(row, 'This request has already been reviewed.', 409);
        if (row.kind === 'verification' && input.approve) {
          await tx.update(accounts).set({ verified: true }).where(eq(accounts.id, row.userId));
        }
        return row;
      });
      void notifyUser(
        updated.userId,
        'always',
        `${input.approve ? '✅' : '❌'} <b>Request ${input.approve ? 'Approved' : 'Rejected'}</b>\n\n` +
          `Subject: <b>${escapeHtml(updated.subject)}</b>` +
          (input.reply ? `\nReply: ${escapeHtml(input.reply)}` : ''),
      );
      target = updated.userId;
      message = input.approve ? 'Request approved.' : 'Request rejected.';
      break;
    }
    case 'resolve': {
      const { id, license } = z.object({ id: z.uuid(), license: z.string().trim().max(2000) }).parse(data);
      await resolveOrder(id, license);
      message = license ? 'License delivered.' : 'Order refunded.';
      break;
    }
    case 'payments': {
      const input = z
        .object({
          upi: z
            .string()
            .trim()
            .max(150)
            .refine((v) => !v || /^[\w.-]{2,}@[a-zA-Z\d.-]{2,}$/.test(v), 'Enter a valid UPI ID.'),
          qr: media,
        })
        .parse(data);
      await db.update(settings).set(input).where(eq(settings.id, 1));
      message = 'Payment settings saved.';
      break;
    }
    case 'connections': {
      const input = z
        .object({
          providerUrl: z.string().trim().max(500),
          provider: z.string().trim().max(500),
          bot: z.string().trim().max(300),
          botUsername: z
            .string()
            .trim()
            .transform((v) => v.replace(/^@/, ''))
            .refine((v) => !v || /^[a-zA-Z\d_]{4,64}$/.test(v), 'Enter a valid bot username.')
            .default(''),
          providerEnabled: z.boolean(),
          removeProvider: z.boolean(),
          removeBot: z.boolean(),
          botChat: z.string().trim().max(100),
          telegram: z
            .string()
            .trim()
            .transform((v) => v.replace(/^@/, ''))
            .refine((v) => !v || /^[a-zA-Z\d_]{4,64}$/.test(v), 'Enter a Telegram username, not a URL.'),
          supportEmail: z.union([email, z.literal('')]),
          coupon: z.string().trim().toUpperCase().max(40),
        })
        .parse(data);
      const config = await getConfig();
      const providerUrl = input.removeProvider
        ? ''
        : input.providerUrl
          ? assertSafeHttpsUrl(input.providerUrl, 'Supplier API URL')
          : config.providerUrl;
      assertStore(!input.bot || /^\d+:[a-zA-Z0-9_-]+$/.test(input.bot), 'The bot token is not valid.');
      const providerSecret = input.removeProvider
        ? null
        : input.provider
          ? seal(input.provider)
          : config.providerSecret;
      const botSecret = input.removeBot ? null : input.bot ? seal(input.bot) : config.botSecret;
      let botUsername = input.removeBot ? '' : input.botUsername || config.botUsername;
      if (!input.removeBot && (input.bot || (!botUsername && process.env.TELEGRAM_BOT_TOKEN))) {
        const detected = await fetchBotUsername(input.bot || process.env.TELEGRAM_BOT_TOKEN!);
        if (detected) botUsername = detected;
      }
      assertStore(
        !input.providerEnabled ||
          (providerUrl && (providerSecret || process.env.RESELLER_API_KEY)),
        'Enter both your supplier API URL and API key first.',
      );
      await db
        .update(settings)
        .set({
          providerUrl,
          providerSecret,
          botSecret,
          botUsername,
          botWebhookSecret: input.removeBot ? '' : config.botWebhookSecret,
          botWebhookUrl: input.removeBot ? '' : config.botWebhookUrl,
          botChat: input.removeBot ? '' : input.botChat,
          providerEnabled: input.providerEnabled && !input.removeProvider,
          telegram: input.telegram,
          supportEmail: input.supportEmail,
          coupon: input.coupon,
        })
        .where(eq(settings.id, 1));
      message = 'Connections saved.';
      break;
    }
    case 'setup-webhook': {
      const { origin } = z.object({ origin: z.string().trim().min(8).max(500) }).parse(data);
      const config = await getConfig();
      const res = await registerBotWebhook(config, origin);
      await db
        .update(settings)
        .set({
          botWebhookSecret: res.secret,
          botWebhookUrl: res.webhookUrl,
          botUsername: res.username || config.botUsername,
        })
        .where(eq(settings.id, 1));
      await changed('all');
      return {
        message: `Webhook connected for @${res.username || config.botUsername}!`,
        webhookUrl: res.webhookUrl,
        botUsername: res.username,
      };
    }
    case 'provider-balance': {
      const result = await reseller(await getConfig(), 'balance');
      assertStore(
        result.status === 'success' && Number.isFinite(Number(result.balance)),
        'The provider did not confirm your balance.',
        502,
      );
      return { balance: toPaise(Number(result.balance)) };
    }
    case 'catalog-sync': {
      const { prices } = z.object({ prices: z.boolean() }).parse(data);
      const count = await syncCatalog(await getConfig(), prices);
      message = `Synchronized ${count} products.`;
      break;
    }
    case 'test-bot':
      await testBot(await getConfig());
      return { message: 'Test message sent.' };
    default:
      throw new StoreError('Unknown request.', 404);
  }
  await changed(target);
  return { message };
}
