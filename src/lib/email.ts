import { env } from 'cloudflare:workers';
import { formatArs, POLICY_TEXT } from '../config/booking-policy';
import { SITE, WHATSAPP_NUMBER } from '../config/properties';
import { diffNights, formatDisplayDate } from './date';
import { getSettings } from './db';
import { getReservation, isTest, markEmailed, type Reservation } from './reservations';

/**
 * Correos con Resend. Secreto en Cloudflare: RESEND_API_KEY. El dominio del remitente tiene que
 * estar verificado en Resend. Sin la llave no se manda nada y el resto funciona igual.
 */
const secrets = env as { RESEND_API_KEY?: string; RESEND_API_BASE?: string };
// Solo en desarrollo se puede apuntar a un Resend de mentira para probar.
const API = (import.meta.env.DEV && secrets.RESEND_API_BASE) || 'https://api.resend.com';
const FROM = `${SITE.name} <reservas@aldeadeamalia.com>`;

/** Correo de la dueña (se carga en Ajustes): recibe copia de cada confirmación y las respuestas. */
export const OWNER_EMAIL_KEY = 'email:owner';

export const emailConfigured = () => Boolean(secrets.RESEND_API_KEY);

export const isEmail = (s: string) => s.length <= 120 && /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(s);

export async function getOwnerEmail(): Promise<string> {
  return (await getSettings(OWNER_EMAIL_KEY))[OWNER_EMAIL_KEY] ?? '';
}

interface Message {
  to: string;
  subject: string;
  html: string;
  text: string;
  bcc?: string;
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
      ...(m.bcc && { bcc: [m.bcc] }),
      ...(m.replyTo && { reply_to: m.replyTo }),
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (response.ok) return;
  const body = (await response.json().catch(() => ({}))) as { message?: string };
  throw new Error(`Resend respondió ${response.status}${body.message ? `: ${body.message}` : ''}`);
}

/**
 * Manda la confirmación a quien reservó, con copia a la dueña. Nunca tira error: si el correo falla,
 * la reserva sigue confirmada y desde el panel se puede volver a mandar.
 */
export async function sendConfirmation(reservation: Pick<Reservation, 'id'>): Promise<boolean> {
  try {
    const r = await getReservation(reservation.id);
    if (!r || r.status !== 'paid' || !r.email || !emailConfigured()) return false;
    const owner = await getOwnerEmail();
    await send({ to: r.email, ...confirmationMessage(r), ...(owner && { bcc: owner, replyTo: owner }) });
    await markEmailed(r.id);
    return true;
  } catch (error) {
    console.error('No se pudo mandar la confirmación', reservation.id, error);
    return false;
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

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function confirmationMessage(r: Reservation): Pick<Message, 'subject' | 'html' | 'text'> {
  const nights = diffNights(r.start, r.end);
  const test = isTest(r);
  const rows: [string, string][] = [
    ['Casa', r.property_name],
    ['Ingreso', formatDisplayDate(r.start)],
    ['Salida', formatDisplayDate(r.end)],
    ['Estadía', `${nights} noche${nights === 1 ? '' : 's'}, ${r.guests} huésped${r.guests === 1 ? '' : 'es'}`],
    [test ? 'Seña (prueba, sin cobro)' : 'Seña pagada', formatArs(r.deposit_ars)],
    ['Resto al llegar', formatArs(r.total_ars - r.deposit_ars)],
  ];
  const first = r.name.split(' ')[0];
  const whatsapp = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(
    `Hola! Soy ${r.name}. Reservé ${r.property_name} del ${formatDisplayDate(r.start)} al ${formatDisplayDate(r.end)}.`,
  )}`;
  const page = `${SITE.url}/reserva/${r.id}`;

  const html = `<!doctype html>
<html lang="es"><body style="margin:0;background:#fafaf9;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e7e5e4;border-radius:16px">
<tr><td style="padding:32px 28px">
<p style="margin:0;font-size:14px;color:#78716c">${SITE.name}</p>
<h1 style="margin:12px 0 0;font-family:Georgia,serif;font-size:26px;font-weight:normal">¡Reserva confirmada!</h1>
<p style="margin:12px 0 0;font-size:16px;line-height:1.5">Hola ${escapeHtml(first)}, recibimos tu seña y las fechas ya son tuyas.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:24px 0;border-top:1px solid #e7e5e4;border-bottom:1px solid #e7e5e4;font-size:15px">
${rows.map(([k, v]) => `<tr><td style="padding:8px 0;color:#78716c">${k}</td><td align="right" style="padding:8px 0;font-weight:bold">${escapeHtml(v)}</td></tr>`).join('\n')}
</table>
<p style="margin:0;font-size:15px;line-height:1.5">Escribinos por WhatsApp para coordinar la llegada.</p>
<p style="margin:20px 0"><a href="${whatsapp}" style="display:inline-block;background:#1c1917;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 24px;border-radius:999px">Coordinar por WhatsApp</a></p>
<p style="margin:0;font-size:14px"><a href="${page}" style="color:#1c1917">Ver mi reserva</a></p>
<p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#78716c">${POLICY_TEXT}</p>
</td></tr></table>
</td></tr></table>
</body></html>`;

  const text = [
    `¡Reserva confirmada!`,
    '',
    `Hola ${first}, recibimos tu seña y las fechas ya son tuyas.`,
    '',
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    `Coordinar la llegada por WhatsApp: ${whatsapp}`,
    `Ver mi reserva: ${page}`,
    '',
    POLICY_TEXT,
  ].join('\n');

  return { subject: `${test ? '[PRUEBA] ' : ''}Reserva confirmada: ${r.property_name}, ${formatDisplayDate(r.start)}`, html, text };
}
