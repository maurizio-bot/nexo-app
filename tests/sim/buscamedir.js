// «Medir para la búsqueda» (src/ui/busca_medir.js, Ajustes → Diagnóstico y ayuda; botón temporal). Un teléfono con la app entera, tocando los botones:
//  B1 la tarjeta está y dice que el número no se guarda ni se manda; B2 el chip que vale y el que no, con el motivo; B3 la hoja de Google: número elegido, con o sin país,
//  hoja cerrada y teléfono sin números; B4 cuántos enseñó lo dice la persona (Google no se lo dice a la app); B5 se copia lo que se ve;
//  B6 el número no aparece en la pantalla, lo copiado, el registro, el diagnóstico ni el almacén, aunque el nativo lo diera por error; B7 no se manda nada solo;
//  B10 cerrar Ajustes a medias no abre después la hoja de Google, y nunca hay dos medidas a la vez;
//  B11 la prueba de la búsqueda se enciende a mano, solo en este teléfono;
//  B8 si el nativo falla o no lo tiene, lo dice y el botón vuelve; B9 en la versión de tienda no sale.
// Uso: node buscamedir.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(name, native, knobs) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; Object.assign(win, knobs || {}); },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => { if (!el || el.disabled) return false; el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); return true; };
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(50); } return false; }
const NUM = '5512345678', RE = /55\s?1234\s?5678|5512345678/;

