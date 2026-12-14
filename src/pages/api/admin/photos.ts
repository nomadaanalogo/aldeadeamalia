import type { APIRoute } from 'astro';
import { isAdmin } from '../../../lib/admin-auth';
import { addPhoto, getProperty, MAX_PHOTO_BYTES } from '../../../lib/properties-repo';

// Subida de una foto desde el panel (ya achicada en el navegador).
export const prerender = false;

const ALLOWED_TYPES = ['image/webp', 'image/jpeg'];

export const POST: APIRoute = async ({ request, cookies }) => {
  if (!(await isAdmin(cookies))) return new Response('No autorizado', { status: 401 });

  const form = await request.formData();
  const slug = String(form.get('slug') ?? '');
  const file = form.get('file');
  const alt = String(form.get('alt') ?? '').trim().slice(0, 160);

  if (!(await getProperty(slug, { includeHidden: true }))) return new Response('Casa inexistente', { status: 404 });
  if (!(file instanceof File)) return new Response('Falta la foto', { status: 400 });
  if (!ALLOWED_TYPES.includes(file.type)) return new Response('Formato no permitido', { status: 415 });
  if (file.size > MAX_PHOTO_BYTES) return new Response('Foto demasiado pesada', { status: 413 });

  await addPhoto(slug, { contentType: file.type, data: await file.arrayBuffer() }, alt);
  return new Response('ok');
};
