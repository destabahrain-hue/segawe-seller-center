import Shell from '../../Shell';
import { Galat } from '../../UI';
import { ensureSchema, q } from '@/lib/db';
import Penyusun from './Penyusun';

export const dynamic = 'force-dynamic';

const PLATFORM = 'shopee';

/** Di bawah /chat: Shell menolak peran tanpa izin Chat, dan siapa pun yang boleh membuka Chat boleh menyusun template. */
export default async function TemplateBalasan() {
  let toko = [], template = [], galat = null;
  try {
    await ensureSchema();
    // Template tersimpan sekali (platform 'shopee') dan berlaku juga untuk chat TikTok; toko TikTok boleh dipilih.
    toko = await q(`SELECT platform, shop_id, nama FROM toko_semua WHERE platform IN ('shopee', 'tiktok') AND status = 'active'
                     ORDER BY platform, nama`);
    template = await q(`SELECT id, shop_id, judul, isi, dibuat_oleh, diubah_oleh, updated_at FROM chat_template
                         WHERE platform = $1 ORDER BY shop_id IS NOT NULL, shop_id, lower(judul)`, [PLATFORM]);
  } catch (e) {
    galat = e.message;
  }

  return (
    <Shell judul="Template Balasan" rute="/chat"
           kanan={<a className="btn btn-sm" href="/chat">Kembali ke Chat</a>}>
      {galat ? <Galat pesan={galat} /> : (
        <Penyusun
          toko={toko.map((t) => ({ shop_id: String(t.shop_id), nama: t.platform === 'tiktok' ? `${t.nama} (TikTok Shop)` : t.nama }))}
          template={template.map((t) => ({
            id: String(t.id), shop_id: t.shop_id, judul: t.judul, isi: t.isi,
            oleh: t.diubah_oleh || t.dibuat_oleh || '', diubah: t.updated_at ? new Date(t.updated_at).toISOString() : '',
          }))} />
      )}
    </Shell>
  );
}
