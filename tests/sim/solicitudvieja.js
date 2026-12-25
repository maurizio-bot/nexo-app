// F-176: una solicitud de contacto por NEXO ID no se pierde si el otro tuvo el teléfono apagado hasta 3 días (dueño 25-12: a los 3 días caduca). Los relés la guardan 7 días
// (TTL_MSG), pero va en la etiqueta del DÍA en que se mandó y la app solo escuchaba las de hoy y ayer.
// Camino real: B abre la app y la cierra; A le pide por su ID (addByNexoId, por los relés); B vuelve N días después y la solicitud tiene que
// salir en «Solicitudes para ti». El rato no se espera: hasta que B vuelve, los dos relojes van N días atrasados (el sobre queda fechado
// entonces, como en la vida real, y el relé lo sigue guardando).
//   horas   12 h (control: ya llegaba; prueba que el montaje sirve)
//   dias3   3 días: llega. Y lo de esos días se pide UNA vez al día por relé: al reconectar, ni se le pide otra vez ni se le firma con esas claves
//   dias6   6 días: el relé aún la guarda, pero caducó: no sale
//   si_12h / si_3d        lo mismo con el «sí»: A pide y se apaga; B acepta; A vuelve después y tiene que ver «aceptó tu solicitud»
//   fenix_12h / fenix_3d  un sobre de Fénix por el mismo buzón (net.sendFenix, lo que usan sus avisos): tiene que llegar a _onFenix. Solo el
//                         buzón: los avisos de Fénix además se repiten a diario mientras quien los manda abra la app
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
  if (p.al) await waitFor(() => { if (!(p.win.bleInterface && p.win.bleInterface.net)) return false; p.al(p.win); return true; }, 20000);
  await waitFor(() => p.win.NEXO && p.win.NEXO.initialized, 20000);
  p.bi = p.win.bleInterface;
  return waitFor(() => p.bi.net.online(), 20000);
}
function cierra(p) { const ls = Object.keys(p.win.localStorage).map((k) => [k, p.win.localStorage.getItem(k)]); try { p.bi.net._closeAll(); } catch (e) {} p.win.close(); return ls; }

// Dos teléfonos que solo se ven por internet, con el reloj atrasado
async function monta(nombre, atraso) {
  const r1 = new NostrRelay(), r2 = new NostrRelay({ authRequired: true }), reles = [r1, r2];
  const relays = [await r1.start(), await r2.start()], radio = new Radio();
  const mk = (n, mac, wifi) => ({ name: n + nombre.replace(/[^a-z0-9]/g, ''), native: new NativePhone(n, mac, Object.assign({}, base, { wifi })) });
  const A = mk('A', 'AA:AA:AA:AA:AA:01', 'casa'), B = mk('B', 'BB:BB:BB:BB:BB:02', 'oficina');
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  radio.block(A.native, B.native); // solo por internet: no se conocen
  const en_internet = (await boot(A, relays, atraso)) && (await boot(B, relays, atraso));
  return { A, B, reles, relays, en_internet, idA: A.bi.localNexoId.toLowerCase(), idB: B.bi.localNexoId.toLowerCase() };
}
// ¿Está en los dos relés algo nuevo para el buzón de `id` con la etiqueta de aquel día?
const buzon = (m, shared, id, atraso) => { const tag = shared._reqTagPub(id, new Date(Date.now() - atraso).toISOString().slice(0, 10)); return m.reles.map((x) => x.events.filter((e) => (e.tags || []).some((t) => t[0] === 'p' && t[1] === tag)).length); };
// El que vuelve, con la hora de verdad, ya tiene todo lo guardado: cada relé abierto dio su «no hay más»
async function vuelve(p, m, ls, r) {
  r.vuelve = await boot(p, m.relays, 0, ls);
  r.leido = await waitFor(() => { const l = Array.from(p.bi.net.relays.values()).filter((x) => x.open); return l.length === 2 && l.every((x) => x.eoseAt > 0 && x.liveSub === x.sub); }, 20000);
}
const fin = async (r, m, p) => { cierra(p); await Promise.all(m.reles.map((x) => x.stop())); r.ok = Object.keys(r).every((k) => r[k] !== false); return r; };