(async () => {
  const ok = {}, info = {}, radio = new Radio();
  const fin = (error) => { const mal = Object.keys(ok).filter((k) => ok[k] !== true); if (error) mal.push('error'); console.log('BUSCAMEDIR ' + JSON.stringify({ prueba: 'buscamedir', mal, info, ok, error, resultado: mal.length ? 'FALLO' : 'OK' })); try { fs.writeFileSync(path.join(__dirname, 'last_logs_buscamedir.txt'), logs.join('\n')); } catch (e) {} process.exit(mal.length ? 1 : 0); };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts); radio.add(nA); nA.load();
  const A = await boot('A', nA, { NEXO_AUTODIAG_SCAN_MS: 3600000 }), w = A.win, pl = w.Capacitor.Plugins.NexoBLE;
  const pedidos = [], cola = []; pl.medirBusca = (o) => { pedidos.push(o && o.que); const r = cola.shift(); return r instanceof Error ? Promise.reject(r) : Promise.resolve(r); };
  let copiado = ''; Object.defineProperty(w.navigator, 'clipboard', { configurable: true, value: { writeText: (x) => { copiado = x; return Promise.resolve(); } } });
  let mandados = 0; const env = w.bleInterface.sendChatMessage; w.bleInterface.sendChatMessage = function () { mandados++; return env.apply(this, arguments); };
  const $ = (id) => w.document.getElementById('nexo-busca-' + id), sale = () => ($('sale') || {}).textContent || '';
  const abre = async () => { const h = w.document.getElementById('nexo-settings-sheet'); if (h) h.remove(); w.__nexoOpenSettings(); await sleep(300); click(w, w.document.querySelector('.nx-set-row[data-sec="diag"]')); await sleep(100); return w.document.getElementById('nexo-settings-sheet'); };
  const mide = async (...r) => { cola.push(...r); click(w, $('medir')); return waitFor(() => $('medir') && !$('medir').disabled && sale(), 5000); };

  const hoja = await abre();
  ok.B1_tarjeta = !!$('medir') && /Medir para la búsqueda/.test(hoja.textContent) && /no se guarda ni se manda/.test(hoja.textContent) && !pedidos.length;
  if (!$('medir')) return fin('no está el botón');

  // el chip vale; dos números en la hoja, el elegido con país. numero = lo que un nativo equivocado podría colar
  await mide({ vale: true, motivo: '', ms: 1234, tel: 'Pixel 7 · Android 14' }, { hoja: 'elegido', prefijo: true, sims: 2, numero: '+52' + NUM });
  ok.B2_chip_vale = /Chip: sirve/.test(sale()) && /1,2 s/.test(sale()) && /Pixel 7 · Android 14/.test(sale()); ok.B3_con_pais = /con país/.test(sale()) && !/sin país/.test(sale()) && /SIM puestas: 2/.test(sale());
  ok.B4_pregunta = !!$('n1') && !!$('n2') && !!$('n0') && !/Números en la hoja/.test(sale()); click(w, $('n2')); await sleep(50);
  ok.B4_dos = /Números en la hoja: 2 o más/.test(sale()) && !$('n2');
  // el otro número de la hoja, sin medir otra vez el chip
  cola.push({ hoja: 'elegido', prefijo: false, sims: 2, numero: NUM }); const antes = pedidos.length; click(w, $('otro')); await waitFor(() => /sin país/.test(sale()), 3000);
  ok.B3_otro = pedidos.slice(antes).join() === 'numero' && /1\.º con país, 2\.º sin país/.test(sale());
  click(w, $('copiar')); await sleep(100); info.copiado = copiado; ok.B5_copia = copiado === sale() && copiado.split('\n').length >= 4;

  await mide({ vale: false, motivo: 'teléfono abierto', ms: 900, tel: 'X' }, { hoja: 'ninguno', prefijo: false, sims: 1, motivo: 'ApiException 16' });
  ok.B2_chip_no = /Chip: no sirve \(teléfono abierto\)/.test(sale()); ok.B3_ninguno = /Google no enseñó números \(ApiException 16\)/.test(sale()) && /Números en la hoja: ninguno/.test(sale()) && !$('n1') && !$('otro');
  await mide({ vale: true, motivo: '', ms: 10, tel: 'X' }, { hoja: 'cerrada', prefijo: false, sims: 1 });
  ok.B3_cerrada = /no se eligió ninguno/.test(sale()) && !!$('n1'); click(w, $('n1')); await sleep(50); ok.B4_uno = /Números en la hoja: 1(\n|$)/.test(sale());

  await mide(new Error('Error +52 ' + NUM), { hoja: 'error', motivo: 'ApiException 8', prefijo: false, sims: 0 });
  ok.B8_falla = /Chip: no se pudo medir/.test(sale()) && /la hoja no se abrió \(ApiException 8\)/.test(sale()) && !$('medir').disabled;
  delete pl.medirBusca; pl.medirBusca = undefined; await mide(); ok.B8_sin_nativo = /Chip: no se pudo medir/.test(sale()) && !$('medir').disabled;

  // cerrar Ajustes con el chip a medias: la hoja de Google no salta después; y al reabrir no hay dos medidas a la vez
  let suelta; pedidos.length = 0; pl.medirBusca = (o) => { pedidos.push(o.que); return new Promise((r) => { suelta = r; }); };
  await abre(); click(w, $('medir')); await sleep(50); w.document.getElementById('nexo-settings-sheet').remove(); await abre();
  click(w, $('medir')); await sleep(50); ok.B10_una_a_la_vez = pedidos.join() === 'chip';
  suelta({ vale: true, motivo: '', ms: 10, tel: 'X' }); await sleep(100); ok.B10_no_salta = pedidos.join() === 'chip' && !$('medir').disabled;
  click(w, $('medir')); await sleep(50); ok.B10_vuelve = pedidos.join() === 'chip,chip'; suelta(null); await sleep(50); suelta({ hoja: 'cerrada', sims: 1 }); await sleep(100);

  // B11: apagada de fábrica; se enciende solo tocando el botón, y si el nativo no pudo no queda a medias
  const pg = []; let vale = false; pl.buscaGente = (o) => { pg.push(o); return Promise.resolve({ ok: vale }); }; await abre(); ok.B11_apagada = !w.localStorage.getItem('nexo_busca_prueba') && $('prueba').textContent === 'Encender la prueba' && !pg.length;
  click(w, $('prueba')); await sleep(80); ok.B11_no_pudo = !w.localStorage.getItem('nexo_busca_prueba') && !$('prueba').disabled; vale = true; click(w, $('prueba')); await sleep(80);
  ok.B11_encendida = w.localStorage.getItem('nexo_busca_prueba') === '1' && pg.every((o) => o.que === 'prueba' && o.on === 1);

  const h2 = await abre(), ta = h2.querySelector('#nexo-diag-text');
  const sitios = { pantalla: w.document.body.textContent, copiado, registro: logs.join('\n'), diag: ta ? ta.value : '', local: JSON.stringify(Object.entries(w.localStorage)), sesion: JSON.stringify(Object.entries(w.sessionStorage)) };
  info.con = Object.keys(sitios).filter((k) => RE.test(sitios[k])); ok.B6_ni_rastro = !!ta && !info.con.length;
  ok.B7_nada_sale = mandados === 0 && !/Medida para la búsqueda|Números en la hoja/.test(sitios.diag + sitios.local + sitios.registro);
  ok.B9_tienda = /isStoreBuild\(\) \? ''/.test(fs.readFileSync(path.join(__dirname, '../../src/ui/busca_medir.js'), 'utf8'));
  fin();
})().catch((e) => { console.log('BUSCAMEDIR ' + JSON.stringify({ prueba: 'buscamedir', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
