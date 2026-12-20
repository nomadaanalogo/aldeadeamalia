import { env } from 'cloudflare:workers';
import { getSettings, loginLocked, recordLoginFailure, setSetting } from './db';

/**
 * Código de descuento para huéspedes. El código es el secreto DISCOUNT_CODE (en GitHub);
 * el porcentaje se cambia en Ajustes. Sin el secreto, la web no muestra el campo.
 */
export const DISCOUNT_PERCENT_KEY = 'discount:percent';
export const DEFAULT_DISCOUNT = 10;
export const MAX_DISCOUNT = 50;

export const discountCode = () => (env as { DISCOUNT_CODE?: string }).DISCOUNT_CODE?.trim() || '';
export const discountConfigured = () => Boolean(discountCode());

export async function getDiscountPercent(): Promise<number> {
  const saved = Number((await getSettings(DISCOUNT_PERCENT_KEY))[DISCOUNT_PERCENT_KEY]);
  return Number.isInteger(saved) && saved >= 1 && saved <= MAX_DISCOUNT ? saved : DEFAULT_DISCOUNT;
}

export const setDiscountPercent = (percent: number) => setSetting(DISCOUNT_PERCENT_KEY, String(percent));

/**
 * El porcentaje si el código vale; null si no. Mayúsculas y minúsculas dan igual.
 * Los intentos fallidos cuentan por conexión, igual que la contraseña del panel: un robot no puede probar miles.
 */
export async function checkDiscount(code: string, ip: string): Promise<number | null | 'locked'> {
  const key = `descuento:${ip}`;
  if (await loginLocked(key)) return 'locked';
  const expected = discountCode();
  if (expected && code.trim().toUpperCase() === expected.toUpperCase()) return getDiscountPercent();
  await recordLoginFailure(key);
  return null;
}
