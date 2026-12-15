import { useEffect, useState } from 'react';
import { addDaysISO, diffNights, formatDisplayDate, rangeHasConflict, todayISO } from '../../lib/date';
import { AMENITY_ICON_PATHS } from '../../lib/icons';
import { formatPrice, getStayRates } from '../../lib/pricing';
import type { DateRange, Property } from '../../lib/types';
import { formatArsEstimate, useUsdToArs } from './useUsdToArs';
import { usePayments } from './usePayments';
import { emitPickStay, emitSearch, readSearchFromURL, SEARCH_EVENT, type StaySearch } from './search';

interface SearchResultsProps {
  properties: Property[];
  /** Foto de portada ya optimizada por Astro, por slug. */
  coverUrls: Record<string, string>;
}

type BusyBySlug = Record<string, { busy: DateRange[]; warning: string | null }>;

/** Resultados del buscador del hero: las dos casas con su disponibilidad y precio para esas fechas. */
export default function SearchResults({ properties, coverUrls }: SearchResultsProps) {
  const [search, setSearch] = useState<StaySearch | null>(null);
  const [availability, setAvailability] = useState<BusyBySlug | null>(null);

  useEffect(() => {
    const fromURL = readSearchFromURL();
    if (fromURL) setSearch(fromURL);

    function handleSearch(event: Event) {
      setSearch((event as CustomEvent<StaySearch>).detail);
    }
    window.addEventListener(SEARCH_EVENT, handleSearch);
    return () => window.removeEventListener(SEARCH_EVENT, handleSearch);
  }, []);

  // La disponibilidad se baja una sola vez, la primera vez que alguien busca.
  useEffect(() => {
    if (!search || availability) return;
    Promise.all(
      properties.map(async (p) => {
        try {
          const res = await fetch(`/api/availability/${p.slug}`, { cache: 'no-store' });
          const data = await res.json();
          return [p.slug, { busy: data.busy ?? [], warning: data.warning ?? null }] as const;
        } catch {
          return [p.slug, { busy: [], warning: 'No se pudo verificar la disponibilidad en vivo.' }] as const;
        }
      }),
    ).then((entries) => setAvailability(Object.fromEntries(entries)));
  }, [search, availability, properties]);

  if (!search) return null;

  const nights = diffNights(search.checkIn, search.checkOut);
  // Las disponibles primero; si las dos están igual, se respeta el orden de siempre.
  const rank = (p: Property) => {
    const state = getStayState(p, search, nights, availability?.[p.slug] ?? null);
    return state === 'available' ? 0 : state === 'loading' ? 1 : 2;
  };
  const sorted = [...properties].sort((a, b) => rank(a) - rank(b));

  // Si ninguna casa está libre por estar ocupada, ofrecemos fechas cercanas con la misma cantidad de noches.
  const states = properties.map((p) => getStayState(p, search, nights, availability?.[p.slug] ?? null));
  const allBusy = states.every((st) => st !== 'available' && st !== 'loading') && states.includes('busy');
  const alternatives = allBusy && availability ? findAlternatives(properties, availability, search, nights) : [];

  function pickAlternative(alt: StaySearch) {
    emitSearch(alt);
    document.getElementById('resultados')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="mx-auto max-w-6xl px-5 py-14 sm:px-8 sm:py-20">
      <p className="text-sm font-medium uppercase tracking-[0.2em] text-stone-400">Tu búsqueda</p>
      <h2 className="font-display mt-2 text-2xl font-medium text-stone-900 sm:text-3xl">
        {formatDisplayDate(search.checkIn)} → {formatDisplayDate(search.checkOut)}
      </h2>
      <p className="mt-1 text-stone-500">
        {nights} noche{nights === 1 ? '' : 's'} · {search.guests} huésped{search.guests === 1 ? '' : 'es'}
      </p>

      {allBusy && (
        <div className="mt-8 rounded-3xl bg-white p-6 text-center ring-1 ring-stone-200 sm:p-8">
          <p className="font-display text-xl font-medium text-stone-900">Las dos casas están ocupadas en esas fechas</p>
          {alternatives.length > 0 && (
            <>
              <p className="mt-2 text-sm text-stone-500">
                Estas fechas cercanas sí están libres ({nights} noche{nights === 1 ? '' : 's'}):
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                {alternatives.map((alt) => (
                  <button
                    key={alt.checkIn}
                    type="button"
                    onClick={() => pickAlternative(alt)}
                    className="rounded-full bg-sky-50 px-4 py-2 text-sm font-medium text-sky-800 ring-1 ring-inset ring-sky-200 transition hover:bg-sky-100"
                  >
                    {formatDisplayDate(alt.checkIn)} → {formatDisplayDate(alt.checkOut)}
                  </button>
                ))}
              </div>
            </>
          )}
          <a
            href="#reservar"
            className="mt-6 inline-flex items-center justify-center gap-2 rounded-full bg-stone-900 px-6 py-3 text-sm font-semibold text-white transition hover:bg-stone-700"
          >
            <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2" />
              <path d="M16 2v4M8 2v4M3 10h18" />
            </svg>
            Ver fechas disponibles
          </a>
        </div>
      )}

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {sorted.map((p) => (
          <ResultCard
            key={p.slug}
            property={p}
            search={search}
            nights={nights}
            coverUrl={coverUrls[p.slug]}
            availability={availability?.[p.slug] ?? null}
          />
        ))}
      </div>
    </div>
  );
}

