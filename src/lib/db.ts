import { env } from 'cloudflare:workers';

/**
 * Base propia (Cloudflare D1, binding "DB"): reservas hechas en la web y bloqueos
 * cargados a mano desde /admin. Lo que viene de Booking/Airbnb NO se guarda acá:
 * se lee en vivo de sus calendarios iCal.
 */

export type LocalBlockSource = 'web' | 'manual';

export interface LocalBlock {
  id: number;
  property: string;
  /** yyyy-mm-dd, incluido (check-in) */
  start: string;
  /** yyyy-mm-dd, excluido (check-out) */
  end: string;
  source: LocalBlockSource;
  note: string;
  created_at: string;
}

interface D1Result<T> {
  results: T[];
}
export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T>(): Promise<D1Result<T>>;
  first<T>(): Promise<T | null>;
  run(): Promise<{ meta: { last_row_id: number; changes: number } }>;
}
export interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<unknown>;
  batch(statements: D1PreparedStatement[]): Promise<unknown>;
}

function getDB(): D1Database {
  const db = (env as { DB?: D1Database }).DB;
  if (!db) throw new Error('Falta el binding de D1 "DB" (ver wrangler.jsonc).');
  return db;
}

/** Base lista para usar (con las tablas creadas). */
export async function database(): Promise<D1Database> {
  const db = getDB();
  await ensureSchema(db);
  return db;
}

// Las tablas se crean solas la primera vez (sin pasos de migración aparte).
let schemaReady: Promise<unknown> | null = null;
function ensureSchema(db: D1Database) {
  schemaReady ??= createSchema(db).catch((error) => {
    schemaReady = null; // reintentar en la próxima visita
    throw error;
  });
  return schemaReady;
}

async function createSchema(db: D1Database) {
  // D1 exec: una sentencia por línea.
  await db.exec(
    [
      "CREATE TABLE IF NOT EXISTS blocks (id INTEGER PRIMARY KEY AUTOINCREMENT, property TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'manual', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))",
      'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
      "CREATE TABLE IF NOT EXISTS properties (slug TEXT PRIMARY KEY, name TEXT NOT NULL, tagline TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', guests INTEGER NOT NULL DEFAULT 2, bedrooms INTEGER NOT NULL DEFAULT 1, beds INTEGER NOT NULL DEFAULT 1, bathrooms INTEGER NOT NULL DEFAULT 1, min_nights INTEGER NOT NULL DEFAULT 2, currency TEXT NOT NULL DEFAULT 'USD', amenities TEXT NOT NULL DEFAULT '[]', sort_order INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')))",
      "CREATE TABLE IF NOT EXISTS photos (id INTEGER PRIMARY KEY AUTOINCREMENT, property TEXT NOT NULL, url TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '', sort_order INTEGER NOT NULL DEFAULT 0, file_id INTEGER)",
      "CREATE TABLE IF NOT EXISTS photo_files (id INTEGER PRIMARY KEY AUTOINCREMENT, content_type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))",
      "CREATE TABLE IF NOT EXISTS reservations (id TEXT PRIMARY KEY, property TEXT NOT NULL, property_name TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, guests INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL, document TEXT NOT NULL, total REAL NOT NULL, currency TEXT NOT NULL, total_ars INTEGER NOT NULL, deposit_ars INTEGER NOT NULL, status TEXT NOT NULL, expires_at INTEGER NOT NULL, checkout_url TEXT NOT NULL DEFAULT '', payment_id TEXT NOT NULL DEFAULT '', alert TEXT NOT NULL DEFAULT '', refund_due INTEGER NOT NULL DEFAULT 0, refunded_at TEXT, ip TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', emailed_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))",
      'CREATE TABLE IF NOT EXISTS login_failures (ip TEXT NOT NULL, at INTEGER NOT NULL)',
      'CREATE TABLE IF NOT EXISTS rates (property TEXT NOT NULL, date TEXT NOT NULL, price REAL NOT NULL, PRIMARY KEY (property, date))',
    ].join('\n'),
  );
  // Columnas agregadas después: las bases que ya existían no las tienen.
  for (const column of ["email TEXT NOT NULL DEFAULT ''", 'emailed_at TEXT', 'discount INTEGER NOT NULL DEFAULT 0']) {
    await db.exec(`ALTER TABLE reservations ADD COLUMN ${column}`).catch((error) => {
      if (!/duplicate column/i.test(String(error))) throw error;
    });
  }
}

export async function listBlocks(property?: string): Promise<LocalBlock[]> {
  const db = getDB();
  await ensureSchema(db);
  const query = property
    ? db.prepare('SELECT * FROM blocks WHERE property = ? ORDER BY start').bind(property)
    : db.prepare('SELECT * FROM blocks ORDER BY start');
  return (await query.all<LocalBlock>()).results;
}

export async function addBlock(block: Omit<LocalBlock, 'id' | 'created_at'>): Promise<void> {
  const db = getDB();
  await ensureSchema(db);
  await db
    .prepare('INSERT INTO blocks (property, start, end, source, note) VALUES (?, ?, ?, ?, ?)')
    .bind(block.property, block.start, block.end, block.source, block.note)
    .run();
}

export async function deleteBlock(id: number): Promise<void> {
  const db = getDB();
  await ensureSchema(db);
  await db.prepare('DELETE FROM blocks WHERE id = ?').bind(id).run();
}

/** Configuración clave → valor (ej. "ical:casa-a:airbnb" → URL del calendario). */
export async function getSettings(prefix: string): Promise<Record<string, string>> {
  const db = getDB();
  await ensureSchema(db);
  const rows = (
    await db.prepare('SELECT key, value FROM settings WHERE key LIKE ?').bind(`${prefix}%`).all<{ key: string; value: string }>()
  ).results;
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = getDB();
  await ensureSchema(db);
  await db
    .prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .bind(key, value)
    .run();
}

// --- Freno a los intentos de contraseña (evita que un robot pruebe miles) ---

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_FAILURES = 8;

/** true si desde esa conexión ya fallaron demasiadas contraseñas en los últimos 15 minutos. */
export async function loginLocked(ip: string): Promise<boolean> {
  const db = await database();
  const since = Date.now() - LOGIN_WINDOW_MS;
  const row = await db
    .prepare('SELECT COUNT(*) AS n FROM login_failures WHERE ip = ? AND at > ?')
    .bind(ip, since)
    .first<{ n: number }>();
  return (row?.n ?? 0) >= LOGIN_MAX_FAILURES;
}

export async function recordLoginFailure(ip: string): Promise<void> {
  const db = await database();
  await db.batch([
    db.prepare('DELETE FROM login_failures WHERE at < ?').bind(Date.now() - LOGIN_WINDOW_MS),
    db.prepare('INSERT INTO login_failures (ip, at) VALUES (?, ?)').bind(ip, Date.now()),
  ]);
}
