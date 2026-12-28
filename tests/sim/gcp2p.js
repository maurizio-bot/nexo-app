// F12 (voz y vídeo de grupo por internet) — base: S1 / E-1 (nexo-private seguridad/PRUEBA_DESTRUCTIVA_3341.md, COLA_3341.md §S1): forja de voz DIRECTA con la llave común de la llamada.
// M (miembro de la llamada, con gid + llave común) cifra un paquete del tramo X–Y con AAD de X y se lo manda a Y por SU enlace (M→Y).
//  I1 voz '' (vieja) forjada de X → Y no la oye      I2 'w' forjada (época falsa y nº 2^32−1) → Y no la oye y X NO queda callado
//  I3 'c' forjado (mv:1, q:100) → Y no lo cree      I4 'v' forjado → Y no lo ve
// Harness copiado de gcpuente9.js (mismos teléfonos simulados). Uso: node gcp2p.js
'use strict';
const { webcrypto } = require('crypto');
if (!global.crypto) global.crypto = webcrypto;
if (typeof global.btoa !== 'function') global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
if (typeof global.atob !== 'function') global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
if (typeof global.CustomEvent !== 'function') global.CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail; };
global.window = { dispatchEvent() {}, NEXO_GCALL_RING_MS: 4000, NEXO_GCALL_HYST_MS: 3000, NEXO_GCALL_MAX: 9 }; // (tope de la app: 5; la simulación prueba 9)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const _n = (x) => (x || '').toString().toLowerCase().trim();

let LANUP = new Set(), TOR = new Set(), FAKES = {}, P2PCUT = new Set();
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
    lan: { quality(o) { return { up: LANUP.has(key(nx, _n(o))) }; }, canReach(o) { return LANUP.has(key(nx, _n(o))); } },
    net: { mailboxOk() { return false; }, canReach() { return true; }, torManual() { return TOR.has(nx); } },
    calls: { p2p: { closes: 0, close() { this.closes++; } } },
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
      playVideo() {}, camera() {}, mute() {}, screen() {}, screenFrame() {}, achica(on) { hub.chica = !!on; },
      emit(bytes) { hub._onPacket(bytes); },
    };
    rec.hub = hub; return hub;
  };
}
let N = 0;

// Conexión directa simulada (misma interfaz que CallP2P): offer/answer viajan por la señal de grupo 'rtc' (chat E2E); send entrega al otro con vía «p2p:<nx>»
let PIERDE = null; // F-235: (de, a, paquete) → true: ese no llega
let BIN = false; // F-141: el otro dice que entiende los paquetes en binario
function fakeP2P(nx, opts) {
  const f = { opts, up: new Set(), pend: new Set(), starts: 0, sig: 0, sent: {}, log: [], closed: [],
    enabled() { return !(opts.privacy && opts.privacy()); }, bin() { return BIN; }, ready(o) { return f.up.has(_n(o)); }, trying(o) { return f.pend.has(_n(o)); },
    start(o) { o = _n(o); if (!f.enabled() || f.up.has(o) || f.pend.has(o)) return false; f.starts++; f.pend.add(o); opts.signal(o, { t: 'offer', sdp: 'x', a: '1' }); return true; },
    onSignal(o, s) { o = _n(o); f.sig++; if (s.t === 'offer') { f.up.add(o); opts.signal(o, { t: 'answer', sdp: 'y', a: '1' }); setTimeout(() => opts.onOpen && opts.onOpen(o), 0); } else if (s.t === 'answer') { f.pend.delete(o); f.up.add(o); setTimeout(() => opts.onOpen && opts.onOpen(o), 0); } },
    send(o, str) { o = _n(o); if (!f.up.has(o) || P2PCUT.has(key(nx, o))) return false; f.sent[o] = (f.sent[o] || 0) + 1; f.log.push(str); if (PIERDE && PIERDE(nx, o, str)) return true;
      setTimeout(() => { const t = FAKES[o], reg = registry[o]; if (!t || !reg || !t.up.has(nx) || P2PCUT.has(key(nx, o))) return; if (typeof str !== 'string') { t.opts.onBin(nx, Uint8Array.from(str).buffer); return; } let p; try { p = JSON.parse(str); } catch (e) { return; } reg.onFrame(p, 'p2p:' + nx); }, 3); return true; },
    down(o) { opts.onDown && opts.onDown(_n(o), 'cortó', true); },
    close(o) { o = _n(o); f.up.delete(o); f.pend.delete(o); f.closed.push(o); } };
  FAKES[nx] = f; return f;
}
function cutP2P(a, b) { P2PCUT.add(key(a, b)); [[a, b], [b, a]].forEach(([x, y]) => { const f = FAKES[x]; if (f) { f.up.delete(y); f.pend.delete(y); f.down(y); } }); }

