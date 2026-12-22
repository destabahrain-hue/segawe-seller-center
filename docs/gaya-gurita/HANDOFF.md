# Serah-terima: tampilan NSC gaya Gurita Market

Dokumen ini merangkum keputusan pemilik (Prima) dan pratinjau yang sudah disetujui arahnya,
supaya pengerjaan kode bisa dilanjutkan tanpa membaca percakapan asalnya.
Ditulis 30 November 2026. Belum ada kode aplikasi yang diubah; branch ini hanya menambah folder `docs/gaya-gurita/`.

## Isi folder

| Lokasi | Isi |
|---|---|
| `HANDOFF.md` | Dokumen ini |
| `gambar/*.png` | Gambar 12 layar pratinjau (5 desktop 1440 px, 7 HP 390 px) |
| `mockup/*.html` | Layar yang sama sebagai HTML statis. Buka langsung di browser; menu antar-layar bisa diklik |

Semua angka di mockup adalah **data contoh**, bukan data toko. Nama toko dan nama produk saja yang asli.
Jangan menyalin angkanya ke kode atau ke data uji.

## Tujuan

Prima menganggap aplikasi Gurita Market (app.gurita.market) lengkap dan ingin NSC terlihat dan terasa seperti itu.
Yang ditiru adalah **gaya tampilan dan cara menyajikan angka**, bukan kodenya.
Tiga ciri Gurita yang menjadi acuan:

1. Setiap angka diberi arti dan saran, bukan angka mentah. Contoh: "Tingkat batal 6,9% · Aman", "Iklan 22% dari penjualan · Tinggi".
2. Jujur soal kualitas data. Contoh: skor kelengkapan laporan di Laba Rugi.
3. Temuan bisa langsung dijadikan tugas ("+ Jadikan tugas").

## Keputusan yang mengikat

Urut dari yang paling keras. Kalau ada yang bertentangan dengan mockup, keputusan ini yang menang.

1. **Menu lama NSC tidak boleh berubah.** Nama, urutan, grup, dan sub-menu yang sudah ada dipertahankan persis; menu baru hanya boleh ditambahkan di akhir sub-menu induknya:
   - Ringkasan: Dashboard, Laporan Realtime, Laporan Toko (4), Iklan (4), Affiliate (6), Pelanggan (3), Keuangan (5)
   - Operasional: Pesanan (14), Produk (6), Salin Listing, Boost Otomatis, Master SKU, Gudang (4)
   - Sistem: Toko Terhubung (2), Antrean Tugas, Pengguna
2. **Tidak ada fitur yang dibuang.** Semua halaman, saringan, tombol, dan aksi yang sekarang ada harus tetap ada setelah ganti tampilan.
3. **Sub-menu status Pesanan tetap di sidebar, lengkap dengan lencana angka.** Tim operasional terbiasa klik status dari sidebar. Kartu status di atas halaman Pesanan boleh ditambahkan, tapi sebagai tambahan, bukan pengganti.
4. **Menu baru masuk ke kategori yang sesuai di menu NSC yang sudah ada**, bukan ke grup tersendiri (diperbarui 1 Desember; grup "Tambahan" dihapus). Tabel letaknya ada di `ANALITIK.md`. Jangan menambahkan item menu sebelum halamannya ada.
5. **Gaya: sidebar kiri seperti Gurita, brand Numedix.** Ini menggantikan rencana 17 November (layout BigSeller dengan menu atas).
6. **Chat tanpa balasan otomatis.** Tujuan halaman Chat adalah membaca apa yang dikhawatirkan pelanggan (dirangkum AI) dan membalas dari satu tempat. AI hanya boleh memberi saran balasan yang dikirim manual oleh CS.
7. **Pesanan TikTok dan Shopee satu daftar** dengan saklar marketplace (keputusan lama 30 September, tetap berlaku).
8. **Versi HP harus ada.** NSC dipakai sebagai PWA; pola menu garis tiga yang sekarang dipertahankan.

## Token tampilan

