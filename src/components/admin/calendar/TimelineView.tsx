import { useEffect, useMemo, useRef } from 'react';
import type { CalendarHouse } from '../../../lib/admin-calendar';
import { addDaysISO, diffNights, monthLabel, weekdayOf } from '../../../lib/date';
import Bars, { BAR_STEP } from './Bars';
import DayCell from './DayCell';
import { daysBetween, monthAt, MONTHS_AHEAD, offsetOf, priceMap, segmentsFor, type Selection } from './model';

const DAY_WIDTH = 52;
const INITIALS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];

interface TimelineViewProps {
  houses: CalendarHouse[];
  offset: number;
  today: string;
  selection: Selection | null;
  onTap: (house: string, iso: string) => void;
  /** Avisa qué mes se está viendo al deslizar. */
  onOffset: (offset: number) => void;
}

/** Todas las casas juntas, una por renglón, con los días hacia la derecha. */
export default function TimelineView({ houses, offset, today, selection, onTap, onOffset }: TimelineViewProps) {
  const scroller = useRef<HTMLDivElement>(null);
  const shown = useRef(-1);
  const days = useMemo(() => daysBetween(today, addDaysISO(monthAt(today, MONTHS_AHEAD).first, -1)), [today]);
  const prices = useMemo(() => houses.map(priceMap), [houses]);
  const rows = useMemo(() => houses.map((h) => segmentsFor(h.events, days)), [houses, days]);
  const months = Array.from({ length: MONTHS_AHEAD }, (_, i) => {
    const { year, month, first } = monthAt(today, i);
    const start = i === 0 ? today : first;
    return { start, label: monthLabel(year, month), count: diffNights(start, monthAt(today, i + 1).first) };
  });

  // Cambió el mes desde las flechas o la lista: se desliza hasta ahí. Si cambió por deslizar, ya está en su lugar.
  useEffect(() => {
    if (shown.current === offset || !scroller.current) return;
    shown.current = offset;
    scroller.current.scrollLeft = offset === 0 ? 0 : diffNights(today, monthAt(today, offset).first) * DAY_WIDTH;
  }, [offset, today]);

  function handleScroll(element: HTMLDivElement) {
    const day = days[Math.min(days.length - 1, Math.round(element.scrollLeft / DAY_WIDTH))];
    const now = offsetOf(today, day);
    if (now === shown.current) return;
    shown.current = now;
    onOffset(now);
  }

  const width = days.length * DAY_WIDTH;
  const nameClass = 'sticky left-0 z-20 flex w-24 shrink-0 border-r border-stone-200 bg-white px-3 sm:w-32';

  return (
    <div
      ref={scroller}
      onScroll={(e) => handleScroll(e.currentTarget)}
      className="select-none overflow-x-auto overscroll-x-contain rounded-2xl border border-stone-200 bg-white"
    >
      <div className="flex w-max border-b border-stone-200">
        <div className={nameClass} />
        <div style={{ width }}>
          <div className="flex">
            {months.map((m) => (
              <div key={m.start} className="border-r border-stone-200 py-2" style={{ width: m.count * DAY_WIDTH }}>
                <span className="sticky left-24 inline-block whitespace-nowrap px-2 text-sm font-semibold capitalize sm:left-32">{m.label}</span>
              </div>
            ))}
          </div>
          <div className="flex">
            {days.map((d) => {
              const weekday = weekdayOf(d);
              return (
                <div
                  key={d}
                  className={`border-r border-stone-200 pb-1.5 text-center text-xs ${weekday === 0 || weekday === 6 ? 'font-semibold text-stone-900' : 'text-stone-600'}`}
                  style={{ width: DAY_WIDTH }}
                >
                  <span className="block">{INITIALS[weekday]}</span>
                  <span className={`inline-flex h-6 min-w-6 items-center justify-center rounded-full text-sm ${d === today ? 'bg-stone-900 text-white' : ''}`}>
                    {Number(d.slice(8))}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {houses.map((house, i) => {
        const lanes = Math.max(1, ...rows[i].map((s) => s.lane + 1));
        return (
          <div key={house.slug} className="flex w-max">
            <div className={`${nameClass} items-center border-b text-sm font-semibold`}>{house.name}</div>
            <div className="relative grid" style={{ width, gridTemplateColumns: `repeat(${days.length}, ${DAY_WIDTH}px)` }}>
              {days.map((d) => (
                <DayCell
                  key={d}
                  house={house}
                  iso={d}
                  today={today}
                  price={prices[i].get(d)}
                  selection={selection}
                  onTap={onTap}
                  minHeight={48 + lanes * BAR_STEP}
                  className="items-center"
                />
              ))}
              <Bars segments={rows[i]} columns={days.length} top={10} followScroll />
            </div>
          </div>
        );
      })}
    </div>
  );
}
