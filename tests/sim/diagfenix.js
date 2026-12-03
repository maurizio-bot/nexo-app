// 03-12 (diag. automático de Roberto 09:16, build 3211): «Archivos de hoy» mostraba «fea_56cd → ? por ?» y «6_0e2e07 → ? por ?»:
// eran copias de Fénix (fxs_…/fx_…) a otro teléfono, no archivos del usuario. El progreso de Fénix va marcado (kind 'fenix') y el
// cuadre no lo apunta; un archivo normal sí sigue saliendo. Uso: node diagfenix.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(1200); // deja que diag.js cargue la «sesión anterior» del fichero (setTimeout 500 ms)
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const pad = (n) => ('0' + n).slice(-2);
const hhmmss = (d) => pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()) + '.000';

(async () => {
  const radio = new Radio();
  const n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts);
  radio.add(n); n.load();
  const A = await boot('A', n);
  const r = { build: path.basename(buildDir) };
  const ev = (d) => A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:fileProgress', { detail: Object.assign({ sent: 0, total: 1, percent: 0, direction: 'out' }, d) }));
  ev({ fileId: 'fxs_smx7lsmvo0affea_56cd', status: 'sending', percent: 10, kind: 'fenix' });
  ev({ fileId: 'fxs_smx7lsmvo0affea_56cd', status: 'delivered', percent: 100, kind: 'fenix' });
  ev({ fileId: 'msg1796310563826normal99', status: 'sending', percent: 10 });
  await sleep(200);
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ui:profile'));
  await sleep(200);
  { const s = A.win.document.getElementById('nexo-open-settings'); if (s) click(A.win, s); }
  await sleep(400);
  const ta = A.win.document.getElementById('nexo-diag-text');
  const txt = ta ? ta.value : '';
  r.hay_textarea = !!ta;
  r.sin_fenix = txt.indexOf('fea_56cd') < 0;
  r.archivo_normal_sigue = txt.indexOf('normal99') >= 0;
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.hay_textarea && r.sin_fenix && r.archivo_normal_sigue && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGFENIX ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
