// Comunicación entre el buscador del hero y la sección de resultados (son dos islas
// de React separadas): el buscador emite este evento y además deja las fechas en la URL
// (?llegada=&salida=&huespedes=) para que el link se pueda compartir.

export const SEARCH_EVENT = 'aldea:search';

export interface StaySearch {
  checkIn: string;
  checkOut: string;
  guests: number;
}

export function readSearchFromURL(): StaySearch | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const checkIn = params.get('llegada');
  const checkOut = params.get('salida');
  const guests = Number(params.get('huespedes') ?? '2');
  if (!checkIn || !checkOut || checkOut <= checkIn) return null;
  return { checkIn, checkOut, guests: Number.isFinite(guests) && guests > 0 ? guests : 2 };
}

export function emitSearch(search: StaySearch) {
  const url = new URL(window.location.href);
  url.searchParams.set('llegada', search.checkIn);
  url.searchParams.set('salida', search.checkOut);
  url.searchParams.set('huespedes', String(search.guests));
  url.hash = 'resultados';
  history.replaceState(null, '', url);
  window.dispatchEvent(new CustomEvent<StaySearch>(SEARCH_EVENT, { detail: search }));
}

/** Elegir casa y fechas en el calendario desde afuera (resultados del buscador → BookingWidget). */
export const PICK_STAY_EVENT = 'aldea:pick-stay';
export interface PickedStay extends StaySearch {
  slug: string;
}
export function emitPickStay(stay: PickedStay) {
  window.dispatchEvent(new CustomEvent(PICK_STAY_EVENT, { detail: stay }));
}
