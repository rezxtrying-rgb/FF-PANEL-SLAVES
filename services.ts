import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { accounts, type Config, products } from '@/db/schema';
import { and, eq, sql } from 'drizzle-orm';
import { db } from '@/db';
import { assertStore, StoreError, unseal } from './security';
import { getConfig } from './database';
import { toPaise } from './catalog-types';

export function assertSafeHttpsUrl(raw: string, label = 'URL') {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new StoreError(`Enter a valid HTTPS ${label}.`);
  }
  assertStore(parsed.protocol === 'https:', `${label} must start with https://`);
  const host = parsed.hostname.toLowerCase();
  const blocked =
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '[::1]' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  assertStore(!blocked, `${label} must point to a public HTTPS host.`);
  return parsed.toString();
}

export function configured(config: Config) {
  return (
    config.providerEnabled &&
    Boolean(config.providerUrl) &&
    Boolean(config.providerSecret || process.env.RESELLER_API_KEY)
  );
}

export async function reseller(
  config: Config,
  action: 'balance' | 'catalog' | 'buy',
  params: Record<string, string> = {},
) {
  const token = config.providerSecret ? unseal(config.providerSecret) : process.env.RESELLER_API_KEY;
  assertStore(token && config.providerUrl, 'Connect the supplier reseller API first.', 503);
  const endpoint = assertSafeHttpsUrl(config.providerUrl, 'Supplier API URL');
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'X-API-KEY': token, 'Content-Type': 'application/x-www-form-urlencoded' },
      redirect: 'error',
      body: new URLSearchParams({ api_key: token, action, ...params }),
      cache: 'no-store',
      signal: AbortSignal.timeout(30000),
    });
    if (!res.ok) throw new Error('Provider unavailable');
    const response = await res.json();
    if (!response || typeof response.status !== 'string') throw new Error('Invalid reply');
    return response as Record<string, unknown>;
  } catch (e) {
    if (e instanceof StoreError) throw e;
    throw new StoreError('The license provider did not confirm the request.', 502);
  }
}

const catalogSchema = z.array(
  z.object({
    pid: z.coerce.number().int().positive(),
    name: z.string().min(1).max(100),
    system: z.string().optional(),
    is_maintenance: z.boolean().optional(),
    status: z.string().optional(),
    durations: z
      .array(
        z.object({
          duration: z.string().min(1).max(64),
          stock: z.coerce.number().int().nonnegative(),
          price: z.coerce.number().min(0),
          reseller_price: z.coerce.number().min(0).optional(),
          customer_price: z.coerce.number().min(0).optional(),
          maintenance: z.boolean().optional(),
          stopped: z.boolean().optional(),
          in_stock: z.boolean().optional(),
        }),
      )
      .min(1),
  }),
);

// Verify the exact provider variant before reserving wallet funds.
export async function checkAvailability(config: Config, pid: number, duration: string) {
  const result = await reseller(config, 'catalog');
  assertStore(
    result.status === 'success' && Array.isArray(result.products),
    'Unable to confirm availability. Your wallet was not charged.',
    503,
  );
  const match = result.products.find((row) => Number(row?.pid) === pid);
  assertStore(match, 'This product is no longer available.', 409);
  assertStore(
    !match.is_maintenance && (!match.status || match.status === 'active'),
    'This product is under maintenance.',
    409,
  );
  const item = catalogSchema.element.safeParse(match);
  assertStore(item.success, 'Unable to confirm plan details. Your wallet was not charged.', 503);
  const plan = item.data.durations.find((row) => row.duration === duration);
  assertStore(plan, 'This duration is not available from the provider.', 409);
  assertStore(!plan.maintenance && !plan.stopped, 'This duration is under maintenance.', 409);
  assertStore(plan.stock > 0 && plan.in_stock !== false, 'Out of stock. Choose another duration.', 409);
}

