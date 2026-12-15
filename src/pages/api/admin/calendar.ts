import type { APIRoute } from 'astro';
import { isAdmin } from '../../../lib/admin-auth';
import { getCalendarData } from '../../../lib/admin-calendar';
import { getPropertyAvailability, mergedBusy } from '../../../lib/availability';
import { addDaysISO, diffNights, rangeHasConflict } from '../../../lib/date';
import { addBlock, deleteBlock } from '../../../lib/db';
import { bulkUpdateRates, getProperties, type RateMode } from '../../../lib/properties-repo';

/** Cambios hechos desde el calendario del panel. Siempre responde con el calendario actualizado. */
export const prerender = false;

const MAX_NIGHTS = 400;
const MODES: RateMode[] = ['set', 'add', 'subtract', 'clear'];

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!(await isAdmin(cookies))) return fail('Se cerró la sesión. Recargá la página y volvé a entrar.', 401);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body) return fail('Datos inválidos.', 400);

  const properties = await getProperties({ includeHidden: true });

  if (body.action === 'unblock') {
    const id = Number(body.id);
    if (!Number.isInteger(id)) return fail('Datos inválidos.', 400);
    await deleteBlock(id);
    return json(await getCalendarData(), 200);
  }

  // start = ingreso, end = salida (esa noche no se cuenta).
  const start = String(body.start ?? '');
  const end = String(body.end ?? '');
  if (!isDate(start) || !isDate(end) || end <= start) return fail('Elegí las fechas de nuevo.', 400);
  if (diffNights(start, end) > MAX_NIGHTS) return fail(`Elegí hasta ${MAX_NIGHTS} noches.`, 400);

  const asked = Array.isArray(body.houses) ? body.houses.map(String) : [];
  const houses = properties.filter((p) => asked.includes(p.slug));
  if (houses.length === 0) return fail('Elegí una casa.', 400);

  if (body.action === 'block') {
    const house = houses[0];
    const { ranges } = await getPropertyAvailability(house);
    if (rangeHasConflict(start, end, mergedBusy(ranges))) return fail('Alguna de esas noches ya está ocupada.', 409);
    await addBlock({ property: house.slug, start, end, source: 'manual', note: String(body.note ?? '').trim().slice(0, 200) });
    return json(await getCalendarData(), 200);
  }

  if (body.action === 'price') {
    const mode = body.mode as RateMode;
    const value = Math.round(Number(body.value) * 100) / 100;
    const weekdays = Array.isArray(body.weekdays) ? body.weekdays.map(Number) : undefined;
    if (!MODES.includes(mode)) return fail('Datos inválidos.', 400);
    if (mode !== 'clear' && !(value > 0 && value < 1_000_000)) return fail('Poné un precio válido.', 400);
    if (weekdays?.length === 0) return fail('Elegí al menos un día de la semana.', 400);
    await bulkUpdateRates(houses.map((p) => p.slug), start, addDaysISO(end, -1), mode, value, weekdays);
    return json(await getCalendarData(), 200);
  }

  return fail('Datos inválidos.', 400);
};

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'private, no-store' },
  });
}
const fail = (error: string, status: number) => json({ error }, status);
