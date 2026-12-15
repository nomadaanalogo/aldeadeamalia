import { getSettings, listBlocks } from './db';
import { isTest, listActiveReservations, type Reservation } from './reservations';
import { mergeOverlapping, parseBusyRanges } from './ical';
import type { BusySource, DateRange, ExternalChannel, Property } from './types';

const FETCH_TIMEOUT_MS = 10_000;
const ICAL_CACHE_TTL_SECONDS = 900; // 15 min

export interface SourcedRange extends DateRange {
  source: BusySource;
  /** Solo para reservas/bloqueos propios (para poder borrarlos desde /admin). */
  id?: number;
  note?: string;
  /** Fechas guardadas mientras alguien paga: todavía no es una reserva. */
  pending?: boolean;
  /** Reserva de prueba, sin pago. */
  test?: boolean;
  /** Solo para reservas hechas en la web. Tiene datos personales: nunca sale del panel. */
  reservation?: Reservation;
}

export interface PropertyAvailability {
  ranges: SourcedRange[];
  /** Canales o fuentes que no se pudieron leer (la web sigue funcionando sin ellos). */
  failed: (ExternalChannel | 'db')[];
}

async function fetchChannel(url: string, fresh: boolean): Promise<DateRange[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/calendar' },
      ...(!fresh && { cf: { cacheTtl: ICAL_CACHE_TTL_SECONDS, cacheEverything: true } }),
    } as RequestInit);
    if (!response.ok) throw new Error(`iCal respondió ${response.status}`);
    return parseBusyRanges(await response.text());
  } finally {
    clearTimeout(timeout);
  }
}

export const CHANNELS: ExternalChannel[] = ['booking', 'airbnb'];
export const feedKey = (slug: string, channel: ExternalChannel) => `ical:${slug}:${channel}`;

/**
 * Links iCal de Booking/Airbnb de una casa. Mandan los cargados en /admin (base D1);
 * si un canal nunca se configuró ahí, se usa el valor de config/properties.ts.
 * Un link vacío guardado en el panel desactiva ese canal.
 */
export async function getIcalFeeds(property: Property): Promise<Partial<Record<ExternalChannel, string>>> {
  const saved = await getSettings(`ical:${property.slug}:`).catch(() => ({}) as Record<string, string>);
  const feeds: Partial<Record<ExternalChannel, string>> = {};
  for (const channel of CHANNELS) {
    const key = feedKey(property.slug, channel);
    const url = key in saved ? saved[key] : property.icalFeeds?.[channel];
    if (url) feeds[channel] = url;
  }
  return feeds;
}

/**
 * Todo lo ocupado de una casa, con su origen: Booking, Airbnb, reservas web y bloqueos manuales.
 * fresh: lee Booking y Airbnb en el momento, sin caché (antes de cobrar).
 */
export async function getPropertyAvailability(property: Property, { fresh = false } = {}): Promise<PropertyAvailability> {
  const failed: PropertyAvailability['failed'] = [];
  const channels = Object.entries(await getIcalFeeds(property)) as [ExternalChannel, string][];

  const [external, local, reservations] = await Promise.all([
    Promise.all(
      channels.map(async ([channel, url]) => {
        try {
          return (await fetchChannel(url, fresh)).map((r) => ({ ...r, source: channel }));
        } catch {
          failed.push(channel);
          return [];
        }
      }),
    ),
    listBlocks(property.slug).catch(() => {
      failed.push('db');
      return [];
    }),
    listActiveReservations(property.slug).catch(() => {
      failed.push('db');
      return [];
    }),
  ]);

  const ranges: SourcedRange[] = [
    ...external.flat(),
    ...local.map((b) => ({ start: b.start, end: b.end, source: b.source, id: b.id, note: b.note })),
    ...reservations.map((r) => ({
      start: r.start,
      end: r.end,
      source: 'web' as const,
      note: r.status === 'pending' ? `${r.name} (pagando ahora)` : r.name,
      pending: r.status === 'pending',
      test: isTest(r),
      reservation: r,
    })),
  ];
  return { ranges, failed };
}

/** Rangos ocupados combinados (sin el origen), excluyendo opcionalmente un canal. */
export function mergedBusy(ranges: SourcedRange[], exclude?: BusySource): DateRange[] {
  return mergeOverlapping(
    ranges.filter((r) => r.source !== exclude).map(({ start, end }) => ({ start, end })),
  );
}
