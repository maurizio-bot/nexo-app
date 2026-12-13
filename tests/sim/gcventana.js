// S1b (APROBACIONES 13-12 13:05): ventana débil al ABRIR el tramo. Hasta la primera trama con la llave del tramo (lkOk), lo cifrado con la
// común se aceptaba. Aquí X no le llega a Y en el arranque (enlace X→Y cortado), así que Y nunca vio K_XY; M forja con la común y la
// dirección de X: W1 voz '' · W2 'w' (época falsa, nº máx.) · W3 'c' mv:1 q:100 · W4 'v'. Tras el arreglo (la huella de K_XY va en la
// señal 1-a-1 autenticada): 0 de todo. W5 contraprueba: al abrir X→Y, Y oye a X (con K_XY).
// N (condición de la revisora 13:05): X e Y NO son contactos (sin señal entre ellos; solo los invitó el creador H, se oyen por puente):
// M manda por su sobre un offer «de X» (no abre: la señal se autentica por el remitente E2E) y forja con la común en el tramo X–Y → hoy
// oído; tras el arreglo 0 (un tramo que nunca se abrió no admite tramas directas); Y oye a X por H.
// Harness copiado de gcinyecta.js. Uso: node gcventana.js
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
let NOIDS = new Set(); let NOSIG = new Set(); // NOSIG: pares que no son contactos (la señal 1-a-1 no sale)           // teléfonos que no presentan identidades (para «sin verificar»)
const b64 = (u8) => Buffer.from(u8).toString('base64');                  // emisor → nº de paquetes 'r' (reenviados) mandados
function makeBle(nx) {
  return {
    localNexoId: nx, _quietOut: new Set(), _callOut: new Set(),
    lan: { quality(o) { return { up: !(BT.has(nx) || BT.has(_n(o))) }; }, canReach() { return true; } },
    net: { mailboxOk() { return false; } },
    _bleReadyFor(o) { return (BT.has(nx) || BT.has(_n(o))) ? _n(o) : null; },
    gcallKeys: {
      myPub() { return KEYS[nx] ? KEYS[nx].pub : null; },
      contactPub(o) { o = _n(o); if (NOIDS.has(nx) || cut(nx, o) || NOSIG.has(key(nx, o)) || !KEYS[o]) return null; return KEYS[o].pub; },
      dh(pub) { const o = Object.keys(KEYS).find((k) => KEYS[k].pub === pub); if (!o) return Promise.resolve(null);
        return crypto.subtle.deriveBits({ name: 'ECDH', public: KEYS[o].kp.publicKey }, KEYS[nx].kp.privateKey, 256).then((b) => new Uint8Array(b)); },
      idOk(o, pub) { return Promise.resolve(!!IDOK[_n(o)] && KEYS[_n(o)] && KEYS[_n(o)].pub === pub); },
    },
    sendChatMessage(toNx, json) {
      if (cut(nx, toNx) || NOSIG.has(key(nx, _n(toNx)))) return Promise.reject(new Error('no es contacto'));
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
  registry[P[to].nx].onFrame(p, 'lan:' + P[from].nx); // con la dirección de X (suplantada)
  return true;
}
(async () => {
  const r = { prueba: 'gcventana' };
  let P0 = null;
  const P = await call(['X', 'Y', 'M'], [], { pre: (P) => { P0 = P; ONEWAY.add(P.X.nx + '>' + P.Y.nx); } });
  await speak(P, ['Y', 'M'], 1000);
  const lY = P.Y.inst.gc.legs.get(P.X.nx) || {}; r.lkOk_antes = !!lY.lkOk;
  let vids = 0; P.Y.rec.hub.playVideo = () => { vids++; };
  clear(P);
  for (let i = 0; i < 5; i++) await forja(P, 'X', 'Y', 'M', '', new Uint8Array([P.X.idx, 252, i, 7, 7, 7, 7, 7]), 900000 + i);
  const w = new Uint8Array(9 + 8), dv = new DataView(w.buffer); dv.setUint32(0, 0xfa15e); dv.setUint32(4, 0xffffffff); w[8] = 0; w.set([P.X.idx, 252, 99, 7, 7, 7, 7, 7], 9);
  await forja(P, 'X', 'Y', 'M', 'w', w, 900100);
  await forja(P, 'X', 'Y', 'M', 'c', new TextEncoder().encode(JSON.stringify({ mv: 1, q: 100, h: [], p: {} })), 900200);
  await forja(P, 'X', 'Y', 'M', 'v', new Uint8Array([1, 2, 3, 4]), 900300);
  await sleep(150);
  const l = P.Y.inst.gc.legs.get(P.X.nx) || {};
  r.W1_oidas = heard(P, 'Y', 'X').filter((x) => x.tag.split(':')[1] === '252').length;
  r.W3_q = l.peerQ; r.W3_mv1 = l.peerMark === false || !!(P.Y.inst.gc.oldVer && P.Y.inst.gc.oldVer[P.X.nx]);
  r.W4_video = vids;
  ONEWAY.clear();
  const t0 = Date.now(); await speak(P, ['X', 'Y', 'M'], 2000); await sleep(200);
  r.W5_Y_oye_X = heard(P, 'Y', 'X').filter((x) => x.at > t0 && x.tag.split(':')[1] !== '252').length;
  r.W2_W5 = r.W5_Y_oye_X; r.W5_lkOk = !!(P.Y.inst.gc.legs.get(P.X.nx) || {}).lkOk;
  r.W1 = r.W1_oidas === 0; r.W2 = r.W5_Y_oye_X >= 25; r.W3 = r.W3_q !== 100 && !r.W3_mv1; r.W4 = vids === 0; r.W5 = r.W5_Y_oye_X >= 25 && r.W5_lkOk;
  hangAll(P); await sleep(150);
  const Q = await call(['H', 'X', 'Y', 'M'], [], { pre: (Q) => { NOSIG.add(key(Q.X.nx, Q.Y.nx)); } });
  await speak(Q, ['H', 'X', 'Y', 'M'], 3000); clear(Q);
  let qv = 0; Q.Y.rec.hub.playVideo = () => { qv++; };
  // M manda por SU sobre E2E un offer que dice ser de X (from = X) con la llave de la llamada → no abre el tramo X–Y
  registry[Q.Y.nx].onSignal(Q.M.nx, { type: 'nexo_gcall', op: 'offer', gid: Q.Y.inst.gc.gid, from: Q.X.nx, to: Q.Y.nx, k: Q.Y.inst.gc.key, ts: Date.now() });
  await sleep(50); r.N_offer_abre = !!(Q.Y.inst.gc.legs.get(Q.X.nx) || {}).opened;
  for (let i = 0; i < 5; i++) await forja(Q, 'X', 'Y', 'M', '', new Uint8Array([Q.X.idx, 252, i, 7, 7, 7, 7, 7]), 900000 + i);
  await forja(Q, 'X', 'Y', 'M', 'c', new TextEncoder().encode(JSON.stringify({ mv: 1, q: 100, h: [], p: {} })), 900200);
  await forja(Q, 'X', 'Y', 'M', 'v', new Uint8Array([1, 2, 3, 4]), 900300);
  const t1 = Date.now(); await speak(Q, ['X'], 1500); await sleep(200);
  const lq = Q.Y.inst.gc.legs.get(Q.X.nx) || {};
  r.N_forjadas_oidas = heard(Q, 'Y', 'X').filter((x) => x.tag.split(':')[1] === '252').length; r.N_video = qv; r.N_q = lq.peerQ;
  r.N_Y_oye_X_por_H = heard(Q, 'Y', 'X').filter((x) => x.at > t1 && x.tag.split(':')[1] !== '252').length;
  r.N = !r.N_offer_abre && r.N_forjadas_oidas === 0 && qv === 0 && r.N_q !== 100 && r.N_Y_oye_X_por_H >= 15;
  NOSIG = new Set(); hangAll(Q); await sleep(150);
  r.resultado = r.W1 && r.W2 && r.W3 && r.W4 && r.W5 && r.N && !r.lkOk_antes ? 'OK' : 'FALLO';
  console.log('GCVENTANA ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCVENTANA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
