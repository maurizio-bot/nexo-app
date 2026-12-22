// F-25 (dueño 22-12; causa B de F-21; auditoría P-10 «cursor por relé»). HECHO (prueba real): A mandó un texto con B sin ninguna
// conexión (quedó ✓: un relé lo aceptó). B volvió más de una hora después, recibió por internet los mensajes NUEVOS y el viejo nunca
// le llegó (los sobres duran 7 días: no había caducado).
// CAUSA: B pedía a CADA relé «desde lo último visto − margen (2–10 min)», y «lo último visto» era UNA marca para todos los relés,
// que sube con cualquier sobre recibido por cualquiera. Un relé que abre DESPUÉS de que otro ya entregó algo más nuevo recibía un
// «since» posterior a lo que solo él guardaba: se saltaba para siempre.
// Camino real: A y B se conocen en persona, se corta el Bluetooth y hablan SOLO por internet con dos relés Nostr locales, R1 y R2.
// B se queda sin conexión. A escribe V1, que queda guardado SOLO en R2 (R1 contesta OK y lo tira: nostr_relay.tragaTag). Pasan 20 min
// (el reloj de los dos teléfonos avanza; nadie espera de verdad). A escribe N1 (queda en R1) y se queda sin conexión (no puede
// reofrecer nada: lo de F-21 no tapa esto). B vuelve con R2 sin abrir: recibe N1 por R1. Después R2 abre. Por HECHOS:
//  R1  V1 llega a B en ≤ 30 s desde que B le pide a R2;
//  R2  una sola vez (almacén) y con su hora de escritura antes que N1;
//  R3  sin avalancha: lo que R2 le sirve a B en esa petición está acotado, y la petición no va más atrás de lo que B dejó de oírle
//      (más el margen), no «toda la semana»;
//  R4  un relé al día no vuelve a pedir lo viejo: al reconectar R1, B le pide desde lo último que R1 le dio − margen (≤ 10 min).
//  R5  (lectura en frío 22-12) con el reloj de B adelantado 9 días, a un relé sin marca propia no se le pide «desde el futuro» (no daría
//      ni lo guardado ni lo nuevo): desde no más tarde que lo último visto de verdad.
// Contraprueba (sin el arreglo): R1 y R2 fallan (B pide a R2 desde después de V1). Uso: node cursorrele.js <dir_build>
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
let RELAYS = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
class NoNetWS { constructor(u) { this.url = u; this.readyState = 0; setTimeout(() => { this.readyState = 3; if (this.onerror) this.onerror({}); if (this.onclose) this.onclose({ code: 1006 }); }, 30); } send() { throw new Error('sin red'); } close() {} addEventListener() {} removeEventListener() {} }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
async function boot(p) {
  p.native.listeners = new Map();
  p.native.calls = { push() {}, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${p.name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + p.name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = RELAYS.slice(); win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: p.native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      // Cada conexión a un relé lleva la etiqueta del teléfono (el relé de prueba corta, calla o rechaza las de uno solo);
      // sin internet (p.noNet) ninguna conexión nueva abre
      const Real = win.WebSocket;
      const tagged = (u) => { try { const x = new URL(String(u)); if (x.hostname === '127.0.0.1') { x.searchParams.set('p', p.name + '_'); return x.toString(); } } catch (e) {} return u; };
      const WS = function (u, pr) { if (p.noNet || (p.sinRele && String(u).indexOf(p.sinRele) === 0)) return new NoNetWS(u); return pr ? new Real(tagged(u), pr) : new Real(tagged(u)); };
      WS.CONNECTING = 0; WS.OPEN = 1; WS.CLOSING = 2; WS.CLOSED = 3; WS.prototype = Real.prototype;
      win.WebSocket = WS;
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  p.win = win;
  return p;
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 200 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => [].concat(name).indexOf((r.querySelector('.ble-contact-name') || {}).textContent) >= 0); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
async function closeChat(p) { p.win.dispatchEvent(new p.win.CustomEvent('nexo:ble:closeChat', { detail: {} })); await sleep(300); }
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
async function addFound(p, name) {
  let add = null;
  const find = () => { const row = Array.from(p.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === name); return row && row.querySelector('button'); };
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = find(); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
  return !!add;
}
async function waitFor(fn, ms) { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Math.round((Date.now() - t0) / 100) / 10; } catch (e) {} await sleep(250); } return null; }
const TAG = 'CURSORRELE';
const LOGF = path.join(__dirname, 'last_logs_cursorrele.txt');
const PTAG = (p) => 'p=' + p.name + '_';
let relays = [];
function offline(p) { p.noNet = true; p.native.setNetwork('none'); relays.forEach((x) => x.muteTag(PTAG(p))); }
function online(p) { p.noNet = false; relays.forEach((x) => x.wakeTag(PTAG(p))); p.native.setNetwork('cell'); }
// el reloj del teléfono avanza `ms` (como si hubiera pasado ese rato): todo lo que la app feche desde ahora lleva esa hora
function adelanta(p, ms) { if (!p.realNow) { const D = p.win.Date, f = D.now; p.realNow = () => f.call(D); } p.skew = (p.skew || 0) + ms; p.win.Date.now = () => p.realNow() + p.skew; }
const MIN = 60000, SALTO_MIN = 20;

