# Perbandingan seluruh fitur: Gurita Market vs NSC

Ditulis 1 Desember 2026 dari penelusuran semua menu Gurita Market (akun contoh satu toko Shopee) dan kode NSC di `main` setelah pull request #12.
Bagian Analytics (13 halaman) dan perubahan omzet Dashboard ada di `ANALITIK.md`; dokumen ini mencakup **semua bagian lainnya**.

Aturan `HANDOFF.md` tetap berlaku. Yang paling sering terlupa:

- Menu lama NSC tidak berubah; tidak ada fitur lama yang dibuang. Menu baru masuk ke kategori yang sesuai, tidak ada grup "Tambahan" (tabel letak di `ANALITIK.md`).
- **Halaman Pesanan tetap alur lama** (keputusan Prima 1 Desember). Tidak ada tampilan kartu, tidak ada Proses otomatis.
- Jangan menebak endpoint. Yang bertanda "uji dulu" dibuktikan lewat rute diagnosa dulu (lihat bagian hasil cek Shopee).

Arti kolom Status:
**Kerjakan** = bisa dibangun sekarang dari data yang ada · **Uji dulu** = butuh pembuktian endpoint · **Menunggu** = butuh izin atau keputusan Prima · **Lewati** = tidak dibangun.

---

## Hasil cek Shopee Open Platform (1 Desember 2026)

Dicek langsung di API Test Tool konsol Shopee untuk app Numedix Seller Center (Partner ID uji 1239240). Yang dilihat hanya daftar kategori dan nama endpoint; **tidak ada panggilan API yang dijalankan**, jadi parameter dan bentuk balasan belum diketahui.

**Kategori API yang tersedia untuk app ini:** Product, GlobalProduct, MediaSpace, Shop, Merchant, Order, Logistics, FirstMile, Payment, Discount, TopPicks, ShopCategory, Returns, AccountHealth, Public, Push, Bundle Deal, Add-On Deal, Voucher, Follow Prize, Ads, (SCS) Inventory, ShopFlashSale, SBS, FBS, Media, Buybox, BusinessInsights.

| Kebutuhan | Temuan | Akibatnya |
|---|---|---|
| Kesehatan Toko | Kategori **AccountHealth** ada, 6 endpoint: `v2.account_health.get_shop_performance`, `get_metric_source_detail`, `get_penalty_point_history`, `get_punishment_history`, `get_listings_with_issues`, `get_late_orders` | Bisa dibangun. Nama endpoint sudah pasti; parameter dan bentuk balasan belum |
| Promosi: voucher | Kategori **Voucher** ada, 6 endpoint: `v2.voucher.get_voucher_list`, `get_voucher`, `add_voucher`, `update_voucher`, `end_voucher`, `delete_voucher` | Baca-saja bisa dibangun dengan `get_voucher_list` dan `get_voucher`. Empat lainnya mengubah data: jangan dipakai |
| Promosi: diskon, flash sale, paket, kombo | Kategori **Discount**, **ShopFlashSale**, **Bundle Deal**, **Add-On Deal** ada. Nama endpoint di dalamnya belum dibuka | Buka daftar namanya dulu sebelum menulis kode |
| Chat Shopee | **Tidak ada kategori SellerChat** di daftar | Chat Shopee **belum bisa dibangun**. Izin Chat API belum aktif untuk app ini; status tiketnya perlu dicek Prima |
| Data trafik dan kunjungan | Kategori BusinessInsights hanya berisi `get_marketing_hot_listing`, bertanda "only BR now" | Tidak ada data kunjungan atau konversi untuk Indonesia |
| Alamat pembeli | "Access to Sensitive Data: No access" masih berlaku | Wilayah pembeli Shopee tetap tidak bisa |

**Cara membuktikan endpoint baru** (pola yang sudah dipakai di proyek ini): buat rute diagnosa baca-saja `/api/diagnosa-...` yang memanggil endpoint itu untuk satu toko dan menampilkan balasan mentahnya, dijaga izin kelola. Prima membukanya di production dan mengirim hasilnya; halaman baru dibangun dari bentuk balasan yang nyata. Untuk Kesehatan Toko dan Voucher, sertakan rute diagnosa itu di pull request ini.

Satu catatan dari halaman app: Redirect URL Domain Shopee (uji dan live) masih `numedix-seller-center-production.up.railway.app`, belum `app.numedix.id`. Jangan diubah tanpa Prima; cukup diketahui kalau otorisasi toko suatu saat gagal.

