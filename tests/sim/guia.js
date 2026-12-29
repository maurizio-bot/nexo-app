// GUÍA INTERACTIVA (dueño 05-12, aprobada con el letrero a los 2–3 s): el chat «Nexbeat» fijo arriba de la lista enseña HACIENDO.
// Teléfonos: M (instalación nueva, sin enlace) y N (ya usa Nexbeat, a su lado por Bluetooth).
//  G1  tras la portada, la fila «Nexbeat» (0 de 5) está ARRIBA de la lista; la lista vacía ya no trae la tarjeta del chat de prueba.
//  G2  «Cerca de ti» muestra SOLO (sin tocar nada) a N, con «Agregar», en la misma tarjeta, con la mirada que la app ya hace al abrir
//      (sin escaneos extra con la lista vacía: escalón 3, scancal.js).
//  G3  la pista de los estados NO sale con la lista vacía (tapaba las tarjetas) ni se da por vista.
//  G4  abrir la fila: el chat de la guía queda AL FRENTE; quieto 2,5 s → letrero «Escribe aquí» (no antes de 2 s); al escribir se va;
//      mandar → ✓✓ y la explicación.
//  G5  reaccionar: dos toques en el mensaje → ❤️.
//  G6  nota de voz: mantener el micrófono ~0,7 s y soltar → nota en el chat (un toque corto solo dice «Mantenlo presionado»).
//  G7  cerca: antes del botón, la recomendación «Funciona mejor con alguien a tu lado…» (dueño 05-12); «Buscar cerca de mí» cierra la
//      guía y abre «Agregar» buscando.
//  G8  volver a abrir: «Hola de nuevo», salta lo hecho (empieza en invitar); «Saltar este paso» → fin y la fila se va.
//  G9  nada viajó por ningún camino; lo que el usuario hace DE VERDAD (nexo:msg:sent, nexo:guia) marca el paso.
//  G10 un teléfono que ya usaba la app (sin portada) no ve la fila.
// Contraprueba: en la 3221 (antes de la guía) no hay fila «Nexbeat» y la pista de estados sale con la lista vacía (G1–G3 fallan).
// Uso: node guia.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, vendor: 'google' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
function boot(name, native, seed) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono')) };
      if (seed) { try { Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k])); } catch (e) {} }
    },
  });
  return { name, native, win: dom.window, get bi() { return dom.window.bleInterface; } };
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(100); } return false; }
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
const ev = (p, el, type) => el && el.dispatchEvent(new p.win.Event(type, { bubbles: true, cancelable: true }));
const $ = (p, id) => p.win.document.getElementById(id);
const txt = (p, id) => (($(p, id) || {}).textContent || '');
const ready = (p) => waitFor(() => p.win.NEXO && p.win.NEXO.initialized && p.bi, 20000);
const ls = (p, k) => p.win.localStorage.getItem(k);