| Hal | Nilai di mockup | Catatan terhadap kode sekarang |
|---|---|---|
| Biru utama | `#4361FF` | Biru resmi Numedix. `app/layout.js` masih memakai `#2952E3` untuk themeColor |
| Teks utama | `#141A2E` | |
| Teks sekunder | `#5B6478` | Lolos kontras 4.5:1 di atas putih |
| Garis | `#E6E9F2` | |
| Latar halaman | `#F5F6FB` | |
| Latar item aktif | `#EEF1FF` | |
| Font | Poppins 400/500/600/700 | Font brand Numedix. Kode sekarang memuat Plus Jakarta Sans |
| Sudut | kartu 16, kotak angka 14, tombol 10, pil 999 | |
| Sidebar | putih, lebar ±240 px, garis kanan | Sidebar sekarang berlatar gelap |
| Logo | tulisan "Numedix" biru di dalam kapsul bergaris biru | Lihat `app/Logo.js` |

Yang tidak digambar di mockup dan harus tetap jalan: **tema gelap** (`app/ThemeToggle.js`, atribut `data-theme`), pita `MODE_UJI`, dan penjaga izin per rute di `Shell.js` dan `Sidebar.js`.

## Layar di pratinjau

| Layar | File | Padanan di NSC | Yang baru dibanding sekarang |
|---|---|---|---|
| Dashboard | `desktop-dashboard`, `hp-dashboard` | `app/page.js` | Empat kotak "harus dikerjakan sekarang", GMV hari ini vs kemarin jam yang sama, alur pesanan per toko, kurir yang harus dikirim, GMV bulanan vs baseline, laju bulan ini dan proyeksi |
| Pesanan | `desktop-pesanan`, `hp-pesanan` | `app/pesanan/page.js` | Kartu status di atas, pesanan sebagai kartu, tombol Catatan. Semua saringan dan aksi lama dipertahankan |
| Laporan Bulanan | `desktop-laporan-bulanan`, `hp-laporan-bulanan` | `app/keuangan/bulanan` | Skor kelengkapan laporan, tombol Tutup Buku, grafik pendapatan ke laba, rincian potongan, laba per toko |
| Insight | `desktop-insight`, `hp-insight` | belum ada | Halaman baru: peringatan menurut dampak, corong pesanan, pareto produk, metode bayar, alasan batal, temuan |
| Chat | `desktop-chat`, `hp-chat`, `hp-chat-percakapan` | belum ada | Halaman baru. Di HP dipecah jadi daftar lalu percakapan |
| Menu HP | `hp-menu` | `app/Sidebar.js` (kelas `open`) | Menu satu layar penuh, isi sama dengan sidebar desktop |

Catatan per layar:

- **Pesanan.** Fitur "Proses otomatis" milik Gurita **tidak dibangun** (keputusan Prima 30 November) dan sudah dihapus dari mockup. Atur pengiriman tidak bisa dibatalkan, jadi tetap dijalankan orang.
- **Laporan Bulanan.** Tutup Buku adalah pekerjaan lama yang memang belum dibangun (potret tersimpan, peringatan kalau data mentah berubah setelah ditutup, buka kembali dengan pencatatan).
- **Dashboard.** Definisi GMV harus sama dengan Seller Centre: nilai barang setelah diskon, sebelum voucher, tanpa ongkir, termasuk pesanan yang kemudian batal.
- **HP.** Tabel lebar digeser ke samping di dalam kotaknya, tidak dipadatkan. Target sentuh minimal 44 px.

## Apa yang bisa dan tidak bisa dibangun

**Bisa dari data yang sudah ada di NSC:** Dashboard gaya baru, Insight, Analisa Pembatalan, Produk Gerbang dan loyalitas pembeli (username pembeli disimpan utuh), transaksi "tiap Rp100 lari ke mana", Laporan Bulanan dengan skor kelengkapan, Kalkulator Harga, perkiraan stok, lapisan analisa di halaman Ulasan, Kompas Bisnis.

**Bisa tapi ada syarat:**

| Fitur | Syarat |
|---|---|
| Kesehatan Toko | Cek dulu di API Test Tool Shopee apakah modul Account Health terbuka untuk app ini |
| Promosi (diskon, voucher, flash sale) | Endpoint belum pernah diuji. Untuk TikTok, voucher dan kampanye tidak ada di Open API |
| Koneksi AI (MCP baca-saja) | Pernah dibatalkan 22 September, lalu 17 November Prima bilang tidak masalah |
| Tombol analisa AI | Memakai Claude API, ada biaya per pemakaian |
| Chat Shopee | Prima menyatakan akses Chat API sudah didapat (30 November). Endpoint belum pernah dipanggil; minta screenshot daftar endpoint di API Test Tool sebelum menulis kode |
| Chat TikTok | Scope **Customer Service** (ID 480004, `seller.customer_service`) ada di app Numedix Seller Center tapi **belum aktif** dan harus diajukan lewat tombol Apply karena berlabel data sensitif. Prima yang mengurusnya. Setelah aktif, toko harus otorisasi ulang |
| Iklan TikTok otomatis | App TikTok API for Business ditolak 19 November; alasan belum dicek |