---

## 1. Utama

| Fitur Gurita | Isi di Gurita | Kondisi NSC | Status |
|---|---|---|---|
| Dashboard | Empat kotak tugas, GMV vs kemarin, per jam, peringkat toko, alur pesanan per toko, kurir, GMV bulanan vs baseline, laju bulan, **Produk Terlaris**, **Pesanan Terbaru** | Sudah ada kecuali dua blok terakhir. Blok laba dan status sinkron adalah kelebihan NSC | **Kerjakan**: tambah Produk Terlaris periode terpilih dan Pesanan Terbaru (6 baris, tautan ke Pesanan). Omzet tanpa batal: lihat `ANALITIK.md` bagian A |
| Tombol kecil di topbar | Sembunyikan nominal, lonceng notifikasi, ganti bahasa, mode gelap | Mode gelap ada | **Kerjakan**: sembunyikan nominal (berguna saat layar dibagikan). Notifikasi: lihat bagian 6. Ganti bahasa: **Lewati** |
| Bagikan ringkasan | Gambar ringkasan hari ini ukuran 4:5 atau 9:16 dengan nama toko dan satu kalimat | Belum ada | **Lewati** kecuali Prima minta |
| Integrasi Toko | Sambungkan toko, kuota per marketplace, tombol Sync, sambungan chat terpisah per toko | Toko Terhubung (Shopee dan TikTok) sudah ada, dengan tarik data dan bilah kemajuan | Sudah setara |
| WhatsApp | Sambungkan nomor; asisten AI menjawab pertanyaan data lewat WhatsApp | Belum ada | **Menunggu**: butuh nomor WhatsApp Business API |
| Koneksi AI (MCP) | Server MCP baca-saja dengan OAuth; AI bisa membaca laporan Analytics | Pernah dibuat lalu dibatalkan | **Menunggu**: keputusan siapa boleh membaca data apa |
| Master Class | Kumpulan video pelatihan dari tim Gurita | Tidak relevan | **Lewati** |

## 2. Manajemen

| Fitur Gurita | Isi di Gurita | Kondisi NSC | Status |
|---|---|---|---|
| Live Chat | Balas chat pembeli dari satu tempat | Belum ada | **Menunggu** untuk keduanya: Shopee belum punya kategori SellerChat di app ini, TikTok menunggu scope Customer Service. Rancangan layar ada di `mockup/desktop-chat.html`. Tanpa balasan otomatis |
| Daftar Produk | Semua produk lintas toko, tab Aktif/Nonaktif/Draf, Tambah, Ubah, Salin, **Salin ke Draf**, Hapus | Produk (5 tab status), ubah harga dan stok, tambah produk, Salin Listing | Sudah setara. **Kerjakan** bila belum ada: simpan sebagai draf sebelum diterbitkan |
| Promosi | Shopee: **baca saja** daftar Diskon, Voucher, Flash Sale Toko, Paket Diskon, Kombo Hemat dengan status, masa berlaku, kode, dan pemakaian. TikTok: tidak tersedia di API | Belum ada | **Uji dulu** lewat rute diagnosa: kategori Voucher, Discount, ShopFlashSale, Bundle Deal, Add-On Deal tersedia. Bangun baca-saja; membuat dan mengubah promosi tetap di Seller Centre |
| Master Stok | Satu stok pusat disinkronkan ke semua marketplace dan gudang, ambang stok menipis | Gudang › Stok fisik dan Master SKU | Sudah ada. Sinkron stok otomatis ke marketplace: **Menunggu** keputusan Prima, karena mengubah stok toko secara otomatis |
| Penyesuaian Stok | Masuk, Keluar, Riwayat, lampiran bukti | Gudang (mutasi, supplier) dan Stock Opname | Sudah setara |
| Gudang dan Lokasi | Daftar gudang dari alamat jemput marketplace, stok marketplace vs stok gudang | Satu gudang | **Lewati** selama gudang hanya satu |
| Perkiraan Stok | Per item: stok, terjual per hari, habis dalam berapa hari, saran restock; label Kritis / Perlu restock / Berlebih / Aman | Days of Supply | Sudah ada. **Kerjakan**: tambah label **Berlebih** (stok jauh di atas penjualan) bila belum ada |
| Riset dan Scrape | Extension browser menaksir omzet produk pesaing | Tidak ada | **Lewati**: proyek terpisah, bukan bagian NSC |
| Ulasan | Lihat rincian di bawah | Ulasan Produk: baca, balas, saringan, bintang 1–3 belum dibalas | **Kerjakan** lapisan analisanya |
| Kesehatan Toko | Skor jarak aman ke batas Shopee per ukuran (respons chat, rating, kepuasan pembeli, waktu kemas, telat kirim, batal, retur, pre-order), poin penalti, sanksi, simulasi, daftar perbaikan | Belum ada | **Uji dulu** lewat rute diagnosa: 6 endpoint AccountHealth tersedia |

