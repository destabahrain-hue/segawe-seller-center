import Shell from '../Shell';
import { Kpi, Kosong, Galat } from '../UI';
import { IChevL } from '../Icons';
import { Segar, TandaiBaca, MuatLama, KotakBalas } from './Kendali';
import TombolNotif from './Notif';
import Rincian from './Rincian';
import { GambarChat, VideoChat } from './Media';
import TanggapiBatalChat from './Batal';
import { PilihLabel, ChipLabel, TombolKutip, KelolaLabel } from './Label';
import { ensureSchema, q, one } from '@/lib/db';
import { peranSekarang, bolehUang, bolehRute } from '@/lib/auth';
import { muatPesan, labelJenis, PLATFORM, PLATFORM_SEMUA, SQL_MENUNGGU, statistikBalas, jejakChat } from '@/lib/chat';
import { muatPesan as muatPesanTiktok } from '@/lib/tiktok-chat';
import { PESAN_OTORISASI_ULANG } from '@/lib/tiktok-chat-murni';
import { daftarLabel, labelSatu, WARNA, SARAN } from '@/lib/chat-label';
import { num, rp } from '@/lib/fmt';

export const dynamic = 'force-dynamic';

/**
 * Kotak masuk chat pembeli semua toko Shopee dan TikTok Shop.
 *
 * Kiri daftar percakapan, kanan isi percakapan dan kotak balas. Di HP
 * dipecah: tanpa ?c= tampil daftar, dengan ?c= tampil percakapan.
 *
 * Data dibaca dari database. Segar (Kendali.js) menarik perubahan dari
 * Shopee selama halaman terbuka; percakapan yang dibuka dimuat ulang
 * pesannya kalau pesan terakhirnya belum pernah dimuat.
 *
 * Chat TikTok (lib/tiktok-chat.js) memakai tabel yang sama dengan
 * platform = 'tiktok'. Saklar marketplace (?mp=shopee,tiktok) menyaring
 * keduanya; tidak ada yang nyala = semua. Kartu pesanan masih khusus Shopee.
 */

const FILTER = [['semua', 'Semua'], ['belum', 'Belum dibalas'], ['unread', 'Belum dibaca']];
const URUT = [['terbaru', 'Terbaru'], ['terlama', 'Terlama']];
const MARKETPLACE = [['shopee', 'Shopee'], ['tiktok', 'TikTok Shop']];
const NAMA_MP = { shopee: 'Shopee', tiktok: 'TikTok Shop' };

/** ?mp=shopee,tiktok → daftar marketplace yang nyala (kosong = semua). */
const bacaMp = (v) => [...new Set(String(v || '').split(',').filter((x) => NAMA_MP[x]))];

const MENUNGGU = SQL_MENUNGGU;
const SEJAK = 'COALESCE(c.menunggu_sejak, c.terakhir_waktu)';

const ZONA = 'Asia/Jakarta';
const jamMenit = (d) => new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: ZONA });
const hariKunci = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(new Date(d));
const hariLabel = (d) => new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'short', timeZone: ZONA });

function waktuDaftar(d) {
  if (!d) return '';
  return hariKunci(d) === hariKunci(new Date()) ? jamMenit(d)
    : new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: ZONA });
}

function lama(d) {
  if (!d) return '';
  const m = Math.max(Math.round((Date.now() - new Date(d).getTime()) / 60000), 0);
  if (m < 60) return `${m} menit`;
  if (m < 48 * 60) return `${Math.round(m / 60)} jam`;
  return `${Math.round(m / 1440)} hari`;
}

function durasi(detik) {
  const m = Math.round(Number(detik) / 60);
  if (m < 1) return '< 1 menit';
  if (m < 60) return `${m} menit`;
  if (m < 48 * 60) return `${Math.round(m / 60)} jam`;
  return `${Math.round(m / 1440)} hari`;
}

/** Status pesanan TikTok (Order API 202309). */
const TAHAP_TIKTOK = {
  UNPAID: ['Belum dibayar', 'b-warn'], ON_HOLD: ['Ditahan', 'b-warn'], AWAITING_SHIPMENT: ['Perlu dikirim', 'b-info'],
  PARTIALLY_SHIPPING: ['Sebagian dikirim', 'b-info'], AWAITING_COLLECTION: ['Menunggu dijemput', 'b-info'],
  IN_TRANSIT: ['Dikirim', 'b-info'], DELIVERED: ['Terkirim', 'b-info'], COMPLETED: ['Selesai', 'b-pos'],
  CANCELLED: ['Batal', 'b-mute'],
};

function tahapPesanan(o) {
  if (o.tiktok) return TAHAP_TIKTOK[o.status] || [o.status || 'Pesanan', 'b-info'];
  if (o.status === 'UNPAID') return ['Belum dibayar', 'b-warn'];
  if (o.status === 'IN_CANCEL') return ['Pembatalan diajukan', 'b-warn'];
  if (o.status === 'CANCELLED') return ['Batal', 'b-mute'];
  if (o.status === 'TO_RETURN') return ['Pengembalian', 'b-neg'];
  if (o.status === 'COMPLETED') return ['Selesai', 'b-pos'];
  if (['SHIPPED', 'TO_CONFIRM_RECEIVE'].includes(o.status)) return ['Dikirim', 'b-info'];
  if (o.packed_at) return ['Siap dijemput', 'b-info'];
  if (o.printed_at) return ['Sedang dikemas', 'b-info'];
  return ['Pesanan baru', 'b-info'];
}

