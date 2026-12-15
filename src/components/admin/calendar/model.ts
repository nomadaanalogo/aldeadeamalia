import type { CalendarEvent, CalendarHouse } from '../../../lib/admin-calendar';
import { addDaysISO } from '../../../lib/date';

/** Noches elegidas en una casa: de `from` a `to`, las dos incluidas. */
export interface Selection {
  house: string;
  from: string;
  to: string;
  /** Se tocó un solo día: el próximo toque completa el rango. */
  open: boolean;
}

/** Hasta dónde se puede navegar. */
export const MONTHS_AHEAD = 18;

export function monthAt(today: string, offset: number): { year: number; month: number; first: string } {
  const [y, m] = today.split('-').map(Number);
  const index = y * 12 + (m - 1) + offset;
  const year = Math.floor(index / 12);
  const month = index % 12;
  return { year, month, first: `${year}-${String(month + 1).padStart(2, '0')}-01` };
}

/** Cuántos meses hay entre hoy y una fecha, dentro de lo navegable. */
export function offsetOf(today: string, iso: string): number {
  const [y1, m1] = today.split('-').map(Number);
  const [y2, m2] = iso.split('-').map(Number);
  return Math.min(MONTHS_AHEAD - 1, Math.max(0, (y2 - y1) * 12 + (m2 - m1)));
}

export function daysBetween(from: string, to: string): string[] {
  const days: string[] = [];
  for (let d = from; d <= to; d = addDaysISO(d, 1)) days.push(d);
  return days;
}

export const eventsIn = (house: CalendarHouse, from: string, to: string): CalendarEvent[] =>
  house.events.filter((e) => e.start <= to && e.end > from);

/** Precio de cada noche, para buscar rápido al dibujar. */
export function priceMap(house: CalendarHouse): Map<string, number> {
  const prices = new Map<string, number>();
  for (const s of house.seasons) for (const d of daysBetween(s.start, s.end)) prices.set(d, s.pricePerNight);
  return prices;
}

export interface Segment {
  event: CalendarEvent;
  /** Posición del primer día visible y cuántos días ocupa. */
  at: number;
  span: number;
  starts: boolean;
  ends: boolean;
  /** Renglón: las reservas encimadas van una debajo de otra. */
  lane: number;
}

/** Tramos de reserva que se ven en una fila de días seguidos. */
export function segmentsFor(events: CalendarEvent[], days: string[]): Segment[] {
  const first = days[0];
  const last = days[days.length - 1];
  const laneEnds: number[] = [];
  return events
    .filter((e) => e.start <= last && e.end > first)
    .map((event) => {
      const at = Math.max(0, days.indexOf(event.start));
      const exit = days.indexOf(event.end);
      const until = exit === -1 ? days.length : exit;
      let lane = laneEnds.findIndex((end) => end <= at);
      if (lane === -1) lane = laneEnds.length;
      laneEnds[lane] = until;
      return { event, at, span: until - at, starts: event.start >= first, ends: exit !== -1, lane };
    });
}

const WEEKDAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MONTHS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** "vie 10 abr", con el año si no es el actual. */
export function shortDate(iso: string, today: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${d} ${MONTHS[m - 1]}${today.startsWith(String(y)) ? '' : ` ${y}`}`;
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
