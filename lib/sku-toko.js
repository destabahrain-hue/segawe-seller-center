/**
 * Aturan SKU toko mana yang dipakai untuk Master SKU.
 *
 * - Varian punya SKU sendiri  -> pakai SKU varian.
 * - Produk TIDAK punya satu pun SKU varian -> pakai SKU induk.
 * - Produk punya SKU varian, tapi varian ini SKU-nya kosong -> TIDAK ada
 *   SKU (NULL). SKU induk tidak dipakai sebagai pengganti, supaya SKU induk
 *   tidak ikut jadi Master SKU / ikut tertaut di samping varian-variannya.
 *
 * "Punya SKU varian" hanya menghitung varian asli (model_id <> 0). Baris
 * model_id = 0 adalah baris semu untuk produk tanpa varian, isinya salinan
 * SKU induk — kalau ikut dihitung, produk tanpa varian malah kehilangan SKU.
 *
 * Semua potongan di bawah adalah SQL; alias tabelnya dioper sebagai argumen.
 */

/** Produk (alias p) punya minimal satu varian asli yang SKU-nya terisi. */
export const adaSkuVarianProduk = (p = 'p') => `EXISTS (
  SELECT 1 FROM product_models v
   WHERE v.product_id = ${p}.id AND v.model_id <> 0
     AND NULLIF(TRIM(v.model_sku),'') IS NOT NULL)`;

/** Sama, tapi dicari dari baris pesanan (alias oi) + pesanan (alias o). */
export const adaSkuVarianPesanan = (oi = 'oi', o = 'o') => `EXISTS (
  SELECT 1 FROM products vp
    JOIN product_models v ON v.product_id = vp.id
   WHERE vp.shop_id = ${o}.shop_id AND vp.item_id = ${oi}.item_id
     AND v.model_id <> 0
     AND NULLIF(TRIM(v.model_sku),'') IS NOT NULL)`;

/** SKU induk produk, atau NULL kalau produknya punya SKU varian. */
export const skuIndukProduk = (p = 'p') =>
  `CASE WHEN ${adaSkuVarianProduk(p)} THEN NULL ELSE NULLIF(TRIM(${p}.item_sku),'') END`;

/** SKU induk di baris pesanan, atau NULL kalau produknya punya SKU varian. */
export const skuIndukPesanan = (oi = 'oi', o = 'o', { trim = true } = {}) => {
  const induk = trim ? `NULLIF(TRIM(${oi}.item_sku),'')` : `NULLIF(${oi}.item_sku,'')`;
  return `CASE WHEN ${adaSkuVarianPesanan(oi, o)} THEN NULL ELSE ${induk} END`;
};

/** SKU toko untuk satu baris katalog (product_models pm LEFT JOIN products p). */
export const skuProduk = (pm = 'pm', p = 'p') =>
  `COALESCE(NULLIF(TRIM(${pm}.model_sku),''), ${skuIndukProduk(p)})`;

/** SKU toko untuk satu baris pesanan. */
export const skuPesanan = (oi = 'oi', o = 'o', { trim = true } = {}) => {
  const varian = trim ? `NULLIF(TRIM(${oi}.model_sku),'')` : `NULLIF(${oi}.model_sku,'')`;
  return `COALESCE(${varian}, ${skuIndukPesanan(oi, o, { trim })})`;
};