/** Bintang ulasan pembeli (1–5) dari Shopee. Angkanya ikut dibacakan, bukan hanya warna. */
function Bintang({ n }) {
  const v = Math.max(0, Math.min(5, Math.round(Number(n) || 0)));
  return (
    <small className="ch-bintang" title={`Pembeli memberi ${v} bintang`}>
      <span aria-hidden="true">{'★'.repeat(v)}<span className="kosong">{'★'.repeat(5 - v)}</span></span>
      <span className="sr">Rating pembeli {v} dari 5</span>
    </small>
  );
}

const tglJam = (d) => (d ? new Date(d).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: ZONA }) : '');

/** Cuplikan pesan untuk kutipan: teks, atau jenisnya kalau bukan teks. */
const cuplikanPesan = (m) => (m.isi_dibersihkan ? 'Pesan lama' : m.teks || `[${labelJenis(m.jenis)}]`);

function tautan(sp, ubah) {
  const p = new URLSearchParams();
  for (const k of ['mp', 'toko', 'f', 'label', 'urut', 'cari', 'c']) {
    const v = k in ubah ? ubah[k] : sp[k];
    if (v) p.set(k, v);
  }
  const s = p.toString();
  return s ? `/chat?${s}` : '/chat';
}

/** Label pengirim di bawah gelembung toko: siapa atau apa yang menulisnya. */
function asalPesan(m) {
  if (m.dikirim_oleh) return `Segawe · ${m.dikirim_oleh}`;
  if (m.platform === 'tiktok') {
    if (m.sumber === 'chatbot') return 'Robot TikTok';
    if (m.sumber === 'server') return 'Sistem TikTok';
    if (m.sumber === 'tiktok_customer_service') return 'CS TikTok';
    return 'TikTok Seller Center';
  }
  if (['auto_reply', 'offwork_autoreply'].includes(m.status)) return 'Balasan otomatis Shopee';
  if (m.sumber === 'chatbot') return 'Chatbot Shopee';
  if (m.sumber === 'openapi') return 'Lewat API';
  if (['server', 'crm', 'proactive_update'].includes(m.sumber)) return 'Sistem Shopee';
  return 'Seller Centre';
}

/**
 * bundle_message Shopee: pembungkus sesi FAQ/Chatbot Shopee. Isinya bukan teks,
 * melainkan content.messages (daftar message_id) dan shop_chat_bot_replied
 * (docs/shopee-chat/sellerchat-get_message.md). Pesan anggota yang ikut
 * tersimpan di percakapan ini ditampilkan ringkas di sini.
 */
function IsiBundle({ m, pesanPerId }) {
  const isi = m.isi || {};
  const ids = Array.isArray(isi.messages) ? isi.messages.map(String) : [];
  // isi.anggota: diambil lewat message_id_list (lib/chat.js lengkapiBundle).
  const ada = Array.isArray(isi.anggota) && isi.anggota.length
    ? isi.anggota : ids.map((id) => pesanPerId[id]).filter(Boolean);
  const dijawabBot = isi.shop_chat_bot_replied === true;
  return (
    <span className="ch-teks">
      <b>Pembeli memakai FAQ/Chatbot Shopee</b>
      {ids.length > 0 && <> · {ids.length} pesan</>}
      {dijawabBot && <> · dijawab Chatbot Shopee</>}
      {ada.length > 0 ? (
        <span style={{ display: 'grid', gap: 2, marginTop: 4 }}>
          {ada.map((x) => (
            <span key={x.message_id} style={{ fontSize: 13 }}>
              <b>{x.dari_pembeli ? 'Pembeli' : (x.sumber === 'chatbot' ? 'Chatbot Shopee' : 'Shopee')}:</b>{' '}
              {x.teks || `[${labelJenis(x.jenis)}]`}
            </span>
          ))}
        </span>
      ) : (
        <small className="t-mute" style={{ display: 'block', marginTop: 4 }}>
          Isi tanya-jawabnya belum termuat di Segawe. Lihat lengkapnya di Shopee Seller Centre.
        </small>
      )}
    </span>
  );
}

function IsiPesan({ m, produk, shopId, pesanPerId = {} }) {
  if (m.isi_dibersihkan) return <span className="t-mute">Isi pesan sudah dihapus (lebih dari 90 hari).</span>;
  const media = m.media || {};
  if (m.jenis === 'text') return <span className="ch-teks">{m.teks}</span>;
  if (m.jenis === 'bundle_message') return <IsiBundle m={m} pesanPerId={pesanPerId} />;
  if (m.jenis === 'image' && media.url) {
    // Gambar chat TikTok (pasar ID) hanya bisa dibuka dengan token toko: diambilkan server.
    const src = m.platform === 'tiktok'
      ? `/api/chat/gambar?shop_id=${encodeURIComponent(shopId)}&message_id=${encodeURIComponent(m.message_id)}` : media.url;
    return <GambarChat src={src} />;
  }
  if (m.jenis === 'sticker' && media.url) return <img className="ch-stiker" src={media.url} alt="Stiker" loading="lazy" />;
  if (m.jenis === 'video') {
    return media.video
      ? <VideoChat src={media.video} poster={media.thumb} />
      : <span className="t-mute">[Video]</span>;
  }
  if (m.jenis === 'item' && m.item_id) {
    const p = produk[m.item_id];
    return (
      <span className="ch-kartu">
        {p?.image_url ? <img src={p.image_url} alt="" loading="lazy" /> : <i aria-hidden="true" />}
        <span><b>{p?.name || `Produk ${m.item_id}`}</b><small>Kartu produk</small></span>
      </span>
    );
  }
  if (m.jenis === 'order' && m.order_sn) {
    return (
      <a className="ch-kartu" href={m.platform === 'tiktok' ? '/tiktok' : `/pesanan?cari=${encodeURIComponent(m.order_sn)}`}>
        <i aria-hidden="true" />
        <span><b>{m.order_sn}</b><small>{m.platform === 'tiktok' ? 'Kartu pesanan TikTok' : 'Kartu pesanan · buka di Pesanan'}</small></span>
      </a>
    );
  }
  if (m.teks) return <span className="ch-teks">{m.teks}</span>;
  return <span className="t-mute">[{labelJenis(m.jenis)}] belum bisa ditampilkan di sini</span>;
}

