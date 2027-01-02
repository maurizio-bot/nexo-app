// F-269 (medido el 1-01 en 2G, 3G y Wi-Fi: las mismas esperas en las tres, así que eran nuestras): los primeros segundos de una cuenta nueva.
//  P1  recién instalada, sin contactos, el internet de Nexbeat se abre en cuanto sabe su NEXO ID: la primera vuelta salía antes de saberlo y la
//      siguiente era a los 15 s (a quien acaba de invitar no le llegaba nada en ese rato)
//  P3  a quien instala por un enlace, «Ana te está esperando» le sale enseguida, no a los 4 s de ver la lista
//  P2  «Hablar con Ana» tocado sin internet todavía: la solicitud sale en cuanto lo hay, no al cabo de 3 s fijos
//  P4  sin internet lo dice (antes, «Conectando con Ana…» hasta un minuto y el botón muerto) y deja irse: la solicitud sale sola al volver la red
//  P5  Ana lo acepta cuando él ya está en su lista: sale un letrero, y al tocarlo se abre su chat con el saludo listo (antes, nada)
// Uso: node primerinternet.js <dir_build>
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

(async () => {
  const r = { prueba: 'primerinternet', build: path.basename(buildDir) };
  const r1 = new NostrRelay(); RELAYS = [await r1.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nL = new NativePhone('L', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina', bleUngranted: true }));
  [nA, nL].forEach((n) => { radio.add(n); n.load(); });
  const cuanto = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return (Date.now() - t0) / 1000; } catch (e) {} await sleep(25); } return null; };
  const A = boot('A', nA, { nexo_display_name: 'Ana', nexo_welcome_done: '1' });
  await ready(A); await waitFor(() => A.bi.localNexoId, 5000);
  r.P1_internet_s = await cuanto(() => A.bi.net.online(), 20000);
  const idA = A.bi.localNexoId.toLowerCase(), inv = A.win.__nexoInvite.create(idA, 'Ana');
  const m = /#(NX[0-9A-Z]{8})-([2-9A-HJ-NP-Z]{8})~([^\s&]+)(?:&2\.(\d{80}\.\d{39}))?/.exec(inv.link) || [];
  const L = boot('L', nL);
  await waitFor(() => !!$(L, 'nx-portada'), 8000); click(L, $(L, 'nx-portada-ok')); await cuanto(() => L.win.NEXO && L.win.NEXO.initialized && L.bi, 20000); const tL = Date.now(); await waitFor(() => L.bi.localNexoId, 5000);
  // sin internet hasta que se toca el botón
  const net = L.bi.net, online = net.online.bind(net); let hay = false; net.online = () => hay && online();
  nL.emit('onInviteLink', { id: m[1].toLowerCase(), code: m[2], name: 'Ana', x: m[4] || '', play: true });
  await cuanto(() => !!$(L, 'nx-espera-ok'), 15000); r.P3_espera_s = (Date.now() - tL) / 1000; click(L, $(L, 'nx-espera-ok'));
  await waitFor(() => !!$(L, 'nexo-name-input'), 3000); const nin = $(L, 'nexo-name-input'); if (nin) { nin.value = 'Luis'; nin.dispatchEvent(new L.win.Event('input', { bubbles: true })); click(L, $(L, 'nexo-name-ok')); }
  await waitFor(() => /Conectando con/.test(txt(L, 'nx-espera')), 5000); await sleep(400); r.P2_esperando = $(L, 'nx-espera-ok').disabled === true;
  const sale = net.sendRequest.bind(net); let cuando = 0; net.sendRequest = function() { const p = sale.apply(null, arguments); p.then(() => { cuando = cuando || Date.now(); }, () => {}); return p; };
  r.P4_lo_dice = await waitFor(() => /No hay internet/.test(txt(L, 'nx-espera')) && /Ana/.test(txt(L, 'nx-espera')), 7000); const no = $(L, 'nx-espera-no'); r.P4_deja_irse = !!no && no.style.display !== 'none';
  click(L, no); await sleep(300); r.P4_se_va = !$(L, 'nx-espera');
  A.win.NEXO_INV_A_MANO = true; // aquí se mira el letrero con la aceptación a su hora (dueño 2-01: con el enlace se acepta sola)
  const t0 = Date.now(); hay = true; await waitFor(() => cuando, 15000); r.P2_sale_s = cuando ? (cuando - t0) / 1000 : null;
  const idL = L.bi.localNexoId.toLowerCase(); await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idL), 15000); await sleep(3500); try { await A.bi.acceptRequest(idL); } catch (e) {}
  const pq = L.win.document.createElement('div'); pq.id = 'nexo-permisos'; L.win.document.body.append(pq); await waitFor(() => (L.win.vaultLoadContacts() || []).some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === idA), 20000); await sleep(1500); r.P5_no_tapa = !$(L, 'nx-pri-toast') || !/te aceptó/.test(txt(L, 'nx-pri-toast')); pq.remove();
  r.P5_letrero = await waitFor(() => /Ana te aceptó/.test(txt(L, 'nx-pri-toast')), 20000); click(L, $(L, 'nx-pri-toast'));
  r.P5_abre_con_saludo = await waitFor(() => { const c = L.win.NEXO.app && L.win.NEXO.app.activeContact; return !!c && String(c.nexoId || c.id || '').toLowerCase() === idA && /Ya estoy en Nexbeat/.test(($(L, 'message-input') || {}).value || ''); }, 6000);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|GLOBAL TIMEOUT|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.P1_internet_s !== null && r.P1_internet_s < 3 && r.P2_esperando && r.P2_sale_s !== null && r.P2_sale_s < 1.5 && r.P3_espera_s < 2.5 && r.P4_lo_dice && r.P4_deja_irse && r.P4_se_va && r.P5_no_tapa && r.P5_letrero && r.P5_abre_con_saludo && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PRIMERINTERNET ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_primerinternet.txt'), logs.join('\n')); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('PRIMERINTERNET ' + JSON.stringify({ prueba: 'primerinternet', resultado: 'FALLO', error: String(e && e.message).replace(/"/g, "'") })); console.error(e && e.stack); process.exit(1); });
