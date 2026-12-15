import type { CalendarData, CalendarEvent, CalendarHouse } from '../../../lib/admin-calendar';
import { addDaysISO, diffNights } from '../../../lib/date';
import { SOURCES } from '../sources';
import { plural, priceMap, shortDate } from './model';

interface SummaryProps {
  data: CalendarData;
  onOpen: (house: CalendarHouse, event: CalendarEvent) => void;
  onGo: (house: CalendarHouse, iso: string) => void;
}

/** Lo que se ve cuando no hay nada elegido: quién llega y hasta cuándo hay precios. */
export default function Summary({ data, onOpen, onGo }: SummaryProps) {
  const { today, houses } = data;
  const next = houses
    .flatMap((house) => house.events.filter((e) => e.end > today && !e.reservation?.pending).map((event) => ({ house, event })))
    .sort((a, b) => a.event.start.localeCompare(b.event.start))
    .slice(0, 6);

  return (
    <div className="space-y-6">
      <section>
        <h2 className="text-sm font-semibold">Próximas llegadas</h2>
        {next.length === 0 && <p className="mt-2 text-sm text-stone-600">No hay reservas cargadas.</p>}
        <ul className="-mx-2 mt-2">
          {next.map(({ house, event }) => (
            <li key={`${house.slug}-${event.key}`}>
              <button type="button" onClick={() => onOpen(house, event)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-stone-100">
                <span className={`h-3 w-3 shrink-0 rounded-sm ${SOURCES[event.source].bar}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{event.name || SOURCES[event.source].label}</span>
                  <span className="block truncate text-stone-600">{house.name}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block">{event.start <= today ? 'Ocupada hoy' : shortDate(event.start, today)}</span>
                  <span className="block text-stone-600">{plural(diffNights(event.start, event.end), 'noche')}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="text-sm font-semibold">Precios cargados</h2>
        <ul className="mt-2 space-y-2 text-sm">
          {houses.map((house) => {
            const gap = firstGap(house, today);
            const soon = diffNights(today, gap) < 120;
            return (
              <li key={house.slug} className="flex items-baseline justify-between gap-3">
                <span className={soon ? 'text-amber-800' : 'text-stone-600'}>
                  {house.name}: {gap === today ? 'hoy no tiene precio' : `hasta el ${shortDate(addDaysISO(gap, -1), today)}`}
                </span>
                <button type="button" onClick={() => onGo(house, gap)} className="shrink-0 underline underline-offset-2">
                  Cargar más
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** Primera noche sin precio desde hoy. */
function firstGap(house: CalendarHouse, today: string): string {
  const prices = priceMap(house);
  let day = today;
  while (prices.has(day)) day = addDaysISO(day, 1);
  return day;
}
