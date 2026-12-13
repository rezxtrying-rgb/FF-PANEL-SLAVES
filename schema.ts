import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import {
  defaultTelegramPrefs,
  type Category,
  type Plan,
  type Rules,
  type TelegramPrefs,
} from '@/lib/catalog-types';

const id = () => uuid('id').primaryKey().defaultRandom();
const created = () => timestamp('created_at', { withTimezone: true }).defaultNow().notNull();

export const accounts = pgTable(
  'ff_accounts',
  {
    id: id(),
    username: text('username').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    admin: boolean('is_admin').notNull().default(false),
    verified: boolean('verified').notNull().default(false),
    suspended: boolean('suspended').notNull().default(false),
    balance: integer('balance').notNull().default(0),
    deposited: integer('deposited').notNull().default(0),
    vip: boolean('vip').notNull().default(false),
    invite: text('invite').unique().notNull(),
    invitedBy: uuid('invited_by'),
    rules: jsonb('rules').$type<Rules>().notNull().default({}),
    createdAt: created(),
    accessHash: text('access_hash').unique(),
    accessHint: text('access_hint'),
    tgChatId: text('tg_chat_id').unique(),
    tgUsername: text('tg_username').notNull().default(''),
    tgFirstName: text('tg_first_name').notNull().default(''),
    tgLinkToken: text('tg_link_token').unique(),
    tgLinkExpires: timestamp('tg_link_expires', { withTimezone: true }),
    tgPrefs: jsonb('tg_prefs').$type<TelegramPrefs>().notNull().default(defaultTelegramPrefs),
  },
  (t) => [check('wallet_nonnegative', sql`${t.balance} >= 0`), index('ff_invited_by').on(t.invitedBy)],
);
export const sessions = pgTable(
  'ff_sessions',
  {
    hash: text('hash').primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    expires: timestamp('expires', { withTimezone: true }).notNull(),
  },
  (t) => [index('ff_session_by_user').on(t.userId)],
);
export const settings = pgTable('ff_settings', {
  id: integer('id').primaryKey(),
  categories: jsonb('categories').$type<Category[]>().notNull(),
  upi: text('upi').notNull().default(''),
  qr: text('qr').notNull().default(''),
  providerUrl: text('provider_url').notNull().default('https://mswpannel.shop/api/reseller_v1.php'),
  providerSecret: text('provider_secret'),
  providerEnabled: boolean('provider_enabled').notNull().default(false),
  botSecret: text('bot_secret'),
  botUsername: text('bot_username').notNull().default(''),
  botWebhookSecret: text('bot_webhook_secret').notNull().default(''),
  botWebhookUrl: text('bot_webhook_url').notNull().default(''),
  botChat: text('bot_chat').notNull().default(''),
  telegram: text('telegram').notNull().default(''),
  supportEmail: text('support_email').notNull().default(''),
  coupon: text('coupon').notNull().default(''),
});
export const products = pgTable('ff_products', {
  id: id(),
  pid: integer('pid').notNull().unique(),
  name: text('name').notNull(),
  subtitle: text('subtitle').notNull().default('Instant Key Delivery'),
  image: text('image').notNull().default(''),
  categories: jsonb('categories').$type<string[]>().notNull(),
  maintenance: boolean('maintenance').notNull().default(false),
  plans: jsonb('plans').$type<Plan[]>().notNull(),
  delivery: text('delivery').$type<'reseller' | 'inventory'>().notNull().default('reseller'),
  downloadUrl: text('download_url').notNull().default(''),
  tutorialUrl: text('tutorial_url').notNull().default(''),
});
export const inventory = pgTable(
  'ff_inventory',
  {
    id: id(),
    productId: uuid('product_id')
      .references(() => products.id, { onDelete: 'cascade' })
      .notNull(),
    duration: text('duration').notNull(),
    secret: text('secret').notNull(),
    digest: text('digest').notNull().unique(),
  },
  (t) => [index('ff_plan_stock').on(t.productId, t.duration)],
);
export const orders = pgTable(
  'ff_orders',
  {
    id: id(),
    requestId: uuid('request_id').notNull().unique(),
    userId: uuid('user_id')
      .notNull()
      .references(() => accounts.id),
    productId: uuid('product_id').notNull(),
    pid: integer('pid').notNull(),
    name: text('name').notNull(),
    duration: text('duration').notNull(),
    amount: integer('amount').notNull(),
    status: text('status')
      .$type<'pending' | 'review' | 'delivered' | 'refunded'>()
      .notNull()
      .default('pending'),
    secret: text('secret'),
    providerId: text('provider_id'),
    note: text('note').notNull().default(''),
    createdAt: created(),
  },
  (t) => [index('ff_orders_by_user').on(t.userId, t.createdAt)],
);
export const deposits = pgTable(
  'ff_deposits',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => accounts.id),
    amount: integer('amount').notNull(),
    reference: text('reference').notNull().unique(),
    proof: text('proof').notNull().default(''),
    status: text('status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
    note: text('note').notNull().default(''),
    createdAt: created(),
  },
  (t) => [index('ff_deposits_by_user').on(t.userId, t.createdAt)],
);
export const entries = pgTable(
  'ff_wallet_entries',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => accounts.id),
    kind: text('kind').$type<'deposit' | 'purchase' | 'adjustment' | 'refund'>().notNull(),
    amount: integer('amount').notNull(),
    balance: integer('balance').notNull(),
    reference: uuid('reference'),
    label: text('label').notNull(),
    createdAt: created(),
  },
  (t) => [index('ff_entries_by_user').on(t.userId, t.createdAt)],
);
export const requests = pgTable(
  'ff_requests',
  {
    id: id(),
    userId: uuid('user_id')
      .notNull()
      .references(() => accounts.id, { onDelete: 'cascade' }),
    kind: text('kind').$type<'verification' | 'other'>().notNull().default('other'),
    subject: text('subject').notNull(),
    message: text('message').notNull().default(''),
    status: text('status').$type<'pending' | 'approved' | 'rejected'>().notNull().default('pending'),
    reply: text('reply').notNull().default(''),
    createdAt: created(),
  },
  (t) => [index('ff_requests_by_user').on(t.userId, t.createdAt)],
);
export const images = pgTable('ff_images', {
  id: id(),
  privateOwner: uuid('private_owner').references(() => accounts.id),
  data: text('data').notNull(),
  createdAt: created(),
});
export type Account = typeof accounts.$inferSelect;
export type Config = typeof settings.$inferSelect;
export type Order = typeof orders.$inferSelect;
export type UserRequest = typeof requests.$inferSelect;
