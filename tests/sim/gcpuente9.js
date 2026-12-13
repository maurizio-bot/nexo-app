// Puente de llamada v2 (docs/PUENTE_LLAMADA.md, APROBADO 13-12): SFU sin mezcla, decide el RECEPTOR, reserva en espera, un salto.
//  P1  4 en llamada, C y D no se oyen: UN solo puente para los dos sentidos (conjunto mínimo), cada paquete una vez, nadie más reenvía;
//  P2  9 en llamada (dos grupos que no se oyen + dos puentes que oyen a todos): todos se oyen y solo los dos puentes reenvían (el tope
//      por envíos lo mide C9);
//  P3  batería baja → nunca es puente; sin otro camino, la fila dice «Sin ruta con X» (estado 'noroute') y no «No contestó»;
//  P4  DTX: el que habla calla 3 s → el receptor NO cambia de puente (el latido del emisor en silencio lo sostiene);
//  P5  corte del puente en plena llamada → la voz vuelve por la reserva en < 1 s;
//  P6  vuelve el puente original → no se regresa a él mientras la reserva vaya bien;
//  P7  dos salidas seguidas (cae también la reserva) → la voz vuelve por el tercero en < 1 s;
//  P8  histéresis: otro con q +10 no hace cambiar; con q +20 sostenido ≥ el tiempo de histéresis, sí (sin corte);
//  P9  tras las dos salidas, re-elección sin doble: un puente por sentido, el caído no reenvía, nadie oye doble;
//  P11 peor caso con 9: X e Y no se oyen y los otros 7 sí; se cae el puente tres veces seguidas → cada vez la voz vuelve en < 1 s;
//  P12 marca por emisor: C oye a B por A con la marca verificada; si A altera la voz o quita la marca, C la descarta;
//  P13 sin identidad aceptada (el creador no la presenta y no son contactos): C oye a B, pero la fila dice «sin verificar»;
//  P14 puente tramposo: se traga la voz y finge el latido sin marca → el receptor no le cree y pasa a la reserva en < 1 s;
//  P15 puente nuevo que manda 'r' (sin marca) con voz falsa «de X» → el receptor no la oye;
//  P10 lo reenviado no se reenvía (un salto) y, al salir el origen, el puente deja de reenviarlo.
//  CAMBIOS del coordinador (APROBACIONES 13-12 06:52 y 07:10): C1 puente que nunca marca (con llave: no se oye, fila «sin marca»);
//  C2 identidad falsa del creador (la que sale del ID manda); C3 reingreso (época nueva) + repetición de tramas viejas; C4 enlace
//  asimétrico (latido y marca para quien NO me oye); C5 vistas desfasadas 2 s; C6 vieja+nueva; C7 tope por ENVÍOS por Bluetooth
//  (1 origen → 7 receptores); C8 tope Bluetooth dinámico por pérdidas; C9 bytes/s con 9 por Wi-Fi; (08:42) C10 versiones mezcladas
//  (puente 3341 + mv 2: con llave, solo el mv 2; solo el viejo → la fila nombra al puente); C11 repetición a los 25 s (ventana SRTP);
//  (10:38) C12 origen sin llave ('sin'): C, miembro que NO es el puente elegido, inyecta 's' de X con época falsa y nº 2^32−1 → Y sigue oyendo a X; C13 lo mismo
//  por el puente elegido (cae → reserva), máx 2^32−1, reingreso, directo y época falsa tras 4 s de silencio (DTX).
// Contraprueba (3329, sin el arreglo): en P1 los dos vecinos comunes reenvían (doble subida) → falla P1. Uso: node gcpuente9.js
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

