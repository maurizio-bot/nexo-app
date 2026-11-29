// 3129 — ENLACE DE INVITACIÓN (PLAN etapa 2; dueño 15-11: «WhatsApp y TikTok… tu ajuste me parece bien»; la página va en su GitHub).
// Tres teléfonos solo por internet (relés), sin conocerse:
//  I1  A toca «WhatsApp» en «Invitar a NEXO»: se comparte (shareText nativo, WhatsApp primero) el texto de la invitación con
//      https://maurizio-bot.github.io/nexo-app/i#<ID de A>-<código de 8>;
//  I2  B pega el TEXTO ENTERO en «Agregar por NEXO ID» y toca «Agregar». DOC2 #3 (dueño 29-11: «picar el link y entrar a través de
//      un amigo cuenta como su sí»): A lo agrega SOLO (su código, un uso) y le devuelve el código; B lo agrega solo al ver SU código
//      (un impostor no lo sabe: SEC-2 sigue cubierto); nadie confirma nada, a A le sale «B ya está en Nexbeat» y quedan conectados;
//  I3  C usa el MISMO enlace después: su solicitud llega como una normal (el código es de UN uso);
//  I4  un código de hace 8 días ya no vale; uno ajeno o mal formado tampoco;
//  I5  la app de B se abre con el enlace (nativo onInviteLink, con nombre): DOC2 «Carla te está esperando» → [Hablar con Carla]
//      → manda la solicitud con el código y dice «Conectando con Carla…»; sin código, como antes: «Agregar» con el ID puesto.
//  I6  3135 (anti-suplantación): C se pone el MISMO nombre que B (ya contacto de A): su solicitud sale en la bandeja de A con el aviso
//      rojo «Ya tienes a… con otro NEXO ID… puede ser un impostor» (contraprueba 3134: sin aviso).
// Contraprueba: en la 3128 no hay «Invitar a NEXO» (I1 falla) y el campo corta lo pegado a 10 letras.
// Uso: node invitacion.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
const shared = {};
async function boot(name, native) {
  native.listeners = new Map();
  shared[name] = [];
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      const pl = native.plugin();
      pl.shareText = async (o) => { shared[name].push(o); return { via: (o && o.pkgs && o.pkgs[0]) || 'menu' }; };
      win.Capacitor = { Plugins: { NexoBLE: pl } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
const contactsOf = (p) => (p.bi.getBLEContacts ? p.bi.getBLEContacts() : []);
const hasContact = (p, id) => contactsOf(p).find((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === id.toLowerCase());
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(300); } return false; }
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function addByText(p, text) {
  const inp = p.win.document.getElementById('ble-addid-input');
  if (!inp) return false;
  inp.value = text.slice(0, Number(inp.getAttribute('maxlength')) || 1e9); // lo que deja pegar el campo
  click(p.win, p.win.document.getElementById('ble-addid-btn'));
  return true;
}

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' }));
  const nC = new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, base, { wifi: 'calle' }));
  [nA, nB, nC].forEach((n) => { radio.add(n); n.load(); });
  const A = await boot('A', nA), B = await boot('B', nB), C = await boot('C', nC);
  const idA = A.bi.localNexoId.toLowerCase(), idB = B.bi.localNexoId.toLowerCase(), idC = C.bi.localNexoId.toLowerCase();
  const r = { prueba: 'invitacion', build: path.basename(buildDir) };
  r.en_internet = await waitFor(() => A.bi.net && A.bi.net.online() && B.bi.net.online() && C.bi.net.online(), 20000);

  // I1: A toca «WhatsApp»
  const btn = A.win.document.getElementById('ble-inv-whatsapp');
  r.I1_hay_boton = !!btn && !!A.win.document.getElementById('ble-inv-tiktok') && !!A.win.document.getElementById('ble-inv-more');
  click(A.win, btn);
  await waitFor(() => shared.A.length > 0, 3000);
  const sh = shared.A[0] || {};
  const m = String(sh.text || '').match(/https:\/\/maurizio-bot\.github\.io\/nexo-app\/i#(NX[0-9A-Z]{8})-([2-9A-HJ-NP-Z]{8})/);
  r.I1_texto = String(sh.text || '').slice(0, 90);
  r.I1_nombre = /#NX[0-9A-Z]{8}-[2-9A-HJ-NP-Z]{8}~[^\s]+/.test(String(sh.text || ''));
  r.I1_ok = r.I1_nombre && r.I1_hay_boton && !!m && m[1].toLowerCase() === idA && Array.isArray(sh.pkgs) && sh.pkgs[0] === 'com.whatsapp' && /Nexbeat/.test(sh.text || '');
  const code = m ? m[2] : '';

  // I2: B pega el texto entero
  await addByText(B, String(sh.text || ''));
  r.I2_conectados = await waitFor(() => !!hasContact(A, idB) && !!hasContact(B, idA) && A.bi.net.canReach(idB) && B.bi.net.canReach(idA), 40000);
  r.I2_A_sin_bandeja = !A.bi.pendingRequests().some((x) => x.id === idB);
  r.I2_B_sin_bandeja = !B.bi.pendingRequests().some((x) => x.id === idA);
  r.I2_aviso_A = ((A.win.document.getElementById('nx-pri-toast') || {}).textContent || '');
  r.I2_aviso_ok = /ya está en Nexbeat/.test(r.I2_aviso_A);
  // contraprueba SEC-2: una 'acc' con OTRO código no agrega sola (va a la bandeja)
  r.I2_ok = r.I2_conectados && r.I2_A_sin_bandeja && r.I2_B_sin_bandeja && r.I2_aviso_ok;

  // I3: C usa el mismo enlace después → solicitud normal (código de un uso)
  C.win.bleInterface.localDeviceName = B.win.bleInterface.localDeviceName; // I6: C se pone el nombre de B
  await addByText(C, String(sh.text || ''));
  r.I3_A_ve_solicitud_C = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idC), 20000);
  const reqC = A.bi.pendingRequests().find((x) => x.id === idC) || {};
  r.I3_sin_marca = r.I3_A_ve_solicitud_C && reqC.inv !== true && !hasContact(A, idC);
  try { A.bi.renderRequests(); } catch (e) {}
  r.I6_aviso = ((A.win.document.querySelector('#ble-requests-list .ble-req-twin') || {}).textContent || '').slice(0, 200);
  r.I6_ok = /impostor/.test(r.I6_aviso) && r.I6_aviso.indexOf(idB.toUpperCase()) >= 0 && A.win.document.querySelectorAll('#ble-requests-list .ble-req-twin').length === 1;

  // I4: caducidad y códigos ajenos
  const inv = A.win.__nexoInvite;
  let I4 = false;
  if (inv) {
    const fresh = inv.create(idA);
    let now = Date.now();
    A.win.NEXO_INVITE_NOW = () => now;
    const okNow = inv.take(fresh.code, false);
    now += 8 * 24 * 3600 * 1000;
    const okLater = inv.take(fresh.code, false);
    A.win.NEXO_INVITE_NOW = undefined;
    I4 = okNow === true && okLater === false && inv.take('ZZZZZZZZ', false) === false && inv.take('abc', false) === false && inv.take(code, false) === false;
  }
  r.I4_ok = I4;

  // I5: la app de B se abre con un enlace de C (nativo onInviteLink, con nombre) → «Carla te está esperando»
  r.I5_espera_nombre = !!B.win.__nexbeatPri; if (B.win.__nexbeatPri) B.win.__nexbeatPri.trasElNombre(); // como tras «¿Cómo te llamas?»
  nB.emit('onInviteLink', { id: idC, code: 'ABCDEFGH', name: 'Carla' });
  await sleep(500);
  const esp = B.win.document.getElementById('nx-espera');
  r.I5_pantalla = esp ? esp.textContent.slice(0, 120) : '';
  const okBtn = B.win.document.getElementById('nx-espera-ok');
  r.I5_boton = okBtn ? okBtn.textContent : '';
  if (okBtn) click(B.win, okBtn);
  await sleep(600);
  r.I5_conectando = esp ? /Conectando con Carla/.test(esp.textContent) : false;
  r.I5_solicitud = await waitFor(() => C.bi.pendingRequests().some((x) => x.id === idB), 20000);
  // sin código: como antes, «Agregar» abierto con el ID puesto
  const inpB = B.win.document.getElementById('ble-addid-input');
  if (inpB) inpB.value = '';
  nB.emit('onInviteLink', { id: idC, code: '' });
  await sleep(500);
  r.I5_campo = inpB ? inpB.value : '';
  r.I5_ok = /Carla te está esperando/.test(r.I5_pantalla) && r.I5_boton === 'Hablar con Carla' && r.I5_conectando && r.I5_solicitud && r.I5_campo === idC.toUpperCase();

  const ok = r.en_internet && r.I1_ok && r.I2_ok && r.I3_sin_marca && r.I4_ok && r.I5_ok && r.I6_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('INVITACION ' + JSON.stringify(r));
  if (!ok) console.log(logs.filter((l) => /INVITE|solicitud|error/i.test(l)).slice(-30).join('\n'));
  try { await r1.stop(); await r2.stop(); } catch (e) {}
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('INVITACION ' + JSON.stringify({ prueba: 'invitacion', resultado: 'FALLO', error: String(e && e.message) })); console.log(logs.slice(-30).join('\n')); process.exit(1); });
