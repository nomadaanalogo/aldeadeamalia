import { SOURCES } from '../sources';
import type { Segment } from './model';

const BAR_HEIGHT = 22;
/** Alto de cada renglón de barras, con su separación. */
export const BAR_STEP = BAR_HEIGHT + 3;

interface BarsProps {
  segments: Segment[];
  /** Días de la fila: las barras se ubican en proporción. */
  columns: number;
  top: number;
  /** En la vista deslizable, el nombre queda a la vista mientras se ve la barra. */
  followScroll?: boolean;
}

/** Barras de reserva encima de los días. No reciben el mouse: el toque va al día de abajo. */
export default function Bars({ segments, columns, top, followScroll }: BarsProps) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10">
      {segments.map(({ event, at, span, starts, ends, lane }) => (
        <div
          key={event.key}
          className={`absolute flex items-center overflow-clip px-1.5 text-xs font-medium sm:px-2 ${SOURCES[event.source].bar} ${starts ? 'rounded-l-md' : ''} ${ends ? 'rounded-r-md' : ''} ${event.reservation?.pending ? 'opacity-60' : ''}`}
          style={{
            left: `calc(${(at / columns) * 100}% + ${starts ? 3 : 0}px)`,
            width: `calc(${(span / columns) * 100}% - ${(starts ? 3 : 0) + (ends ? 4 : 0)}px)`,
            top: top + lane * BAR_STEP,
            height: BAR_HEIGHT,
          }}
        >
          <span className={`truncate ${followScroll ? 'sticky left-26 sm:left-34' : ''}`}>{event.name || SOURCES[event.source].label}</span>
        </div>
      ))}
    </div>
  );
}
