// Auditoría 06-12, hallazgos 7 y 11 (Wi-Fi Direct):
//  7  los errores se clasificaban leyendo el TEXTO en español que viaja entre teléfonos («el otro no puede (ocupado)»): si el otro lo
//     dice con otras palabras (otra versión, otro idioma) se castigaba como fallo grave. Ahora el «wn» lleva un código estable (WDP_*) y
//     los errores e.code; el texto solo es respaldo cuando no hay código (builds anteriores).
//  11 un solo fallo de cualquier tipo dejaba al contacto 10 min sin Wi-Fi Direct. Ahora castigo por código y creciente; un acuse perdido
//     no castiga; un envío bueno borra la racha.
//  C1 un rechazo por «ocupado» sale con code WDP_BUSY.   C2 «wn» con code WDP_BUSY y texto en otro idioma → pausa de 30 s (rojo antes: 10 min).
//  C3 «wn» SIN code (build anterior) con «ocupado» → igual, por el texto.   K1 la oferta sin acuse, la 1.ª vez, no castiga (rojo antes).
//  K2 fallos al unirse: 1, 3, 9 min y tope 10; un envío bueno borra la racha.   K3 «no soportado» = 60 min.
// Uso: node wdcodigos.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
global.window = global.window || { Capacitor: { Plugins: {} }, addEventListener() {}, dispatchEvent() {} };
global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };
try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}

(async () => {
  const r = { prueba: 'wdcodigos' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const W = await importSrc('ui/wifi_direct.js');
  const NX = 'nxaaaaaaaa', MAC = 'aabbccddeeff', sent = [];
  const ble = { localNexoId: 'nxbbbbbbbb', _bleReadyFor: () => MAC, _getDeviceState: () => ({ state: 'ready_to_chat' }), _macToNexoId: new Map([[MAC, NX]]),
    _sendMessageNative: (dev, s) => { sent.push(JSON.parse(s)); return Promise.resolve(); }, ackSystem: { _peerKey: () => 'A'.repeat(88) }, _contactKey: () => 'A'.repeat(88) };
  const mk = () => { const wd = new W.WifiDirect(ble); wd.status = { supported: true, granted: true, wifiOn: true }; wd._statusAt = Date.now() + 3600000; wd.peers.add(NX); return wd; };
  const castigo = (wd) => Math.round(((wd.failUntil[NX] || 0) - Date.now()) / 1000);
  // C1
  const w1 = mk(); w1.busy = true;
  w1.handle({ type: 'wq', id: 'f1', size: 300000, meta: {}, from: NX }, MAC);
  const wn = sent.find((x) => x.type === 'wn');
  ok('C1_no_lleva_codigo', !!wn && wn.code === 'WDP_BUSY', JSON.stringify(wn));
  // C2 / C3: lo que pasa con el error que arma quien ofrece al recibir el «wn»
  const peerErr = (wd, why, code) => (typeof wd._peerNo === 'function' ? wd._peerNo(why, code, MAC) : new Error('el otro no puede (' + why + ')'));
  const w2 = mk(); w2.noteFail(NX, peerErr(w2, 'busy', 'WDP_BUSY'));
  ok('C2_codigo_manda_sobre_el_texto', castigo(w2) > 0 && castigo(w2) <= 30, 's=' + castigo(w2));
  const w3 = mk(); w3.noteFail(NX, peerErr(w3, 'ocupado'));
  ok('C3_sin_codigo_respaldo_por_texto', castigo(w3) > 0 && castigo(w3) <= 30, 's=' + castigo(w3));
  // K1
  const sinAcuse = () => Object.assign(new Error('sin respuesta'), { code: 'WD_NO_ANSWER' });
  const w4 = mk(); w4.noteFail(NX, sinAcuse());
  ok('K1_acuse_perdido_no_castiga', castigo(w4) <= 0 && w4.canReach(NX) === true, 's=' + castigo(w4));
  w4.noteFail(NX, sinAcuse());
  ok('K1_repetido_si', castigo(w4) >= 55 && castigo(w4) <= 60, 's=' + castigo(w4));
  // K2
  const w5 = mk(), une = () => Object.assign(new Error('No se pudo conectar (2; x)'), { code: 'WD_CONNECT' }), seq = [];
  for (let i = 0; i < 4; i++) { w5.failUntil = {}; w5.noteFail(NX, une()); seq.push(Math.round(castigo(w5) / 60)); }
  ok('K2_creciente_con_tope', JSON.stringify(seq) === '[1,3,9,10]', JSON.stringify(seq));
  if (typeof w5._noteOk === 'function') w5._noteOk(NX);
  w5.failUntil = {}; w5.noteFail(NX, une());
  ok('K2_envio_bueno_borra_racha', Math.round(castigo(w5) / 60) === 1, 's=' + castigo(w5));
  // K3
  const w6 = mk(); w6.noteFail(NX, Object.assign(new Error('No se pudo crear el grupo (1; x)'), { code: 'WD_UNSUPPORTED' }));
  ok('K3_no_soportado_largo', Math.round(castigo(w6) / 60) === 60, 's=' + castigo(w6));
  // F22-3: 8 s sin acuse (WD_NO_ACK) ≠ 25 s sin credenciales (WD_NO_CREDS): códigos y castigos distintos; builds viejos (WD_NO_ANSWER) igual que antes
  const wa = mk(); wa.noteFail(NX, Object.assign(new Error('sin acuse'), { code: 'WD_NO_ACK' }));
  ok('F3_sin_acuse_1a_no_castiga', castigo(wa) <= 0, 's=' + castigo(wa));
  const wc = mk(); wc.noteFail(NX, Object.assign(new Error('sin credenciales'), { code: 'WD_NO_CREDS' }));
  ok('F3_sin_creds_castiga_ya', castigo(wc) >= 55 && castigo(wc) <= 60, 's=' + castigo(wc));
  ok('F3_codigo_por_texto', W.wdCodigo(new Error('sin acuse')) === 'WD_NO_ACK' && W.wdCodigo(new Error('sin credenciales')) === 'WD_NO_CREDS' && W.wdCodigo(new Error('sin respuesta')) === 'WD_NO_ANSWER');
  // F22-3 nativo: el vigilante del receptor rechaza con WD_HOST_TIMEOUT → el «wn» sale con el código del grupo (castigo de grupo, no «sin respuesta»)
  const wh = mk(); wh.noteFail(NX, peerErr(wh, 'No se montó el grupo (vigilante)', 'WDP_GROUP'));
  ok('F3_host_timeout_es_grupo', castigo(wh) >= 100 && castigo(wh) <= 120, 's=' + castigo(wh));
  ok('F3_host_timeout_mapea_a_WDP_GROUP', typeof W.wdCodigo === 'function' && W.wdCodigo(Object.assign(new Error('x'), { code: 'WD_HOST_TIMEOUT' })) !== 'WD_NO_ANSWER');
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('WDCODIGOS ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('WDCODIGOS ' + JSON.stringify({ prueba: 'wdcodigos', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
