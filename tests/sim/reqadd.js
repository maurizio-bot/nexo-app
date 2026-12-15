// Alta por ID (ronda 2779, src/net/net_link.js + src/ui/ble_links.js): agregar a alguien que NO está cerca, por internet,
// con su NEXO ID (te lo pasa por WhatsApp). No hay servidor donde "buscar" un ID: se le deja una SOLICITUD en un buzón de
// los relés derivado de su ID; él la acepta o la elimina (anti-spam). Al aceptar, se intercambian las claves y el canal
// seguro de pareja se enciende solo. La clave entra "sin verificar" (se compara el número de seguridad aparte).
// Comprueba: (1) A agrega a B por su ID, B ve la solicitud y acepta → los dos quedan de contacto por internet (con clave);
// (2) una solicitud de un desconocido (C) queda pendiente y, al eliminarla, no agrega nada. Nadie se agrega sin aceptar.
// Uso: node reqadd.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win, bi: win.bleInterface };
}
const contactsOf = (p) => (p.bi.getBLEContacts ? p.bi.getBLEContacts() : []);
const hasContact = (p, id) => contactsOf(p).find((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === id.toLowerCase());
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return true; await sleep(300); } return false; }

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
  const r = { build: path.basename(buildDir) };

  // Los tres están en internet (relés), sin conocerse de antes (sin Bluetooth). Deben conectarse para recibir solicitudes.
  r.en_internet = await waitFor(() => A.bi.net && A.bi.net.online() && B.bi.net.online() && C.bi.net.online(), 20000);

  // 1) A agrega a B por su NEXO ID (como si B se lo hubiera pasado por WhatsApp). B no es contacto de A todavía.
  // #dueño 04-11 (perfil 2b): A tiene datos de perfil (EXTRAS tel/correo); en la solicitud viajan ENMASCARADOS (los
  // completos van al aceptar). #dueño 06-11: el nombre ya NO se guarda acá (es el fijo del install); solo tel/correo.
  A.win.NEXO_setMyProfile({ phone: '+54 11 5555-7788', email: 'ana@correo.com' });
  let sent = false;
  try { await A.bi.addByNexoId(idB); sent = true; } catch (e) { logs.push('[A] addByNexoId: ' + (e && e.message)); }
  r.solicitud_enviada = sent;
  // B recibe la solicitud en su bandeja (no se agrega nada solo)
  r.B_ve_solicitud = await waitFor(() => B.bi.pendingRequests().some((x) => x.id === idA), 15000);
  r.B_no_agrego_solo = !hasContact(B, idA) || !r.B_ve_solicitud ? !hasContact(B, idA) : true;
  // (comprobación directa: antes de aceptar, B NO tiene a A de contacto)
  r.pendiente_sin_agregar = r.B_ve_solicitud && !hasContact(B, idA);
  // #dueño 04-11 (perfil 2b) + S8 (P-12, APROBADO + CONFIRMADO 14-12): por ID sin la llave de B la solicitud no va sellada (su clave
  // AES sale del ID: cualquiera la lee) → NO lleva tel./correo, ni enmascarados. Lo enmascarado viaja solo sellado (enlace/de cerca).
  const reqB = B.bi.pendingRequests().find((x) => x.id === idA) || {};
  r.B_ve_tel_enmascarado = !reqB.ph;
  r.B_ve_correo_enmascarado = !reqB.em;
  r.enmascarado_no_filtra = String(reqB.ph || '').indexOf('5555') < 0 && String(reqB.em || '').indexOf('correo.com') < 0;

  // 2) B acepta → agrega a A (con su clave) y le avisa a A. SEC-2 (#dueño 07-11): A ya NO agrega en silencio al recibir la
  //    aceptación; le llega a su BANDEJA marcada «aceptó» (acc:true) y debe CONFIRMARLA a conciencia (un impostor que forje
  //    una «acc» con su clave ya no se cuela sin que A lo vea; A debería comparar el número de seguridad al confirmar).
  if (r.B_ve_solicitud) { try { await B.bi.acceptRequest(idA); } catch (e) { logs.push('[B] accept: ' + (e && e.message)); } }
  r.B_agrego_a_A = await waitFor(() => { const c = hasContact(B, idA); return !!(c && c.publicKey && c.nt); }, 10000);
  r.A_ve_aceptacion = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idB && x.acc), 20000);
  r.A_no_agrego_en_silencio = !hasContact(A, idB); // SEC-2: antes de confirmar, A NO tiene a B (no hay alta silenciosa)
  if (r.A_ve_aceptacion) { try { await A.bi.acceptRequest(idB); } catch (e) { logs.push('[A] confirm: ' + (e && e.message)); } }
  r.A_agrego_a_B = await waitFor(() => { const c = hasContact(A, idB); return !!(c && c.publicKey && c.nt); }, 20000);
  // "Sin verificar": la clave llegó por internet, no en persona (no marcada como verificada)
  const cAB = hasContact(A, idB);
  r.sin_verificar = !!(cAB && cAB.publicKey && cAB.verified !== true && cAB.keyVerified !== true);
  // El canal seguro de pareja se enciende solo (se ven en línea por internet)
  r.se_conectan = await waitFor(() => A.bi.net.canReach(idB) && B.bi.net.canReach(idA), 40000);

  // #dueño 04-11 (perfil 2b/3): ya conectados, A comparte su perfil COMPLETO por el canal seguro E2E; B lo guarda y lo
  // vería en la ficha (⋮→Perfil). A diferencia de la solicitud (enmascarado), acá viaja el dato COMPLETO.
  A.win.__nexoSendProfileTo(idB);
  r.B_recibe_perfil = await waitFor(() => { const p = B.win.__nexoGetContactProfile(idA); return !!(p && p.phone); }, 15000);
  const profB = B.win.__nexoGetContactProfile(idA) || {};
  r.B_ve_tel_completo = !!(profB.phone && profB.phone.indexOf('5555') >= 0);   // el COMPLETO (no «•••••88»)
  r.B_ve_correo_completo = profB.email === 'ana@correo.com';

  // 3) Anti-spam: C (desconocido) manda una solicitud a A; queda pendiente; A la elimina y no se agrega nada
  try { await C.bi.addByNexoId(idA); } catch (e) { logs.push('[C] addByNexoId: ' + (e && e.message)); }
  r.A_ve_solicitud_C = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idC), 15000);
  r.C_no_agregado_solo = !hasContact(A, idC);
  if (r.A_ve_solicitud_C) A.bi.rejectRequest(idC);
  await sleep(500);
  r.rechazo_funciona = !A.bi.pendingRequests().some((x) => x.id === idC) && !hasContact(A, idC);

  const ok = r.en_internet && r.solicitud_enviada && r.B_ve_solicitud && r.pendiente_sin_agregar && r.B_agrego_a_A &&
    r.A_ve_aceptacion && r.A_no_agrego_en_silencio &&
    r.A_agrego_a_B && r.sin_verificar && r.se_conectan && r.A_ve_solicitud_C && r.C_no_agregado_solo && r.rechazo_funciona &&
    r.B_ve_tel_enmascarado && r.B_ve_correo_enmascarado && r.enmascarado_no_filtra &&
    r.B_recibe_perfil && r.B_ve_tel_completo && r.B_ve_correo_completo;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('REQADD ' + JSON.stringify(r));
  // S8: el CI muestra solo el final de los registros: los checks que fallan van al final para que se vean
  if (!ok) console.log(logs.slice(-50).join('\n') + '\nREQADD falla: ' + Object.keys(r).filter((k) => r[k] === false).join(', '));
  try { await r1.stop(); await r2.stop(); } catch (e) {}
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('REQADD {"resultado":"FALLO","error":"' + String(e && e.message) + '"}'); console.log(logs.slice(-40).join('\n')); process.exit(1); });
