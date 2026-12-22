import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  JALUR_IZIN, pastikanJalurBaca, JalurDitolak, queryAds, buatState, periksaState, stateMarketing,
  ymdWib, daftarHari, rentangTarik, offsetZona, zonaSamaWib, angka, uraiGmvMaxHarian,
  uraiIntegratedHarian, usulToko, UMUR_STATE_MS,
} from '../lib/tiktok-ads-murni.js';

test('hanya jalur baca yang diizinkan', () => {
  assert.equal(pastikanJalurBaca('/gmv_max/report/get/', 'GET'), true);
  assert.equal(pastikanJalurBaca('/oauth2/access_token/', 'POST'), true);
  for (const [p, m] of [
    ['/campaign/gmv_max/update/', 'POST'], ['/campaign/gmv_max/create/', 'POST'],
    ['/campaign/status/update/', 'POST'], ['/adgroup/budget/update/', 'POST'],
    ['/gmv_max/report/get/', 'POST'], ['/oauth2/access_token/', 'GET'], ['/oauth2/revoke_token/', 'POST'],
  ]) assert.throws(() => pastikanJalurBaca(p, m), JalurDitolak, `${m} ${p}`);
  for (const p of Object.keys(JALUR_IZIN)) assert.ok(!/create|update|delete|status|budget|bid|pause/.test(p), p);
});

test('parameter GET: larik jadi JSON', () => {
  const s = queryAds({ advertiser_id: '1', store_ids: ['9'], metrics: ['cost', 'roi'], kosong: null });
  const u = new URLSearchParams(s);
  assert.equal(u.get('store_ids'), '["9"]');
  assert.equal(u.get('metrics'), '["cost","roi"]');
  assert.equal(u.has('kosong'), false);
});

test('state HMAC: sah, palsu, kedaluwarsa', () => {
  const kini = Date.parse('2026-12-16T03:00:00Z');
  const st = buatState('rahasia', { kini, pengguna: 'prima' });
  assert.ok(stateMarketing(st));
  assert.equal(periksaState(st, 'rahasia', { kini: kini + 1000 }).u, 'prima');
  assert.throws(() => periksaState(st, 'salah', { kini }), /tidak cocok/);
  const [a, isi, t] = st.split('.');
  assert.throws(() => periksaState(`${a}.${isi}x.${t}`, 'rahasia', { kini }), /tidak cocok|rusak/);
  assert.throws(() => periksaState(st, 'rahasia', { kini: kini + UMUR_STATE_MS + 1 }), /kedaluwarsa/);
  assert.equal(stateMarketing('acak-mcp-state'), false);
  assert.throws(() => buatState(''), /TIKTOK_ADS_SECRET/);
});

test('tanggal WIB', () => {
  assert.equal(ymdWib(Date.parse('2026-12-15T17:00:00Z')), '2026-12-16');
  assert.equal(ymdWib(Date.parse('2026-12-15T16:59:00Z')), '2026-12-15');
  assert.deepEqual(daftarHari('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  assert.deepEqual(rentangTarik(7, Date.parse('2026-12-16T01:00:00Z')), { dari: '2026-12-09', sampai: '2026-12-16' });
});

test('zona waktu akun', () => {
  assert.equal(offsetZona('Asia/Jakarta'), 7);
  assert.equal(offsetZona('Etc/GMT-7'), 7);
  assert.equal(offsetZona('Etc/GMT-8'), 8);
  assert.equal(offsetZona('UTC'), 0);
  assert.equal(offsetZona('Bukan/Zona'), null);
  assert.equal(zonaSamaWib('Etc/GMT-7'), true);
  assert.equal(zonaSamaWib('Asia/Singapore'), false);
});

test('angka uang dari string', () => {
  assert.equal(angka('9387.58'), 9387.58);
  assert.equal(angka('1,234.5'), 1234.5);
  assert.equal(angka(12), 12);
  assert.equal(angka('-'), null);
  assert.equal(angka(''), null);
  assert.equal(angka(null), null);
});

test('urai laporan GMV Max harian (contoh resmi dokumen)', () => {
  const j = { code: 0, message: 'OK', data: { list: [
    { dimensions: { advertiser_id: '1', stat_time_day: '2026-12-14 00:00:00' },
      metrics: { cost: '9387.58', cost_per_order: '1.41', gross_revenue: '43117.68', net_cost: '6550.08', orders: '6674', roi: '4.59' } },
    { dimensions: { advertiser_id: '1', stat_time_day: '2026-12-15' },
      metrics: { cost: '7230.56', gross_revenue: '31547.59', net_cost: '7230.56', orders: '5036', roi: '4.36' } },
  ] } };
  const m = uraiGmvMaxHarian(j);
  assert.deepEqual([...m.keys()], ['2026-12-14', '2026-12-15']);
  assert.equal(m.get('2026-12-14').cost, 9387.58);
  assert.equal(m.get('2026-12-14').orders, 6674);
  assert.equal(m.get('2026-12-15').gross_revenue, 31547.59);
  assert.throws(() => uraiGmvMaxHarian({ code: 40100, message: 'throttled' }), /40100/);
  assert.equal(uraiGmvMaxHarian({ code: 0, data: { list: [] } }).size, 0);
});

test('urai integrated harian', () => {
  const j = { code: 0, data: { list: [
    { dimensions: { stat_time_day: '2026-12-14 00:00:00', country_code: 'ID' }, metrics: { spend: '100.5' } },
    { dimensions: { stat_time_day: '2026-12-14 00:00:00', country_code: 'MY' }, metrics: { spend: '1' } },
  ] } };
  assert.equal(uraiIntegratedHarian(j).get('2026-12-14'), 101.5);
  assert.equal(uraiIntegratedHarian({ code: 1 }).size, 0);
});

test('usul pemetaan toko', () => {
  const nsc = [{ shop_id: '7495', shop_name: 'HUMAIRA INDOSHOP' }, { shop_id: '8', shop_name: 'Toko B' }];
  assert.equal(usulToko({ store_id: '7495', store_name: 'x' }, nsc), '7495');
  assert.equal(usulToko({ store_id: '1', store_name: 'humaira indoshop' }, nsc), '7495');
  assert.equal(usulToko({ store_id: '1', store_name: 'Lain' }, nsc), null);
});
