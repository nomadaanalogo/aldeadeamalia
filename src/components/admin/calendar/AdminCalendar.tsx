import { useCallback, useEffect, useState } from 'react';
import type { CalendarData, CalendarHouse } from '../../../lib/admin-calendar';
import { addDaysISO, diffNights, monthLabel } from '../../../lib/date';
import type { BusySource } from '../../../lib/types';
import { SOURCES } from '../sources';
import { eventsIn, monthAt, MONTHS_AHEAD, offsetOf, plural, shortDate, type Selection } from './model';
import MonthView from './MonthView';
import Panel, { type Save } from './Panel';
import Summary from './Summary';
import { useDragSelect } from './use-drag-select';

const VIEW_KEY = 'panel:vista';
const ALL = 'todas';

/** Calendario del panel: se eligen noches arrastrando (o tocando la primera y la última) y se editan al costado. */
export default function AdminCalendar({ initial }: { initial: CalendarData }) {
  const [data, setData] = useState(initial);
  // Una casa (por su slug) o todas juntas.
  const [view, setView] = useState(initial.houses[0]?.slug ?? ALL);
  const [offset, setOffset] = useState(0);
  const [selection, setSelection] = useState<Selection | null>(null);
  // En el celular el panel tapa el calendario: arranca chico y se abre con "Editar".
  const [expanded, setExpanded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const drag = useDragSelect(selection, setSelection);

  const { today, houses } = data;
  const { year, month } = monthAt(today, offset);
  const single = houses.find((h) => h.slug === view);
  const selectedHouse = houses.find((h) => h.slug === selection?.house);

  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved && (saved === ALL || initial.houses.some((h) => h.slug === saved))) setView(saved);
  }, [initial]);

  useEffect(() => {
    if (!notice?.ok) return;
    const timer = setTimeout(() => setNotice(null), 5000);
    return () => clearTimeout(timer);
  }, [notice]);

  const close = useCallback(() => {
    setSelection(null);
    setExpanded(false);
    setNotice(null);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);

  function changeView(next: string) {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
    if (next !== ALL && selection?.house !== next) close();
  }

  function tap(slug: string, iso: string) {
    if (drag.justDragged()) return;
    const taken = eventsIn(houses.find((h) => h.slug === slug)!, iso, iso).length > 0;
    setNotice(null);
    if (selection?.open && selection.house === slug && !taken) {
      if (selection.from === iso) return close();
      const [from, to] = [selection.from, iso].sort();
      setSelection({ house: slug, from, to, open: false });
      return;
    }
    setSelection({ house: slug, from: iso, to: iso, open: !taken });
    setExpanded(taken);
  }

  const save: Save = async (body, done) => {
    setSaving(true);
    setNotice(null);
    let error = 'No se pudo guardar. Revisá tu internet y probá de nuevo.';
    try {
      const response = await fetch('/api/admin/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = (await response.json()) as CalendarData | { error: string };
      if ('houses' in result) {
        setData(result);
        setNotice({ text: done, ok: true });
        setExpanded(false);
        return;
      }
      error = result.error;
    } catch (e) {
      console.error(e);
    } finally {
      setSaving(false);
    }
    setNotice({ text: error, ok: false });
  };

  function goTo(house: CalendarHouse, iso: string) {
    if (view !== ALL) setView(house.slug);
    setOffset(offsetOf(today, iso));
  }

  const failed = houses.filter((h) => h.failed.length > 0);
  const tabClass = (on: boolean) =>
    `whitespace-nowrap rounded-lg px-3 py-2 text-sm ${on ? 'bg-white font-semibold shadow-sm' : 'text-stone-600 hover:text-stone-900'}`;
  const arrowClass =
    'flex h-10 w-10 items-center justify-center rounded-lg bg-white text-lg ring-1 ring-inset ring-stone-300 hover:bg-stone-100 disabled:opacity-40';

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-8">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="flex items-center gap-2">
            <button type="button" aria-label="Mes anterior" disabled={offset === 0} onClick={() => setOffset(offset - 1)} className={arrowClass}>
              ‹
            </button>
            <select
              aria-label="Mes"
              value={offset}
              onChange={(e) => setOffset(Number(e.target.value))}
              className="h-10 rounded-lg bg-white px-3 text-base font-semibold capitalize ring-1 ring-inset ring-stone-300"
            >
              {Array.from({ length: MONTHS_AHEAD }, (_, i) => {
                const m = monthAt(today, i);
                return <option key={i} value={i}>{monthLabel(m.year, m.month)}</option>;
              })}
            </select>
            <button type="button" aria-label="Mes siguiente" disabled={offset === MONTHS_AHEAD - 1} onClick={() => setOffset(offset + 1)} className={arrowClass}>
              ›
            </button>
            {offset > 0 && (
              <button type="button" onClick={() => setOffset(0)} className="px-2 py-2 text-sm underline underline-offset-2">
                Hoy
              </button>
            )}
          </div>
          <div className="flex max-w-full gap-1 overflow-x-auto rounded-xl bg-stone-200/70 p-1" role="group" aria-label="Qué casa ver">
            {houses.map((h) => (
              <button key={h.slug} type="button" aria-pressed={view === h.slug} onClick={() => changeView(h.slug)} className={tabClass(view === h.slug)}>
                {h.name}
              </button>
            ))}
            {houses.length > 1 && (
              <button type="button" aria-pressed={view === ALL} onClick={() => changeView(ALL)} className={tabClass(view === ALL)}>
                Todas
              </button>
            )}
          </div>
        </div>

        {failed.map((h) => (
          <p key={h.slug} className="mt-4 rounded-lg bg-amber-100 px-4 py-3 text-sm text-amber-900">
            No pudimos leer {h.failed.map((f) => (f === 'db' ? 'la base' : SOURCES[f as BusySource].label)).join(' y ')} en {h.name}. Puede haber fechas
            ocupadas que no se ven acá.
          </p>
        ))}

        <div className="mt-4" onPointerDown={drag.start}>
          {single ? (
            <MonthView house={single} year={year} month={month} today={today} selection={selection} onTap={tap} />
          ) : (
            // Una al lado de la otra si entran; si no, una debajo de la otra.
            <div className="@container">
              <div className="grid gap-x-4 gap-y-6 @xl:grid-cols-2">
                {houses.map((h) => (
                  <section key={h.slug} className="min-w-0">
                    <h2 className="mb-2 text-sm font-semibold">{h.name}</h2>
                    <MonthView house={h} year={year} month={month} today={today} selection={selection} onTap={tap} compact />
                  </section>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-stone-600">
          {Object.entries(SOURCES).map(([id, s]) => (
            <span key={id} className="flex items-center gap-2">
              <span className={`h-3 w-3 rounded-sm ${s.bar}`} />
              {s.label}
            </span>
          ))}
          <span>En cada día, el precio por noche</span>
        </div>
      </div>

      {/* En la compu es una columna fija. En el celular, con algo elegido, es una hoja que sube desde abajo. */}
      <aside
        className={
          selection
            ? `fixed inset-x-0 bottom-0 z-40 max-h-[80dvh] overflow-y-auto rounded-t-2xl bg-white p-5 shadow-[0_-8px_30px_rgba(0,0,0,0.18)] lg:static lg:z-auto lg:max-h-none lg:self-start lg:rounded-2xl lg:border lg:border-stone-200 lg:shadow-none`
            : 'mt-8 lg:mt-0 lg:self-start lg:rounded-2xl lg:border lg:border-stone-200 lg:bg-white lg:p-5'
        }
      >
        {selection && selectedHouse ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0" aria-live="polite">
                <h2 className="font-semibold">{selectedHouse.name}</h2>
                <p className="text-sm text-stone-600">
                  {shortDate(selection.from, today)} a {shortDate(addDaysISO(selection.to, 1), today)},{' '}
                  {plural(diffNights(selection.from, selection.to) + 1, 'noche')}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {!expanded && (
                  <button type="button" onClick={() => setExpanded(true)} className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white lg:hidden">
                    Editar
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Cerrar"
                  onClick={close}
                  className="flex h-9 w-9 items-center justify-center rounded-lg text-xl leading-none text-stone-600 hover:bg-stone-100"
                >
                  ×
                </button>
              </div>
            </div>
            {selection.open && <p className="mt-2 text-sm text-sky-800">Para elegir más noches, tocá otro día o arrastrá los círculos azules.</p>}
            {notice && (
              <p role="status" className={`mt-3 rounded-lg px-3 py-2 text-sm ${notice.ok ? 'bg-emerald-100 text-emerald-900' : 'bg-red-100 text-red-900'}`}>
                {notice.text}
              </p>
            )}
            <div className={`mt-5 ${expanded ? '' : 'hidden lg:block'}`}>
              <Panel data={data} house={selectedHouse} selection={selection} saving={saving} onSelect={setSelection} save={save} />
            </div>
          </>
        ) : (
          <>
            <p className="mb-6 rounded-lg bg-sky-100 px-3 py-2.5 text-sm text-sky-950">
              Arrastrá sobre los días, o tocá el primero y el último, para cambiar precios, cerrar fechas o cargar una reserva.
            </p>
            <Summary
              data={data}
              onGo={goTo}
              onOpen={(house, event) => {
                const from = event.start < today ? today : event.start;
                goTo(house, from);
                setNotice(null);
                setSelection({ house: house.slug, from, to: addDaysISO(event.end, -1), open: false });
                setExpanded(true);
              }}
            />
          </>
        )}
      </aside>
    </div>
  );
}
