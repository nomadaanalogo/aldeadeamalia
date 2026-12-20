/** Reglas de la reserva online. Si se cambia algo acá, cambia en la web, en el cobro y en el panel. */
export const DEPOSIT_RATE = 0.3;
export const REFUND_DAYS = 30;
/** Cuánto se guardan las fechas mientras la persona paga. */
export const HOLD_MINUTES = 30;
export const CHECK_IN_TIME = '14:00';
export const CHECK_OUT_TIME = '11:00';

export const POLICY_TEXT =
  `Reservás con una seña del ${DEPOSIT_RATE * 100}% y el resto lo pagás al llegar. ` +
  `Si cancelás con ${REFUND_DAYS} días o más de anticipación al ingreso, te devolvemos la seña completa. ` +
  `Con menos de ${REFUND_DAYS} días, la seña no se devuelve. ` +
  'Las cancelaciones se piden por WhatsApp.';

/** Total con el descuento aplicado, redondeado a centavos. Lo usan la web y el cobro: así siempre coinciden. */
export const applyDiscount = (total: number, percent: number) => Math.round(total * (100 - percent)) / 100;

/** Total y seña en pesos, redondeados a la centena. Lo usan la web y el cobro: así siempre coinciden. */
export function quoteArs(total: number, arsPerUnit: number): { totalArs: number; depositArs: number } {
  const totalArs = Math.round((total * arsPerUnit) / 100) * 100;
  return { totalArs, depositArs: Math.round((totalArs * DEPOSIT_RATE) / 100) * 100 };
}

export const formatArs = (amount: number) => `$ ${amount.toLocaleString('es-AR')}`;
