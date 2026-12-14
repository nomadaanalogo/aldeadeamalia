import type { APIRoute } from 'astro';
import { getPhotoFile } from '../../lib/properties-repo';

/**
 * Fotos subidas desde el panel (guardadas en D1): /fotos/<id>.webp
 * Cada foto nueva tiene un id nuevo, así que se puede cachear "para siempre".
 */
export const prerender = false;

const HEADERS = { 'Cache-Control': 'public, max-age=31536000, immutable' };

export const GET: APIRoute = async ({ params, request }) => {
  const id = Number(/^(\d+)\.webp$/.exec(params.file ?? '')?.[1]);
  if (!Number.isInteger(id)) return new Response('Not found', { status: 404 });

  // Caché del borde de Cloudflare: evita leer la base en cada visita.
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const cached = await cache?.match(request);
  if (cached) return cached;

  const photo = await getPhotoFile(id);
  if (!photo) return new Response('Not found', { status: 404 });

  const response = new Response(photo.data, { headers: { ...HEADERS, 'Content-Type': photo.contentType } });
  await cache?.put(request, response.clone());
  return response;
};
