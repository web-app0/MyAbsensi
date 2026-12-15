import { Pool, PoolClient } from "@neondatabase/serverless";

declare global {
  // eslint-disable-next-line no-var
  var __neonPool: Pool | undefined;
}

export function getPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL belum diatur. Silakan tambahkan connection string Neon PostgreSQL pada environment variable."
    );
  }

  if (!globalThis.__neonPool) {
    globalThis.__neonPool = new Pool({ connectionString });
  }
  return globalThis.__neonPool;
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>
): Promise<T> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // Ignore rollback errors if connection already closed
    }
    throw err;
  } finally {
    client.release();
  }
}
