import { env } from 'cloudflare:workers';
import { SITE } from '../config/properties';
import { getSettings } from './db';
import { guestConfirmation, ownerNotice, type EmailContent } from './email-templates';
import { getReservation, markEmailed, type Reservation } from './reservations';

/**
 * Correos con Resend. Secreto en Cloudflare: RESEND_API_KEY. El dominio del remitente tiene que
 * estar verificado en Resend. Sin la llave no se manda nada y el resto funciona igual.
 */
const secrets = env as { RESEND_API_KEY?: string; RESEND_API_BASE?: string };
// Solo en desarrollo se puede apuntar a un Resend de mentira para probar.
const API = (import.meta.env.DEV && secrets.RESEND_API_BASE) || 'https://api.resend.com';
const FROM = `${SITE.name} <reservas@aldeadeamalia.com>`;

/** Correo de la dueña (se carga en Ajustes): recibe un aviso por cada reserva y las respuestas de los huéspedes. */
export const OWNER_EMAIL_KEY = 'email:owner';

export const emailConfigured = () => Boolean(secrets.RESEND_API_KEY);

export const isEmail = (s: string) => s.length <= 120 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(s);

export async function getOwnerEmail(): Promise<string> {
  return (await getSettings(OWNER_EMAIL_KEY))[OWNER_EMAIL_KEY] ?? '';
}

interface Message extends EmailContent {
  to: string;
  replyTo?: string;
}

/** Manda un correo. Si Resend lo rechaza, tira un error con su explicación. */
async function send(m: Message): Promise<void> {
  const response = await fetch(`${API}/emails`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secrets.RESEND_API_KEY}` },
    body: JSON.stringify({
      from: FROM,
      to: [m.to],
      subject: m.subject,
      html: m.html,
      text: m.text,
      ...(m.replyTo && { reply_to: m.replyTo }),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return;
  const body = (await response.json().catch(() => ({}))) as { message?: string };
  throw new Error(`Resend respondió ${response.status}${body.message ? `: ${body.message}` : ''}`);
}

/** Manda la confirmación a quien reservó. Nunca tira error: si falla, desde el panel se puede volver a mandar. */
export async function sendConfirmation({ id }: Pick<Reservation, 'id'>): Promise<boolean> {
  try {
    const r = await getReservation(id);
    if (!r || r.status !== 'paid' || !r.email || !emailConfigured()) return false;
    const owner = await getOwnerEmail();
    await send({ to: r.email, ...guestConfirmation(r), ...(owner && { replyTo: owner }) });
    await markEmailed(r.id);
    return true;
  } catch (error) {
    console.error('No se pudo mandar la confirmación', id, error);
    return false;
  }
}

/** Le avisa a la dueña que entró una reserva, o que una necesita que la mire ya. Nunca tira error. */
export async function notifyOwner({ id }: Pick<Reservation, 'id'>): Promise<void> {
  try {
    const owner = await getOwnerEmail();
    if (!owner || !emailConfigured()) return;
    const r = await getReservation(id);
    if (r) await send({ to: owner, ...ownerNotice(r), ...(r.email && { replyTo: r.email }) });
  } catch (error) {
    console.error('No se pudo avisar a la dueña', id, error);
  }
}

/** Correo de prueba desde Ajustes. Devuelve el problema, o null si salió bien. */
export async function sendTestEmail(to: string): Promise<string | null> {
  try {
    const text = 'Si te llegó esto, los correos de la web funcionan.';
    await send({ to, subject: `Prueba de correo — ${SITE.name}`, text, html: `<p>${text}</p>` });
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : 'No se pudo mandar.';
  }
}
