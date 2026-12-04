export function normalizeExternalImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Auto-fix Google Drive sharing links into direct renderable thumbnails
  const driveFileMatch = trimmed.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/);
  if (driveFileMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${driveFileMatch[1]}&sz=w1200`;
  }
  const driveIdMatch = trimmed.match(/drive\.google\.com\/(?:open|uc)\?.*id=([a-zA-Z0-9_-]+)/);
  if (driveIdMatch?.[1]) {
    return `https://drive.google.com/thumbnail?id=${driveIdMatch[1]}&sz=w1200`;
  }
  return trimmed;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('No se pudo leer el archivo.'));
    reader.readAsDataURL(file);
  });
}

export async function compressImageToDataUrl(file: File, maxDimension = 1280): Promise<string> {
  // Keep animated GIFs untouched if under 4MB
  if (file.type === 'image/gif' && file.size <= 4 * 1024 * 1024) {
    return readFileAsDataUrl(file);
  }

  const rawDataUrl = await readFileAsDataUrl(file);

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDimension || height > maxDimension) {
        const ratio = Math.min(maxDimension / width, maxDimension / height);
        width = Math.round(width * ratio);
        height = Math.round(height * ratio);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);

      // Keep PNG for transparent graphics if reasonably small; otherwise JPEG 0.84
      const preferPng = file.type === 'image/png' && file.size < 450 * 1024;
      const output = preferPng
        ? canvas.toDataURL('image/png')
        : canvas.toDataURL('image/jpeg', 0.84);
      resolve(output);
    };
    img.onerror = () => reject(new Error('No se pudo procesar la imagen seleccionada.'));
    img.src = rawDataUrl;
  });
}

export async function uploadLocalCardImage(
  file: File,
  auth: { adminToken?: string | null; adminCode?: string }
): Promise<string> {
  const dataUrl = await compressImageToDataUrl(file);
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (auth.adminToken) {
    headers['Authorization'] = `Bearer ${auth.adminToken}`;
  }
  if (auth.adminCode) {
    headers['x-admin-code'] = auth.adminCode;
  }

  const res = await fetch('/api/uploads', {
    method: 'POST',
    headers,
    body: JSON.stringify({ dataUrl }),
  });
  const data = await res.json();
  if (!res.ok || !data.url) {
    throw new Error(data.error || 'Error al subir la imagen.');
  }
  return String(data.url);
}
