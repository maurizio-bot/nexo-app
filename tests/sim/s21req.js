// S21 (R-2, auditoría 3464): una req/acc firmada ya no vale siempre ni las veces que llegue.
//  Q1 la 1.ª llega con sgOk · Q2 el mismo paquete otra vez (replay) se ignora (sigue 1 entrega) · Q3 ts de hace 8 d: llega (que llegue manda)
//  pero sgOk=false (a la bandeja a mano) · Q4 ts de hace 6 d: sgOk · Q5 ts a +20 min: sgOk=false
//  Q6 tope 200: 201 solicitudes distintas, la 1.ª se poda; su replay ya no es «repetida» pero su ts < piso → sgOk=false (llega, sin firma)
//  Q7 si la entrega a la bandeja falla (excepción), el reintento del mismo paquete SÍ pasa (no se anotó)
'use strict';
const { importSrc } = require('./srcmod');
const LOG = console.log;
(async () => {
  const r = { prueba: 's21req' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const disk = {};
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return {}; } };
  global.window = { crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plug } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const w0 = console.warn, l0 = console.log; if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  const C = await importSrc('vault/e2e_crypto.js'); await C.initE2E().catch(() => null);
  const H = await importSrc('ui/ble_helpers.js');
  const M = await importSrc('net/net_req.js'); const { netReq } = M;
  const SID = String(await H.nexoIdFromPk(C.e2eMyPublicKey())).toLowerCase(), RID = 'nx5r0000aa';
  const pubS = [];
  const S = Object.assign({}, netReq, { _sealKeyFor: async () => null, me: () => SID, online: () => true, _publish: async (ev) => { pubS.push(ev); return true; } });
  const got = []; let fallar = false;
  const R = Object.assign({}, netReq, { me: () => RID, online: () => true, ble: { _onNetRequest: (e) => { if (fallar) throw new Error('bandeja'); got.push(e); } } });
  const real = Date.now; let skew = 0; Date.now = () => real() + skew;
  const mk = async (sk) => { skew = sk; pubS.length = 0; await S.sendRequest(RID, 'req', 'Ana', {}); skew = 0; return pubS[0].content; };
  M._sgReset();
  const p1 = await mk(0);
  await R._onReq(p1); ok('Q1_primera_llega_firmada', got.length === 1 && got[0].sgOk === true, 'n=' + got.length + ' sg=' + (got[0] && got[0].sgOk));
  await R._onReq(p1); ok('Q2_replay_se_ignora', got.length === 1, 'n=' + got.length);
  await R._onReq(await mk(-8 * 86400000)); ok('Q3_8d_llega_sin_firma', got.length === 2 && got[1].sgOk === false, 'n=' + got.length + ' sg=' + (got[1] && got[1].sgOk));
  await R._onReq(await mk(-6 * 86400000)); ok('Q4_6d_firmada', got.length === 3 && got[2].sgOk === true, 'n=' + got.length);
  await R._onReq(await mk(20 * 60000)); ok('Q5_futuro_sin_firma', got.length === 4 && got[3].sgOk === false, 'n=' + got.length);
  M._sgReset(); got.length = 0;
  const primera = await mk(-6 * 86400000);
  await R._onReq(primera);
  for (let i = 1; i <= 200; i++) await R._onReq(await mk(-6 * 86400000 + i * 60000));
  ok('Q6a_201_entregadas', got.length === 201, 'n=' + got.length);
  await R._onReq(primera);
  ok('Q6b_la_podada_no_reaparece_firmada', got.length === 202 && got[201].sgOk === false, 'n=' + got.length + ' sg=' + (got[201] && got[201].sgOk));
  M._sgReset(); got.length = 0;
  const p7 = await mk(0); fallar = true; await R._onReq(p7).catch(() => {}); fallar = false;
  await R._onReq(p7); ok('Q7_fallo_de_bandeja_el_reintento_pasa', got.length === 1 && got[0].sgOk === true, 'n=' + got.length);
  Date.now = real; console.warn = w0; console.log = l0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('S21REQ ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { LOG('S21REQ ' + JSON.stringify({ prueba: 's21req', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
