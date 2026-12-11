import { useEffect, useState } from 'react';
import { addDaysISO, todayISO } from '../../lib/date';
import { emitSearch, readSearchFromURL } from './search';

interface HeroSearchProps {
  maxGuests: number;
}

/** Buscador de fechas de la portada: llegada, salida y huéspedes. */
export default function HeroSearch({ maxGuests }: HeroSearchProps) {
  const today = todayISO();
  const [checkIn, setCheckIn] = useState('');
  const [checkOut, setCheckOut] = useState('');
  const [guests, setGuests] = useState(2);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fromURL = readSearchFromURL();
    if (fromURL) {
      setCheckIn(fromURL.checkIn);
      setCheckOut(fromURL.checkOut);
      setGuests(fromURL.guests);
    }
  }, []);

  function handleCheckIn(value: string) {
    setCheckIn(value);
    setError(null);
    if (value && (!checkOut || checkOut <= value)) setCheckOut(addDaysISO(value, 2));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!checkIn || !checkOut) {
      setError('Elegí la fecha de ingreso y de salida.');
      return;
    }
    if (checkOut <= checkIn) {
      setError('La salida tiene que ser después del ingreso.');
      return;
    }
    setError(null);
    emitSearch({ checkIn, checkOut, guests });
    document.getElementById('resultados')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  const fieldClass =
    'mt-1 block min-h-11 w-full min-w-0 appearance-none rounded-xl border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20';

  return (
    <form
      onSubmit={handleSubmit}
      className="w-full max-w-3xl rounded-3xl text-left lg:mx-auto bg-white/95 p-4 shadow-xl ring-1 ring-black/5 backdrop-blur sm:p-5"
    >
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_1fr_0.8fr_auto] sm:items-end">
        <label className="block min-w-0 text-xs font-medium uppercase tracking-wide text-stone-500">
          Ingreso
          <input
            type="date"
            required
            min={today}
            value={checkIn}
            onChange={(e) => handleCheckIn(e.target.value)}
            className={fieldClass}
          />
        </label>
        <label className="block min-w-0 text-xs font-medium uppercase tracking-wide text-stone-500">
          Salida
          <input
            type="date"
            required
            min={checkIn ? addDaysISO(checkIn, 1) : addDaysISO(today, 1)}
            value={checkOut}
            onChange={(e) => {
              setCheckOut(e.target.value);
              setError(null);
            }}
            className={fieldClass}
          />
        </label>
        <label className="block min-w-0 text-xs font-medium uppercase tracking-wide text-stone-500">
          Huéspedes
          <select value={guests} onChange={(e) => setGuests(Number(e.target.value))} className={fieldClass}>
            {Array.from({ length: maxGuests }, (_, i) => i + 1).map((n) => (
              <option key={n} value={n}>
                {n} {n === 1 ? 'huésped' : 'huéspedes'}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-stone-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-stone-700"
        >
          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          Buscar
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </form>
  );
}
