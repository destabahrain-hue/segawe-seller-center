import { q } from './db';
import { barisAnalitik } from './analitik';
import { opexBulan } from './opex';

const jkt = (s) => new Date(`${s}T00:00:00+07:00`);

/**
 * Bahan tambahan Laporan Bulanan (SELURUH-FITUR.md bagian 4, Laba Rugi).
 * Basis "semua transaksi" memakai pesanan yang DIBUAT bulan ini (mesin
 * Analitik); basis "sudah cair" tetap angka laporan lama (L) yang dikirim
 * pemanggil. Iklan dan beban operasional sama di kedua basis.
 */
export async function bahanLabaRugi({ dari, sampai, L, pot }) {
  const rows = await barisAnalitik({ dari: jkt(dari), sampai: jkt(sampai) });
  const iklanHari = await q(`
    SELECT to_char(day, 'YYYY-MM-DD') AS tgl, SUM(n)::float AS n FROM (
      SELECT day, expense AS n FROM ad_spend WHERE day >= $1::date AND day < $2::date
      UNION ALL SELECT day, biaya FROM tiktok_ad_spend WHERE day >= $1::date AND day < $2::date) x
     GROUP BY day ORDER BY day`, [dari, sampai]);
  const pemasukan = await q(`SELECT kategori, COALESCE(SUM(nominal), 0)::float AS n FROM pemasukan
                              WHERE tanggal >= $1::date AND tanggal < $2::date GROUP BY 1`, [dari, sampai]).catch(() => []);

  const sah = rows.filter((r) => !r.batal);
  const omzet = sah.reduce((s, r) => s + r.nilai, 0);
  const potongan = sah.reduce((s, r) => s + r.potongan, 0);
  const potonganTaksir = sah.filter((r) => r.taksir).reduce((s, r) => s + r.potongan, 0);
  const berHpp = sah.filter((r) => r.hpp !== null);
  const hpp = berHpp.reduce((s, r) => s + r.hpp, 0);
  const omzetBerHpp = berHpp.reduce((s, r) => s + r.nilai, 0);
  const omzetTanpaHpp = omzet - omzetBerHpp;
  const rasioHpp = omzetBerHpp ? hpp / omzetBerHpp : 0;
  const pesanan = new Set(sah.map((r) => r.mp + r.oid)).size;

  // Pendapatan vs biaya per hari (tanggal pesanan); opex dibagi rata per hari.
  const hariBulan = Math.round((jkt(sampai) - jkt(dari)) / 86400e3);
  const opexHari = (L.total.totalOpex || 0) / hariBulan;
  const peta = new Map();
  for (const r of sah) {
    const h = peta.get(r.tgl) || { tgl: r.tgl, pendapatan: 0, biaya: 0 };
    h.pendapatan += r.nilai;
    h.biaya += r.potongan + (r.hpp ?? r.nilai * rasioHpp);
    peta.set(r.tgl, h);
  }
  for (const i of iklanHari) {
    const h = peta.get(i.tgl) || { tgl: i.tgl, pendapatan: 0, biaya: 0 };
    h.biaya += i.n;
    peta.set(i.tgl, h);
  }
  const harian = [...peta.values()].sort((a, b) => a.tgl.localeCompare(b.tgl));
  for (const h of harian) h.biaya += opexHari;

  // Tercatat vs realistis: isi celah data dengan perkiraan yang disebut sumbernya.
  const t = L.total;
  const pendapatanCair = t.penjualan + pot.total;
  const porsiTanpaHpp = omzet ? omzetTanpaHpp / omzet : 0;
  const hppTersembunyi = pendapatanCair * porsiTanpaHpp * rasioHpp;
  const hariLewat = Math.min(hariBulan, Math.max(Math.ceil((Date.now() - jkt(dari)) / 86400e3), 1));
  const hariIklan = iklanHari.length;
  const iklanTersembunyi = hariIklan && hariIklan < hariLewat ? (t.iklan / hariIklan) * (hariLewat - hariIklan) : 0;
  let opexTersembunyi = 0, sumberOpex = null;
  if (L.opexKosong) {
    const d = new Date(dari);
    const lalu = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)).toISOString().slice(0, 10);
    const ox = await opexBulan(lalu);
    opexTersembunyi = ox.total || 0;
    sumberOpex = lalu;
  }

  return {
    semua: { pendapatan: omzet, potongan, potonganTaksir, hpp: hpp + omzetTanpaHpp * rasioHpp, hppTaksir: omzetTanpaHpp * rasioHpp,
             pesanan, omzetTanpaHpp },
    harian,
    realistis: { hppTersembunyi, iklanTersembunyi, opexTersembunyi, sumberOpex, porsiTanpaHpp, hariIklan, hariLewat,
                 total: hppTersembunyi + iklanTersembunyi + opexTersembunyi },
    pemasukan: Object.fromEntries(pemasukan.map((p) => [p.kategori, p.n])),
  };
}

/** Langkah berikutnya dari angka terburuk; ambangnya sama dengan kotak penilaian di halaman. */
export function insightLabaRugi({ pPot, pIklan, pOpex, pLaba, skor, porsiTanpaHpp }) {
  const calon = [
    { buruk: porsiTanpaHpp * 100 - 5, judul: 'HPP belum lengkap', isi: `${Math.round(porsiTanpaHpp * 100)}% penjualan belum punya HPP, jadi laba terlihat lebih tinggi dari aslinya.`, langkah: 'Tautkan SKU di Master SKU dan isi HPP.', href: '/master-sku' },
    { buruk: pPot - 15, judul: 'Potongan marketplace tinggi', isi: `Potongan ${pPot.toFixed(1)}% dari pendapatan.`, langkah: 'Cek Transaksi: potongan tidak konsisten, voucher penjual, dan program kampanye.', href: '/keuangan/transaksi' },
    { buruk: pIklan - 8, judul: 'Iklan menyedot margin', isi: `Iklan ${pIklan.toFixed(1)}% dari pendapatan.`, langkah: 'Matikan kampanye dengan ROAS di bawah titik impas.', href: '/iklan' },
    { buruk: pOpex - 10, judul: 'Beban operasional berat', isi: `Beban operasional ${pOpex.toFixed(1)}% dari pendapatan.`, langkah: 'Tinjau pos terbesar di Beban Operasional.', href: '/keuangan/opex' },
    { buruk: 5 - pLaba, judul: pLaba < 0 ? 'Bulan ini rugi' : 'Margin bersih tipis', isi: `Margin bersih ${pLaba.toFixed(1)}%.`, langkah: 'Naikkan harga produk dengan margin terendah lewat Kalkulator Harga.', href: '/kalkulator-harga' },
    { buruk: (80 - skor) / 4, judul: 'Data belum lengkap', isi: `Skor kelengkapan ${skor}/100.`, langkah: 'Lengkapi komponen yang masih kurang di kartu kelengkapan.', href: '#kelengkapan' },
  ].filter((c) => c.buruk > 0).sort((a, b) => b.buruk - a.buruk);
  return calon.slice(0, 3);
}
