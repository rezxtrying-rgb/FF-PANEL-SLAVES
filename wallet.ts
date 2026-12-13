import { and, eq } from 'drizzle-orm';
import { db } from '@/db';
import { accounts, deposits, entries, images } from '@/db/schema';
import { getConfig, type Tx } from './database';
import { assertStore } from './security';
import { isVIP, money } from './catalog-types';
import { alertOffice, escapeHtml, notifyUser } from './services';

// Every wallet change is posted to the ledger inside the same row-locked transaction.
export async function post(
  tx: Tx,
  userId: string,
  amount: number,
  kind: typeof entries.$inferInsert.kind,
  label: string,
  reference?: string,
) {
  const [user] = await tx.select().from(accounts).where(eq(accounts.id, userId)).for('update');
  assertStore(user, 'Account not found.', 404);
  const balance = user.balance + amount;
  assertStore(
    Number.isSafeInteger(balance) && balance >= 0,
    'Insufficient wallet balance. Add funds to continue.',
    409,
  );
  assertStore(balance <= 2000000000, 'This amount exceeds the wallet limit.');
  const deposited = user.deposited + (kind === 'deposit' ? amount : 0);
  await tx.update(accounts).set({ balance, deposited }).where(eq(accounts.id, userId));
  await tx.insert(entries).values({ userId, kind, amount, balance, label, reference });
  return balance;
}
export async function requestDeposit(userId: string, amount: number, reference: string, proof: string) {
  const config = await getConfig();
  assertStore(config.upi || config.qr, 'UPI recharges are not available yet. Please contact support.');
  if (proof) {
    const id = proof.split('/').at(-1)!;
    const [image] = await db
      .select({ id: images.id })
      .from(images)
      .where(and(eq(images.id, id), eq(images.privateOwner, userId)));
    assertStore(image, 'Upload the payment receipt from your account.');
  }
  const [row] = await db
    .insert(deposits)
    .values({ userId, amount, reference, proof })
    .onConflictDoNothing()
    .returning();
  assertStore(row, 'That UPI transaction ID has already been submitted.', 409);
  void alertOffice(
    `New UPI deposit for ${money(amount)}. Reference ${row.id.slice(0, 8)} (UTR: ${reference}). Review in Deposits.`,
  );
}
export async function reviewDeposit(id: string, approve: boolean, note: string) {
  const outcome = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(deposits)
      .set({ status: approve ? 'approved' : 'rejected', note })
      .where(and(eq(deposits.id, id), eq(deposits.status, 'pending')))
      .returning();
    assertStore(row, 'This request has already been reviewed.', 409);
    let balance = 0;
    let upgraded = false;
    if (approve) {
      const [before] = await tx.select().from(accounts).where(eq(accounts.id, row.userId));
      const wasVip = before ? isVIP(before) : false;
      balance = await post(tx, row.userId, row.amount, 'deposit', `UPI · ${row.reference}`, id);
      const [after] = await tx.select().from(accounts).where(eq(accounts.id, row.userId));
      upgraded = !wasVip && Boolean(after && isVIP(after));
    }
    return { row, balance, upgraded };
  });
  const { row, balance, upgraded } = outcome;
  if (approve) {
    void notifyUser(
      row.userId,
      'deposits',
      `💰 <b>Deposit Approved!</b>\n\n` +
        `Amount: <b>+${money(row.amount)}</b>\n` +
        `UTR: <code>${escapeHtml(row.reference)}</code>\n` +
        `New Balance: <b>${money(balance)}</b>` +
        (note ? `\nNote: ${escapeHtml(note)}` : '') +
        (upgraded
          ? `\n\n👑 <b>Congratulations!</b> Your account has been automatically upgraded to <b>VIP Reseller</b>! Wholesale prices and Reseller API are now unlocked.`
          : ''),
    );
  } else {
    void notifyUser(
      row.userId,
      'deposits',
      `❌ <b>Deposit Rejected</b>\n\n` +
        `Amount: <b>${money(row.amount)}</b>\n` +
        `UTR: <code>${escapeHtml(row.reference)}</code>` +
        (note ? `\nReason: ${escapeHtml(note)}` : ''),
    );
  }
  return row.userId;
}
