import { CHECK_IN_TIME, CHECK_OUT_TIME, formatArs, POLICY_TEXT } from '../config/booking-policy';
import { SITE, WHATSAPP_NUMBER } from '../config/properties';
import { diffNights, formatDisplayDate } from './date';
import { isTest, needsAttention, type Reservation } from './reservations';

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

// Los correos no leen las hojas de estilo del sitio: colores y medidas van en cada etiqueta.
const INK = '#1c1917';
const MUTED = '#78716c';
const LINE = '#e7e5e4';
const BLUE = '#1b4f78';
const SERIF = "Georgia,'Times New Roman',serif";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const longDate = (iso: string) =>
  new Intl.DateTimeFormat('es-AR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(`${iso}T00:00:00Z`))
    .replace(',', '');
const wa = (phone: string, message: string) => `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
const discountRow = (r: Reservation): [string, string][] => (r.discount > 0 ? [['Descuento', `${r.discount}% con código`]] : []);
const testTag = (r: Reservation) => (isTest(r) ? '[PRUEBA] ' : '');

const button = (href: string, label: string) =>
  `<a href="${escapeHtml(href)}" style="display:inline-block;background:${BLUE};color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:14px 28px;border-radius:999px">${label}</a>`;

const table = (rows: [string, string][]) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:15px">
${rows.map(([k, v]) => `<tr><td style="padding:9px 12px 9px 0;border-bottom:1px solid ${LINE};color:${MUTED}">${k}</td><td align="right" style="padding:9px 0;border-bottom:1px solid ${LINE};font-weight:bold">${escapeHtml(v)}</td></tr>`).join('\n')}
</table>`;

/** Hoja blanca centrada. `preview` es lo que se lee en la bandeja antes de abrir el correo. */
const layout = (preview: string, body: string, photo = false) => `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;background:#f5f5f4;font-family:Arial,Helvetica,sans-serif;color:${INK}">
<div style="display:none;max-height:0;overflow:hidden">${escapeHtml(preview)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f5f4"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:20px;overflow:hidden">
${photo ? `<tr><td><img src="${SITE.url}/og-image.jpg" width="560" alt="El jardín de ${SITE.name}" style="display:block;width:100%;height:auto;border:0"></td></tr>` : ''}
<tr><td style="padding:32px 28px">
${body}
</td></tr></table>
</td></tr></table>
</body></html>`;

/** Para quien reservó: bienvenida, horarios y datos de la estadía. */
export function guestConfirmation(r: Reservation): EmailContent {
  const first = r.name.split(' ')[0];
  const nights = diffNights(r.start, r.end);
  const whatsapp = wa(
    WHATSAPP_NUMBER,
    `Hola! Soy ${r.name}. Reservé ${r.property_name} del ${formatDisplayDate(r.start)} al ${formatDisplayDate(r.end)}.`,
  );
  const page = `${SITE.url}/reserva/${r.id}`;
  const intro = 'Tu reserva está confirmada y ya estamos preparando la casa para recibirte. ¡Qué alegría que vengas!';
  const rows: [string, string][] = [
    ['Casa', r.property_name],
    ...discountRow(r),
    ['Estadía', `${plural(nights, 'noche', 'noches')}, ${plural(r.guests, 'huésped', 'huéspedes')}`],
    [isTest(r) ? 'Seña (prueba, sin cobro)' : 'Seña pagada', formatArs(r.deposit_ars)],
    ['Resto al llegar', formatArs(r.total_ars - r.deposit_ars)],
  ];
  const moment = (label: string, iso: string, time: string) =>
    `<td width="50%" valign="top" style="padding:18px 16px"><p style="margin:0;font-size:13px;color:${MUTED}">${label}</p>
<p style="margin:6px 0 0;font-size:16px;line-height:1.35;font-weight:bold">${longDate(iso)}</p>
<p style="margin:6px 0 0;font-size:15px;color:${BLUE};font-weight:bold">${time}</p></td>`;

  const html = layout(
    `Te esperamos el ${longDate(r.start)} desde las ${CHECK_IN_TIME}.`,
    `<img src="${SITE.url}/logo.png" width="56" alt="${SITE.name}" style="display:block;border:0">
<h1 style="margin:20px 0 0;font-family:${SERIF};font-size:32px;line-height:1.2;font-weight:normal">¡Te esperamos, ${escapeHtml(first)}!</h1>
<p style="margin:14px 0 0;font-size:16px;line-height:1.6">${intro}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:26px 0 18px;background:#f0f6fa;border-radius:14px"><tr>
${moment('Ingreso', r.start, `desde las ${CHECK_IN_TIME}`)}
${moment('Salida', r.end, `hasta las ${CHECK_OUT_TIME}`)}
</tr></table>
${table(rows)}
<p style="margin:26px 0 0;font-size:16px;line-height:1.6">Escribinos por WhatsApp para contarnos a qué hora llegás. Cualquier duda que tengas, estamos del otro lado.</p>
<p style="margin:22px 0">${button(whatsapp, 'Coordinar mi llegada')}</p>
<p style="margin:0;font-size:15px;line-height:1.6"><a href="${SITE.googleMapsUrl}" style="color:${BLUE}">Cómo llegar</a> &nbsp;&nbsp; <a href="${page}" style="color:${BLUE}">Ver mi reserva</a></p>
<p style="margin:28px 0 0;font-family:${SERIF};font-size:18px;line-height:1.5">¡Nos vemos pronto!<br>${SITE.name}</p>
<p style="margin:28px 0 0;padding-top:18px;border-top:1px solid ${LINE};font-size:12px;line-height:1.6;color:${MUTED}">${POLICY_TEXT}</p>`,
    true,
  );

  const text = [
    `¡Te esperamos, ${first}!`,
    '',
    intro,
    '',
    `Ingreso: ${longDate(r.start)}, desde las ${CHECK_IN_TIME}`,
    `Salida: ${longDate(r.end)}, hasta las ${CHECK_OUT_TIME}`,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    '',
    `Coordinar mi llegada por WhatsApp: ${whatsapp}`,
    `Cómo llegar: ${SITE.googleMapsUrl}`,
    `Ver mi reserva: ${page}`,
    '',
    '¡Nos vemos pronto!',
    SITE.name,
    '',
    POLICY_TEXT,
  ].join('\n');

  return { subject: `${testTag(r)}¡Te esperamos en ${SITE.name}! Reserva confirmada`, html, text };
}

/** Para la dueña: quién reservó y cómo contactarlo. Si algo salió mal, el problema va primero. */
export function ownerNotice(r: Reservation): EmailContent {
  const urgent = needsAttention(r);
  const nights = diffNights(r.start, r.end);
  const dates = `${formatDisplayDate(r.start)} al ${formatDisplayDate(r.end)}`;
  const title = urgent ? 'Revisá esta reserva' : 'Nueva reserva';
  const panel = `${SITE.url}/admin/reservas`;
  const whatsapp = wa(r.phone, `Hola ${r.name.split(' ')[0]}! Te escribimos de ${SITE.name} por tu reserva del ${dates}.`);
  const rows: [string, string][] = [
    ['Nombre', r.name],
    ['WhatsApp', `+${r.phone}`],
    ['Correo', r.email],
    ['Casa', r.property_name],
    ['Ingreso', longDate(r.start)],
    ['Salida', longDate(r.end)],
    ['Estadía', `${plural(nights, 'noche', 'noches')}, ${plural(r.guests, 'huésped', 'huéspedes')}`],
    ...discountRow(r),
    [isTest(r) ? 'Seña (prueba, sin cobro)' : 'Seña', formatArs(r.deposit_ars)],
    ['Resto a cobrar al llegar', formatArs(r.total_ars - r.deposit_ars)],
  ];

  const html = layout(
    `${r.name}, ${r.property_name}, ${dates}`,
    `<h1 style="margin:0;font-family:${SERIF};font-size:28px;font-weight:normal">${title}</h1>
${urgent ? `<p style="margin:16px 0 0;padding:14px 16px;background:#fef2f2;border-radius:12px;font-size:15px;line-height:1.5;color:#991b1b;font-weight:bold">${escapeHtml(r.alert)}</p>` : ''}
<div style="margin:20px 0 24px">${table(rows)}</div>
<p style="margin:0">${button(whatsapp, 'Escribirle por WhatsApp')}</p>
<p style="margin:18px 0 0;font-size:15px"><a href="${panel}" style="color:${BLUE}">Ver en el panel</a></p>`,
  );
  const text = [title, ...(urgent ? ['', r.alert] : []), '', ...rows.map(([k, v]) => `${k}: ${v}`), '', `Escribirle por WhatsApp: ${whatsapp}`, `Ver en el panel: ${panel}`].join('\n');

  return { subject: `${testTag(r)}${urgent ? 'URGENTE, revisá esta reserva' : 'Nueva reserva'}: ${r.property_name}, ${dates}`, html, text };
}