export default async function ChatPage({ searchParams }) {
  const sp = searchParams || {};
  const f = FILTER.some(([k]) => k === sp.f) ? sp.f : 'semua';
  // "Belum dibalas" bawaannya terlama dulu supaya yang paling lama menunggu tidak tertimbun.
  const urutBawaan = f === 'belum' ? 'terlama' : 'terbaru';
  const urut = URUT.some(([k]) => k === sp.urut) ? sp.urut : urutBawaan;
  const cari = String(sp.cari || '').trim().slice(0, 80);
  const mp = bacaMp(sp.mp);
  const platforms = mp.length ? mp : PLATFORM_SEMUA;
  const tokoPilih = /^\d+$/.test(String(sp.toko || '')) ? String(sp.toko) : null;
  const labelPilih = /^\d+$/.test(String(sp.label || '')) ? String(sp.label) : null;
  const [cShop, cConv] = String(sp.c || '').split(':');
  const buka = /^\d+$/.test(cShop || '') && /^\d+$/.test(cConv || '') ? { shopId: cShop, conv: cConv } : null;

  let galat = null;
  let toko = [], daftar = [], kpi = {}, pc = null, pesan = [], kirim = [], produk = {}, pesanan = null, template = [];
  let riwayat = null, galatMuat = null, sinkron = [];
  let label = [], labelPc = [], pesananPembeli = [], jejak = null, platformToko = {};
  const peran = await peranSekarang();
  const uang = bolehUang(peran);
  // Menanggapi pembatalan = aksi tulis ke Shopee; ikut izin halaman Pesanan.
  const bolehBatal = bolehRute(peran, '/pesanan');

  try {
    await ensureSchema();
    const tokoSemua = await q(`SELECT platform, shop_id, nama FROM toko_semua
                                WHERE platform = ANY($1) AND status = 'active' ORDER BY platform, nama`, [PLATFORM_SEMUA]);
    const namaToko = Object.fromEntries(tokoSemua.map((t) => [t.shop_id, t.nama]));
    platformToko = Object.fromEntries(tokoSemua.map((t) => [t.shop_id, t.platform]));
    toko = tokoSemua.filter((t) => platforms.includes(t.platform));

    if (buka && namaToko[buka.shopId]) {
      const pf = platformToko[buka.shopId];
      const ambilPc = () => one(`SELECT * FROM chat_percakapan WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3`,
        [pf, buka.shopId, buka.conv]);
      pc = await ambilPc();
      if (pc && pc.pesan_dimuat_id !== pc.terakhir_id) {
        try {
          await (pf === 'tiktok' ? muatPesanTiktok : muatPesan)(buka.shopId, buka.conv);
          pc = await ambilPc();
        } catch (e) { galatMuat = e.message; }
      }
    }

    const syarat = ['c.platform = ANY($1)', `c.shop_id IN (SELECT t.shop_id FROM toko_semua t WHERE t.platform = c.platform AND t.status = 'active')`];
    const nilai = [platforms];
    if (tokoPilih) { nilai.push(tokoPilih); syarat.push(`c.shop_id = $${nilai.length}`); }
    const syaratKpi = [...syarat];
    if (f === 'belum') syarat.push(MENUNGGU);
    if (f === 'unread') syarat.push('c.belum_dibaca > 0');
    if (labelPilih) {
      nilai.push(labelPilih);
      syarat.push(`EXISTS (SELECT 1 FROM chat_label_percakapan lp WHERE lp.platform = c.platform AND lp.shop_id = c.shop_id
        AND lp.conversation_id = c.conversation_id AND lp.label_id::text = $${nilai.length})`);
    }
    if (cari) {
      nilai.push(`%${cari}%`);
      const n = nilai.length;
      syarat.push(`(c.pembeli_username ILIKE $${n} OR c.terakhir_teks ILIKE $${n} OR EXISTS (
        SELECT 1 FROM chat_pesan p WHERE p.platform = c.platform AND p.shop_id = c.shop_id
          AND p.conversation_id = c.conversation_id AND (p.order_sn ILIKE $${n} OR p.teks ILIKE $${n})))`);
    }
    daftar = await q(`
      SELECT c.*, ${MENUNGGU} AS menunggu, ${SEJAK} AS sejak,
             (SELECT json_agg(json_build_object('id', l.id::text, 'nama', l.nama, 'warna', l.warna) ORDER BY lower(l.nama))
                FROM chat_label_percakapan lp JOIN chat_label l ON l.id = lp.label_id
               WHERE lp.platform = c.platform AND lp.shop_id = c.shop_id AND lp.conversation_id = c.conversation_id) AS label
        FROM chat_percakapan c WHERE ${syarat.join(' AND ')}
       ORDER BY ${f === 'belum' ? SEJAK : 'c.terakhir_waktu'} ${urut === 'terlama' ? 'ASC' : 'DESC'} NULLS LAST
       LIMIT 80`, nilai);
    for (const r of daftar) r.nama_toko = namaToko[r.shop_id] || r.shop_id;
    label = await daftarLabel();

    const nilaiKpi = nilai.slice(0, tokoPilih ? 2 : 1);
    kpi = await one(`
      SELECT COUNT(*) FILTER (WHERE ${MENUNGGU})::int AS menunggu,
             MIN(${SEJAK}) FILTER (WHERE ${MENUNGGU}) AS terlama,
             COUNT(*) FILTER (WHERE c.belum_dibaca > 0)::int AS belum_dibaca,
             COUNT(*) FILTER (WHERE c.terakhir_waktu >= date_trunc('day', now() AT TIME ZONE '${ZONA}') AT TIME ZONE '${ZONA}')::int AS hari_ini
        FROM chat_percakapan c WHERE ${syaratKpi.join(' AND ')}`, nilaiKpi);
    kpi.dari_nsc = (await one(`
      SELECT COUNT(*)::int AS n FROM chat_kirim
       WHERE platform = ANY($1) AND status = 'terkirim' ${tokoPilih ? 'AND shop_id = $2' : ''}
         AND dibuat >= date_trunc('day', now() AT TIME ZONE '${ZONA}') AT TIME ZONE '${ZONA}'`, nilaiKpi))?.n || 0;
    kpi.per_toko = Object.fromEntries((await q(`
      SELECT c.shop_id, COUNT(*)::int AS n FROM chat_percakapan c
       WHERE c.platform = ANY($1) AND ${MENUNGGU} GROUP BY 1`, [platforms])).map((r) => [r.shop_id, r.n]));
    sinkron = await q(`SELECT platform, shop_id, last_run, galat FROM chat_sinkron WHERE platform = ANY($1)`, [platforms]);
    jejak = await jejakChat();
    kpi.balas = await statistikBalas(tokoPilih, platforms);

    if (pc) {
      pc.nama_toko = namaToko[pc.shop_id] || pc.shop_id;
      const tiktok = pc.platform === 'tiktok';
      const kunci = [pc.platform, pc.shop_id, pc.conversation_id];
      // 'tersembunyi' = is_visible false di TikTok (mis. permintaan rating): tidak boleh ditampilkan ke CS.
      pesan = (await q(`SELECT * FROM chat_pesan WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3
                          AND COALESCE(status, '') <> 'tersembunyi'
                         ORDER BY dibuat DESC, message_id DESC LIMIT 200`, kunci)).reverse();
      kirim = await q(`SELECT kunci, jenis, teks, status, galat, oleh, dibuat FROM chat_kirim
                        WHERE platform = $1 AND shop_id = $2 AND conversation_id = $3
                          AND status IN ('proses', 'gagal', 'belum_pasti') AND dibuat > now() - interval '3 days'
                        ORDER BY dibuat`, kunci);
      const itemIds = [...new Set(pesan.map((m) => m.item_id).filter(Boolean))];
      if (itemIds.length && tiktok) {
        // Belum ada tabel produk TikTok; nama dan gambar diambil dari baris pesanan yang pernah memuatnya.
        produk = Object.fromEntries((await q(`SELECT DISTINCT ON (product_id) product_id AS id, product_name AS name, sku_image AS image_url
                                                FROM tiktok_order_items WHERE shop_id = $1 AND product_id = ANY($2)`,
          [pc.shop_id, itemIds])).map((p) => [p.id, p]));
      } else if (itemIds.length) {
        produk = Object.fromEntries((await q(`SELECT item_id::text AS id, name, image_url FROM products
                                               WHERE shop_id = $1 AND item_id::text = ANY($2)`,
          [Number(pc.shop_id), itemIds])).map((p) => [p.id, p]));
      }
      const sn = [...pesan].reverse().find((m) => m.order_sn)?.order_sn;
      if (sn && !tiktok) {
        pesanan = await one(`SELECT order_sn, status, carrier, total_amount, created_time FROM orders
                              WHERE shop_id = $1 AND order_sn = $2`, [Number(pc.shop_id), sn]) || { order_sn: sn };
      }
      template = await q(`SELECT id, shop_id, judul, isi FROM chat_template
                           WHERE platform = $1 AND (shop_id IS NULL OR shop_id = $2)
                           ORDER BY shop_id IS NULL, lower(judul)`, [PLATFORM, pc.shop_id]);
      labelPc = await labelSatu(pc.shop_id, pc.conversation_id, pc.platform);
      const snDisebut = [...new Set(pesan.map((m) => m.order_sn).filter(Boolean))];
      if (tiktok && (pc.pembeli_id || snDisebut.length)) {
        // pembeli_id chat = sidik user_id pembeli, sama dengan tiktok_orders.pembeli_id.
        pesananPembeli = await q(`
          SELECT o.order_id AS id, o.order_id AS order_sn, o.status, o.shipping_provider AS carrier, o.total_amount,
                 o.create_time AS created_time, NULL::timestamptz AS completed_at, NULL AS printed_at, NULL AS packed_at,
                 NULL AS buyer_paid, true AS tiktok,
                 o.tracking_number AS tracking_no, NULL AS tracking_status, '[]'::jsonb AS tracking_info,
                 o.bayar_time AS paid_at, o.batas_kirim AS ship_by_date, o.dicetak_at AS w_cetak,
                 o.atur_kirim_at AS ship_arranged_at, o.packed_at AS w_kemas, o.rts_time AS ship_time,
                 o.collection_time AS w_jemput,
                 COALESCE((SELECT json_agg(json_build_object('nama', i.product_name, 'sku', i.seller_sku,
                                   'qty', 1, 'harga', i.sale_price, 'gambar', i.sku_image) ORDER BY i.line_item_id)
                             FROM tiktok_order_items i WHERE i.order_id = o.order_id), '[]') AS item
            FROM tiktok_orders o
           WHERE o.shop_id = $1 AND (($2::text IS NOT NULL AND o.pembeli_id = $2) OR o.order_id = ANY($3))
           ORDER BY o.create_time DESC NULLS LAST LIMIT 5`,
          [pc.shop_id, pc.pembeli_id || null, snDisebut]);
      } else if (pc.pembeli_id || snDisebut.length) {
        // rating: bintang ulasan Shopee (get_comment, ditarik lib/ulasan.js) per barang pesanan ini.
        // cancel_reason: alasan pembeli saat status IN_CANCEL (lihat TanggapiBatalChat).
        pesananPembeli = await q(`
          SELECT o.id, o.order_sn, o.status, o.carrier, o.total_amount, o.created_time, o.completed_at,
                 o.printed_at, o.packed_at, e.buyer_paid, o.cancel_reason,
                 o.tracking_no, o.tracking_status, o.tracking_info, o.paid_at, o.ship_by_date,
                 o.printed_at AS w_cetak, o.ship_arranged_at, o.packed_at AS w_kemas, o.ship_time, NULL AS w_jemput,
                 COALESCE((SELECT json_agg(json_build_object('nama', i.item_name, 'sku', COALESCE(i.model_sku, i.item_sku),
                                   'qty', i.qty, 'harga', i.price, 'gambar', i.image_url,
                                   'rating', (SELECT u.rating FROM ulasan u
                                               WHERE u.shop_id = o.shop_id AND u.order_sn = o.order_sn
                                                 AND (i.item_id IS NULL OR u.item_id = i.item_id)
                                               ORDER BY u.dibuat DESC NULLS LAST LIMIT 1)) ORDER BY i.id)
                             FROM order_items i WHERE i.order_id = o.id), '[]') AS item
            FROM orders o LEFT JOIN order_escrow e ON e.order_id = o.id
           WHERE o.shop_id = $1 AND (($2::text IS NOT NULL AND o.pembeli_id = $2) OR o.order_sn = ANY($3))
           ORDER BY o.created_time DESC NULLS LAST LIMIT 5`,
          [Number(pc.shop_id), pc.pembeli_id || null, snDisebut]);
      }
      if (pc.pembeli_id) {
        riwayat = tiktok
          ? await one(`SELECT COUNT(*)::int AS n FROM tiktok_orders WHERE shop_id = $1 AND pembeli_id = $2`, [pc.shop_id, pc.pembeli_id])
          : await one(`SELECT COUNT(*)::int AS n FROM orders WHERE shop_id = $1 AND pembeli_id = $2`,
            [Number(pc.shop_id), pc.pembeli_id]);
      }
    }
  } catch (e) {
    galat = { pesan: e.message, detail: e.stack?.split('\n').slice(0, 3).join('\n') };
  }

  const galatSinkron = sinkron.filter((s) => s.galat);
  const perluOtorisasi = galatSinkron.some((s) => String(s.galat).includes(PESAN_OTORISASI_ULANG));
  const pcTiktok = pc?.platform === 'tiktok';
  const namaMpPc = pc ? NAMA_MP[pc.platform] || pc.platform : '';
  const terakhirSinkron = sinkron.map((s) => s.last_run).filter(Boolean).sort().pop();
  const kosongSemua = !galat && !daftar.length && !cari && f === 'semua' && !tokoPilih && !labelPilih;
  const pesanPerId = Object.fromEntries(pesan.map((m) => [m.message_id, m]));

  return (
    <Shell judul="Chat Pembeli" rute="/chat" kanan={<><Segar jejak={jejak} /><TombolNotif kelas="ch-notif-atas" /><a className="btn btn-sm ch-ke-tpl" href="/chat/template">Template balasan</a></>}>
      {galat && <Galat judul="Halaman Chat gagal dimuat" pesan={galat.pesan} detail={galat.detail} />}
      {!galat && <>
        {!pc && <div className="ch-notif-hp"><TombolNotif /></div>}
        <div className={'kpi-row ch-kpi' + (pc ? ' ch-hp-sembunyi' : '')}>
          <Kpi label="Belum dibalas" nilai={num(kpi.menunggu || 0)}
               warna={kpi.menunggu ? 'var(--neg)' : undefined}
               sub={kpi.terlama ? `terlama ${lama(kpi.terlama)}` : 'tidak ada yang menunggu'} />
          <Kpi label="Waktu balas biasanya" nilai={kpi.balas?.median_detik != null ? durasi(kpi.balas.median_detik) : '–'}
               sub={kpi.balas?.giliran ? `median 7 hari · ${num(kpi.balas.giliran)} chat masuk` : 'belum ada chat 7 hari'} />
          <Kpi label="Dibalas ≤ 12 jam" nilai={kpi.balas?.layak ? `${Math.round((kpi.balas.tepat / kpi.balas.layak) * 100)}%` : '–'}
               warna={kpi.balas?.layak && kpi.balas.tepat / kpi.balas.layak < 0.8 ? 'var(--neg)' : undefined}
               sub={`7 hari · hitungan Segawe, bukan angka resmi ${platforms.length === 1 ? NAMA_MP[platforms[0]] : 'marketplace'}`} />
          <Kpi label="Percakapan aktif hari ini" nilai={num(kpi.hari_ini || 0)}
               sub={`${num(kpi.dari_nsc || 0)} dibalas dari Segawe · ${tokoPilih ? 'toko yang dipilih' : `${num(toko.length)} toko`}`} />
        </div>

        <nav className={'ch-mp filter-vals' + (pc ? ' ch-hp-sembunyi' : '')} aria-label="Saringan marketplace">
          <span className="t-mute">Marketplace</span>
          {MARKETPLACE.map(([k, nama]) => {
            const nyala = mp.includes(k);
            const lain = nyala ? mp.filter((x) => x !== k) : [...mp, k];
            // Toko yang dipilih ikut dilepas kalau marketplacenya dimatikan.
            const lepasToko = tokoPilih && lain.length && !lain.includes(platformToko[tokoPilih]);
            return (
              <a key={k} className="chip" aria-pressed={nyala}
                 href={tautan(sp, { mp: lain.join(',') || null, c: null, ...(lepasToko ? { toko: null } : {}) })}>{nama}</a>
            );
          })}
          {!mp.length && <span className="t-mute ch-mp-catatan">tidak ada yang dipilih = semua</span>}
        </nav>

        <nav className={'ch-toko filter-vals' + (pc ? ' ch-hp-sembunyi' : '')} aria-label="Saringan toko">
          <a className="chip" aria-pressed={!tokoPilih} href={tautan(sp, { toko: null, c: null })}>Semua toko</a>
          {toko.map((t) => (
            <a key={t.shop_id} className="chip" aria-pressed={tokoPilih === t.shop_id}
               href={tautan(sp, { toko: t.shop_id, c: null })}>
              {t.nama}{t.platform === 'tiktok' ? ' (TikTok Shop)' : ''}
              {kpi.per_toko?.[t.shop_id] ? <span className="n">{kpi.per_toko[t.shop_id]}</span> : null}
            </a>
          ))}
        </nav>

        {galatSinkron.length > 0 && (
          <p className="ch-peringatan">
            Gagal menarik chat dari {galatSinkron.length} toko: {[...new Set(galatSinkron.map((s) => s.galat))].join(' · ').slice(0, 300)}
            {perluOtorisasi && <> <a href="/tiktok">Buka Toko Terhubung › TikTok Shop</a></>}
          </p>
        )}

        <div className={'ch-tata' + (pc ? ' ada-buka' : '')}>
          <section className="card ch-daftar" aria-label="Daftar percakapan">
            <form className="ch-cari" action="/chat" method="get">
              {tokoPilih && <input type="hidden" name="toko" value={tokoPilih} />}
              {mp.length > 0 && <input type="hidden" name="mp" value={mp.join(',')} />}
              {f !== 'semua' && <input type="hidden" name="f" value={f} />}
              {labelPilih && <input type="hidden" name="label" value={labelPilih} />}
              {urut !== urutBawaan && <input type="hidden" name="urut" value={urut} />}
              <label className="sr" htmlFor="ch-cari">Cari pembeli, isi chat, atau no. pesanan</label>
              <input id="ch-cari" name="cari" type="search" defaultValue={cari}
                     placeholder="Cari pembeli, isi chat, no. pesanan" />
            </form>
            <div className="ch-filter filter-vals">
              {FILTER.map(([k, label]) => (
                <a key={k} className="chip" aria-pressed={f === k} href={tautan(sp, { f: k === 'semua' ? null : k, c: null })}>
                  {label}{k === 'belum' && kpi.menunggu ? <span className="n">{kpi.menunggu}</span> : null}
                </a>
              ))}
            </div>
            {label.length > 0 && (
              <div className="ch-label-saring" role="group" aria-label="Saring menurut label">
                <span className="t-mute">Label</span>
                <a className="chip" aria-pressed={!labelPilih} href={tautan(sp, { label: null, c: null })}>Semua</a>
                {label.map((l) => (
                  <a key={l.id} className="chip" aria-pressed={labelPilih === l.id} href={tautan(sp, { label: l.id, c: null })}>
                    <i style={{ background: l.warna }} aria-hidden="true" />{l.nama}
                    {l.jumlah ? <span className="n">{l.jumlah}</span> : null}
                  </a>
                ))}
                <KelolaLabel semua={label} />
              </div>
            )}
            <div className="ch-urut" role="group" aria-label="Urutkan percakapan">
              <span className="t-mute">Urutkan</span>
              {URUT.map(([k, label]) => (
                <a key={k} className="chip" aria-pressed={urut === k}
                   href={tautan(sp, { urut: k === urutBawaan ? null : k, c: null })}>{label}</a>
              ))}
            </div>
            {kosongSemua && (
              <Kosong judul="Belum ada percakapan tersimpan"
                      anak={terakhirSinkron ? 'Chat ditarik tiap menit selama halaman ini terbuka.'
                        : 'Chat sedang ditarik pertama kali dari marketplace. Halaman ini memuat ulang sendiri.'} />
            )}
            {!kosongSemua && !daftar.length && <p className="ch-kosong">Tidak ada percakapan yang cocok.</p>}
            <ul className="ch-list">
              {daftar.map((r) => {
                const aktif = pc && pc.shop_id === r.shop_id && pc.conversation_id === r.conversation_id;
                return (
                  <li key={`${r.shop_id}:${r.conversation_id}`}>
                    <a href={tautan(sp, { c: `${r.shop_id}:${r.conversation_id}` })} className={'ch-baris' + (aktif ? ' aktif' : '')}
                       aria-current={aktif ? 'true' : undefined}>
                      <span className="ch-b-atas">
                        <b>{r.pembeli_username || 'Pembeli'}</b>
                        <time>{waktuDaftar(r.terakhir_waktu)}</time>
                        {r.belum_dibaca > 0 && <span className="ch-unread" aria-label={`${r.belum_dibaca} belum dibaca`}>{r.belum_dibaca}</span>}
                      </span>
                      <span className="ch-b-toko">{r.nama_toko}{r.platform === 'tiktok' ? ' · TikTok Shop' : ''}</span>
                      <span className="ch-b-teks">{r.terakhir_dari_pembeli === false ? 'Toko: ' : ''}{r.terakhir_teks || ''}</span>
                      {(r.menunggu || r.label?.length > 0) && (
                        <span className="ch-b-tanda">
                          {r.label?.map((l) => <ChipLabel key={l.id} l={l} />)}
                          {r.menunggu && <span className="ch-tunggu">Menunggu {lama(r.sejak)}</span>}
                        </span>
                      )}
                    </a>
                  </li>
                );
              })}
            </ul>
            {daftar.length === 80 && <p className="ch-kosong">Menampilkan 80 percakapan teratas. Pakai pencarian untuk yang lebih lama.</p>}
          </section>

          <section className="card ch-panel" aria-label="Isi percakapan">
            {!pc && (
              <div className="ch-pilih">
                {buka ? 'Percakapan tidak ditemukan.' : 'Pilih percakapan di sebelah kiri untuk membaca dan membalas.'}
              </div>
            )}
            {pc && <>
              <header className="ch-kepala">
                <a className="btn btn-sm ch-kembali" aria-label="Kembali ke daftar percakapan" href={tautan(sp, { c: null })}><IChevL /> <span>Daftar</span></a>
                <span className="ch-avatar" aria-hidden="true">
                  {pc.pembeli_avatar ? <img src={pc.pembeli_avatar} alt="" /> : (pc.pembeli_username || '?')[0].toUpperCase()}
                </span>
                <span className="ch-siapa">
                  <b>{pc.pembeli_username || 'Pembeli'}</b>
                  <small>{pc.nama_toko} · {namaMpPc}{riwayat?.n ? ` · ${num(riwayat.n)} pesanan di toko ini` : ''}</small>
                  {labelPc.length > 0 && <span className="ch-label-baris">{labelPc.map((l) => <ChipLabel key={l.id} l={l} />)}</span>}
                </span>
                <PilihLabel shopId={pc.shop_id} conv={pc.conversation_id} semua={label.map(({ id, nama, warna }) => ({ id, nama, warna }))}
                            terpasang={labelPc} saran={SARAN} warna={WARNA} />
                {(pc.menunggu_sejak || (pc.pesan_dimuat_id !== pc.terakhir_id && pc.terakhir_dari_pembeli)) && (
                  <span className="ch-tunggu">Menunggu {lama(pc.menunggu_sejak || pc.terakhir_waktu)}</span>
                )}
              </header>

              {pesanan && !pesananPembeli.length && (
                <div className="ch-pesanan">
                  <span>Pesanan <b>{pesanan.order_sn}</b>
                    {pesanan.status ? ` · ${pesanan.status}` : ''}{pesanan.carrier ? ` · ${pesanan.carrier}` : ''}
                    {uang && pesanan.total_amount != null ? ` · ${rp(pesanan.total_amount)}` : ''}</span>
                  <a href={`/pesanan?cari=${encodeURIComponent(pesanan.order_sn)}`}>Buka di Pesanan</a>
                </div>
              )}

              {galatMuat && (
                <p className="ch-peringatan">Pesan terbaru gagal dimuat dari {namaMpPc}: {galatMuat}
                  {galatMuat.includes(PESAN_OTORISASI_ULANG) && <> <a href="/tiktok">Buka Toko Terhubung › TikTok Shop</a></>}</p>
              )}
              {pcTiktok && pc.bisa_kirim === false && (
                <p className="ch-peringatan">TikTok tidak mengizinkan pesan baru di percakapan ini: percakapan sudah ditutup
                  atau di luar jendela balas. Balasan baru bisa dikirim setelah pembeli menulis lagi.</p>
              )}
              <TandaiBaca shopId={pc.shop_id} conv={pc.conversation_id} perlu={pc.belum_dibaca > 0} marketplace={namaMpPc} />

              <div className="ch-pesan" tabIndex={0} aria-label="Pesan">
                {/* column-reverse: gulungan mulai dari pesan terbaru tanpa JavaScript */}
                <div className="ch-pesan-isi">
                  {!pc.pesan_tertua_habis && pesan.length > 0 && (
                    <MuatLama shopId={pc.shop_id} conv={pc.conversation_id} />
                  )}
                  {pesan.map((m, i) => {
                    const hariBaru = i === 0 || hariKunci(m.dibuat) !== hariKunci(pesan[i - 1].dibuat);
                    const sistem = ['notification', 'crm_order_rate', 'lihat_produk', 'lihat_pesanan'].includes(m.jenis);
                    return (
                      <div key={m.message_id} className="ch-m-blok">
                        {hariBaru && <div className="ch-hari">{hariLabel(m.dibuat)}</div>}
                        {sistem ? (
                          <div className="ch-sistem">
                            {m.jenis === 'crm_order_rate' ? 'Shopee mengirim pengingat ulasan pesanan'
                              : m.jenis === 'lihat_produk' ? `Pembeli sedang melihat produk ${produk[m.item_id]?.name || m.item_id || ''}`
                              : m.jenis === 'lihat_pesanan' ? `Pembeli sedang melihat pesanan ${m.order_sn || ''}`
                              : (m.teks || labelJenis(m.jenis))}
                            {' · '}{jamMenit(m.dibuat)}
                          </div>
                        ) : (
                          <div className={'ch-m ' + (m.dari_pembeli ? 'pembeli' : 'toko')
                            + (!m.dari_pembeli && ['auto_reply', 'offwork_autoreply'].includes(m.status) ? ' otomatis' : '')}>
                            <div className="ch-gelembung">
                              {m.kutip_id && (
                                <span className="ch-kutipan">
                                  <small>{pesanPerId[m.kutip_id] ? (pesanPerId[m.kutip_id].dari_pembeli ? 'Pembeli' : 'Toko') : 'Pesan dikutip'}</small>
                                  {pesanPerId[m.kutip_id] ? cuplikanPesan(pesanPerId[m.kutip_id]) : 'Pesan lama yang belum dimuat'}
                                </span>
                              )}
                              <IsiPesan m={m} produk={produk} shopId={pc.shop_id} pesanPerId={pesanPerId} />
                            </div>
                            <div className="ch-meta">
                              {!m.isi_dibersihkan && <TombolKutip teks={cuplikanPesan(m)} dari={m.dari_pembeli ? (pc.pembeli_username || 'pembeli') : 'toko'} />}
                              {!m.dari_pembeli && <span>{asalPesan(m)}</span>}
                              <time>{jamMenit(m.dibuat)}</time>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {kirim.map((k) => (
                    <div key={k.kunci} className={'ch-m toko ch-kirim-' + k.status}>
                      <div className="ch-gelembung">{k.jenis === 'image' ? '[Gambar]' : k.jenis === 'video' ? '[Video]' : k.teks}</div>
                      <div className="ch-meta">
                        <span>
                          {k.status === 'belum_pasti' && `Belum pasti terkirim. Jangan kirim ulang dulu; status dicocokkan saat percakapan dimuat lagi, atau periksa di ${pcTiktok ? 'TikTok Seller Center' : 'Seller Centre'}.`}
                          {k.status === 'gagal' && `Gagal: ${k.galat || `ditolak ${namaMpPc}`}. Boleh dikirim ulang.`}
                          {k.status === 'proses' && 'Sedang dikirim…'}
                        </span>
                        <time>{jamMenit(k.dibuat)}{k.oleh ? ` · ${k.oleh}` : ''}</time>
                      </div>
                    </div>
                  ))}
                  {!pesan.length && <p className="ch-kosong">Belum ada pesan yang dimuat.</p>}
                </div>
              </div>

              <KotakBalas shopId={pc.shop_id} conv={pc.conversation_id} template={template.map((t) => ({ id: String(t.id), shop_id: t.shop_id, judul: t.judul, isi: t.isi }))}
                          pembeli={pc.pembeli_username || ''} toko={pc.nama_toko || ''} platform={pc.platform} />
            </>}
          </section>

          {pc && (
            <aside className="card ch-info" aria-labelledby="ch-info-judul">
              <h2 id="ch-info-judul">Pesanan pembeli</h2>
              {!pesananPembeli.length && (
                <p className="ch-kosong">
                  {pc.pembeli_id || pesan.some((m) => m.order_sn) ? 'Belum ada pesanan pembeli ini yang tersimpan di Segawe.'
                    : 'Pesanan belum bisa dicocokkan: pembeli ini belum pernah memesan, atau pesanannya belum tersinkron.'}
                </p>
              )}
              {pesananPembeli.map((o) => {
                const [tahap, warnaTahap] = tahapPesanan(o);
                const bayar = Number(o.buyer_paid) > 0 ? o.buyer_paid : o.total_amount;
                return (
                  <article key={o.id} className="ch-ord">
                    <header>
                      <span className={'badge ' + warnaTahap}>{tahap}</span>
                      <time>{tglJam(o.created_time)}</time>
                    </header>
                    <p className="ch-ord-sn">{o.order_sn}</p>
                    <ul className="ch-ord-item">
                      {o.item.map((it, i) => (
                        <li key={i}>
                          {it.gambar ? <img src={it.gambar} alt="" loading="lazy" /> : <i aria-hidden="true" />}
                          <span>
                            <b>{it.nama || 'Produk'}</b>
                            {it.sku && <small>SKU {it.sku}</small>}
                            <small className="ch-ord-qty">{uang && it.harga != null ? `${rp(it.harga)} · ` : ''}x{num(it.qty)}</small>
                            {it.rating != null && <Bintang n={it.rating} />}
                          </span>
                        </li>
                      ))}
                    </ul>
                    <dl>
                      {uang && bayar != null && <><dt>Jumlah pembayaran</dt><dd className="ch-ord-uang">{rp(bayar)}</dd></>}
                      {o.carrier && <><dt>Jasa kirim</dt><dd>{o.carrier}</dd></>}
                      {o.completed_at && <><dt>Pesanan selesai</dt><dd>{tglJam(o.completed_at)}</dd></>}
                    </dl>
                    {!o.tiktok && o.status === 'IN_CANCEL' && (
                      <TanggapiBatalChat shopId={String(pc.shop_id)} orderSn={String(o.order_sn)}
                                         alasan={o.cancel_reason || ''} boleh={bolehBatal} />
                    )}
                    {/* Rincian dibuka di tempat: kartu berganti jadi status pengiriman, halaman tetap di Chat. */}
                    <Rincian tiktok={!!o.tiktok} shopId={String(pc.shop_id)} orderId={String(o.order_sn)}
                             jejakAwal={o.tiktok ? [] : (Array.isArray(o.tracking_info) ? o.tracking_info : [])}
                             atas={<>
                               <p className="ch-rinci-k">Kurir &amp; resi</p>
                               <p className="ch-rinci-v">{o.carrier || 'Kurir belum ditentukan'}</p>
                               <p className="ch-rinci-resi">{o.tracking_no || 'Belum ada resi'}</p>
                               {o.tracking_status && <p className="ch-rinci-status">{o.tracking_status}</p>}
                             </>}>
                      <p className="ch-rinci-k">Waktu</p>
                      <dl>
                        {[
                          ['Dibuat', o.created_time], ['Dibayar', o.paid_at], ['Batas kirim', o.ship_by_date],
                          ['Resi dicetak', o.w_cetak], ['Diatur kirim', o.ship_arranged_at], ['Dikemas', o.w_kemas],
                          ['Dikirim', o.ship_time], ['Dijemput', o.w_jemput], ['Selesai', o.completed_at],
                        ].filter(([, w]) => w).flatMap(([k, w]) => [
                          <dt key={k + 'k'}>{k}</dt>, <dd key={k + 'v'}>{tglJam(w)}</dd>,
                        ])}
                      </dl>
                      {!o.tiktok && <a href={`/pesanan?cari=${encodeURIComponent(o.order_sn)}`}>Buka di halaman Pesanan</a>}
                    </Rincian>
                  </article>
                );
              })}
            </aside>
          )}
        </div>

      </>}
    </Shell>
  );
}