(async () => {
  const r = { prueba: 'guia', build: path.basename(buildDir) };
  const radio = new Radio();
  const nN = new NativePhone('N', 'DD:DD:DD:DD:DD:04', Object.assign({}, base));
  const nM = new NativePhone('M', 'CC:CC:CC:CC:CC:03', Object.assign({}, base, { bleUngranted: true }));
  [nN, nM].forEach((n) => { radio.add(n); n.load(); });
  const N = boot('N', nN, { nexo_display_name: 'Nora', nexo_welcome_done: '1' });
  await ready(N);
  const M = boot('M', nM);
  await waitFor(() => !!$(M, 'nx-portada'), 8000);
  click(M, $(M, 'nx-portada-ok'));
  await ready(M);
  const dM = M.win.document;

  // G1: la fila arriba y sin la tarjeta del chat de prueba
  r.G1_fila = await waitFor(() => !!$(M, 'nx-guia-fila'), 8000);
  const lista = $(M, 'main-contacts-list');
  r.G1_arriba = !!lista && lista.firstElementChild === $(M, 'nx-guia-fila');
  r.G1_cuenta = /0 de 5/.test(txt(M, 'nx-guia-fila'));
  r.G1_sin_tarjeta_prueba = !$(M, 'nx-pri-test') && !!$(M, 'nx-pri-near');
  // el texto de la fila se lee entero (28-12: salía «manda tu …»): puede ocupar dos renglones
  const gs = dM.querySelector('#nx-guia-fila .gs');
  r.G1_texto_entero = !!gs && M.win.getComputedStyle(gs).whiteSpace !== 'nowrap';
  r.G1_ok = r.G1_fila && r.G1_arriba && r.G1_cuenta && r.G1_sin_tarjeta_prueba && r.G1_texto_entero;

  // G2: «Cerca de ti» busca solo y muestra a Nora
  r.G2_muestra = await waitFor(() => /^(Nora|N)$/.test(((dM.querySelector('#nx-pri-near-list .nx-pri-near-row span') || {}).textContent || '')) && !!dM.querySelector('#nx-pri-near-list .nx-pri-near-add'), 20000);
  r.G2_texto = txt(M, 'nx-pri-near').slice(0, 90); if (!r.G2_muestra) r.G2_html = ($(M, 'nx-pri-near-list') || {}).outerHTML;
  r.G2_ok = r.G2_muestra;

  // G3: sin la pista de estados con la lista vacía
  await sleep(2500);
  r.G3_sin_pista_estados = !$(M, 'nexo-est-hint') && ls(M, 'nexo_est_swipe_hint') !== '1';
  r.G3_ok = r.G3_sin_pista_estados;

  // G4: abrir, al frente, letrero a los 2,5 s, escribir → ✓✓
  const sentAntes = (nM.sent || []).length;
  click(M, $(M, 'nx-guia-fila'));
  r.G4_abre = await waitFor(() => /Soy Nexbeat/.test(txt(M, 'nx-guia-list')), 3000);
  const gv = $(M, 'nx-guia');
  r.G4_al_frente = !!gv && dM.body.lastElementChild === gv;
  await waitFor(() => /Escríbeme algo/.test(txt(M, 'nx-guia-list')), 3000);
  const t0 = Date.now();
  await waitFor(() => !!$(M, 'nx-guia-letrero'), 5000);
  const dt = Date.now() - t0;
  r.G4_letrero_ms = dt;
  r.G4_letrero = !!$(M, 'nx-guia-letrero') && /Escribe aquí/.test(txt(M, 'nx-guia-letrero')) && dt >= 2000 && dt <= 3600;
  const inp = $(M, 'nx-guia-input');
  inp.value = 'hola'; ev(M, inp, 'input');
  r.G4_letrero_se_va = !$(M, 'nx-guia-letrero');
  r.G4_boton_enviar = txt(M, 'nx-guia-send') === '➤';
  click(M, $(M, 'nx-guia-send'));
  r.G4_leido = await waitFor(() => { const k = dM.querySelector('#nx-guia .pm.me .pk'); return !!k && k.textContent === '✓✓'; }, 3000);
  r.G4_explica = await waitFor(() => /Llegó/.test(txt(M, 'nx-guia-list')), 3000);
  r.G4_ok = r.G4_abre && r.G4_al_frente && r.G4_letrero && r.G4_letrero_se_va && r.G4_boton_enviar && r.G4_leido && r.G4_explica && ls(M, 'nexbeat_guia_escribir') === '1';

  // G5: dos toques → ❤️
  r.G5_pide = await waitFor(() => !!$(M, 'nx-guia-reaccion'), 4000);
  const rb = $(M, 'nx-guia-reaccion');
  click(M, rb); await sleep(80); click(M, rb);
  r.G5_corazon = await waitFor(() => /❤️/.test((rb.querySelector('.pr') || {}).textContent || ''), 2000);
  r.G5_ok = r.G5_pide && r.G5_corazon && await waitFor(() => ls(M, 'nexbeat_guia_reaccionar') === '1', 2000);

  // G6: nota de voz (toque corto: solo la pista; mantener: la nota)
  r.G6_pide = await waitFor(() => /micrófono/.test(txt(M, 'nx-guia-list')), 4000);
  const mic = $(M, 'nx-guia-send');
  r.G6_mic = txt(M, 'nx-guia-send') === '🎤';
  ev(M, mic, 'pointerdown'); await sleep(100); ev(M, mic, 'pointerup');
  r.G6_toque_corto = /Mantenlo presionado/.test(txt(M, 'nx-guia')) && !dM.querySelector('#nx-guia .pv');
  ev(M, mic, 'pointerdown'); await sleep(450);
  r.G6_grabando = /Grabando/.test(txt(M, 'nx-guia'));
  await sleep(300); ev(M, mic, 'pointerup');
  r.G6_nota = await waitFor(() => !!dM.querySelector('#nx-guia .pm.me .pv'), 2000);
  r.G6_honesto = await waitFor(() => /no se grabó nada/.test(txt(M, 'nx-guia-list')), 3000);
  r.G6_ok = r.G6_pide && r.G6_mic && r.G6_toque_corto && r.G6_grabando && r.G6_nota && r.G6_honesto && ls(M, 'nexbeat_guia_voz') === '1';

  // G7: cerca → abre «Agregar»
  r.G7_boton = await waitFor(() => !!$(M, 'nx-guia-cerca'), 4000);
  r.G7_recomienda = /alguien a tu lado: pídele que abra Nexbeat con el Bluetooth encendido/.test(txt(M, 'nx-guia-list'));
  click(M, $(M, 'nx-guia-cerca'));
  r.G7_cierra = !$(M, 'nx-guia');
  r.G7_panel = await waitFor(() => { const p = $(M, 'ble-panel'); return !!p && p.classList.contains('active'); }, 3000);
  r.G7_ok = r.G7_boton && r.G7_recomienda && r.G7_cierra && r.G7_panel && ls(M, 'nexbeat_guia_cerca') === '1';
  M.bi.togglePanel();
  await sleep(500);

  // G8: volver: salta lo hecho; saltar el último → fin y la fila se va
  r.G8_cuenta = /4 de 5/.test(txt(M, 'nx-guia-fila'));
  click(M, $(M, 'nx-guia-fila'));
  r.G8_hola2 = await waitFor(() => /Hola de nuevo/.test(txt(M, 'nx-guia-list')), 3000);
  r.G8_invitar = await waitFor(() => !!$(M, 'nx-guia-invitar'), 3000) && !/Escríbeme algo/.test(txt(M, 'nx-guia-list'));
  click(M, $(M, 'nx-guia-saltar'));
  r.G8_fin = await waitFor(() => /Ya sabes lo básico/.test(txt(M, 'nx-guia-list')), 3000);
  click(M, $(M, 'nx-guia-back'));
  r.G8_fila_se_va = await waitFor(() => !$(M, 'nx-guia-fila'), 3000);
  r.G8_ok = r.G8_cuenta && r.G8_hola2 && r.G8_invitar && r.G8_fin && r.G8_fila_se_va;

  // G9: nada viajó; lo hecho de verdad marca el paso
  r.G9_local = (nM.sent || []).length === sentAntes && !logs.some((l) => /^\[M\].*(SEND|ENVÍO).*hola/i.test(l));
  M.win.localStorage.removeItem('nexbeat_guia_escribir'); M.win.localStorage.removeItem('nexbeat_guia_voz');
  M.win.dispatchEvent(new M.win.CustomEvent('nexo:msg:sent', { detail: { cid: 'nx00000000' } }));
  M.win.dispatchEvent(new M.win.CustomEvent('nexo:guia', { detail: { paso: 'voz' } }));
  r.G9_real = ls(M, 'nexbeat_guia_escribir') === '1' && ls(M, 'nexbeat_guia_voz') === '1';
  r.G9_ok = r.G9_local && r.G9_real;

  // G10: N ya usaba la app (sin portada): sin fila
  r.G10_sin_fila = !$(N, 'nx-guia-fila') && ls(N, 'nexbeat_guia') !== '1';
  r.G10_ok = r.G10_sin_fila;

  const ok = r.G1_ok && r.G2_ok && r.G3_ok && r.G4_ok && r.G5_ok && r.G6_ok && r.G7_ok && r.G8_ok && r.G9_ok && r.G10_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('GUIA ' + JSON.stringify(r));
  if (!ok) logs.filter((l) => /GUIA|PRIMEROS|error/i.test(l)).slice(-30).forEach((l) => console.log(l));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('GUIA ' + JSON.stringify({ prueba: 'guia', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
