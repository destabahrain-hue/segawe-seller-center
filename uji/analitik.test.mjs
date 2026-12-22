import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  jumlah, perJam, jamEmas, jendelaTerbaik, perHariMinggu, ritmeBulanan, kuartilTertimbang,
  huruf, indeksKecocokan, unitBundel, kelompokPerbaikan, kelompokRetur, daftarTanggal, arah,
} from '../lib/analitik-hitung.js';

const baris = (o) => ({ mp: 'shopee', shop_id: '1', oid: '1', batal: false, nilai: 100, qty: 1, potongan: 10,
  hpp: 50, taksir: false, retur: false, pembeli_id: 'a', jam: 10, tgl: '2026-11-02', ...o });

test('omzet membuang batal, kotor tidak', () => {
  const j = jumlah([baris({}), baris({ oid: '2', batal: true, nilai: 40 }), baris({ oid: '3', nilai: 60, hpp: null })]);
  assert.equal(j.omzet, 160);
  assert.equal(j.kotor, 200);
  assert.equal(j.batalNilai, 40);
  assert.equal(j.pesanan, 2);
  assert.equal(j.batal, 1);
  assert.equal(j.barisTanpaHpp, 1);
  assert.equal(Math.round(j.tingkatBatal), 33);
  assert.equal(j.sisa, 160 - 20 - 50);
});

test('jam emas dan jendela tiga jam melingkar', () => {
  const rows = [baris({ jam: 23, qty: 5 }), baris({ jam: 0, qty: 4 }), baris({ jam: 1, qty: 4 }), baris({ jam: 12, qty: 6 })];
  const j = perJam(rows);
  assert.deepEqual(jamEmas(j), [12, 23, 0]);
  assert.deepEqual(jendelaTerbaik(j), { mulai: 23, pcs: 13 });
});

test('hari dalam seminggu dibagi jumlah kemunculan', () => {
  const harian = [
    { tgl: '2026-11-02', pcs: 10, omzet: 100, pesananSemua: 5, batal: 1 }, // Senin
    { tgl: '2026-11-09', pcs: 20, omzet: 200, pesananSemua: 5, batal: 0 }, // Senin
    { tgl: '2026-11-03', pcs: 12, omzet: 120, pesananSemua: 4, batal: 0 }, // Selasa
  ];
  const h = perHariMinggu(harian);
  assert.equal(h[0].muncul, 2);
  assert.equal(h[0].pcsHari, 15);
  assert.equal(h[1].pcsHari, 12);
  assert.equal(h[0].tingkatBatal, 10);
  const r = ritmeBulanan(harian);
  assert.equal(r.minggu[0].hari, 2);
  assert.equal(r.sepertiga[0].pcsHari, 14);
});

test('kuartil tertimbang dan huruf', () => {
  const k = kuartilTertimbang([[10, 1], [20, 2], [30, 1]]);
  assert.deepEqual(k, { q1: 10, q2: 20, q3: 20 });
  assert.equal(huruf(12, [10, 5, 0]), 'A');
  assert.equal(huruf(4, [5, 10, 20], true), 'A');
  assert.equal(huruf(25, [5, 10, 20], true), 'D');
  assert.equal(huruf(null, [1, 2, 3]), null);
});

test('indeks kecocokan ditarik ke 100 saat sampel kecil', () => {
  assert.equal(Math.round(indeksKecocokan(0, 0, 10, 100)), 100);
  const besar = indeksKecocokan(200, 400, 500, 1000);
  const kecil = indeksKecocokan(2, 4, 500, 1000);
  assert.ok(besar === 100 || Math.abs(besar - 100) >= Math.abs(kecil - 100));
  assert.ok(indeksKecocokan(80, 100, 100, 1000) > 120);
});

test('unit bundel dari nama varian', () => {
  assert.equal(unitBundel('Isi 3'), 3);
  assert.equal(unitBundel('Paket 2 Strip'), 2);
  assert.equal(unitBundel('50 pcs'), 50);
  assert.equal(unitBundel('Biru'), null);
});

test('kelompok alasan batal dan retur', () => {
  assert.equal(kelompokPerbaikan('Failed Delivery', 'shopee').kelompok, 'Bisa dicegah toko');
  assert.equal(kelompokPerbaikan('Unpaid Order', 'shopee').kelompok, 'Bisa dikurangi lewat komunikasi');
  assert.equal(kelompokPerbaikan('Need to Change Delivery Address', 'shopee').kelompok, 'Wajar, biasanya pesan ulang');
  assert.equal(kelompokPerbaikan(null, 'tiktok').kelompok, 'Tidak jelas');
  assert.equal(kelompokRetur('Product damaged').tim, 'Packing / QC');
  assert.equal(kelompokRetur('FUNCTIONAL_DMG').kategori, 'Barang rusak');
  assert.equal(kelompokRetur('WRONG_ITEM').kategori, 'Salah atau kurang');
  assert.equal(kelompokRetur('NOT_RECEIPT').kategori, 'Tidak diterima');
  assert.equal(kelompokRetur('CHANGE_MIND').kategori, 'Berubah pikiran');
  assert.equal(kelompokRetur('xyz').kategori, 'Lainnya');
});

test('tanggal WIB dan arah', () => {
  assert.deepEqual(daftarTanggal(new Date('2026-11-01T00:00:00+07:00'), new Date('2026-11-04T00:00:00+07:00')),
    ['2026-11-01', '2026-11-02', '2026-11-03']);
  assert.equal(arah(110, 100), 10);
  assert.equal(arah(5, 0), null);
});
