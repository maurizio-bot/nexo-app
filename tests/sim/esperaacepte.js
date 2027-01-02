
// F-94 + F-95 (dueño 23-12, recorrido en simulador): lo que ve quien acaba de instalar y espera a que lo acepten.
//  L1  la solicitud enviada SE VE en la lista («Ana · esperando que acepte») y ya no dice «Empieza por alguien cercano» como si no hubiera nada
//  L2  Ana acepta con la pantalla de espera ya cerrada: la fila se quita, y al abrir su chat sale el saludo sugerido (una sola vez)
//  C1  F-176: a los 3 días la solicitud caduca en los dos lados: quien la recibió ya no la ve y a quien la mandó la fila se lo dice; al tocarla sale
//      otra vez y el otro la ve. A los 6 la fila se quita sola, y un «sí» tardío ya no vale
//  B1  «atrás» en «Antes de hablar con Ana» (el nombre) vuelve a «Ana te está esperando»; B2 ahí la cierra; B3 en la guía vuelve a la lista
//      (antes las tres sacaban de la app: __nexoHandleBack daba false)
//  B4  «Ahora no» deja la invitación arriba de sus chats, con «Aceptar» (antes se perdía)
//  T1  ningún texto de invitar promete que con tocar el enlace «ya están conectados»: falta aceptar (18 idiomas: que hayan cambiado los tres)
// Uso: node esperaacepte.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onInviteLink'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true, vendor: 'google' };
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
      if (seed) { try { Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k])); } catch (e) {} }
    },
  });
  return { name, native, win: dom.window, get bi() { return dom.window.bleInterface; } };
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(200); } return false; }
const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
const $ = (p, id) => p.win.document.getElementById(id);
const txt = (p, id) => (($(p, id) || {}).textContent || '');
const ready = (p) => waitFor(() => p.win.NEXO && p.win.NEXO.initialized && p.bi, 20000);

