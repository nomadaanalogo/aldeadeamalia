import { env } from 'cloudflare:workers';
import type { APIRoute } from 'astro';
import { applyDiscount, quoteArs } from '../../config/booking-policy';
import { isAdmin } from '../../lib/admin-auth';
import { getPropertyAvailability, mergedBusy } from '../../lib/availability';
import { diffNights, rangeHasConflict } from '../../lib/date';
import { checkDiscount, discountConfigured } from '../../lib/discount';
import { isEmail, notifyOwner, sendConfirmation } from '../../lib/email';
import { getUsdToArs } from '../../lib/exchange-rate';
import { createCheckout, paymentsConfigured, paymentsEnabled } from '../../lib/mercadopago';
import { getStayRates } from '../../lib/pricing';
import { getProperty } from '../../lib/properties-repo';
import { confirmTest, dropHold, holdDates, setCheckoutUrl, todayArgentina } from '../../lib/reservations';

export const prerender = false;

type Cookies = Parameters<typeof isAdmin>[0];

// Con los cobros apagados, quien tiene el panel abierto igual puede probar la reserva en la web.
const canPay = async (cookies: Cookies) => (await paymentsEnabled()) || (paymentsConfigured() && (await isAdmin(cookies)));

// Código para probar la reserva sin pagar (secreto TEST_CODE). Solo vale con el panel abierto.
const testCode = () => (env as { TEST_CODE?: string }).TEST_CODE?.trim() || undefined;

/** ¿Se muestra la reserva con seña? ¿Y el campo del código de prueba, y el de descuento? */
export const GET: APIRoute = async ({ cookies }) => {
  try {
    const enabled = await canPay(cookies);
    const test = enabled && Boolean(testCode()) && (await isAdmin(cookies));
    return json({ enabled, test, discount: enabled && discountConfigured() }, 200);
  } catch {
    return json({ enabled: false, test: false, discount: false }, 200);
  }
};

/** Guarda las fechas y devuelve la dirección de Mercado Pago. El precio se calcula acá, nunca llega del navegador. */
export const POST: APIRoute = async ({ request, cookies }) => {
  if (!(await canPay(cookies))) return fail('La reserva online no está disponible. Escribinos por WhatsApp.', 403);

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail('Datos inválidos.', 400);
  const text = (key: string) => String(body[key] ?? '').trim().replace(/\s+/g, ' ');

  const name = text('name');
  const phone = normalizePhone(text('phone'));
  const document = text('document').replace(/[.\s-]/g, '').toUpperCase();
  const email = text('email').toLowerCase();
  const start = text('checkIn');
  const end = text('checkOut');
  const guests = Number(body.guests);
  const code = text('code');
  const discountText = text('discount');

  if (code && (code !== testCode() || !(await isAdmin(cookies)))) return fail('Ese código no es válido.', 400);
  if (name.length < 3 || name.length > 80) return fail('Escribí tu nombre y apellido.', 400);
  if (!/^\d{10,15}$/.test(phone)) return fail('Revisá el número de WhatsApp, con código de área.', 400);
  if (!isEmail(email)) return fail('Revisá el correo electrónico.', 400);
  if (!/^[A-Z0-9]{6,20}$/.test(document)) return fail('Revisá el DNI o pasaporte.', 400);
  if (body.accepted !== true) return fail('Tenés que aceptar las condiciones.', 400);
  if (!isDate(start) || !isDate(end) || end <= start || start < todayArgentina()) return fail('Elegí las fechas de nuevo.', 400);

  const property = await getProperty(text('property'));
  if (!property) return fail('Esa casa no está disponible.', 404);
  if (!Number.isInteger(guests) || guests < 1 || guests > property.capacity.guests) {
    return fail(`Esta casa es para hasta ${property.capacity.guests} huéspedes.`, 400);
  }
  if (diffNights(start, end) < property.pricing.minNights) {
    return fail(`La estadía mínima es de ${property.pricing.minNights} noches.`, 400);
  }

  const { currency, seasons } = property.pricing;
  const rates = getStayRates(start, end, seasons);
  if (!rates) return fail('Esas fechas no tienen precio cargado. Consultanos por WhatsApp.', 400);
  let discount = 0;
  if (discountText) {
    const result = await checkDiscount(discountText, request.headers.get('cf-connecting-ip') ?? 'local');
    if (result === 'locked') return fail('Demasiados intentos con el código de descuento. Probá en un rato.', 429);
    if (result === null) return fail('Ese código de descuento no es válido.', 400);
    discount = result;
  }
  const total = applyDiscount(rates.reduce((sum, r) => sum + r, 0), discount);
  const rate = currency === 'USD' ? await getUsdToArs().then((r) => r.rate).catch(() => null) : 1;
  if (!rate) return fail('No pudimos calcular el precio en pesos. Probá en un rato o escribinos por WhatsApp.', 503);
  const { totalArs, depositArs } = quoteArs(total, rate);
  if (depositArs <= 0) return fail('No pudimos calcular la seña. Escribinos por WhatsApp.', 400);
  if (body.depositArs !== depositArs) {
    return fail('El precio se actualizó recién. Recargá la página para ver la seña correcta.', 409);
  }

  // Antes de cobrar se miran Booking y Airbnb en vivo. Si alguno no responde, no se cobra.
  const { ranges, failed } = await getPropertyAvailability(property, { fresh: true });
  if (failed.length > 0) {
    return fail('No pudimos confirmar que las fechas estén libres. Probá en unos minutos o escribinos por WhatsApp.', 503);
  }
  // Las fechas "pagando ahora" las resuelve holdDates (pueden ser de esta misma persona).
  if (rangeHasConflict(start, end, mergedBusy(ranges.filter((r) => !r.pending)))) {
    return fail('Esas fechas se acaban de ocupar. Elegí otras.', 409);
  }

  const held = await holdDates(
    {
      property: property.slug, property_name: property.name, start, end, guests, name, phone, email, document,
      total, currency, total_ars: totalArs, deposit_ars: depositArs, discount,
    },
    request.headers.get('cf-connecting-ip') ?? 'local',
  );
  if (held === 'taken') return fail('Otra persona está reservando esas fechas. Probá en unos minutos o elegí otras.', 409);
  if (held === 'too_many') return fail('Hay demasiadas reservas sin terminar. Probá en media hora.', 429);

  if (code) {
    if (await confirmTest(held)) await Promise.all([sendConfirmation(held), notifyOwner(held)]);
    return json({ url: `/reserva/${held.id}` }, 200);
  }

  try {
    const url = await createCheckout(held);
    await setCheckoutUrl(held.id, url);
    return json({ url }, 200);
  } catch (error) {
    console.error('No se pudo iniciar el pago', error);
    await dropHold(held.id);
    return fail('No pudimos abrir Mercado Pago. Probá de nuevo o escribinos por WhatsApp.', 502);
  }
};

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

/** Deja el número listo para wa.me. Un número argentino sin código de país recibe el 549. */
function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, '').replace(/^0+/, '');
  if (raw.trim().startsWith('+') && !digits.startsWith('54')) return digits;
  if (digits.length === 10) return `549${digits}`;
  if (digits.length === 12 && digits.startsWith('54')) return `549${digits.slice(2)}`;
  return digits;
}

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
}
const fail = (error: string, status: number) => json({ error }, status);
