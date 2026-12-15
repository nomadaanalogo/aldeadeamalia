import type { APIRoute } from 'astro';
import { getUsdToArs, RATE_TTL_SECONDS } from '../../lib/exchange-rate';

// Cotización del dólar para mostrar el precio estimado en pesos. Se usa el oficial (venta).
export const prerender = false;

export const GET: APIRoute = async () => {
  try {
    const { rate, updatedAt } = await getUsdToArs();
    return json({ usdToArs: rate, updatedAt }, RATE_TTL_SECONDS);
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