/** Hasta 3 fechas cercanas (primero hacia adelante) con la misma duración en las que alguna casa está libre. */
function findAlternatives(
  properties: Property[],
  availability: BusyBySlug,
  search: StaySearch,
  nights: number,
): StaySearch[] {
  const today = todayISO();
  const found: StaySearch[] = [];
  for (let d = 1; d <= 90 && found.length < 3; d++) {
    for (const offset of [d, -d]) {
      const checkIn = addDaysISO(search.checkIn, offset);
      if (checkIn < today || found.length >= 3) continue;
      const candidate = { checkIn, checkOut: addDaysISO(checkIn, nights), guests: search.guests };
      const free = properties.some(
        (p) => getStayState(p, candidate, nights, availability[p.slug] ?? null) === 'available',
      );
      if (free) found.push(candidate);
    }
  }
  return found.sort((a, b) => (a.checkIn < b.checkIn ? -1 : 1));
}

type StayState = 'loading' | 'busy' | 'tooMany' | 'tooShort' | 'available';

function getStayState(
  p: Property,
  search: StaySearch,
  nights: number,
  availability: { busy: DateRange[] } | null,
): StayState {
  if (availability === null) return 'loading';
  if (rangeHasConflict(search.checkIn, search.checkOut, availability.busy)) return 'busy';
  if (search.guests > p.capacity.guests) return 'tooMany';
  if (nights < p.pricing.minNights) return 'tooShort';
  return 'available';
}

interface ResultCardProps {
  property: Property;
  search: StaySearch;
  nights: number;
  coverUrl?: string;
  availability: { busy: DateRange[]; warning: string | null } | null;
}

