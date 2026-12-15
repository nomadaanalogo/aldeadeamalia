import { SEED_PROPERTIES, WHATSAPP_NUMBER } from '../config/properties';
import { addDaysISO, todayISO, weekdayOf } from './date';
import { database, type D1Database, type D1PreparedStatement } from './db';
import type { Property, PropertyAmenity, SeasonRate } from './types';

/**
 * Casas, fotos y precios guardados en D1 (se editan desde /admin).
 * La primera vez la base se llena sola con SEED_PROPERTIES; si la base no responde,
 * el sitio muestra esos mismos datos iniciales para no quedar vacío.
 */

export interface AdminProperty extends Property {
  active: boolean;
  sortOrder: number;
}

interface PropertyRow {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  guests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  min_nights: number;
  currency: 'USD' | 'ARS';
  amenities: string;
  sort_order: number;
  active: number;
}

interface PhotoRow {
  id: number;
  property: string;
  url: string;
  alt: string;
}

interface RateRow {
  property: string;
  date: string;
  price: number;
}

// Las sentencias se mandan en tandas para no pasar los límites de D1.
async function runBatched(db: D1Database, statements: D1PreparedStatement[]) {
  for (let i = 0; i < statements.length; i += 50) {
    await db.batch(statements.slice(i, i + 50));
  }
}

function expandSeasons(seasons: SeasonRate[]): { date: string; price: number }[] {
  const nights: { date: string; price: number }[] = [];
  for (const season of seasons) {
    for (let d = season.start; d <= season.end; d = addDaysISO(d, 1)) {
      nights.push({ date: d, price: season.pricePerNight });
    }
  }
  return nights;
}

/** Junta noches consecutivas con el mismo precio en temporadas (lo que usa el cálculo de tarifas). */
export function compressRates(rows: { date: string; price: number }[]): SeasonRate[] {
  const seasons: SeasonRate[] = [];
  for (const row of rows) {
    const last = seasons[seasons.length - 1];
    if (last && last.pricePerNight === row.price && addDaysISO(last.end, 1) === row.date) {
      last.end = row.date;
    } else {
      seasons.push({ start: row.date, end: row.date, pricePerNight: row.price });
    }
  }
  return seasons;
}

let seeded: Promise<void> | null = null;
function seedIfEmpty(db: D1Database): Promise<void> {
  seeded ??= (async () => {
    const existing = await db.prepare('SELECT COUNT(*) AS n FROM properties').first<{ n: number }>();
    if (existing && existing.n > 0) return;

    const statements: D1PreparedStatement[] = [];
    SEED_PROPERTIES.forEach((p, i) => {
      statements.push(
        db
          .prepare(
            'INSERT OR IGNORE INTO properties (slug, name, tagline, description, guests, bedrooms, beds, bathrooms, min_nights, currency, amenities, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
          )
          .bind(
            p.slug,
            p.name,
            p.tagline,
            p.description,
            p.capacity.guests,
            p.capacity.bedrooms,
            p.capacity.beds,
            p.capacity.bathrooms,
            p.pricing.minNights,
            p.pricing.currency,
            JSON.stringify(p.amenities),
            i,
          ),
      );
      p.photos.forEach((photo, j) => {
        statements.push(
          db.prepare('INSERT INTO photos (property, url, alt, sort_order) VALUES (?, ?, ?, ?)').bind(p.slug, photo.url, photo.alt, j),
        );
      });
      for (const night of expandSeasons(p.pricing.seasons)) {
        statements.push(
          db.prepare('INSERT OR IGNORE INTO rates (property, date, price) VALUES (?, ?, ?)').bind(p.slug, night.date, night.price),
        );
      }
      for (const [channel, url] of Object.entries(p.icalFeeds ?? {})) {
        statements.push(
          db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)').bind(`ical:${p.slug}:${channel}`, url),
        );
      }
    });
    await runBatched(db, statements);
  })().catch((error) => {
    seeded = null; // reintentar en la próxima visita
    throw error;
  });
  return seeded;
}

async function ready(): Promise<D1Database> {
  const db = await database();
  await seedIfEmpty(db);
  return db;
}

function toProperty(row: PropertyRow, photos: PhotoRow[], rates: RateRow[]): AdminProperty {
  return {
    id: row.slug,
    slug: row.slug,
    name: row.name,
    tagline: row.tagline,
    description: row.description,
    capacity: { guests: row.guests, bedrooms: row.bedrooms, beds: row.beds, bathrooms: row.bathrooms },
    amenities: JSON.parse(row.amenities) as PropertyAmenity[],
    pricing: { currency: row.currency, minNights: row.min_nights, seasons: compressRates(rates) },
    whatsappNumber: WHATSAPP_NUMBER,
    photos: photos.map((p) => ({ id: p.id, url: p.url, alt: p.alt })),
    active: row.active === 1,
    sortOrder: row.sort_order,
  };
}

