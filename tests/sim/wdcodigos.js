// Auditoría 06-12, hallazgos 7 y 11 (Wi-Fi Direct):
//  7  los errores se clasificaban leyendo el TEXTO en español que viaja entre teléfonos («el otro no puede (ocupado)»): si el otro lo
//     dice con otras palabras (otra versión, otro idioma) se castigaba como fallo grave. Ahora el «wn» lleva un código estable (WDP_*) y
//     los errores e.code; el texto solo es respaldo cuando no hay código (builds anteriores).
//  11 un solo fallo de cualquier tipo dejaba al contacto 10 min sin Wi-Fi Direct. Ahora castigo por código y creciente; un acuse perdido
//     no castiga; un envío bueno borra la racha.
//  C1 un rechazo por «ocupado» sale con code WDP_BUSY.   C2 «wn» con code WDP_BUSY y texto en otro idioma → pausa de 30 s (rojo antes: 10 min).
//  C3 «wn» SIN code (build anterior) con «ocupado» → igual, por el texto.   K1 la oferta sin acuse, la 1.ª vez, no castiga (rojo antes).
//  K2 fallos al unirse: 1, 3, 9 min y tope 10; un envío bueno borra la racha.   K3 «no soportado» = 60 min.
//  F1–F4 (F-31, rescata F22-3): 8 s sin acuse (WD_NO_ACK) no es lo mismo que «aceptó y el grupo no llegó» (WD_NO_CREDS), por send() de verdad; el
//     permiso sin contestar en quien recibe también tiene tope y se dice.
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
  // F1 la oferta sin acuse por send(): código propio y la 1.ª vez no castiga
  const falla = (p) => p.then(() => ({}), (e) => e), espera = (ms) => new Promise((x) => setTimeout(x, ms));
  const wa = mk(); const ea = await falla(wa.send(MAC, 'fa', 'x'.repeat(50000), {}, { offerMs: 300 }));
  ok('F1_sin_acuse', ea.code === 'WD_NO_ACK' && castigo(wa) <= 0, ea.code + ' s=' + castigo(wa));
  // F5 (F-107, S24 28-12: dos archivos sin Wi-Fi Direct porque la oferta no tuvo acuse): se repite una vez a los 3 s; quien ya la tenía contesta otra vez
  // «la recibí» y no «ocupado»
  sent.length = 0; const wr = mk(), pr = falla(wr.send(MAC, 'fr', 'x'.repeat(50000), {}, {})); await espera(3600); const van = sent.filter((x) => x.type === 'wq' && x.id === 'fr').length;
  wr.handle({ type: 'wk', id: 'fr', from: NX }, MAC); await espera(100); wr.handle({ type: 'wn', id: 'fr', why: 'ocupado', code: 'WDP_BUSY', from: NX }, MAC); await pr; ok('F5_se_repite_una_vez', van === 2, 'van ' + van);
  const wq = mk(); wq._tomar('in', 'fq', NX); sent.length = 0; wq.handle({ type: 'wq', id: 'fq', size: 300000, meta: {}, from: NX }, MAC);
  ok('F5_repetida_no_es_ocupado', sent.length === 1 && sent[0].type === 'wk', JSON.stringify(sent).slice(0, 120));
  // F2 aceptó («wk») y las credenciales no llegaron: otro código y castigo desde la 1.ª
  const wc = mk(); const pc = falla(wc.send(MAC, 'fc', 'x'.repeat(50000), {}, { offerMs: 300 }));
  for (let i = 0; i < 50 && !sent.some((x) => x.type === 'wq' && x.id === 'fc'); i++) await espera(5); // el otro solo acepta una oferta que ya salió (F-89: el archivo está «en vuelo» desde antes)
  wc.handle({ type: 'wk', id: 'fc', from: NX }, MAC); const ec = await pc;
  ok('F2_sin_credenciales', ec.code === 'WD_NO_CREDS' && castigo(wc) >= 55 && castigo(wc) <= 60, ec.code + ' s=' + castigo(wc));
  // F3 builds anteriores: el código y el texto viejos siguen valiendo
  ok('F3_texto', W.wdCodigo(new Error('sin acuse')) === 'WD_NO_ACK' && W.wdCodigo(new Error('sin credenciales')) === 'WD_NO_CREDS' && W.wdCodigo(new Error('sin respuesta')) === 'WD_NO_ANSWER');
  // F4 quien recibe tiene la pregunta del permiso sin contestar: a los HOST_WATCH_MS dice el motivo y suelta el turno; el permiso que llega tarde no monta nada
  const w7 = mk(); let montados = 0, dalo; global.window.Capacitor.Plugins.NexoBLE = { wifiDirectHost: () => { montados++; return new Promise(() => {}); } };
  w7._ensurePermission = () => new Promise((x) => { dalo = x; });
  const st0 = global.setTimeout; global.setTimeout = (f, ms, ...a) => st0(f, ms === W.HOST_WATCH_MS ? 100 : ms, ...a);
  sent.length = 0; w7.handle({ type: 'wq', id: 'f7', size: 300000, meta: {}, from: NX }, MAC);
  await espera(300); global.setTimeout = st0;
  const wn7 = sent.find((x) => x.type === 'wn' && x.id === 'f7');
  dalo(true); await espera(50);
  ok('F4_permiso_sin_contestar', !!wn7 && wn7.code === 'WDP_BUSY' && /permiso/.test(wn7.why) && !w7.busy && montados === 0, JSON.stringify({ wn7, ocupado: w7.busy, montados }));
  // F5 con la pregunta del permiso aún en pantalla, otra oferta no recibe «sin permiso» (10 min de castigo) sino «ocupado» (30 s)
  const w8 = mk(); w8.status.granted = false; w8._refreshStatus = () => Promise.resolve(w8.status); let si8;
  global.window.Capacitor.Plugins.NexoBLE = { requestWifiDirectPermission: () => new Promise((x) => { si8 = x; }) };
  const primera = w8._ensurePermission(); sent.length = 0;
  w8.handle({ type: 'wq', id: 'f8', size: 300000, meta: {}, from: NX }, MAC); await espera(50);
  const wn8 = sent.find((x) => x.type === 'wn' && x.id === 'f8'); si8({ granted: true }); await primera;
  ok('F5_permiso_en_pantalla_es_ocupado', !!wn8 && wn8.code === 'WDP_BUSY' && !w8.busy, JSON.stringify(wn8));
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('WDCODIGOS ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('WDCODIGOS ' + JSON.stringify({ prueba: 'wdcodigos', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
