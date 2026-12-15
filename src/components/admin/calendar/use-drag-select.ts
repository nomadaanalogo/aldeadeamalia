import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { Selection } from './model';

/**
 * Elegir noches arrastrando, siempre dentro de una misma casa. Un toque sin mover lo maneja el clic del día;
 * si el dedo termina desplazando la pantalla, el navegador cancela el gesto y vuelve lo que estaba elegido.
 */
export function useDragSelect(selection: Selection | null, onChange: (s: Selection | null) => void) {
  const current = useRef<{ house: string; day: string; before: Selection | null; moved: boolean } | null>(null);
  const dragged = useRef(false);

  useEffect(() => {
    function move(e: PointerEvent) {
      const drag = current.current;
      if (!drag) return;
      const cell = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-day]');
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
      const cell = (e.target as HTMLElement).closest<HTMLElement>('[data-day]');
      if (e.button !== 0 || !cell) return;
      current.current = { house: cell.dataset.house!, day: cell.dataset.day!, before: selection, moved: false };
    },
    /** true si el clic que acaba de llegar es el final de un arrastre, no un toque. */
    justDragged: () => dragged.current,
  };
}
