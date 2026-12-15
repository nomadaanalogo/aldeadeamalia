import type { CalendarHouse } from '../../../lib/admin-calendar';
import { formatPrice } from '../../../lib/pricing';
import { SOURCES } from '../sources';
import { eventsIn, shortDate, type Selection } from './model';

interface DayCellProps {
  house: CalendarHouse;
  iso: string;
  today: string;
  price: number | undefined;
  selection: Selection | null;
  onTap: (house: string, iso: string) => void;
  minHeight: number;
  /** Día de otro mes que completa la semana. */
  faded?: boolean;
  /** Más chico, para ver varias casas a la vez. */
  compact?: boolean;
}

export default function DayCell({ house, iso, today, price, selection, onTap, minHeight, faded, compact }: DayCellProps) {
  const past = iso < today;
  const selected = selection?.house === house.slug && iso >= selection.from && iso <= selection.to;
  const events = eventsIn(house, iso, iso);
  const state = events.length > 0 ? events.map((e) => `${SOURCES[e.source].label} ${e.name}`.trim()).join(', ') : 'libre';
  const priceText = price === undefined ? 'sin precio' : formatPrice(price, house.currency);

  return (
    <button
      type="button"
      disabled={past}
      data-day={past ? undefined : iso}
      data-house={house.slug}
      aria-pressed={selected}
      aria-label={`${house.name}, ${shortDate(iso, today)}: ${state}, ${priceText}`}
      onClick={() => onTap(house.slug, iso)}
      className={`flex flex-col justify-between border-b border-r border-stone-200 p-1.5 text-left -outline-offset-2 focus-visible:outline-2 focus-visible:outline-stone-900 ${compact ? '' : 'sm:p-2'} ${
        selected ? 'bg-sky-100' : past ? 'bg-stone-50' : 'bg-white hover:bg-stone-100'
      } ${past ? 'cursor-default' : 'cursor-pointer'}`}
      style={{ minHeight }}
    >
      <span
        className={`flex h-6 min-w-6 items-center justify-center self-start rounded-full text-sm ${
          iso === today ? 'bg-stone-900 px-1 font-semibold text-white' : past || faded ? 'text-stone-500' : 'font-semibold text-stone-900'
        }`}
      >
        {Number(iso.slice(8))}
      </span>
      {!past && (
        <span className={`mt-auto text-xs tabular-nums ${price === undefined ? 'text-amber-700' : events.length > 0 || faded ? 'text-stone-500' : 'text-stone-800'}`}>
          {price === undefined ? '—' : price.toLocaleString('es-AR')}
        </span>
      )}
    </button>
  );
}
