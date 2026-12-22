# Analitik lengkap dan perubahan omzet Dashboard

Lanjutan dari `HANDOFF.md`. Ditulis 1 Desember 2026, setelah pull request #12 masuk ke `main`.
Dua pekerjaan: (A) omzet Dashboard tanpa pesanan batal, (B) bagian Analitik selengkap Gurita Market.

Yang dimaksud Prima dengan "analisa yang lengkap" adalah **seluruh 13 halaman Analytics Gurita**, bukan hanya Insight.
PR #12 baru membuat 4 di antaranya dalam bentuk ringkas (Insight, Kompas Bisnis, Analisa Pembatalan, Produk Gerbang).
Dokumen ini adalah daftar isi lengkap tiap halaman supaya tidak ada blok yang terlewat.

Semua aturan di `HANDOFF.md` tetap berlaku: menu lama NSC tidak berubah, tidak ada fitur lama yang dibuang, jangan menebak endpoint, kerja di branch lalu pull request, jangan merge tanpa kata dari Prima.

---

## A. Omzet Dashboard tanpa pesanan batal

**Keputusan Prima (1 Desember):** pesanan batal tidak boleh masuk omzet Dashboard.

Keadaan sekarang: `lib/dashboard.js` menghitung GMV dari semua pesanan yang dibuat, termasuk yang batal. Akibatnya angka besar di atas (mis. Rp 1.577.962) berbeda dari "Omzet hari ini" di blok Laba pada halaman yang sama (Rp 1.200.912).

Yang harus dikerjakan:

1. **Pakai satu definisi omzet di seluruh Dashboard**, yaitu definisi "omzet" yang sudah dipakai Laporan Toko dan blok Laba (pesanan batal dibuang). Jangan membuat definisi ketiga. Setelah ini angka besar di atas dan "Omzet hari ini" di blok Laba harus sama.
2. Berlaku untuk **semua** turunan angka itu: sapaan di judul, kartu utama, kurva kumulatif per jam dan pembanding kemarin, Peringkat Toko, kolom Masuk bila berupa rupiah, GMV Bulanan vs Baseline (termasuk baseline-nya), Laju Bulan Ini, proyeksi, dan perbandingan dengan target.
3. **Ganti label dan keterangan.** Kata "GMV" di kartu utama menjadi "Omzet", dan kalimat "Termasuk pesanan yang kemudian batal" dihapus. Tulis definisi barunya dengan jujur di bawah angka.
4. **Nilai pesanan batal ditampilkan terpisah** sebagai angka kecil di kartu yang sama (jumlah pesanan dan rupiah), supaya tetap terlihat tapi tidak dijumlahkan.
5. Halaman Analitik di bagian B memakai aturan yang sama: **omzet bersih (tanpa batal) sebagai angka utama**, omzet kotor hanya sebagai keterangan sekunder.

Usulan tambahan, tanyakan dulu ke Prima sebelum dikerjakan: proyeksi bulan ini jangan ditampilkan sebelum hari ke-3. Pada tanggal 1 pukul 01.17 Dashboard menulis proyeksi ±Rp 905 jt padahal November Rp 3,5 M, karena dihitung dari satu jam data.

---

## B. Bagian Analitik

### Penempatan di menu

**Keputusan Prima (1 Desember): tidak ada grup "Tambahan" dan tidak ada grup "Analitik".** Setiap menu baru masuk ke kategori yang sesuai di menu NSC yang sudah ada. Ini menggantikan keputusan nomor 4 di `HANDOFF.md`.

Aturan umumnya:

- **Grup dan menu lama tidak dihapus, tidak diganti nama, dan urutannya tidak diubah.** Menu baru ditambahkan di **akhir** sub-menu induknya, supaya posisi yang sudah dihafal tim tidak bergeser. Sub-menu Pesanan tidak ditambah apa pun.
- **Alamat halaman tidak berubah** (`/insight`, `/kompas`, `/analisa-pembatalan`, `/produk-gerbang`, `/kalkulator-harga` tetap). Yang pindah hanya letaknya di sidebar dan nama grupnya di `HALAMAN` (`lib/auth.js`).
- **Topik yang sudah punya halaman tidak dibuat ganda.** Isinya ditambahkan ke halaman yang ada, tanpa membuang blok lama.
- Lencana BARU tetap dipasang di item yang baru.
- Hapus grup "Tambahan" dari `app/menu.js` setelah isinya dipindah.

