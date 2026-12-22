import { NextResponse } from 'next/server';
import { q, log } from '@/lib/db';
import { sesi } from '@/lib/auth';
import { izinChat, tokoChat } from '@/lib/chat-izin';
import { BATAS_TEKS, BATAS_JUDUL } from '@/lib/chat-template';

export const dynamic = 'force-dynamic';

const PLATFORM = 'shopee';

/** Siapa pun yang boleh membuka Chat boleh menyusun template; tiap perubahan dicatat di log. */
export async function POST(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const b = await req.json().catch(() => ({}));
    const judul = String(b.judul || '').trim();
    const isi = String(b.isi || '').replace(/\r\n/g, '\n').trim();
    const shopId = b.shop_id ? String(b.shop_id) : null;
    const oleh = sesi()?.nama || null;

    if (!judul) return NextResponse.json({ ok: false, error: 'Judul template kosong' }, { status: 400 });
    if (judul.length > BATAS_JUDUL) return NextResponse.json({ ok: false, error: `Judul lebih dari ${BATAS_JUDUL} karakter` }, { status: 400 });
    if (!isi) return NextResponse.json({ ok: false, error: 'Isi template kosong' }, { status: 400 });
    if (isi.length > BATAS_TEKS) return NextResponse.json({ ok: false, error: `Isi lebih dari ${BATAS_TEKS} karakter (batas Shopee)` }, { status: 400 });
    if (shopId && !(await tokoChat(shopId))) return NextResponse.json({ ok: false, error: 'Toko tidak dikenal' }, { status: 400 });

    try {
      if (b.id) {
        const r = await q(
          `UPDATE chat_template SET judul = $2, isi = $3, shop_id = $4, diubah_oleh = $5, updated_at = now()
            WHERE id = $1 AND platform = $6 RETURNING id`,
          [Number(b.id), judul, isi, shopId, oleh, PLATFORM]);
        if (!r.length) return NextResponse.json({ ok: false, error: 'Template tidak ditemukan' }, { status: 404 });
        await log('chat', `Template balasan "${judul}" diubah oleh ${oleh || '-'}`);
        return NextResponse.json({ ok: true, id: Number(b.id) });
      }
      const r = await q(
        `INSERT INTO chat_template (platform, shop_id, judul, isi, dibuat_oleh, diubah_oleh)
         VALUES ($1, $2, $3, $4, $5, $5) RETURNING id`,
        [PLATFORM, shopId, judul, isi, oleh]);
      await log('chat', `Template balasan "${judul}" dibuat oleh ${oleh || '-'}`);
      return NextResponse.json({ ok: true, id: r[0]?.id });
    } catch (e) {
      if (e.code === '23505') {
        return NextResponse.json({ ok: false, error: `Judul "${judul}" sudah dipakai template lain untuk toko yang sama` }, { status: 409 });
      }
      throw e;
    }
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}

export async function DELETE(req) {
  const { tolak } = await izinChat();
  if (tolak) return tolak;
  try {
    const id = Number(new URL(req.url).searchParams.get('id'));
    if (!id) return NextResponse.json({ ok: false, error: 'id kosong' }, { status: 400 });
    const r = await q('DELETE FROM chat_template WHERE id = $1 AND platform = $2 RETURNING judul', [id, PLATFORM]);
    if (!r.length) return NextResponse.json({ ok: false, error: 'Template tidak ditemukan' }, { status: 404 });
    await log('chat', `Template balasan "${r[0].judul}" dihapus oleh ${sesi()?.nama || '-'}`);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e.message }, { status: 500 });
  }
}
