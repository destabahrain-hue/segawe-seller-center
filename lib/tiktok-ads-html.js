/** Halaman HTML sederhana untuk rute TikTok Ads (otorisasi, callback, diagnosa). Semua isi di-escape. */

export function aman(nilai) {
  return String(nilai == null ? '' : nilai)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function rupiah(n) {
  if (n === null || n === undefined || !Number.isFinite(Number(n))) return '—';
  return 'Rp ' + Number(n).toLocaleString('id-ID', { maximumFractionDigits: 2 });
}

export function waktu(t) {
  if (!t) return '—';
  return new Date(t).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB';
}

export function halaman(judul, isi, status = 200) {
  const html = `<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${aman(judul)}</title>
<style>
  body{font:14px/1.55 system-ui,-apple-system,Segoe UI,sans-serif;margin:0;padding:24px;background:#f6f7f9;color:#1a1a1a}
  .kotak{max-width:1100px;margin:0 auto 16px;background:#fff;border-radius:12px;padding:20px 24px;box-shadow:0 1px 3px rgba(0,0,0,.08)}
  h1{margin:0 0 6px;font-size:19px} h2{margin:0 0 10px;font-size:16px}
  p{margin:0 0 12px;color:#444}
  table{width:100%;border-collapse:collapse;font-size:13px}
  th,td{text-align:left;padding:6px 8px;border-top:1px solid #eee;vertical-align:top}
  th{color:#555;font-weight:600;background:#fafafa}
  code,pre{background:#f2f3f5;border-radius:4px;font-size:12px}
  code{padding:1px 5px} pre{padding:10px;overflow:auto;max-height:420px;white-space:pre-wrap;word-break:break-all}
  .ok{color:#0f766e;font-weight:600} .gagal{color:#b91c1c;font-weight:600} .waspada{color:#b45309;font-weight:600}
  .tombol{display:inline-block;background:#111;color:#fff;padding:8px 14px;border-radius:8px;text-decoration:none;font-weight:600}
  .angka{font-size:22px;font-weight:700} .kartu{display:inline-block;min-width:180px;margin:0 16px 8px 0}
  .catatan{padding:10px 12px;background:#fff8e6;border-left:3px solid #f0b429;border-radius:4px;font-size:13px;color:#6b4e00;margin-top:10px}
</style></head><body>${isi}</body></html>`;
  return new Response(html, {
    status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
  });
}