| Menu | Letak | Catatan |
|---|---|---|
| Insight | Grup Ringkasan, setelah Laporan Realtime | Pindah dari Tambahan |
| Kompas Bisnis | Grup Ringkasan, setelah Insight | Pindah dari Tambahan |
| Penjualan per Waktu | Laporan Toko › Penjualan Per Waktu **(halaman yang sudah ada)** | Tambahkan blok nomor 1 ke halaman itu; tidak ada item menu baru |
| Penjualan per Toko | Laporan Toko › Ringkasan toko **(halaman yang sudah ada)** | Tambahkan blok nomor 5 ke halaman itu; tidak ada item menu baru |
| Penjualan per Produk | Laporan Toko › (baru, di akhir) | Laporan SKU tetap ada; halaman ini per produk listing, bukan per Master SKU |
| Penjualan per Varian | Laporan Toko › (baru) | |
| Penjualan per Marketplace | Laporan Toko › (baru) | |
| Penjualan per Lokasi | Laporan Toko › (baru) | Hanya TikTok |
| Kecocokan Produk × Wilayah | Laporan Toko › (baru) | Hanya TikTok |
| Analisa Pembatalan | Laporan Toko › (baru) | Pindah dari Tambahan |
| Analisa Retur | Laporan Toko › (baru) | Purna Jual di Pesanan tetap untuk operasional |
| Produk Gerbang | Pelanggan › (baru, di akhir) | Pindah dari Tambahan |
| Rencana Stok (Penjualan per Gudang) | Gudang › (baru, di akhir) | |
| Kalkulator Harga | Keuangan › (baru, di akhir) | Pindah dari Tambahan |

Letak menu lain di luar Analitik (dari `SELURUH-FITUR.md`):

| Menu | Letak |
|---|---|
| Transaksi, Arus Kas, Pemasukan, Biaya Logistik Tambahan | Keuangan › (baru, di akhir) |
| Promosi | Produk › (baru, di akhir), setelah endpoint dibuktikan |
| Kesehatan Toko | Toko Terhubung › (baru, di akhir), setelah endpoint dibuktikan |
| Daftar tugas (PIC, tenggat) | Grup Sistem, setelah Antrean Tugas, dengan nama "Tugas Tim" supaya tidak tertukar dengan Antrean Tugas |
| Chat | Grup Operasional, setelah Pesanan; baru ditambahkan saat halamannya ada |
| Koneksi AI (MCP) | Grup Sistem; baru ditambahkan saat halamannya ada |

Daftarkan tiap rute baru di `HALAMAN` (`lib/auth.js`) dengan nama grup yang sesuai tabel ini, supaya bisa diatur per peran.

### Pola yang sama di semua halaman

| Hal | Aturan |
|---|---|
| Baris kendali | Hari ini · Bulan ini · Bulan lalu · 30 hari · Kustom, lalu saringan marketplace dan toko |
| Pembanding | Selalu bandingkan dengan periode sebelumnya yang sama panjang; tampilkan arah dan persennya |
| Kartu angka | Label huruf kecil kapital, angka besar, satu baris keterangan, dan lencana penilaian (Aman / Pantau / Tinggi) bila ada ambang |
| Kalimat kesimpulan | Tiap grafik ditutup satu kalimat yang menyebut artinya, dihitung dari data, bukan teks tetap |
| "Yang harus dilakukan" | Tiap halaman ditutup 2–3 tindakan yang diturunkan dari angka terburuk, masing-masing dengan ukuran sekarang dan target, serta tombol "+ Jadikan tugas" (komponen `app/Tugas.js`) |
| Data kurang | Kalau sampel kecil atau data belum lengkap, tulis terang-terangan ("data sedikit", "HPP belum lengkap") dan jangan beri skor |
| Unduh | Tombol unduh CSV untuk tabel utama |
| Periode kosong | Tulis "Belum ada penjualan di periode ini", jangan tampilkan grafik kosong |
| HP | Kartu ditumpuk, tabel lebar digeser di dalam kotaknya |