export async function syncCatalog(config: Config, updatePrices: boolean) {
  const result = await reseller(config, 'catalog');
  assertStore(result.status === 'success', 'Catalog unavailable. Check the provider connection.', 502);
  const remote = catalogSchema.parse(result.products);
  let count = 0;
  await db.transaction(async (tx) => {
    const local = await tx
      .select()
      .from(products)
      .where(eq(products.delivery, 'reseller'))
      .orderBy(products.pid)
      .for('update');
    for (const row of local) {
      const source = remote.find((p) => p.pid === row.pid);
      if (!source) continue;
      const plans = row.plans.map((plan) => {
        const live = source.durations.find((d) => d.duration === plan.duration);
        if (!live) return { ...plan, maintenance: true };
        let nextPrice = plan.price;
        let nextVip = plan.vipPrice;
        if (updatePrices) {
          const resVal = live.reseller_price ?? live.price;
          if (resVal > 0) nextVip = toPaise(resVal);
          if (live.customer_price && live.customer_price > 0) nextPrice = toPaise(live.customer_price);
          else if (resVal > 0 && nextPrice < toPaise(resVal)) nextPrice = toPaise(resVal);
        }
        return {
          ...plan,
          price: nextPrice,
          vipPrice: nextVip,
          stock: live.in_stock === false ? 0 : live.stock,
          maintenance: !!(live.maintenance || live.stopped),
        };
      });
      await tx
        .update(products)
        .set({ plans, maintenance: !!source.is_maintenance || source.status === 'maintenance' })
        .where(and(eq(products.id, row.id), sql`${products.delivery}='reseller'`));
      count++;
    }
  });
  return count;
}

export function escapeHtml(value: string) {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function getBotToken(config: Config) {
  return config.botSecret ? unseal(config.botSecret) : process.env.TELEGRAM_BOT_TOKEN || '';
}

export async function telegramCall(token: string, method: string, body?: Record<string, unknown>) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(8000),
  });
  const json = (await res.json().catch(() => null)) as {
    ok?: boolean;
    result?: Record<string, unknown>;
    description?: string;
  } | null;
  if (!res.ok || !json?.ok) {
    throw new StoreError(json?.description || 'Telegram API request failed.', 502);
  }
  return json.result ?? {};
}

export async function fetchBotUsername(token: string) {
  try {
    const me = await telegramCall(token, 'getMe');
    return typeof me.username === 'string' ? me.username : '';
  } catch {
    return '';
  }
}

export async function registerBotWebhook(config: Config, origin: string) {
  const token = getBotToken(config);
  assertStore(token, 'Save a Telegram bot token first.');
  const base = assertSafeHttpsUrl(origin.replace(/\/+$/, ''), 'Webhook URL').replace(/\/+$/, '');
  const webhookUrl = `${base}/api/telegram/webhook`;
  const secret = config.botWebhookSecret || randomBytes(24).toString('hex');
  const me = await telegramCall(token, 'getMe');
  const username = typeof me.username === 'string' ? me.username : config.botUsername;
  await telegramCall(token, 'setWebhook', {
    url: webhookUrl,
    secret_token: secret,
    allowed_updates: ['message', 'callback_query'],
    drop_pending_updates: false,
  });
  await telegramCall(token, 'setMyCommands', {
    commands: [
      { command: 'start', description: 'Open menu & connect account' },
      { command: 'balance', description: 'Check wallet balance & tier' },
      { command: 'history', description: 'View recent wallet transactions' },
      { command: 'keys', description: 'View your delivered license keys' },
      { command: 'profile', description: 'View your linked account details' },
      { command: 'unlink', description: 'Disconnect this Telegram account' },
      { command: 'help', description: 'Show all bot commands' },
    ],
  }).catch(() => undefined);
  return { webhookUrl, secret, username };
}

export async function sendTelegramTo(
  config: Config,
  chatId: string,
  text: string,
  extra: Record<string, unknown> = {},
) {
  const token = getBotToken(config);
  assertStore(token && chatId, 'Enter a bot token and chat ID first.');
  try {
    await telegramCall(token, 'sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...extra,
    });
  } catch {
    throw new StoreError(
      'Telegram could not deliver a message. Check the bot, chat ID and permissions.',
      502,
    );
  }
}

export const testBot = (config: Config) =>
  sendTelegramTo(config, config.botChat, '<b>FF PANEL SLAVES</b> • Store alerts connected ✅');

export async function alertOffice(message: string) {
  try {
    const config = await getConfig();
    if (config.botChat && getBotToken(config)) {
      await sendTelegramTo(config, config.botChat, `<b>FF PANEL SLAVES</b>\n${escapeHtml(message)}`);
    }
  } catch {
    /* Notifications never change the success of a financial operation. */
  }
}

export async function notifyUser(
  userId: string,
  kind: 'purchases' | 'deposits' | 'lowBalance' | 'always',
  html: string,
) {
  try {
    const [config, [user]] = await Promise.all([
      getConfig(),
      db.select().from(accounts).where(eq(accounts.id, userId)).limit(1),
    ]);
    if (!user?.tgChatId || !getBotToken(config)) return;
    if (kind !== 'always' && user.tgPrefs && user.tgPrefs[kind] === false) return;
    await sendTelegramTo(config, user.tgChatId, html);
  } catch {
    /* User Telegram alerts are best-effort. */
  }
}
