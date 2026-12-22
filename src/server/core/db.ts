import pg from "pg";
import { requireEnv } from "./config";

export type Db = pg.Pool | pg.PoolClient;

// One pool per process (kept on globalThis so dev hot-reload does not leak connections).
const globals = globalThis as unknown as { pgPool?: pg.Pool };

export function pool(): pg.Pool {
  globals.pgPool ??= new pg.Pool({
    connectionString: requireEnv("DATABASE_URL"),
    max: Number(process.env.DB_POOL_MAX ?? 10),
    connectionTimeoutMillis: 15_000,
    query_timeout: 15_000,
  });
  return globals.pgPool;
}

export async function closePool(): Promise<void> {
  await globals.pgPool?.end();
  globals.pgPool = undefined;
}

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    // Set per transaction: connection poolers reject it as a startup parameter.
    await client.query("SET LOCAL statement_timeout = 15000");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export function isUniqueViolation(error: unknown, constraint: string): boolean {
  const e = error as { code?: string; constraint?: string };
  return e?.code === "23505" && e.constraint === constraint;
}
