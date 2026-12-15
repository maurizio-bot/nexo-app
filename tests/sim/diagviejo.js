// 3253 (dueño 19-11: «que lleguen solo diagnósticos de la última versión, así evitamos revisar y gastar en versiones anteriores»):
//  V1  un teléfono que ya sabe que hay una versión más nueva (actualizador) no manda diagnósticos automáticos ni el resumen diario;
//      con la última versión sí (contraprueba 3109: manda);
//  V2  el teléfono del desarrollador NO guarda los que llegan de una build anterior a la suya (sí la misma, una más nueva o sin número);
//  V4  (01-12, plan de transporte §5) un síntoma que nombra a un contacto con build MÁS VIEJA que la mía no se manda (se anota
//      aquí); con la misma build, sí.
//  V5  (03-12) un «cambio_camino» o «perdido_recuperado» de un contacto SIN versión conocida no se manda; con versión conocida (igual a la mía), sí.
//  V3  el lector del canal directo (tools/diag_reader.cjs) toma la última build de NOVEDADES.md y deja fuera las anteriores.
// Uso: node diagviejo.js [dir_build]
'use strict';
const path = require('path');
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'diagviejo' };
  const noop = () => {};
  const mem = {};
  global.localStorage = { getItem: (k) => (k in mem ? mem[k] : null), setItem: (k, v) => { mem[k] = String(v); }, removeItem: (k) => { delete mem[k]; } };
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = noop;
  global.CustomEvent = global.CustomEvent || function CE(n) { this.type = n; };
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  global.window.NEXO_BUILD = '3110';
  // S6 P-31: en una APK (build numérica) el diagnóstico espera la elección del usuario; aquí el probador ya dijo «sí»
  mem['nexo_autodiag'] = '1';
  const m = await importSrc('ui/autodiag.js');
  // V0 (S6 P-31, dueño 13-12): APK de GitHub (build numérica) sin elección → apagado y pregunta; con «sí» guardado → encendido
  delete mem['nexo_autodiag'];
  r.V0_sin_eleccion_apagado = m.autoDiagEnabled() === false && m.autoDiagNeedsAsk() === true;
  mem['nexo_autodiag'] = '1';
  r.V0_con_si_encendido = m.autoDiagEnabled() === true && m.autoDiagNeedsAsk() === false;
  // V1: con una versión más nueva anunciada por el actualizador, no se manda nada
  mem['nexo_upd_avail'] = JSON.stringify({ build: 3111, url: 'https://x/y.apk' });
  r.V1_vieja_sintoma = m.autoDiagReport('zombi', 'nx0g6ef54e');
  r.V1_vieja_resumen = m.autoDiagSendSummary('2026-11-18', 'resumen');
  delete mem['nexo_upd_avail'];
  r.V1_ultima_sintoma = m.autoDiagReport('zombi', 'nx0g6ef54e');
  const v1 = r.V1_vieja_sintoma === 'version_vieja' && r.V1_vieja_resumen === 'version_vieja' && r.V1_ultima_sintoma !== 'version_vieja';
  // V2: bandeja del desarrollador
  m.autoDiagClearInbox();
  const d = (build, at) => ({ v: 1, text: 'registro', at, sym: 'zombi', build });
  m.autoDiagReceived('nx1905c1ee', d('3097', 1));
  m.autoDiagReceived('nx1905c1ee', d('3109', 2));
  r.V2_viejas_fuera = m.autoDiagInbox().length;
  m.autoDiagReceived('nx1905c1ee', d('3110', 3));
  m.autoDiagReceived('nx1905c1ee', d('3111', 4));
  m.autoDiagReceived('nx1905c1ee', d('', 5));
  r.V2_buenas = m.autoDiagInbox().length;
  const v2 = r.V2_viejas_fuera === 0 && r.V2_buenas === 3;
  // V4: síntoma de un contacto con build vieja
  const ds = await importSrc('ui/diag_state.js');
  ds.diagNotePeerBuild('nx0viejo01', '3100'); ds.diagNotePeerBuild('nx0nuevo01', '3110');
  mem['nexo_autodiag_state'] = '{}';
  r.V4_contacto_viejo = m.autoDiagReport('zombi', 'nx0viejo01 enlace');
  r.V4_contacto_igual = m.autoDiagReport('zombi', 'nx0nuevo01 enlace');
  const v4 = r.V4_contacto_viejo === 'contacto_viejo' && r.V4_contacto_igual !== 'contacto_viejo';
  // V5: cambio de camino de un contacto sin versión conocida
  mem['nexo_autodiag_state'] = '{}';
  r.V5_sin_version = m.autoDiagReport('cambio_camino', 'nx10b6f4ac net→ninguno · ventana 414 s');
  r.V5_con_version = m.autoDiagReport('cambio_camino', 'nx0nuevo01 net→ninguno · ventana 45 s');
  mem['nexo_autodiag_state'] = '{}';
  r.V5_perdido_sin_version = m.autoDiagReport('perdido_recuperado', 'nx10b6f4ac 2 con ✓✓ que no tenía, camino internet');
  r.V5_perdido_con_version = m.autoDiagReport('perdido_recuperado', 'nx0nuevo01 2 con ✓✓ que no tenía, camino internet');
  const v5 = r.V5_sin_version === 'contacto_sin_version' && r.V5_con_version !== 'contacto_sin_version' && r.V5_con_version !== 'contacto_viejo' &&
    r.V5_perdido_sin_version === 'contacto_sin_version' && !/^contacto_/.test(r.V5_perdido_con_version);
  // V3: lector del canal directo
  let v3 = false;
  try {
    const rd = require(path.join(__dirname, '../../tools/diag_reader.cjs'));
    const nov = '## Historial\n\n### APK 3109 (19-11-2026)\n- x\n\n### APK 3108 (19-11-2026)\n';
    r.V3_ultima = rd.latestBuild(nov);
    const list = [{ build: '3097' }, { build: '3108' }, { build: '3109' }, { build: '3110' }, { build: '' }];
    r.V3_quedan = rd.onlyLatest(list, r.V3_ultima).map((e) => e.build || '?');
    v3 = r.V3_ultima === 3109 && r.V3_quedan.join(',') === '3109,3110,?';
  } catch (e) { r.V3_error = String(e && e.message).slice(0, 120); }
  r.resultado = r.V0_sin_eleccion_apagado && r.V0_con_si_encendido && v1 && v2 && v3 && v4 && v5 ? 'OK' : 'FALLO';
  console.log('DIAGVIEJO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('DIAGVIEJO ' + JSON.stringify({ prueba: 'diagviejo', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
