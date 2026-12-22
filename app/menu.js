import { IDash, IPulse, IChart, IMoney, IBag, IBox, ILink, IHouse, IStore, IClock, ICopy, IUpArrow,
         IMega, IUser, IBulb, ICompass, ICheck, IChat } from './Icons';

/**
 * Isi sidebar. Menu lama tidak boleh diubah nama, urutan, maupun grupnya;
 * menu baru masuk di akhir sub-menu induknya dengan baru: true
 * (docs/gaya-gurita/ANALITIK.md, Penempatan di menu).
 */
export const MENU = [
  { grup: 'Ringkasan', item: [
    { href: '/',             label: 'Dashboard',        Icon: IDash },
    { href: '/realtime',     label: 'Laporan Realtime', Icon: IPulse },
    { href: '/insight',      label: 'Insight',          Icon: IBulb,    baru: true },
    { href: '/kompas',       label: 'Kompas Bisnis',    Icon: ICompass, baru: true },
    { href: '/laporan-toko', label: 'Laporan Toko',     Icon: IChart, anak: [
        { href: '/laporan-toko',     label: 'Ringkasan toko' },
        { href: '/laporan-toko/produk', label: 'Laporan SKU' },
        { href: '/laporan-toko/sku', label: 'SKU Bocor' },
        { href: '/laporan-toko/waktu', label: 'Penjualan Per Waktu' },
        { href: '/laporan-toko/per-produk', label: 'Penjualan per Produk', baru: true },
        { href: '/laporan-toko/per-varian', label: 'Penjualan per Varian', baru: true },
        { href: '/laporan-toko/per-marketplace', label: 'Penjualan per Marketplace', baru: true },
        { href: '/laporan-toko/lokasi', label: 'Penjualan per Lokasi', baru: true },
        { href: '/laporan-toko/kecocokan-wilayah', label: 'Kecocokan Produk × Wilayah', baru: true },
        { href: '/analisa-pembatalan', label: 'Analisa Pembatalan', baru: true },
        { href: '/laporan-toko/analisa-retur', label: 'Analisa Retur', baru: true },
      ] },
    { href: '/iklan',        label: 'Iklan',            Icon: IMega, anak: [
        { href: '/iklan?v=ringkasan', label: 'Ringkasan', bawaan: true },
        { href: '/iklan?v=campaign',  label: 'Campaign' },
        { href: '/iklan?v=produk',    label: 'Per produk' },
        { href: '/iklan?v=jam',       label: 'Per jam' },
      ] },
    { href: '/pelanggan',    label: 'Pelanggan',        Icon: IUser, anak: [
        { href: '/pelanggan',          label: 'Data Pelanggan' },
        { href: '/pelanggan/retensi',  label: 'Retensi & Segmen' },
        { href: '/pelanggan/kurir',    label: 'Distribusi Kurir' },
        { href: '/produk-gerbang',     label: 'Produk Gerbang', baru: true },
      ] },
    { href: '/keuangan',     label: 'Keuangan',         Icon: IMoney, anak: [
        { href: '/keuangan',          label: 'Realtime' },
        { href: '/keuangan/mingguan', label: 'Laporan Mingguan' },
        { href: '/keuangan/bulanan',  label: 'Laporan Bulanan' },
        { href: '/keuangan/alokasi',  label: 'Alokasi Uang' },
        { href: '/keuangan/opex',     label: 'Beban Operasional' },
        { href: '/kalkulator-harga',  label: 'Kalkulator Harga', baru: true },
        { href: '/keuangan/transaksi', label: 'Transaksi', baru: true },
        { href: '/keuangan/arus-kas',  label: 'Arus Kas', baru: true },
        { href: '/keuangan/pemasukan', label: 'Pemasukan', baru: true },
      ] },
  ]},
  { grup: 'Operasional', item: [
    { href: '/pesanan',    label: 'Pesanan',    Icon: IBag, anak: [
        { href: '/pesanan?s=baru',       label: 'Pesanan baru',   kunci: 'baru' },
        { href: '/pesanan?s=gagalpack',  label: 'Proses gagal',   kunci: 'gagalpack' },
        { href: '/pesanan?s=verifikasi', label: 'Menunggu marketplace', kunci: 'verifikasi' },
        { href: '/pesanan?s=sisih',      label: 'Disisihkan',     kunci: 'sisih' },
        { href: '/pesanan?s=proses',     label: 'Sedang dikemas', kunci: 'proses' },
        { href: '/pesanan/scan',         label: 'Scan & Kirim' },
        { href: '/pesanan?s=pickup',     label: 'Siap dijemput',  kunci: 'pickup' },
        { href: '/pesanan?s=dikirim',    label: 'Dikirim',        kunci: 'dikirim' },
        { href: '/pesanan?s=selesai',    label: 'Selesai',        kunci: 'selesai' },
        { href: '/pesanan?s=batal',      label: 'Batal',          kunci: 'batal' },
        { href: '/pesanan?s=unpaid',     label: 'Belum dibayar',  kunci: 'unpaid' },
        { href: '/pesanan?s=semua',      label: 'Semua pesanan',  kunci: 'semua' },
        { href: '/pesanan/retur',        label: 'Purna Jual' },
        { href: '/pesanan/template',     label: 'Template Ekspor' },
      ] },
    { href: '/chat',       label: 'Chat',       Icon: IChat, baru: true, kunci: 'chat' },
    { href: '/produk',     label: 'Produk',     Icon: IBox, anak: [
        { href: '/produk?t=live',     label: 'Aktif', bawaan: true },
        { href: '/produk?t=habis',    label: 'Stok habis' },
        { href: '/produk?t=nonaktif', label: 'Nonaktif' },
        { href: '/produk?t=ditolak',  label: 'Ditolak' },
        { href: '/produk?t=semua',    label: 'Semua produk' },
        { href: '/produk/ulasan',     label: 'Ulasan' },
      ] },
    { href: '/salin-listing', label: 'Salin Listing', Icon: ICopy },
    { href: '/boost',      label: 'Boost Otomatis', Icon: IUpArrow },
    { href: '/master-sku', label: 'Master SKU', Icon: ILink },
    { href: '/gudang',     label: 'Gudang',     Icon: IHouse, anak: [
        { href: '/gudang',     label: 'Stok fisik' },
        { href: '/gudang/dos', label: 'Days of Supply' },
        { href: '/gudang/opname', label: 'Stock Opname' },
        { href: '/gudang/laporan', label: 'Laporan Stok' },
        { href: '/gudang/rencana', label: 'Rencana Stok', baru: true },
      ] },
  ]},
  { grup: 'Sistem', item: [
    { href: '/toko',    label: 'Toko Terhubung', Icon: IStore, anak: [
        { href: '/toko',   label: 'Shopee' },
        { href: '/tiktok', label: 'TikTok Shop' },
      ] },
    { href: '/antrean', label: 'Antrean Tugas',  Icon: IClock },
    { href: '/tugas',   label: 'Tugas Tim',      Icon: ICheck, baru: true },
    { href: '/pengguna', label: 'Pengguna',      Icon: IUser },
  ]},
];

