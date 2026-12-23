// F-92, B17 y C38 (dueño 23-12): lo medido tiene que LLEGAR y no engañar.
//  B17 el diagnóstico automático (16 KB) cortaba el ESTADO por el final: con muchos contactos llegaba sin cierres, sin relés, sin la línea del
//      almacén (SEG-A) y sin la medida de relés y de red (F-85, F-88). Ahora van siempre; lo que se recorta lo dice.
//  C38 la sesión ANTERIOR se filtraba solo por la hora: lo de ayer a esta hora pasaba por «últimos 30 min».
// Con el diagnóstico de verdad (diag.js) y el armado de verdad (compose.js). Uso: node diagcabe.js [dir_build]
'use strict';
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await new Promise((x) => setTimeout(x, 50)); } return false; };
(async () => {
  const dom = new JSDOM('<body></body>', { url: 'https://a.nexo.test/' }), w = dom.window, r = { prueba: 'diagcabe' };
  for (const k of ['window', 'document', 'localStorage']) Object.defineProperty(global, k, { value: k === 'window' ? w : w[k], configurable: true, writable: true });
  Object.defineProperty(global, 'navigator', { value: w.navigator, configurable: true });
  const olog = console.log; let guardado = null;
  const hm = (ms) => { const d = new Date(ms), p = (n) => ('0' + n).slice(-2); return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()) + '.000'; };
  w.localStorage.setItem('nexo_diag_corte', String(Date.now() - 72 * 3600000));
  const cuerpo = (ms) => '--- eventos clave ---\n' + hm(ms) + ' [NET] marca de la sesion anterior\n--- últimas líneas ---';
  // La sesión anterior la escribe el propio diag.js: se le toma lo que guarda y se le cambia la fecha a ayer
  const pl = { loadFromFile: async () => (guardado ? { exists: true, content: guardado } : { exists: false }), saveToFile: async (o) => { pl.dejo = o.content; return {}; }, deleteFile: async () => ({}), addListener() {}, readNativeLog: async () => ({ content: '', almacen: 'desde=1766361600000 lista_negra=0 nativo=0 fuera_tabla=3 enlace=0 fuera_dir=0' }) };
  w.Capacitor = { Plugins: { NexoBLE: pl } };
  const D = await importSrc('ui/diag.js'), C = await importSrc('core/diag/compose.js');
  await hasta(() => /fuera_tabla=3/.test(D._diagnosticText()), 5000);
  // B17: el texto de verdad, con muchos contactos y lo del final del ESTADO
  const base = D._diagnosticText(), nx = Array.from({ length: 60 }, (_, i) => '  …ab' + (10 + i) + ' contacto: Bluetooth cerrado · Wi-Fi no · internet sí, visto hace 3 min · build 3712 · relés 1, 2 y 3 · ' + 'x'.repeat(200));
  const fin = ['Relés (2):', '  uno.test: abierto', '  dos.test: cerrado desde 10:00:00, 3 intento(s) sin abrir', 'Bluetooth de hoy:', '  nada', 'Cierres de la app (últimos 7 días): 1', '  23-12 10:00:00 falló sola, detrás'];
  const i = base.indexOf('\n===== SESIÓN'), full = base.slice(0, i).replace(/\n+$/, '') + '\nContactos (60):\n' + nx.join('\n') + '\n' + fin.join('\n') + '\n' + base.slice(i) + '\n' + Array.from({ length: 400 }, (_, n) => '10:00:00.' + (100 + n) + ' MSG ctc=ab12 est=enviado n=' + n + ' ' + 'y'.repeat(60)).join('\n') + '\n10:00:01.000 E [ERROR] algo falló\n' + ('10:00:02.000 [NET] ' + 'z'.repeat(200) + '\n').repeat(60);
  const a = C.armarDiag(full, { kind: 'cierre_fallo', build: '3712', iso: '2026-12-23T10:00:00.000Z' });
  r.B17_cabe = a.length <= C.TOPE_NORMAL; r.B17_cierres = /Cierres de la app[^\n]*\n {2}23-12 10:00:00 falló sola/.test(a); r.B17_reles = /Relés \(2\):\n {2}uno\.test: abierto\n {2}dos\.test/.test(a);
  r.B17_almacen = /Almacén en sombra.*fuera_tabla=3/.test(a); r.B17_medida = /Medida de relés y de red, hoy/.test(a); r.B17_eventos = /MSG ctc=ab12 est=enviado n=399 /.test(a) && /\[ERROR\] algo falló/.test(a); r.B17_lo_dice = /estado recortado: \d+ líneas/.test(a);
  const corto = C.armarDiag(base, { kind: 'x', build: '3712', iso: '' }); r.B17_sin_recorte = !/estado recortado/.test(corto) && (corto.match(/Almacén en sombra/g) || []).length === 1;
  // C38: lo que guarda la app lleva su fecha; leído al día siguiente a la misma hora no es de los últimos 30 min
  console.log('[NET] marca de la sesion anterior'); r.C38_guarda = await hasta(() => pl.dejo && /marca de la sesion anterior/.test(pl.dejo), 25000);
  const f = D._lastHourText || (() => 'no exportada'); r.C38_hoy = /marca de la sesion/.test(f(pl.dejo || ''));
  const DIA = 24 * 3600000, real = Date.now; Date.now = () => real() + DIA; const RD = Date; global.Date = class extends RD { constructor(...x) { if (x.length) super(...x); else super(real() + DIA); } static now() { return real() + DIA; } };
  r.C38_ayer_no = !/marca de la sesion/.test(f(pl.dejo || '')); global.Date = RD; Date.now = real;
  r.C38_viejo_sin_fecha = /marca de la sesion/.test(f(cuerpo(Date.now() - 60000)));
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true); r.resultado = ok ? 'OK' : 'FALLO';
  olog('DIAGCABE ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { process.stdout.write('DIAGCABE ' + JSON.stringify({ resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 500) }) + '\n'); process.exit(1); });
