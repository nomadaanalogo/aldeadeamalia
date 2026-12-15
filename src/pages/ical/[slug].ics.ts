import type { APIRoute } from 'astro';
import { SITE } from '../../config/properties';
import { getProperty } from '../../lib/properties-repo';
import { getPropertyAvailability, mergedBusy } from '../../lib/availability';
import type { ExternalChannel } from '../../lib/types';

/**
 * Calendario propio de cada casa, para importar en Booking y Airbnb:
 *   /ical/casa-a.ics?para=booking  -> todo menos lo que ya viene de Booking
 *   /ical/casa-a.ics?para=airbnb   -> todo menos lo que ya viene de Airbnb
 * Así cada plataforma recibe las reservas web, los bloqueos manuales y las de la otra
 * plataforma, sin que le vuelvan sus propias reservas.
 */
export const prerender = false;

export const GET: APIRoute = async ({ params, url }) => {
  const property = params.slug ? await getProperty(params.slug, { includeHidden: true }) : undefined;
  if (!property) return new Response('Not found', { status: 404 });

  const para = url.searchParams.get('para');
  const exclude = para === 'booking' || para === 'airbnb' ? (para as ExternalChannel) : undefined;

  const { ranges } = await getPropertyAvailability(property);
  // Lo que se está pagando en este momento no se exporta: si no se paga, quedaría bloqueado horas afuera.
  // Las reservas de prueba tampoco.
  const busy = mergedBusy(ranges.filter((r) => !r.pending && !r.test), exclude);

  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const compact = (iso: string) => iso.replace(/-/g, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:-//${SITE.name}//Calendario ${property.name}//ES`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    ...busy.flatMap((r) => [
      'BEGIN:VEVENT',
      `UID:${property.slug}-${r.start}-${r.end}@aldeadeamalia.com`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${compact(r.start)}`,
      `DTEND;VALUE=DATE:${compact(r.end)}`,
      'SUMMARY:No disponible',
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
  ];

  return new Response(lines.join('\r\n') + '\r\n', {
    headers: {
      'Content-Type': 'text/calendar; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
    },
  });
};
