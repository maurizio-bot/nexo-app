// D-12 (dueño 22-12): corregir el nombre UNA sola vez en los primeros 7 días. Dos teléfonos emparejados de verdad por Bluetooth (jsdom).
// Contraprueba (NEXOCHAT 5a3e93abb): FALLO (Perfil no ofrece corregir: «no se puede cambiar»).
//  1 Perfil dice los días que quedan y «Corregir mi nombre»; se corrige ahí; después ya no se puede (ni tras releer el archivo).
//  2 a B le cambia el nombre solo y le queda escrito en el chat el de antes y el de ahora.
//  3 un segundo cambio (app modificada) no entra; con el nombre que B le puso a mano, se queda el de B; pasado el plazo, tampoco entra.
//  4 quien eligió su nombre hace más de 7 días, o antes de esta versión (sin hora), no puede corregirlo.
// Uso: node nombrefix.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true };
const DIA = 86400000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChat(p) { click(p.win, p.win.document.querySelector('#main-contacts-list .ble-contact-row')); await sleep(500); }
async function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); await sleep(250); }
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(150); } return false; }


(async () => {
  const radio = new Radio();
  const now = Date.now();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  nA.files.set('nexo_display_name.json', JSON.stringify({ name: 'Jaun Pérez', locked: true, at: now - 2 * DIA }));
  nB.files.set('nexo_display_name.json', JSON.stringify({ name: 'Beto', locked: true }));
  const [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const r = { build: path.basename(buildDir) };

  // Emparejar por Bluetooth (como en cobro.js)
  A.win.bleInterface.togglePanel();
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  if (!add) { console.log('NOMBREFIX ' + JSON.stringify({ resultado: 'FAIL', error: 'no empareja' })); process.exit(0); }
  click(A.win, add); await sleep(2500);
  A.win.bleInterface.togglePanel();
  const idA = A.win.bleInterface.localNexoId.toLowerCase();
  


  const D = A.win.document, idB = B.win.bleInterface.localNexoId.toLowerCase();
  const enB = () => (B.win.vaultLoadContacts() || []).find((c) => String(c.nexoId).toLowerCase() === idA) || {};
  // el alta por cercanía pide aceptar en B
  await waitFor(() => { const b = B.win.document.querySelector('.nx-req-ok, [data-act="acc"], .req-ok'); if (b) click(B.win, b); return !!enB().name; }, 20000);
  r.B_lo_tiene_mal = enB().name === 'Jaun Pérez';
  // ---- 1
  A.win.dispatchEvent(new A.win.CustomEvent('nexo:ui:profile', {})); await sleep(200);
  const seen = D.getElementById('nexo-profile-seen'), fix = D.getElementById('nexo-name-fix');
  r.perfil_ofrece = !!fix && /5/.test(seen.textContent) && /Jaun Pérez/.test(seen.textContent);
  if (!fix) { r.perfil = seen && seen.textContent; r.resultado = 'FALLO'; console.log('NOMBREFIX ' + JSON.stringify(r)); process.exit(1); }
  click(A.win, fix); await sleep(100);
  const inp = D.getElementById('nexo-name-input'), ok = D.getElementById('nexo-name-ok');
  r.igual_no_deja = ok.disabled === true && inp.value === 'Jaun Pérez';
  inp.value = 'Juan Pérez'; inp.dispatchEvent(new A.win.Event('input', { bubbles: true }));
  click(A.win, ok); await sleep(300);
  r.A_corregido = A.win.bleInterface.localDeviceName === 'Juan Pérez' && JSON.parse(nA.files.get('nexo_display_name.json')).name === 'Juan Pérez';
  r.A_ya_no_puede = !D.getElementById('nexo-name-fix') && A.win.NEXO_nombreQueda() === 0 && /no se puede cambiar/.test(seen.textContent);
  // ---- 2
  r.B_cambia_solo = await waitFor(() => enB().name === 'Juan Pérez', 30000);
  const nota = async () => (await B.win.vaultLoadMessages(idA)).filter((m) => /Corrigió su nombre/.test(m.content || ''));
  r.B_nota = await waitFor(async () => { const l = await nota(); return l.length === 1 && /Jaun Pérez/.test(l[0].content) && /Juan Pérez/.test(l[0].content); }, 5000);
  // ---- 3: por el camino real de lo que llega, otra vez
  const manda = (n, a) => A.win.bleInterface.sendChatMessage ? A.win.NEXO_mandaNom(idB, a, n) : null;
  manda('Banco Central', 'Juan Pérez');
  const llego = await waitFor(() => logs.some((l) => /\[B\].*cambio de nombre no admitido/.test(l)), 30000);
  r.B_segundo_no = llego && enB().name === 'Juan Pérez' && (await nota()).length === 1;
  const adm = B.win.NEXO_nombreAdmite, act = { a: 'Ana', n: 'Anna', ts: now };
  r.regla_plazo = adm({ name: 'Ana', addedAt: now - 3 * DIA }, act, now) === true && adm({ name: 'Ana', addedAt: now - 38 * DIA }, act, now) === false && adm({ name: 'Ana' }, act, now) === false && adm({ name: 'Ana', addedAt: now - DIA, nomAt: 1 }, act, now) === false;
  // con el nombre que B le puso, se queda el de B, y nadie le hace decir «antes» el de otra persona; una cuenta recuperada recuerda que ya lo corrigió
  { const l = B.win.vaultLoadContacts(), c = l.find((x) => String(x.nexoId).toLowerCase() === idA); delete c.nomAt; c.name = 'Juan 2'; B.win.vaultSaveContacts(l);
    B.win.NEXO_nombreLlega(idA, { act: 'nom', a: 'Mamá', n: 'Juan', ts: now }); await sleep(500);
    const ult = (await nota()).pop(); r.mi_nombre_se_queda = enB().name === 'Juan 2' && enB().nomAt > 0 && !/Mamá/.test(ult.content) && /ahora «Juan»/.test(ult.content); }
  { const { pathToFileURL } = require('url'); const cd = await import(pathToFileURL(path.join(buildDir, 'src/fenix/cuenta_datos.js')).href);
    const v = cd.cuentaContactosRecuperados({ contacts: JSON.parse(JSON.stringify(cd.cuentaContactos([{ nexoId: idA, name: 'Juan', addedAt: now, nomAt: 5 }]))) }, now); r.recuperada_lo_recuerda = v[0].nomAt === 5; }
  // ---- 4: pasado el plazo o sin hora
  const queda = async (o, k) => { const n = new NativePhone(k, 'CC:CC:CC:CC:CC:0' + k.charCodeAt(0) % 10, opts); radio.add(n); n.load(); n.files.set('nexo_display_name.json', JSON.stringify(o)); const p = await boot(k, n); return p.win.NEXO_nombreQueda(); };
  const [viejo, sinHora, usado, vale] = await Promise.all([queda({ name: 'Ana', locked: true, at: now - 8 * DIA }, 'V'), queda({ name: 'Ana', locked: true }, 'S'), queda({ name: 'Ana', locked: true, at: now - DIA, fix: 1 }, 'U'), queda({ name: 'Ana', locked: true, at: now - DIA }, 'W')]);
  r.no_fuera_de_plazo = viejo === 0 && sinHora === 0 && usado === 0 && vale > 0;
  const malos = Object.keys(r).filter((k) => r[k] === false);
  r.resultado = malos.length ? 'FALLO' : 'OK'; if (malos.length) r.malos = malos;
  console.log('NOMBREFIX ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_nombrefix.txt'), logs.join('\n'));
  process.exit(malos.length ? 1 : 0);
})().catch((e) => { console.log('NOMBREFIX ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
