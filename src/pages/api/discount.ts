import type { APIRoute } from 'astro';
import { checkDiscount } from '../../lib/discount';

export const prerender = false;

/** ¿Vale este código de descuento? Devuelve el porcentaje para mostrar el precio antes de pagar. */
export const POST: APIRoute = async ({ request }) => {
  const body = (await request.json().catch(() => null)) as { code?: unknown } | null;
  const code = String(body?.code ?? '').slice(0, 40);
  if (!code.trim()) return json({ error: 'Escribí el código.' }, 400);
  const result = await checkDiscount(code, request.headers.get('cf-connecting-ip') ?? 'local');
  if (result === 'locked') return json({ error: 'Demasiados intentos. Probá en un rato.' }, 429);
  if (result === null) return json({ error: 'Ese código no es válido.' }, 400);
  return json({ percent: result }, 200);
};

const json = (data: unknown, status: number) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
