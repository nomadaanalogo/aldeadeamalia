// Sube fotos desde el panel. Antes de mandarlas las achica en el navegador
// (máx. 1600 px, WebP): así pesan ~200-400 KB y cargan rápido en la web.

const MAX_SIDE = 1600;
const MAX_BYTES = 1_900_000;

async function toWebp(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.82, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob) break;
    // Safari viejo no sabe hacer WebP y devuelve PNG: en ese caso se usa JPEG.
    if (blob.type !== 'image/webp') {
      const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (jpeg && jpeg.size <= MAX_BYTES) return jpeg;
      continue;
    }
    if (blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('La foto es demasiado pesada.');
}

function altFromName(name: string): string {
  const base = name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  // Nombres de cámara (IMG 1234, DSC0001, WhatsApp Image...) no describen nada.
  return /^(img|dsc|pxl|whatsapp|image|foto|photo)?[\s\d]*$/i.test(base) || /whatsapp/i.test(base) ? '' : base;
}

/** Sube las fotos de a una. Devuelve los nombres de las que fallaron. */
export async function uploadPhotos(slug: string, files: File[], onProgress: (text: string) => void): Promise<string[]> {
  const failed: string[] = [];
  for (const [i, file] of files.entries()) {
    onProgress(`Subiendo foto ${i + 1} de ${files.length}…`);
    try {
      const image = await toWebp(file);
      const body = new FormData();
      body.set('slug', slug);
      body.set('alt', altFromName(file.name));
      body.set('file', image, 'foto');
      const response = await fetch('/api/admin/photos', { method: 'POST', body });
      if (!response.ok) throw new Error(await response.text());
    } catch (error) {
      console.error(error);
      failed.push(file.name);
    }
  }
  return failed;
}
