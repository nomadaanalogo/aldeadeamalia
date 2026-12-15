const SOURCE_URL = 'https://dolarapi.com/v1/dolares/oficial';
export const RATE_TTL_SECONDS = 3600; // 1 h

/** Dólar oficial (venta). Tira error si no se puede leer. */
export async function getUsdToArs(): Promise<{ rate: number; updatedAt: string | null }> {
  const response = await fetch(SOURCE_URL, {
    headers: { Accept: 'application/json' },
    cf: { cacheTtl: RATE_TTL_SECONDS, cacheEverything: true },
  } as RequestInit);
  if (!response.ok) throw new Error(`DolarApi respondió ${response.status}`);
  const data = (await response.json()) as { venta?: number; fechaActualizacion?: string };
  if (typeof data.venta !== 'number' || !(data.venta > 0)) throw new Error('Respuesta sin cotización');
  return { rate: data.venta, updatedAt: data.fechaActualizacion ?? null };
}
