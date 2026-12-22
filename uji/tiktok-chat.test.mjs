import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  JALUR, tandaWebhook, webhookSah, dariDetik, uraiKonten, jenisTiktok, sumberDariPeran, petakanPesanTiktok,
  cuplikanTiktok, pembeliDari, jelaskanGalat, urlGambarSah, PESAN_OTORISASI_ULANG,
  potongVideo, urlUnggahSah, TARGET_VIDEO_CHAT,
} from '../lib/tiktok-chat-murni.js';

test('jalur API sesuai API Reference Customer Service', () => {
  assert.equal(JALUR.percakapan, '/customer_service/202309/conversations');
  assert.equal(JALUR.pesan('123'), '/customer_service/202309/conversations/123/messages');
  assert.equal(JALUR.kirim('123'), '/customer_service/202606/conversations/123/messages');
  assert.equal(JALUR.baca('123'), '/customer_service/202309/conversations/123/messages/read');
  assert.equal(JALUR.unggahGambar, '/customer_service/202309/images/upload');
});

// Contoh yang bisa direproduksi dari halaman Webhooks › Overview.
const BADAN = '{"type":1,"tts_notification_id":"7380066284010030890","shop_id":"7495540735365777507","timestamp":1718305585,"data":{"is_on_hold_order":true,"order_id":"576653688135258178","order_status":"UNPAID","update_time":1718305585}}';
const HARAP = '5dec0f11ec2f6783b8deee53c9ffbf8d024302f7c7e7fa55a35d17629031ac05';

test('tanda tangan webhook cocok dengan contoh dokumen', () => {
  assert.equal(tandaWebhook('abcdef', '123', BADAN), HARAP);
  assert.equal(webhookSah({ appKey: 'abcdef', appSecret: '123', badanMentah: BADAN, authorization: HARAP }), true);
  assert.equal(webhookSah({ appKey: 'abcdef', appSecret: '123', badanMentah: BADAN, authorization: HARAP.toUpperCase() }), true);
});

test('tanda tangan webhook ditolak bila salah, kosong, atau badan diubah', () => {
  const dasar = { appKey: 'abcdef', appSecret: '123', badanMentah: BADAN };
  assert.equal(webhookSah({ ...dasar, authorization: null }), false);
  assert.equal(webhookSah({ ...dasar, authorization: `Bearer ${HARAP}` }), false);
  assert.equal(webhookSah({ ...dasar, authorization: HARAP.slice(0, -1) + '0' }), false);
  assert.equal(webhookSah({ ...dasar, badanMentah: BADAN.replace('UNPAID', 'PAID'), authorization: HARAP }), false);
  assert.equal(webhookSah({ ...dasar, appSecret: '', authorization: HARAP }), false);
});

test('waktu detik Unix; 0 dan kosong bukan 1970', () => {
  assert.equal(dariDetik(0), null);
  assert.equal(dariDetik(null), null);
  assert.equal(dariDetik('abc'), null);
  assert.equal(dariDetik(1691411573).toISOString(), '2023-08-07T12:32:53.000Z');
});

test('content JSON string diurai aman', () => {
  assert.deepEqual(uraiKonten('{"content":"halo"}'), { content: 'halo' });
  assert.deepEqual(uraiKonten('bukan json'), {});
  assert.deepEqual(uraiKonten(null), {});
});

test('jenis dan peran TikTok dipetakan ke istilah chat NSC', () => {
  assert.equal(jenisTiktok('TEXT'), 'text');
  assert.equal(jenisTiktok('PRODUCT_CARD'), 'item');
  assert.equal(jenisTiktok('ALLOCATED_SERVICE'), 'notification');
  assert.equal(jenisTiktok('BUYER_ENTER_FROM_ORDER'), 'lihat_pesanan');
  assert.equal(jenisTiktok('JENIS_BARU'), 'jenis_baru');
  assert.equal(sumberDariPeran('ROBOT'), 'chatbot');
  assert.equal(sumberDariPeran('SYSTEM'), 'server');
  assert.equal(sumberDariPeran('CUSTOMER_SERVICE'), 'tiktok_customer_service');
});

