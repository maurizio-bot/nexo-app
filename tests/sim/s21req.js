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
  const M = await importSrc('net/net_req.js'); const netReq = Object.assign({ _oidaAun: () => false }, M.netReq); // F-212: _oidaAun, en la app, viene de net_oida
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
  // Q8 (revisora 1+2): la firma ECDSA es maleable (s → n−s, o un base64 no canónico): el replay con OTRA sg del mismo contenido NO entra como nuevo
  const SH = await importSrc('net/net_link_shared.js');
  const N = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
  const reenc = async (b64, f) => {
    const raw = SH._unb64(b64), key = await crypto.subtle.importKey('raw', SH._reqAesKey(RID), 'AES-GCM', false, ['decrypt', 'encrypt']);
    const o = JSON.parse(new TextDecoder().decode(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, key, raw.subarray(12)))));
    f(o); const iv = SH._rnd(12);
    return SH._b64(SH._cat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(o))))));
  };
  const maleaSn = (sg) => { const u = SH._unb64(sg); let sv = 0n; for (let i = 32; i < 64; i++) sv = (sv << 8n) | BigInt(u[i]); let t = N - sv; const v = new Uint8Array(u); for (let i = 63; i >= 32; i--) { v[i] = Number(t & 255n); t >>= 8n; } return SH._b64(v); };
  M._sgReset(); got.length = 0;
  const p8 = await mk(0); await R._onReq(p8);
  await R._onReq(await reenc(p8, (o) => { o.sg = maleaSn(o.sg); }));
  ok('Q8a_sg_con_s_cambiada_no_entra_como_nueva', got.length === 1, 'n=' + got.length + ' sg=' + (got[1] && got[1].sgOk));
  await R._onReq(await reenc(p8, (o) => { o.sg = o.sg.replace(/(.)==$/, (m, c) => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'[('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.indexOf(c)) | 1] + '=='); }));
  ok('Q8b_base64_no_canonico_no_entra_como_nueva', got.length === 1, 'n=' + got.length);
  // Q9 (revisora 3+4): empate de ts en el piso no deja repetir; 201 con ts a +9 min (futuro dentro de la ventana) no tumban a las legítimas
  M._sgReset(); got.length = 0;
  for (let i = 0; i < 201; i++) await R._onReq(await mk(9 * 60000 + i));
  const antes9 = got.length;
  await R._onReq(await mk(0));
  ok('Q9_ts_futuro_no_envenena_el_piso', got.length === antes9 + 1 && got[antes9].sgOk === true, 'n=' + got.length + ' sg=' + (got[antes9] && got[antes9].sgOk));
  // Q10 (revisora 5): el descarte por reloj en ble_links queda dicho en el registro y no agrega nada
  const BL = await importSrc('ui/ble_links.js');
  const wl = []; const wprev = console.warn; console.warn = (...x) => wl.push(x.join(' '));
  BL.BLE_LINK_METHODS._onNetRequest.call({}, { id: RID, pk: 'x', idk: true, sgOk: false, fr: true, kind: 'req' });
  console.warn = wprev;
  ok('Q10_descarte_por_reloj_con_motivo', wl.some((l) => /firma no vale \(fuera de 7 d.*descartada/.test(l)), wl.join('|'));
  // SEG-E (req-3): el nombre y los datos van firmados. Quien conozca el ID puede abrir lo que va sin sellar, cambiar el nombre y volver a dejarlo
  M._sgReset(); got.length = 0;
  const p11 = await mk(0);
  await R._onReq(await reenc(p11, (o) => { o.name = 'Mamá'; }));
  ok('Q11_nombre_cambiado_no_entra', got.length === 0, 'n=' + got.length + ' ' + (got[0] && got[0].name));
  await R._onReq(p11); ok('Q12_la_buena_entra_con_su_nombre', got.length === 1 && got[0].name === 'Ana' && got[0].sgOk === true, 'n=' + got.length);
  M._sgReset(); got.length = 0; // (versión de antes: solo la firma req-2; y quien le quite la nueva no deja fuera a la buena)
  await R._onReq(await reenc(p11, (o) => { delete o.sg3; delete o.x4; delete o.sg4; o.name = 'Otra'; }));
  ok('Q13_version_de_antes_entra', got.length === 1 && got[0].sgOk === true, 'n=' + got.length);
  await R._onReq(p11); ok('Q14_la_firmada_entera_corrige_el_nombre', got.length === 2 && got[1].name === 'Ana', 'n=' + got.length);
  await R._onReq(p11); ok('Q15_y_repetida_se_ignora', got.length === 2, 'n=' + got.length);
  // con la bandeja DE VERDAD y su freno de 30 s: llega primero la copia a la que le quitaron la firma entera y le cambiaron el nombre
  M._sgReset(); const ls = {}; global.localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
  const real2 = Object.assign(Object.create(BL.BLE_LINK_METHODS), { localNexoId: RID, net: null });
  const R2 = Object.assign({}, netReq, { me: () => RID, online: () => true, ble: real2 });
  const p12 = await mk(0), enBandeja = () => real2._reqStore('nexo_req_in').map((x) => x.name);
  await R2._onReq(await reenc(p12, (o) => { delete o.sg3; delete o.x4; delete o.sg4; o.name = 'Mamá'; }));
  ok('Q16_la_copia_entra_en_la_bandeja', JSON.stringify(enBandeja()) === '["Mamá"]', JSON.stringify(enBandeja()));
  await R2._onReq(p12); ok('Q17_la_buena_la_corrige_sin_esperar', JSON.stringify(enBandeja()) === '["Ana"]', JSON.stringify(enBandeja()));
  real2._reqSeen = new Map(); M._sgReset(); // (más tarde, otra vez la copia: no pisa el nombre firmado)
  await R2._onReq(await reenc(p12, (o) => { delete o.sg3; delete o.x4; delete o.sg4; o.name = 'Mamá'; }));
  ok('Q18_la_copia_no_pisa_el_nombre_firmado', JSON.stringify(enBandeja()) === '["Ana"]', JSON.stringify(enBandeja()));
  // la copia por internet de una solicitud que ya llegó DE CERCA no le quita esa marca (con ella se agrega por el camino de cerca)
  const cerca = real2._reqStore('nexo_req_in'); cerca[0] = { id: SID, pk: cerca[0].pk, name: 'Ana', near: 1, pf: 1, dev: 'AA:BB', at: Date.now(), sk: null }; real2._reqSave('nexo_req_in', cerca);
  real2._reqSeen = new Map([[SID, Date.now()]]); M._sgReset(); const p13 = await mk(0);
  await R2._onReq(p13); real2._reqSave('nexo_req_in', []); real2._reqSeen = new Map(); await R2._onReq(p13); // (frenada, el usuario la rechaza, y al reabrir vuelve del buzón)
  ok('Q19_la_rechazada_no_reaparece', enBandeja().length === 0, JSON.stringify(enBandeja()));
  real2._reqSave('nexo_req_in', cerca); real2._reqSeen = new Map(); M._sgReset(); await R2._onReq(p13);
  const c1 = real2._reqStore('nexo_req_in')[0] || {}; ok('Q20_sigue_siendo_de_cerca', c1.near === 1 && c1.pf === 1 && c1.dev === 'AA:BB', JSON.stringify([c1.near, c1.pf, c1.dev]));
  Date.now = real; console.warn = w0; console.log = l0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('S21REQ ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { LOG('S21REQ ' + JSON.stringify({ prueba: 's21req', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
