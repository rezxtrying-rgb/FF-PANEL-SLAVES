import { timingSafeEqual } from 'node:crypto';
import { and, count, desc, eq, gt, ne } from 'drizzle-orm';
import { db } from '@/db';
import { accounts, deposits, entries, orders, type Account, type Config } from '@/db/schema';
import { getConfig, initialize } from '@/lib/database';
import { isVIP, money, vipThreshold } from '@/lib/catalog-types';
import { changed } from '@/lib/live';
import { unseal } from '@/lib/security';
import { escapeHtml, getBotToken, sendTelegramTo, telegramCall } from '@/lib/services';

export const dynamic = 'force-dynamic';

type TgUser = { id: number; username?: string; first_name?: string; last_name?: string };
type TgMessage = { chat: { id: number; type: string }; from?: TgUser; text?: string };
type TgUpdate = {
  message?: TgMessage;
  callback_query?: { id: string; from: TgUser; message?: TgMessage; data?: string };
};

const menuMarkup = {
  inline_keyboard: [
    [
      { text: '💰 Balance', callback_data: 'bal' },
      { text: '📜 History', callback_data: 'hist' },
    ],
    [
      { text: '🔑 My Keys', callback_data: 'keys' },
      { text: '👤 Profile', callback_data: 'prof' },
    ],
    [{ text: '❓ Help', callback_data: 'help' }],
  ],
};

function fmtDate(d: Date) {
  return d.toLocaleString('en-IN', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Kolkata',
  });
}

