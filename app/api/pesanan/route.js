import { NextResponse } from 'next/server';
import { q, log } from '@/lib/db';

export const dynamic = 'force-dynamic';

/**
 * Menandai tahap alur kerja gudang. Shopee tidak menyimpan ini —
 * "resi dicetak" dan "selesai dikemas" adalah catatan internal kita.
 */
export async function POST(req) {
  const { aksi, ids } = await req.json();
  if (!Array.isArray(ids) || !ids.length) {
    return NextResponse.json({ ok: false, error: 'Tidak ada pesanan dipilih' }, { status: 400 });
  }
  const kolom = { cetak: 'printed_at', kemas: 'packed_at' }[aksi];
  const batal = { 'batal-cetak': 'printed_at', 'batal-kemas': 'packed_at' }[aksi];

  try {
    if (kolom) {
      // Menandai "dikemas" tanpa pernah "dicetak" tetap mengisi keduanya,
      // supaya urutan tahapnya tidak bolong.
      const juga = aksi === 'kemas' ? ', printed_at = COALESCE(printed_at, now())' : '';
      const r = await q(`UPDATE orders SET ${kolom} = COALESCE(${kolom}, now())${juga} WHERE id = ANY($1::bigint[]) RETURNING order_sn`, [ids]);
      await log('pesanan', `${ids.length} pesanan ditandai ${aksi === 'cetak' ? 'resi dicetak' : 'selesai dikemas'}`,
        { detail: { aksi, order_sn: r.map((x) => x.order_sn).slice(0, 200) } });
      return NextResponse.json({ ok: true, jumlah: ids.length });
    }
    if (batal) {
      const juga = aksi === 'batal-cetak' ? ', packed_at = NULL' : '';
      const r = await q(`UPDATE orders SET ${batal} = NULL${juga} WHERE id = ANY($1::bigint[]) RETURNING order_sn`, [ids]);
      // Pembatalan tanda cetak atau kemas juga dicatat: Meja Audit mencari resi yang dicetak lalu dihilangkan jejaknya.
      await log('pesanan', `${ids.length} pesanan dibatalkan tanda ${aksi === 'batal-cetak' ? 'resi dicetak' : 'selesai dikemas'}`,
        { ok: false, detail: { aksi, order_sn: r.map((x) => x.order_sn).slice(0, 200) } });
      return NextResponse.json({ ok: true, jumlah: ids.length });
    }
    return NextResponse.json({ ok: false, error: 'Aksi tidak dikenal' }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
