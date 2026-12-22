// F-3 (22-12): la lista de chats sale antes al abrir. La app real (dist).
//  S1  al arrancar, los contactos se empiezan a leer sin esperar la respuesta de los permisos (antes, uno detrás de otro).
//  S2  la pantalla de inicio desaparece antes de 400 ms desde que empieza a quitarse (reloj de referencia en la misma página, así que da
//      igual lo lenta que sea la máquina; antes, siempre 500 ms).
//  S3  los contactos se leen una sola vez aunque se pidan mientras se están leyendo.
// Uso: node iniciorapido.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noAdvName: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native, antes) {
  const vc = new VirtualConsole(); ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), { url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; if (antes) antes(win); } });
  const win = dom.window; for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100); await sleep(800);
  return { name, native, win };
}
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };
(async () => {
  const r = { prueba: 'iniciorapido' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + ' ' + (info || '')); };
  const radio = new Radio();
  // S: arranque de quien ya usa la app, con 2 contactos guardados
  const nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', opts); radio.add(nC); nC.load();
  const orden = []; let lecturas = 0, ref = 0, fuera = 0;
  await boot('C', nC, (win) => {
    win.localStorage.setItem('nexo_welcome_done', '1');
    const p = win.Capacitor.Plugins.NexoBLE, lee = p.loadFromFile.bind(p), est = p.checkBLEStatus.bind(p);
    const wrap = Object.create(p);
    wrap.loadFromFile = async (a) => { if (a && a.filename === 'nexo_vault_contacts.json') { lecturas++; orden.push('lee'); } return lee(a); };
    wrap.checkBLEStatus = async (a) => { const v = await est(a); await sleep(400); orden.push('permisos'); return v; };
    win.Capacitor.Plugins.NexoBLE = wrap;
    let visto = false;
    new win.MutationObserver(() => {
      const s = win.document.getElementById('splash-native');
      if (s && !visto && s.style.opacity === '0') { visto = true; win.setTimeout(() => { ref = Date.now(); if (!win.document.getElementById('splash-native')) fuera = 1; }, 400); }
    }).observe(win.document, { subtree: true, childList: true, attributes: true });
  });
  await wait(() => ref > 0, 10);
  ok('S1_contactos_sin_esperar_permisos', orden.indexOf('lee') >= 0 && orden.indexOf('lee') < orden.indexOf('permisos'), orden.join(','));
  ok('S2_inicio_se_quita_antes', ref > 0 && fuera === 1);
  ok('S3_una_sola_lectura', lecturas === 1, 'lecturas=' + lecturas);
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('INICIORAPIDO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_iniciorapido.txt'), logs.join('\n'));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('INICIORAPIDO ' + JSON.stringify({ prueba: 'iniciorapido', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