async function p1(r) {
  const P = await call(['A', 'B', 'C', 'D'], [['C', 'D']]);
  await speak(P, ['A', 'B', 'C', 'D'], 6000); clear(P);
  await speak(P, ['C', 'D'], 2000); await sleep(200);
  const pu = Object.keys(P).filter((s) => (RSENT[P[s].nx] || 0) > 0);
  r.P1_C_oye_D = heard(P, 'C', 'D').length; r.P1_D_oye_C = heard(P, 'D', 'C').length; r.P1_hablados = P.C.ctr; r.P1_puentes = pu.join(',');
  r.P1_dups = dups(P); r.P1_r = pu.map((s) => RSENT[P[s].nx]).join(',');
  const sent = 2000 / 60;
  r.P1 = pu.length === 1 && r.P1_dups === 0 && r.P1_C_oye_D >= sent * 0.8 && r.P1_D_oye_C >= sent * 0.8 && RSENT[P[pu[0]].nx] <= r.P1_C_oye_D + r.P1_D_oye_C + 70;
  hangAll(P); await sleep(150);
}
async function p2(r) {
  const L = ['L1', 'L2', 'L3', 'L4'], R = ['R1', 'R2', 'R3'], all = ['X1', 'X2'].concat(L, R);
  const bl = []; L.forEach((a) => R.forEach((b) => bl.push([a, b])));
  const P = await call(all, bl);
  power(P.X1, 100, true); power(P.X2, 100, true);
  await speak(P, all, 9000); clear(P);
  await speak(P, all, 2000); await sleep(200);
  let ok = true; const miss = [];
  L.forEach((a) => R.forEach((b) => { if (heard(P, a, b).length < 15) { ok = false; miss.push(b + '→' + a); } if (heard(P, b, a).length < 15) { ok = false; miss.push(a + '→' + b); } }));
  const o1 = bridgingOrigins(P.X1).size, o2 = bridgingOrigins(P.X2).size;
  const others = Object.keys(P).filter((s) => !s.startsWith('X') && (RSENT[P[s].nx] || 0) > 0);
  r.P2_faltan = miss.slice(0, 6).join(','); r.P2_origenes = o1 + '/' + o2; r.P2_otros = others.join(','); r.P2_dups = dups(P);
  r.P2 = ok && others.length === 0 /* (el tope ahora es por envíos: lo mide C9) */ && r.P2_dups === 0;
  hangAll(P); await sleep(150);
}
async function p3(r) {
  const P = await call(['A', 'B', 'C'], [['B', 'C']]);
  power(P.A, 10, false);
  await speak(P, ['A', 'B', 'C'], 6000); clear(P);
  await speak(P, ['B', 'C'], 1000);
  r.P3_A_reenvia = RSENT[P.A.nx] || 0; r.P3_B_ve_C = legState(P, 'B', 'C'); r.P3_C_ve_B = legState(P, 'C', 'B');
  r.P3 = r.P3_A_reenvia === 0 && r.P3_B_ve_C === 'noroute' && r.P3_C_ve_B === 'noroute' && heard(P, 'B', 'C').length === 0;
  hangAll(P); await sleep(150);
}
async function p4a10(r) {
  // X e Y no se oyen; B (q 90), S (q 80) y T (q 70) oyen a los dos
  const P = await call(['B', 'X', 'Y', 'S', 'T'], [['X', 'Y']]);
  power(P.B, 83, false); power(P.S, 67, false); power(P.T, 50, false);
  await speak(P, ['X', 'Y', 'B', 'S', 'T'], 6000);
  const v0 = viaOf(P, 'Y', 'X'); r.P4_via0 = v0 === P.B.nx ? 'B' : v0;
  // P4: X calla 3 s (DTX)
  let changes = 0; const w = setInterval(() => { if (viaOf(P, 'Y', 'X') !== v0) changes++; }, 100);
  await speak(P, ['Y', 'B', 'S', 'T'], 3000);
  clearInterval(w); r.P4_cambios = changes;
  r.P4 = r.P4_via0 === 'B' && changes === 0;
  // P5: cae B en plena llamada
  const talk = speak(P, ['X', 'Y', 'S', 'T'], 14000, 40);
  await sleep(500); blockAll(P, 'B'); let t0 = Date.now();
  r.P5_ms = await firstAfter(P, 'Y', 'X', t0 + 100, 2000); // (+100: lo que ya iba en el aire por B)
  r.P5_via = viaOf(P, 'Y', 'X') === P.S.nx ? 'S' : viaOf(P, 'Y', 'X');
  r.P5 = r.P5_ms !== null && r.P5_ms + 100 < 1000 && r.P5_via === 'S';
  // P6: vuelve B (q mayor) → no se regresa a él
  unblockAll(P, 'B', ['X', 'Y'].filter(() => false)); BLOCK.add(key(P.X.nx, P.Y.nx));
  await sleep(4500);
  r.P6_via = viaOf(P, 'Y', 'X') === P.S.nx ? 'S' : viaOf(P, 'Y', 'X') === P.B.nx ? 'B' : viaOf(P, 'Y', 'X');
  r.P6 = r.P6_via === 'S';
  // P7: cae también S → T (o B, que volvió) en < 1 s
  blockAll(P, 'S'); t0 = Date.now();
  r.P7_ms = await firstAfter(P, 'Y', 'X', t0 + 100, 2000);
  r.P7 = r.P7_ms !== null && r.P7_ms + 100 < 1000;
  await talk;
  // P9: tras las dos salidas, re-elección sin doble: cada sentido por un solo puente y nadie oye doble
  await speak(P, ['X', 'Y', 'B', 'T'], 2000); clear(P);
  await speak(P, ['X', 'Y'], 2000); await sleep(200);
  const pu = Object.keys(P).filter((s) => (RSENT[P[s].nx] || 0) > 0);
  r.P9_puentes = pu.join(','); r.P9_dups = dups(P); r.P9_Y_oye_X = heard(P, 'Y', 'X').length;
  r.P9 = pu.length >= 1 && pu.length <= 2 && !pu.includes('S') && r.P9_dups === 0 && r.P9_Y_oye_X >= 25;
  hangAll(P); await sleep(150);
}
async function p8(r) {
  const P = await call(['B', 'X', 'Y', 'S'], [['X', 'Y']]);
  power(P.B, 67, false); power(P.S, 67, false); // los dos 80: elige uno (el de id menor)
  await speak(P, ['X', 'Y', 'B', 'S'], 6000);
  const first = viaOf(P, 'Y', 'X'), other = first === P.B.nx ? 'S' : 'B';
  power(P[other], 83, false); // +10 → no cambia
  await speak(P, ['X', 'Y', 'B', 'S'], 5000);
  r.P8_con10 = viaOf(P, 'Y', 'X') === first ? 'igual' : 'cambió';
  power(P[other], 100, true); // +20 sostenido → cambia
  await speak(P, ['X', 'Y', 'B', 'S'], 7000);
  r.P8_con20 = viaOf(P, 'Y', 'X') === P[other].nx ? 'cambió' : 'igual';
  r.P8_dups = dups(P);
  r.P8 = r.P8_con10 === 'igual' && r.P8_con20 === 'cambió' && r.P8_dups === 0;
  // P10: un salto (Z solo oye a S; X no oye a Y ni a Z) y al salir X, nadie sigue reenviando lo suyo
  hangAll(P); await sleep(150);
  const Q = await call(['B', 'X', 'Y'], [['X', 'Y']]);
  await speak(Q, ['X', 'Y', 'B'], 6000);
  Q.X.inst.hangup(); await speak(Q, ['Y', 'B'], 5000);
  r.P10_puente_tras_salir = bridgingOrigins(Q.B).has(Q.X.nx);
  r.P10_Y_ve_X = legState(Q, 'Y', 'X');
  r.P10 = !r.P10_puente_tras_salir && r.P10_Y_ve_X === 'gone';
  hangAll(Q); await sleep(150);
}

