# Laporan Realtime — tampilan baru

Acuan gambar: `gambar/desktop-realtime.png`. Acuan susunan dan ukuran: `mockup/desktop-realtime.html`
(HTML statis, angka di dalamnya data contoh). Sumber ide: papan statistik BigSeller, digambar ulang
dengan gaya NSC yang terang.

Halaman yang diubah hanya `app/realtime/page.js` (rute `/realtime`). Menu, nama menu, dan letaknya di
sidebar tidak berubah.

## Aturan yang mengikat

1. **Tidak ada yang dibuang.** Semua yang sekarang tampil di `/realtime` harus tetap ada setelah
   perubahan: empat angka (omzet, laba berjalan, pesanan, barang terjual), grafik per jam, peringkat
   toko **beserta laba dan margin tiap toko**, tabel produk terlaris **beserta foto, kode SKU, dan
   lencana "belum tertaut"**, tanda live, dan `AutoSegar`.
2. **Tetap di dalam `Shell`.** Mockup digambar tanpa sidebar supaya jelas; di aplikasi sidebar tetap
   ada. Baris judul di mockup (logo, judul, jam) disesuaikan dengan topbar `Shell` yang sudah ada,
   jangan membuat topbar kedua.
3. **Omzet tanpa pesanan batal**, definisi yang sama dengan Dashboard. Jangan menulis hitungan baru
   kalau `ringkasanGabung` / `deretGabung` sudah benar; cukup pastikan sama.
4. **Izin uang.** Laba berjalan, margin, dan laba per toko hanya untuk peran yang lolos `bolehUang`.
   Peran lain melihat halaman yang sama tanpa angka laba (kartunya hilang, bukan angka nol).
5. **Ikut tema aplikasi** (terang dan gelap lewat `data-theme`). Pakai token warna yang ada di
   `app/globals.css`; warna di mockup hanya acuan untuk tema terang.
6. Jangan menebak endpoint Shopee/TikTok. Semua blok di bawah diisi dari data yang sudah ada di
   database. Kalau satu blok ternyata tidak punya datanya, laporkan, jangan dikarang.
7. Kerja di branch baru, buka PR, **jangan merge ke `main`**.

## Susunan (desktop)

Baris 1 — empat kartu angka, kartu pertama lebih lebar:

| Kartu | Isi | Pembanding |
|---|---|---|
| Omzet hari ini (kartu biru, paling menonjol) | omzet berjalan | kemarin **jam yang sama** + persen |
| Laba berjalan (hijau, hanya `bolehUang`) | laba berjalan | margin |
| Jumlah pesanan | pesanan hari ini | kemarin jam yang sama + persen |
| Produk terjual | unit hari ini | kemarin jam yang sama + persen |

Baris 2 — dua kolom (kiri lebar, kanan ±430px):

- **Tren per jam.** Pilihan Omzet / Pesanan. Batang hari ini (biru) berdampingan dengan batang
  kemarin (abu muda) untuk tiap jam 00–23, ditambah garis kumulatif hari ini dengan penanda di jam
  sekarang yang menyebut jam dan total berjalan. Tiap batang punya `<title>` seperti sekarang.
- **Peringkat toko.** Pilihan Toko / Marketplace (dan Grup hanya kalau data grup toko memang sudah
  ada; kalau belum, jangan tampilkan pilihannya). Di atas: satu batang porsi berwarna. Di bawah:
  daftar toko dengan nomor, titik warna yang sama dengan batang porsi, nama, persen porsi, omzet,
  dan persen naik-turun dibanding kemarin jam yang sama. Laba dan margin per toko yang sekarang ada
  tetap ditampilkan (baris kecil di bawah nama) untuk peran `bolehUang`.

Baris 3 — dua kolom:

- **Produk terlaris hari ini.** Dua kolom, 8 baris, tiga besar diberi bingkai. Tiap baris: nomor,
  foto (`p.gambar`, kalau kosong kotak inisial seperti sekarang), nama, kode SKU, toko kalau datanya
  ada, jumlah pcs, omzet, persen dibanding kemarin, lencana "belum tertaut". Pilihan urut Pcs /
  Omzet dan kotak cari. Pilihan Produk / Varian / Master SKU hanya untuk tingkat yang datanya sudah
  ada. Sekarang sumbernya `perSku` (Shopee saja); kalau TikTok belum bisa digabung, tulis jelas di
  judul seperti sekarang ("Shopee"), jangan diam-diam.
- **7 hari terakhir.** Batang omzet harian 7 hari, hari ini diberi warna.
- **Pengiriman.** Empat angka: pesanan masuk hari ini, belum diproses, siap dijemput, sudah
  dijemput; plus lencana merah "N lewat batas kirim" kalau ada. Pakai status pesanan yang sama
  dengan sub-menu Pesanan supaya angkanya cocok dengan badge sidebar.

Baris atas halaman: tanda LIVE, saringan marketplace (Semua / Shopee / TikTok), saringan toko, jam
diperbarui, tombol Segarkan, tombol **Layar penuh** (menyembunyikan sidebar dan topbar untuk TV
kantor; keluar dengan Esc). Saringan disimpan di query string supaya bertahan saat `AutoSegar`.

## HP

Satu kolom, urutan: omzet, laba, pesanan + produk terjual (berdampingan), tren per jam (bisa digeser
ke samping), peringkat toko, produk terlaris (satu kolom), 7 hari, pengiriman. Tombol Layar penuh
tidak ditampilkan di HP. Pakai skill `antislop-layoutmobile`.

## Keadaan kosong dan salah

- Belum ada penjualan hari ini: pakai `Kosong` seperti sekarang di tiap blok.
- Pembanding kemarin nol: tampilkan "–", bukan persen tak hingga.
- Data gagal dimuat: blok itu saja yang menampilkan pesan, blok lain tetap tampil.

## Yang harus dilaporkan setelah selesai

- Blok mana yang datanya belum ada (mis. grup toko, varian, produk TikTok) dan apa yang ditampilkan
  sebagai gantinya.
- Bukti omzet halaman ini sama dengan Dashboard untuk hari yang sama.
- Tangkapan layar desktop dan HP, tema terang dan gelap.