test('pesan teks, gambar, kartu, dan tersembunyi', () => {
  const t = petakanPesanTiktok({ id: '7494560109732334263', type: 'TEXT', content: '{"content": "simple text message"}',
    create_time: 1691411573, is_visible: true, sender: { role: 'BUYER', nickname: 'Albert' } });
  assert.equal(t.message_id, '7494560109732334263');
  assert.equal(t.dari_pembeli, true);
  assert.equal(t.teks, 'simple text message');
  assert.equal(t.isi, null);
  assert.equal(cuplikanTiktok(t), 'simple text message');

  const g = petakanPesanTiktok({ id: '1', type: 'IMAGE', content: '{"height":"290","url":"https://p16-oec-va.ibyteimg.com/a.image","width":"304"}',
    create_time: 1, sender: { role: 'SHOP' } });
  assert.deepEqual(g.media, { url: 'https://p16-oec-va.ibyteimg.com/a.image', lebar: 304, tinggi: 290 });
  assert.equal(g.dari_pembeli, false);
  assert.equal(cuplikanTiktok(g), '[Gambar]');

  const k = petakanPesanTiktok({ id: '2', type: 'ORDER_CARD', content: '{"order_id":"576653688135258178"}', sender: { role: 'BUYER' } });
  assert.equal(k.order_sn, '576653688135258178');
  assert.equal(k.dibuat, null);

  // Webhook NEW_MESSAGE memakai message_id, bukan id.
  const w = petakanPesanTiktok({ message_id: '722323407926368819', type: 'TEXT', content: '{"content":"444"}', sender: { role: 'BUYER' } });
  assert.equal(w.message_id, '722323407926368819');

  const h = petakanPesanTiktok({ id: '3', type: 'NOTIFICATION', content: '{"content":"Beri nilai"}', is_visible: false, sender: { role: 'SYSTEM' } });
  assert.equal(h.status, 'tersembunyi');
  assert.equal(cuplikanTiktok(h), '[Pesan sistem]');
});

test('peserta pembeli diambil dari participants', () => {
  const c = { participants: [{ role: 'SHOP', user_id: '1' }, { role: 'BUYER', user_id: '7494560109732334262', nickname: 'Albert' }] };
  assert.equal(pembeliDari(c).user_id, '7494560109732334262');
  assert.equal(pembeliDari({}), null);
});

test('galat izin minta otorisasi ulang; galat percakapan dijelaskan', () => {
  const izin = jelaskanGalat({ kode: 105005, message: 'TikTok 105005: Access denied' });
  assert.equal(izin.jenis, 'izin');
  assert.ok(izin.teks.startsWith(PESAN_OTORISASI_ULANG));
  assert.equal(jelaskanGalat({ kode: 45109001, message: 'x' }).jenis, 'ditutup');
  assert.equal(jelaskanGalat({ kode: 45101004, message: 'x' }).jenis, 'kuota');
  assert.equal(jelaskanGalat({ kode: 1, message: 'lain' }).teks, 'lain');
});

test('token toko hanya dikirim ke CDN TikTok lewat https', () => {
  assert.equal(urlGambarSah('https://p16-oec-va.ibyteimg.com/tos/a.image?x=1'), true);
  assert.equal(urlGambarSah('https://p16-oec-ttp.tiktokcdn-us.com/a'), true);
  assert.equal(urlGambarSah('http://p16-oec-va.ibyteimg.com/a'), false);
  assert.equal(urlGambarSah('https://ibyteimg.com.jahat.example/a'), false);
  assert.equal(urlGambarSah('https://jahat.example/?u=ibyteimg.com'), false);
  assert.equal(urlGambarSah('bukan url'), false);
});

