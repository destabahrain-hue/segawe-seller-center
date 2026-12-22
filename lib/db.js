import { Pool } from 'pg';
import fs from 'node:fs';
import path from 'node:path';

let pool;
export function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false },
      max: 5,
    });
  }
  return pool;
}

export async function q(text, params = []) {
  const res = await getPool().query(text, params);
  return res.rows;
}

export async function one(text, params = []) {
  const rows = await q(text, params);
  return rows[0] || null;
}

// Kunci advisory bersama untuk migrasi, supaya replika lain yang menyala
// bersamaan menunggu, bukan menjalankan schema.sql berbarengan (deadlock).
const KUNCI_MIGRASI = 72115012;

async function migrasi() {
  const sql = fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf8');
  const c = await getPool().connect();
  let rusak = null;
  try {
    await c.query('SELECT pg_advisory_lock($1)', [KUNCI_MIGRASI]);
    try {
      await c.query(sql);
    } finally {
      await c.query('SELECT pg_advisory_unlock($1)', [KUNCI_MIGRASI]);
    }
  } catch (e) {
    rusak = e;
    throw e;
  } finally {
    // Koneksi yang galat dibuang dari pool supaya kunci sesi tidak ikut tertinggal.
    c.release(rusak || undefined);
  }
}

let siap = null;
// Sekali per proses: permintaan yang datang bersamaan memakai promise yang sama.
// Kalau gagal, promise dikosongkan supaya permintaan berikutnya mencoba lagi.
export function ensureSchema() {
  if (!siap) siap = migrasi().catch((e) => { siap = null; throw e; });
  return siap;
}

/**
 * Pelaku diambil otomatis dari sesi yang sedang masuk. Di luar permintaan
 * (penjadwal, antrean) cookies() melempar galat, jadi pelakunya kosong dan
 * sumbernya 'penjadwal'. auth diimpor dinamis karena auth sendiri mengimpor db.
 */
async function pelakuDariSesi() {
  try {
    const { sesi } = await import('./auth');
    const s = sesi();
    return s ? { id: s.id || null, nama: s.nama || null } : null;
  } catch { return null; }
}

export async function log(kind, message, { shopId = null, ok = true, pelaku, sumber, detail = null } = {}) {
  try {
    const p = pelaku === undefined ? await pelakuDariSesi() : pelaku;
    await q(
      `INSERT INTO activity_log (kind, shop_id, message, ok, pelaku_id, pelaku_nama, sumber, detail)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
      [kind, shopId, String(message).slice(0, 900), ok, p?.id || null, p?.nama || null,
       sumber || (p ? 'layar' : 'penjadwal'), detail ? JSON.stringify(detail) : null]);
  } catch { /* log tidak boleh menjatuhkan proses utama */ }
}
