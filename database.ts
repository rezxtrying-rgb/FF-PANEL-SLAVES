import { db } from '@/db';
import { accounts, products, settings } from '@/db/schema';
import { eq, sql } from 'drizzle-orm';
import { baseCategories } from './catalog-types';
import { initialCatalog } from './seed';
import { hashPassword, inviteCode } from './security';

export type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
let boot: Promise<void> | undefined;
export function initialize() {
  if (!boot)
    boot = db
      .transaction(async (tx) => {
        // Only seed on the first successful insert. Deleted products stay deleted.
        const [created] = await tx
          .insert(settings)
          .values({ id: 1, categories: baseCategories })
          .onConflictDoNothing()
          .returning({ id: settings.id });
        if (created) await tx.insert(products).values(initialCatalog);
        const email = process.env.STORE_ADMIN_EMAIL?.toLowerCase().trim();
        const hash = process.env.STORE_ADMIN_HASH;
        const bootstrapPassword = process.env.STORE_ADMIN_PASSWORD;
        if (email && (hash || bootstrapPassword)) {
          await tx.execute(sql`select pg_advisory_xact_lock(834362)`);
          const [owner] = await tx
            .select({ id: accounts.id })
            .from(accounts)
            .where(eq(accounts.admin, true))
            .limit(1);
          if (!owner) {
            if (
              !hash &&
              (!bootstrapPassword || bootstrapPassword.length < 12 || bootstrapPassword.length > 128)
            ) {
              throw new Error('Use a bootstrap password with 12 to 128 characters.');
            }
            const passwordHash = hash || (await hashPassword(bootstrapPassword!));
            await tx
              .insert(accounts)
              .values({
                email,
                username: 'store-owner',
                passwordHash,
                invite: inviteCode(),
                admin: true,
                verified: true,
              });
          }
        }
      })
      .catch((error) => {
        boot = undefined;
        throw error;
      });
  return boot;
}
export async function getConfig() {
  const [config] = await db.select().from(settings).where(eq(settings.id, 1));
  return config;
}
