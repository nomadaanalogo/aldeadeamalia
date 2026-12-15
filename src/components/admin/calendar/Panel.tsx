import { useState, type FormEvent } from 'react';
import type { CalendarData, CalendarEvent, CalendarHouse } from '../../../lib/admin-calendar';
import { addDaysISO, diffNights } from '../../../lib/date';
import { formatPrice } from '../../../lib/pricing';
import type { RateMode } from '../../../lib/properties-repo';
import { SOURCES } from '../sources';
import { daysBetween, eventsIn, plural, priceMap, shortDate, type Selection } from './model';

const inputClass = 'block w-full rounded-lg border border-stone-300 bg-white px-3 py-2.5 text-base text-stone-900 sm:text-sm';
const primaryClass =
  'w-full rounded-lg bg-stone-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-stone-700 disabled:cursor-not-allowed disabled:bg-stone-400';

/** Manda un cambio al servidor y muestra `done` si se guardó. */
export type Save = (body: Record<string, unknown>, done: string) => Promise<void>;

interface PanelProps {
  data: CalendarData;
  house: CalendarHouse;
  selection: Selection;
  saving: boolean;
  onSelect: (selection: Selection) => void;
  save: Save;
}

/** Qué se puede hacer con las noches elegidas. */
export default function Panel({ data, house, selection, saving, onSelect, save }: PanelProps) {
  const { today } = data;
  const { from, to } = selection;
  const exit = addDaysISO(to, 1);
  const nights = diffNights(from, exit);
  const events = eventsIn(house, from, to);

  const setEntry = (v: string) => onSelect({ ...selection, from: v, to: v > to ? v : to, open: false });
  const setExit = (v: string) => onSelect({ ...selection, to: addDaysISO(v, -1), open: false });

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3">
        <DateField key={`from-${from}`} label="Entra" value={from} min={today} onChange={setEntry} />
        <DateField key={`to-${exit}`} label="Sale" value={exit} min={addDaysISO(from, 1)} onChange={setExit} />
      </div>

      {events.map((event) => (
        <EventCard key={event.key} event={event} today={today} saving={saving} save={save} />
      ))}

      {events.length === 0 && (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const note = new FormData(e.currentTarget).get('note');
            void save({ action: 'block', houses: [house.slug], start: from, end: exit, note }, 'Fechas ocupadas.');
          }}
        >
          <label className="block text-sm font-semibold">
            Cargar una reserva o cerrar fechas
            <input name="note" maxLength={200} placeholder="Nombre o motivo (opcional)" className={`${inputClass} mt-2 font-normal`} />
          </label>
          <button disabled={saving} className={primaryClass}>Ocupar {plural(nights, 'noche')}</button>
        </form>
      )}

      <PriceForm key={`${house.slug}-${from}-${to}`} data={data} house={house} from={from} to={to} nights={nights} saving={saving} save={save} />
    </div>
  );
}

function DateField({ label, value, min, onChange }: { label: string; value: string; min: string; onChange: (v: string) => void }) {
  // Mientras se escribe, la fecha pasa por valores a medias: recién se avisa cuando es válida.
  const [text, setText] = useState(value);
  return (
    <label className="text-sm font-medium text-stone-700">
      {label}
      <input
        type="date"
        value={text}
        min={min}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value >= min && e.target.value < '2100') onChange(e.target.value);
        }}
        onBlur={() => setText(value)}
        className={`${inputClass} mt-1`}
      />
    </label>
  );
}

function EventCard({ event, today, saving, save }: { event: CalendarEvent; today: string; saving: boolean; save: Save }) {
  const { reservation } = event;
  const external = event.source === 'booking' || event.source === 'airbnb';
  return (
    <section className="rounded-xl border border-stone-200 p-4 text-sm">
      <p className="flex flex-wrap items-center gap-2">
        <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${SOURCES[event.source].bar}`}>{SOURCES[event.source].label}</span>
        {reservation?.test && <span className="text-xs text-stone-600">Prueba, sin cobro</span>}
      </p>
      {event.name && <p className="mt-2 text-base font-semibold">{event.name}</p>}
      <p className="mt-1 text-stone-600">
        {shortDate(event.start, today)} a {shortDate(event.end, today)}, {plural(diffNights(event.start, event.end), 'noche')}
        {reservation && `, ${plural(reservation.guests, 'huésped', 'huéspedes')}`}
      </p>
      {reservation?.pending && <p className="mt-2 text-stone-600">Si no paga la seña, las fechas se liberan solas.</p>}
      {external && <p className="mt-2 text-stone-600">Los cambios y las cancelaciones se hacen en {SOURCES[event.source].label}.</p>}
      {reservation && !reservation.pending && (
        <div className="mt-3 flex gap-2">
          <a href={`https://wa.me/${reservation.phone}`} target="_blank" rel="noopener noreferrer" className="flex-1 rounded-lg bg-stone-900 px-3 py-2 text-center font-semibold text-white">
            WhatsApp
          </a>
          <a href={`/admin/reservas#r-${reservation.id}`} className="flex-1 rounded-lg px-3 py-2 text-center ring-1 ring-inset ring-stone-300">
            Ver reserva
          </a>
        </div>
      )}
      {event.blockId !== undefined && (
        <button
          type="button"
          disabled={saving}
          onClick={() => {
            if (confirm('¿Borrar y liberar estas fechas?')) void save({ action: 'unblock', id: event.blockId }, 'Fechas liberadas.');
          }}
          className="mt-3 w-full rounded-lg px-3 py-2 font-medium text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50"
        >
          Borrar y liberar fechas
        </button>
      )}
    </section>
  );
}

