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
interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T>(): Promise<D1Result<T>>;
  run(): Promise<unknown>;
}
interface D1Database {
  prepare(query: string): D1PreparedStatement;
  exec(query: string): Promise<unknown>;
}

function getDB(): D1Database {
  const db = (env as { DB?: D1Database }).DB;
  if (!db) throw new Error('Falta el binding de D1 "DB" (ver wrangler.jsonc).');
  return db;
}

// La tabla se crea sola la primera vez (sin pasos de migración aparte).
let schemaReady: Promise<unknown> | null = null;
function ensureSchema(db: D1Database) {
  // D1 exec: una sentencia por línea.
  schemaReady ??= db.exec(
    [
      "CREATE TABLE IF NOT EXISTS blocks (id INTEGER PRIMARY KEY AUTOINCREMENT, property TEXT NOT NULL, start TEXT NOT NULL, end TEXT NOT NULL, source TEXT NOT NULL DEFAULT 'manual', note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))",
      'CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)',
    ].join('\n'),
  );
  return schemaReady;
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
