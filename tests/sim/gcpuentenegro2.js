// S1 / E-10 (nexo-private seguridad/COLA_3341.md §S1): puente «agujero negro» y 'c' forjado.
//  N1  el puente elegido (q alta) pasa 1 de cada 3 tramas marcadas de X a Y (latido incluido): Y pasa a la reserva en < 2 s (pérdida
//      medida por el receptor, no «llega algo»)
//  N1b borde bajo: el puente pierde 1 de cada 4 (25 % < GB_LOSS_BAD 30 %): Y NO cambia de puente en 4 s (sin vaivén por pérdidas normales)
//  N1c borde alto: pierde 1 de cada 3 (33 % > 30 %): Y cambia a la reserva en < 2 s
//  N2  M forja un 'c' de X (mv:1, versión sin marcas) por SU enlace: Y no lo cree (oldVer de X sin cambio, X sigue exigiendo marca)
//  V   versión vieja (sin llave por tramo, sin marcas) en una llamada de 3: todos se oyen directo
// Harness copiado de gcinyecta.js. Uso: node gcpuentenegro2.js
'use strict';
const { webcrypto } = require('crypto');
if (!global.crypto) global.crypto = webcrypto;
if (typeof global.btoa !== 'function') global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
if (typeof global.atob !== 'function') global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
if (typeof global.CustomEvent !== 'function') global.CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail; };
global.window = { dispatchEvent() {}, NEXO_GCALL_RING_MS: 4000, NEXO_GCALL_HYST_MS: 3000, NEXO_GCALL_MAX: 9 }; // (tope de la app: 5; la simulación prueba 9)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const _n = (x) => (x || '').toString().toLowerCase().trim();

