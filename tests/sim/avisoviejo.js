
// F-97 (dueño 23-12): Luis llega con la invitación de Ana y deja abierta la pantalla «Solicitud enviada»; Ana acepta y el chat se le abre solo.
// Ese chat puede abrirse ANTES de que llegue el paquete del protocolo 2 de Ana: el aviso decía «Ana usa una versión vieja de Nexbeat» y se
// quedaba así hasta cerrar y volver a abrir el chat. Se mira el aviso cuando el hecho ya pasó (proto === 2), sin tocar ni reabrir nada.
//  vio_aviso   el chat se abrió antes que el paquete (si no, la prueba no prueba nada y cae)
//  se_quita    con el paquete ya aquí, el aviso falso se va solo y queda el de siempre («Solo Ana y tú…»)
// Uso: node avisoviejo.js <dir_build>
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
  const r = { prueba: 'avisoviejo', build: path.basename(buildDir) };
  const r1 = new NostrRelay();
  RELAYS = [await r1.start()];
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' }));
  const nL = new NativePhone('L', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina', bleUngranted: true }));
  [nA, nL].forEach((n) => { radio.add(n); n.load(); });
  const A = boot('A', nA, { nexo_display_name: 'Ana', nexo_welcome_done: '1' });
  await ready(A); await sleep(800);
  const idA = A.bi.localNexoId.toLowerCase();
  const inv = A.win.__nexoInvite.create(idA, 'Ana');
  const m = /#(NX[0-9A-Z]{8})-([2-9A-HJ-NP-Z]{8})~([^\s&]+)(?:&2\.(\d{80}\.\d{39}))?/.exec(inv.link) || [];
  const L = boot('L', nL);
  await waitFor(() => !!$(L, 'nx-portada'), 8000);
  click(L, $(L, 'nx-portada-ok'));
  await ready(L);
  const banner = () => ((L.win.document.querySelector('#e2e-banner .e2e-text') || {}).textContent || '');
  const deAna = () => L.bi.getBLEContacts().find((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === idA) || {};
  const vieja = (s) => /versión vieja/.test(s);
  const vistos = [];
  new L.win.MutationObserver(() => { const s = banner(); if (s && vistos[vistos.length - 1] !== s) vistos.push(s); })
    .observe(L.win.document.documentElement, { childList: true, subtree: true });
  nL.emit('onInviteLink', { id: m[1].toLowerCase(), code: m[2], name: 'Ana', x: m[4] || '', play: true });
  A.win.NEXO_INV_A_MANO = true; // aquí se mira la espera: quien invitó no contesta solo (dueño 2-01: con el enlace se acepta sola)
  r.espera = await waitFor(() => /Ana te invitó a Nexbeat/.test(txt(L, 'nx-espera')), 15000);
  click(L, $(L, 'nx-espera-ok'));
  await waitFor(() => !!$(L, 'nexo-name-input'), 6000);
  const nin = $(L, 'nexo-name-input'); if (nin) { nin.value = 'Luis'; nin.dispatchEvent(new L.win.Event('input', { bubbles: true })); }
  click(L, $(L, 'nexo-name-ok'));
  const idL = L.bi.localNexoId.toLowerCase();
  r.solicitud = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idL), 40000);
  await A.bi.acceptRequest(idL);
  r.chat_abierto = await waitFor(() => { const c = L.win.NEXO.app && L.win.NEXO.app.activeContact; return !!c && String(c.nexoId || c.id || '').toLowerCase() === idA && !!banner(); }, 40000);
  r.paquete = await waitFor(() => deAna().proto === 2, 60000);
  r.se_quita = await waitFor(() => /Solo Ana y tú/.test(banner()), 5000);
  r.aviso = banner().slice(0, 90);
  r.vistos = vistos.map((s) => s.slice(0, 50));
  r.vio_aviso = vistos.some(vieja);
  const ok = r.espera && r.solicitud && r.chat_abierto && r.paquete && r.vio_aviso && r.se_quita && !vieja(banner());
  r.resultado = ok ? 'OK' : 'FALLO';
  fs.writeFileSync(path.join(__dirname, 'last_logs_avisoviejo.txt'), logs.join('\n'));
  console.log('AVISOVIEJO ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('AVISOVIEJO ' + JSON.stringify({ prueba: 'avisoviejo', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
