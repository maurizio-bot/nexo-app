// F-176: una solicitud de contacto por NEXO ID no se pierde si el otro tuvo el teléfono apagado varios días. Los relés la guardan 7 días
// (TTL_MSG), pero va en la etiqueta del DÍA en que se mandó y la app solo escuchaba las de hoy y ayer.
// Camino real: B abre la app y la cierra; A le pide por su ID (addByNexoId, por los relés); B vuelve N días después y la solicitud tiene que
// salir en «Solicitudes para ti». El rato no se espera: hasta que B vuelve, los dos relojes van N días atrasados (el sobre queda fechado
// entonces, como en la vida real, y el relé lo sigue guardando).
//   horas   12 h (control: ya llegaba; prueba que el montaje sirve)
//   dias3   3 días · dias6 6 días: dentro de lo que guarda el relé
// Uso: node solicitudvieja.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
const { importSrc } = require('./srcmod');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onNotificationOpened'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); } }
const logs = [], HORA = 3600000;
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(100); } return false; }

async function boot(p, relays, atraso, ls) {
  p.native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      const real = win.Date.now.bind(win.Date); win.Date.now = () => real() - atraso;
      (ls || []).forEach((kv) => win.localStorage.setItem(kv[0], kv[1]));
      win.NEXO_NET_RELAYS = relays.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.HTMLElement.prototype.scrollIntoView = function () {};
    },
  });
  p.win = dom.window;
  await waitFor(() => p.win.NEXO && p.win.NEXO.initialized, 20000);
  p.bi = p.win.bleInterface;
  return waitFor(() => p.bi.net.online(), 20000);
}
function cierra(p) { const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]); try { p.bi.net._closeAll(); } catch (e) {} p.win.close(); return ls; }

async function caso(nombre, atraso, shared) {
  const r = { caso: nombre }, r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true });
  const relays = [await r1.start(), await r2.start()], radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n + nombre, native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'casa'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'oficina');
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  radio.block(A.native, B.native); // solo por internet: no se conocen
  r.en_internet = (await boot(A, relays, atraso)) && (await boot(B, relays, atraso));
  const idA = A.bi.localNexoId.toLowerCase(), idB = B.bi.localNexoId.toLowerCase();
  const lsB = cierra(B);
  try { await A.bi.addByNexoId(idB); r.enviada = true; } catch (e) { r.enviada = false; r.error = e && e.message; }
  const dia = new Date(Date.now() - atraso).toISOString().slice(0, 10), tag = shared._reqTagPub(idB, dia);
  const guardada = (x) => x.events.some((e) => (e.tags || []).some((t) => t[0] === 'p' && t[1] === tag));
  r.en_los_reles = await waitFor(() => guardada(r1) && guardada(r2), 10000);
  cierra(A);
  r.vuelve = await boot(B, relays, 0, lsB);
  r.mismo_id = B.bi.localNexoId.toLowerCase() === idB;
  // B ya tiene todo lo guardado: cada relé abierto dio su «no hay más»
  r.leido = await waitFor(() => { const l = Array.from(B.bi.net.relays.values()).filter((x) => x.open); return l.length === 2 && l.every((x) => x.eoseAt > 0 && x.liveSub === x.sub); }, 20000);
  r.llega = await waitFor(() => B.bi.pendingRequests().some((x) => x.id === idA), 6000);
  r.una_sola = B.bi.pendingRequests().filter((x) => x.id === idA).length === 1;
  cierra(B); await r1.stop(); await r2.stop();
  r.ok = Object.keys(r).every((k) => r[k] !== false);
  return r;
}

(async () => {
  const shared = await importSrc('net/net_link_shared.js');
  const casos = await Promise.all([caso('horas', 12 * HORA, shared), caso('dias3', 72 * HORA, shared), caso('dias6', 144 * HORA, shared)]);
  const ok = casos.every((c) => c.ok);
  fs.writeFileSync(path.join(__dirname, 'last_logs_solicitudvieja.txt'), logs.join('\n'));
  console.log('SOLICITUDVIEJA ' + JSON.stringify({ prueba: 'solicitudvieja', casos, resultado: ok ? 'OK' : 'FALLO' }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SOLICITUDVIEJA ' + JSON.stringify({ prueba: 'solicitudvieja', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