function ResultCard({ property: p, search, nights, coverUrl, availability }: ResultCardProps) {
  const state = getStayState(p, search, nights, availability);
  const usdToArs = useUsdToArs();
  const { enabled: paymentsEnabled } = usePayments();
  const loading = state === 'loading';
  const available = state === 'available';
  const rates = getStayRates(search.checkIn, search.checkOut, p.pricing.seasons);
  const total = rates ? rates.reduce((sum, r) => sum + r, 0) : null;

  const status = {
    loading: { label: 'Consultando…', tone: 'bg-stone-100 text-stone-500' },
    busy: { label: 'Ocupada en esas fechas', tone: 'bg-red-50 text-red-700' },
    tooMany: { label: `Máximo ${p.capacity.guests} huéspedes`, tone: 'bg-amber-50 text-amber-700' },
    tooShort: { label: `Mínimo ${p.pricing.minNights} noches`, tone: 'bg-amber-50 text-amber-700' },
    available: { label: 'Disponible', tone: 'bg-emerald-50 text-emerald-700' },
  }[state];

  const lines = [
    `Hola! Quiero reservar *${p.name}* en La Aldea de Amalia.`,
    `📅 Check-in: ${formatDisplayDate(search.checkIn)}`,
    `📅 Check-out: ${formatDisplayDate(search.checkOut)}`,
    `🌙 ${nights} noche${nights === 1 ? '' : 's'}`,
    `👥 ${search.guests} huésped${search.guests === 1 ? '' : 'es'}`,
  ];
  if (total !== null) lines.push(`💰 Total estimado: ${formatPrice(total, p.pricing.currency)}`);
  lines.push('', '¿Está disponible?');
  const whatsappHref = `https://wa.me/${p.whatsappNumber}?text=${encodeURIComponent(lines.join('\n'))}`;

  return (
    <article
      className={[
        'overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-stone-200 transition',
        !loading && !available ? 'opacity-75' : '',
      ].join(' ')}
    >
      {coverUrl && <img src={coverUrl} alt={p.name} className="aspect-16/10 w-full object-cover" loading="lazy" />}
      <div className="p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-2xl font-medium text-stone-900">{p.name}</h3>
            <p className="text-sm text-stone-500">{p.tagline}</p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${status.tone}`}>{status.label}</span>
        </div>

        <p className="mt-4 text-sm text-stone-600">
          {p.capacity.guests} huéspedes · {p.capacity.bedrooms} dormitorios · {p.capacity.beds} camas ·{' '}
          {p.capacity.bathrooms} baño{p.capacity.bathrooms === 1 ? '' : 's'}
        </p>

        <ul className="mt-4 flex flex-wrap gap-2">
          {p.amenities.map((a) => (
            <li
              key={a.icon}
              className="flex items-center gap-1.5 rounded-full bg-stone-50 px-3 py-1 text-xs text-stone-600 ring-1 ring-inset ring-stone-200"
            >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" className="h-3.5 w-3.5 text-sky-600" aria-hidden="true">
                <path d={AMENITY_ICON_PATHS[a.icon]} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {a.label}
            </li>
          ))}
        </ul>

        <div className="mt-5 flex items-end justify-between gap-4 border-t border-stone-100 pt-5">
          <div>
            {total !== null ? (
              <>
                <p className="text-2xl font-semibold text-stone-900">{formatPrice(total, p.pricing.currency)}</p>
                {usdToArs && p.pricing.currency === 'USD' && (
                  <p className="text-sm font-medium text-stone-600">
                    {formatArsEstimate(total, usdToArs)} <span className="text-xs font-normal text-stone-400">(dólar oficial)</span>
                  </p>
                )}
                <p className="text-xs text-stone-500">
                  total estimado por {nights} noche{nights === 1 ? '' : 's'}
                </p>
              </>
            ) : (
              <p className="text-sm text-stone-500">Tarifa a consultar por WhatsApp</p>
            )}
          </div>
          <a href={`#${p.slug}`} className="text-sm font-medium text-sky-700 underline underline-offset-2">
            Ver fotos
          </a>
        </div>

        {available && paymentsEnabled && total !== null ? (
          <button
            type="button"
            onClick={() => {
              emitPickStay({ ...search, slug: p.slug });
              document.getElementById('reservar')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }}
            className="mt-5 w-full rounded-full bg-stone-900 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-stone-700"
          >
            Reservar
          </button>
        ) : available ? (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 flex w-full items-center justify-center rounded-full bg-[#25D366] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:brightness-95"
          >
            Reservar por WhatsApp
          </a>
        ) : (
          <button
            type="button"
            disabled
            className="mt-5 w-full cursor-not-allowed rounded-full bg-stone-200 px-6 py-3.5 text-sm font-semibold text-stone-500"
          >
            {loading ? 'Consultando disponibilidad…' : 'No disponible para esta búsqueda'}
          </button>
        )}
        {availability?.warning && <p className="mt-3 text-center text-xs text-amber-700">{availability.warning}</p>}
      </div>
    </article>
  );
}
