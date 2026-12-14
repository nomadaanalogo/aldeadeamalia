import { listBlocks } from './db';
import { mergeOverlapping, parseBusyRanges } from './ical';
import type { BusySource, DateRange, ExternalChannel, Property } from './types';

const FETCH_TIMEOUT_MS = 10_000;
const ICAL_CACHE_TTL_SECONDS = 900; // 15 min

export interface SourcedRange extends DateRange {
  source: BusySource;
  /** Solo para reservas/bloqueos propios (para poder borrarlos desde /admin). */
  id?: number;
  note?: string;
}

export interface PropertyAvailability {
  ranges: SourcedRange[];
  /** Canales o fuentes que no se pudieron leer (la web sigue funcionando sin ellos). */
  failed: (ExternalChannel | 'db')[];
}

async function fetchChannel(url: string): Promise<DateRange[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: 'text/calendar' },
      cf: { cacheTtl: ICAL_CACHE_TTL_SECONDS, cacheEverything: true },
    } as RequestInit);
    if (!response.ok) throw new Error(`iCal respondió ${response.status}`);
    return parseBusyRanges(await response.text());
  } finally {
    clearTimeout(timeout);
  }
}

/** Todo lo ocupado de una casa, con su origen: Booking, Airbnb, reservas web y bloqueos manuales. */
export async function getPropertyAvailability(property: Property): Promise<PropertyAvailability> {
  const failed: PropertyAvailability['failed'] = [];
  const channels = Object.entries(property.icalFeeds) as [ExternalChannel, string][];

  const [external, local] = await Promise.all([
    Promise.all(
      channels.map(async ([channel, url]) => {
        try {
          return (await fetchChannel(url)).map((r) => ({ ...r, source: channel }));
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
  ]);

  const ranges: SourcedRange[] = [
    ...external.flat(),
    ...local.map((b) => ({ start: b.start, end: b.end, source: b.source, id: b.id, note: b.note })),
  ];
  return { ranges, failed };
}

/** Rangos ocupados combinados (sin el origen), excluyendo opcionalmente un canal. */
export function mergedBusy(ranges: SourcedRange[], exclude?: BusySource): DateRange[] {
  return mergeOverlapping(
    ranges.filter((r) => r.source !== exclude).map(({ start, end }) => ({ start, end })),
  );
}