(async () => {
  const r1 = new NostrRelay({ honraLimit: true }), r2 = new NostrRelay({ honraLimit: true });
  relays = [r1, r2];
  RELAYS = [await r1.start(), await r2.start()];
  const radio = new Radio();
  const A = { name: 'A', native: new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, base, { wifi: 'casa' })) };
  const B = { name: 'B', native: new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, base, { wifi: 'oficina' })) };
  [A, B].forEach((p) => { radio.add(p.native); p.native.load(); });
  await boot(A); await boot(B);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  const r = { prueba: 'cursorrele', build: path.basename(buildDir) };
  const fin = (ok) => { r.resultado = ok ? 'OK' : 'FALLO'; console.log(TAG + ' ' + JSON.stringify(r)); fs.writeFileSync(LOGF, logs.join('\n')); return Promise.all(relays.map((x) => x.stop().catch(() => {}))).then(() => process.exit(ok ? 0 : 1)); };
  A.win.bleInterface.togglePanel(); const paired = await addFound(A, 'B'); A.win.bleInterface.togglePanel();
  if (!paired) { r.error = 'no empareja'; return fin(false); }
  await openChatWith(A, ['B', 'A']); sendText(A, 'hola B'); await sleep(2000);
  await openChatWith(B, ['A', 'B']); sendText(B, 'hola A'); await sleep(2000);
  radio.block(A.native, B.native);
  A.win.bleInterface.net.tick(); B.win.bleInterface.net.tick();
  const enLinea = () => A.win.bleInterface.linkOf(idB) === 'internet' && B.win.bleInterface.linkOf(idA) === 'internet';
  r.en_linea_por_internet_s = await waitFor(enLinea, 60000);
  await sleep(3000);

  const estado = async (t) => { const m = (await A.win.vaultLoadMessages(idB)).find((x) => x._own && x.content === t); return m ? m.status : null; };
  const enB = async (t) => (await B.win.vaultLoadMessages(idA)).filter((m) => !m._own && m.content === t);
  const idsDe = (x, p, t) => { const s = []; (x.origen || new Map()).forEach((o, id) => { if (o.at >= t && o.tag.indexOf(PTAG(p)) >= 0 && x.events.some((e) => e.id === id)) s.push(id); }); return s; };
  // lo que B pide (REQ de mensajes: filtro con #p y since) a un relé desde `t`
  const pideB = (x, t) => (x.reqLog || []).filter((q) => q.at >= t && q.tag.indexOf(PTAG(B)) >= 0).map((q) => Object.assign({ at: q.at }, q.filters.find((f) => f && f['#p'] && typeof f.since === 'number' && !f.authors))).filter((q) => typeof q.since === 'number');
  const V1 = 'V1 lo escribi cuando no tenias conexion', N1 = 'N1 nuevo veinte minutos despues';

  // B sin ninguna conexión; A escribe V1: R1 dice OK y lo tira, R2 lo guarda
  offline(B); await sleep(3000);
  r1.tragaTag(PTAG(A));
  await sleep(500);
  const tV = Date.now();
  sendText(A, V1);
  r.V1_una_palomita_s = await waitFor(async () => (await estado(V1)) === 'sent' && idsDe(r2, A, tV).length >= 1, 30000);
  await sleep(2000);
  const idsV = idsDe(r2, A, tV); // los sobres de A que SOLO guardó R2 (V1 entre ellos)
  const cV = Math.min.apply(null, r2.events.filter((e) => idsV.indexOf(e.id) >= 0).map((e) => e.created_at)); // la fecha (s) del más antiguo
  r.sobres_solo_en_R2 = idsV.length;
  // pasan 20 min en los dos teléfonos; A escribe N1 (R1 ya guarda) y se queda sin conexión
  adelanta(A, SALTO_MIN * MIN); adelanta(B, SALTO_MIN * MIN);
  r1.noTragaTag(PTAG(A));
  const tN = Date.now();
  sendText(A, N1);
  r.N1_una_palomita_s = await waitFor(async () => (await estado(N1)) === 'sent' && idsDe(r1, A, tN).length >= 1, 30000);
  await sleep(1500);
  offline(A); await sleep(1500);
  r.pre_R1_no_tiene_lo_de_V1 = idsV.length >= 1 && !r1.events.some((e) => idsV.indexOf(e.id) >= 0);
  // B vuelve: R2 aún no le abre; recibe N1 por R1
  B.sinRele = RELAYS[1];
  online(B);
  r.N1_llega_por_R1_s = await waitFor(async () => (await enB(N1)).length >= 1, 60000);
  await sleep(2000);
  r.pre_B_no_tiene_V1 = (await enB(V1)).length === 0;
  r.pre_B_no_pidio_a_R2 = pideB(r2, tN).length === 0;
  // R2 abre
  const tR2 = Date.now();
  B.sinRele = null;
  r.B_pide_a_R2_s = await waitFor(() => { try { B.win.bleInterface.net.tick(); } catch (e) {} return pideB(r2, tR2).length >= 1; }, 150000);
  const q2 = pideB(r2, tR2)[0] || null;
  r.R2_since_menos_fecha_V1_s = q2 ? q2.since - cV : null; // > 0: se le pide desde DESPUÉS de V1 (se lo salta)
  r.R2_limit = q2 && typeof q2.limit === 'number' ? q2.limit : null;
  const tQ = Date.now();
  r.V1_llega_s = await waitFor(async () => (await enB(V1)).length >= 1, 30000);
  await sleep(Math.max(0, 6000 - (Date.now() - tQ)));
  const lB = await B.win.vaultLoadMessages(idA);
  const tsB = (t) => { const m = lB.find((x) => !x._own && x.content === t); return m ? Number(m.timestamp) : null; };
  r.copias_V1_en_B = lB.filter((x) => !x._own && x.content === V1).length;
  r.copias_N1_en_B = lB.filter((x) => !x._own && x.content === N1).length;
  r.V1_antes_que_N1 = tsB(V1) !== null && tsB(N1) !== null && tsB(V1) < tsB(N1);
  // lo que R2 tenía para esa petición (lo que le sirvió de golpe)
  r.R2_sirvio = q2 ? r2.events.filter((e) => e.created_at >= q2.since && (e.tags || []).some((t) => t[0] === 'p' && q2['#p'].indexOf(t[1]) >= 0)).length : null;
  // R4: R1 (al día) se cae y vuelve: B le pide desde lo último que R1 le dio − margen, no lo viejo
  const tD = Date.now(), cN = Math.max.apply(null, r1.events.filter((e) => idsDe(r1, A, tN).indexOf(e.id) >= 0).map((e) => e.created_at));
  r1.wss.clients.forEach((c) => { if ((c.tag || '').indexOf(PTAG(B)) >= 0) c.terminate(); });
  r.B_vuelve_a_pedir_a_R1_s = await waitFor(() => { try { B.win.bleInterface.net.tick(); } catch (e) {} return pideB(r1, tD + 200).length >= 1; }, 150000);
  const q1 = pideB(r1, tD + 200)[0] || null;
  r.R1_fecha_N1_menos_since_s = q1 ? cN - q1.since : null;
  await sleep(3000);
  r.copias_tras_reconectar = [(await enB(V1)).length, (await enB(N1)).length];

  // R5: reloj de B 9 días adelante y R2 como relé nunca escuchado (sin marca): se cae y vuelve
  adelanta(B, 9 * 24 * 60 * MIN);
  const tF = Date.now(), net5 = B.win.bleInterface.net;
  delete net5.state.seenBy[Object.keys(net5.state.seenBy).find((u) => u.indexOf(new URL(RELAYS[1]).port) >= 0)];
  r2.wss.clients.forEach((c) => { if ((c.tag || '').indexOf(PTAG(B)) >= 0) c.terminate(); });
  await waitFor(() => { try { net5.tick(); } catch (e) {} return pideB(r2, tF + 200).length >= 1; }, 150000);
  const q5 = pideB(r2, tF + 200)[0] || null;
  r.R5_since_menos_fecha_N1_s = q5 ? q5.since - cN : null;

  const pre = r.en_linea_por_internet_s !== null && r.V1_una_palomita_s !== null && r.N1_una_palomita_s !== null && r.pre_R1_no_tiene_lo_de_V1 && r.N1_llega_por_R1_s !== null && r.pre_B_no_tiene_V1 && r.pre_B_no_pidio_a_R2 && r.B_pide_a_R2_s !== null;
  r.pre = pre;
  r.R1_viejo_llega_al_abrir_su_rele = pre && r.V1_llega_s !== null;
  r.R2_una_vez_y_en_su_lugar = pre && r.copias_V1_en_B === 1 && r.copias_N1_en_B === 1 && r.V1_antes_que_N1 && r.copias_tras_reconectar[0] === 1 && r.copias_tras_reconectar[1] === 1;
  // sin avalancha: como mucho lo de la conversación de la prueba (saludos y sobres de A: decenas, no cientos) y no más atrás que
  // «cuando B dejó de oír a R2» − margen máximo (10 min) − holgura; nunca «desde hace días»
  r.R3_sin_avalancha = pre && q2 !== null && r.R2_sirvio !== null && r.R2_sirvio <= 40 && r.R2_since_menos_fecha_V1_s >= -(600 + 120);
  r.R4_rele_al_dia_no_repide_lo_viejo = pre && q1 !== null && r.R1_fecha_N1_menos_since_s <= 600 + 60 && r.R1_fecha_N1_menos_since_s >= 0;
  r.R5_reloj_adelantado_no_pide_futuro = pre && q5 !== null && r.R5_since_menos_fecha_N1_s <= 0;
  const conds = ['R1_viejo_llega_al_abrir_su_rele', 'R2_una_vez_y_en_su_lugar', 'R3_sin_avalancha', 'R4_rele_al_dia_no_repide_lo_viejo', 'R5_reloj_adelantado_no_pide_futuro'];
  conds.forEach((k) => console.log((r[k] ? 'ok    ' : 'FALLA ') + k));
  r.errores = logs.filter((l) => /ilegible|Error procesando|No se pudo descifrar/.test(l)).slice(0, 3);
  return fin(conds.every((k) => r[k] === true));
})().catch((e) => { console.log(TAG + ' ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); fs.writeFileSync(LOGF, logs.join('\n')); process.exit(1); });
