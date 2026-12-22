import { NextResponse } from 'next/server';
import { ensureSchema } from '@/lib/db';
import { call } from '@/lib/shopee';
import { tokenHidup, tokoAktif } from '@/lib/tokens';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/**
 * Penguji endpoint Shopee yang HANYA MEMBACA. Tidak mengubah apa pun.
 * Hanya path "get_*" di daftar BOLEH yang bisa dipanggil.
 *
 *   /api/diagnosa-shopee  -> daftar ep + daftar toko
 *   /api/diagnosa-shopee?ep=ulasan&page_size=5&kosong=cursor
 *
 * Parameter selain toko/ep/metode/kosong/penuh diteruskan ke Shopee.
 * kosong=a,b: kirim a dan b walau kosong. metode=POST: parameter jadi
 * badan JSON. penuh=1: daftar tidak dipangkas.
 */
const BOLEH = {
  // dari dokumentasi resmi
  ulasan: '/api/v2/product/get_comment',
  // diturunkan dari nama modul, BELUM terbukti
  fs_slot: '/api/v2/shop_flash_sale/get_time_slot_id',
  fs_daftar: '/api/v2/shop_flash_sale/get_shop_flash_sale_list',
  fs_detail: '/api/v2/shop_flash_sale/get_shop_flash_sale',
  fs_item: '/api/v2/shop_flash_sale/get_shop_flash_sale_items',
  fs_syarat: '/api/v2/shop_flash_sale/get_item_criteria',
  kesehatan: '/api/v2/account_health/get_shop_performance',
  penalti: '/api/v2/account_health/get_penalty_point_history',
  telat: '/api/v2/account_health/get_late_orders',
  listing_masalah: '/api/v2/account_health/get_listings_with_issues',
};

const SISIH = new Set(['toko', 'ep', 'metode', 'kosong', 'penuh']);

/** Daftar panjang dipotong jadi lima, username pembeli disamarkan. */
const pangkas = (x, penuh) => {
  if (Array.isArray(x)) {
    const isi = (penuh ? x : x.slice(0, 5)).map((v) => pangkas(v, penuh));
    return !penuh && x.length > 5 ? { _jumlah: x.length, _lima_pertama: isi } : isi;
  }
  if (x && typeof x === 'object') {
    const o = {};
    for (const [k, v] of Object.entries(x)) {
      o[k] = k === 'buyer_username' ? '***' : pangkas(v, penuh);
    }
    return o;
  }
  return x;
};

export async function GET(req) {
  try {
    await ensureSchema();
    const u = new URL(req.url).searchParams;
    const toko = await tokoAktif();
    const daftarToko = toko.map((x) => ({ shop_id: Number(x.shop_id), nama: x.shop_name }));
    const ep = u.get('ep');

    if (!ep || !BOLEH[ep]) {
      return NextResponse.json({
        ok: false,
        pakai: '/api/diagnosa-shopee?ep=ulasan&page_size=5&kosong=cursor',
        ep_tersedia: BOLEH,
        toko: daftarToko,
      }, { status: ep ? 400 : 200, headers: { 'Cache-Control': 'no-store' } });
    }

    const pilih = u.get('toko') ? Number(u.get('toko')) : null;
    const t = pilih ? toko.find((x) => Number(x.shop_id) === pilih) : toko[0];
    if (!t) {
      return NextResponse.json({ ok: false, error: 'Toko tidak ketemu', toko: daftarToko }, { status: 400 });
    }

    const shopId = Number(t.shop_id);
    const token = await tokenHidup(shopId);
    const metode = u.get('metode') === 'POST' ? 'POST' : 'GET';
    const kosongBoleh = (u.get('kosong') || '').split(',').map((s) => s.trim()).filter(Boolean);

    const params = {};
    for (const [k, v] of u.entries()) if (!SISIH.has(k)) params[k] = v;
    for (const k of kosongBoleh) if (!(k in params)) params[k] = '';

    const epObj = { path: BOLEH[ep], method: metode, auth: 'shop' };
    const mulai = Date.now();
    let hasil;
    try {
      let json;
      if (metode === 'POST') {
        const body = {};
        for (const [k, v] of Object.entries(params)) {
          body[k] = v !== '' && Number.isFinite(Number(v)) ? Number(v) : v;
        }
        json = await call(epObj, { accessToken: token, shopId, body });
      } else {
        json = await call(epObj, { accessToken: token, shopId, params, kosongBoleh });
      }
      hasil = {
        ok: true,
        request_id: json.request_id || null,
        warning: json.warning || null,
        response: pangkas(json.response ?? json, u.get('penuh') === '1'),
      };
    } catch (e) {
      hasil = {
        ok: false,
        pesan: e.message,
        kode: e.shopeeCode || null,
        jenis: e.kind || null,
        detail: pangkas(e.respons ?? null, false),
      };
    }

    return NextResponse.json({
      toko: { shop_id: shopId, nama: t.shop_name },
      ep,
      path: epObj.path,
      metode,
      params_dikirim: params,
      ms: Date.now() - mulai,
      hasil,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return NextResponse.json(
      { ok: false, error: e.message, stack: String(e.stack || '').slice(0, 600) },
      { status: 500 });
  }
}