async function p11(r) {
  const all = ['B1', 'X', 'Y', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7'];
  const P = await call(all, [['X', 'Y']]);
  const talk = speak(P, all.filter((s) => s !== 'X'), 7000);
  await speak(P, ['X'], 7000); await talk;
  const voz = speak(P, ['X', 'Y'], 9000, 40), ms = [];
  for (let i = 0; i < 3; i++) {
    await sleep(1500);
    const v = viaOf(P, 'Y', 'X'), b = Object.keys(P).find((s) => P[s].nx === v);
    if (!b) { ms.push(null); continue; }
    blockAll(P, b); const t0 = Date.now();
    const m = await firstAfter(P, 'Y', 'X', t0 + 100, 2000); ms.push(m === null ? null : m + 100);
  }
  await voz;
  r.P11_ms = ms.join(','); r.P11_dups = dups(P);
  r.P11 = ms.every((m) => m !== null && m < 1000) && r.P11_dups === 0;
  hangAll(P); await sleep(150);
}

async function p12(r) {
  for (const modo of ['bien', 'altera', 'quita']) {
    const P = await call(['A', 'B', 'C'], [['B', 'C']]);
    await speak(P, ['A', 'B', 'C'], 6000);
    if (modo !== 'bien') { const orig = P.A.inst._sendTo.bind(P.A.inst); P.A.inst._sendTo = function (l, bytes, kind) { if (kind === 's') { bytes = new Uint8Array(bytes); const o = 1 + bytes[0] + 4; if (modo === 'altera') bytes[bytes.length - 1] ^= 1; else { bytes[o + 4] = 0; /* 's' v2: [n][origen][época][nº][1|0][marca]… */ } } return orig(l, bytes, kind); }; }
    clear(P); await speak(P, ['B', 'C'], 2000); await sleep(200);
    const s = P.C.inst.state(), lb = (s.legs || []).find((x) => x.nx === P.B.nx) || {};
    r['P12_' + modo] = heard(P, 'C', 'B').length + '/' + ((P.C.inst.gc.markBad || 0) + (P.C.inst.gc.markNo || 0)) + (lb.unv ? '/sinverif' : '');
    hangAll(P); await sleep(150);
  }
  const [hb, bb] = r.P12_bien.split('/').map(Number), [ha, ba] = r.P12_altera.split('/').map(Number), [hq, bq] = r.P12_quita.split('/').map(Number);
  r.P12 = hb >= 25 && bb === 0 && !/sinverif/.test(r.P12_bien) && ha === 0 && ba >= 25 && hq === 0 && bq >= 25;
}
async function p13(r) {
  NOIDS = new Set();
  const P = await call(['A', 'B', 'C'], [['B', 'C']]);
  NOIDS.add(P.A.nx); // A no presenta a nadie (ni en la invitación ni en su estado)
  P.B.inst.gc.mk = { ids: {}, keys: {}, rid: {} }; P.C.inst.gc.mk = { ids: {}, keys: {}, rid: {} }; // (lo que trajo la invitación, fuera)
  await speak(P, ['A', 'B', 'C'], 6000); clear(P);
  await speak(P, ['B', 'C'], 2000); await sleep(200);
  const s = P.C.inst.state(), lb = (s.legs || []).find((x) => x.nx === P.B.nx) || {};
  r.P13_C_oye_B = heard(P, 'C', 'B').length; r.P13_unv = !!lb.unv;
  r.P13 = r.P13_C_oye_B >= 25 && r.P13_unv === true;
  NOIDS = new Set(); hangAll(P); await sleep(150);
}

async function p14(r) {
  const P = await call(['B', 'X', 'Y', 'S'], [['X', 'Y']]);
  power(P.B, 83, false); power(P.S, 50, false);
  await speak(P, ['B', 'X', 'Y', 'S'], 6000);
  r.P14_via0 = viaOf(P, 'Y', 'X') === P.B.nx ? 'B' : viaOf(P, 'Y', 'X');
  const voz = speak(P, ['X', 'Y', 'S'], 4000, 40);
  await sleep(500);
  const orig = P.B.inst._sendTo.bind(P.B.inst), id = new TextEncoder().encode(P.X.nx); let fs = 0;
  P.B.inst._sendTo = function (l, bytes, kind) { // se traga la voz de X para Y y manda un latido falso sin marca
    if (kind === 's' && l.nx === P.Y.nx) { const f = new Uint8Array(1 + id.length + 4 + 1); f[0] = id.length; f.set(id, 1); new DataView(f.buffer).setUint32(1 + id.length, 900000 + (++fs)); return orig(l, f, 'r'); }
    return orig(l, bytes, kind);
  };
  const t0 = Date.now();
  r.P14_ms = await firstAfter(P, 'Y', 'X', t0 + 100, 2500); await voz;
  r.P14_via = viaOf(P, 'Y', 'X') === P.S.nx ? 'S' : viaOf(P, 'Y', 'X');
  r.P14 = r.P14_via0 === 'B' && r.P14_ms !== null && r.P14_ms + 100 < 1000 && r.P14_via === 'S';
  hangAll(P); await sleep(150);
}

async function p15(r) {
  const P = await call(['B', 'X', 'Y'], [['X', 'Y']]);
  await speak(P, ['B', 'X', 'Y'], 6000);
  const id = new TextEncoder().encode(P.X.nx); clear(P);
  P.Y.inst.gc.markOk = Object.freeze({}); // como si aún no hubiera llegado voz marcada de X (solo cuenta que B es versión nueva)
  for (let i = 0; i < 30; i++) { // B inventa voz de X por el camino viejo
    const f = new Uint8Array(1 + id.length + 4 + 8); f[0] = id.length; f.set(id, 1); new DataView(f.buffer).setUint32(1 + id.length, 800000 + i); f.set([P.X.idx, 250, i, 1, 1, 1, 1, 1], 5 + id.length);
    P.B.inst._sendTo(P.Y.inst.gc ? P.B.inst.gc.legs.get(P.Y.nx) : null, f, 'r'); await sleep(40);
  }
  await sleep(200);
  r.P15_falsos_oidos = heard(P, 'Y', 'X').filter((x) => x.tag.split(':')[1] === '250').length;
  r.P15 = r.P15_falsos_oidos === 0;
  hangAll(P); await sleep(150);
}

// ── CAMBIOS del coordinador (APROBACIONES 13-12 06:52 y 07:10) ──
const legOf = (P, rx, tx) => { const s = P[rx].inst.state(); return (s && (s.legs || []).find((x) => x.nx === P[tx].nx)) || {}; };
async function c1(r) { // puente que NUNCA manda marcadas: con llave del origen, lo que llega sin marca no se oye y la fila dice por qué
  const P = await call(['A', 'B', 'C'], [['B', 'C']], { pre(P) {
    P.A.inst._markFor = () => Promise.resolve(null); // reenvía la voz de los demás, pero nunca con la marca
  } });
  await speak(P, ['A', 'B', 'C'], 6000); clear(P);
  await speak(P, ['B', 'C'], 2000); await sleep(200);
  const lb = legOf(P, 'C', 'B');
  r.C1_C_oye_B = heard(P, 'C', 'B').length; r.C1_sinmarca = !!lb.nomark;
  r.C1 = r.C1_C_oye_B === 0 && r.C1_sinmarca === true;
  hangAll(P); await sleep(150);
}
async function c2(r) { // el creador (A, que hace de puente) presenta una llave FALSA de X y falsifica su voz; S, honesto, trae la verdadera
  const P = await call(['A', 'X', 'Y', 'S'], [['X', 'Y']], { pre(P) {
    IDOK[P.X.nx] = true; // cuenta nueva: el ID de X sale de su llave
    const out = P.A.inst._markIdsOut.bind(P.A.inst);
    P.A.inst._markIdsOut = function () { const o = out(); if (o[P.X.nx]) o[P.X.nx] = KEYS[P.A.nx].pub; return o; };
  } });
  power(P.A, 100, true); power(P.S, 10, false); // S nunca es puente, pero su estado trae la identidad de X
  await speak(P, ['A', 'X', 'Y', 'S'], 6000); clear(P);
  const voz = speak(P, ['X', 'Y'], 2500);
  for (let i = 0; i < 30; i++) { // A inventa voz «de X» con marcas hechas con la llave falsa
    const a = P.A.inst, me = a._nidSelf, lx = a.gc && a.gc.legs.get(P.X.nx);
    if (lx) {
      a._nidSelf = () => P.X.nx;
      const pr = a._markFrame(new Uint8Array([P.X.idx, 250, i, 1, 1, 1, 1, 1]), [P.Y.nx]);
      a._nidSelf = me;
      pr.then((w) => { if (w && a.gc) { const pw = a._markParse(w); if (pw) a._relayW(lx, pw); } }).catch(() => {});
    }
    await sleep(60);
  }
  await voz; await sleep(200);
  const all = heard(P, 'Y', 'X');
  r.C2_falsos = all.filter((x) => x.tag.split(':')[1] === '250').length; r.C2_buenos = all.length - r.C2_falsos; r.C2_unv = !!legOf(P, 'Y', 'X').unv;
  r.C2 = r.C2_falsos === 0 && r.C2_buenos >= 25 && r.C2_unv === false;
  hangAll(P); await sleep(150);
}
async function c3(r) { // reingreso de X (su nº vuelve a 1, época nueva) y el puente repite tramas marcadas viejas
  const P = await call(['B', 'X', 'Y'], [['X', 'Y']]);
  const cap = [], orig = P.B.inst._sendTo.bind(P.B.inst);
  P.B.inst._sendTo = function (l, bytes, kind) { if (kind === 's' && l && l.nx === P.Y.nx && cap.length < 40) cap.push(Uint8Array.from(bytes)); return orig(l, bytes, kind); };
  await speak(P, ['B', 'X', 'Y'], 6000);
  const g = P.X.inst.gc; g.vseq = 0; delete g.vep; // reingreso: el contador vuelve a empezar con época nueva
  clear(P); await speak(P, ['X', 'Y', 'B'], 2000); await sleep(200);
  r.C3_tras_reingreso = heard(P, 'Y', 'X').length;
  const t0 = Date.now(); const ly = P.B.inst.gc.legs.get(P.Y.nx);
  for (const f of cap) { orig(ly, f, 's'); await sleep(20); }
  await sleep(300);
  r.C3_repetidas_oidas = heard(P, 'Y', 'X').filter((x) => x.at > t0).length;
  r.C3 = r.C3_tras_reingreso >= 25 && r.C3_repetidas_oidas === 0 && cap.length > 0;
  hangAll(P); await sleep(150);
}
async function c4(r) { // enlace asimétrico: X oye a Y, Y NO oye a X. En silencio Y no rota de puente; hablando, la voz de X llega marcada
  const P = await call(['B', 'X', 'Y', 'S'], [], { pre(P) { ONEWAY.add(P.X.nx + '>' + P.Y.nx); } });
  power(P.B, 83, false); power(P.S, 50, false);
  await speak(P, ['B', 'X', 'Y', 'S'], 6000);
  const vi = () => { const l = P.Y.inst.gc && P.Y.inst.gc.legs.get(P.X.nx); return (l && l.via) || ''; }; // (el tramo Y–X sigue «activo»: la señal sí pasa)
  const v0 = vi(); let changes = 0;
  const w = setInterval(() => { if (vi() !== v0) changes++; }, 100);
  await speak(P, ['Y', 'B', 'S'], 3000); clearInterval(w);
  clear(P); await speak(P, ['X', 'Y'], 2000); await sleep(200);
  r.C4_via0 = v0 === P.B.nx ? 'B' : v0; r.C4_cambios = changes; r.C4_Y_oye_X = heard(P, 'Y', 'X').length; r.C4_unv = !!legOf(P, 'Y', 'X').unv;
  r.C4 = r.C4_via0 === 'B' && changes === 0 && r.C4_Y_oye_X >= 25 && r.C4_unv === false;
  hangAll(P); await sleep(150);
}
async function c5(r) { // vistas desfasadas 2 s (los estados de A y C llegan tarde): un puente por sentido, sin doble, sin huecos
  const P = await call(['A', 'B', 'C', 'D'], [['C', 'D']], { pre(P) { CDELAY[P.A.nx] = 2000; CDELAY[P.C.nx] = 2000; } });
  await speak(P, ['A', 'B', 'C', 'D'], 8000); clear(P);
  await speak(P, ['C', 'D'], 2000); await sleep(200);
  const pu = Object.keys(P).filter((s) => (RSENT[P[s].nx] || 0) > 0);
  r.C5_puentes = pu.join(','); r.C5_dups = dups(P); r.C5_C_oye_D = heard(P, 'C', 'D').length; r.C5_D_oye_C = heard(P, 'D', 'C').length;
  r.C5 = pu.length >= 1 && pu.length <= 2 && r.C5_dups === 0 && r.C5_C_oye_D >= 25 && r.C5_D_oye_C >= 25;
  hangAll(P); await sleep(150);
}
async function c6(r) { // versión vieja (Y, sin marcas) con nuevas: Y oye a X; lo de Y sin marca no se acepta en X (no hay dato autenticado de Y) y la fila lo dice
  const P = await call(['B', 'X', 'Y'], [['X', 'Y']], { pre(P) { const y = P.Y.inst; y._markState = (o) => o; y._onRelayedS = () => {}; y._markPeer = () => {}; y._markKey = () => Promise.resolve(null); y._markHasId = () => false; } });
  await speak(P, ['B', 'X', 'Y'], 6000); clear(P);
  await speak(P, ['X', 'Y'], 2000); await sleep(200);
  r.C6_Y_oye_X = heard(P, 'Y', 'X').length; r.C6_X_oye_Y = heard(P, 'X', 'Y').length; r.C6_sinmarca = !!legOf(P, 'X', 'Y').nomark;
  r.C6 = r.C6_Y_oye_X >= 25 && r.C6_X_oye_Y === 0 && r.C6_sinmarca === true;
  hangAll(P); await sleep(150);
}
async function c7(r) { // 1 origen → 7 receptores por un puente Bluetooth: el tope cuenta ENVÍOS (origen×receptor), no orígenes
  const R = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6', 'R7'], all = ['X1', 'O'].concat(R); // (invita X1: O no alcanza a los R)
  const P = await call(all, R.map((x) => ['O', x]), { pre(P) { BT.add(P.X1.nx); } });
  power(P.X1, 100, true);
  await speak(P, all, 8000); clear(P);
  const c0 = P.O.ctr; await speak(P, ['O'], 2000); await sleep(200);
  const pk = P.O.ctr - c0, cap = typeof P.X1.inst._bridgeCap === 'function' ? P.X1.inst._bridgeCap() : 99;
  const oyen = R.filter((x) => heard(P, x, 'O').length >= pk * 0.6), sinRuta = R.filter((x) => legState(P, x, 'O') === 'noroute');
  r.C7_envios_por_paquete = +((RSENT[P.X1.nx] || 0) / pk).toFixed(2); r.C7_tope = cap; r.C7_oyen = oyen.length; r.C7_sin_ruta = sinRuta.length;
  r.C7_bytes_s = Math.round((BYTES[P.X1.nx] || 0) / 2.2);
  const g1 = P.X1.inst.gc; r.C7_envios = g1.bsent; r.C7_a_O = g1.bserve && g1.bserve[P.O.nx] ? g1.bserve[P.O.nx].size : 0;
  // 1 origen → 7 receptores son 7 envíos: el puente nunca pasa de su tope (Bluetooth: arranca en 2 y sube solo sin pérdidas, máx. 8)
  // y los que no caben dicen «Sin ruta»; el reparto es parejo por origen: la voz de O llega al menos a uno
  r.C7 = cap < 7 && g1.bsent <= cap && r.C7_envios_por_paquete <= cap * 1.1 && r.C7_a_O >= 1 && r.C7_a_O <= cap && sinRuta.length >= R.length - cap - 1;
  hangAll(P); await sleep(150);
}
async function c8(r) { // tope Bluetooth dinámico por medición: con pérdidas >5 % baja; sin pérdidas y con demanda, vuelve a subir
  const all = ['X1', 'O', 'R1', 'R2'];
  const P = await call(all, [['O', 'R1'], ['O', 'R2']], { pre(P) { BT.add(P.X1.nx); } });
  power(P.X1, 100, true);
  await speak(P, all, 6000);
  const fn = typeof P.X1.inst._bridgeCap === 'function', c0 = fn ? P.X1.inst._bridgeCap() : -1;
  DROP[P.X1.nx + '>' + P.R1.nx] = 0.2;
  await speak(P, all, 6000); const c1v = fn ? P.X1.inst._bridgeCap() : -1;
  DROP = {};
  await speak(P, all, 9000); const c2v = fn ? P.X1.inst._bridgeCap() : -1;
  r.C8_topes = c0 + '→' + c1v + '→' + c2v;
  r.C8 = fn && c1v < c0 && c2v > c1v;
  hangAll(P); await sleep(150);
}
async function c9(r) { // bytes/s con 9 por Wi-Fi (P2): ningún puente pasa de su tope de envíos y lo dice la medición
  const L = ['L1', 'L2', 'L3', 'L4'], R = ['R1', 'R2', 'R3'], all = ['X1', 'X2'].concat(L, R);
  const bl = []; L.forEach((a) => R.forEach((b) => bl.push([a, b])));
  const P = await call(all, bl);
  power(P.X1, 100, true); power(P.X2, 100, true);
  await speak(P, all, 9000); clear(P);
  const c0 = P.L1.ctr; await speak(P, all, 2000); await sleep(200);
  const pk = P.L1.ctr - c0, cap1 = typeof P.X1.inst._bridgeCap === 'function' ? P.X1.inst._bridgeCap() : 0;
  r.C9_bytes_s = Math.round((BYTES[P.X1.nx] || 0) / 2.2) + '/' + Math.round((BYTES[P.X2.nx] || 0) / 2.2);
  r.C9_envios = +((RSENT[P.X1.nx] || 0) / pk).toFixed(1) + '/' + +((RSENT[P.X2.nx] || 0) / pk).toFixed(1); r.C9_tope = cap1;
  r.C9 = cap1 > 0 && (RSENT[P.X1.nx] || 0) / pk <= cap1 * 1.1 && (RSENT[P.X2.nx] || 0) / pk <= cap1 * 1.1;
  hangAll(P); await sleep(150);
}

async function c10(r) { // versiones mezcladas (08:42 punto 1): un puente 3341 (marcas mv 1 → como viejo) y otro mv 2: con la llave de X, solo el mv 2
  const old3341 = (P) => { const b = P.B.inst; b._markState = (o) => { o.mv = 1; return o; }; b._markPeer = (leg) => { leg.peerMark = false; }; };
  let P = await call(['B', 'X', 'Y', 'S'], [['X', 'Y']], { pre: old3341 });
  power(P.B, 100, true); power(P.S, 50, false); // B tiene más q: sin el arreglo se le elige
  await speak(P, ['B', 'X', 'Y', 'S'], 6000); clear(P);
  await speak(P, ['X', 'Y'], 2000); await sleep(200);
  const vi = () => { const l = P.Y.inst.gc && P.Y.inst.gc.legs.get(P.X.nx); return l ? (l.via || '') : ''; };
  const lx = legOf(P, 'Y', 'X');
  r.C10_via = vi() === P.S.nx ? 'S' : vi() === P.B.nx ? 'B' : vi(); r.C10_Y_oye_X = heard(P, 'Y', 'X').length; r.C10_nomark = !!lx.nomark;
  hangAll(P); await sleep(150);
  P = await call(['B', 'X', 'Y'], [['X', 'Y']], { pre: old3341 }); // solo el 3341: la fila nombra al PUENTE, no culpa a X
  power(P.B, 100, true);
  await speak(P, ['B', 'X', 'Y'], 6000); await sleep(200);
  const l2 = legOf(P, 'Y', 'X');
  r.C10_solo_viejo = (l2.oldvia === P.B.nx ? 'B' : (l2.oldvia || '-')) + '/' + (l2.nomark ? 'culpa_origen' : 'ok');
  r.C10 = r.C10_via === 'S' && r.C10_Y_oye_X >= 25 && !r.C10_nomark && r.C10_solo_viejo === 'B/ok';
  hangAll(P); await sleep(150);
}
async function c11(r) { // repetición a los 25 s (08:42 punto 2): una trama marcada vieja que el puente vuelve a mandar no se oye
  const P = await call(['B', 'X', 'Y'], [['X', 'Y']]);
  const cap = [], orig = P.B.inst._sendTo.bind(P.B.inst);
  P.B.inst._sendTo = function (l, bytes, kind) { if (kind === 's' && l && l.nx === P.Y.nx && cap.length < 30) cap.push(Uint8Array.from(bytes)); return orig(l, bytes, kind); };
  await speak(P, ['B', 'X', 'Y'], 4000);
  await speak(P, ['X'], 25000, 20); // tramas de 20 ms (Opus): en 25 s, 1250 tramas (la lista vieja guardaba 1000)
  await sleep(300); // (que llegue lo que aún iba en el aire)
  const t0 = Date.now(), ly = P.B.inst.gc.legs.get(P.Y.nx);
  for (const f of cap) { orig(ly, f, 's'); await sleep(20); }
  await sleep(300);
  r.C11_capturadas = cap.length; r.C11_repetidas_oidas = heard(P, 'Y', 'X').filter((x) => x.at > t0).length;
  r.C11 = cap.length > 0 && r.C11_repetidas_oidas === 0;
  hangAll(P); await sleep(150);
}

async function c12(r) { // CAMBIO 10:38: sin marca verificable, solo el puente elegido (o su reserva) y época nueva / salto solo con 'ok' o directo
  NOIDS = new Set();
  const P = await call(['A', 'X', 'Y', 'C'], [['X', 'Y']]);
  NOIDS.add(P.A.nx); // nadie presenta a X: Y no tiene su llave → 'sin'
  P.Y.inst.gc.mk = { ids: {}, keys: {}, rid: {} };
  power(P.A, 100, true); power(P.C, 10, false); // C con batería baja: nunca es el puente (P3)
  await speak(P, ['A', 'X', 'Y', 'C'], 6000); clear(P);
  await speak(P, ['X', 'Y'], 2000); await sleep(200);
  r.C12_antes = heard(P, 'Y', 'X').length;
  const ly = P.C.inst.gc && P.C.inst.gc.legs.get(P.Y.nx), on = new TextEncoder().encode(P.X.nx);
  const forja = (ep, vseq) => { const b = new Uint8Array(1 + on.length + 13 + 8); b[0] = on.length; b.set(on, 1); const dv = new DataView(b.buffer, 1 + on.length, 8); dv.setUint32(0, ep); dv.setUint32(4, vseq); b[1 + on.length + 8] = 0; b.fill(9, 1 + on.length + 13); return b; };
  for (let i = 0; i < 5; i++) { if (ly) P.C.inst._sendTo(ly, forja(0x7A7A7A00 + i, 1 + i), 's'); await sleep(30); }
  const st = P.Y.inst.gc && P.Y.inst.gc.vs && P.Y.inst.gc.vs[P.X.nx];
  if (ly && st) P.C.inst._sendTo(ly, forja(st.ep, 0xFFFFFFFF), 's');
  await sleep(100); clear(P);
  await speak(P, ['X'], 2000); await sleep(200);
  r.C12_despues = heard(P, 'Y', 'X').length; r.C12_falsas_oidas = heard(P, 'Y', 'X').filter((x) => x.tag === '9:9:9').length;
  r.C12 = r.C12_antes >= 25 && r.C12_despues >= 25;
  NOIDS = new Set(); hangAll(P); await sleep(150);
}

// C13 (APROBACIONES cd35449/882c1aa, 13-12 10:43): origen SIN llave ('sin'). Una 's' falsa de cualquier tramo no cambia la época ni sube
// el máximo: sin marca verificable, solo se acepta del puente elegido o su reserva (g.bsel), y lo que mete un tramo sin marca no calla
// al origen por otro camino (directo o reserva). Casos: a) C (no es puente) inyecta época falsa; b) C inyecta máx 2^32−1 en la época
// buena; c) el PUENTE elegido inyecta época falsa y luego cae → por la reserva se oye; d) reingreso real de X (época nueva) se oye;
// e) tras lo de c, X vuelve directo → se oye; f) X calla 4 s (DTX), el puente elegido mete época falsa y cae → por la
// reserva y por directo se vuelve a oír (sin llave, lo que mete un tramo sin marca no marca «vieja» la época buena).
function fakeS(originNx, ep, vseq, i) {
  const id = new TextEncoder().encode(originNx), f = new Uint8Array(1 + id.length + 13 + 8), o = 1 + id.length, dv = new DataView(f.buffer);
  f[0] = id.length; f.set(id, 1); dv.setUint32(o, ep >>> 0); dv.setUint32(o + 4, vseq >>> 0); f[o + 8] = 0; f.set([9, 251, i & 255, 1, 1, 1, 1, 1], o + 13);
  return f;
}
const realHeard = (P, rx, tx, t0) => heard(P, rx, tx).filter((x) => x.at > t0 && x.tag.split(':')[1] !== '251').length;
async function c13(r) {
  const noKey = (P) => { const y = P.Y.inst, mk = y._markKey.bind(y), hi = y._markHasId.bind(y);
    y._markKey = (nx) => (nx === P.X.nx ? Promise.resolve(null) : mk(nx)); y._markHasId = (nx) => (nx === P.X.nx ? false : hi(nx)); };
  const P = await call(['B', 'X', 'Y', 'S', 'C'], [['X', 'Y']], { pre: noKey });
  power(P.B, 83, false); power(P.S, 50, false); power(P.C, 10, false); // C nunca es puente (batería baja)
  await speak(P, ['B', 'X', 'Y', 'S', 'C'], 6000);
  delete P.Y.inst.gc.bsel[P.X.nx]; await speak(P, ['B', 'X', 'Y', 'S', 'C'], 1500); // se vuelve a elegir con las baterías ya puestas
  const bs = () => (P.Y.inst.gc.bsel || {})[P.X.nx] || {};
  r.C13_puente = (bs().b === P.B.nx ? 'B' : (bs().b || '-')) + '/' + (bs().r === P.S.nx ? 'S' : (bs().r || '-'));
  const lyC = P.C.inst.gc.legs.get(P.Y.nx), lyB = P.B.inst.gc.legs.get(P.Y.nx);
  // a) C inyecta época falsa
  for (let i = 0; i < 5; i++) { P.C.inst._sendTo(lyC, fakeS(P.X.nx, 0xdeadbeef, 1 + i, i), 's'); await sleep(10); }
  let t0 = Date.now(); await speak(P, ['B', 'X', 'Y', 'S', 'C'], 2000); await sleep(200);
  r.C13a_Y_oye_X = realHeard(P, 'Y', 'X', t0); r.C13a_falsos = heard(P, 'Y', 'X').filter((x) => x.tag.split(':')[1] === '251').length;
  // b) C inyecta el máximo en la época buena
  const ep = P.X.inst.gc.vep;
  P.C.inst._sendTo(lyC, fakeS(P.X.nx, ep, 0xffffffff, 1), 's'); await sleep(50);
  t0 = Date.now(); await speak(P, ['B', 'X', 'Y', 'S', 'C'], 2000); await sleep(200);
  r.C13b_Y_oye_X = realHeard(P, 'Y', 'X', t0);
  // c) el puente B inyecta época falsa y máx, y luego cae: por la reserva S se oye
  for (let i = 0; i < 5; i++) { P.B.inst._sendTo(lyB, fakeS(P.X.nx, 0xbadbad, 0xfffffff0 + i, i), 's'); await sleep(10); }
  P.B.inst._sendTo(lyB, fakeS(P.X.nx, ep, 0xffffffff, 7), 's'); await sleep(50);
  blockAll(P, 'B');
  const voz = speak(P, ['X', 'Y', 'S', 'C'], 4000); t0 = Date.now(); await voz; await sleep(200);
  r.C13c_via = viaOf(P, 'Y', 'X') === P.S.nx ? 'S' : viaOf(P, 'Y', 'X'); r.C13c_Y_oye_X = realHeard(P, 'Y', 'X', t0 + 1500);
  // d) reingreso real de X (época nueva, nº desde 1) sin llave: se oye
  const gx = P.X.inst.gc; gx.vseq = 0; delete gx.vep;
  t0 = Date.now(); await speak(P, ['X', 'Y', 'S', 'C'], 2000); await sleep(200);
  r.C13d_Y_oye_X = realHeard(P, 'Y', 'X', t0);
  // e) X vuelve directo con Y: se oye
  BLOCK.delete(key(P.X.nx, P.Y.nx));
  t0 = Date.now(); await speak(P, ['X', 'Y', 'S', 'C'], 3000); await sleep(200);
  r.C13e_Y_oye_X = realHeard(P, 'Y', 'X', t0 + 1000);
  // f) X calla 4 s (DTX) y el puente S (ahora el elegido) mete una época falsa; luego S cae y X vuelve directo
  BLOCK.add(key(P.X.nx, P.Y.nx)); unblockAll(P, 'B'); power(P.B, 83, false);
  await speak(P, ['B', 'X', 'Y', 'S', 'C'], 4000);
  const cb = () => { const b = (P.Y.inst.gc.bsel || {})[P.X.nx]; return b ? b.b : ''; };
  const sel = cb(), selK = Object.keys(P).find((k) => P[k].nx === sel) || '-';
  await speak(P, ['B', 'Y', 'S', 'C'], 4000); // X calla
  const lyS = sel && P[selK] ? P[selK].inst.gc.legs.get(P.Y.nx) : null;
  for (let i = 0; i < 5; i++) { if (lyS) P[selK].inst._sendTo(lyS, fakeS(P.X.nx, 0x5eed5eed, 1 + i, i), 's'); await sleep(10); }
  await sleep(50); blockAll(P, selK); BLOCK.add(key(P.X.nx, P.Y.nx));
  t0 = Date.now(); await speak(P, ['X', 'Y'].concat(['B', 'S', 'C'].filter((k) => k !== selK)), 4000); await sleep(200);
  r.C13f_puente = selK; r.C13f_Y_oye_X_reserva = realHeard(P, 'Y', 'X', t0 + 1500);
  BLOCK.delete(key(P.X.nx, P.Y.nx));
  t0 = Date.now(); await speak(P, ['X', 'Y'].concat(['B', 'S', 'C'].filter((k) => k !== selK)), 3000); await sleep(200);
  r.C13f_Y_oye_X_directo = realHeard(P, 'Y', 'X', t0 + 1000);
  r.C13 = r.C13f_puente !== '-' && r.C13f_Y_oye_X_reserva >= 25 && r.C13f_Y_oye_X_directo >= 25 && r.C13_puente === 'B/S' && r.C13a_Y_oye_X >= 25 && r.C13a_falsos === 0 && r.C13b_Y_oye_X >= 25 && r.C13c_via === 'S' &&
    r.C13c_Y_oye_X >= 25 && r.C13d_Y_oye_X >= 25 && r.C13e_Y_oye_X >= 25;
  hangAll(P); await sleep(150);
}

(async () => {
  const r = { prueba: 'gcpuente9' };
  const solo = process.argv[2];
  const all = { p1, p2, p3, p4a10, p8, p11, p12, p13, p14, p15, c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11, c12, c13 };
  for (const k of Object.keys(all)) if (!solo || solo === k) { try { await all[k](r); } catch (e) { r['err_' + k] = String(e && e.message); } }
  const keys = solo ? Object.keys(r).filter((k) => /^[PC]\d+$/.test(k)) : ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12', 'P13', 'P14', 'P15', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13'];
  r.resultado = keys.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('GCPUENTE9 ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCPUENTE9 ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
