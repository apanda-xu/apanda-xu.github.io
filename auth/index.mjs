import { DurableObject } from 'cloudflare:workers';
import { createHandler } from './service.mjs';

/** One strongly consistent store: consumed login codes and logout take effect immediately. */
export class AuthStore extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    sql.exec('CREATE TABLE IF NOT EXISTS records (key TEXT PRIMARY KEY, value TEXT NOT NULL, expires INTEGER NOT NULL)');
    const store = {
      get: async key => {
        const row = sql.exec('SELECT value FROM records WHERE key = ? AND expires > ?', key, Date.now()).toArray()[0];
        return row ? JSON.parse(row.value) : null;
      },
      put: async (key, value, expires) => {
        sql.exec('INSERT OR REPLACE INTO records (key, value, expires) VALUES (?, ?, ?)', key, JSON.stringify(value), expires);
        const next = sql.exec('SELECT MIN(expires) AS next FROM records').toArray()[0].next;
        await ctx.storage.setAlarm(next);
      },
      replace: async (key, value) => {
        // Refresh only an existing, unexpired row; never recreate a logged-out session.
        return sql.exec('UPDATE records SET value = ? WHERE key = ? AND expires > ? RETURNING key', JSON.stringify(value), key, Date.now()).toArray().length === 1;
      },
      take: async key => {
        const row = sql.exec('DELETE FROM records WHERE key = ? RETURNING value, expires', key).toArray()[0];
        return row && row.expires > Date.now() ? JSON.parse(row.value) : null;
      },
      delete: async key => { sql.exec('DELETE FROM records WHERE key = ?', key); },
    };
    this.handle = createHandler(env, store);
  }
  fetch(request) { return this.handle(request); }
  async alarm() {
    this.ctx.storage.sql.exec('DELETE FROM records WHERE expires <= ?', Date.now());
    const next = this.ctx.storage.sql.exec('SELECT MIN(expires) AS next FROM records').toArray()[0].next;
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }
}

export default {
  fetch(request, env) {
    return env.AUTH_STORE.get(env.AUTH_STORE.idFromName('portfolio-owner')).fetch(request);
  },
};
