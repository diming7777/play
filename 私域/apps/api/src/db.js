let poolPromise;

function getDatabaseConfig() {
  const connectionString = String(process.env.DATABASE_URL || "").trim();
  const sslEnabled = String(process.env.DATABASE_SSL || "").trim() === "true";

  return {
    connectionString,
    sslEnabled
  };
}

export function hasDatabaseConfig() {
  return Boolean(getDatabaseConfig().connectionString);
}

async function getPool() {
  if (!hasDatabaseConfig()) {
    throw new Error("DATABASE_NOT_CONFIGURED");
  }

  if (!poolPromise) {
    poolPromise = (async () => {
      const { Pool } = await import("pg");
      const config = getDatabaseConfig();
      return new Pool({
        connectionString: config.connectionString,
        ssl: config.sslEnabled ? { rejectUnauthorized: false } : undefined,
        max: 12
      });
    })();
  }

  return poolPromise;
}

export async function query(sql, params = []) {
  const pool = await getPool();
  return pool.query(sql, params);
}

export async function withTransaction(handler) {
  const pool = await getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await handler(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function checkDatabase() {
  if (!hasDatabaseConfig()) {
    return {
      enabled: false,
      ready: false,
      reason: "DATABASE_URL is not set"
    };
  }

  try {
    await query("SELECT 1");
    return {
      enabled: true,
      ready: true
    };
  } catch (error) {
    return {
      enabled: true,
      ready: false,
      reason: String(error && error.message ? error.message : "db check failed")
    };
  }
}
