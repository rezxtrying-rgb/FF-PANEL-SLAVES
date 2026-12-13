import { db, pool } from '@/db';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { EventEmitter } from 'node:events';
import { randomUUID } from 'node:crypto';

// A single LISTEN connection per server, never one PostgreSQL connection per tab.
const globalBus = globalThis as typeof globalThis & {
  ffBus?: { emitter: EventEmitter; id: string; listening: boolean };
};
const bus = (globalBus.ffBus ??= {
  emitter: new EventEmitter().setMaxListeners(0),
  id: randomUUID(),
  listening: false,
});
async function listen() {
  if (bus.listening) return;
  bus.listening = true;
  try {
    const client = await pool.connect();
    let stopped = false;
    function reconnect() {
      if (stopped) return;
      stopped = true;
      client.release(true);
      bus.listening = false;
      if (bus.emitter.listenerCount('update')) setTimeout(listen, 2500).unref();
    }
    client.once('error', reconnect);
    client.once('end', reconnect);
    client.on('notification', (event) => {
      if (event.channel !== 'ff_store_change') return;
      const [source, audience] = (event.payload || '').split(':');
      if (source !== bus.id && audience) bus.emitter.emit('update', audience);
    });
    try {
      await drizzle(client).execute(sql`listen ff_store_change`);
    } catch {
      reconnect();
    }
  } catch {
    bus.listening = false;
  }
}
export function changed(audience = 'all') {
  bus.emitter.emit('update', audience);
  return db
    .execute(sql`select pg_notify('ff_store_change', ${bus.id + ':' + audience})`)
    .catch(() => undefined);
}
export function subscribe(fn: (target: string) => void) {
  bus.emitter.on('update', fn);
  void listen();
  return () => bus.emitter.off('update', fn);
}