const MODES: { id: RateMode; label: string; button: string }[] = [
  { id: 'set', label: 'Fijar', button: 'Guardar precio' },
  { id: 'add', label: 'Sumar', button: 'Sumar al precio' },
  { id: 'subtract', label: 'Restar', button: 'Restar del precio' },
  { id: 'clear', label: 'Quitar', button: 'Quitar precio' },
];

// De lunes a domingo (0 = domingo).
const WEEK: [number, string, string][] = [
  [1, 'L', 'lunes'],
  [2, 'M', 'martes'],
  [3, 'M', 'miércoles'],
  [4, 'J', 'jueves'],
  [5, 'V', 'viernes'],
  [6, 'S', 'sábado'],
  [0, 'D', 'domingo'],
];

interface PriceFormProps {
  data: CalendarData;
  house: CalendarHouse;
  from: string;
  to: string;
  nights: number;
  saving: boolean;
  save: Save;
}

function PriceForm({ data, house, from, to, nights, saving, save }: PriceFormProps) {
  const [mode, setMode] = useState<RateMode>('set');
  const [weekdays, setWeekdays] = useState(WEEK.map(([n]) => n));
  const prices = priceMap(house);
  const current = daysBetween(from, to)
    .map((d) => prices.get(d))
    .filter((p) => p !== undefined);
  const low = Math.min(...current);
  const high = Math.max(...current);
  const missing = nights - current.length;
  const others = data.houses.filter((h) => h.slug !== house.slug && h.currency === house.currency);

  function describe(): string {
    if (current.length === 0) return 'Sin precio: en la web dice que consulten.';
    const range = low === high ? formatPrice(low, house.currency) : `entre ${formatPrice(low, house.currency)} y ${formatPrice(high, house.currency)}`;
    return `Ahora ${range}${missing > 0 ? `, y ${plural(missing, 'noche')} sin precio` : ''}.`;
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void save(
      {
        action: 'price',
        houses: [house.slug, ...form.getAll('others').map(String)],
        start: from,
        end: addDaysISO(to, 1),
        mode,
        value: Number(form.get('value')),
        ...(nights >= 7 && { weekdays }),
      },
      'Precios guardados. Ya se ven en la web.',
    );
  }

  return (
    <form onSubmit={submit} className="space-y-3 border-t border-stone-200 pt-5">
      <div>
        <h3 className="text-sm font-semibold">Precio por noche</h3>
        <p className="mt-0.5 text-sm text-stone-600">{describe()}</p>
      </div>
      <div className="grid grid-cols-4 gap-1 rounded-lg bg-stone-100 p-1 text-sm" role="group" aria-label="Qué hacer con el precio">
        {MODES.map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={mode === m.id}
            onClick={() => setMode(m.id)}
            className={`rounded-md py-1.5 ${mode === m.id ? 'bg-white font-medium shadow-sm' : 'text-stone-600 hover:text-stone-900'}`}
          >
            {m.label}
          </button>
        ))}
      </div>
      {mode !== 'clear' && (
        <label className="relative block">
          <span className="sr-only">Monto por noche</span>
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-stone-600">{house.currency === 'USD' ? 'US$' : '$'}</span>
          <input name="value" type="number" inputMode="decimal" min="1" step="any" required className={`${inputClass} pl-12`} />
        </label>
      )}
      {nights >= 7 && (
        <div>
          <p className="text-sm text-stone-600">Solo estos días</p>
          <div className="mt-1.5 grid grid-cols-7 gap-1">
            {WEEK.map(([n, initial, name]) => {
              const on = weekdays.includes(n);
              return (
                <button
                  key={n}
                  type="button"
                  aria-pressed={on}
                  aria-label={name}
                  onClick={() => setWeekdays(on ? weekdays.filter((d) => d !== n) : [...weekdays, n])}
                  className={`rounded-md py-2 text-sm ${on ? 'bg-stone-900 font-medium text-white' : 'text-stone-600 ring-1 ring-inset ring-stone-300'}`}
                >
                  {initial}
                </button>
              );
            })}
          </div>
        </div>
      )}
      {others.map((h) => (
        <label key={h.slug} className="flex items-center gap-2.5 py-1 text-sm">
          <input type="checkbox" name="others" value={h.slug} className="h-4 w-4" />
          También en {h.name}
        </label>
      ))}
      <button disabled={saving || weekdays.length === 0} className={primaryClass}>{MODES.find((m) => m.id === mode)!.button}</button>
    </form>
  );
}