async function call(names, blocks, opt) {
  const { createGroupCall } = await import('../../src/ui/group_call.js');
  N++; LANUP = new Set(); TOR = new Set(); FAKES = {}; P2PCUT = new Set(); BLOCK = new Set(); RSENT = {}; ONEWAY = new Set(); BT = new Set(); DROP = {}; CDELAY = {}; BYTES = {}; IDOK = {};
  const id = (s) => 'nx' + s.toLowerCase() + '0' + N + '000000'.slice(0, 7 - s.length);
  const P = {};
  for (const s of names) { const nx = id(s); const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); KEYS[nx] = { kp, pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))) }; }
  names.forEach((s) => { IDOK[id(s)] = true; }); // cuentas nuevas: el NEXO ID sale de la llave (CAMBIOS 07:10 punto 2)
  names.forEach((s) => { const nx = id(s), rec = { played: [] }; const inst = createGroupCall(makeBle(nx), makeHub(rec)); inst.p2pFactory = (o) => fakeP2P(nx, o); registry[nx] = inst; P[s] = { nx, inst, rec, ctr: 0, idx: names.indexOf(s) + 1 }; });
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

const NOFAKE = { ready: () => false, starts: 0, pend: new Set(), sig: 0, closed: [], sent: {}, log: [] };
const FK = (P, s) => FAKES[P[s].nx] || NOFAKE;
const sent = (P, s, o) => (FK(P, s).sent[P[o].nx] || 0);
async function forjaP2P(P, from, to, by, kind, bytes, seq, via) { // M cifra con la llave común un paquete del tramo from–to y lo entrega como llegado por «via»
  const g = P[by].inst.gc, l = P[to].inst.gc.legs.get(P[from].nx); if (!g || !l) return false;
  const iv = crypto.getRandomValues(new Uint8Array(12)), ad = new TextEncoder().encode(g.gid + '|' + P[from].nx + '|' + (kind || '') + seq);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: ad }, g.cryptoKey, bytes));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  const p = { type: 'vf', c: l.id, s: seq, d: Buffer.from(out).toString('base64') }; if (kind) p.k = kind;
  registry[P[to].nx].onFrame(p, via); return true;
}
(async () => {
  const r = { prueba: 'gcp2p' };
  // P1 / P2: tres lejanos (ninguno con Wi-Fi ni Bluetooth entre sí, solo internet) → la voz y el vídeo llegan en los 3 tramos, por la conexión directa
  let P = await call(['A', 'B', 'C']);
  await sleep(3500); // el tick abre las conexiones directas (el de NEXO ID menor ofrece)
  let vids = { A: 0, B: 0, C: 0 }; ['A', 'B', 'C'].forEach((s) => { P[s].rec.hub.playVideo = () => { vids[s]++; }; });
  clear(P); await speak(P, ['A', 'B', 'C'], 2000); await sleep(150);
  const pares = [['A', 'B'], ['A', 'C'], ['B', 'A'], ['B', 'C'], ['C', 'A'], ['C', 'B']];
  r.P1_voz_en_6_sentidos = pares.every(([rx, tx]) => heard(P, rx, tx).length >= 15);
  ['A', 'B', 'C'].forEach((s) => { P[s].inst._broadcastVideo(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])); }); await sleep(150);
  r.P2_video_por_p2p = vids.A >= 2 && vids.B >= 2 && vids.C >= 2;
  // F-141: en binario la voz y la imagen llegan igual en los 6 sentidos, por la directa y sin nada en JSON; la cuenta de lo gastado las separa
  { BIN = true; clear(P); vids = { A: 0, B: 0, C: 0 }; const n0 = {}; ['A', 'B', 'C'].forEach((s) => { n0[s] = FK(P, s).log.length; });
    await speak(P, ['A', 'B', 'C'], 1500); ['A', 'B', 'C'].forEach((s) => { P[s].inst._broadcastVideo(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])); }); await sleep(150);
    const nuevos = ['A', 'B', 'C'].flatMap((s) => FK(P, s).log.slice(n0[s])), ga = P.A.inst.gc.gasto;
    r.F141_binario = pares.every(([rx, tx]) => heard(P, rx, tx).length >= 10) && Object.values(vids).every((v) => v >= 2) && dups(P) === 0 && nuevos.length >= 60 && nuevos.every((x) => typeof x !== 'string');
    r.F141_cuenta = !!(ga && ga.p2p) && ga.p2p.m.every((x) => x > 0) && ga.p2p.r.every((x) => x > 0) && ga.p2p.m[1] > ga.p2p.m[0];
    BIN = false; }
  // F-235 (lo de F-232, en grupo): por la directa nada se repite y cada imagen se apoya en la anterior. Cuatro sueltas que se pierden hacia B: le llegan
  // todas, en orden y sin pedir ninguna completa (C, igual); y una que no llega nunca: nada que se apoye en ella hasta la completa, en ≤ 1 s
  { const nS = (x) => { const p = JSON.parse(x); return p.k === 'v' ? p.s : null; }; // (aquí van en texto: BIN = false)
    const vis = { B: [], C: [] }; let n = 0, clave = true, pedidas = 0, tira = 0, nunca = false, esa = null;
    ['B', 'C'].forEach((s) => { P[s].rec.hub.playVideo = (nx, b) => { if (_n(nx) === P.A.nx) vis[s].push({ n: b[1] * 256 + b[2], k: b[0], at: Date.now() }); }; });
    P.A.rec.hub.requestKey = () => { clave = true; pedidas++; };
    PIERDE = (de, a, x) => { if (de !== P.A.nx || a !== P.B.nx) return false; const q = nS(x); if (q === null) return false; if (nunca) { if (esa === null) esa = q; return q === esa; } if (tira > 0) { tira--; return true; } return false; };
    const manda = async (cuantas) => { for (let i = 0; i < cuantas; i++) { P.A.inst._broadcastVideo(new Uint8Array([clave ? 1 : 0, n >> 8, n & 255, 4, 5, 6, 7, 8])); n++; clave = false; await sleep(66); } };
    const enOrden = (l) => l.every((x, i) => !i || x.n === l[i - 1].n + 1);
    for (let i = 0; i < 4; i++) { await manda(4); tira = 1; await manda(6); } await sleep(500);
    r.F235_sueltas = vis.B.length === n && vis.C.length === n && enOrden(vis.B) && enOrden(vis.C) && pedidas === 0;
    const d = vis.B.length, t0 = Date.now(); nunca = true; await manda(20); await sleep(500); nunca = false; PIERDE = null;
    const h = vis.B.slice(d); console.log('GCP2P_F235 ' + JSON.stringify({ mandadas: n, B: vis.B.length, C: vis.C.length, pedidas, tras_el_hueco: h.slice(0, 3).map((x) => [x.n, x.k, x.at - t0]) }));
    r.F235_nunca = h.length > 5 && h[0].k === 1 && h[0].at - t0 <= 1000 && enOrden(h) && pedidas === 1 && enOrden(vis.C); }
  // F-141 (3): A manda la imagen pequeña solo si TODOS los que lo ven lo tienen en miniatura; en cuanto uno lo amplía, entera
  { const dice = async (s, ch) => { const l = P[s].inst.gc.legs.get(P.A.nx); l.chica = ch; P[s].inst._sendStateAll(); await sleep(150); };
    await dice('B', true); const uno = !!P.A.rec.hub.chica; await dice('C', true); const todos = P.A.rec.hub.chica === true; await dice('B', false);
    r.F141_miniatura = !uno && todos && P.A.rec.hub.chica === false && !P.B.rec.hub.chica; }
  // R5: dos caminos a la vez (Wi-Fi local + directa): la voz sale por UNO solo, sin duplicar (Wi-Fi primero)
  const antes = sent(P, 'A', 'B'); LANUP.add(key(P.A.nx, P.B.nx)); clear(P); await speak(P, ['A'], 1200); await sleep(100);
  r.R5_un_solo_camino = sent(P, 'A', 'B') === antes && heard(P, 'B', 'A').length >= 8 && dups(P) === 0;
  LANUP.delete(key(P.A.nx, P.B.nx));
  // cae la directa A–B a mitad: el tramo sigue por otro camino (aparece el Wi-Fi) sin cerrar la llamada
  cutP2P(P.A.nx, P.B.nx); LANUP.add(key(P.A.nx, P.B.nx)); clear(P); await speak(P, ['A', 'B'], 1200); await sleep(100);
  r.P3_cae_y_sigue = heard(P, 'B', 'A').length >= 8 && heard(P, 'A', 'B').length >= 8 && P.A.inst.gc.state === 'active';
  // R6: 1-a-1 con el mismo par: cerrar un tramo del grupo no cierra la conexión directa de la 1-a-1 (instancias separadas)
  r.R6_no_comparte = P.A.inst._p2pGet() !== P.A.inst.ble.calls.p2p && P.A.inst.ble.calls.p2p.closes === 0;
  // R1: forja con la llave común: M (C) la hace pasar por el enlace p2p de X (A) o por el suyo → B no la oye
  clear(P);
  for (let i = 0; i < 5; i++) { await forjaP2P(P, 'A', 'B', 'C', '', new Uint8Array([P.A.idx, 252, i, 7, 7, 7, 7, 7]), 910000 + i, 'p2p:' + P.C.nx); await forjaP2P(P, 'A', 'B', 'C', '', new Uint8Array([P.A.idx, 252, i, 7, 7, 7, 7, 7]), 910100 + i, 'p2p:' + P.A.nx); }
  await sleep(100);
  r.R1_forja_no_se_oye = heard(P, 'B', 'A').filter((x) => x.tag.split(':')[1] === '252').length === 0;
  // R2: repetición: un paquete de voz de A grabado en el canal directo A–C y reinyectado 5 veces suena una sola vez
  { const f = FK(P, 'A'); clear(P); const n0 = f.log.length; await speak(P, ['A'], 300); await sleep(60); const pk = JSON.parse(f.log[n0]); // (los dos primeros van al mismo B/C)
    const pc = JSON.parse(f.log.slice(n0).find((s) => JSON.parse(s).c === P.A.inst.gc.legs.get(P.C.nx).id));
    const b4 = heard(P, 'C', 'A').length; for (let i = 0; i < 5; i++) registry[P.C.nx].onFrame(pc, 'p2p:' + P.A.nx); await sleep(60);
    r.R2_repeticion = heard(P, 'C', 'A').length - b4 === 0; }
  // R3: ráfaga de 5000 paquetes por el canal directo A→C en 1 s: se descarta el exceso sin descifrar y la llamada sigue
  { const lc = P.A.inst.gc.legs.get(P.C.nx); const bad = { type: 'vf', c: lc.id, s: 5, d: Buffer.from(crypto.getRandomValues(new Uint8Array(60))).toString('base64') };
    // F-GCP2P (22-12, roja del CI 50923467897): el tope de la app cuenta por segundo de reloj (group_call.js _rateOk: 400 por segundo
    // y camino) y esta prueba lanzaba la ráfaga en cualquier punto del segundo y hablaba enseguida: según dónde cayera, la voz de A
    // compartía segundo con la ráfaga (cupo ya gastado) y de los 1500 ms solo se oía el final. Ahora espera a los HECHOS: la ráfaga
    // sale al empezar un segundo (entera en una ventana: se descartan 4600 justos) y A habla cuando la ventana siguiente ya empezó.
    // Contraprueba: GCP2P_R3_FASE=<ms dentro del segundo> lanza la ráfaga ahí y habla enseguida, como antes.
    const fase = process.env.GCP2P_R3_FASE != null && process.env.GCP2P_R3_FASE !== '' ? Number(process.env.GCP2P_R3_FASE) : null;
    const f0 = fase == null ? 0 : fase; while ((((Date.now() % 1000) - f0) + 1000) % 1000 > 10) await sleep(1);
    const s0 = Math.floor(Date.now() / 1000), d0 = (P.C.inst.gc.rateDrop || 0);
    for (let i = 0; i < 5000; i++) { bad.s = 700000 + i; registry[P.C.nx].onFrame(bad, 'p2p:' + P.A.nx); }
    const drop = (P.C.inst.gc.rateDrop || 0);
    const m3 = { descartados: drop - d0, rafaga_ms: Date.now() - s0 * 1000 - f0 };
    if (fase == null) while (Math.floor(Date.now() / 1000) === s0) await sleep(2);
    clear(P); await speak(P, ['A'], 1500); await sleep(100);
    m3.oidos = heard(P, 'C', 'A').length; console.log('GCP2P_R3 ' + JSON.stringify(m3)); // medidas, fuera del veredicto (que exige todo true)
    r.R3_rafaga_descartada = drop >= 4000 && m3.oidos >= 10; }
  hangAll(P); await sleep(200);
  // c1: sin canal E2E 1-a-1 con el par (no son contactos) NO se abre conexión directa; una señal 'rtc' de un tramo no abierto se ignora
  P = await call(['A', 'B', 'C'], [['B', 'C']]); await sleep(3500);
  r.c1_sin_e2e_no_p2p = !FK(P, 'B').ready(P.C.nx) && !FK(P, 'C').ready(P.B.nx) && !(FK(P, 'B').starts && FK(P, 'B').pend.has(P.C.nx)) && FK(P, 'A').ready(P.B.nx);
  { const f = FK(P, 'C'), s0 = f.sig; registry[P.C.nx].onSignal(P.B.nx, { type: 'nexo_gcall', op: 'rtc', gid: P.C.inst.gc.gid, from: P.B.nx, to: P.C.nx, ts: Date.now(), t: 'offer', sdp: 'x', a: '1' }); await sleep(30);
    r.c1_rtc_de_tramo_no_abierto = f.sig === s0 && !f.ready(P.B.nx); }
  hangAll(P); await sleep(200);
  // k2 (validador): quien sale del roster suelta su p2p y lo que llegue después por ese canal se descarta sin descifrar
  P = await call(['A', 'B', 'C']); await sleep(3500);
  P.A.inst.hangup(); await sleep(400);
  { const gB = P.B.inst.gc, d0 = (gB && gB.goneDrop) || 0; clear(P);
    for (let i = 0; i < 3; i++) { const l = gB.legs.get(P.A.nx); if (l) registry[P.B.nx].onFrame({ type: 'vf', c: l.id, s: 800000 + i, d: Buffer.from(crypto.getRandomValues(new Uint8Array(60))).toString('base64') }, 'p2p:' + P.A.nx); }
    r.k2_salio_descartado = !!gB && (gB.goneDrop || 0) - d0 === 3 && heard(P, 'B', 'A').length === 0 && FK(P, 'B').closed.includes(P.A.nx); }
  hangAll(P); await sleep(200);
  // «Usar Tor siempre»: nadie abre conexión directa (la IP no se enseña) y la llamada sigue por lo que haya
  P = await call(['A', 'B'], [], { pre: (Q) => { TOR.add(Q.A.nx); } }); await sleep(3500);
  r.Tor_no_abre = !FK(P, 'A').ready(P.B.nx) && !FK(P, 'B').ready(P.A.nx) && FK(P, 'A').starts === 0;
  hangAll(P); await sleep(200);
  // c3: terminar la llamada cierra sus conexiones directas (y solo las del grupo)
  P = await call(['A', 'B']); await sleep(3500); const calls0 = P.A.inst.ble.calls.p2p.closes; const fa = FK(P, 'A');
  P.A.inst.hangup(); await sleep(150);
  r.c3_cierra_al_colgar = fa.closed.includes(P.B.nx) && P.A.inst.ble.calls.p2p.closes === calls0; hangAll(P); await sleep(150);
  // CAMBIOS 1 (R7): la directa cae justo al enviar (ready pero send=false): el plan B repite las guardas: sin net: (voz) ni Bluetooth para vídeo
  P = await call(['A', 'B']); await sleep(3500);
  { const nat = []; const ob = P.A.inst.ble._sendMessageNative.bind(P.A.inst.ble); P.A.inst.ble._sendMessageNative = (link, json) => { nat.push(String(link)); return ob(link, json); };
    P2PCUT.add(key(P.A.nx, P.B.nx)); // ready sigue true, send devuelve false
    await speak(P, ['A'], 800); P.A.inst._broadcastVideo(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])); await sleep(100);
    r.R7_plan_B_sin_net = nat.length === 0 && P.A.inst.gc.state === 'active';
    BT.add(P.A.nx); nat.length = 0; P.A.inst._broadcastVideo(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])); await sleep(100);
    r.R7_video_no_por_BT = nat.length === 0;
    await speak(P, ['A'], 400); await sleep(60); r.R7_voz_si_por_BT = nat.length >= 5; BT.delete(P.A.nx); }
  hangAll(P); await sleep(200);
  // CAMBIOS 2 (R8): por la directa de internet SIEMPRE llave de tramo: sin lkOk, la forja con la llave común no se oye
  P = await call(['A', 'B', 'C']); await sleep(3500);
  { const lg = P.B.inst.gc.legs.get(P.A.nx); lg.lkOk = false; lg.lkStrict = undefined; lg.peerLk = false; lg.rxk = null; P.B.inst._lkSigCheck = () => {}; clear(P);
    for (let i = 0; i < 5; i++) await forjaP2P(P, 'A', 'B', 'C', '', new Uint8Array([P.A.idx, 251, i, 7, 7, 7, 7, 7]), 920000 + i, 'p2p:' + P.A.nx);
    await sleep(100); r.R8_p2p_sin_llave_de_tramo_no_entra = heard(P, 'B', 'A').filter((x) => x.tag.split(':')[1] === '251').length === 0 && !(lg.rxk && lg.rxk.a) && lg.lkOk === false; }
  hangAll(P); await sleep(200);
  // CAMBIOS 3: c3 al revés (cerrar la 1-a-1 no cierra la del grupo) y señal rtc de la 1-a-1 (sin gid) / de otro grupo no la consume el grupo
  P = await call(['A', 'B']); await sleep(3500);
  { const fa = FK(P, 'A'), cl0 = fa.closed.length; P.A.inst.ble.calls.p2p.close(P.B.nx); await sleep(50);
    r.c3_inverso_1a1_no_cierra_grupo = fa.closed.length === cl0 && fa.ready(P.B.nx);
    const s0 = fa.sig; registry[P.A.nx].onSignal(P.B.nx, { type: 'nexo_gcall', op: 'rtc', from: P.B.nx, to: P.A.nx, ts: Date.now(), t: 'offer', sdp: 'x', a: '1' });
    registry[P.A.nx].onSignal(P.B.nx, { type: 'nexo_gcall', op: 'rtc', gid: 'otro-grupo', from: P.B.nx, to: P.A.nx, ts: Date.now(), t: 'offer', sdp: 'x', a: '1' }); await sleep(30);
    r.senal_1a1_y_otro_grupo_no_la_consume_el_grupo = fa.sig === s0; }
  hangAll(P); await sleep(150);
  const ks = Object.keys(r).filter((k) => k !== 'prueba');
  r.resultado = ks.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('GCP2P ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCP2P ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