let BLOCK = new Set();           // pares «a|b» que no se alcanzan (ni señal ni voz)
let ONEWAY = new Set();          // «a>b»: lo que manda a no le llega a b (enlace asimétrico; b sí le llega a a)
let BT = new Set();              // teléfonos cuyos tramos van por Bluetooth (no por Wi-Fi)
let DROP = {};                   // «a>b» → fracción de tramas de voz que se pierden de a hacia b
let CDELAY = {};                 // nx → ms de retraso de SU estado 'c' (vistas desfasadas)
let BYTES = {};                  // emisor → bytes de lo reenviado ('r'/'s')
const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const cut = (a, b) => BLOCK.has(key(_n(a), _n(b)));
const registry = {};
let RSENT = {};
const KEYS = {};
let IDOK = {};                   // nx → true si su NEXO ID sale de su llave (cuenta nueva: nexoIdMatchesPk da true solo con SU llave)                 // nx → { kp, pub } identidad ECDH de cada teléfono (etapa 2: marca por emisor)
let NOIDS = new Set();           // teléfonos que no presentan identidades (para «sin verificar»)
const b64 = (u8) => Buffer.from(u8).toString('base64');                  // emisor → nº de paquetes 'r' (reenviados) mandados
function makeBle(nx) {
  return {
    localNexoId: nx, _quietOut: new Set(), _callOut: new Set(),
    lan: { quality(o) { return { up: !(BT.has(nx) || BT.has(_n(o))) }; }, canReach() { return true; } },
    net: { mailboxOk() { return false; } },
    _bleReadyFor(o) { return (BT.has(nx) || BT.has(_n(o))) ? _n(o) : null; },
    gcallKeys: {
      myPub() { return KEYS[nx] ? KEYS[nx].pub : null; },
      contactPub(o) { o = _n(o); if (NOIDS.has(nx) || cut(nx, o) || !KEYS[o]) return null; return KEYS[o].pub; },
      dh(pub) { const o = Object.keys(KEYS).find((k) => KEYS[k].pub === pub); if (!o) return Promise.resolve(null);
        return crypto.subtle.deriveBits({ name: 'ECDH', public: KEYS[o].kp.publicKey }, KEYS[nx].kp.privateKey, 256).then((b) => new Uint8Array(b)); },
      idOk(o, pub) { return Promise.resolve(!!IDOK[_n(o)] && KEYS[_n(o)] && KEYS[_n(o)].pub === pub); },
    },
    sendChatMessage(toNx, json) {
      if (cut(nx, toNx)) return Promise.reject(new Error('no es contacto'));
      setTimeout(() => { const t = registry[_n(toNx)]; if (!t) return; let o; try { o = JSON.parse(json); } catch (e) { return; } if (o && o.type === 'nexo_gcall') t.onSignal(nx, o); }, 0);
      return Promise.resolve();
    },
    _sendMessageNative(link, json) {
      const toNx = String(link).indexOf('lan:') === 0 ? String(link).slice(4) : String(link);
      if (cut(nx, toNx) || ONEWAY.has(nx + '>' + _n(toNx))) return Promise.resolve();
      let p; try { p = JSON.parse(json); } catch (e) { return Promise.resolve(); }
      if (p && (p.k === 'r' || p.k === 's')) { RSENT[nx] = (RSENT[nx] || 0) + 1; BYTES[nx] = (BYTES[nx] || 0) + json.length; }
      const d = DROP[nx + '>' + _n(toNx)]; if (d && p && p.k !== 'c' && Math.random() < d) return Promise.resolve();
      const ms = (p && p.k === 'c' && CDELAY[nx]) || 5;
      setTimeout(() => { const t = registry[_n(toNx)]; if (t && p && p.type === 'vf') t.onFrame(p, 'lan'); }, ms);
      return Promise.resolve();
    },
  };
}
function makeHub(rec) {
  return function (opts) {
    const hub = {
      _onPacket: opts.onPacket, started: false,
      start() { hub.started = true; return Promise.resolve({ codec: 'opus' }); }, stop() { hub.started = false; },
      play(nx, bytes) { rec.played.push({ nx: _n(nx), tag: bytes[0] + ':' + bytes[1] + ':' + bytes[2], at: Date.now() }); },
      playVideo() {}, camera() {}, mute() {}, screen() {}, screenFrame() {},
      emit(bytes) { hub._onPacket(bytes); },
    };
    rec.hub = hub; return hub;
  };
}
let N = 0;
async function call(names, blocks, opt) {
  const { createGroupCall } = await import('../../src/ui/group_call.js');
  N++; BLOCK = new Set(); RSENT = {}; ONEWAY = new Set(); BT = new Set(); DROP = {}; CDELAY = {}; BYTES = {}; IDOK = {};
  const id = (s) => 'nx' + s.toLowerCase() + '0' + N + '000000'.slice(0, 7 - s.length);
  const P = {};
  for (const s of names) { const nx = id(s); const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); KEYS[nx] = { kp, pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))) }; }
  names.forEach((s) => { IDOK[id(s)] = true; }); // cuentas nuevas: el NEXO ID sale de la llave (CAMBIOS 07:10 punto 2)
  names.forEach((s) => { const nx = id(s), rec = { played: [] }; const inst = createGroupCall(makeBle(nx), makeHub(rec)); registry[nx] = inst; P[s] = { nx, inst, rec, ctr: 0, idx: names.indexOf(s) + 1 }; });
  (blocks || []).forEach(([a, b]) => BLOCK.add(key(P[a].nx, P[b].nx)));
  if (opt && opt.pre) opt.pre(P);
  await P[names[0]].inst.start(names.slice(1).map((s) => P[s].nx)); await sleep(80);
  names.slice(1).forEach((s) => P[s].inst.accept()); await sleep(150);
  return P;
}
function power(p, level, charging) { if (p.inst.gc) p.inst.gc.pw = { at: Date.now(), last: { level, charging: !!charging, temp: 30, thermal: 0 } }; }
function speak(P, who, ms, every) { // cada uno de «who» manda un paquete de voz cada «every» ms durante «ms»
  return new Promise((res) => {
    const t = setInterval(() => who.forEach((s) => { const p = P[s]; if (!p.inst.gc || !p.rec.hub) return; p.ctr++; p.rec.hub.emit(new Uint8Array([p.idx, (p.ctr >> 8) & 255, p.ctr & 255, 7, 7, 7, 7, 7])); }), every || 60);
    setTimeout(() => { clearInterval(t); res(); }, ms);
  });
}
const heard = (P, rx, tx) => P[rx].rec.played.filter((x) => x.nx === P[tx].nx);
function dups(P) { let d = 0; Object.values(P).forEach((p) => { const s = new Set(); p.rec.played.forEach((x) => { const k = x.nx + '/' + x.tag; if (s.has(k)) d++; s.add(k); }); }); return d; }
function clear(P) { Object.values(P).forEach((p) => { p.rec.played = []; }); RSENT = {}; BYTES = {}; }
const bridgingOrigins = (p) => { const s = p.inst.state(); return s ? new Set((s.bridging || []).map((x) => x[0])) : new Set(); };
const viaOf = (P, rx, tx) => { const s = P[rx].inst.state(); const l = s && (s.legs || []).find((x) => x.nx === P[tx].nx); return l ? (l.via || '') : ''; };
const legState = (P, rx, tx) => { const s = P[rx].inst.state(); const l = s && (s.legs || []).find((x) => x.nx === P[tx].nx); return l ? l.state : 'sin tramo'; };
function hangAll(P) { Object.values(P).forEach((p) => { try { p.inst.hangup(); } catch (e) {} }); }
function blockAll(P, s) { Object.keys(P).forEach((o) => { if (o !== s) BLOCK.add(key(P[s].nx, P[o].nx)); }); }
function unblockAll(P, s, except) { Object.keys(P).forEach((o) => { if (o !== s && !(except || []).includes(o)) BLOCK.delete(key(P[s].nx, P[o].nx)); }); }
async function firstAfter(P, rx, tx, t0, maxMs) { const end = t0 + maxMs; while (Date.now() < end) { const h = heard(P, rx, tx).find((x) => x.at > t0); if (h) return h.at - t0; await sleep(20); } return null; }