function secretMatches(header: string | null, expected: string) {
  if (!header || !expected) return false;
  const a = Buffer.from(header);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function accountCard(user: Account, heading: string) {
  const [{ total }] = await db
    .select({ total: count() })
    .from(orders)
    .where(eq(orders.userId, user.id));
  const vip = isVIP(user);
  return (
    `${heading}\n\n` +
    `👤 <b>Username:</b> ${escapeHtml(user.username)}\n` +
    `📧 <b>Email:</b> ${escapeHtml(user.email)}\n` +
    `🆔 <b>User ID:</b> <code>${user.id.slice(0, 8).toUpperCase()}</code>\n` +
    `🛡️ <b>Status:</b> ${user.verified ? 'Verified ✅' : 'Unverified ⏳'}\n` +
    `👑 <b>Tier:</b> ${vip ? 'VIP Reseller (Wholesale)' : 'Normal Customer'}\n` +
    `💰 <b>Wallet Balance:</b> <b>${money(user.balance)}</b>\n` +
    `📥 <b>Total Deposited:</b> ${money(user.deposited)}\n` +
    `🛒 <b>Total Orders:</b> ${total}\n` +
    `🎟️ <b>Invite Code:</b> <code>${escapeHtml(user.invite)}</code>`
  );
}

async function reply(config: Config, chatId: string, text: string, withMenu = true) {
  await sendTelegramTo(config, chatId, text, withMenu ? { reply_markup: menuMarkup } : {}).catch(
    () => undefined,
  );
}

async function handleCommand(config: Config, chatId: string, from: TgUser | undefined, raw: string) {
  const text = raw.trim();
  const [cmdRaw, arg = ''] = text.split(/\s+/, 2);
  const cmd = cmdRaw.toLowerCase().split('@')[0];

  // Deep-link account connection: /start link_<token>
  if (cmd === '/start' && arg.startsWith('link_')) {
    const token = arg.slice(5).trim();
    if (!/^[a-f0-9]{16,64}$/i.test(token)) {
      await reply(config, chatId, '❌ Invalid connection link. Please click <b>Connect Telegram Bot</b> again from your Profile.', false);
      return;
    }
    const [target] = await db
      .select()
      .from(accounts)
      .where(and(eq(accounts.tgLinkToken, token), gt(accounts.tgLinkExpires, new Date())))
      .limit(1);
    if (!target || target.suspended) {
      await reply(
        config,
        chatId,
        '❌ This link has expired or is invalid. Open your <b>FF PANEL SLAVES</b> Profile and click <b>Connect Telegram Bot</b> to get a fresh link.',
        false,
      );
      return;
    }
    const tgUsername = from?.username ? `@${from.username}` : '';
    const tgFirstName = [from?.first_name, from?.last_name].filter(Boolean).join(' ').slice(0, 80);
    await db.transaction(async (tx) => {
      // Detach this Telegram chat if it was previously linked to a different account.
      await tx
        .update(accounts)
        .set({ tgChatId: null, tgUsername: '', tgFirstName: '' })
        .where(and(eq(accounts.tgChatId, chatId), ne(accounts.id, target.id)));
      await tx
        .update(accounts)
        .set({
          tgChatId: chatId,
          tgUsername,
          tgFirstName,
          tgLinkToken: null,
          tgLinkExpires: null,
        })
        .where(eq(accounts.id, target.id));
    });
    await changed(target.id);
    const [fresh] = await db.select().from(accounts).where(eq(accounts.id, target.id));
    await reply(
      config,
      chatId,
      (await accountCard(fresh, '✅ <b>Telegram Connected Successfully!</b>\nYour <b>FF PANEL SLAVES</b> account is now linked.')) +
        '\n\nUse the buttons below or type /balance, /history, /keys anytime.',
    );
    return;
  }

  const [user] = await db.select().from(accounts).where(eq(accounts.tgChatId, chatId)).limit(1);
  if (!user) {
    await reply(
      config,
      chatId,
      `👋 Welcome to <b>FF PANEL SLAVES</b> Bot!\n\n` +
        `Your Telegram is not linked to an account yet.\n\n` +
        `To connect:\n` +
        `1. Sign in to the <b>FF PANEL SLAVES</b> website.\n` +
        `2. Open <b>Profile</b>.\n` +
        `3. Tap <b>Connect Telegram Bot (1-Click)</b> and press <b>Start</b> here.`,
      false,
    );
    return;
  }
  if (user.suspended) {
    await reply(config, chatId, '⛔ Your account is currently suspended. Please contact support.', false);
    return;
  }

  if (cmd === '/start' || cmd === '/profile' || cmd === '/account' || cmd === 'prof') {
    await reply(config, chatId, await accountCard(user, '👤 <b>FF PANEL SLAVES — Account Details</b>'));
    return;
  }

  if (cmd === '/balance' || cmd === 'bal') {
    const vip = isVIP(user);
    const remaining = Math.max(0, vipThreshold - user.deposited);
    await reply(
      config,
      chatId,
      `💰 <b>Your Wallet Balance</b>\n\n` +
        `Available: <b>${money(user.balance)}</b>\n` +
        `Total Deposited: <b>${money(user.deposited)}</b>\n` +
        `Tier: <b>${vip ? '👑 VIP Reseller (Wholesale Rates)' : '👤 Normal Customer'}</b>` +
        (!vip
          ? `\n\n⚡ Deposit <b>${money(remaining)}</b> more on the website to automatically upgrade to <b>VIP Reseller</b>!`
          : ''),
    );
    return;
  }

  if (cmd === '/history' || cmd === 'hist') {
    const [txs, pendingDeps] = await Promise.all([
      db.select().from(entries).where(eq(entries.userId, user.id)).orderBy(desc(entries.createdAt)).limit(10),
      db
        .select()
        .from(deposits)
        .where(and(eq(deposits.userId, user.id), eq(deposits.status, 'pending')))
        .orderBy(desc(deposits.createdAt))
        .limit(5),
    ]);
    let body = `📜 <b>Wallet History</b> (Balance: <b>${money(user.balance)}</b>)\n`;
    if (pendingDeps.length) {
      body += `\n⏳ <b>Pending Deposits:</b>\n`;
      for (const d of pendingDeps) {
        body += `• ${money(d.amount)} · UTR <code>${escapeHtml(d.reference)}</code> (${fmtDate(d.createdAt)})\n`;
      }
    }
    if (!txs.length) {
      body += `\nNo completed transactions yet.`;
    } else {
      body += `\n<b>Recent Transactions:</b>\n`;
      for (const t of txs) {
        const sign = t.amount < 0 ? '−' : '+';
        const icon = t.amount < 0 ? '🔴' : '🟢';
        body += `${icon} <b>${sign}${money(Math.abs(t.amount))}</b> — ${escapeHtml(t.label)}\n   <i>${fmtDate(t.createdAt)} · Bal: ${money(t.balance)}</i>\n`;
      }
    }
    await reply(config, chatId, body);
    return;
  }

  if (cmd === '/keys' || cmd === 'keys') {
    const list = await db
      .select()
      .from(orders)
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.createdAt))
      .limit(5);
    if (!list.length) {
      await reply(config, chatId, '🔑 <b>My Keys</b>\n\nYou have not purchased any keys yet.');
      return;
    }
    let body = `🔑 <b>Your Recent Keys</b> (last ${list.length})\n`;
    for (const o of list) {
      body += `\n• <b>${escapeHtml(o.name)}</b> (${escapeHtml(o.duration)}) — ${money(o.amount)}\n`;
      body += `  Order <code>#${o.id.slice(0, 8).toUpperCase()}</code> · ${o.status.toUpperCase()} · ${fmtDate(o.createdAt)}\n`;
      if (o.secret && o.status === 'delivered') {
        body += `  Key: <code>${escapeHtml(unseal(o.secret))}</code>\n`;
      } else if (o.note) {
        body += `  <i>${escapeHtml(o.note)}</i>\n`;
      }
    }
    await reply(config, chatId, body);
    return;
  }

  if (cmd === '/unlink') {
    await db
      .update(accounts)
      .set({ tgChatId: null, tgUsername: '', tgFirstName: '', tgLinkToken: null, tgLinkExpires: null })
      .where(eq(accounts.id, user.id));
    await changed(user.id);
    await reply(
      config,
      chatId,
      '🔓 Your Telegram account has been disconnected from <b>FF PANEL SLAVES</b>. You can reconnect anytime from your Profile.',
      false,
    );
    return;
  }

  await reply(
    config,
    chatId,
    `❓ <b>FF PANEL SLAVES Bot Commands</b>\n\n` +
      `/balance — Check wallet balance & tier\n` +
      `/history — Last 10 wallet transactions & pending deposits\n` +
      `/keys — Last 5 delivered license keys\n` +
      `/profile — View linked account details\n` +
      `/unlink — Disconnect Telegram from your account\n` +
      `/help — Show this menu`,
  );
}

export async function POST(req: Request) {
  try {
    await initialize();
    const config = await getConfig();
    const token = getBotToken(config);
    if (!token || !config.botWebhookSecret) return new Response(null, { status: 404 });
    if (!secretMatches(req.headers.get('x-telegram-bot-api-secret-token'), config.botWebhookSecret)) {
      return new Response(null, { status: 401 });
    }
    const update = (await req.json().catch(() => null)) as TgUpdate | null;
    if (!update) return Response.json({ ok: true });

    if (update.callback_query) {
      const cq = update.callback_query;
      void telegramCall(token, 'answerCallbackQuery', { callback_query_id: cq.id }).catch(() => undefined);
      const chatId = cq.message?.chat?.id ? String(cq.message.chat.id) : String(cq.from.id);
      if (cq.data) await handleCommand(config, chatId, cq.from, cq.data);
    } else if (update.message?.text && update.message.chat.type === 'private') {
      await handleCommand(config, String(update.message.chat.id), update.message.from, update.message.text);
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: true });
  }
}
