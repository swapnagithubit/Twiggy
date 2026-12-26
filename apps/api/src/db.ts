import pg from "pg";
import { PGlite } from "@electric-sql/pglite";
import type { Config } from "./config.js";

export interface Db {
  query<T = any>(sql: string, params?: any[]): Promise<T[]>;
  transaction<T>(fn: (tx: Db) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  close(): Promise<void>;
}

/** Embedded Postgres (WASM) for local dev and tests: same SQL dialect as Neon. */
async function openPglite(dir: string | null): Promise<Db> {
  const lite = dir ? new PGlite(dir) : new PGlite();
  await lite.waitReady;
  const wrap = (c: { query: PGlite["query"] }): Pick<Db, "query"> => ({
    query: async (sql, params) => (await c.query(sql, params ?? [])).rows as any[],
  });
  const db: Db = {
    ...wrap(lite as any),
    exec: async (sql) => { await lite.exec(sql); },
    transaction: (fn) =>
      lite.transaction(async (tx) => {
        const txDb: Db = { ...wrap(tx as any), exec: async (s) => { await tx.exec(s); }, transaction: (f) => f(txDb), close: async () => {} } as Db;
        return fn(txDb);
      }),
    close: async () => { await lite.close(); },
  };
  return db;
}

async function openPg(url: string): Promise<Db> {
  const local = /localhost|127\.0\.0\.1/.test(url);
  const pool = new pg.Pool({ connectionString: url, max: 10, ssl: local ? undefined : { rejectUnauthorized: false } });
  const db: Db = {
    query: async (sql, params) => (await pool.query(sql, params ?? [])).rows,
    exec: async (sql) => { await pool.query(sql); },
    transaction: async (fn) => {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const txDb: Db = {
          query: async (sql, params) => (await client.query(sql, params ?? [])).rows,
          exec: async (sql) => { await client.query(sql); },
          transaction: (f) => f(txDb),
          close: async () => {},
        };
        const out = await fn(txDb);
        await client.query("COMMIT");
        return out;
      } catch (e) {
        await client.query("ROLLBACK").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: async () => { await pool.end(); },
  };
  return db;
}

export async function openDb(cfg: Pick<Config, "databaseUrl" | "pgliteDir">): Promise<Db> {
  return cfg.databaseUrl ? openPg(cfg.databaseUrl) : openPglite(cfg.pgliteDir);
}

export const placeholders = (start: number, n: number) => Array.from({ length: n }, (_, i) => `$${start + i}`).join(",");
