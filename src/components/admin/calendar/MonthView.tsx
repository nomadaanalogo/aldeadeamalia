import { useMemo } from 'react';
import type { CalendarHouse } from '../../../lib/admin-calendar';
import { buildMonthGrid, weekdayLabels } from '../../../lib/date';
import Bars, { BAR_STEP } from './Bars';
import DayCell from './DayCell';
import SelectionFrame from './SelectionFrame';
import { priceMap, segmentsFor, type Selection } from './model';

interface MonthViewProps {
  house: CalendarHouse;
  year: number;
  month: number;
  today: string;
  selection: Selection | null;
  onTap: (house: string, iso: string) => void;
  /** Más chico, para ver varias casas a la vez. */
  compact?: boolean;
}

/** Un mes entero de una casa. */
export default function MonthView({ house, year, month, today, selection, onTap, compact }: MonthViewProps) {
  const prices = useMemo(() => priceMap(house), [house]);
  const grid = buildMonthGrid(year, month);
  const weeks = Array.from({ length: grid.length / 7 }, (_, i) => grid.slice(i * 7, i * 7 + 7));

  return (
    // touch-pan-y: con el dedo, mover hacia arriba o abajo desplaza la página y hacia los costados elige días.
    <div className="touch-pan-y select-none overflow-hidden rounded-2xl border border-stone-200 bg-white">
      <div className="grid grid-cols-7 border-b border-stone-200 text-xs text-stone-600">
        {weekdayLabels().map((w) => (
          <span key={w} className={`px-1.5 py-2 capitalize ${compact ? '' : 'sm:px-2'}`}>{w}</span>
        ))}
      </div>
      {weeks.map((week) => {
        const segments = segmentsFor(house.events, week.map((d) => d.iso));
        const lanes = Math.max(1, ...segments.map((s) => s.lane + 1));
        return (
          <div key={week[0].iso} className="relative -mr-px grid grid-cols-7">
            {week.map((day) => (
              <DayCell
                key={day.iso}
                house={house}
                iso={day.iso}
                today={today}
                price={prices.get(day.iso)}
                selection={selection}
                onTap={onTap}
                faded={!day.inCurrentMonth}
                compact={compact}
                minHeight={(compact ? 54 : 62) + lanes * BAR_STEP}
              />
            ))}
            <Bars segments={segments} columns={7} top={compact ? 31 : 34} />
            {selection?.house === house.slug && <SelectionFrame selection={selection} days={week.map((d) => d.iso)} />}
          </div>
        );
      })}
    </div>
  );
}