Tombol "Analisa AI" milik Gurita **tidak dibangun** dulu (ada biaya per pemakaian, menunggu keputusan Prima).

### Keunggulan data NSC yang harus dipakai

Di akun contoh Gurita, banyak blok kosong karena HPP dan iklan tidak ada. NSC punya keduanya, jadi blok ini harus terisi sungguhan:

- **HPP per Master SKU** → margin kotor dan "sisa per pcs" bisa dihitung.
- **Potongan marketplace per pesanan** dari escrow Shopee. Untuk TikTok potongan hanya ada per periode pencairan; tulis bedanya di layar.
- **Biaya iklan per produk** (sudah ada di Laporan SKU) → "sisa setelah iklan", yang tidak dimiliki Gurita.
- **Username pembeli disimpan utuh** → pembeli ulang dan produk gerbang akurat untuk riwayat panjang.
- Kolom `cancel_reason`, `cancel_by`, dan `payment_method` sudah ada di tabel `orders`.

### Daftar 13 halaman

Status: **Baru** = belum ada; **Perluas** = sudah ada dari PR #12, isinya belum selengkap daftar ini.

#### 1. Penjualan per Waktu — Perluas (`/laporan-toko/waktu`)
Menjawab kapan pembeli paling aktif.
- **Jawaban cepat** (5 kartu): jam tersibuk; jendela 3 jam terbaik; hari terbaik yang adil (pcs per kemunculan hari, bukan total); hari dengan omzet harian tertinggi; efek akhir bulan (rata-rata pcs/hari tanggal 21–31 dibanding tanggal 1–10).
- **Kartu angka**: omzet bersih, omzet kotor, rata-rata per hari, rata-rata per pesanan, tingkat batal, jumlah hari di atas rata-rata, kestabilan harian (simpangan terhadap rata-rata, dengan label stabil/naik-turun), puncak harian, hari terlemah.
- **Tren penjualan**: garis harian dengan pilihan bersih/kotor, harian/kumulatif, garis rata-rata, dan batang pembatalan; kartu rincian saat satu hari dipilih.
- **Gelombang jam belanja**: pcs per jam 00–23, tiga jam tersibuk diberi tanda "jam emas".
- **Segmen waktu**: dini hari, subuh, jam kerja, makan siang, sore, prime time, malam; tampilkan total dan kepadatan pcs/jam.
- **Hari dalam seminggu**: pcs/hari, total pcs, Rp/hari, dan tingkat batal per hari; dibagi jumlah kemunculan hari itu.
- **Ritme bulanan**: rata-rata pcs/hari per minggu ke-1 sampai ke-5, dan awal/tengah/akhir bulan.
- **Alasan batal** ringkas, **tips jadwal** (naikkan iklan di jam emas, flash sale di hari terbaik), dan **tabel rincian harian** (omzet, kotor, pesanan, produk, rata-rata, % batal, retur) dengan penanda hari di atas rata-rata dan hari batal ≥ 20%.

#### 2. Penjualan per Produk — Baru
- **Kartu per marketplace** (semua, Shopee, TikTok) dengan omzet dan arah.
- **Kartu angka**: omzet, laba kotor, sisa setelah potongan, nilai pesanan (pcs/pesanan dan Rp/pcs), sisa per pesanan, % batal, % retur, ketergantungan pada produk teratas.
- **Duel marketplace** dan **"dari Rp100 penjualan, sisa berapa"** per marketplace (HPP + potongan asli).
- **Jam belanja per marketplace** (indeks 100 = jam tersibuk) dan **hari serta tanggal belanja** per marketplace.
- **Peta omzet produk** (luas = omzet, warna = arah) dengan panel rincian produk: terjual, harga rata-rata, margin kotor, % batal, % retur, pembeli ulang, sisa per pcs, harga favorit pembeli.
- **Tangga harga** per marketplace: tiap produk di harga rata-ratanya, rentang harga favorit = kuartil 1–3 tertimbang pcs.
- **Peluang lintas marketplace** (produk laku di satu marketplace, belum di yang lain).
- **Peta laba produk** (porsi omzet × margin kotor), **batal × retur per produk**, **naik dan turun terbesar** dibanding periode lalu.
- **Cara jualan per marketplace**, **kesehatan stok dan data** (stok jauh di atas penjualan, SKU sama dipakai beberapa produk, HPP kosong), tindakan, dan **tabel semua produk** yang bisa diurutkan.

