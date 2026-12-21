// Grande 14 E4 L1 (docs/diseños_grandes/14_un_decisor.md §E4; APROBADO revisora ae0c1b6 con cond. 1–4): los 14 disparadores de L1
// (ble_keys, ble_blobs, ble_links, ble_send) dejan de llamar sueltos a `_resendPendingMessages` y pasan por UNA entrada
// `_avisar(nx, motivo, retrasoMs)` (ble_messages.js) que anota la causa (línea `[AVIS] nx=… motivo=…`) y conserva el retraso de cada sitio.
//  (i)   fuente: ningún archivo de L1 llama `_resendPendingMessages(` directo; cada sitio pasa por `_avisar(` con motivo
//  (ii)  dos avisos al mismo contacto en el mismo instante → DOS reintentos y dos líneas AVIS (cond. 2: no se juntan)
//  (iii) avisos a 2,5 s y 15 s → dos reintentos, cada uno a su hora (cond. 4)
//  (iv)  `_avisar` no salta las esperas: entra por `_resendPendingMessages` (que respeta _e1Wait/_kxWaitOf/backoff), y un fallo
//        del reintentador no revienta al que avisa (try/catch)
// Uso: node avisar.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const noop = () => {};
  global.window = global; global.window.addEventListener = noop; global.window.removeEventListener = noop; global.window.dispatchEvent = global.window.dispatchEvent || noop; // como ackpuente.js
  global.document = global.document || { addEventListener: noop, removeEventListener: noop, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, classList: { add: noop, remove: noop }, addEventListener: noop, appendChild: noop, setAttribute: noop }), body: { appendChild: noop }, documentElement: { style: {} }, visibilityState: 'visible' };
  const r = { prueba: 'avisar' };
  const ok = (k, v, d) => { r[k] = !!v; if (!v && d !== undefined) r[k + '_det'] = d; };
  const root = buildDir || path.join(__dirname, '..', '..');
  const src = (f) => fs.readFileSync(path.join(root, 'src', f), 'utf8');
  const L1 = ['ui/ble_keys.js', 'ui/ble_blobs.js', 'ui/ble_links.js', 'ui/ble_send.js'];
  const directos = L1.filter((f) => /_resendPendingMessages\(/.test(src(f)));
  const avisos = L1.map((f) => (src(f).match(/_avisar\([^,()]+, '[a-z0-9_]+'/g) || []).length);
  ok('i_sin_llamadas_directas', !directos.length, directos.join(','));
  ok('i_avisos_con_motivo', avisos.reduce((a, b) => a + b, 0) >= 14, avisos.join(','));
  // L2 (APROBADO revisora 12:14 cond. 1–2): los 5 sitios de L2 pasan por `_avisar` con su motivo; ble_link_view conserva seeded ? 0 : 500
  const L2 = { 'ui/ble_jump_send.js': 'salto_listo', 'ui/ble_startup.js': 'arranque', 'ui/ble_native_events.js': 'nativo_enlace',
    'ui/ble_link_view.js': 'vista_enlace', 'ui/ble_interface.js': 'interfaz' };
  const directos2 = Object.keys(L2).filter((f) => /_resendPendingMessages\(/.test(src(f)));
  const sinMotivo2 = Object.keys(L2).filter((f) => !new RegExp("_avisar\\([^,()]+, '" + L2[f] + "'").test(src(f)));
  ok('i_L2_sin_llamadas_directas', !directos2.length, directos2.join(','));
  ok('i_L2_avisos_con_motivo', !sinMotivo2.length, sinMotivo2.join(','));
  // rojo rev/cafde09 (20-12, Z dormido): la pausa (prueba del dormido) y la vida por señal de ble_link_view avisan con motivo propio,
  // no con `_resendPendingMessages(` directo (i_L2 lo vio solo en el CI: la zona no elegía avisar.js).
  const lv = src('ui/ble_link_view.js');
  ok('i_L2_dormido_con_motivo', /_avisar\([^,()]+, 'dormido_prueba'\)/.test(lv) && /_avisar\([^,()]+, 'dormido_vida:' \+ /.test(lv), 'ble_link_view.js');
  // L3 (APROBADO revisora 12:36 cond. 1–6): en todo src/ solo ble_messages.js llama `_resendPendingMessages(` sin `_avisar(` en la misma
  // línea (ternario `typeof x._avisar === 'function' ? x._avisar(…) : …` para objetos ajenos); cada motivo de L3 una sola vez.
  const todos = []; const anda = (d) => { for (const n of fs.readdirSync(path.join(root, 'src', d), { withFileTypes: true })) {
    const q = d ? d + '/' + n.name : n.name; if (n.isDirectory()) anda(q); else if (/\.js$/.test(n.name)) todos.push(q); } }; anda('');
  const sueltos = [];
  for (const f of todos) { if (f === 'ui/ble_messages.js') continue; src(f).split('\n').forEach((l, i) => {
    if (/_resendPendingMessages\(/.test(l) && !/_avisar\(/.test(l)) sueltos.push(f + ':' + (i + 1)); }); }
  ok('i_L3_sin_llamadas_sueltas', !sueltos.length, sueltos.join(','));
  const M3 = ['ack_recibido', 'sync_sesion', 'fin_llamada', 'kick_par', 'contacto_unido', 'vaciar_todo', 'cambio_camino', 'tirar_refrescar',
    'puente_sin_ok', 'reintento_manual', 'reintento_manual_grupo', 'resync', 'peer_listo', 'tor_caido', 'fenix_registro'];
  const todoSrc = todos.map(src).join('\n');
  const malos3 = M3.filter((m) => (todoSrc.match(new RegExp("_avisar\\([^,()]+, '" + m + "'", 'g')) || []).length !== 1);
  ok('i_L3_cada_motivo_una_vez', !malos3.length, malos3.join(','));
  ok('iii_vista_enlace_conserva_retraso', /setTimeout\(function\(\) \{ try \{ self\._avisar\(peer, 'vista_enlace'\); \} catch \(e4\) \{\} \}, seeded \? 0 : 500\)/.test(src('ui/ble_link_view.js')));
  let M = null;
  try { M = (await importSrc('ui/ble_messages.js')).BLE_MESSAGE_METHODS; } catch (e) { r.import_err = String(e && e.message || e); }
  const av = M && M._avisar;
  ok('avisar_existe', typeof av === 'function');
  if (typeof av === 'function') {
    // reloj falso: los setTimeout se guardan y se corren a mano
    const realST = global.setTimeout, cola = []; let ahora = 0;
    global.setTimeout = (f, ms) => { cola.push({ f, at: ahora + (ms || 0) }); return cola.length; };
    const corre = (hasta) => { ahora = hasta; cola.sort((a, b) => a.at - b.at); while (cola.length && cola[0].at <= hasta) cola.shift().f(); };
    const logs = [], realLog = console.log; console.log = (s) => { logs.push(String(s)); };
    try {
      const o = { llamadas: [], _resendPendingMessages(nx) { this.llamadas.push({ nx, t: ahora }); } };
      av.call(o, 'nx1', 'clave_lista', 0); av.call(o, 'nx1', 'enlace_nuevo', 0); corre(10);
      ok('ii_dos_reintentos', o.llamadas.length === 2, JSON.stringify(o.llamadas));
      ok('ii_dos_lineas_avis', logs.filter((s) => /^\[AVIS\] nx=nx1 motivo=(clave_lista|enlace_nuevo)/.test(s)).length === 2, logs.join(' | '));
      const b = { llamadas: [], _resendPendingMessages(nx) { this.llamadas.push({ nx, t: ahora }); } };
      ahora = 0; cola.length = 0; av.call(b, 'nx2', 'blob_listo', 2500); av.call(b, 'nx2', 'blob_listo', 15000);
      corre(2499); const antes = b.llamadas.length; corre(2600); const a25 = b.llamadas.length; corre(15000);
      ok('iii_25_y_15_son_dos', antes === 0 && a25 === 1 && b.llamadas.length === 2, JSON.stringify(b.llamadas));
      const c = { _resendPendingMessages() { throw new Error('x'); } };
      let revento = false; try { av.call(c, 'nx3', 'prueba', 0); corre(ahora + 1); } catch (e) { revento = true; }
      ok('iv_fallo_no_revienta', !revento);
    } finally { global.setTimeout = realST; console.log = realLog; }
    ok('iv_entra_por_el_reintentador', /_avisar\([^)]*\)\s*\{[\s\S]{0,600}?this\._resendPendingMessages\(|self\._resendPendingMessages\(/.test(String(av)) && !/_resendRun|_resendBackoff|_e1Wait|_kxWaitOf/.test(String(av)));
  }
  const fallos = Object.keys(r).filter((k) => r[k] === false);
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('AVISAR ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
