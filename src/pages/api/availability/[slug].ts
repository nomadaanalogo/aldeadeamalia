import type { APIRoute } from 'astro';
import { getProperty } from '../../../lib/properties-repo';
import { getPropertyAvailability, mergedBusy } from '../../../lib/availability';

// Ruta dinámica: se ejecuta como función serverless en Cloudflare, no se pre-renderiza.
export const prerender = false;

/** Días ocupados de una casa: Booking + Airbnb + reservas web + bloqueos manuales, combinados. */
export const GET: APIRoute = async ({ params }) => {
  const property = params.slug ? await getProperty(params.slug, { includeHidden: true }) : undefined;
  if (!property) {
    return jsonResponse({ error: 'property_not_found' }, 404);
  }

  const { ranges, failed } = await getPropertyAvailability(property);

  return jsonResponse(
    {
      slug: property.slug,
      updatedAt: new Date().toISOString(),
      busy: mergedBusy(ranges),
      // Degradación controlada: si una fuente falla se avisa, pero el widget sigue
      // funcionando y la confirmación final pasa por WhatsApp.
      ...(failed.length > 0 && {
        warning: 'No se pudo verificar toda la disponibilidad en vivo. Confirmá por WhatsApp.',
      }),
    },
    200,
  );
};

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      // Sin caché: una reserva recién hecha se tiene que ver enseguida. Booking y Airbnb ya se
      // guardan 15 min del lado del servidor (lib/availability.ts).
      'Cache-Control': 'no-store',
    },
  });
}
