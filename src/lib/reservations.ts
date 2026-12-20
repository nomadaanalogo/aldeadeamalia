import { HOLD_MINUTES, REFUND_DAYS } from '../config/booking-policy';
import { diffNights } from './date';
import { database } from './db';

/**
 * Reservas hechas y señadas en la web.
 *  pending   -> esperando el pago. Ocupa las fechas hasta expires_at; después se liberan solas.
 *  paid      -> seña cobrada: fechas ocupadas.
 *  conflict  -> entró el pago pero las fechas ya no estaban libres: hay que devolver la seña.
 *  cancelled -> cancelada desde el panel: fechas libres.
 */
export type ReservationStatus = 'pending' | 'paid' | 'conflict' | 'cancelled';

export interface Reservation {
  id: string;
  property: string;
  property_name: string;
  start: string;
  end: string;
  guests: number;
  name: string;
  phone: string;
  document: string;
  total: number;
  currency: string;
  total_ars: number;
  deposit_ars: number;
  status: ReservationStatus;
  expires_at: number;
  checkout_url: string;
  payment_id: string;
  alert: string;
  refund_due: number;
  refunded_at: string | null;
  /** Correo de la persona. Vacío en las reservas anteriores a pedirlo. */
  email: string;
  /** Cuándo se mandó el correo de confirmación. */
  emailed_at: string | null;
  /** Porcentaje de descuento por código (0 = sin descuento). `total` y los pesos ya lo tienen aplicado. */
  discount: number;
  created_at: string;
}

// Otra reserva vigente o un bloqueo manual que pisa estas fechas.
// Parámetros, en orden: casa, salida, ingreso, id propio, ahora, casa, salida, ingreso.
const OVERLAP = `EXISTS (
    SELECT 1 FROM reservations r WHERE r.property = ? AND r.start < ? AND r.end > ? AND r.id <> ?
      AND (r.status = 'paid' OR (r.status = 'pending' AND r.expires_at > ?))
  ) OR EXISTS (SELECT 1 FROM blocks b WHERE b.property = ? AND b.start < ? AND b.end > ?)`;
const overlapParams = (r: Pick<Reservation, 'id' | 'property' | 'start' | 'end'>) =>
  [r.property, r.end, r.start, r.id, Date.now(), r.property, r.end, r.start] as const;

/** Reservas hechas con el código de prueba: confirmadas sin cobrar. No se mandan a Booking ni a Airbnb. */
const TEST_PREFIX = 'PRUEBA-';
export const isTest = (r: Pick<Reservation, 'payment_id'>) => r.payment_id.startsWith(TEST_PREFIX);
export const confirmTest = (r: Reservation) => confirmPaid(r, `${TEST_PREFIX}${r.id.slice(0, 8)}`);

/** Hoy en Argentina (el servidor corre en UTC: a la noche ya estaría en el día siguiente). */
export function todayArgentina(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' }).format(new Date());
}

/** ¿Corresponde devolver la seña si se cancela hoy? */
export function refundApplies(checkIn: string): boolean {
  const today = todayArgentina();
  return checkIn > today && diffNights(today, checkIn) >= REFUND_DAYS;
}

export type NewReservation = Pick<
  Reservation,
  | 'property' | 'property_name' | 'start' | 'end' | 'guests' | 'name' | 'phone' | 'email' | 'document'
  | 'total' | 'currency' | 'total_ars' | 'deposit_ars' | 'discount'
>;

const MAX_HOLDS_PER_IP = 5;

/** Guarda las fechas mientras se paga. Todo en una sola sentencia: dos personas no pueden tomar las mismas. */
export async function holdDates(r: NewReservation, ip: string): Promise<Reservation | 'taken' | 'too_many'> {
  const db = await database();
  const now = Date.now();
  await db.batch([
    // Datos personales de intentos sin pagar: no se guardan más de 7 días.
    db.prepare("DELETE FROM reservations WHERE status = 'pending' AND alert = '' AND expires_at < ?").bind(now - 7 * 86_400_000),
    // Si la misma persona vuelve a intentar, se suelta lo que tenía guardado.
    db
      .prepare("UPDATE reservations SET expires_at = ? WHERE status = 'pending' AND expires_at > ? AND phone = ? AND document = ?")
      .bind(now, now, r.phone, r.document),
  ]);
  const held = await db
    .prepare("SELECT COUNT(*) AS n FROM reservations WHERE status = 'pending' AND expires_at > ? AND ip = ?")
    .bind(now, ip)
    .first<{ n: number }>();
  if ((held?.n ?? 0) >= MAX_HOLDS_PER_IP) return 'too_many';

  const id = crypto.randomUUID();
  const result = await db
    .prepare(
      `INSERT INTO reservations (id, property, property_name, start, end, guests, name, phone, email, document, total, currency, total_ars, deposit_ars, discount, status, expires_at, ip)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ? WHERE NOT (${OVERLAP})`,
    )
    .bind(
      id, r.property, r.property_name, r.start, r.end, r.guests, r.name, r.phone, r.email, r.document,
      r.total, r.currency, r.total_ars, r.deposit_ars, r.discount, now + HOLD_MINUTES * 60_000, ip,
      ...overlapParams({ id, ...r }),
    )
    .run();
  if (result.meta.changes !== 1) return 'taken';
  return (await getReservation(id))!;
}

