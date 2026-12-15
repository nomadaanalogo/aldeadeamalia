import { getPropertyAvailability } from './availability';
import { getProperties } from './properties-repo';
import { todayArgentina } from './reservations';
import type { BusySource, DateRange, SeasonRate } from './types';

/** Todo lo que muestra el calendario del panel, listo para mandar al navegador. */
export interface CalendarEvent extends DateRange {
  key: string;
  source: BusySource;
  /** Nombre de la persona o nota. Vacío si la plataforma no lo informa. */
  name: string;
  /** Cargado a mano en el panel: se puede borrar. */
  blockId?: number;
  /** Reserva señada en la web. */
  reservation?: { id: string; phone: string; guests: number; pending: boolean; test: boolean };
}

export interface CalendarHouse {
  slug: string;
  name: string;
  active: boolean;
  currency: 'USD' | 'ARS';
  seasons: SeasonRate[];
  events: CalendarEvent[];
  /** Calendarios que no se pudieron leer. */
  failed: string[];
}

export interface CalendarData {
  today: string;
  houses: CalendarHouse[];
}

export async function getCalendarData(): Promise<CalendarData> {
  const properties = await getProperties({ includeHidden: true });
  const houses = await Promise.all(
    properties.map(async (p): Promise<CalendarHouse> => {
      const { ranges, failed } = await getPropertyAvailability(p);
      return {
        slug: p.slug,
        name: p.name,
        active: p.active,
        currency: p.pricing.currency,
        seasons: p.pricing.seasons,
        failed,
        events: ranges
          .map((r): CalendarEvent => ({
            key: `${r.source}-${r.reservation?.id ?? r.id ?? `${r.start}-${r.end}`}`,
            source: r.source,
            start: r.start,
            end: r.end,
            name: r.reservation?.name ?? r.note ?? '',
            blockId: r.id,
            reservation: r.reservation && {
              id: r.reservation.id,
              phone: r.reservation.phone,
              guests: r.reservation.guests,
              pending: Boolean(r.pending),
              test: Boolean(r.test),
            },
          }))
          .sort((a, b) => a.start.localeCompare(b.start)),
      };
    }),
  );
  return { today: todayArgentina(), houses };
}
