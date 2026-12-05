import { Pool } from 'pg';

let pool: Pool | null = null;
let cloudReady = false;

export function isCloudDbEnabled(): boolean {
  return cloudReady && pool !== null;
}

export async function initCloudDb(): Promise<boolean> {
  const connStr = process.env.DATABASE_URL?.trim();
  if (!connStr) {
    cloudReady = false;
    return false;
  }

  try {
    const isLocal =
      connStr.includes('localhost') || connStr.includes('127.0.0.1');

    pool = new Pool({
      connectionString: connStr,
      ssl: isLocal ? undefined : { rejectUnauthorized: false },
      max: 5,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });

    await pool.query(`
      CREATE TABLE IF NOT EXISTS quizarena_kv (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL,
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await pool.query(`
      CREATE TABLE IF NOT EXISTS quizarena_uploads (
        filename TEXT PRIMARY KEY,
        mime TEXT NOT NULL,
        data BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    cloudReady = true;
    console.log('☁️  PostgreSQL en la nube conectado (guardado permanente activo).');
    return true;
  } catch (err) {
    console.error('[db] No se pudo conectar a DATABASE_URL, usando disco local:', err);
    pool = null;
    cloudReady = false;
    return false;
  }
}

export async function cloudGetJson<T>(key: string): Promise<T | null> {
  if (!pool || !cloudReady) return null;
  try {
    const res = await pool.query<{ value: string }>(
      'SELECT value FROM quizarena_kv WHERE key = $1',
      [key]
    );
    if (res.rows.length === 0) return null;
    return JSON.parse(res.rows[0].value) as T;
  } catch (err) {
    console.error(`[db] Error reading key "${key}":`, err);
    return null;
  }
}

export async function cloudSetJson(key: string, value: unknown): Promise<void> {
  if (!pool || !cloudReady) return;
  try {
    const serialized = JSON.stringify(value);
    await pool.query(
      `INSERT INTO quizarena_kv (key, value, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (key)
       DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [key, serialized]
    );
  } catch (err) {
    console.error(`[db] Error writing key "${key}":`, err);
  }
}

export async function cloudSaveUpload(
  filename: string,
  mime: string,
  data: Buffer
): Promise<void> {
  if (!pool || !cloudReady) return;
  try {
    await pool.query(
      `INSERT INTO quizarena_uploads (filename, mime, data)
       VALUES ($1, $2, $3)
       ON CONFLICT (filename)
       DO UPDATE SET mime = EXCLUDED.mime, data = EXCLUDED.data`,
      [filename, mime, data]
    );
  } catch (err) {
    console.error(`[db] Error saving upload "${filename}":`, err);
  }
}

export async function cloudGetUpload(
  filename: string
): Promise<{ mime: string; data: Buffer } | null> {
  if (!pool || !cloudReady) return null;
  try {
    const res = await pool.query<{ mime: string; data: Buffer }>(
      'SELECT mime, data FROM quizarena_uploads WHERE filename = $1',
      [filename]
    );
    if (res.rows.length === 0) return null;
    return {
      mime: res.rows[0].mime,
      data: res.rows[0].data,
    };
  } catch (err) {
    console.error(`[db] Error reading upload "${filename}":`, err);
    return null;
  }
}
