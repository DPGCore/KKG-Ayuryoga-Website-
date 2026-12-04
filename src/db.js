// Postgres data layer.
// Production (Vercel): DATABASE_URL points to Neon Postgres.
// Local dev / tests without DATABASE_URL: embedded PGlite (a real Postgres in-process),
// stored in PGLITE_DIR (default ./data/pglite) or in memory when PGLITE_DIR=memory.
const path = require('path');
const content = require('./content');

// Write queries with `?` placeholders; they are numbered ($1, $2, …) here.
const number = (sql) => {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
};

// Find the Postgres connection string under any name Vercel/Neon may use:
// DATABASE_URL, POSTGRES_URL, a custom prefix (e.g. STORAGE_DATABASE_URL), or PGHOST/PGUSER/… parts.
function findDatabaseUrl(env = process.env) {
  const isPg = (v) => typeof v === 'string' && /^postgres(ql)?:\/\//.test(v.trim());
  const preferred = ['DATABASE_URL', 'POSTGRES_URL', 'NEON_DATABASE_URL', 'POSTGRES_PRISMA_URL', 'DATABASE_URL_UNPOOLED', 'POSTGRES_URL_NON_POOLING'];
  for (const k of preferred) if (isPg(env[k])) return env[k].trim();
  const keys = Object.keys(env).sort();
  for (const suffix of preferred) {
    const k = keys.find((key) => key.endsWith(`_${suffix}`) && isPg(env[key]));
    if (k) return env[k].trim();
  }
  const k = keys.find((key) => /(DATABASE|POSTGRES|NEON).*URL/.test(key) && isPg(env[key]));
  if (k) return env[k].trim();
  const host = env.PGHOST || env.POSTGRES_HOST;
  const user = env.PGUSER || env.POSTGRES_USER;
  const pass = env.PGPASSWORD || env.POSTGRES_PASSWORD;
  const name = env.PGDATABASE || env.POSTGRES_DATABASE;
  if (host && user && pass && name) {
    return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(pass)}@${host}/${name}?sslmode=require`;
  }
  return '';
}

// Names (never values) of database-related settings, to show on the setup page.
function databaseEnvNames(env = process.env) {
  return Object.keys(env).filter((k) => /DATABASE|POSTGRES|NEON|^PG[A-Z]/.test(k)).sort();
}

const databaseUrl = findDatabaseUrl();

function makePgDriver() {
  const { Pool } = require('pg');
  const url = databaseUrl;
  const pool = new Pool({
    connectionString: url,
    max: Number(process.env.PG_POOL_MAX || 5),
    idleTimeoutMillis: 10000,
    ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false },
  });
  // Vercel Fluid compute: release idle connections before the instance is suspended.
  try {
    const { attachDatabasePool } = require('@vercel/functions');
    attachDatabasePool(pool);
  } catch {}
  return {
    query: (sql, params = []) => pool.query(sql, params),
    async tx(fn) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const result = await fn({ query: (sql, params = []) => client.query(sql, params) });
        await client.query('COMMIT');
        return result;
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
    },
    exec: (sql) => pool.query(sql),
  };
}

function makePgliteDriver() {
  const { PGlite } = require('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || path.join(__dirname, '..', 'data', 'pglite');
  const pg = dir === 'memory' ? new PGlite() : new PGlite(dir);
  const wrap = (q) => (sql, params = []) =>
    q(sql, params).then((r) => ({ rows: r.rows, rowCount: r.affectedRows ?? r.rows.length }));
  // PGlite runs one statement at a time; serialize transactions.
  let chain = Promise.resolve();
  return {
    query: wrap(pg.query.bind(pg)),
    tx(fn) {
      const run = chain.then(() => pg.transaction((t) => fn({ query: wrap(t.query.bind(t)) })));
      chain = run.catch(() => {});
      return run;
    },
    exec: (sql) => pg.exec(sql),
  };
}

const usePg = Boolean(databaseUrl);
// On Vercel the filesystem is read-only, so a real database is required there.
const missingDb = !usePg && Boolean(process.env.VERCEL);
const noDriver = () => Promise.reject(new Error('DATABASE_URL is not set'));
const driver = usePg ? makePgDriver() : missingDb ? { query: noDriver, tx: noDriver, exec: noDriver } : makePgliteDriver();

const helpers = (q) => ({
  query: (sql, ...p) => q(number(sql), p),
  get: async (sql, ...p) => (await q(number(sql), p)).rows[0],
  all: async (sql, ...p) => (await q(number(sql), p)).rows,
  run: async (sql, ...p) => {
    const r = await q(number(sql), p);
    return { changes: r.rowCount, id: r.rows[0]?.id };
  },
});

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'user',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS password_resets (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at BIGINT NOT NULL,
  used BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS services (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  details TEXT NOT NULL,
  duration TEXT,
  fee_paise INTEGER NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS books (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  publisher TEXT,
  year TEXT,
  language TEXT,
  format TEXT NOT NULL DEFAULT 'print',
  description TEXT,
  price_paise INTEGER NOT NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  file_name TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  service_id INTEGER NOT NULL REFERENCES services(id),
  date TEXT NOT NULL,
  slot TEXT NOT NULL,
  mode TEXT NOT NULL,
  notes TEXT,
  amount_paise INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_bookings_date ON bookings(date);
CREATE TABLE IF NOT EXISTS orders (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  book_id INTEGER NOT NULL REFERENCES books(id),
  qty INTEGER NOT NULL DEFAULT 1,
  amount_paise INTEGER NOT NULL,
  ship_name TEXT, ship_phone TEXT, ship_address TEXT,
  ship_city TEXT, ship_state TEXT, ship_pincode TEXT,
  status TEXT NOT NULL DEFAULT 'pending_payment',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,
  ref_id INTEGER NOT NULL,
  amount_paise INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  provider TEXT,
  provider_order_id TEXT,
  provider_payment_id TEXT,
  status TEXT NOT NULL DEFAULT 'created',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_payments_order ON payments(provider_order_id);
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
  sid TEXT PRIMARY KEY,
  sess JSONB NOT NULL,
  expire TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_expire ON sessions(expire);
`;

const db = {
  ...helpers(driver.query),
  // Run fn inside a transaction; fn receives { query, get, all, run }.
  tx: (fn) => driver.tx((t) => fn(helpers(t.query))),
};

async function init() {
  await driver.exec(SCHEMA);
  await db.tx(async (t) => {
    // Serialize first-run seeding across concurrent cold starts.
    await t.query('SELECT pg_advisory_xact_lock(4242)');
    if (!(await t.get('SELECT 1 FROM services LIMIT 1'))) {
      for (const s of content.services) {
        await t.run(`INSERT INTO services (slug, category, title, summary, details, duration, fee_paise, sort)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, s.slug, s.category, s.title, s.summary, s.details, s.duration, s.fee * 100, s.sort);
      }
    }
    if (!(await t.get('SELECT 1 FROM books LIMIT 1'))) {
      for (const b of content.books.filter((x) => x.price)) {
        await t.run(`INSERT INTO books (slug, title, publisher, year, language, format, description, price_paise, stock)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, b.slug, b.title, b.publisher, b.year || null, b.language, b.format, b.description, b.price * 100, b.stock);
      }
    }
  });
}

// Initialise once; if it fails (e.g. the database was still waking up), try again on the next request.
let readyPromise = null;
db.ensureReady = () => {
  if (!readyPromise) {
    readyPromise = (missingDb ? noDriver() : init()).catch((e) => {
      readyPromise = null;
      db.lastError = e.message;
      throw e;
    });
  }
  return readyPromise;
};
db.ensureReady().catch((e) => console.error('[db] init failed:', e.message));
db.missingDb = missingDb;
db.lastError = '';
db.databaseEnvNames = databaseEnvNames;
db.findDatabaseUrl = findDatabaseUrl;

// Today's date in India, as YYYY-MM-DD.
db.todayIST = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);

module.exports = db;