// lo que prometía de más, en cada idioma (la segunda mitad de la frase de antes)
const PROMESA = ["بمجرد أن ينقر الرابط، ستكونان متصلَين.", "Sobald sie auf den Link tippt, seid ihr verbunden.", "as soon as they tap the link, you're connected.", "en cuanto toque el enlace, ya están conectados.", "dès qu'elle touche le lien, vous êtes connectés.", "लिंक पर टैप करते ही आप कनेक्ट हो जाएँगे।", "begitu dia mengetuk link, kalian terhubung.", "appena tocca il link, siete collegati.", "リンクをタップした瞬間につながります。", "링크를 탭하는 순간 연결돼요.", "assim que tocar no link, vocês estão conectados.", "как только он нажмёт на ссылку, вы на связи.", "ทันทีที่เขาแตะลิงก์ คุณจะเชื่อมต่อกัน", "pag-tap niya sa link, konektado na kayo.", "bağlantıya dokunduğu anda bağlanırsınız.", "щойно людина відкриє посилання, ви на зв'язку.", "ngay khi họ chạm vào liên kết, hai bạn đã kết nối.", "对方一点开链接，你们就连上了。"];
(async () => {
  const r = { prueba: 'esperaacepte', build: path.basename(buildDir) };
  const r1 = new NostrRelay();
  RELAYS = [await r1.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nL = new NativePhone('L', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina', bleUngranted: true }));
  [nA, nL].forEach((n) => { radio.add(n); n.load(); });
  const A = boot('A', nA, { nexo_display_name: 'Ana', nexo_welcome_done: '1' });
  await ready(A); await sleep(800);
  const idA = A.bi.localNexoId.toLowerCase(); A.win.NEXO_INV_A_MANO = true; // aquí se mira la espera: quien invitó no contesta solo (dueño 2-01: con el enlace se acepta sola)
  const inv = A.win.__nexoInvite.create(idA, 'Ana');
  const m = /#(NX[0-9A-Z]{8})-([2-9A-HJ-NP-Z]{8})~([^\s&]+)(?:&2\.(\d{80}\.\d{39}))?/.exec(inv.link) || [];
  const L = boot('L', nL);
  await waitFor(() => !!$(L, 'nx-portada'), 8000);
  click(L, $(L, 'nx-portada-ok'));
  await ready(L);
  const atras = () => { try { return L.win.__nexoHandleBack(); } catch (e) { return 'error ' + e; } };
  const lista = () => ($(L, 'main-contacts-list') || {}).textContent || '';
  const visible = (el) => { for (let e = el; e && e.nodeType === 1; e = e.parentNode) if (e.style && e.style.display === 'none') return false; return !!el; };
  const primeros = () => { const e = L.win.document.querySelector('#main-contacts-empty-msg .eh'); return !!e && visible(e) && /Empieza por alguien cercano/.test(e.textContent); };

  await waitFor(() => !!$(L, 'nx-guia-fila') && !$(L, 'nx-pide-bt'), 15000); // F-269: lo del Bluetooth tapa la lista un segundo; nadie puede tocar debajo
  r.sin_solicitud_primeros = primeros();
  // B3: la guía
  click(L, $(L, 'nx-guia-fila'));
  r.guia_abierta = await waitFor(() => !!$(L, 'nx-guia'), 5000);
  r.B3_atras = atras() === true && await waitFor(() => !$(L, 'nx-guia'), 3000);

  nL.emit('onInviteLink', { id: m[1].toLowerCase(), code: m[2], name: 'Ana', x: m[4] || '', play: true });
  r.espera = await waitFor(() => /Ana te invitó a Nexbeat/.test(txt(L, 'nx-espera')), 15000);
  // B1: el nombre
  click(L, $(L, 'nx-espera-ok'));
  r.nombre = await waitFor(() => !!$(L, 'nexo-name-overlay'), 6000);
  r.B1_atras = atras() === true && await waitFor(() => !$(L, 'nexo-name-overlay'), 3000) && !!$(L, 'nx-espera');
  // B2: «te está esperando» (y el enlace se vuelve a tocar)
  if ($(L, 'nexo-name-later')) click(L, $(L, 'nexo-name-later'));
  r.B2_atras = atras() === true && await waitFor(() => !$(L, 'nx-espera'), 3000);
  if ($(L, 'nx-espera-no')) click(L, $(L, 'nx-espera-no'));
  // B4 (dueño 2-01): «Ahora no» ya no pierde la invitación: queda arriba de sus chats y desde ahí se acepta, sin volver a buscar el enlace
  r.B4_queda = await waitFor(() => /Ana te invitó a Nexbeat/.test(txt(L, 'nx-inv-luego')), 3000);
  click(L, $(L, 'nx-inv-si')); r.B4_se_va = !$(L, 'nx-inv-luego');
  await waitFor(() => !!$(L, 'nexo-name-input'), 6000);
  const nin = $(L, 'nexo-name-input'); if (nin) { nin.value = 'Luis'; nin.dispatchEvent(new L.win.Event('input', { bubbles: true })); }
  click(L, $(L, 'nexo-name-ok'));
  const idL = L.bi.localNexoId.toLowerCase();
  r.solicitud = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idL), 40000);
  await waitFor(() => /Ir a mis chats/.test(txt(L, 'nx-espera-ok')), 10000);
  click(L, $(L, 'nx-espera-ok'));
  // L1
  r.L1_fila = await waitFor(() => /Ana[\s\S]{0,20}(esperando que acepte|falta que abra Nexbeat)/i.test(lista()), 5000);
  r.L1_sin_primeros = !primeros();
  r.L1_invitar_sigue = !!$(L, 'nx-pri-link');
  // T1: lo que se lee en la lista vacía
  r.T1 = !/ya están (conectados|hablando)/.test(txt(L, 'main-contacts-empty-msg'));
  const dirI = path.join(__dirname, '..', '..', 'src', 'ui', 'i18n');
  r.T1_idiomas = fs.readdirSync(dirI).filter((f) => /_b\.js$/.test(f)).filter((f) => {
    const s = fs.readFileSync(path.join(dirI, f), 'utf8'), g = (k) => (new RegExp('\\b' + k + ': "([^"]*)"').exec(s) || [])[1] || '';
    return PROMESA.some((x) => x && (g('pri_vacia_s') + g('guia_p5')).includes(x)) || !g('env_espera') || !g('env_nota');
  });
  // C1: el rato no se espera: se apuntan las dos como mandadas hace días
  const hace = (p, k, d) => { const a = JSON.parse(p.win.localStorage.getItem(k)); a.forEach((x) => { x.at = Date.now() - d * 86400000; if (x.sk) x.sk.ts = x.at; }); p.win.localStorage.setItem(k, JSON.stringify(a)); };
  hace(L, 'nexo_req_out', 3); hace(A, 'nexo_req_in', 3); L.bi.renderContactsList();
  r.C1_a_los_3_sigue = /esperando que acepte|falta que abra/i.test(lista()) && A.bi.pendingRequests().length === 1;
  hace(L, 'nexo_req_out', 7); L.bi.renderContactsList();
  r.C1_a_los_6_se_quita = await waitFor(() => !L.win.document.querySelector('.nx-enviada'), 5000) && L.bi._reqStore('nexo_req_out').length === 0;
  hace(L, 'nexo_req_out', 6); L.bi.renderContactsList();
  r.C1_a_los_6_sigue = await waitFor(() => !!L.win.document.querySelector('.nx-enviada'), 5000) && L.bi._reqStore('nexo_req_out').length === 1;
  hace(L, 'nexo_req_out', 4); hace(A, 'nexo_req_in', 4); L.bi.renderContactsList();
  r.C1_caduca = await waitFor(() => /Ana[\s\S]{0,20}Caducó sin respuesta/.test(lista()), 5000) && !/esperando que acepte|falta que abra/i.test(lista());
  r.C1_el_otro_tampoco = A.bi.pendingRequests().length === 0;
  A.win.NEXO_REQ_FLOOD = { min: 0 };
  click(L, L.win.document.querySelector('.nx-enviada'));
  r.C1_otra_vez = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idL), 20000);
  r.C1_espera = await waitFor(() => /Ana[\s\S]{0,20}(esperando que acepte|falta que abra Nexbeat)/i.test(lista()), 5000);
  if (!r.C1_otra_vez) throw new Error('la solicitud no salió otra vez: ' + JSON.stringify(r) + logs.filter((l) => /REQ|INVITE|error:/.test(l)).slice(-8).join(' || '));
  // L2
  await A.bi.acceptRequest(idL);
  r.conectados = await waitFor(() => L.bi.getBLEContacts().some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === idA), 40000);
  r.L2_fila_fuera = await waitFor(() => !/esperando que acepte|falta que abra/i.test(lista()) && /Ana/.test(lista()), 5000);
  const caja = () => ($(L, 'message-input') || {}).value || '';
  await L.bi.openChat(idA);
  r.L2_saludo = await waitFor(() => /Ya estoy en Nexbeat/.test(caja()), 4000);
  // una sola vez: borrado y reabierto, no vuelve
  $(L, 'message-input').value = ''; $(L, 'message-input').dispatchEvent(new L.win.Event('input', { bubbles: true }));
  L.win.dispatchEvent(new L.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(400);
  await L.bi.openChat(idA); await sleep(1200);
  r.L2_una_vez = !/Ya estoy en Nexbeat/.test(caja());
  const ok = r.sin_solicitud_primeros && r.guia_abierta && r.B3_atras && r.espera && r.nombre && r.B1_atras && r.B2_atras && r.B4_queda && r.B4_se_va && r.solicitud && r.L1_fila && r.L1_sin_primeros &&
    r.L1_invitar_sigue && r.T1 && !r.T1_idiomas.length && r.C1_a_los_3_sigue && r.C1_a_los_6_se_quita && r.C1_a_los_6_sigue && r.C1_caduca && r.C1_el_otro_tampoco && r.C1_otra_vez && r.C1_espera && r.conectados && r.L2_fila_fuera && r.L2_saludo && r.L2_una_vez;
  r.resultado = ok ? 'OK' : 'FALLO';
  fs.writeFileSync(path.join(__dirname, 'last_logs_esperaacepte.txt'), logs.join('\n'));
  console.log('ESPERAACEPTE ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('ESPERAACEPTE ' + JSON.stringify({ prueba: 'esperaacepte', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
