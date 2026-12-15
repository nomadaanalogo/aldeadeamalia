import type { APIRoute } from 'astro';
import { processPayment, validSignature } from '../../lib/mercadopago';

/** Avisos de pago de Mercado Pago (webhook). Con error responde 500 y Mercado Pago vuelve a avisar. */
export const prerender = false;

export const POST: APIRoute = async ({ request, url }) => {
  const id = url.searchParams.get('data.id') ?? '';
  const type = url.searchParams.get('type') ?? url.searchParams.get('topic');
  // Los avisos que no son de pagos se reciben y se ignoran.
  if (type !== 'payment') return new Response('ok');
  if (!id || !(await validSignature(request, id))) return new Response('Firma inválida', { status: 401 });
  try {
    await processPayment(id);
    return new Response('ok');
  } catch (error) {
    console.error('No se pudo procesar el pago', id, error);
    return new Response('Error', { status: 500 });
  }
};
