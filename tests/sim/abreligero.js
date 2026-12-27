// Abrir sin cargar lo que no se usa (teléfonos baratos). Sin reloj: qué módulos corren y qué se crea o se mide antes de que la lista esté a la
// vista, con la app real (dist). El código que corre al abrir se lee de la tabla de módulos del propio paquete (compilación de desarrollo, con nombres).
//  L1 el lector de códigos QR no corre al abrir.   L2 sí está en la APK, en un trozo aparte: se abre sin internet.
//  L3 el partidor de letras del sistema (Intl.Segmenter: ~56 ms con procesador ÷6) no se crea al abrir.
//  L4 las áreas de toque se miden una vez puesta la lista, no antes.   L5 ni el alto del nombre de un chat que no está abierto.
//  L6 no más módulos al abrir que MODULOS_MAX: si sube, o se carga al usarlo (import()) o se sube aquí a sabiendas.
//  C  corta() da lo mismo con el atajo que con el partidor del sistema, en cada corte posible.
// Uso: node abreligero.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist');
const MODULOS_MAX = 600;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 5, asymmetric: true, noAdvName: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('unhandledRejection', () => {});
let puesta = 0; // la tabla de módulos, a la vista de la prueba
class DL extends ResourceLoader {
  fetch(u) {
    const f = path.join(dist, decodeURIComponent(new URL(u).pathname)); if (!fs.existsSync(f)) return Promise.reject(new Error('no carga'));
    if (!/[\\/]main\.[^\\/]*\.js$/.test(f)) return Promise.resolve(fs.readFileSync(f));
    return Promise.resolve(Buffer.from(fs.readFileSync(f, 'utf8').replace(/(var|const|let) __webpack_module_cache__ = \{\};/, (x) => { puesta++; return x.replace('= {}', '= window.__mods = {}'); })));
  }
}
const LIBRETA = JSON.stringify({ contacts: [{ nexoId: 'nxaaaa1111', deviceUUID: 'nxaaaa1111', name: 'Ana' }, { nexoId: 'nxbbbb2222', deviceUUID: 'nxbbbb2222', name: 'Beto' }], removed: [] });

(async () => {
  const r = { prueba: 'abreligero' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const radio = new Radio(), nat = new NativePhone('A', 'CC:CC:CC:CC:CC:01', opts); radio.add(nat); nat.load(); nat.files.set('nexo_vault_contacts.json', LIBRETA);
  nat.slowLoads = { re: /^nexo_(?!vault_contacts)/, ms: 1500 }; // la lista sale bastante después de irse la pantalla de inicio (teléfono lento u ocupado): L4 no depende de la carga de la máquina
  const n = { partidor: 0, areas: 0, nombre: 0 }; let foto = null; // la cuenta en el momento en que la lista queda puesta (paso «lista» del arranque)
  const vc = new VirtualConsole(); let win;
  vc.on('log', (x) => { if (!foto && /^\[ARRANQUE\] lista: /.test(String(x))) foto = Object.assign({ mods: Object.keys(win.__mods || {}) }, n); });
  win = new JSDOM(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(w) {
      win = w; w.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(w); w.HTMLElement.prototype.scrollTo = function () {}; w.NEXO_NET_RELAYS = []; w.localStorage.setItem('nexo_welcome_done', '1');
      w.Capacitor = { Plugins: { NexoBLE: nat.plugin() } };
      const I = w.eval('Intl'), S = I.Segmenter; I.Segmenter = function (...a) { n.partidor++; return new S(...a); };
      const q = w.Document.prototype.querySelectorAll; w.Document.prototype.querySelectorAll = function (s) { if (/input, textarea, select, a\[href\], label$/.test(s)) n.areas++; return q.call(this, s); }; // applyHitAreas (press.js)
      const alto = Object.getOwnPropertyDescriptor(w.Element.prototype, 'scrollHeight'); Object.defineProperty(w.Element.prototype, 'scrollHeight', { configurable: true, get() { if (this.id === 'chat-contact-name') n.nombre++; return alto.get.call(this); } });
    } }).window;
  for (let i = 0; i < 1200 && !foto; i++) await sleep(50); // hasta que pase el hecho; el tope solo evita quedarse colgada
  ok('abre', !!foto && puesta === 1 && foto.mods.length > 300 && win.document.querySelectorAll('#main-contacts-list .ble-contact-row').length === 2, [!!foto, puesta, foto && foto.mods.length]);
  if (foto) {
    ok('L1_lector_qr_no_corre', !foto.mods.some((x) => /jsqr/i.test(x)));
    ok('L3_partidor_no_se_crea', foto.partidor === 0, foto.partidor);
    ok('L4_areas_despues_de_la_lista', foto.areas === 0, foto.areas);
    ok('L5_nombre_sin_chat_no_se_mide', foto.nombre === 0, foto.nombre);
    r.modulos = foto.mods.length; ok('L6_modulos', foto.mods.length <= MODULOS_MAX, foto.mods.length);
    for (let i = 0; i < 600 && !n.areas; i++) await sleep(50);
    ok('L4_areas_si_se_miden', n.areas > 0);
  }
  const js = fs.readdirSync(path.join(dist, 'js')).filter((f) => /\.js$/.test(f)), con = js.filter((f) => /jsQR/.test(f) || fs.readFileSync(path.join(dist, 'js', f), 'utf8').includes('jsqr/dist/jsQR.js"\n')); // el módulo, no quien lo pide
  ok('L2_lector_en_la_apk_aparte', js.some((f) => /^qr\./.test(f)), con);
  // C: corta() contra el partidor del sistema, sin atajo
  const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const ref = (s, k) => { if (s.length <= k) return s; const c = seg.segment(s.slice(0, k + 64)).containing(k); if (c && c.index > 0 && k - c.index < 64) return s.slice(0, c.index); const u = s.charCodeAt(k - 1); return s.slice(0, u >= 0xD800 && u <= 0xDBFF ? k - 1 : k).replace(/\u200d$/, ''); };
  const { corta } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(path.join(path.dirname(dist), 'src/ui/corta.js'), 'utf8')));
  const malos = []; let cortes = 0;
  ['hola a todos', 'uno\r\ndos\n\rtres', 'an\u0303o e\u0301l', '\u00a9\ufe0f\u00ae\u200d\u00a9 x', 'a\u00adb\u200db', 'ok \u{1F468}\u200d\u{1F469}\u200d\u{1F467} fin', '\u{1F1F2}\u{1F1FD}\u{1F1E8}\u{1F1F4}!', '\u{1F44D}\u{1F3FD}si', '\u0928\u092e\u0938\u094d\u0924\u0947 hi', '\u1100\u1161\u11a8 1\ufe0f\u20e3 #\u20e3', '\u0e19\u0e49\u0e33 a', '\u0600\u0031 b', 'x'.repeat(9) + '\u{1F600}'].forEach((s) => { for (let k = 0; k <= s.length + 1; k++) { cortes++; if (corta(s, k) !== ref(s, k)) malos.push([s, k]); } });
  ok('C_corta_igual', cortes > 100 && malos.length === 0, malos);
  r.resultado = fallos.length ? 'FALLA: ' + fallos.join(' | ') : 'OK';
  console.log('ABRELIGERO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