#### 3. Penjualan per Varian — Baru
- **Kartu angka**: omzet varian, varian aktif, naik/turun, porsi 5 varian teratas, bundel ≥ 2 unit, varian gratisan, varian bocor (sisa per pcs negatif), batal tertimbang.
- **Peta produk → varian** (satu baris per produk, segmen = varian) dengan panel rincian varian.
- **Tangga bundel** dan **bundel mana yang dipilih pembeli** (dibaca dari angka unit di nama varian; kalau nama varian tidak memuat angka unit, tulis begitu).
- **Jembatan omzet** periode lalu → sekarang per varian, **momentum varian** (pertumbuhan × besar omzet, empat kuadran).
- **Varian gratisan untung atau rugi**, **laporan risiko varian** (≥ 10 pesanan), **varian bocor**, **kebersihan data varian**, tindakan.

#### 4. Penjualan per Marketplace — Baru
- **Putusan 10 detik**: sehat atau tidak, dengan satu kalimat alasan dan saran per marketplace.
- **Kartu angka**: omzet, pesanan, potongan platform, omzet bersih setelah potongan, sisa setelah HPP, rata-rata per pesanan, omzet batal, ketergantungan.
- **Uang penjualan lari ke mana**: omzet → potongan → HPP → sisa (sebelum iklan), per marketplace.
- **Peringatan bulan berjalan** (proyeksi dari hari yang sudah lewat), **tren 2 periode**, **potongan marketplace** (persen dan rupiah per pesanan).
- **Rapor marketplace** berhuruf A–D per ukuran: pertumbuhan omzet, pertumbuhan pesanan, nilai per pesanan, potongan, sisa per pesanan, tingkat batal, retur per pesanan, pembeli ulang per 100 pesanan.
- **Omzet yang hilang** (batal dan retur), **kebiasaan pembeli** per marketplace, **apa laku di mana**, **simulasi "kalau kita lakukan ini"**, **rencana tindakan** (tindakan, kapan, ukuran, sekarang, target), dan **tabel laporan lengkap** dua periode berdampingan.

#### 5. Penjualan per Toko — Perluas (`/laporan-toko`)
Paling penting untuk NSC karena ada 10 toko.
- **Kartu angka**: total omzet, pesanan, potongan, omzet bersih, jumlah toko yang tumbuh, konsentrasi (porsi toko terbesar).
- **Kartu per toko**: omzet, arah, porsi portofolio, bersih, potongan %, nilai per pesanan, % batal, % retur, label ciri (volume tinggi, rentang harga, jam puncak).
- **Profil kekuatan toko** (skor 0–100 terhadap toko terbaik: nilai pesanan, margin bersih, pertumbuhan, batal rendah, retur rendah, ragam produk).
- **Jam belanja per toko**, **hari terbaik per toko**, **efek gajian per toko**, **produk terlaris per toko**, **ekonomi per pesanan**, **rentang harga terlaris**.
- **Laporan toko**: persona pembeli, kekuatan, yang perlu dibenahi, langkah berikutnya. **Tabel perbandingan** antar-toko dengan bintang untuk yang terbaik di tiap ukuran.

#### 6. Penjualan per Lokasi — Baru, hanya TikTok
Peta provinsi, pulau, zona pengiriman dari gudang, pasar baru, strategi kota, 10 kota teratas.
**Shopee tidak bisa**: seluruh alamat disensor untuk app ini. Bangun untuk TikTok saja (kota dan provinsi tidak disensor) dan tulis di halaman berapa pesanan yang tidak punya alamat dan alasannya. Jangan mencoba lagi lewat API Shopee.

