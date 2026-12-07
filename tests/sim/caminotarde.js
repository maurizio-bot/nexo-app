// 07-12 (diagnósticos automáticos de la 3239, S24 con el Vivo):
//  C1  «lan→ble · ventana 5362 s»: el cambio pasó con la app DETRÁS y el aviso de 45 s quedó congelado 90 min. Si el aviso llega mucho
//      más tarde de lo previsto, no se manda (el diagnóstico de ahora ya no cubre ese rato). Contraprueba: a tiempo, sí se manda.
//  C2  «ble→net→lan · ventana 45 s»: el contacto dijo 3232 al empezar y 3239 al final (se ACTUALIZÓ: su app se cerró y volvió). No se
//      manda («contacto_actualizado»). Contrapruebas: otro contacto con la misma build sin cambio, sí; un cambio de build de hace mucho, sí.
//  C3  (Motorola 3239 13:03, «net→ninguno · ventana 45 s»): el contacto dejó de estar en línea por su aviso «me voy» (puso su app
//      detrás; su nativo sigue escuchando): ni eso ni su vuelta al abrirla mandan diagnóstico. Contraprueba: dejar de oírlo sin «me voy», sí.
// Uso: node caminotarde.js
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'caminotarde' };
  const noop = () => {};
  const mem = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function CE(n) { this.type = n; };
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  global.window.NEXO_BUILD = '3239';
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
    r.resultado = c1 && c2 && c3 ? 'OK' : 'FALLA';
  } catch (e) { r.error = String(e && e.stack || e); r.resultado = 'FALLA'; }
  console.log = ol;
  console.log('CAMINOTARDE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
