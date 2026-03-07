import { Pool, PoolConfig } from "pg";
import { env } from "./env";

let pool: Pool | null = null;

export function getPool(): Pool {
  if (!env.DATABASE_URL) {
    throw new Error("DATABASE_URL is missing");
  }

  if (!pool) {
    const dbUrl = new URL(env.DATABASE_URL);
    const database = dbUrl.pathname.replace(/^\//, "") || "postgres";

    const config: PoolConfig & { family?: number } = {
      host: dbUrl.hostname,
      port: Number(dbUrl.port || 5432),
      user: decodeURIComponent(dbUrl.username),
      password: decodeURIComponent(dbUrl.password),
      database,
      // Many local networks do not route IPv6 well; default to IPv4.
      family: env.DB_IP_FAMILY,
      ssl: { rejectUnauthorized: false, servername: dbUrl.hostname },
    };

    pool = new Pool(config);
  }

  return pool;
}

export async function checkDatabaseConnection(): Promise<void> {
  const db = getPool();
  await db.query("SELECT 1");
}

export async function getDatabasePing(): Promise<{ dbTime: string; dbVersion: string }> {
  const db = getPool();
  const result = await db.query<{ db_time: Date; db_version: string }>(
    "SELECT NOW() AS db_time, version() AS db_version",
  );

  const row = result.rows[0];
  return {
    dbTime: row.db_time.toISOString(),
    dbVersion: row.db_version,
  };
}