#### 7. Kecocokan Produk × Wilayah — Baru, hanya TikTok
Indeks 100 = produk laku sebanding ukuran wilayah; > 120 cocok, < 80 belum tergarap; sel bersampel kecil ditarik ke 100. Peta kecocokan produk × provinsi dengan profil produk. Batasan sama dengan nomor 6.

#### 8. Produk Gerbang — Perluas (`/produk-gerbang`)
Produk pertama yang dibeli pembeli baru, dan apakah pembelinya kembali.
- Alur 4 langkah (pembeli baru datang → lewat produk gerbang → tunggu N hari → beli lagi), jendela 60 atau 90 hari, hanya pembeli yang sudah "matang".
- Kartu angka: pembeli baru, kembali ≤ N hari, belum kembali, jeda median, produk bintang, produk yang siap dinilai (≥ 10 pembeli matang).
- **Empat peran produk**: Bintang (menarik dan menahan), Magnet (menarik saja), Penjaga (menahan saja), Perlu ditinjau; tiap peran dengan saran tindakan. **Peta peran** dan **rincian produk** (diagnosis → lakukan → ukur hasil).
- **Kapan pembeli kembali** (jeda median per produk → kapan kirim pengingat), **rencana tindakan dengan pencatat hasil** (garis dasar tersimpan, target, kapan dicek ulang), **cara mengukur**, dan **tabel semua produk gerbang** dengan batang kecukupan data.

#### 9. Penjualan per Gudang dan Rencana Stok — Baru
- **Rencana stok bulan depan**: siapkan berapa pcs, biaya stok (HPP × pcs), omzet yang diharapkan; pilihan skenario Hemat −10% / Normal / Promo +20% dan stok penyangga 0 / 7 / 14 hari.
- **Rumus perkiraan** (tampilkan di layar supaya tim gudang bisa mengecek): kecepatan jual 7, 30, dan 60 hari terakhir dengan bobot 50% / 30% / 20%; tanpa penjualan 30 hari dianggap berhenti; dikali jumlah hari bulan depan; lalu skenario; lalu penyangga. Samakan dengan hitungan Days of Supply yang sudah ada di `/gudang/dos`, jangan membuat rumus kedua.
- Kartu angka, kinerja 4 titik (dua bulan lalu → bulan lalu → bulan ini → perkiraan), dan **daftar kirim stok** per produk (kelas A/B, perkiraan, penyangga, siapkan, biaya) yang bisa diunduh.

#### 10. Analisa Pembatalan — Perluas (`/analisa-pembatalan`)
- Meteran tingkat batal dengan ambang sehat ≤ 10%, nilai batal, periode lalu, dan "kalau jadi 10%" (berapa pesanan dan rupiah terselamatkan).
- **Siapa yang bisa memperbaiki**: bisa dicegah toko (mis. pengiriman gagal), bisa dikurangi lewat komunikasi (pembeli tidak membayar, berubah pikiran), wajar dan biasanya pesan ulang (ubah alamat, varian, voucher), tidak jelas. Tiap kelompok dengan saran.
- Kartu angka: batal sisi penjual, kemungkinan pesan ulang, batal sebelum bayar, per marketplace, per metode bayar (PayLater dan COD), produk dengan batal ≥ 40% (minimal 5 pesanan), hari terburuk.
- Produk paling sering batal, kalender pembatalan, pembeli yang paling sering batal.

