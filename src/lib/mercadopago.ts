import { env } from 'cloudflare:workers';
import { HOLD_MINUTES } from '../config/booking-policy';
import { SITE } from '../config/properties';
import { getPropertyAvailability } from './availability';
import { getSettings } from './db';
import { notifyOwner, sendConfirmation } from './email';
import { getProperty } from './properties-repo';
import { confirmPaid, getReservation, markRefunded, setAlert, type Reservation } from './reservations';

/**
 * Cobro de la seña con Mercado Pago (Checkout Pro): la persona paga en la página de Mercado Pago.
 * Secretos en Cloudflare: MP_ACCESS_TOKEN (la llave de la cuenta) y MP_WEBHOOK_SECRET (para saber
 * que los avisos de pago vienen de verdad de Mercado Pago).
 */
const secrets = env as { MP_ACCESS_TOKEN?: string; MP_WEBHOOK_SECRET?: string; MP_API_BASE?: string };
// Solo en desarrollo se puede apuntar a un Mercado Pago de mentira para probar.
const API = (import.meta.env.DEV && secrets.MP_API_BASE) || 'https://api.mercadopago.com';

export const PAYMENTS_KEY = 'payments:enabled';

export const paymentSecrets = () => ({
  token: Boolean(secrets.MP_ACCESS_TOKEN),
  webhook: Boolean(secrets.MP_WEBHOOK_SECRET),
});

export function paymentsConfigured(): boolean {
  const s = paymentSecrets();
  return s.token && s.webhook;
}

/** Interruptor del panel. Con los cobros apagados la web reserva por WhatsApp, como siempre. */
export async function paymentsEnabled(): Promise<boolean> {
  return paymentsConfigured() && (await getSettings(PAYMENTS_KEY))[PAYMENTS_KEY] === '1';
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secrets.MP_ACCESS_TOKEN}`, ...init.headers },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Mercado Pago respondió ${response.status} en ${path.split('?')[0]}`);
  return (await response.json()) as T;
}

/** Crea el cobro de la seña y devuelve la dirección de Mercado Pago donde se paga. */
export async function createCheckout(r: Reservation): Promise<string> {
  const back = `${SITE.url}/reserva/${r.id}`;
  const preference = await call<{ init_point?: string }>('/checkout/preferences', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': r.id },
    body: JSON.stringify({
      items: [
        {
          id: r.property,
          title: `Seña ${r.property_name} — ${r.start} a ${r.end}${r.discount > 0 ? ` (${r.discount}% de descuento)` : ''}`,
          quantity: 1,
          currency_id: 'ARS',
          unit_price: r.deposit_ars,
        },
      ],
      external_reference: r.id,
      back_urls: { success: back, pending: back, failure: back },
      auto_return: 'approved',
      notification_url: `${SITE.url}/api/mercadopago`,
      // Aprobado o rechazado en el momento. Sin efectivo, que se acredita días después.
      binary_mode: true,
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }, { id: 'atm' }] },
      expires: true,
      expiration_date_to: new Date(Date.now() + HOLD_MINUTES * 60_000).toISOString().replace('Z', '+00:00'),
    }),
  });
  if (!preference.init_point) throw new Error('Mercado Pago no devolvió la dirección de pago');
  return preference.init_point;
}

interface Payment {
  status: string;
  external_reference: string | null;
  transaction_amount: number;
  currency_id: string;
}

/**
 * Consulta un pago en Mercado Pago y actualiza su reserva. Nunca se confía en lo que dice el aviso
 * ni la URL: solo vale lo que responde Mercado Pago.
 */
export async function processPayment(paymentId: string, expectedReservation?: string): Promise<void> {
  if (!/^\d{1,30}$/.test(paymentId)) return;
  const payment = await call<Payment>(`/v1/payments/${paymentId}`);
  const id = payment.external_reference;
  if (!id || (expectedReservation && id !== expectedReservation)) return;
  const r = await getReservation(id);
  if (!r) return;

  if (payment.status === 'refunded' || payment.status === 'charged_back') return markRefunded(id, paymentId);
  if (payment.status !== 'approved') return;
  if (payment.currency_id !== 'ARS' || payment.transaction_amount < r.deposit_ars) {
    return alertOwner(r, `El pago ${paymentId} no coincide con la seña. Revisalo en Mercado Pago.`);
  }
  if (!(await confirmPaid(r, paymentId))) {
    // Aviso repetido: nada nuevo. Si en cambio quedó un problema anotado (fechas pisadas, pago doble), se avisa.
    if ((await getReservation(id))?.alert !== r.alert) await notifyOwner(r);
    return;
  }

  // ¿Alguien reservó lo mismo en Booking o Airbnb mientras pagaba?
  const property = await getProperty(r.property, { includeHidden: true });
  if (!property) return;
  const { ranges } = await getPropertyAvailability(property, { fresh: true });
  const clash = ranges.find((x) => (x.source === 'booking' || x.source === 'airbnb') && x.start < r.end && x.end > r.start);
  if (clash) {
    // Sin correo automático: primero hay que ver quién se queda con las fechas.
    return alertOwner(r, `Ojo: ${clash.source === 'booking' ? 'Booking' : 'Airbnb'} también tiene ocupadas estas fechas. Revisalo ya.`);
  }
  await Promise.all([sendConfirmation(r), notifyOwner(r)]);
}

/** Anota el problema en la reserva y le manda un correo a la dueña, una sola vez aunque el aviso se repita. */
async function alertOwner(r: Reservation, alert: string): Promise<void> {
  if (r.alert === alert) return;
  await setAlert(r.id, alert);
  await notifyOwner(r);
}

/** Verifica la firma del aviso (cabecera x-signature) con la clave secreta del webhook. */
export async function validSignature(request: Request, dataId: string): Promise<boolean> {
  const secret = secrets.MP_WEBHOOK_SECRET;
  const parts = Object.fromEntries(
    (request.headers.get('x-signature') ?? '').split(',').map((p) => p.split('=', 2).map((s) => s.trim())),
  ) as { ts?: string; v1?: string };
  if (!secret || !parts.ts || !/^[0-9a-f]{64}$/i.test(parts.v1 ?? '')) return false;

  const requestId = request.headers.get('x-request-id');
  const manifest = `id:${dataId.toLowerCase()};${requestId ? `request-id:${requestId};` : ''}ts:${parts.ts};`;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const signature = Uint8Array.from(parts.v1!.match(/../g)!, (h) => parseInt(h, 16));
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(manifest));
}