test('tautan otorisasi toko TikTok memakai domain Rest of World dari dokumen', async () => {
  const { urlOtorisasiToko, izinChatDari } = await import('../lib/tiktok-otorisasi.js');
  assert.equal(urlOtorisasiToko('7672934763633395457'),
    'https://services.tiktokshop.com/open/authorize?service_id=7672934763633395457');
  // Tanpa nilai bawaan: service_id wajib dari app TikTok Segawe sendiri.
  assert.throws(() => urlOtorisasiToko(''), /TIKTOK_SERVICE_ID belum diisi/);
  assert.throws(() => urlOtorisasiToko('abc&x=1'));
  const { tautanOtorisasi } = await import('../lib/tiktok-otorisasi.js');
  const link = 'https://services.tiktokshop.com/open/authorize?service_id=123456';
  assert.equal(tautanOtorisasi({ TIKTOK_AUTH_LINK: ` ${link} `, TIKTOK_SERVICE_ID: '999999' }), link);
  assert.equal(tautanOtorisasi({ TIKTOK_SERVICE_ID: '123456' }), link);
  assert.throws(() => tautanOtorisasi({}), /TIKTOK_SERVICE_ID belum diisi/);
  assert.deepEqual(izinChatDari({ granted_scopes: ['seller.order.info', 'seller.customer_service'] }).chat, true);
  assert.equal(izinChatDari({ granted_scopes: ['seller.order.info'] }).chat, false);
  assert.equal(izinChatDari({}).chat, null);
});

test('perjalanan paket TikTok dipetakan dari Get Order Tracking, terlama dulu', async () => {
  const { JALUR_LACAK, petakanJejakTiktok } = await import('../lib/tiktok-chat-murni.js');
  assert.equal(JALUR_LACAK('576461413038785752'), '/fulfillment/202309/orders/576461413038785752/tracking');
  const j = petakanJejakTiktok({ tracking: [
    { description: 'Your package was delivered!\n', update_time_millis: 1694685539000, action_code: 50101 },
    { description: 'Paket dijemput', update_time_millis: 1694600000000, action_code: 40101 },
    { description: '', update_time_millis: 0 },
  ] });
  assert.equal(j.length, 2);
  assert.equal(j[0].catatan, 'Paket dijemput');
  assert.equal(j[1].catatan, 'Your package was delivered!');
  assert.equal(j[1].waktu, new Date(1694685539000).toISOString());
  assert.deepEqual(petakanJejakTiktok(null), []);
});

const MB = 1024 * 1024;
test('potongan video mengikuti panduan Large File Uploads', () => {
  assert.equal(JALUR.unggahMulai, '/open/202512/file/init');
  assert.equal(TARGET_VIDEO_CHAT, '[POST]/customer_service/202309/conversations/{conversation_id}/messages');
  assert.deepEqual(potongVideo(0), []);
  assert.deepEqual(potongVideo(3 * MB), [[0, 3 * MB]]);
  assert.deepEqual(potongVideo(20 * MB), [[0, 20 * MB]]);
  assert.deepEqual(potongVideo(23 * MB), [[0, 23 * MB]]);
  assert.deepEqual(potongVideo(26 * MB), [[0, 20 * MB], [20 * MB, 26 * MB]]);
  const besar = potongVideo(100 * MB);
  assert.equal(besar.length, 5);
  for (const [a, b] of besar) assert.ok(b - a >= 5 * MB && b - a <= 30 * MB);
  assert.equal(besar.at(-1)[1], 100 * MB);
});

test('upload_url hanya https ke domain TikTok Shop', () => {
  assert.ok(urlUnggahSah('https://open-api.tiktokglobalshop.com/file/v1/upload'));
  assert.ok(urlUnggahSah('https://open-api.tiktokglobalshop.com/file/202512/upload?x=1'));
  assert.ok(!urlUnggahSah('http://open-api.tiktokglobalshop.com/file/v1/upload'));
  assert.ok(!urlUnggahSah('https://tiktokglobalshop.com.contoh.id/upload'));
  assert.ok(!urlUnggahSah('bukan url'));
});
