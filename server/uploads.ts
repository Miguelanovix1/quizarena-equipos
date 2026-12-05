import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Category } from './types.js';
import { cloudGetUpload, cloudSaveUpload, isCloudDbEnabled } from './db.js';

export const UPLOADS_DIR = path.resolve(process.cwd(), 'data', 'uploads');

export function ensureUploadsDir(): void {
  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const EXT_TO_MIME: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
};

export function saveBase64Image(dataUrl: string): {
  url?: string;
  filename?: string;
  mime?: string;
  buffer?: Buffer;
  error?: string;
} {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
  if (!match) {
    return { error: 'Formato de imagen no válido.' };
  }
  const mime = match[1].toLowerCase();
  const ext = MIME_TO_EXT[mime];
  if (!ext) {
    return { error: 'Solo se admiten imágenes JPG, PNG, WEBP o GIF.' };
  }

  const buffer = Buffer.from(match[2], 'base64');
  if (buffer.length > 6 * 1024 * 1024) {
    return { error: 'La imagen es demasiado grande (máximo 6 MB).' };
  }

  ensureUploadsDir();
  const filename = `img-${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  const fullPath = path.join(UPLOADS_DIR, filename);
  fs.writeFileSync(fullPath, buffer);

  if (isCloudDbEnabled()) {
    cloudSaveUpload(filename, mime, buffer).catch((err) => {
      console.error('[uploads] Failed to mirror upload to cloud DB:', err);
    });
  }

  return { url: `/uploads/${filename}`, filename, mime, buffer };
}

export async function saveBase64ImageAsync(
  dataUrl: string
): Promise<{ url?: string; error?: string }> {
  const saved = saveBase64Image(dataUrl);
  if (saved.error || !saved.url || !saved.filename || !saved.mime || !saved.buffer) {
    return { error: saved.error || 'Error al guardar la imagen.' };
  }
  if (isCloudDbEnabled()) {
    await cloudSaveUpload(saved.filename, saved.mime, saved.buffer);
  }
  return { url: saved.url };
}

export async function getUploadFile(
  rawFilename: string
): Promise<{ mime: string; data: Buffer } | null> {
  const filename = path.basename(rawFilename);
  if (!filename || filename !== rawFilename) return null;

  const fullPath = path.join(UPLOADS_DIR, filename);
  if (fs.existsSync(fullPath)) {
    const ext = path.extname(filename).replace('.', '').toLowerCase();
    const mime = EXT_TO_MIME[ext] || 'image/jpeg';
    return { mime, data: fs.readFileSync(fullPath) };
  }

  if (isCloudDbEnabled()) {
    const fromCloud = await cloudGetUpload(filename);
    if (fromCloud) {
      try {
        ensureUploadsDir();
        fs.writeFileSync(fullPath, fromCloud.data);
      } catch {
        // cache write optional
      }
      return fromCloud;
    }
  }

  return null;
}

export async function embedLocalImagesInCategoriesAsync(
  categories: Category[]
): Promise<Category[]> {
  const result: Category[] = [];
  for (const cat of categories) {
    const nextCards = [];
    for (const card of cat.cards) {
      if (!card.imageUrl || !card.imageUrl.startsWith('/uploads/')) {
        nextCards.push(card);
        continue;
      }
      const filename = path.basename(card.imageUrl);
      const file = await getUploadFile(filename);
      if (file) {
        nextCards.push({
          ...card,
          imageUrl: `data:${file.mime};base64,${file.data.toString('base64')}`,
        });
      } else {
        nextCards.push(card);
      }
    }
    result.push({ ...cat, cards: nextCards });
  }
  return result;
}

export function materializeDataImagesInCategories(categories: Category[]): Category[] {
  return categories.map((cat) => ({
    ...cat,
    cards: cat.cards.map((card) => {
      if (!card.imageUrl || !card.imageUrl.startsWith('data:image/')) {
        return card;
      }
      const saved = saveBase64Image(card.imageUrl);
      if (saved.url) {
        return { ...card, imageUrl: saved.url };
      }
      return card;
    }),
  }));
}
