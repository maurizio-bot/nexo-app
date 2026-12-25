// SEG-A (sombra): el diagnóstico dice SIEMPRE cuántas operaciones habría negado la lista de nombres, por tipo y desde cuándo, y conserva las
// líneas [ALMACEN] aunque otras las empujen (sin quitar el sitio a las demás líneas clave). Un nativo que no lo cuenta sale «sin dato»,
// nunca 0. Se usa el diagnóstico de verdad (diag.js) con un nativo de mentira.
// Uso: node diagalmacen.js <dir_build>
'use strict';
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
(async () => {
  const dom = new JSDOM('<body></body>', { url: 'https://a.nexo.test/' }), w = dom.window;
  for (const k of ['window', 'document', 'localStorage', 'CustomEvent', 'Event']) Object.defineProperty(global, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  Object.defineProperty(global, 'navigator', { value: w.navigator, configurable: true });
  const L = ['12-22 09:00:00.000 [INFO][FCM] Despierta recibido UNO'];
  for (let i = 0; i < 70; i++) L.push('12-22 09:01:00.000 [WARN][ALMACEN] negado=fuera_tabla op=guardar n' + i + '.');
  for (let i = 0; i < 300; i++) L.push('12-22 09:02:00.000 [INFO][GATT_SERVER] RX chunk len=108');
  const nativo = { content: L.join('\n'), almacen: 'desde=1766361600000 lista_negra=0 nativo=2 fuera_tabla=70 enlace=0 fuera_dir=0 sin_comprobar=1' };
  w.Capacitor = { Plugins: { NexoBLE: { loadFromFile: async () => ({ exists: false }), saveToFile: async () => ({}), deleteFile: async () => ({}), addListener() {}, readNativeLog: async () => nativo } } };
  const D = await importSrc('ui/diag.js'), N = await importSrc('ui/diag_native.js'), r = {};
  const linea = () => (D._diagnosticText().match(/^Almacén en sombra.*$/m) || [''])[0];
  for (let i = 0; i < 100 && !/fuera_tabla=70/.test(D._diagnosticText()); i++) await new Promise((x) => setTimeout(x, 50));
  const t = D._diagnosticText();
  r.total_por_tipo = /desde 2025-12-22.*lista_negra=0 nativo=2 fuera_tabla=70 enlace=0 fuera_dir=0 sin_comprobar=1$/.test(linea());
  r.lineas_conservadas = /\[ALMACEN\] negado=fuera_tabla op=guardar n69\./.test(t) || /n69\./.test(N.nativeDiagText(L.join('\n')));
  r.no_echan_a_las_demas = /Despierta recibido UNO/.test(N.nativeDiagText(L.join('\n')));
  const f = N.almacenDiagText;
  r.cero_se_dice = !!f && /fuera_tabla=0/.test(f('desde=1766361600000 lista_negra=0 nativo=0 fuera_tabla=0 enlace=0 fuera_dir=0 sin_comprobar=1'));
  r.sin_dato_no_es_cero = !!f && /sin dato/.test(f(undefined)) && /sin dato/.test(f('')) && !/=0/.test(f(''));
  r.nada_raro_pasa = !!f && !/nx1n36c283/.test(f('desde=1 fuera_tabla=1 nexo_av_nx1n36c283.json=4')) && !/nx1n36c283/.test(f('nexo_av_nx1n36c283.json'));
  const ok = Object.keys(r).every((k) => r[k] === true); r.linea = linea(); r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGALMACEN ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGALMACEN ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
