import { KAIRO_STORAGE_BUCKET, supabase } from './client';

const SIGNED_URL_TTL_SECONDS = 3600; // 1 hora

function dataUrlToBlob(dataUrl: string): { blob: Blob; contentType: string; ext: string } {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    throw new Error('Formato de imagen inválido.');
  }
  const contentType = match[1] || 'image/jpeg';
  const base64 = match[2];
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const ext = contentType.includes('png')
    ? 'png'
    : contentType.includes('webp')
      ? 'webp'
      : 'jpg';
  return { blob: new Blob([bytes], { type: contentType }), contentType, ext };
}

export function isDataImageUrl(value: string): boolean {
  return value.startsWith('data:image/');
}

/**
 * Sube una imagen data URL (comprimida) al bucket privado `kairo-media`
 * bajo `{userId}/{folder}/{itemId}.{ext}`. Devuelve la ruta en Storage.
 */
export async function uploadDataImageToStorage(params: {
  userId: string;
  folder: 'wardrobe' | 'meals' | 'grooming' | 'gym';
  itemId: string;
  dataUrl: string;
}): Promise<string> {
  if (!supabase) {
    throw new Error('Supabase no configurado.');
  }

  const { blob, contentType, ext } = dataUrlToBlob(params.dataUrl);
  const path = `${params.userId}/${params.folder}/${params.itemId}.${ext}`;

  const { error } = await supabase.storage.from(KAIRO_STORAGE_BUCKET).upload(path, blob, {
    contentType,
    upsert: true,
    cacheControl: '3600',
  });

  if (error) {
    throw new Error(`No se pudo subir la imagen a Storage: ${error.message}`);
  }

  return path;
}

/** Genera una URL firmada temporal para una ruta privada del bucket `kairo-media`. */
export async function createSignedMediaUrl(path: string): Promise<string> {
  if (!supabase || !path) return '';
  if (path.startsWith('http://') || path.startsWith('https://') || isDataImageUrl(path)) {
    return path;
  }

  const { data, error } = await supabase.storage
    .from(KAIRO_STORAGE_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);

  if (error || !data?.signedUrl) {
    return '';
  }
  return data.signedUrl;
}

/** Elimina un archivo del bucket `kairo-media` de forma segura. */
export async function deleteMediaFromStorage(path: string): Promise<void> {
  if (!supabase || !path || path.startsWith('http') || isDataImageUrl(path)) return;
  await supabase.storage.from(KAIRO_STORAGE_BUCKET).remove([path]);
}