/** Casas desde la base, en orden. Por defecto solo las visibles en el sitio. */
export async function getProperties({ includeHidden = false } = {}): Promise<AdminProperty[]> {
  try {
    const db = await ready();
    const fromDate = addDaysISO(todayISO(), -1);
    const [props, photos, rates] = await Promise.all([
      db.prepare('SELECT * FROM properties ORDER BY sort_order, created_at').all<PropertyRow>(),
      db.prepare('SELECT id, property, url, alt FROM photos ORDER BY sort_order, id').all<PhotoRow>(),
      db.prepare('SELECT property, date, price FROM rates WHERE date >= ? ORDER BY date').bind(fromDate).all<RateRow>(),
    ]);
    return props.results
      .filter((row) => includeHidden || row.active === 1)
      .map((row) =>
        toProperty(
          row,
          photos.results.filter((p) => p.property === row.slug),
          rates.results.filter((r) => r.property === row.slug),
        ),
      );
  } catch (error) {
    console.error('No se pudieron leer las casas de D1, se usan los datos iniciales', error);
    return SEED_PROPERTIES.map((p, i) => ({ ...p, active: true, sortOrder: i }));
  }
}

export async function getProperty(slug: string, { includeHidden = false } = {}): Promise<AdminProperty | undefined> {
  return (await getProperties({ includeHidden })).find((p) => p.slug === slug);
}

function slugify(text: string): string {
  return (
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'casa'
  );
}

/** Crea una casa nueva (oculta hasta que se active) y devuelve su slug. */
export async function createProperty(name: string): Promise<string> {
  const db = await ready();
  const base = slugify(name);
  let slug = base;
  for (let n = 2; await db.prepare('SELECT 1 FROM properties WHERE slug = ?').bind(slug).first(); n++) {
    slug = `${base}-${n}`;
  }
  const max = await db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM properties').first<{ m: number }>();
  await db
    .prepare('INSERT INTO properties (slug, name, sort_order, active) VALUES (?, ?, ?, 0)')
    .bind(slug, name, (max?.m ?? -1) + 1)
    .run();
  return slug;
}

export interface PropertyFields {
  name: string;
  tagline: string;
  description: string;
  guests: number;
  bedrooms: number;
  beds: number;
  bathrooms: number;
  minNights: number;
  amenities: PropertyAmenity[];
  active: boolean;
}

export async function updateProperty(slug: string, f: PropertyFields): Promise<void> {
  const db = await ready();
  await db
    .prepare(
      'UPDATE properties SET name = ?, tagline = ?, description = ?, guests = ?, bedrooms = ?, beds = ?, bathrooms = ?, min_nights = ?, amenities = ?, active = ? WHERE slug = ?',
    )
    .bind(f.name, f.tagline, f.description, f.guests, f.bedrooms, f.beds, f.bathrooms, f.minNights, JSON.stringify(f.amenities), f.active ? 1 : 0, slug)
    .run();
}

/** Borra la casa con todo lo suyo: fotos, precios, bloqueos y calendarios conectados. */
export async function deleteProperty(slug: string): Promise<void> {
  const db = await ready();
  await db.batch([
    db.prepare('DELETE FROM photo_files WHERE id IN (SELECT file_id FROM photos WHERE property = ? AND file_id IS NOT NULL)').bind(slug),
    db.prepare('DELETE FROM photos WHERE property = ?').bind(slug),
    db.prepare('DELETE FROM rates WHERE property = ?').bind(slug),
    db.prepare('DELETE FROM blocks WHERE property = ?').bind(slug),
    db.prepare('DELETE FROM settings WHERE key LIKE ?').bind(`ical:${slug}:%`),
    db.prepare('DELETE FROM properties WHERE slug = ?').bind(slug),
  ]);
}

/** Sube o baja una casa (o foto) un lugar en el orden, intercambiándola con la vecina. */
async function swapOrder(table: 'properties' | 'photos', key: string, keyValue: string | number, scope: string | null, dir: -1 | 1) {
  const db = await ready();
  const where = table === 'photos' ? 'WHERE property = ?' : '';
  const query = db.prepare(`SELECT ${key} AS k FROM ${table} ${where} ORDER BY sort_order, ${table === 'photos' ? 'id' : 'created_at'}`);
  const rows = (await (scope ? query.bind(scope) : query).all<{ k: string | number }>()).results.map((r) => r.k);
  const i = rows.indexOf(keyValue);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= rows.length) return;
  [rows[i], rows[j]] = [rows[j], rows[i]];
  await db.batch(rows.map((k, n) => db.prepare(`UPDATE ${table} SET sort_order = ? WHERE ${key} = ?`).bind(n, k)));
}

export const moveProperty = (slug: string, dir: -1 | 1) => swapOrder('properties', 'slug', slug, null, dir);

