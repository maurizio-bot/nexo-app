// 07-12 (diagnósticos automáticos de la 3239, S24 con el Vivo):
//  C1  «lan→ble · ventana 5362 s»: el cambio pasó con la app DETRÁS y el aviso de 45 s quedó congelado 90 min. Si el aviso llega mucho
//      más tarde de lo previsto, no se manda (el diagnóstico de ahora ya no cubre ese rato). Contraprueba: a tiempo, sí se manda.
//  C2  «ble→net→lan · ventana 45 s»: el contacto dijo 3232 al empezar y 3239 al final (se ACTUALIZÓ: su app se cerró y volvió). No se
//      manda («contacto_actualizado»). Contrapruebas: otro contacto con la misma build sin cambio, sí; un cambio de build de hace mucho, sí.
//  C3  (Motorola 3239 13:03, «net→ninguno · ventana 45 s»): el contacto dejó de estar en línea por su aviso «me voy» (puso su app
//      detrás; su nativo sigue escuchando): ni eso ni su vuelta al abrirla mandan diagnóstico. Contraprueba: dejar de oírlo sin «me voy», sí.
//  C4  (S24 3239 14:58, Vivo «ble→ninguno · ventana 45 s»): el enlace se cortó con la app DETRÁS (el WebView no corre; el nativo marca la
//      hora real del corte, evAt) y el aviso entró junto con los demás al volver a la app. No es un cambio de ahora: no se manda.
//      Contraprueba: un corte DESPUÉS de volver (evAt ≥ vuelta), sí.
//  C5  (diag. automático 3302 11-12 17:58, c95d «ble→ninguno→ble ×3 · 45 s»): la cámara de NEXO pausa el Bluetooth a propósito
//      (pauseBLEForCamera) y al cerrarla lo rehace: ida y vuelta al mismo camino dentro de [pausa − 2 s, reanudar + 15 s] no manda
//      diagnóstico. Contrapruebas: la misma ida y vuelta sin pausa de cámara, sí; una que acaba en OTRO camino, sí.
//  C6  (mismo diag., 17:57:54): la desconexión del enlace que soltó la pausa llegó del nativo 0,7 s DESPUÉS de reanudar y se contó
//      como caída real. Se reconoce como de la pausa durante ~3 s tras reanudar. Contraprueba: otra dirección, sí cuenta como corte.
//  C7  (F-81, diag. 3693 y 3695): «net→lan» 6–11 s después de ABRIR la app (sus caminos van subiendo) y «ble→net→lan» / «lan→ble→lan» al
//      reiniciarse la app DEL OTRO (vuelve en segundos por un camino igual o mejor) no mandan diagnóstico. Contrapruebas, sí: la misma
//      subida con la app abierta hace rato, una BAJADA recién abierta, y la ida y vuelta sin que el otro acabe de abrir la suya, o lenta.
//  C8  (F-180, S23 25-12 08:20, «net→ninguno→net · 45 s»): se quedaron sin responder TODOS mis relés y volvieron en 0,5 s: se cortó lo mío, no el
//      camino con el otro. Al mismo camino, en menos de 15 s y con ese corte en medio, no manda. Contrapruebas, sí: sin ese corte (cayó solo él),
//      con uno de hace rato, más lento, o si acaba en otro camino.
//  C9  (F-284, S23 30-12 22:11, «lan→ble→lan» con una llamada sonando): ida y vuelta al mismo camino, sin quedarse nunca sin ninguno, con una llamada en
//      curso o recién acabada: no manda. Contrapruebas, sí: sin llamada, si se quedó sin camino o si acaba en otro.
//  C12 (F-287, dueño 31-12: «cuando se va el wifi») lan→otro camino porque MI teléfono cambió de red: no manda. Contraprueba, sí: sin cambio de red. Si acaba sin
//      ninguno y al otro no se le oye más, se fue (C14). 1-01 (S24 31-12 23:08): también sin ninguno si fue nada más volver a la app (98 min dormida) y al otro no se le oye desde antes; si se le oyó, sí
//  C10 (F-284) un diagnóstico guardado no sale durante la llamada (sí al acabar; los mensajes de verdad, siempre), y el que llega en ella o es viejo
//      se guarda sin aviso en pantalla
//  C11 (F-284: «sale por ble», «sale por net» varias veces por segundo) el registro dice una vez por dónde salen los textos y una por dónde los archivos
//  C13 (F-288, …k8bv 31-12 16:13) videollamada por Bluetooth: el registro cuenta las imágenes que salen por él, no el «0 de 320x240» del codificador del
//      Wi-Fi (parado), y las dice al principio de la línea (el final se recorta) y cuánto lleva abierta la cámara
//  C14 (dueño 1-01: falsas alarmas; los 17 avisos del 28 al 31-12 eran cambios normales) un cambio de camino que no costó nada no manda. Sí manda si un
//      mensaje mío quedó sin llegar o tardó, o si va y viene (3 cambios o más). Si se quedó sin camino y al otro no se le oye, se fue: no manda
//  C15 lo que costó, medido de verdad (diag_state.js diagCosto): un texto a los 2 s, nada; sin llegar a los 20 s, uno; uno que tardó 20 s, uno; los de otro
//      contacto y los que salieron sin ningún camino no cuentan como lentos
// Uso: node caminotarde.js
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'caminotarde' };
  const noop = () => {};
  const mem = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = global; const oyentes = {}; global.window.addEventListener = (k, f) => { (oyentes[k] = oyentes[k] || []).push(f); }; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function CE(n) { this.type = n; };
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  global.window.NEXO_BUILD = '3239';
  // S6 P-31: en una APK (build numérica) el diagnóstico espera la elección del usuario; aquí el probador ya dijo «sí»
  mem['nexo_autodiag'] = '1';
  let costo = { sin: 1, lentos: 0 }; Object.defineProperty(global.window, '__nexoDiagCosto', { get: () => () => costo, set: noop }); // en C14 se cambia; en lo demás, el cambio de camino costó un mensaje
  const logs = []; const ol = console.log; console.log = (...a) => { logs.push(a.join(' ')); };
  try {
    // C2
    const m = await importSrc('ui/autodiag.js');
    const ds = await importSrc('ui/diag_state.js');
    ds.diagNotePeerBuild('nx1ddc1dea', '3232'); ds.diagNotePeerBuild('nx1ddc1dea', '3239');
    ds.diagNotePeerBuild('nx0igual01', '3239');
    mem['nexo_autodiag_state'] = '{}';
    r.C2_actualizado = m.autoDiagReport('cambio_camino', 'nx1ddc1dea ble→net→lan · ventana 45 s');
    mem['nexo_autodiag_state'] = '{}';
    r.C2_igual = m.autoDiagReport('cambio_camino', 'nx0igual01 ble→net→lan · ventana 45 s');
    const realNow = Date.now; Date.now = () => realNow() + 600000;
    mem['nexo_autodiag_state'] = '{}';
    r.C2_hace_mucho = m.autoDiagReport('cambio_camino', 'nx1ddc1dea ble→net→lan · ventana 45 s');
    Date.now = realNow;
    const c2 = r.C2_actualizado === 'contacto_actualizado' && r.C2_igual !== 'contacto_actualizado' && r.C2_hace_mucho !== 'contacto_actualizado';
    // C1
    const { CalidadLive } = await importSrc('ui/calidad_live.js');
    const caso = (retrasoMs) => {
      const informes = [];
      global.window.__nexoAutoDiag = { report: (k, i) => { informes.push(k + ' ' + i); return 'enviado'; } };
      let camino = 'lan', cb = null;
      const ble = { _linkView: new Map([['nx1ddc1dea', {}]]) };
      const q = Object.create(CalidadLive.prototype);
      q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map();
      q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cb = f; return { unref: noop }; };
      const t0 = realNow();
      Date.now = () => t0;
      q._vigilarCamino(t0);
      camino = 'ble'; q._vigilarCamino(t0);
      global.setTimeout = st;
      Date.now = () => t0 + retrasoMs;
      if (cb) cb();
      Date.now = realNow;
      return informes;
    };
    r.C1_congelado = caso(5362000).length;
    r.C1_a_tiempo = caso(45000).length;
    const c1 = r.C1_congelado === 0 && r.C1_a_tiempo === 1 && logs.some((l) => /pasó con la app detrás/.test(l));
    // C3
    const caso3 = (meVoy) => {
      const informes = [];
      global.window.__nexoAutoDiag = { report: (k, i) => { informes.push(k + ' ' + i); return 'enviado'; } };
      const pr = { lastRx: realNow() - 5000 };
      const ble = { net: { peers: new Map([['nx1n36c283', pr]]), canReach: () => true, _backAt: 0, _ownNetAt: 0 } };
      const q = Object.create(CalidadLive.prototype);
      q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map();
      let camino = 'net'; const cbs = [];
      q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cbs.push(f); return { unref: noop }; };
      q._vigilarCamino(realNow());
      if (meVoy) { pr.presT = realNow(); pr.presV = false; }
      camino = 'ninguno'; q._vigilarCamino(realNow());
      camino = 'net'; pr.presV = true; pr.lastRx = realNow(); q._vigilarCamino(realNow());
      global.setTimeout = st;
      cbs.forEach((f) => f());
      return informes.length;
    };
    r.C3_me_voy = caso3(true);
    r.C3_sin_me_voy = caso3(false);
    const c3 = r.C3_me_voy === 0 && r.C3_sin_me_voy === 1;
    // C4
    const caso4 = (cutAntes) => {
      const informes = [];
      global.window.__nexoAutoDiag = { report: (k, i) => { informes.push(k + ' ' + i); return 'enviado'; } };
      const back = realNow() - 200;
      const ble = { _linkView: new Map([['nx1ddc1dea', {}]]), net: { peers: new Map([['nx1ddc1dea', { lastRx: realNow() + 60000 }]]) /* se le sigue oyendo: no se fue */, canReach: () => false, _backAt: back, _ownNetAt: 0 },
        _bleCutAt: new Map([['nx1ddc1dea', cutAntes ? back - 300000 : back + 100]]) };
      const q = Object.create(CalidadLive.prototype);
      q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map();
      let camino = 'ble'; const cbs = [];
      q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cbs.push(f); return { unref: noop }; };
      q._vigilarCamino(realNow());
      camino = 'ninguno'; q._vigilarCamino(realNow());
      global.setTimeout = st;
      cbs.forEach((f) => f());
      return informes.length;
    };
    r.C4_cortado_detras = caso4(true);
    r.C4_cortado_despues = caso4(false);
    const c4 = r.C4_cortado_detras === 0 && r.C4_cortado_despues === 1 && logs.some((l) => /se cortó con la app detrás/.test(l));
    // C5
    const caso5 = (conPausa, fin) => {
      const informes = [];
      global.window.__nexoAutoDiag = { report: (k, i) => { informes.push(k + ' ' + i); return 'enviado'; } };
      const t0 = realNow();
      const ble = { _linkView: new Map([['nx0c95d000', {}]]), net: { peers: new Map(), canReach: () => false, _backAt: 0, _ownNetAt: 0 },
        _camPauseAt: conPausa ? t0 - 500 : 0, _camResumeAt: conPausa ? t0 + 3000 : 0 };
      const q = Object.create(CalidadLive.prototype);
      q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map();
      let camino = 'ble'; const cbs = [];
      q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cbs.push(f); return { unref: noop }; };
      q._vigilarCamino(t0);
      camino = 'ninguno'; q._vigilarCamino(t0);
      camino = fin; q._vigilarCamino(t0 + 3400);
      global.setTimeout = st;
      cbs.forEach((f) => f());
      return informes.length;
    };
    r.C5_pausa_camara = caso5(true, 'ble');
    r.C5_sin_pausa = caso5(false, 'ble');
    r.C5_otro_camino = caso5(true, 'net');
    const c5 = r.C5_pausa_camara === 0 && r.C5_sin_pausa === 1 && r.C5_otro_camino === 1 && logs.some((l) => /pausa de cámara/.test(l));
    // C6
    const { bleNativeEvents } = await importSrc('ui/ble_native_events.js');
    const { BLE_CAMERA_METHODS } = await importSrc('ui/ble_camera_pause.js');
    const caso6 = (mac) => {
      const self = Object.assign(Object.create(null), BLE_CAMERA_METHODS, bleNativeEvents);
      Object.assign(self, { connectedDevices: new Map([['AA:BB:CC:DD:81:83', { name: 'c95d', deviceUUID: 'nx0c95d000' }]]), _macToNexoId: new Map(),
        _nexoIdToMac: new Map(), _notifiedPeers: new Set(), _cameraBleResumeWaiters: [], isAdvertising: false, isScanning: false,
        _linkWantsSoon: noop, _setDeviceState: noop, _dropLinkMac: noop, _wantLink: noop, updateScanButton: noop, updateVisibilityButton: noop, nativePlugin: null });
      self.pauseBLEForCamera();
      self.resumeBLEAfterCamera();
      const n0 = logs.length;
      try { self._onNativeDisconnected({ deviceId: mac, reason: 'gatt' }); } catch (e) {}
      return logs.slice(n0).some((l) => /pausa de cámara \(llegó tras reanudar\)/.test(l));
    };
    r.C6_tarde_misma = caso6('AA:BB:CC:DD:81:83');
    r.C6_otra = caso6('AA:BB:CC:DD:99:99');
    const c6 = r.C6_tarde_misma === true && r.C6_otra === false;
    const { NetLink } = await importSrc('net/net_link.js');
    // C7: seq = caminos por los que pasa; abierta = hace cuánto abrí MI app; otro = si su app se cerró y se volvió a abrir
    const caso7 = (seq, abierta, otro, paso, corte) => { // corte: cuándo, desde el cambio, se quedó sin ningún relé (net_relays.js)
      const informes = [];
      global.window.__nexoAutoDiag = { report: (k, i) => { informes.push(k + ' ' + i); return 'enviado'; } };
      let t = realNow(); const t0 = t, pr = { lastRx: t - 5000 };
      Date.now = () => t;
      const ble = { net: { peers: new Map([['nx1n36c283', pr]]), canReach: () => true, _backAt: 0, _ownNetAt: 0 } };
      const q = Object.create(CalidadLive.prototype);
      q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map(); q._abiertaAt = t0 - abierta;
      let camino = seq[0]; const cbs = [];
      q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cbs.push(f); return { unref: noop }; };
      q._vigilarCamino(t);
      // el otro, por la entrada real de internet (NetLink._deliver): su saludo con la app abierta; si reinicia, su «me voy» y otra vez abierta
      const red = Object.create(NetLink.prototype); Object.assign(red, { peers: ble.net.peers, state: {}, pairs: new Map() });
      const oye = (v) => { try { red._deliver('nx1n36c283', { t: Date.now(), h: 1, ps: 1, v }); } catch (e) {} };
      t = t0 - 600000; oye(1);
      if (otro != null) { t = t0 - 1000; oye(0); }
      if (corte != null) { t = t0 + corte; const st7 = global.setTimeout; global.setTimeout = () => ({ unref: noop }); red.online = () => true; red._peersDownSoon(); red._peersDownCancel(); global.setTimeout = st7; ble.net._downAt = red._downAt; }
      t = t0;
      seq.slice(1).forEach((c, i) => { if (i) t += paso || 5000; camino = c; q._vigilarCamino(t); if (!i) { t += 3000; oye(1); t -= 3000; } });
      t = t0 + 45000;
      global.setTimeout = st;
      cbs.forEach((f) => f());
      Date.now = realNow;
      return informes.length;
    };
    const H = 3600000;
    r.C7_recien_abierta = caso7(['net', 'lan'], 8000, null);
    r.C7_abierta_hace_rato = caso7(['net', 'lan'], H, null);
    r.C7_bajada_recien_abierta = caso7(['lan', 'net'], 8000, null);
    r.C7_otro_reinicia_sube = caso7(['ble', 'net', 'lan'], H, true);
    r.C7_otro_reinicia_vuelve = caso7(['lan', 'ble', 'lan'], H, true);
    r.C7_otro_no_reinicia = caso7(['lan', 'ble', 'lan'], H, null);
    r.C7_otro_reinicia_baja = caso7(['lan', 'ble', 'net'], H, true);
    r.C7_otro_reinicia_lento = caso7(['lan', 'ble', 'lan'], H, true, 30000);
    const c7 = r.C7_recien_abierta === 0 && r.C7_abierta_hace_rato === 1 && r.C7_bajada_recien_abierta === 1 && r.C7_otro_reinicia_sube === 0
      && r.C7_otro_reinicia_vuelve === 0 && r.C7_otro_no_reinicia === 1 && r.C7_otro_reinicia_baja === 1 && r.C7_otro_reinicia_lento === 1;
    r.C8_mis_reles = caso7(['net', 'ninguno', 'net'], H, null, 5000, 700);
    r.C8_solo_el = caso7(['net', 'ninguno', 'net'], H, null, 5000);
    r.C8_corte_viejo = caso7(['net', 'ninguno', 'net'], H, null, 5000, -60000);
    r.C8_lento = caso7(['net', 'ninguno', 'net'], H, null, 30000, 700);
    r.C8_otro_camino = caso7(['net', 'ninguno', 'ble'], H, null, 5000, 700);
    const c8 = r.C8_mis_reles === 0 && r.C8_solo_el === 1 && r.C8_corte_viejo === 1 && r.C8_lento === 1 && r.C8_otro_camino === 1;
    const caso9 = (llamada, seq) => {
      const informes = []; global.window.__nexoAutoDiag = { report: (k, i) => { informes.push(k + ' ' + i); return 'enviado'; } };
      const t0 = realNow(), ble = { _linkView: new Map([['nx0c95d000', {}]]), net: { peers: new Map(), canReach: () => false, _backAt: 0, _ownNetAt: 0 }, calls: { call: llamada === 'si' ? { nx: 'nx1n36c283' } : null, lastEnded: llamada === 'acabo' ? { nx: 'nx1n36c283', at: t0 + 27000 } : null } };
      const q = Object.create(CalidadLive.prototype); q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map(); const cbs = []; let camino = seq[0]; q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cbs.push(f); return { unref: noop }; };
      seq.forEach((c, i) => { camino = c; q._vigilarCamino(t0 + i * 20000); }); global.setTimeout = st; cbs.forEach((f) => f()); return informes.length;
    };
    const ida = ['lan', 'ble', 'lan']; r.C9 = [caso9('si', ida), caso9('acabo', ida), caso9('', ida), caso9('si', ['lan', 'ninguno', 'lan']), caso9('si', ['lan', 'ble'])];
    const c9 = r.C9.join() === '0,0,1,1,1';
    const caso12 = (cambio, seq, vuelta) => {
      const informes = []; global.window.__nexoAutoDiag = { report: (k, i) => { informes.push(k + ' ' + i); return 'enviado'; } };
      const t0 = realNow(), ble = { _linkView: new Map([['nx0c95d000', {}]]), net: { peers: new Map(vuelta ? [['nx0c95d000', { lastRx: vuelta === 'oido' ? t0 + 60000 : t0 - 5800000 }]] : []), canReach: () => false, _backAt: vuelta ? t0 - 4500 : 0, _ownNetAt: 0, _lastNetChangeAt: cambio ? t0 - 4000 : 0 } };
      const q = Object.create(CalidadLive.prototype); q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map(); const cbs = []; let camino = seq[0]; q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cbs.push(f); return { unref: noop }; };
      seq.forEach((c, i) => { camino = c; q._vigilarCamino(t0 + i * 5000); }); global.setTimeout = st; cbs.forEach((f) => f()); return informes.length;
    };
    r.C12 = [caso12(true, ['lan', 'net']), caso12(true, ['lan', 'ninguno', 'net']), caso12(false, ['lan', 'net']), caso12(true, ['lan', 'ninguno']),
      caso12(true, ['lan', 'ninguno'], 'callado'), caso12(true, ['lan', 'ninguno'], 'oido'), caso12(false, ['lan', 'ninguno'], 'callado')]; const c12 = r.C12.join() === '0,0,1,0,0,1,0';
    const bh = await importSrc('ui/ble_helpers.js'), diag = { _own: true, hidden: true, status: 'pending', content: '{"type":"nexo_diag","v":1,"text":"x"}' }, texto = { _own: true, status: 'pending', content: 'hola' };
    global.window.bleInterface = { calls: { call: { nx: 'nx1n36c283' } }, getBLEContacts: () => [] }; const antes10 = [bh._isResendable(diag), bh._isResendable(texto)]; global.window.bleInterface.calls.call = null; r.C10_sale = antes10.concat(bh._isResendable(diag));
    let avisos = 0; const ap = global.document.body; global.document.body = { appendChild: () => { avisos++; }, classList: { contains: () => false } };
    const llega = (at, enLlamada) => { const n0 = avisos, l0 = m.autoDiagInbox().length; global.window.bleInterface.calls.call = enLlamada ? { nx: 'x' } : null; m.autoDiagReceived('nx1e50c95d', { type: 'nexo_diag', v: 1, sym: 'zombi', info: 'i' + at, build: '3239', at, text: 'NEXO' }, true); return [avisos - n0, m.autoDiagInbox().length - l0].join(); };
    r.C10_llega = [llega(realNow() - 1000, false), llega(realNow() - 2000, true), llega(realNow() - 7200000, false)]; global.document.body = ap; delete global.window.bleInterface;
    const c10 = r.C10_sale.join() === 'false,true,true' && r.C10_llega.join(' ') === '1,1 0,1 0,1';
    const su = await importSrc('ui/ble_startup.js'), M = su.bleStartup, l0 = logs.length, hechos = { lan: true, ble: true, net: true, malo: { lan: true }, _bt: 'AA' }, yo = { _rutaHechos: () => hechos, _rutaCamb: noop };
    for (let i = 0; i < 6; i++) { M._rutaElegir.call(yo, 'nx0c95d000', 'text', { sinGw: true }); M._rutaElegir.call(yo, 'nx0c95d000', 'file', { sinGw: true }); }
    r.C11 = logs.slice(l0).filter((x) => /MALO/.test(x)); const c11 = r.C11.length === 2 && /text/.test(r.C11[0]) && /archivo/.test(r.C11[1]);
    const ca = await importSrc('ui/calls.js'), l13 = logs.length, CP = ca.Calls.prototype;
    const llam = (bt) => ({ nx: 'nx1n36c283', video: true, startedAt: realNow() - 15000, vbt: bt ? { activo: () => true, mandadas: 7, texto: () => ', video por Bluetooth: 112 px, 7 imágenes' } : null,
      media: { stats: () => ({ playedS: 14, playedLevel: 0, mic: true, micLevel: 0, micPeak: 0, ctx: 'running', codec: 'opus', micTrack: 'viva', video: { cam: 'on', track: 'viva', local: 4, enc: 'configured', frames: 0, keys: 0, size: '320x240', camSize: '480x640', camS: 1, decoded: 129, dec: 'configured' } }) } });
    const yo13 = { stats: { sent: 1, got: 1, sentV: 0, gotV: 129 }, _link: () => 'ble:AA', _vpTick: noop, _linkLabel: () => 'Bluetooth', _vpTexto: () => '' };
    CP._diag.call(yo13, llam(true), ''); CP._diag.call(yo13, llam(false), ''); const s13 = logs.slice(l13).filter((x) => /\[CALL\]/.test(x)); r.C13 = s13.map((x) => (/vídeo enviado[^,]*|imágenes [^;]*/.exec(x) || [''])[0]);
    const c13 = s13.length === 4 && /vídeo enviado 7 por Bluetooth \/ recibido 129/.test(s13[0]) && /cámara on \(desde hace 1 s\)/.test(s13[1]) && /imágenes 7 por Bluetooth/.test(s13[1]) && !/320x240/.test(s13[1]) && /vídeo enviado 0 \/ recibido 129/.test(s13[2]) && /imágenes 0 \(completas 0\) de 320x240/.test(s13[3]);
    const caso14 = (seq, c, oido) => { costo = c;
      const informes = []; global.window.__nexoAutoDiag = { report: (k) => { informes.push(k); return 'enviado'; } };
      const t0 = realNow(), ble = { _linkView: new Map([['nx0c95d000', {}]]), net: { peers: new Map([['nx0c95d000', { lastRx: oido ? t0 + 60000 : t0 - 90000 }]]), canReach: () => false } };
      const q = Object.create(CalidadLive.prototype); q.ble = ble; q.c = { foto: () => [] }; q._altaAt = new Map(); const cbs = []; let camino = seq[0]; q.caminoAhora = () => camino;
      const st = global.setTimeout; global.setTimeout = (f) => { cbs.push(f); return { unref: noop }; };
      seq.forEach((c, i) => { camino = c; q._vigilarCamino(t0 + i * 5000); }); global.setTimeout = st; cbs.forEach((f) => f()); costo = { sin: 1, lentos: 0 }; return informes.length;
    };
    const nada = { sin: 0, lentos: 0 };
    r.C14 = [caso14(['ble', 'lan'], nada), caso14(['lan', 'ble'], nada), caso14(['lan', 'net', 'lan'], nada), caso14(['net', 'ninguno'], { sin: 1, lentos: 0 }, false),
      caso14(['lan', 'ble'], { sin: 1, lentos: 0 }), caso14(['lan', 'ble'], { sin: 0, lentos: 1 }), caso14(['lan', 'ble', 'lan', 'ble'], nada), caso14(['lan', 'ninguno'], { sin: 1, lentos: 0 }, true)];
    const c14 = r.C14.join() === '0,0,0,0,1,1,1,1';
    { // C15
    const dst = await importSrc('ui/diag_state.js');
    const ahora = Date.now, si = global.setInterval, so = global.setTimeout; let reloj = 1798700000000, via = 'lan'; Date.now = () => reloj; global.setInterval = () => 0; global.setTimeout = () => 0;
    const dest = new Map(); global.window.bleInterface = { _msgDest: dest, linkOf: () => via }; dst.diagStateInit();
    const pasa = (n, nx, ms) => { const id = 'msg' + reloj + 'abcdefgh' + n, di = (status) => oyentes['nexo:ble:ackStatus'].forEach((f) => f({ detail: { msgId: id, status } })); dest.set(id, nx); di('sending'); if (ms) { reloj += ms; di('delivered'); } };
    const yo15 = 'nx0c95d000', t15 = reloj, mide = () => { const c = dst.diagCosto(yo15, t15 - 1000); return c.sin + ',' + c.lentos; }; r.C15 = [];
    pasa(1, yo15, 2000); pasa(2, 'nx1ddc1dea', 0); reloj += 20000; r.C15.push(mide()); pasa(3, yo15, 0); reloj += 20000; r.C15.push(mide()); pasa(4, yo15, 20000); r.C15.push(mide()); via = 'none'; pasa(5, yo15, 20000); r.C15.push(mide());
    Date.now = ahora; global.setInterval = si; global.setTimeout = so; delete global.window.bleInterface;
    r.C15_ok = r.C15.join(' ') === '0,0 1,0 1,1 1,1';
    }
    r.resultado = r.C15_ok && c14 && c13 && c12 && c9 && c10 && c11 && c1 && c2 && c3 && c4 && c5 && c6 && c7 && c8 ? 'OK' : 'FALLA';
  } catch (e) { r.error = String(e && e.stack || e); r.resultado = 'FALLA'; }
  console.log = ol;
  console.log('CAMINOTARDE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
