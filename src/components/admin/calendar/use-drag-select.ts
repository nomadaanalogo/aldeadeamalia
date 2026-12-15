import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Selection } from './model';

/**
 * Elegir noches arrastrando, siempre dentro de una misma casa. Se puede arrastrar desde un día (selección nueva)
 * o desde un agarre del marco (mueve esa punta y deja fija la otra). Un toque sin mover lo maneja el clic del día;
 * si el dedo termina desplazando la pantalla, el navegador cancela el gesto y vuelve lo que estaba elegido.
 */
export function useDragSelect(selection: Selection | null, onChange: (s: Selection | null) => void) {
  const current = useRef<{ house: string; day: string; before: Selection | null; moved: boolean; shift: number } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    function move(e: PointerEvent) {
      const drag = current.current;
      if (!drag) return;
      // Los agarres pueden quedar encima de un día: se busca el día que hay debajo.
      const cell = document
        .elementsFromPoint(e.clientX + drag.shift, e.clientY)
        .map((el) => el.closest<HTMLElement>('[data-day]'))
        .find((el) => el !== null);
      const day = cell?.dataset.day;
      if (!day || cell.dataset.house !== drag.house || (!drag.moved && day === drag.day)) return;
      drag.moved = true;
      onChange({ house: drag.house, from: day < drag.day ? day : drag.day, to: day > drag.day ? day : drag.day, open: false });
    }
    function end() {
      dragged.current = current.current?.moved ?? false;
      current.current = null;
      // El clic que sigue a este gesto llega enseguida; después ya no hay nada que ignorar.
      setTimeout(() => (dragged.current = false));
    }
    function cancel() {
      if (current.current?.moved) onChange(current.current.before);
      current.current = null;
    }
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', cancel);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', cancel);
    };
  }, [onChange]);

  return {
    start(e: ReactPointerEvent) {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      const grip = target.closest<HTMLElement>('[data-grip]');
      if (grip && selection) {
        // El agarre está en el borde entre dos días: se mira medio día hacia adentro para saber cuál es la punta.
        const halfDay = grip.parentElement!.clientWidth / 14;
        const fromSide = grip.dataset.grip === 'from';
        current.current = {
          house: selection.house,
          day: fromSide ? selection.to : selection.from,
          before: selection,
          moved: true,
          shift: fromSide ? halfDay : -halfDay,
        };
        return;
      }
      const cell = target.closest<HTMLElement>('[data-day]');
      if (!cell) return;
      current.current = { house: cell.dataset.house!, day: cell.dataset.day!, before: selection, moved: false, shift: 0 };
    },
    /** true si el clic que acaba de llegar es el final de un arrastre, no un toque. */
    justDragged: () => dragged.current,
  };
}
