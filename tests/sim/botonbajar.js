// 10-12 (AREAS (a)1): el botón ↓ del chat nunca aparecía: `_setupJumpButton` escuchaba el deslizar de #nexo-stream, que no existe.
// Ahora escucha #messages-container (lo que de verdad se desliza): lejos del final (> 300 px, lo mismo que render.js `_nxAway`)
// aparece; cerca del final se va; al tocarlo baja al final y deja de estar «lejos» (lo que llega vuelve a bajar solo).
// Contraprueba (roja antes): la build anterior no lo enlaza (B1_enlazado = false, B2_aparece = false).
// Uso: node botonbajar.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.resolve(Buffer.from('')); } }
const logs = [];

(async () => {
  const r = { prueba: 'botonbajar', build: path.basename(buildDir) };
  try {
    const radio = new Radio();
    const nat = new NativePhone('A', radio, { readsContentFallback: true });
    const vc = new VirtualConsole(); ['warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push('[A] ' + l + ': ' + a.map(String).join(' ').substring(0, 250))));
    const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
      url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
      beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: nat.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
    });
    const win = dom.window, doc = win.document;
    for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
    await sleep(500);
    const mc = doc.getElementById('messages-container'), btn = doc.getElementById('jump-to-bottom');
    // jsdom no mide: el chat mide 3000 px y se ven 600
    let top = 0; const vis = () => btn.classList.contains('visible');
    Object.defineProperty(mc, 'scrollHeight', { configurable: true, get: () => 3000 });
    Object.defineProperty(mc, 'clientHeight', { configurable: true, get: () => 600 });
    Object.defineProperty(mc, 'scrollTop', { configurable: true, get: () => top, set: (v) => { top = v; } });
    mc.scrollTo = (o) => { top = Math.max(0, Math.min(3000 - 600, o && o.top != null ? o.top : top)); };
    const scrollTo = (v) => { top = v; mc.dispatchEvent(new win.Event('scroll')); };
    r.B1_enlazado = !!btn && !!btn._nxBound && !btn.classList.contains('hidden');
    scrollTo(2400); r.B0_al_final_oculto = !vis();
    scrollTo(1000); r.B2_aparece = vis();
    scrollTo(2200); r.B3_cerca_se_va = !vis();          // a 200 px del final
    scrollTo(500); mc._nxAway = true;
    btn.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
    r.B4_toca_baja = top === 2400 && mc._nxAway === false && !vis();
    r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
    r.resultado = r.B1_enlazado && r.B0_al_final_oculto && r.B2_aparece && r.B3_cerca_se_va && r.B4_toca_baja && !r.errores.length ? 'OK' : 'FALLO';
  } catch (e) { r.resultado = 'FALLO'; r.error = e.message; }
  console.log('BOTONBAJAR ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})();
