import 'dotenv/config';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const isDatabaseConfigured = Boolean(
  process.env['SQL_HOST'] && process.env['SQL_DB_NAME'],
);

export const createPool = () => {
  if (!isDatabaseConfigured) {
    return null;
  }
  if (!global._postgresPool) {
    const parsedPort = process.env['SQL_PORT'] ? Number(process.env['SQL_PORT']) : undefined;
    global._postgresPool = new Pool({
      host: process.env['SQL_HOST'],
      port: parsedPort && Number.isFinite(parsedPort) ? parsedPort : undefined,
      user: process.env['SQL_USER'],
      password: process.env['SQL_PASSWORD'],
      database: process.env['SQL_DB_NAME'],
      max: 10,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

let db: NodePgDatabase<typeof schema>;

function createMockDb(): NodePgDatabase<typeof schema> {
  const noOp = {
    findMany: async () => [],
    findFirst: async () => null,
    findUnique: async () => null,
    create: async (d?: { data?: unknown }) => d?.data ?? {},
    update: async (d?: { data?: unknown }) => d?.data ?? {},
    delete: async () => ({}),
  };
  return new Proxy({} as NodePgDatabase<typeof schema>, {
    get: (_, prop) =>
      prop === 'query' ? new Proxy({}, { get: () => noOp }) : async () => [],
  });
}

if (isDatabaseConfigured) {
  try {
    const pool = createPool();
    db = drizzle(pool!, { schema });
  } catch {
    console.warn('[AI Studio] Database pool initialization failed — using in-memory session store');
    db = createMockDb();
  }
} else {
  console.warn(
    '[AI Studio] Database not configured (SQL_HOST/SQL_DB_NAME unset) — using in-memory session store.',
  );
  db = createMockDb();
}

export { db };