/** Grup dan item yang sedang dibuka, untuk remah roti di topbar. */
export function posisiMenu(path, cari) {
  for (const g of MENU) {
    for (const it of g.item) {
      const aktif = it.href === '/' ? path === '/'
        : path === it.href || path.startsWith(it.href + '/')
          || (it.anak || []).some((a) => a.href.split('?')[0] === path);
      if (!aktif) continue;
      const sub = (it.anak || []).find((a) => anakDibuka(a, path, cari));
      return { grup: g.grup, item: it.label, sub: sub && sub.label !== it.label ? sub.label : null };
    }
  }
  return null;
}

/**
 * Sub-menu yang sedang dibuka. Halaman Pesanan menyimpan tab di parameter
 * `s` (tanpa parameter = Pesanan baru); anak lain cocok lewat jalur dan,
 * kalau alamatnya membawa parameter, nilai parameternya juga.
 */
export function anakDibuka(a, path, cari) {
  const [jalurA, kueriA] = a.href.split('?');
  if (a.kunci) {
    const s = cari?.get('s') || null;
    return path === '/pesanan' && (s ? s.split(',')[0] === a.kunci : a.kunci === 'baru');
  }
  if (path !== jalurA) return false;
  if (!kueriA) return true;
  return [...new URLSearchParams(kueriA).entries()].every(([k, v]) => {
    const kini = cari?.get(k);
    // /produk tanpa parameter menampilkan yang aktif, jadi anak bawaannya yang tersorot.
    if (kini === null || kini === undefined) return a.bawaan === true;
    return kini === v;
  });
}
