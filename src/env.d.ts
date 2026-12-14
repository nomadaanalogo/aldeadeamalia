// Bindings y secretos de Cloudflare (ver wrangler.jsonc). Se tipan donde se usan (lib/db.ts, lib/admin-auth.ts).
declare module 'cloudflare:workers' {
  export const env: Record<string, unknown>;
}
