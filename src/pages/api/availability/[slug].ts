import type { APIRoute } from 'astro';
import { getProperty } from '../../../lib/properties-repo';
import { getPropertyAvailability, mergedBusy } from '../../../lib/availability';

// Ruta dinámica: se ejecuta como función serverless en Cloudflare, no se pre-renderiza.
export const prerender = false;

// Cuánto tiempo se puede servir la respuesta desde caché (CDN/navegador) antes de re-consultar.
const CACHE_TTL_SECONDS = 300; // 5 min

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
      'Cache-Control': `public, max-age=${CACHE_TTL_SECONDS}, stale-while-revalidate=900`,
    },
  });
}