API yang terlihat di scope Customer Service TikTok (23 total, sebagian berlabel Legacy; pakai yang New): Get Conversations, Get Conversation, Get Conversation Messages, Create Conversation, Send Message, Mark Buyer Messages as Read, Get Customer Service Performance, Search Sessions, End Session, Get Agent Settings, Get Coupon, Search Coupon List.

Satu hal lagi di Partner Center TikTok: Redirect URL app masih `numedix-seller-center-production.up.railway.app/api/tiktok/callback`, padahal NSC sudah pindah ke `app.numedix.id`. Pastikan domain lama masih hidup atau perbarui sebelum otorisasi ulang.

**Tidak bisa:**

- **Sebaran wilayah pembeli Shopee** (peta provinsi, kecocokan produk per wilayah). Seluruh field alamat datang tersensor untuk app ini. Jalannya hanya mengajukan Access to Sensitive Data. Untuk TikTok bisa, karena kota dan provinsi tidak disensor.
- **Riset dan scrape produk pesaing.** Gurita melakukannya lewat extension browser; itu proyek terpisah, bukan bagian NSC.
- **Nomor HP pembeli untuk CRM.** Disamarkan marketplace.
- **Ulasan TikTok.** Belum ada API-nya.

## Cara mengerjakan: semuanya sekaligus

Prima meminta semua dikerjakan dalam satu kali jalan, tanpa menunggu persetujuan per bagian (30 November).
Daftar di bawah adalah **urutan pengerjaan di dalam satu branch**, bukan titik berhenti:

- Kerjakan nomor 1 sampai 7 berurutan di satu branch, lalu ajukan satu pull request.
- Buat satu commit per nomor, supaya satu bagian bisa dibatalkan tanpa membuang yang lain.
- Bagian yang terhalang syarat di luar kode (lihat tabel "Bisa tapi ada syarat") **dilewati, jangan ditebak**: Chat Shopee dan Chat TikTok, Kesehatan Toko, Promosi, Iklan TikTok otomatis. Jangan tambahkan item menunya. Tulis di deskripsi pull request apa yang dilewati dan apa yang dibutuhkan dari Prima untuk membukanya.
- Tetap jangan merge ke `main` tanpa kata dari Prima.

1. **Tampilan dasar dan sidebar.** Token warna, font, gaya kartu, sidebar terang, topbar, versi HP. Tanpa mengubah isi halaman mana pun. Ini paling aman dan langsung terlihat di semua halaman.
2. **Dashboard** gaya baru.
3. **Pesanan**: kartu status dan tampilan kartu, semua aksi lama utuh.
4. **Insight** (halaman baru, menu baru muncul bersamaan).
5. **Laporan Bulanan**: skor kelengkapan, lalu Tutup Buku.
6. **Chat Shopee**, setelah endpoint dibuktikan.
7. Sisanya (Analisa Pembatalan, Produk Gerbang, Kompas Bisnis, Kalkulator Harga, Kesehatan Toko, MCP, Chat TikTok).

## Aturan kerja di repo ini

- **Jangan menebak path atau parameter endpoint Shopee/TikTok.** Minta screenshot API Test Tool dulu. Saringan waktu Shopee beberapa kali terbukti diterima tapi diabaikan; uji, jangan percaya.
- **Aksi yang tidak bisa dibatalkan** (atur pengiriman, batalkan pesanan, kirim chat) dibangun paling akhir dan diberi pengaman berlapis.
- **Kerja di branch, ajukan pull request ke `main`.** Merge ke `main` berarti deploy ke production (`app.numedix.id`). Jangan merge tanpa kata dari Prima.
- **Kerjakan tuntas.** Prima tidak mau jadi penguji potongan kecil yang berulang.
- **Bahasa tampilan Indonesia**, mengikuti istilah yang sudah dipakai di NSC. Untuk iklan pakai "Individual" dan "Otomatis", bukan istilah API.
- **Jangan menyentuh** `PEMBELI_SALT`, logika sidik pembeli, dan pembersihan data pribadi 90 hari.
- Jalankan `npm run build` dan `npm run uji` sebelum mengajukan pull request.