### Ulasan: yang ditambahkan ke halaman yang sudah ada

- **Empat kotak antrean**: bintang 1–2 belum dibalas (mendesak), bintang 3 (perlu dilihat), tumpukan lama belum dibalas, dan persentase ulasan bulan ini yang sudah dibalas.
- **Kartu angka**: rating toko dengan sebaran bintang 5 sampai 1, porsi bintang 5, ulasan negatif (1–3), tingkat balasan keseluruhan, porsi ulasan yang ada tulisannya, ulasan bulan ini dan bulan lalu.
- **Campuran bintang per periode** dan **volume vs tingkat balasan** per bulan.
- **Yang dibicarakan pembeli**: tema keluhan dan pujian dari ulasan yang ada tulisannya, dengan contoh kutipan dan tim penanggung jawab (mis. kemasan rusak → gudang). Tanpa AI dulu: pakai pencocokan kata kunci yang daftar katanya bisa diubah. Tema untuk alat kesehatan berbeda dari contoh Gurita; mulai dari: keaslian dan izin edar, akurasi alat, cara pakai, kemasan rusak, barang tidak sesuai, pengiriman, baterai atau strip.
- **Kesehatan produk dari keluhan**: produk dengan keluhan terbanyak, jumlah bintang 1–2, jumlah belum dibalas.
- **Daftar bintang 1–2 yang butuh orang**, dengan tombol Balas yang sudah ada.
- **Mutu balasan**: contoh balasan terakhir, dan saran supaya balasan bintang 1–2 berisi tindakan nyata, bukan "silakan chat kami".
- **Tab daftar**: Perlu tindakan, Belum dibalas, Ada tulisan, Bintang 1–3, Ada foto.
- **Tidak dibangun**: balasan otomatis (Prima tidak memakai auto reply) dan ringkasan AI.
- Tampilkan nama toko dengan jelas di tiap ulasan (permintaan lama Prima).

## 3. Pesanan

| Fitur Gurita | Isi di Gurita | Kondisi NSC | Status |
|---|---|---|---|
| Kelola Pesanan | Daftar kartu, tab status, saringan, cetak resi massal, ekspor, riwayat, proses otomatis, catatan | Lebih lengkap: 11 status, Scan & Kirim, sisihkan, proses TikTok, Purna Jual, Template Ekspor | **Jangan diubah** |
| Transaksi | Lihat rincian di bawah | Belum ada sebagai halaman; datanya ada di escrow | **Kerjakan** |
| Data Pelanggan | Lihat rincian di bawah | Data Pelanggan dan Retensi & Segmen sudah ada | **Kerjakan** tambahannya |

### Transaksi: halaman baru

Satu baris per pesanan dengan aliran uangnya.
- **"Tiap Rp100 penjualan lari ke mana"**: potongan, HPP, iklan, sisa. NSC punya HPP dan iklan, jadi blok ini bisa terisi penuh.
- **Kartu angka**: jumlah transaksi, rata-rata potongan, margin kotor, porsi COD, transaksi tanpa HPP, transaksi tanpa rincian potongan, batal, pesanan terbesar.
- **Sebaran margin per pesanan** (laba ÷ penjualan).
- **Potongan tidak konsisten**: SKU sama, harga sama, potongan beda; tunjukkan selisihnya dan kemungkinan sebab (komisi affiliate, voucher).
- **Harga jual bervariasi untuk SKU yang sama**: berapa kali terjual di tiap harga.
- **Komponen potongan marketplace**: biaya layanan, komisi, voucher ditanggung penjual, biaya proses pesanan, biaya kampanye, komisi affiliate, pajak dipotong, biaya transaksi.
- **Saringan cepat**: alur status; "uang yang perlu dicek" (belum cair, selisih ongkir, rugi, penyesuaian, COD batal, gagal kirim, barang hilang, retur); tampilan cepat Rugi, COD, Belum ada rincian, HPP kosong, Affiliate.
- **Daftar** (pesanan, produk, SKU, penjualan, potongan dan persennya, HPP, laba dan persennya, status) dan **panel rincian** saat baris dipilih: aliran uang, riwayat status, tautan ke pesanan, tautan ubah HPP.
- TikTok: potongan per pesanan tidak tersedia; tandai barisnya "potongan per periode", jangan dikarang.