export async function getReservation(id: string): Promise<Reservation | null> {
  const db = await database();
  return db.prepare('SELECT * FROM reservations WHERE id = ?').bind(id).first<Reservation>();
}

/** Reservas que ocupan fechas hoy: pagadas, o esperando un pago que todavía no venció. */
export async function listActiveReservations(property: string): Promise<Reservation[]> {
  const db = await database();
  return (
    await db
      .prepare("SELECT * FROM reservations WHERE property = ? AND (status = 'paid' OR (status = 'pending' AND expires_at > ?))")
      .bind(property, Date.now())
      .all<Reservation>()
  ).results;
}

export async function listReservations(): Promise<Reservation[]> {
  const db = await database();
  return (await db.prepare('SELECT * FROM reservations ORDER BY start, created_at').all<Reservation>()).results;
}

export async function setCheckoutUrl(id: string, url: string): Promise<void> {
  const db = await database();
  await db.prepare('UPDATE reservations SET checkout_url = ? WHERE id = ?').bind(url, id).run();
}

/** Suelta las fechas si no se pudo iniciar el pago. */
export async function dropHold(id: string): Promise<void> {
  const db = await database();
  await db.prepare("DELETE FROM reservations WHERE id = ? AND status = 'pending'").bind(id).run();
}

/**
 * Registra un pago aprobado. Se puede llamar varias veces con el mismo pago sin efecto extra.
 * Devuelve true solo la vez que la reserva pasa a estar confirmada.
 */
export async function confirmPaid(r: Reservation, paymentId: string): Promise<boolean> {
  const db = await database();
  const confirmed = await db
    .prepare(`UPDATE reservations SET status = 'paid', payment_id = ?, ip = '' WHERE id = ? AND status = 'pending' AND NOT (${OVERLAP})`)
    .bind(paymentId, r.id, ...overlapParams(r))
    .run();
  if (confirmed.meta.changes === 1) return true;

  const current = await getReservation(r.id);
  if (!current || current.payment_id === paymentId) return false;
  if (current.payment_id) {
    await setAlert(r.id, `Entró un segundo pago (${paymentId}): hay que devolverlo.`);
  } else {
    await db
      .prepare("UPDATE reservations SET status = 'conflict', payment_id = ?, refund_due = 1, ip = '', alert = ? WHERE id = ? AND payment_id = ''")
      .bind(paymentId, 'Pagó, pero las fechas ya no estaban libres. Hay que devolverle la seña.', r.id)
      .run();
  }
  return false;
}

/** La seña hay que devolverla y todavía no se marcó como devuelta. */
export const needsRefund = (r: Reservation) => Boolean(r.refund_due && !r.refunded_at);

/** Pide que la dueña haga algo: fechas pisadas, una devolución pendiente o un aviso sin resolver. */
export const needsAttention = (r: Reservation) =>
  r.status === 'conflict' || needsRefund(r) || (Boolean(r.alert) && r.status !== 'cancelled');

export async function markEmailed(id: string): Promise<void> {
  const db = await database();
  await db.prepare('UPDATE reservations SET emailed_at = ? WHERE id = ?').bind(new Date().toISOString(), id).run();
}

export async function setAlert(id: string, alert: string): Promise<void> {
  const db = await database();
  await db.prepare('UPDATE reservations SET alert = ? WHERE id = ?').bind(alert, id).run();
}

export async function cancelReservation(id: string): Promise<void> {
  const r = await getReservation(id);
  if (!r || r.status === 'cancelled') return;
  const refund = r.payment_id && !isTest(r) && (r.status === 'conflict' || refundApplies(r.start)) ? 1 : 0;
  const db = await database();
  await db.prepare("UPDATE reservations SET status = 'cancelled', refund_due = ? WHERE id = ?").bind(refund, id).run();
}

/** Una reserva con las fechas pisadas queda cerrada al devolver la seña.
 * Sin paymentId: marcada a mano desde el panel. Con paymentId: avisó Mercado Pago. */
export async function markRefunded(id: string, paymentId?: string): Promise<void> {
  const db = await database();
  const when = new Date().toISOString();
  const set = "SET refunded_at = ?, status = CASE status WHEN 'conflict' THEN 'cancelled' ELSE status END";
  await (paymentId
    ? db.prepare(`UPDATE reservations ${set} WHERE id = ? AND payment_id = ?`).bind(when, id, paymentId)
    : db.prepare(`UPDATE reservations ${set} WHERE id = ? AND payment_id <> ''`).bind(when, id)
  ).run();
}

export async function deleteReservation(id: string): Promise<void> {
  const db = await database();
  await db.prepare("DELETE FROM reservations WHERE id = ? AND status = 'cancelled'").bind(id).run();
}
