// Calendario del panel: se toca el ingreso, después la salida, y abajo aparece el botón para guardar.
// Tocar algo cargado a mano ofrece borrarlo.
import { diffNights, formatDisplayDate, rangeHasConflict } from '../../lib/date';

const bar = document.querySelector<HTMLElement>('#day-bar');

if (bar) {
  const el = <T extends HTMLElement>(id: string) => document.querySelector<T>(`#${id}`)!;
  const addForm = el<HTMLFormElement>('bar-add');
  const deleteForm = el<HTMLFormElement>('bar-delete');
  const field = (form: HTMLFormElement, name: string) => form.elements.namedItem(name) as HTMLInputElement;

  let house: HTMLElement | null = null;
  let start: string | null = null;
  let end: string | null = null;

  function paint() {
    document.querySelectorAll<HTMLElement>('.day').forEach((day) => {
      const iso = day.dataset.day!;
      const mine = house !== null && house.contains(day);
      const edge = mine && (iso === start || iso === end);
      day.classList.toggle('picked', edge);
      day.classList.toggle('between', mine && !edge && start !== null && end !== null && iso > start && iso < end);
    });
  }

  function show(text: string, form: HTMLFormElement | null = null) {
    el('bar-house').textContent = house?.dataset.name ?? '';
    el('bar-text').textContent = text;
    addForm.hidden = form !== addForm;
    deleteForm.hidden = form !== deleteForm;
    bar!.hidden = false;
    paint();
  }

  function clear() {
    house = start = end = null;
    bar!.hidden = true;
    paint();
  }

  function begin(section: HTMLElement, iso: string) {
    house = section;
    start = iso;
    end = null;
    show(`Ingreso ${formatDisplayDate(iso)}. Ahora tocá el día de salida.`);
  }

  function pick(day: HTMLElement) {
    const section = day.closest<HTMLElement>('[data-house]')!;
    const iso = day.dataset.day!;
    const taken = 'taken' in day.dataset;

    // Segundo toque: la salida. Puede caer en un día ocupado si ese día entra otra reserva.
    if (house === section && start && !end && iso > start) {
      if (rangeHasConflict(start, iso, JSON.parse(section.dataset.busy ?? '[]'))) {
        show(`Ingreso ${formatDisplayDate(start)}. En el medio hay noches ocupadas: tocá una salida anterior.`);
        return;
      }
      end = iso;
      const nights = diffNights(start, end);
      field(addForm, 'property').value = section.dataset.house!;
      field(addForm, 'start').value = start;
      field(addForm, 'end').value = end;
      show(`${formatDisplayDate(start)} → ${formatDisplayDate(end)} · ${nights} noche${nights === 1 ? '' : 's'}`, addForm);
      return;
    }

    if (!taken) return begin(section, iso);

    clear();
    house = section;
    if (day.dataset.block) {
      field(deleteForm, 'property').value = section.dataset.house!;
      field(deleteForm, 'id').value = day.dataset.block;
      show(day.dataset.blockLabel ?? '', deleteForm);
    } else {
      show(`${day.getAttribute('aria-label')}. Se maneja desde donde se hizo la reserva.`);
    }
  }

  document.querySelectorAll<HTMLElement>('.day').forEach((day) => day.addEventListener('click', () => pick(day)));
  el('bar-close').addEventListener('click', clear);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') clear();
  });
  deleteForm.addEventListener('submit', (event) => {
    if (!confirm('¿Borrar y liberar estas fechas?')) event.preventDefault();
  });
}
