import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Category } from './types.js';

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

export function saveBase64Image(dataUrl: string): { url?: string; error?: string } {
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
  return { url: `/uploads/${filename}` };
}

export function embedLocalImagesInCategories(categories: Category[]): Category[] {
  return categories.map((cat) => ({
    ...cat,
    cards: cat.cards.map((card) => {
      if (!card.imageUrl || !card.imageUrl.startsWith('/uploads/')) {
        return card;
      }
      const filename = path.basename(card.imageUrl);
      const fullPath = path.join(UPLOADS_DIR, filename);
      if (!fs.existsSync(fullPath)) return card;
      try {
        const ext = path.extname(filename).replace('.', '').toLowerCase();
        const mime = EXT_TO_MIME[ext] || 'image/jpeg';
        const b64 = fs.readFileSync(fullPath).toString('base64');
        return {
          ...card,
          imageUrl: `data:${mime};base64,${b64}`,
        };
      } catch {
        return card;
      }
    }),
  }));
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
