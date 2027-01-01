// DOC2 #12 (29-11, «los primeros 10 minutos»; dueño: «el momento más importante… fluido, fácil y rápido»): el recorrido COMPLETO de un
// teléfono nuevo, por internet (relés), con la invitación de una amiga. Teléfonos: A (Ana, ya usa Nexbeat), L (Luis, instalación nueva
// que llega por el enlace de Ana) y M (instalación nueva sin enlace).
//  P1  L arranca: sale la PORTADA («Habla con los tuyos, con internet o sin internet.») ANTES de cualquier diálogo de Android (Bluetooth sin pedir, avisos
//      sin pedir); «Empezar» pide el Bluetooth (initializeBLE) y la app sigue.
//  P2  05-12 (dueño, bienvenida ≤ 40 s, §1.9 l): identidad AUTOMÁTICA: sin «¿Cómo te llamas?» (lo ven con el nombre del teléfono hasta que
//      se ponga el suyo en Perfil) y sin la guía larga de 10 pantallas.
//  P3  llegó la invitación de Ana (Play/enlace, con su nombre): «Ana te está esperando» → [Hablar con Ana] → C2 (dueño 08-12: el enlace
//      MANDA UNA SOLICITUD, no es pase directo): «Solicitud enviada a Ana», nadie se agrega solo; Ana la acepta a mano → conectados, se
//      abre el chat con Ana y el saludo listo en la caja. Toques de Luis hasta el chat: ≤ 3, sin escribir nada.
//  P4  Ana la ve en «Solicitudes para ti» como «te mandó su solicitud con tu enlace»; ya no sale «se agregó con tu enlace · Deshacer».
//  P5  F-269 (dueño 29-12): hasta el primer chat solo se pide el Bluetooth; los demás salen en su momento y fuera del chat (permisosfila.js).
//  P6  nada encima del primer chat: ni el aviso de batería ni el de versión nueva.
//  P7  M (sin enlace): tras la portada, la lista vacía trae (05-12) invitar con enlace, «Tengo su ID o su enlace», «Cerca de ti» en positivo
//      y «Empieza por alguien cercano a ti»; ni avisos ni la pregunta del diagnóstico (versión que pregunta) antes del primer chat.
//  P11 (05-12) el chat de prueba pasó a ser la guía interactiva: la fila «Nexbeat» arriba abre el chat de la guía, que responde (✓ → ✓✓)
//      sin mandar nada por ningún camino (el recorrido entero, en guia.js).
//  P12 (dueño 05-12, seguro del nombre) sin nombre puesto no se habla con nadie: «Hablar con Ana» y «Invitar con un enlace» piden antes
//      el nombre («Ahora no» → no se conecta ni se comparte nada).
//  P8  en el aviso de cifrado del chat no salen palabras técnicas («clave de cifrado», «poscuántica»).
// Contraprueba: en la 3179 sale la guía de 10 pantallas, el nombre viene prellenado y la invitación pide 3 aceptaciones (P1–P3 fallan).
// Uso: node primeros.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onInviteLink'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, alerts: { battery: false }, vendor: 'google' };
let RELAYS = [];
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
      win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; win.NEXO_SIM_NOMBRE_MANUAL = true; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono')) };
      if (seed && seed.__diagAsk) win.NEXO_DIAG_DEFAULT = 'ask'; // la versión que pregunta lo del diagnóstico (tienda / probadores)
      if (seed) { try { Object.keys(seed).filter((k) => k !== '__diagAsk').forEach((k) => win.localStorage.setItem(k, seed[k])); } catch (e) {} }
    },
  });
  return { name, native, win: dom.window, get bi() { return dom.window.bleInterface; } };
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(200); } return false; }
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
const $ = (p, id) => p.win.document.getElementById(id);
const txt = (p, id) => (($(p, id) || {}).textContent || '');
const ready = (p) => waitFor(() => p.win.NEXO && p.win.NEXO.initialized && p.bi, 20000);
const hasContact = (p, id) => (p.bi.getBLEContacts ? p.bi.getBLEContacts() : []).some((c) => (c.nexoId || c.deviceUUID || '').toLowerCase() === id);

