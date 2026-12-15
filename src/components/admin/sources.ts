import type { BusySource } from '../../lib/types';

/** Nombre y color de cada origen, iguales en todo el panel. */
export const SOURCES: Record<BusySource, { label: string; bar: string }> = {
  booking: { label: 'Booking', bar: 'bg-blue-600 text-white' },
  airbnb: { label: 'Airbnb', bar: 'bg-rose-600 text-white' },
  web: { label: 'Reserva web', bar: 'bg-emerald-700 text-white' },
  manual: { label: 'Cargada a mano', bar: 'bg-amber-400 text-stone-900' },
};
