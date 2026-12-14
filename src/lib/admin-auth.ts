import { env } from 'cloudflare:workers';
import type { AstroCookies } from 'astro';

/**
 * Login simple del panel /admin: una contraseña (secreto ADMIN_PASSWORD en Cloudflare)
 * y una cookie firmada con ella. Cambiar la contraseña invalida todas las sesiones.
 */

const COOKIE = 'aldea_admin';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 días

function adminPassword(): string | undefined {
  return (env as { ADMIN_PASSWORD?: string }).ADMIN_PASSWORD || undefined;
}

async function sign(value: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function isAdminConfigured(): boolean {
  return adminPassword() !== undefined;
}

export async function isAdmin(cookies: AstroCookies): Promise<boolean> {
  const password = adminPassword();
  const token = cookies.get(COOKIE)?.value;
  return Boolean(password && token && token === (await sign('admin', password)));
}

/** Devuelve true si la contraseña es correcta (y deja la sesión iniciada). */
export async function login(cookies: AstroCookies, attempt: string): Promise<boolean> {
  const password = adminPassword();
  if (!password || attempt !== password) return false;
  cookies.set(COOKIE, await sign('admin', password), {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/',
    maxAge: MAX_AGE_SECONDS,
  });
  return true;
}

export function logout(cookies: AstroCookies) {
  cookies.delete(COOKIE, { path: '/' });
}
