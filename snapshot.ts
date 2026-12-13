import { db } from '@/db';
import {
  accounts,
  deposits,
  entries,
  orders,
  products,
  requests,
  type Account,
  type Order,
} from '@/db/schema';
import { eq, desc } from 'drizzle-orm';
import { defaultTelegramPrefs, isVIP, personalize, vipThreshold } from './catalog-types';
import { getConfig, initialize } from './database';
import { currentAccount, unseal } from './security';
import type { Purchase, StoreState, Viewer } from './model';

function profile(member: Account): Viewer {
  const {
    id,
    username,
    email,
    admin,
    verified,
    invite,
    balance,
    deposited,
    accessHint,
    createdAt,
    tgChatId,
    tgUsername,
    tgFirstName,
    tgPrefs,
  } = member;
  return {
    id,
    username,
    email,
    admin,
    verified,
    invite,
    balance,
    deposited,
    accessHint,
    createdAt: createdAt.toISOString(),
    vip: isVIP(member),
    tgConnected: Boolean(tgChatId),
    tgUsername,
    tgFirstName,
    tgChatId,
    tgPrefs: { ...defaultTelegramPrefs, ...(tgPrefs || {}) },
  };
}
export function displayOrder(
  order: Order,
  viewer: string,
  links?: { downloadUrl: string; tutorialUrl: string },
): Purchase {
  const { id, userId, productId, name, pid, duration, amount, status, note, createdAt } = order;
  return {
    id,
    userId,
    productId,
    name,
    pid,
    duration,
    amount,
    status,
    note,
    createdAt: createdAt.toISOString(),
    license: userId === viewer && order.secret ? unseal(order.secret) : null,
    downloadUrl: links?.downloadUrl || undefined,
    tutorialUrl: links?.tutorialUrl || undefined,
  };
}
const noOriginal = new Set([139, 141, 150, 154]);
export async function snapshot(): Promise<StoreState> {
  await initialize();
  const [member, config, list] = await Promise.all([
    currentAccount(),
    getConfig(),
    db.select().from(products),
  ]);
  const linkMap = new Map(list.map((p) => [p.id, { downloadUrl: p.downloadUrl, tutorialUrl: p.tutorialUrl }]));
  const result: StoreState = {
    categories: config.categories,
    upi: member ? config.upi : '',
    qr: member ? config.qr : '',
    telegram: config.telegram,
    supportEmail: config.supportEmail,
    botUsername: config.botUsername,
    user: member ? profile(member) : null,
    orders: [],
    deposits: [],
    entries: [],
    requests: [],
    referrals: [],
    management: null,
    products: list
      .map((p) => personalize(p, member))
      .filter((p) => p !== null)
      .sort(
        (a, b) =>
          Number(a.maintenance) - Number(b.maintenance) ||
          Number(noOriginal.has(a.pid)) - Number(noOriginal.has(b.pid)) ||
          a.name.localeCompare(b.name, 'en'),
      ),
  };
  if (!member) return result;
  const [sales, payments, ledger, reqs, referrals, customers] = await Promise.all([
    db
      .select()
      .from(orders)
      .where(member.admin ? undefined : eq(orders.userId, member.id))
      .orderBy(desc(orders.createdAt)),
    db
      .select()
      .from(deposits)
      .where(member.admin ? undefined : eq(deposits.userId, member.id))
      .orderBy(desc(deposits.createdAt)),
    db
      .select()
      .from(entries)
      .where(member.admin ? undefined : eq(entries.userId, member.id))
      .orderBy(desc(entries.createdAt)),
    db
      .select()
      .from(requests)
      .where(member.admin ? undefined : eq(requests.userId, member.id))
      .orderBy(desc(requests.createdAt)),
    db
      .select({ username: accounts.username, deposited: accounts.deposited, createdAt: accounts.createdAt })
      .from(accounts)
      .where(eq(accounts.invitedBy, member.id)),
    member.admin
      ? db.select().from(accounts).where(eq(accounts.admin, false)).orderBy(desc(accounts.createdAt))
      : [],
  ]);
  result.orders = sales.map((s) => displayOrder(s, member.id, linkMap.get(s.productId)));
  result.deposits = payments.map((d) => ({ ...d, createdAt: d.createdAt.toISOString() }));
  result.entries = ledger.map((t) => ({ ...t, createdAt: t.createdAt.toISOString() }));
  result.requests = reqs.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }));
  result.referrals = referrals.map((r) => ({
    username: r.username,
    createdAt: r.createdAt.toISOString(),
    qualified: r.deposited >= vipThreshold,
  }));
  if (member.admin)
    result.management = {
      users: customers.map((u) => ({
        ...profile(u),
        granted: u.vip,
        rules: u.rules,
        suspended: u.suspended,
      })),
      providerUrl: config.providerUrl,
      providerSet: Boolean(config.providerSecret || process.env.RESELLER_API_KEY),
      providerEnabled: config.providerEnabled,
      botSet: Boolean(config.botSecret || process.env.TELEGRAM_BOT_TOKEN),
      botUsername: config.botUsername,
      botWebhookUrl: config.botWebhookUrl,
      botChat: config.botChat,
      coupon: config.coupon,
    };
  return result;
}