async function forja(P, from, to, by, kind, bytes, seq) { // M («by») cifra con la llave común un paquete del tramo from–to como si fuera de «from»
  const g = P[by].inst.gc, l = P[to].inst.gc.legs.get(P[from].nx); if (!g || !l) return false;
  const iv = crypto.getRandomValues(new Uint8Array(12)), ad = new TextEncoder().encode(g.gid + '|' + P[from].nx + '|' + (kind || '') + seq);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ad }, g.cryptoKey, bytes));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  const p = { type: 'vf', c: l.id, s: seq, d: Buffer.from(out).toString('base64') }; if (kind) p.k = kind;
  registry[P[to].nx].onFrame(p, P[by].nx); // llega por el enlace de M (no por el de X)
  return true;
}
function blackhole(P, b, to, keep) { // el puente «b» deja pasar a «to» solo 1 de cada «keep» tramas 's' (o pierde 1 de cada -keep)
  const ble = P[b].inst.ble, orig = ble._sendMessageNative.bind(ble); let n = 0;
  ble._sendMessageNative = function (link, json) {
    const toNx = String(link).indexOf('lan:') === 0 ? String(link).slice(4) : String(link);
    if (_n(toNx) === P[to].nx && json.indexOf('"k":"s"') >= 0) { n++; if (keep > 0 ? n % keep !== 0 : n % -keep === 0) return Promise.resolve(); }
    return orig(link, json);
  };
}
const selOf = (P, rx, tx) => { const g = P[rx].inst.gc, s = g && g.bsel && g.bsel[P[tx].nx]; return s ? s.b : ''; };
const nameOf = (P, nx) => Object.keys(P).find((k) => P[k].nx === nx) || nx || '-';
async function n1(r, keep, tag) {
  const P = await call(['B', 'X', 'Y', 'S'], [['X', 'Y']]);
  power(P.B, 100, true); power(P.S, 50, false);
  await speak(P, ['B', 'X', 'Y', 'S'], 6000);
  const b0 = selOf(P, 'Y', 'X'); r[tag + '_puente0'] = nameOf(P, b0);
  const bn = nameOf(P, b0); if (!P[bn]) { r[tag] = false; hangAll(P); await sleep(150); return; }
  const voz = speak(P, ['X'], 4500, 60);
  blackhole(P, bn, 'Y', keep);
  const t0 = Date.now(); let ms = null;
  while (Date.now() - t0 < 4000) { if (selOf(P, 'Y', 'X') !== b0) { ms = Date.now() - t0; break; } await sleep(20); }
  await voz;
  r[tag + '_ms'] = ms; r[tag + '_puente'] = nameOf(P, selOf(P, 'Y', 'X'));
  r[tag] = (keep > 0 || keep === -3) ? (ms !== null && ms < 2000) : ms === null;
  hangAll(P); await sleep(150);
}
async function n2(r) {
  const P = await call(['B', 'X', 'Y', 'M'], [['X', 'Y']]);
  power(P.B, 100, true); power(P.M, 50, false);
  await speak(P, ['B', 'X', 'Y', 'M'], 4000);
  for (let i = 0; i < 3; i++) await forja(P, 'X', 'Y', 'M', 'c', new TextEncoder().encode(JSON.stringify({ mv: 1, q: 100, h: [], p: {} })), 900200 + i);
  await sleep(100);
  const g = P.Y.inst.gc;
  r.N2_oldVer = !!(g.oldVer && g.oldVer[P.X.nx]);
  r.N2 = !r.N2_oldVer;
  hangAll(P); await sleep(150);
}
async function v(r) { // versión vieja: ni llave por tramo ni marcas (stub como el old3341 de gcpuente9)
  const old = (P) => { const b = P.O.inst; b._markState = (o) => { o.mv = 1; return o; }; b._markPeer = (leg) => { leg.peerMark = false; }; if (b._legKey) b._legKey = () => Promise.resolve(null); };
  const P = await call(['A', 'O', 'C'], [], { pre: old });
  await speak(P, ['A', 'O', 'C'], 3000); clear(P);
  await speak(P, ['A', 'O', 'C'], 2000); await sleep(200);
  r.V_A_oye_O = heard(P, 'A', 'O').length; r.V_O_oye_A = heard(P, 'O', 'A').length; r.V_C_oye_A = heard(P, 'C', 'A').length;
  r.V = r.V_A_oye_O >= 25 && r.V_O_oye_A >= 25 && r.V_C_oye_A >= 25 && dups(P) === 0;
  hangAll(P); await sleep(150);
}
(async () => {
  const r = { prueba: 'gcpuentenegro2' };
  await n1(r, 3, 'N1');
  await n1(r, -4, 'N1b');
  await n1(r, -3, 'N1c');
  await n2(r);
  await v(r);
  r.resultado = r.N1 && r.N1b && r.N1c && r.N2 && r.V ? 'OK' : 'FALLO';
  console.log('GCPUENTENEGRO2 ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCPUENTENEGRO2 ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
