import { NextResponse } from 'next/server';
import { ensureSchema } from './db';
import { call } from './shopee';
import { tokenHidup, tokoAktif } from './tokens';
import { peranSekarang, bolehKelola } from './auth';

/**
 * Rute diagnosa baca-saja untuk endpoint yang namanya sudah dilihat tapi
 * parameter dan balasannya belum. Hanya kunci di `daftar` yang bisa dipanggil;
 * parameter diteruskan dari query string apa adanya, tidak ada yang ditebak.
 * Balasan Shopee dikembalikan mentah dan tidak disimpan.
 */
export async function jalankanDiagnosa(req, { judul, daftar }) {
  if (!bolehKelola(await peranSekarang())) {
    return NextResponse.json({ ok: false, error: 'Rute diagnosa hanya untuk peran yang boleh mengelola' }, { status: 403 });
  }
  await ensureSchema();
  const u = new URL(req.url);
  const kunci = u.searchParams.get('ep');
  const toko = await tokoAktif();

  if (!kunci || !daftar[kunci]) {
    return NextResponse.json({
      ok: !kunci, judul,
      pakai: `${u.pathname}?ep=<nama>&shop_id=<toko>&<parameter Shopee>`,
      catatan: 'Baca saja. Parameter selain ep, shop_id, dan metode diteruskan ke Shopee apa adanya. '
             + 'Tambahkan metode=POST bila Shopee menolak GET; parameternya lalu dikirim sebagai body JSON.',
      endpoint: Object.fromEntries(Object.entries(daftar).map(([k, ep]) => [k, ep.path])),
      toko: toko.map((t) => ({ shop_id: String(t.shop_id), nama: t.shop_name })),
      ...(kunci ? { galat: `ep "${kunci}" tidak ada di daftar` } : {}),
    }, { status: kunci ? 400 : 200 });
  }

  const shopId = u.searchParams.get('shop_id') || (toko[0] && String(toko[0].shop_id));
  if (!shopId) return NextResponse.json({ ok: false, error: 'Belum ada toko Shopee aktif' }, { status: 400 });
  const params = {};
  for (const [k, v] of u.searchParams) if (!['ep', 'shop_id', 'metode'].includes(k)) params[k] = v;
  const post = u.searchParams.get('metode') === 'POST';
  const ep = { ...daftar[kunci], method: post ? 'POST' : 'GET' };

  const mulai = Date.now();
  try {
    const token = await tokenHidup(shopId);
    const json = await call(ep, post
      ? { accessToken: token, shopId, body: params }
      : { accessToken: token, shopId, params });
    return NextResponse.json({ ok: true, ep: kunci, path: ep.path, metode: ep.method, shop_id: shopId, params,
                               ms: Date.now() - mulai, balasan: json });
  } catch (e) {
    return NextResponse.json({ ok: false, ep: kunci, path: ep.path, metode: ep.method, shop_id: shopId, params,
                               ms: Date.now() - mulai, galat: e.message, kode: e.shopeeCode || null,
                               respons: e.respons ?? null }, { status: 200 });
  }
}
