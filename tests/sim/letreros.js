// F-144 (dueño 24-12: «el usuario necesita tiempo para leer»): los letreros cortos de la app, los seis tipos, con las funciones que los ponen:
//  T1  a los 6,5 s sigue ahí y antes de 8 s se ha quitado;   T2  se quita al tocarlo;   T3  uno nuevo quita el anterior, sea del tipo que sea;
//  T4  el que pide más tiempo, lo tiene; el de «en curso» se sigue quitando al acabar.   Reloj de la prueba: sin esperas de verdad.
// Uso: node letreros.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!DOCTYPE html><body></body>', { url: 'https://localhost/', pretendToBeVisual: true }), win = dom.window;
['document', 'localStorage', 'CustomEvent', 'Event', 'HTMLElement', 'MutationObserver', 'Image'].forEach((k) => { try { global[k] = win[k]; } catch (e) {} });
global.window = win; try { Object.defineProperty(global, 'navigator', { value: win.navigator, configurable: true }); } catch (e) {}
global.requestAnimationFrame = win.requestAnimationFrame = (f) => { f(); return 1; };
const real = setTimeout; let ahora = 0, n = 0, cola = [];
global.setTimeout = win.setTimeout = (f, ms) => { cola.push({ id: ++n, at: ahora + (Number(ms) || 0), f }); return n; };
global.clearTimeout = win.clearTimeout = (id) => { cola = cola.filter((x) => x.id !== id); };
const pasa = (ms) => { const fin = ahora + ms; for (;;) { const x = cola.filter((z) => z.at <= fin).sort((a, b) => a.at - b.at)[0]; if (!x) break; cola.splice(cola.indexOf(x), 1); ahora = Math.max(ahora, x.at); x.f(); } ahora = fin; };
const TODOS = '#perm-error-toast, .nx-aviso, #nexo-call-aviso, #nexo-est-toast, #nx-pri-toast';
const hay = () => Array.from(win.document.querySelectorAll(TODOS)).map((e) => e.textContent);

(async () => {
  const r = { prueba: 'letreros' }, mal = [];
  global.setInterval = win.setInterval = () => 0;
  const T = await importSrc('ui/toast.js'), H = await importSrc('ui/ble_helpers.js'), U = await importSrc('ui/ui_bits.js'), C = await importSrc('ui/call_join_ui.js'), P = await importSrc('ui/primeros.js'), E = await importSrc('ui/estados.js');
  for (let i = 0; i < 10; i++) E.addMyStatus('estado ' + i); const est = () => E.addMyStatus('uno más'); // ya hay 10
  await new Promise((ok) => real(ok, 50)); pasa(20000);
  const pon = {
    normal: (x) => T._showInfoToast(x, 1800), aviso: (x) => H._showToast(x, 'warn'), permiso: (x) => U._showPermissionError(x, 2500), llamada: (x) => C.callToast(x, 3000),
    estado: est, consejo: () => { win.localStorage.clear(); P.pistaLlamada(); pasa(1500); },
  };
  for (const k of Object.keys(pon)) {
    const c = r[k] = {};
    pon[k]('uno ' + k); c.sale = hay().length === 1; pasa(6500); c.sigue = hay().length === 1; pasa(1500); c.acaba = hay().length === 0;
    pon[k]('dos ' + k); const el = win.document.querySelector(TODOS); if (el) el.dispatchEvent(new win.MouseEvent('click', { bubbles: true })); c.al_tocar = !!el && el.style.pointerEvents !== 'none' && hay().length === 0; pasa(20000);
    for (const o of Object.keys(pon)) { pon[o]('antes ' + o); pon[k]('después ' + k); if (hay().length !== 1) c.encima = (c.encima || []).concat(o); pasa(20000); }
    if (!(c.sale && c.sigue && c.acaba && c.al_tocar && !c.encima)) mal.push(k);
  }
  T._showInfoToast('largo', 12000); pasa(11000); r.T4_largo = hay().length === 1; pasa(2000); r.T4_largo = r.T4_largo && !hay().length;
  T._showInfoToast('en curso', 30000); pasa(1000); T._hideInfoToast(); r.T4_en_curso = !hay().length;
  if (!r.T4_largo || !r.T4_en_curso) mal.push('T4');
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK';
  console.log('LETREROS ' + JSON.stringify(r)); process.exit(mal.length ? 1 : 0);
})().catch((e) => { console.log('LETREROS ' + JSON.stringify({ prueba: 'letreros', resultado: 'FALLO', error: String(e && e.stack).slice(0, 600) })); process.exit(1); });