### Data Pelanggan: tambahan

- **Kartu angka** yang belum ada: nilai per pelanggan, pesanan per pelanggan, tingkat batal, jumlah pembeli yang pernah batal.
- **Tangga loyalitas**: sekali beli → beli lagi (≥ 2) → setia (≥ 5) → pembelanja besar (1% teratas).
- **Pelanggan per toko**: beli lagi, pesanan per pelanggan, nilai per pelanggan, tingkat batal.
- **Jenis pembeli teratas** (frekuensi × nilai pesanan): pembeli borongan atau reseller, pelanggan setia.
- **Pembeli rawan batal**: ditandai bila batal ≥ 2 kali atau tingkat batal ≥ 30%; daftar dengan rasio batalnya, untuk dikonfirmasi sebelum kirim COD.
- **Strategi per segmen** dengan ukuran sekarang dan target.
- **Label otomatis** di daftar pelanggan: pembelanja besar, borongan, rawan batal.
- **Mutu data pelanggan**: nomor tersamar, kemungkinan pelanggan ganda.
- Nomor HP dan alamat Shopee tetap tersamar; jangan dicoba dibuka.

## 4. Keuangan

| Fitur Gurita | Isi di Gurita | Kondisi NSC | Status |
|---|---|---|---|
| HPP Produk | HPP per produk dan varian, impor dan ekspor Excel | Master SKU | Sudah ada. **Kerjakan** bila belum ada: impor dan ekspor HPP lewat Excel |
| Kalkulator Harga | Cari harga jual dari HPP dan target laba | Sudah ada sejak PR #12 | Sudah setara |
| Pengeluaran | Catat pengeluaran di luar marketplace dengan kategori (Operasional, HPP & Inventori, Aset & Pembiayaan, Iklan & Marketplace), metode bayar, vendor, pencarian | Beban Operasional | Sudah ada. **Kerjakan**: kategori dan pencarian bila belum ada |
| Pemasukan | Catat pemasukan di luar marketplace | Hanya "toko manual" di Beban Operasional | **Kerjakan**: halaman Pemasukan sederhana; masuk ke Arus Kas dan Laporan Bulanan |
| Laba Rugi | Lihat rincian di bawah | Laporan Bulanan dengan skor kelengkapan, potongan, laba per toko, Tutup Buku | **Kerjakan** tambahannya |
| Arus Kas | Saldo awal, kas masuk, kas keluar, saldo akhir; laporan metode langsung per aktivitas operasional, investasi, pendanaan; peringatan otomatis; unduh PDF | Alokasi Uang (posisi uang saat ini), belum ada arus kas | **Kerjakan** |
| Biaya Logistik Tambahan | Biaya yang dipotong di luar ongkir normal: selisih berat, ongkir retur, gagal kirim; per jenis, per kurir, per toko, daftar pesanan terdampak | Belum ada | **Kerjakan** bila field-nya ada di data escrow yang tersimpan; kalau tidak ada, tulis di PR |
| Iklan Shopee | "Segera hadir" di Gurita | NSC sudah punya halaman Iklan dan biaya iklan per SKU | NSC lebih unggul |
| Iklan TikTok | Sambungkan akun TikTok for Business, laporan belanja iklan dan GMV Max | Diisi manual per hari | **Menunggu**: app iklan TikTok ditolak 19 November |

### Laba Rugi: yang ditambahkan ke Laporan Bulanan

- **Margin tercatat vs perkiraan realistis**, dengan selisih rupiah yang "tersembunyi" karena data belum lengkap.
- **Panel simulasi**: kalau HPP, potongan, atau operasional sebesar sekian persen, labanya berapa. Tidak mengubah laporan asli.
- **Pendapatan vs biaya per hari** dengan kumulatif.
- **Laporan berbentuk tabel resmi**: Pendapatan → Potongan platform per komponen → Pendapatan bersih → HPP → Laba kotor → Beban operasional dan iklan → Laba bersih, dengan kolom persen terhadap pendapatan.
- **Periode ini vs sebelumnya**: pendapatan, pesanan, potongan %, margin bersih.
- **Pilihan basis**: hanya yang sudah cair, atau semua transaksi.
- **Insight dan langkah berikutnya** dari angka terburuk.
- **Unduh PDF**.

