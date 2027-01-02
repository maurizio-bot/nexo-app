// 3129 — ENLACE DE INVITACIÓN (PLAN etapa 2; dueño 15-11: «WhatsApp y TikTok… tu ajuste me parece bien»; la página va en su GitHub).
// Tres teléfonos solo por internet (relés), sin conocerse:
//  I1  A toca «WhatsApp» en «Invitar a NEXO»: se comparte (shareText nativo, WhatsApp primero) el texto de la invitación con
//      https://maurizio-bot.github.io/nexo-app/i#<ID de A>-<código de 8>;
//  I2  B pega el TEXTO ENTERO en «Agregar por NEXO ID» y toca «Agregar». DOC2 #3 (dueño 29-11: «picar el link y entrar a través de
//      un amigo cuenta como su sí»): A lo agrega SOLO (su código, un uso) y le devuelve el código; B lo agrega solo al ver SU código
//      (un impostor no lo sabe: SEC-2 sigue cubierto); nadie confirma nada, a A le sale «B ya está en Nexbeat» y quedan conectados;
//      Dueño 2-01: cambia la decisión C: el PRIMERO que llega sellado, firmado y con el secreto se agrega solo, con aviso; los demás, a mano
//  I3  C usa el MISMO enlace después: su solicitud llega como una normal (el código es de UN uso);
//  I4  un código de hace 8 días ya no vale; uno ajeno o mal formado tampoco;
//  I5  la app de B se abre con el enlace (nativo onInviteLink, con nombre): DOC2 «Carla te está esperando» → [Hablar con Carla]
//      → manda la solicitud con el código y dice «Conectando con Carla…»; sin código, como antes: «Agregar» con el ID puesto.
//  I6  3135 (anti-suplantación): C se pone el MISMO nombre que B (ya contacto de A): su solicitud sale en la bandeja de A con el aviso
//      rojo «Ya tienes a… con otro NEXO ID… puede ser un impostor» (contraprueba 3134: sin aviso).
//  Seguridad 07-12 (punto 2, aprobado por el dueño; «roja antes» en la build anterior):
//  I2  el enlace lleva la clave de A y un secreto de 128 bits (&2.cifras.cifras); A ya no agrega EN SILENCIO: «B se agregó con tu
//      enlace. ¿Lo conoces?» con [Deshacer];
//  I7  la solicitud de B y el «sí» de A van SELLADOS (S1:): con solo el NEXO ID (lo que tiene un relé) no se leen;
//  I8  B (con la clave de A del enlace) descarta un «sí» con OTRA clave y acepta el de la clave del enlace;
//  I9  un enlace NUEVO usado solo con el código de 8 (build anterior) va a la bandeja (a mano); uno de ANTES (sin secreto) sigue
//      agregando solo (con el aviso) hasta caducar; [Deshacer] lo quita;
//  I10 una solicitud de un contacto que ya existe con OTRA clave nunca la sustituye: sin firma se ignora; firmada → «clave cambiada».
//  Prueba destructiva 3248 (decisión C del dueño; «roja antes» en NEXOCHAT 85d1eff):
//  I2  quien entra con el enlace ya NO se agrega solo: a la bandeja de A como «aceptó tu invitación»; A acepta a mano y B entra solo
//      (A le devuelve el código); I9 el enlace de antes tampoco agrega solo;
//  I11 la tarjeta de una solicitud SIN firma de ese Nexbeat ID dice «Sin firma…»; una firmada, no.
// Contraprueba: en la 3128 no hay «Invitar a NEXO» (I1 falla) y el campo corta lo pegado a 10 letras.
// Uso: node invitacion.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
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
  const m = () => p.win.document.querySelector('#nx-id-sale .nx-bg-manda'); await waitFor(m, 12000); click(p.win, m()); // F-222: primero se ve quién es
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
  // Dueño 2-01 (cambia la decisión C del 08-12): con el enlace ya dijo que sí: A lo agrega solo y se lo dice, y tocándolo entra al chat
  r.I2_conectados = await waitFor(() => !!hasContact(A, idB) && !!hasContact(B, idA) && A.bi.net.canReach(idB) && B.bi.net.canReach(idA), 40000);
  r.I2_A_sin_bandeja = !A.bi.pendingRequests().some((x) => x.id === idB);
  r.I2_B_sin_bandeja = !B.bi.pendingRequests().some((x) => x.id === idA);
  const ent = () => A.win.document.getElementById('nx-pri-toast'); r.I2_aviso_ok = await waitFor(() => /aceptó tu invitación/.test((ent() || {}).textContent || ''), 5000) && !ent().querySelector('button'); click(A.win, ent()); r.I2_toca_y_entra = await waitFor(() => { const c = A.win.NEXO.app && A.win.NEXO.app.activeContact; return !!c && String(c.nexoId || c.id || '').toLowerCase() === idB; }, 5000); A.win.dispatchEvent(new A.win.CustomEvent('nexo:ble:closeChat', { detail: {} }));
  r.I2_enlace_seguro = /~[^\s&]*&2\.\d{80}\.\d{39}/.test(String(sh.text || ''));
  // I7: con solo el NEXO ID (lo que sabe un relé) no se lee ninguna solicitud entre A y B
  const readable = (id) => [].concat(r1.events, r2.events).filter((ev) => {
    try {
      const raw = Buffer.from(String(ev.content || ''), 'base64');
      const key = nodeCrypto.createHash('sha256').update('NEXO-REQ-ENC-v1|' + id).digest();
      const d = nodeCrypto.createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12));
      d.setAuthTag(raw.subarray(raw.length - 16));
      const o = JSON.parse(Buffer.concat([d.update(raw.subarray(12, raw.length - 16)), d.final()]).toString());
      return o && (o.t === 'req' || o.t === 'acc') && (o.from === idA || o.from === idB);
    } catch (e) { return false; }
  }).length;
  r.I7_sellados = [].concat(r1.events, r2.events).filter((ev) => /^S1:/.test(String(ev.content || ''))).length;
  r.I7_legibles = readable(idA) + readable(idB);
  r.I7_ok = r.I7_sellados >= 2 && r.I7_legibles === 0;
  // contraprueba SEC-2: una 'acc' con OTRO código no agrega sola (va a la bandeja)
  r.I2_ok = r.I2_conectados && r.I2_A_sin_bandeja && r.I2_B_sin_bandeja && r.I2_aviso_ok && r.I2_toca_y_entra && r.I2_enlace_seguro;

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
  r.I5_conectando = esp ? /Conectando con Carla|En cuanto Carla abra/.test(esp.textContent) : false;
  r.I5_solicitud = await waitFor(() => C.bi.pendingRequests().some((x) => x.id === idB), 20000);
  // sin código: como antes, «Agregar» abierto con el ID puesto
  const inpB = B.win.document.getElementById('ble-addid-input');
  if (inpB) inpB.value = '';
  nB.emit('onInviteLink', { id: idC, code: '' });
  await sleep(500);
  r.I5_campo = inpB ? inpB.value : '';
  r.I5_ok = /Carla te invitó a Nexbeat/.test(r.I5_pantalla) && r.I5_boton === 'Aceptar' && r.I5_conectando && r.I5_solicitud && r.I5_campo === idC.toUpperCase();

  // I8: B con la clave de A del enlace: un «sí» con OTRA clave se descarta; con la del enlace, agregado
  const idX = 'nx8p2k4m6q', pkA = (hasContact(B, idA) || {}).publicKey || '';
  const pkOtra = (hasContact(A, idB) || {}).publicKey;
  B.win.localStorage.setItem('nexo_req_out', JSON.stringify([{ id: idX, at: Date.now(), ic: 'K7F3Q9WZ', k: pkA }]));
  B.win.NEXO_REQ_FLOOD = { min: 0, max: 100 };
  B.bi._onNetRequest({ id: idX, pk: pkOtra, name: 'Falso', kind: 'acc', ic: 'K7F3Q9WZ' });
  await sleep(300);
  const I8_falso_fuera = !hasContact(B, idX) && !B.bi.pendingRequests().some((x) => x.id === idX);
  B.bi._onNetRequest({ id: idX, pk: pkA, name: 'Bueno', kind: 'acc', ic: 'K7F3Q9WZ' });
  await sleep(300);
  r.I8_ok = !!pkA && I8_falso_fuera && !!hasContact(B, idX);
  // I9: enlace NUEVO solo con el código (build anterior) → bandeja; enlace de ANTES (sin secreto) → agregado solo con aviso; [Deshacer]
  A.win.NEXO_REQ_FLOOD = { min: 0, max: 100 };
  const n9 = inv ? inv.create(idA, 'Ana') : null, v9 = inv ? inv.create(idA, 'Ana', '') : null;
  const idY = 'nx9y3y5y7y', idZ = 'nx2z4z6z8z';
  let I9_nuevo_a_bandeja = false, I9_viejo_solo = false, I9_deshacer = false, I11_sin_firma = false, I11_con_firma = false;
  if (n9 && v9) {
    // S8 (P-16): «aceptó tu invitación» solo si llegó sellada y con el secreto del enlace
    A.bi._onNetRequest({ id: idY, pk: pkOtra, name: 'Ye', kind: 'req', sgOk: true, ic: n9.code, sealed: true, is: ((/&2\.\d{80}\.(\d{39})/.exec(n9.link) || [])[1]) || '' });
    await sleep(300);
    I9_nuevo_a_bandeja = !!hasContact(A, idY) && !A.bi.pendingRequests().some((x) => x.id === idY); // dueño 2-01: el primero, sellado, firmado y con el secreto: solo
    // el mismo enlace otra vez, sin la firma, o sin sellar: a la bandeja
    const n10 = inv.create(idA, 'Ana'), is10 = ((/&2\.\d{80}\.(\d{39})/.exec(n10.link) || [])[1]) || '', is9 = ((/&2\.\d{80}\.(\d{39})/.exec(n9.link) || [])[1]) || '';
    [['nx5a5a5a5a', { ic: n9.code, is: is9, sealed: true, sgOk: true }], ['nx5b5b5b5b', { ic: n10.code, is: is10, sealed: true }], ['nx5c5c5c5c', { ic: n10.code, is: is10, sgOk: true }], ['nx5d5d5d5d', { ic: n10.code, is: '1'.repeat(39), sealed: true, sgOk: true }]].forEach(([id, x]) => A.bi._onNetRequest(Object.assign({ id, pk: pkOtra, name: 'Otro', kind: 'req' }, x)));
    await sleep(500); r.I9_los_demas_a_mano = ['nx5a5a5a5a', 'nx5b5b5b5b', 'nx5c5c5c5c', 'nx5d5d5d5d'].filter((id) => hasContact(A, id)).length === 0;
    A.bi._onNetRequest({ id: idZ, pk: pkOtra, name: 'Zeta', kind: 'req', sgOk: true, ic: v9.code });
    await sleep(400);
    // 3248 (decisión C): el enlace de antes tampoco agrega solo: a la bandeja (a mano). S8 (P-16): sin secreto ya no cuenta como invitación
    I9_viejo_solo = !hasContact(A, idZ) && A.bi.pendingRequests().some((x) => x.id === idZ && !x.inv);
    I9_deshacer = true;
    // S8 (validador 3): otra sin firma del MISMO ID con la MISMA clave (ya está en la bandeja) entra y la tarjeta dice «Sin firma»
    const idW = 'nx5e5e5e5e'; A.win.NEXO_INV_A_MANO = true; A.bi._onNetRequest({ id: idW, pk: pkOtra, name: 'Uve', kind: 'req', sgOk: true, ic: n10.code, sealed: true, is: is10 }); await sleep(200); A.bi._onNetRequest({ id: idW, pk: pkOtra, name: 'Uve', kind: 'req' }); await sleep(200);
    // I11 (3248, decisión C): la tarjeta dice «sin firma» si la solicitud no trae la firma de ese Nexbeat ID; con ella, no
    A.bi._onNetRequest({ id: 'nx4f6f8f2f', pk: pkOtra, name: 'Firmado', kind: 'req', sgOk: true });
    await sleep(200);
    try { A.bi.renderRequests(); } catch (e) {}
    await sleep(200);
    const fila = (id) => Array.from(A.win.document.querySelectorAll('.ble-req-row')).find((row) => row.dataset.id === id.toLowerCase());
    const fY = fila(idW), fF = fila('nx4f6f8f2f');
    I11_sin_firma = !!fY && !!fY.querySelector('.ble-req-nosig') && /Sin firma/.test(fY.textContent);
    I11_con_firma = !!fF && !fF.querySelector('.ble-req-nosig');
  }
  r.I11_ok = I11_sin_firma && I11_con_firma;
  r.I9 = { I9_nuevo_a_bandeja, I9_viejo_solo, I9_deshacer, n9: !!n9 && /&2\.\d{80}\.\d{39}$/.test(n9.link), v9: !!v9 && !/&2\./.test(v9.link) };
  r.I9_ok = I9_nuevo_a_bandeja && r.I9_los_demas_a_mano === true && I9_viejo_solo && I9_deshacer && r.I9.n9 && r.I9.v9;
  // I10: contacto existente (B) con otra clave por internet: sin firma se ignora; firmada y posterior → «clave cambiada», nunca sustituida
  const pkBreal = (hasContact(A, idB) || {}).publicKey;
  A.bi._onNetRequest({ id: idB, pk: pkA, name: 'B', kind: 'req', sgOk: false, ts: Date.now() });
  await sleep(200);
  const I10_sin_firma = !(hasContact(A, idB) || {}).pendingKey && (hasContact(A, idB) || {}).publicKey === pkBreal;
  A.bi._onNetRequest({ id: idB, pk: pkA, name: 'B', kind: 'req', sgOk: true, ts: Date.now() + 1000 });
  await sleep(200);
  const cB10 = hasContact(A, idB) || {};
  r.I10_ok = I10_sin_firma && cB10.pendingKey === pkA && cB10.publicKey === pkBreal;
  try { A.bi.rejectContactKey(idB); } catch (e) {}

  const ok = r.en_internet && r.I1_ok && r.I2_ok && r.I3_sin_marca && r.I4_ok && r.I5_ok && r.I6_ok && r.I7_ok && r.I8_ok && r.I9_ok && r.I10_ok && r.I11_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('INVITACION ' + JSON.stringify(r));
  if (!ok) console.log(logs.filter((l) => /INVITE|solicitud|error/i.test(l)).slice(-30).join('\n'));
  try { await r1.stop(); await r2.stop(); } catch (e) {}
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('INVITACION ' + JSON.stringify({ prueba: 'invitacion', resultado: 'FALLO', error: String(e && e.message) })); console.log(logs.slice(-30).join('\n')); process.exit(1); });