export async function movePhoto(id: number, dir: -1 | 1) {
  const db = await ready();
  const photo = await db.prepare('SELECT property FROM photos WHERE id = ?').bind(id).first<{ property: string }>();
  if (photo) await swapOrder('photos', 'id', id, photo.property, dir);
}

// --- Fotos ---

export const MAX_PHOTO_BYTES = 1_900_000; // límite de tamaño de una fila de D1 (2 MB)

export async function addPhoto(slug: string, file: { contentType: string; data: ArrayBuffer }, alt: string): Promise<void> {
  const db = await ready();
  const stored = await db
    .prepare('INSERT INTO photo_files (content_type, data) VALUES (?, ?)')
    .bind(file.contentType, file.data)
    .run();
  const fileId = stored.meta.last_row_id;
  const max = await db.prepare('SELECT COALESCE(MAX(sort_order), -1) AS m FROM photos WHERE property = ?').bind(slug).first<{ m: number }>();
  await db
    .prepare('INSERT INTO photos (property, url, alt, sort_order, file_id) VALUES (?, ?, ?, ?, ?)')
    .bind(slug, `/fotos/${fileId}.webp`, alt, (max?.m ?? -1) + 1, fileId)
    .run();
}

export async function getPhotoFile(id: number): Promise<{ contentType: string; data: ArrayBuffer } | null> {
  const db = await ready();
  const row = await db
    .prepare('SELECT content_type, data FROM photo_files WHERE id = ?')
    .bind(id)
    .first<{ content_type: string; data: ArrayBuffer | number[] }>();
  if (!row) return null;
  const data = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data).buffer;
  return { contentType: row.content_type, data };
}

export async function deletePhoto(id: number): Promise<void> {
  const db = await ready();
  await db.batch([
    db.prepare('DELETE FROM photo_files WHERE id = (SELECT file_id FROM photos WHERE id = ?)').bind(id),
    db.prepare('DELETE FROM photos WHERE id = ?').bind(id),
  ]);
}

export async function updatePhotoAlt(id: number, alt: string): Promise<void> {
  const db = await ready();
  await db.prepare('UPDATE photos SET alt = ? WHERE id = ?').bind(alt, id).run();
}

// --- Precios ---

export type RateMode = 'set' | 'add' | 'subtract' | 'clear';

/**
 * Cambia el precio por noche de varias casas en un rango (desde y hasta incluidos).
 * set: fija el precio · add/subtract: suma o resta a las noches que ya tienen precio · clear: las deja sin precio.
 * weekdays: solo esos días de la semana (0 = domingo … 6 = sábado).
 */
export async function bulkUpdateRates(
  slugs: string[],
  from: string,
  to: string,
  mode: RateMode,
  value: number,
  weekdays: number[] = [0, 1, 2, 3, 4, 5, 6],
): Promise<void> {
  const db = await ready();
  const days = weekdays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (days.length === 0) return;
  const where = `property = ? AND date BETWEEN ? AND ? AND CAST(strftime('%w', date) AS INTEGER) IN (${days.join(',')})`;
  const statements: D1PreparedStatement[] = [];
  for (const slug of slugs) {
    if (mode === 'set') {
      for (let d = from; d <= to; d = addDaysISO(d, 1)) {
        if (!days.includes(weekdayOf(d))) continue;
        statements.push(
          db
            .prepare('INSERT INTO rates (property, date, price) VALUES (?, ?, ?) ON CONFLICT(property, date) DO UPDATE SET price = excluded.price')
            .bind(slug, d, value),
        );
      }
    } else if (mode === 'clear') {
      statements.push(db.prepare(`DELETE FROM rates WHERE ${where}`).bind(slug, from, to));
    } else {
      const delta = mode === 'add' ? value : -value;
      statements.push(
        db.prepare(`UPDATE rates SET price = MAX(1, price + ?) WHERE ${where}`).bind(delta, slug, from, to),
      );
    }
  }
  await runBatched(db, statements);
}

export async function setPropertyActive(slug: string, active: boolean): Promise<void> {
  const db = await ready();
  await db.prepare('UPDATE properties SET active = ? WHERE slug = ?').bind(active ? 1 : 0, slug).run();
}

/** Pone una foto primera (la portada de la casa). */
export async function makeCover(id: number): Promise<void> {
  const db = await ready();
  const photo = await db.prepare('SELECT property FROM photos WHERE id = ?').bind(id).first<{ property: string }>();
  if (!photo) return;
  const ids = (
    await db.prepare('SELECT id FROM photos WHERE property = ? ORDER BY sort_order, id').bind(photo.property).all<{ id: number }>()
  ).results.map((r) => r.id);
  const ordered = [id, ...ids.filter((x) => x !== id)];
  await db.batch(ordered.map((x, n) => db.prepare('UPDATE photos SET sort_order = ? WHERE id = ?').bind(n, x)));
}