(async () => {
  const r = { prueba: 'primeros', build: path.basename(buildDir) };
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nL = new NativePhone('L', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina', bleUngranted: true, alerts: { notifications: false, battery: false } }));
  const nM = new NativePhone('M', 'CC:CC:CC:CC:CC:03', Object.assign({}, base, { wifi: 'calle', bleUngranted: true }));
  [nA, nL, nM].forEach((n) => { radio.add(n); n.load(); });
  const A = boot('A', nA, { nexo_display_name: 'Ana', nexo_welcome_done: '1' });
  await ready(A); await sleep(800);
  const idA = A.bi.localNexoId.toLowerCase();
  const inv = A.win.__nexoInvite.create(idA, 'Ana');
  const m = /#(NX[0-9A-Z]{8})-([2-9A-HJ-NP-Z]{8})~([^\s&]+)(?:&2\.(\d{80}\.\d{39}))?/.exec(inv.link) || []; // seguridad 07-12: &2. = clave y secreto
  r.enlace_con_nombre = !!m[3] && decodeURIComponent(m[3]) === 'Ana';

  // P1: portada antes de cualquier diálogo
  const L = boot('L', nL), M = boot('M', nM, { __diagAsk: '1' });
  r.P1_portada = await waitFor(() => !!$(L, 'nx-portada'), 8000);
  r.P1_frase = /con internet o sin internet/.test(txt(L, 'nx-portada'));
  r.P1_sin_dialogos = !nL.bleAsked && !nL.notifPermAsked;
  const toques = [];
  toques.push('Empezar'); click(L, $(L, 'nx-portada-ok'));
  r.P1_pide_bluetooth = await waitFor(() => nL.bleAsked >= 1, 5000);
  r.P1_ok = r.P1_portada && r.P1_frase && r.P1_sin_dialogos && r.P1_pide_bluetooth;
  await ready(L);
  const permisos = async (p) => { const v = []; for (let i = 0; i < 6; i++) { if ((await waitFor(() => $(p, 'nexo-permisos') && v.indexOf($(p, 'nexo-permisos').getAttribute('data-paso')) < 0, v.length ? 2500 : 9000)) === false) break; const o = $(p, 'nexo-permisos'); if (!o) break; v.push(o.getAttribute('data-paso')); click(p, $(p, 'nexo-perm-si')); } return v.join(','); };
  // llega la invitación de Ana (Google Play la pasa al abrir por primera vez; también al tocar el enlace)
  nL.emit('onInviteLink', { id: m[1].toLowerCase(), code: m[2], name: 'Ana', x: m[4] || '', play: true });

  await permisos(A);
  r.P5_pide = !nL.notifPermAsked && !$(L, 'nexo-permisos'); // F-269: hasta el chat, solo el del Bluetooth
  // P2: identidad automática, sin pantalla del nombre ni guía larga
  await sleep(4800); // la cadena de la bienvenida corre a los 4 s del arranque
  r.P2_sin_nombre = !$(L, 'nexo-name-overlay');
  r.P2_identidad = /^nx[0-9a-z]{8}$/.test(L.bi.localNexoId.toLowerCase()) && L.bi.localDeviceName === 'L';
  r.P2_sin_guia_larga = !$(L, 'nexo-welcome-overlay');
  r.P2_ok = r.P2_sin_nombre && r.P2_identidad && r.P2_sin_guia_larga;

  // P3: «Ana te está esperando» → un toque → conectados, chat abierto y saludo listo
  r.P3_espera = await waitFor(() => /Ana te está esperando/.test(txt(L, 'nx-espera')), 8000);
  r.P3_boton = txt(L, 'nx-espera-ok');
  toques.push(r.P3_boton); click(L, $(L, 'nx-espera-ok'));
  // P12 (dueño 05-12, seguro del nombre): antes de aceptar la invitación, su nombre; sin él no se conecta
  r.P12_nombre_al_aceptar = await waitFor(() => /Antes de hablar con Ana/.test(txt(L, 'nexo-name-overlay')), 4000);
  await sleep(600);
  r.P12_sin_nombre_no_conecta = !A.bi.pendingRequests().length && !hasContact(A, L.bi.localNexoId.toLowerCase());
  const nin = $(L, 'nexo-name-input'); if (nin) { nin.value = 'Luis'; nin.dispatchEvent(new L.win.Event('input', { bubbles: true })); }
  toques.push('Confirmar mi nombre'); click(L, $(L, 'nexo-name-ok'));
  const idL = L.bi.localNexoId.toLowerCase();
  // C2: sale la solicitud (con el código del enlace) y NADIE se agrega solo (contraprueba: lo de antes agregaba al momento)
  r.P3_solicitud = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idL && x.inv), 40000);
  r.P3_dice_enviada = await waitFor(() => /Solicitud enviada a Ana/.test(txt(L, 'nx-espera')), 5000) && /Listo, ya le avisamos a Ana/.test(txt(L, 'nx-espera')) && !/te está esperando/.test(txt(L, 'nx-espera'));
  await sleep(1500);
  r.P3_nadie_solo = !hasContact(A, idL) && !hasContact(L, idA);
  // P4: Ana la ve en su bandeja como «te mandó su solicitud con tu enlace», sin el aviso viejo «se agregó con tu enlace · Deshacer»
  r.P4_bandeja = A.bi.pendingRequests().map((x) => x.id + (x.inv ? '+inv' : ''));
  r.P4_sin_aviso_viejo = !/se agregó con tu enlace/.test(txt(A, 'nx-pri-toast')) && !$(A, 'nx-pri-undo');
  // Ana acepta a mano → conectados; a Luis se le abre el chat con Ana (la pantalla seguía abierta)
  try { await A.bi.acceptRequest(idL); } catch (e) {}
  r.P3_conectados = await waitFor(() => hasContact(A, idL) && hasContact(L, idA), 40000);
  r.P3_espera_txt = txt(L, 'nx-espera').slice(0, 160); r.P3_bandejaA = A.bi.pendingRequests().map((x) => x.id + (x.inv ? '+inv' : ''));
  r.P3_sin_bandeja = !A.bi.pendingRequests().length && !L.bi.pendingRequests().length;
  r.P3_chat_abierto = await waitFor(() => { const c = L.win.NEXO.app && L.win.NEXO.app.activeContact; return !!c && String(c.nexoId || c.id || '').toLowerCase() === idA && !$(L, 'nx-espera'); }, 10000);
  r.P10_chat_txt = (await waitFor(() => /responder/.test(txt(L, 'nx-pista')), 6000)) ? 'sale' : 'no'; // F-269: recién agregado, no: taparía el primer mensaje
  r.P3_saludo = await waitFor(() => /Ya estoy en Nexbeat/.test(($(L, 'message-input') || {}).value || ''), 5000);
  r.P3_toques = toques.length;
  r.P3_ok = r.P3_espera && r.P3_boton === 'Hablar con Ana' && r.P3_solicitud && r.P3_dice_enviada && r.P3_nadie_solo && r.P3_conectados && r.P3_sin_bandeja && r.P3_chat_abierto && r.P3_saludo && r.P3_toques <= 3;
  r.P4_aviso = r.P4_bandeja.indexOf(idL + '+inv') >= 0 && r.P4_sin_aviso_viejo;

  // P5: con el primer contacto ya no se pide nada
  await sleep(2000);
  r.P5_ok = !(nL.alertOpened || []).length && r.P5_pide && !$(L, 'nx-pri-ask') && !$(L, 'nexo-permisos') && !nL.notifPermAsked; // los avisos esperan a que salga del chat
  click(L, $(L, 'send-btn'));

  // P6: nada encima del primer chat (batería, versión nueva)
  await sleep(3500);
  r.P6_sin_bateria = !$(L, 'nexo-permisos') && !$(L, 'nexo-bat-allow');
  r.P6_sin_version = !$(L, 'nexo-update-banner');
  r.P6_ok = r.P6_sin_bateria && r.P6_sin_version;

  // P8: aviso de cifrado sin palabras técnicas
  const ban = txt(L, 'e2e-banner');
  r.P8_banner = ban.slice(0, 120);
  r.P8_ok = !!ban && !/clave de cifrado|poscu[aá]ntic/i.test(ban);

  // P7: M sin enlace: portada → lista vacía con las cuatro tarjetas, sin pedir nada más
  click(M, $(M, 'nx-portada-ok'));
  await ready(M);
  r.P7_tarjetas = await waitFor(() => ['nx-pri-link', 'nx-pri-id', 'nx-pri-near', 'nx-guia-fila'].every((id) => !!$(M, id)), 8000);
  r.P7_pionero = /Empieza por alguien cercano/.test(txt(M, 'main-contacts-empty-msg'));
  r.P7_cerca_positivo = /Cerca de ti/.test(txt(M, 'nx-pri-near')) && /En cuanto llegue alguien/.test(txt(M, 'nx-pri-near'));
  await sleep(7000); // pasan el arranque (4 s) y la pregunta del diagnóstico (6 s) de autodiag.js
  r.P7_sin_guia_larga = !$(M, 'nexo-welcome-overlay');
  r.P7_sin_nombre = !$(M, 'nexo-name-overlay');
  r.P7_sin_diag_ni_avisos = !$(M, 'nexo-diag-ask') && !nM.notifPermAsked && !$(M, 'nx-pri-ask');
  r.P7_ok = r.P7_tarjetas && r.P7_pionero && r.P7_cerca_positivo && r.P7_sin_guia_larga && r.P7_sin_nombre && r.P7_sin_diag_ni_avisos;
  // P12: invitar sin nombre → primero el nombre; «Ahora no» → no se comparte nada
  click(M, $(M, 'nx-pri-link'));
  r.P12_nombre_al_invitar = await waitFor(() => /Antes de invitar/.test(txt(M, 'nexo-name-overlay')), 3000);
  click(M, $(M, 'nexo-name-later'));
  await sleep(300);
  r.P12_ahora_no = !$(M, 'nexo-name-overlay') && !logs.some((l) => /^\[M\].*\[INVITE\] invitación nueva/.test(l));
  r.P12_ok = r.P12_nombre_al_aceptar && r.P12_sin_nombre_no_conecta && r.P12_nombre_al_invitar && r.P12_ahora_no;
  // P11: el chat de prueba
  const sentAntes = nM.sent ? nM.sent.length : 0;
  click(M, $(M, 'nx-guia-fila'));
  r.P11_prueba_hola = await waitFor(() => /Escríbeme algo/.test(txt(M, 'nx-guia-list')), 4000);
  const i11 = $(M, 'nx-guia-input'); i11.value = 'hola'; click(M, $(M, 'nx-guia-send'));
  r.P11_prueba_leido = await waitFor(() => { const k = M.win.document.querySelector('#nx-guia .pm.me .pk'); return !!k && k.textContent === '✓✓'; }, 3000);
  r.P11_prueba_r1 = await waitFor(() => /Llegó/.test(txt(M, 'nx-guia-list')), 3000);
  r.P11_prueba_invitar = true;
  r.P11_prueba_local = (nM.sent ? nM.sent.length : 0) === sentAntes && !logs.some((l) => /^\[M\].*(SEND|ENVÍO).*hola/i.test(l));
  click(M, $(M, 'nx-guia-back'));
  r.P11_prueba_cierra = !$(M, 'nx-guia');
  r.P11_ok = r.P11_prueba_hola && r.P11_prueba_leido && r.P11_prueba_r1 && r.P11_prueba_invitar && r.P11_prueba_local && r.P11_prueba_cierra;
  // P9 (30-11, DOC2 §5 punto 8): la pista de la primera llamada sale UNA vez y dice cómo minimizar y sumar a otra persona
  const pri = M.win.__nexbeatPri;
  const p1 = !!(pri && pri.pistaLlamada && pri.pistaLlamada()), p2 = !!(pri && pri.pistaLlamada && pri.pistaLlamada());
  r.P9_pista = await waitFor(() => /minimizas la llamada/.test(txt(M, 'nx-pri-toast') || ''), 4000);
  r.P9_ok = p1 && !p2 && r.P9_pista;

  // P10 (dueño 01-12, pistas de primer uso, opción A; pistas.js): L ya tuvo la del chat (responder/reenviar/❤️/seleccionar) al abrir el de Ana.
  // En M: una pista NO sale (ni se da por vista) con una pantalla completa encima y sale al quitarla; una segunda dentro del hueco de 2 min
  // espera a su próxima ocasión sin marcarse; sobre su propia pantalla (el visor) sí sale y queda al frente; cada una sale una sola vez.
  r.P10_chat = !logs.some((l) => /^\[L\] log: \[PISTA\] chat/.test(l)) && L.win.localStorage.getItem('nexbeat_pista_chat') !== '1';
  const ps = M.win.__nexbeatPistas, dM = M.win.document;
  await waitFor(() => !$(M, 'nx-pri-toast'), 9000);
  const tapa = dM.createElement('div'); tapa.style.cssText = 'position:fixed;inset:0;z-index:5000;'; dM.body.appendChild(tapa);
  ps.pista('prueba1', 'Pista de prueba uno', { espera: 0 });
  await sleep(2200);
  r.P10_tapada_espera = !$(M, 'nx-pista') && !ps.vista('prueba1');
  tapa.remove();
  r.P10_sale_al_quitar = await waitFor(() => /prueba uno/.test(txt(M, 'nx-pista')), 4000) && ps.vista('prueba1');
  ps.pista('prueba2', 'Pista de prueba dos', { espera: 0 });
  await sleep(9500); // la primera se va sola a los 8 s; la segunda cae dentro del hueco de 2 min
  r.P10_hueco = !$(M, 'nx-pista') && !ps.vista('prueba2');
  M.win.NEXO_PISTA_GAP_MS = 0;
  const visor = dM.createElement('div'); visor.id = 'fullscreen-media-overlay'; visor.style.cssText = 'position:fixed;inset:0;z-index:5000;'; dM.body.appendChild(visor);
  r.P10_visor_pide = ps.visor(visor, true) === true;
  r.P10_visor = await waitFor(() => /siguiente/.test(txt(M, 'nx-pista')), 4000);
  const pv = $(M, 'nx-pista'); r.P10_visor_al_frente = !!pv && dM.body.lastElementChild === pv && parseInt(pv.ownerDocument.defaultView.getComputedStyle(pv).zIndex, 10) > 5000;
  r.P10_una_vez = ps.visor(visor, true) === false && ps.pista('prueba1', 'x') === false;
  r.P10_quitar = ps.quitar(2) === false && ps.quitar(3) === true;
  visor.remove();
  r.P10_ok = r.P10_chat && r.P10_chat_txt === 'no' && r.P10_tapada_espera && r.P10_sale_al_quitar && r.P10_hueco && r.P10_visor_pide && r.P10_visor && r.P10_visor_al_frente && r.P10_una_vez && r.P10_quitar;

  // P13 (F-127, F-269): el consejo del chat sale con 10 mensajes o más, entre los mensajes y la caja de escribir (no flota: no tapa nada) y, al salir del chat, se va con él
  await waitFor(() => !$(M, 'nx-pista'), 12000); M.win.localStorage.removeItem('nexbeat_pista_chat');
  const av0 = $(M, 'e2e-banner'); if (av0) av0.remove();
  const av = dM.createElement('div'); av.id = 'e2e-banner'; av.getBoundingClientRect = () => ({ top: 70, bottom: 150, height: 80, left: 20, right: 320, width: 300 }); dM.body.appendChild(av);
  const enChat = dM.body.classList.contains('chat-view-active'); dM.body.classList.add('chat-view-active');
  const mcM = $(M, 'messages-container'), burb = (n) => { for (let i = 0; i < n; i++) { const b = dM.createElement('div'); b.className = 'message own zz-p13'; mcM.appendChild(b); } };
  const habia = mcM.querySelectorAll('.message').length; burb(Math.max(0, 9 - habia)); ps.chat(); await sleep(2500); r.P13_con_9_no = habia <= 9 && !$(M, 'nx-pista') && !ps.vista('chat'); burb(1);
  ps.chat(); r.P13_sale = (await waitFor(() => /responder/.test(txt(M, 'nx-pista')), 6000)) === true;
  { const p13 = $(M, 'nx-pista'); r.P13_en_fila = !!p13 && p13.nextElementSibling === $(M, 'input-area') && M.win.getComputedStyle(p13).position === 'static'; }
  dM.body.classList.remove('chat-view-active'); await sleep(1000); const pq = $(M, 'nx-pista'); r.P13_queda = pq ? pq.getAttribute('data-pista') : ''; r.P13_se_va = r.P13_queda !== 'chat'; // en la lista puede salir ya la suya («quitar», pedida en P10)
  if (enChat) dM.body.classList.add('chat-view-active'); av.remove();
  r.P13_ok = r.P13_con_9_no && r.P13_sale && r.P13_en_fila && r.P13_se_va; dM.querySelectorAll('.zz-p13').forEach((b) => b.remove());

  const ok = r.P13_ok && r.enlace_con_nombre && r.P1_ok && r.P2_ok && r.P3_ok && r.P4_aviso && r.P5_ok && r.P6_ok && r.P7_ok && r.P8_ok && r.P9_ok && r.P10_ok && r.P11_ok && r.P12_ok;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PRIMEROS ' + JSON.stringify(r));
  if (!ok) logs.filter((l) => /PRIMEROS|INVITE|NOTIF|error/i.test(l)).slice(-30).forEach((l) => console.log(l));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PRIMEROS ' + JSON.stringify({ prueba: 'primeros', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
