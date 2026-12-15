import type { Selection } from './model';

interface SelectionFrameProps {
  selection: Selection;
  /** Días de la semana que se está dibujando. */
  days: string[];
}

/** Marco azul de las noches elegidas, con un agarre en cada punta para estirarlas o achicarlas. */
export default function SelectionFrame({ selection, days }: SelectionFrameProps) {
  const first = days.findIndex((d) => d >= selection.from && d <= selection.to);
  if (first === -1) return null;
  const last = days.findLastIndex((d) => d <= selection.to);
  const starts = days[first] === selection.from;
  const ends = days[last] === selection.to;
  const left = (first / days.length) * 100;
  const right = ((last + 1) / days.length) * 100;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20">
      <div
        className={`absolute inset-y-0 -top-px border-y-2 border-blue-900 ${starts ? 'border-l-2' : ''} ${ends ? 'border-r-2' : ''}`}
        style={{ left: `${left}%`, width: `${right - left}%` }}
      />
      {starts && <Grip side="from" left={`max(13px, ${left}%)`} />}
      {ends && <Grip side="to" left={`min(100% - 14px, ${right}%)`} />}
    </div>
  );
}

function Grip({ side, left }: { side: 'from' | 'to'; left: string }) {
  return (
    <span
      data-grip={side}
      className="pointer-events-auto absolute top-1/2 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center gap-0.5 rounded-full bg-blue-900 after:absolute after:-inset-2 after:rounded-full"
      style={{ left }}
    >
      {[0, 1, 2].map((i) => (
        <span key={i} className="h-2.5 w-px bg-white" />
      ))}
    </span>
  );
}