#### 11. Analisa Retur — Baru
Beda dari halaman Purna Jual, yang untuk operasional.
- Meteran tingkat retur (sehat < 2%, waspada 2–5%), nilai retur, bulan berjalan.
- Kartu angka: paket kembali, gagal kirim, retur/refund atas permintaan pembeli, dari pesanan periode sebelumnya, waktu kembali (rata-rata, median, terlama), gagal kirim COD, refund tanpa barang, kondisi barang sudah dicek.
- **Perjalanan paket retur** 5 tahap: dikirim → gagal/dikembalikan → perjalanan balik → diterima gudang → dicek dan masuk stok lagi. Tahap terakhir memakai status barang retur yang sudah ada di Purna Jual.
- Jenis retur, lama paket kembali, per toko, bulan lalu vs berjalan, **kenapa dikembalikan** dalam 6 kategori dengan tim penanggung jawab (rusak → packing, salah/kurang → picking, tidak sesuai deskripsi → konten, tidak diterima → CS/kurir, berubah pikiran → CS, gagal kirim kurir → gudang/COD), produk dengan retur, tabel paket, tindakan.
- Pilihan basis tanggal: tanggal pesanan atau tanggal retur.
- Ingat keanehan `get_return_list` yang tercatat di proyek ini: saringan waktu tidak berfungsi dan `page_size` harus 50.

#### 12. Insight — Perluas (`/insight`)
Sudah ada: peringatan menurut dampak, corong, pareto, metode bayar, alasan batal, temuan. Tambahkan yang belum: tren harian (bersih/kotor/pesanan/batal), jam belanja dan ritme mingguan, efek gajian, porsi per marketplace dengan potongannya, rentang harga terlaris, kalender pembatalan, pembeli teratas, dan pembeli yang paling sering batal. Peta wilayah hanya untuk TikTok.

#### 13. Kompas Bisnis — Perluas (`/kompas`)
- **Skor kesehatan 0–100** dari 6 pilar: Pertumbuhan, Profitabilitas, Diversifikasi, Pelanggan dan Layanan, Operasional, Produk dan Stok. Tiap pilar punya beberapa ukuran dengan batas sehat dan huruf A–D.
- Ringkasan periode satu kalimat, **yang harus ditangani hari ini** (data langsung), **12 angka kunci** dengan tren 3 periode, **3 keputusan terpenting minggu ini** (dari ukuran terburuk, dengan penanggung jawab dan ukurannya).
- **Bedah pilar**: tabel ukuran × 3 periode × batas sehat × huruf, artinya, akar masalah, dan yang harus dilakukan.
- Peta toko (siapa naik, siapa turun), ketergantungan marketplace, **proyeksi tanpa dan dengan tindakan** (Hemat / Normal / Promo, centang tindakan untuk melihat dampaknya), "bukan cuma omzet: sisanya berapa", konsentrasi produk (pareto), **peta risiko** (kemungkinan × dampak), **alarm ambang** dengan penanggung jawab, panduan "kalau angkanya begini → lakukan ini", dan **peta jalan 90 hari**.
- Ukuran yang butuh data resmi Shopee (respons chat, rating toko, poin penalti) **belum tersedia** karena endpoint Kesehatan Toko belum pernah diuji. Tampilkan sebagai "belum tersedia", jangan dikarang, dan keluarkan dari hitungan skor.

### Yang tidak ikut dibangun

- Tombol Analisa AI dan ringkasan AI (menunggu keputusan biaya).
- Data wilayah untuk Shopee (nomor 6 dan 7).
- Ukuran dari Kesehatan Toko Shopee di Kompas Bisnis.
- Lazada dan Blibli.

### Cara mengerjakan

- Satu branch, satu commit per halaman, lalu satu pull request. A dikerjakan lebih dulu sebagai commit tersendiri.
- Taruh kueri di `lib/` (ikuti pola `lib/insight.js` dan `lib/tambahan.js`), bukan di halaman.
- Halaman ini berat. Jalankan kueri besar berurutan, bukan bersamaan; batasi rentang bawaan ke satu bulan; periksa waktu tiap kueri di data production-sized (tabel `orders` ratusan ribu baris, 10 toko).
- Tidak ada perubahan pada tabel lama. Tabel baru hanya bila perlu (mis. garis dasar rencana tindakan di Produk Gerbang).
- Uji tiap halaman di 1440 px dan 375 px, mode terang dan gelap, lalu `npm run build` dan `npm run uji`.
- Di deskripsi pull request, tulis blok mana dari daftar ini yang tidak jadi dibangun dan alasannya.