## 5. Workspace

| Fitur Gurita | Isi di Gurita | Kondisi NSC | Status |
|---|---|---|---|
| Aksi Mingguan | Papan tugas per minggu, PIC, tenggat, target angka yang dinilai otomatis setelah tenggat, temuan dari data yang bisa dijadikan aksi, beban kerja per PIC, papan dampak, ringkasan mingguan per orang | Daftar tugas sederhana dari Insight (`app/Tugas.js`, tabel `tugas`) | **Menunggu** keputusan Prima, lihat catatan di bawah |
| Ruang Strategi | Strategi 1–3 bulan → target terukur → aksi mingguan → hasil | Belum ada | **Menunggu**, sama |
| Tugas Saya | Tugas per orang, tenggat minggu ini, laporan hambatan, kontribusi | Belum ada | **Menunggu**, sama |

Catatan: Prima sudah punya aplikasi manajemen tugas sendiri (Crewbase). Membangun ulang Workspace di dalam NSC berisiko membuat dua tempat tugas. Sebelum ada keputusan, cukup kembangkan yang kecil dan jelas manfaatnya di tabel `tugas` yang sudah ada: **PIC, tenggat, status (belum mulai / berjalan / terhambat / selesai), dan target angka** per tugas, plus satu halaman daftar tugas bernama "Tugas Tim" di grup Sistem. Jangan bangun ringkasan email mingguan atau papan dampak.

## 6. Alat dan lainnya

| Fitur Gurita | Isi di Gurita | Kondisi NSC | Status |
|---|---|---|---|
| Boost Produk | Naikkan produk otomatis, antrean, frekuensi, riwayat | Boost Otomatis | Sudah setara |
| Notifikasi | Lonceng di topbar | Belum ada | **Kerjakan** versi sederhana: pesanan lewat batas kirim, retur dengan tenggat, bintang 1–2 baru, stok saatnya pesan. Di dalam aplikasi saja |
| Pusat Bantuan dan Tutorial | Dokumentasi dan video | Tidak ada | **Lewati** |
| Lazada dan Blibli | Dua marketplace tambahan | Tidak dipakai | **Lewati** |
| Extension browser | Riset produk dan sambungan chat Shopee | Tidak ada | **Lewati**: menumpang sesi Seller Centre berisiko untuk akun toko |

---

## Ringkasan pekerjaan

**Kerjakan sekarang** (data sudah ada):
1. Omzet Dashboard tanpa batal, lalu 13 halaman Analitik (`ANALITIK.md`)
2. Transaksi (halaman baru)
3. Lapisan analisa Ulasan
4. Tambahan Data Pelanggan
5. Tambahan Laporan Bulanan, Arus Kas, Pemasukan, Biaya Logistik Tambahan
6. Dashboard: Produk Terlaris dan Pesanan Terbaru; tombol sembunyikan nominal; notifikasi sederhana
7. Kecil: label stok Berlebih, impor/ekspor HPP, kategori pengeluaran, PIC dan tenggat di tugas

**Uji dulu** (endpoint tersedia; buat rute diagnosa, Prima membukanya di production): Kesehatan Toko, Promosi Shopee.

**Menunggu Prima**: Chat Shopee (izin SellerChat belum aktif), Chat TikTok, Iklan TikTok, MCP, WhatsApp, tombol Analisa AI, sinkron stok otomatis, Workspace penuh.

**Lewati**: Riset dan Scrape, extension, Lazada dan Blibli, Master Class, bagikan gambar, ganti bahasa, gudang ganda, wilayah pembeli Shopee.

## Cara mengerjakan

- Ini pekerjaan besar. Satu branch, satu commit per butir di daftar "Kerjakan sekarang", satu pull request. Jangan merge.
- Halaman lama yang ditambah isinya (Ulasan, Data Pelanggan, Laporan Bulanan, Dashboard) tidak boleh kehilangan apa pun yang sekarang ada.
- Kueri berat dijalankan berurutan dan diuji waktunya terhadap data sebesar production.
- Di deskripsi pull request, tulis per butir: selesai, sebagian (apa yang kurang), atau dilewati (kenapa).
