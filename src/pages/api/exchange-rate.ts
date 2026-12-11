import type { APIRoute } from 'astro';

// Cotización del dólar para mostrar el precio estimado en pesos. Se usa el oficial (venta).
export const prerender = false;

const SOURCE_URL = 'https://dolarapi.com/v1/dolares/oficial';
const CACHE_TTL_SECONDS = 3600; // 1 h

export const GET: APIRoute = async () => {
  try {
    const response = await fetch(SOURCE_URL, {
      headers: { Accept: 'application/json' },
      cf: { cacheTtl: CACHE_TTL_SECONDS, cacheEverything: true },
    } as RequestInit);
    if (!response.ok) throw new Error(`DolarApi respondió ${response.status}`);

    const data = (await response.json()) as { venta?: number; fechaActualizacion?: string };
    if (typeof data.venta !== 'number') throw new Error('Respuesta sin cotización');

    return json({ usdToArs: data.venta, updatedAt: data.fechaActualizacion ?? null }, CACHE_TTL_SECONDS);
  } catch {
    // Sin cotización simplemente no se muestra el estimado en pesos.
    return json({ usdToArs: null, updatedAt: null }, 300);
  }
};

function json(body: unknown, maxAge: number): Response {
  return new Response(JSON.stringify(body), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': `public, max-age=${maxAge}, stale-while-revalidate=3600`,
    },
  });
}
