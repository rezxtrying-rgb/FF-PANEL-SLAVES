import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '@/db';
import { accounts, inventory, orders, products, type Account, type Order } from '@/db/schema';
import { money, personalize, type Product } from './catalog-types';
import { getConfig, type Tx } from './database';
import { assertStore, seal, unseal } from './security';
import { alertOffice, checkAvailability, configured, escapeHtml, notifyUser, reseller } from './services';
import { post } from './wallet';
import { changed } from './live';

export const purchaseInput = z.object({
  pid: z.coerce.number().int().positive(),
  duration: z.string().min(1).max(64),
  androidId: z
    .string()
    .trim()
    .max(100)
    .regex(/^[a-zA-Z0-9._:-]*$/, 'Invalid device ID.')
    .optional()
    .default(''),
  requestId: z.uuid().optional(),
  expected: z.number().int().positive().optional(),
});
async function refund(tx: Tx, order: Order, reason: string) {
  const [item] = await tx.select().from(products).where(eq(products.id, order.productId)).for('update');
  if (item?.delivery === 'reseller') {
    const plans = item.plans.map((p) => (p.duration === order.duration ? { ...p, stock: p.stock + 1 } : p));
    await tx.update(products).set({ plans }).where(eq(products.id, item.id));
  }
  await post(tx, order.userId, order.amount, 'refund', `Refund · ${order.name}`, order.id);
  const [updated] = await tx
    .update(orders)
    .set({ status: 'refunded', note: reason })
    .where(eq(orders.id, order.id))
    .returning();
  return updated;
}
export async function resolveOrder(id: string, license: string) {
  const resolved = await db.transaction(async (tx) => {
    const [order] = await tx.select().from(orders).where(eq(orders.id, id)).for('update');
    assertStore(
      order &&
        (order.status === 'review' ||
          (order.status === 'pending' && Date.now() - order.createdAt.getTime() > 90000)),
      'This order cannot be resolved now.',
      409,
    );
    if (!license) return refund(tx, order, 'Refund approved after manual review.');
    const [updated] = await tx
      .update(orders)
      .set({ status: 'delivered', secret: seal(license), note: 'Delivered after review.' })
      .where(eq(orders.id, id))
      .returning();
    return updated;
  });
  if (resolved.status === 'delivered' && resolved.secret) {
    void notifyUser(
      resolved.userId,
      'purchases',
      `⚡ <b>License Key Delivered!</b>\n\n` +
        `Product: <b>${escapeHtml(resolved.name)}</b>\n` +
        `Duration: <b>${escapeHtml(resolved.duration)}</b>\n` +
        `Order: <code>#${resolved.id.slice(0, 8).toUpperCase()}</code>\n\n` +
        `🔑 <b>Key (tap to copy):</b>\n<code>${escapeHtml(unseal(resolved.secret))}</code>`,
    );
  } else if (resolved.status === 'refunded') {
    void notifyUser(
      resolved.userId,
      'purchases',
      `↩️ <b>Order Refunded</b>\n\n` +
        `Product: <b>${escapeHtml(resolved.name)}</b> (${escapeHtml(resolved.duration)})\n` +
        `Refunded: <b>+${money(resolved.amount)}</b>\n` +
        `${escapeHtml(resolved.note)}`,
    );
  }
  return resolved;
}
type Checkout = z.infer<typeof purchaseInput>;
function orderable(product: Product, user: Account, input: Checkout) {
  const live = personalize(product, user);
  const plan = live?.plans.find((p) => p.duration === input.duration);
  assertStore(live && plan, 'This duration is no longer offered.', 404);
  assertStore(
    !live.maintenance && !plan.maintenance,
    'This product is under maintenance. Please check back later.',
    409,
  );
  assertStore(plan.stock > 0, 'Out of stock. Choose another duration.', 409);
  assertStore(
    input.expected === undefined || input.expected === plan.price,
    'The price changed. Review the updated price before ordering.',
    409,
  );
  assertStore(user.balance >= plan.price, 'Insufficient wallet balance. Add funds to continue.', 409);
  return plan;
}
export async function purchase(userId: string, input: Checkout) {
  const config = await getConfig();
  const requestId = input.requestId ?? randomUUID();
  if (configured(config)) {
    const [external] = await db
      .select()
      .from(products)
      .where(and(eq(products.pid, input.pid), eq(products.delivery, 'reseller')));
    if (external) {
      const [previous] = await db
        .select({ id: orders.id })
        .from(orders)
        .where(eq(orders.requestId, requestId));
      if (!previous) {
        const [account] = await db.select().from(accounts).where(eq(accounts.id, userId));
        assertStore(account && !account.suspended, 'Account unavailable.', 403);
        orderable(external, account, input);
        await checkAvailability(config, input.pid, input.duration);
      }
    }
  }
  const reservation = await db.transaction(async (tx) => {
    // Lock the product before the wallet. No network call runs with these locks held.
    const [product] = await tx.select().from(products).where(eq(products.pid, input.pid)).for('update');
    assertStore(product, 'Product not found.', 404);
    const [user] = await tx.select().from(accounts).where(eq(accounts.id, userId)).for('update');
    assertStore(user && !user.suspended, 'Account unavailable.', 403);
    const [existing] = await tx.select().from(orders).where(eq(orders.requestId, requestId));
    if (existing) {
      assertStore(
        existing.userId === userId && existing.pid === input.pid && existing.duration === input.duration,
        'Order reference already used.',
        409,
      );
      return { order: existing, send: false, existing: true };
    }
    const plan = orderable(product, user, input);
    let secret: string | null = null;
    if (product.delivery === 'inventory') {
      const [unit] = await tx
        .select()
        .from(inventory)
        .where(and(eq(inventory.productId, product.id), eq(inventory.duration, plan.duration)))
        .limit(1)
        .for('update');
      assertStore(unit, 'No keys are available for this duration.', 409);
      secret = unit.secret;
      await tx.delete(inventory).where(eq(inventory.id, unit.id));
    } else
      assertStore(
        configured(config),
        'Live delivery is not connected yet. Your wallet has not been charged.',
        503,
      );
    const plans = product.plans.map((p) => (p.duration === plan.duration ? { ...p, stock: p.stock - 1 } : p));
    await tx.update(products).set({ plans }).where(eq(products.id, product.id));
    const [order] = await tx
      .insert(orders)
      .values({
        requestId,
        userId,
        productId: product.id,
        pid: product.pid,
        name: product.name,
        duration: plan.duration,
        amount: plan.price,
        secret,
        status: secret ? 'delivered' : 'pending',
      })
      .returning();
    await post(tx, userId, plan.price * -1, 'purchase', `${product.name} · ${plan.duration}`, order.id);
    return { order, send: !secret, existing: false };
  });
  let order = reservation.order;
  if (reservation.existing) return order;
  if (reservation.send) {
    void changed();
    // A timeout or incomplete success is ambiguous. Never retry a paid provider request automatically.
    const response = await reseller(config, 'buy', {
      product_id: String(order.pid),
      duration: order.duration,
      quantity: '1',
      ...(input.androidId ? { android_id: input.androidId } : {}),
    }).catch(() => null);
    const first = Array.isArray(response?.keys) ? response.keys[0] : undefined;
    const key = typeof first === 'string' && first.trim() ? first : response?.key;
    order = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(orders).where(eq(orders.id, order.id)).for('update');
      if (current.status !== 'pending') return current;
      if (
        response?.status === 'error' ||
        response?.status === 'failed' ||
        response?.is_maintenance === true
      ) {
        return refund(
          tx,
          current,
          response.is_maintenance
            ? 'Provider under maintenance. Wallet refunded.'
            : 'The provider declined this order. Wallet refunded.',
        );
      }
      const delivered = response?.status === 'success' && typeof key === 'string' && key.trim().length > 0;
      const [updated] = await tx
        .update(orders)
        .set({
          secret: delivered ? seal(String(key).trim()) : null,
          status: delivered ? 'delivered' : 'review',
          providerId: response?.order_id ? String(response.order_id) : null,
          note: delivered
            ? ''
            : 'Awaiting provider confirmation. Do not reorder. Support will verify delivery or issue a refund.',
        })
        .where(eq(orders.id, current.id))
        .returning();
      return updated;
    });
  }
  void changed();
  void alertOffice(
    `Order ${order.id.slice(0, 8)} · ${order.name} · ${order.duration} · ${money(order.amount)} · ${order.status}`,
  );
  if (order.status === 'delivered' && order.secret) {
    const [buyer] = await db.select().from(accounts).where(eq(accounts.id, userId)).limit(1);
    const keyText = unseal(order.secret);
    void notifyUser(
      userId,
      'purchases',
      `⚡ <b>Purchase Successful!</b>\n\n` +
        `Product: <b>${escapeHtml(order.name)}</b>\n` +
        `Duration: <b>${escapeHtml(order.duration)}</b>\n` +
        `Paid: <b>${money(order.amount)}</b>\n` +
        `Order: <code>#${order.id.slice(0, 8).toUpperCase()}</code>\n` +
        (buyer ? `Remaining Balance: <b>${money(buyer.balance)}</b>\n` : '') +
        `\n🔑 <b>License Key (tap to copy):</b>\n<code>${escapeHtml(keyText)}</code>`,
    );
    if (buyer && buyer.tgPrefs?.lowBalance !== false && buyer.balance < (buyer.tgPrefs?.lowBalanceThreshold ?? 3000)) {
      void notifyUser(
        userId,
        'lowBalance',
        `⚠️ <b>Low Wallet Balance</b>\n\nYour FF PANEL SLAVES balance is now <b>${money(buyer.balance)}</b>. Top up soon to keep buying keys without interruption.`,
      );
    }
  } else if (order.status === 'refunded') {
    void notifyUser(
      userId,
      'purchases',
      `↩️ <b>Order Refunded</b>\n\n` +
        `Product: <b>${escapeHtml(order.name)}</b> (${escapeHtml(order.duration)})\n` +
        `Refunded: <b>+${money(order.amount)}</b>\n` +
        `${escapeHtml(order.note)}`,
    );
  }
  return order;
}