async function caso(nombre, atraso, shared) {
  const r = { caso: nombre }, m = await monta(nombre, atraso), { A, B, idA, idB } = m;
  r.en_internet = m.en_internet;
  const lsB = cierra(B);
  try { await A.bi.addByNexoId(idB); r.enviada = true; } catch (e) { r.enviada = false; r.error = e && e.message; }
  r.en_los_reles = await waitFor(() => buzon(m, shared, idB, atraso).every((n) => n > 0), 10000);
  cierra(A);
  const dia = (n) => shared._reqTagPub(idB, new Date(Date.now() - n * 24 * HORA).toISOString().slice(0, 10)), viejas = [2, 3].map(dia);
  const pedidas = () => m.reles.map((x) => (x.reqLog || []).filter((q) => q.filters.some((f) => (f['#p'] || []).some((t) => viejas.includes(t)))).length), sin = pedidas();
  await vuelve(B, m, lsB, r);
  r.mismo_id = B.bi.localNexoId.toLowerCase() === idB;
  if (atraso > 4 * 24 * HORA) { r.no_sale = !(await waitFor(() => B.bi.pendingRequests().length > 0, 6000)); return fin(r, m, B); }
  r.llega = await waitFor(() => B.bi.pendingRequests().some((x) => x.id === idA), 6000);
  r.una_sola = B.bi.pendingRequests().filter((x) => x.id === idA).length === 1;
  if (nombre === 'dias3') {
    const antes = pedidas(), n0 = m.reles.map((x) => (x.reqLog || []).length); r.pedidas_antes = antes.join();
    r.se_pidieron = antes.every((n, i) => n > sin[i]);
    B.bi.net.relays.forEach((x) => { try { x.ws.close(); } catch (e) {} });
    r.reconecta = await waitFor(() => m.reles.every((x, i) => x.reqLog.slice(n0[i]).some((q) => q.filters.some((f) => (f['#p'] || []).includes(dia(0))))), 40000);
    await sleep(1500);
    r.una_vez_al_dia = pedidas().join() === antes.join();
    r.sin_firmar = Array.from(B.bi.net.relays.values()).every((x) => !viejas.some((t) => x.authP && x.authP.has(t)));
  }
  return fin(r, m, B);
}
async function casoSi(nombre, atraso, shared) {
  const r = { caso: nombre }, m = await monta(nombre, atraso), { A, B, idA, idB } = m;
  r.en_internet = m.en_internet;
  await A.bi.addByNexoId(idB);
  r.pedida = await waitFor(() => B.bi.pendingRequests().some((x) => x.id === idA), 15000);
  const lsA = cierra(A), antes = buzon(m, shared, idA, atraso);
  await B.bi.acceptRequest(idA);
  r.en_los_reles = await waitFor(() => buzon(m, shared, idA, atraso).every((n, i) => n > antes[i]), 10000);
  cierra(B);
  await vuelve(A, m, lsA, r);
  // sin enlace de invitación, el «sí» espera en la bandeja como «aceptó tu solicitud» hasta confirmarlo
  r.llega = await waitFor(() => A.bi.pendingRequests().some((x) => x.id === idB && x.acc) || A.bi.getBLEContacts().some((c) => String(c.nexoId || c.deviceUUID).toLowerCase() === idB), 6000);
  return fin(r, m, A);
}
async function casoFenix(nombre, atraso, shared) {
  const r = { caso: nombre }, m = await monta(nombre, atraso), { A, B, idB } = m;
  r.en_internet = m.en_internet;
  const lsB = cierra(B);
  await A.bi.net.sendFenix(idB, { k: 'fa', p: { prueba: nombre } });
  r.en_los_reles = await waitFor(() => buzon(m, shared, idB, atraso).every((n) => n > 0), 10000);
  cierra(A);
  let llego = false; B.al = (win) => { const net = win.bleInterface.net, f = net._onFenix; net._onFenix = function (o) { if (o && o.p && o.p.prueba === nombre) llego = true; return f.apply(this, arguments); }; };
  await vuelve(B, m, lsB, r);
  r.llega = await waitFor(() => llego, 6000);
  return fin(r, m, B);
}

(async () => {
  const shared = await importSrc('net/net_link_shared.js');
  const casos = (await Promise.all([caso('horas', 12 * HORA, shared), caso('dias3', 72 * HORA, shared), caso('dias6', 144 * HORA, shared)])).concat(
    await Promise.all([casoSi('si_12h', 12 * HORA, shared), casoSi('si_3d', 72 * HORA, shared), casoFenix('fenix_12h', 12 * HORA, shared), casoFenix('fenix_3d', 72 * HORA, shared)]));
  const ok = casos.every((c) => c.ok);
  fs.writeFileSync(path.join(__dirname, 'last_logs_solicitudvieja.txt'), logs.join('\n'));
  console.log('SOLICITUDVIEJA ' + JSON.stringify({ prueba: 'solicitudvieja', casos, resultado: ok ? 'OK' : 'FALLO' }));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SOLICITUDVIEJA ' + JSON.stringify({ prueba: 'solicitudvieja', resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
