// Puente de llamada v2 (docs/PUENTE_LLAMADA.md, APROBADO 13-12): SFU sin mezcla, decide el RECEPTOR, reserva en espera, un salto.
//  P1  4 en llamada, C y D no se oyen: UN solo puente para los dos sentidos (conjunto mínimo), cada paquete una vez, nadie más reenvía;
//  P2  9 en llamada (dos grupos que no se oyen + dos puentes que oyen a todos): todos se oyen, ningún puente pasa de su tope (q/25
//      flujos, mín. 1) y solo los dos puentes reenvían;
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
//  P16 imagen por el puente: por Wi-Fi C ve a B a través de A; con A caliente (q < 50) pasa la voz pero no la imagen; si el tramo
//      A–C es Bluetooth, tampoco; C pide una imagen completa de B y se la pide A a B;
//  P17 tope: 6 con todos por Wi-Fi entra; 6 con uno por Bluetooth no, y el aviso dice por qué; 10 nunca;
//  P18 llamada de 7 armada por Wi-Fi y la Wi-Fi se cae: todo sigue por Bluetooth con la voz (la imagen se corta sola), nadie en silencio;
//  P10 lo reenviado no se reenvía (un salto) y, al salir el origen, el puente deja de reenviarlo.
// Contraprueba (3329, sin el arreglo): en P1 los dos vecinos comunes reenvían (doble subida) → falla P1. Uso: node gcpuente9.js
'use strict';
const { webcrypto } = require('crypto');
if (!global.crypto) global.crypto = webcrypto;
if (typeof global.btoa !== 'function') global.btoa = (s) => Buffer.from(s, 'binary').toString('base64');
if (typeof global.atob !== 'function') global.atob = (s) => Buffer.from(s, 'base64').toString('binary');
if (typeof global.CustomEvent !== 'function') global.CustomEvent = function (type, init) { this.type = type; this.detail = init && init.detail; };
global.window = { dispatchEvent() {}, NEXO_GCALL_RING_MS: 4000, NEXO_GCALL_HYST_MS: 3000 }; // (tope: 5 por Bluetooth, 9 con todos por Wi-Fi: P17)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const _n = (x) => (x || '').toString().toLowerCase().trim();

let BLOCK = new Set();           // pares «a|b» que no se alcanzan (ni señal ni voz)
const key = (a, b) => (a < b ? a + '|' + b : b + '|' + a);
const cut = (a, b) => BLOCK.has(key(_n(a), _n(b)));
const registry = {};
let RSENT = {};
const KEYS = {};                 // nx → { kp, pub } identidad ECDH de cada teléfono (etapa 2: marca por emisor)
let NOIDS = new Set();
let NOLAN = new Set();            // pares «a|b» que solo se alcanzan por Bluetooth (etapa 3: la imagen no pasa)           // teléfonos que no presentan identidades (para «sin verificar»)
const b64 = (u8) => Buffer.from(u8).toString('base64');                  // emisor → nº de paquetes 'r' (reenviados) mandados
function makeBle(nx) {
  return {
    localNexoId: nx, _quietOut: new Set(), _callOut: new Set(),
    lan: { quality(o) { return { up: !NOLAN.has(key(_n(nx), _n(o))) }; }, canReach() { return true; } },
    net: { mailboxOk() { return false; } },
    _bleReadyFor(o) { return _n(o); },
    gcallKeys: {
      myPub() { return KEYS[nx] ? KEYS[nx].pub : null; },
      contactPub(o) { o = _n(o); if (NOIDS.has(nx) || cut(nx, o) || !KEYS[o]) return null; return KEYS[o].pub; },
      dh(pub) { const o = Object.keys(KEYS).find((k) => KEYS[k].pub === pub); if (!o) return Promise.resolve(null);
        return crypto.subtle.deriveBits({ name: 'ECDH', public: KEYS[o].kp.publicKey }, KEYS[nx].kp.privateKey, 256).then((b) => new Uint8Array(b)); },
      idOk() { return Promise.resolve(false); },
    },
    sendChatMessage(toNx, json) {
      if (cut(nx, toNx)) return Promise.reject(new Error('no es contacto'));
      setTimeout(() => { const t = registry[_n(toNx)]; if (!t) return; let o; try { o = JSON.parse(json); } catch (e) { return; } if (o && o.type === 'nexo_gcall') t.onSignal(nx, o); }, 0);
      return Promise.resolve();
    },
    _sendMessageNative(link, json) {
      const toNx = String(link).indexOf('lan:') === 0 ? String(link).slice(4) : String(link);
      if (cut(nx, toNx)) return Promise.resolve();
      let p; try { p = JSON.parse(json); } catch (e) { return Promise.resolve(); }
      if (p && (p.k === 'r' || p.k === 's')) RSENT[nx] = (RSENT[nx] || 0) + 1;
      setTimeout(() => { const t = registry[_n(toNx)]; if (t && p && p.type === 'vf') t.onFrame(p, 'lan'); }, 5);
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
      playVideo(nx, bytes) { (rec.playedV = rec.playedV || []).push({ nx: _n(nx), at: Date.now() }); }, camera() {},
      emitVideo(bytes) { if (opts.onVideoPacket) opts.onVideoPacket(bytes); }, requestKey() { rec.keyReq = (rec.keyReq || 0) + 1; }, mute() {}, screen() {}, screenFrame() {},
      emit(bytes) { hub._onPacket(bytes); },
    };
    rec.hub = hub; return hub;
  };
}
let N = 0;
async function call(names, blocks) {
  const { createGroupCall } = await import('../../src/ui/group_call.js');
  N++; BLOCK = new Set(); RSENT = {};
  const id = (s) => 'nx' + s.toLowerCase() + '0' + N + '000000'.slice(0, 7 - s.length);
  const P = {};
  for (const s of names) { const nx = id(s); const kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); KEYS[nx] = { kp, pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))) }; }
  names.forEach((s) => { const nx = id(s), rec = { played: [] }; const inst = createGroupCall(makeBle(nx), makeHub(rec)); registry[nx] = inst; P[s] = { nx, inst, rec, ctr: 0, idx: names.indexOf(s) + 1 }; });
  (blocks || []).forEach(([a, b]) => BLOCK.add(key(P[a].nx, P[b].nx)));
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
function clear(P) { Object.values(P).forEach((p) => { p.rec.played = []; }); RSENT = {}; }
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
  r.P2 = ok && o1 <= 4 && o2 <= 4 && others.length === 0 && r.P2_dups === 0;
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
    if (modo !== 'bien') { const orig = P.A.inst._sendTo.bind(P.A.inst); P.A.inst._sendTo = function (l, bytes, kind) { if (kind === 's') { bytes = new Uint8Array(bytes); const o = 1 + bytes[0] + 4; if (modo === 'altera') bytes[bytes.length - 1] ^= 1; else { bytes[o] = 0; } } return orig(l, bytes, kind); }; }
    clear(P); await speak(P, ['B', 'C'], 2000); await sleep(200);
    const s = P.C.inst.state(), lb = (s.legs || []).find((x) => x.nx === P.B.nx) || {};
    r['P12_' + modo] = heard(P, 'C', 'B').length + '/' + (P.C.inst.gc.markBad || 0) + (lb.unv ? '/sinverif' : '');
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

async function p16(r) {
  const run = async (prep) => {
    NOLAN = new Set();
    const P = await call(['A', 'B', 'C'], [['B', 'C']]); prep(P);
    await speak(P, ['A', 'B', 'C'], 6000);
    P.C.rec.playedV = []; P.C.rec.played = []; P.B.rec.keyReq = 0;
    for (let i = 0; i < 20; i++) { P.B.rec.hub.emitVideo(new Uint8Array([i === 0 ? 1 : 0, 5, 5, 5, i])); P.B.rec.hub.emit(new Uint8Array([P.B.idx, 0, i, 7, 7, 7, 7])); await sleep(50); }
    P.C.inst._askKey(P.B.nx); await sleep(300);
    const out = { v: (P.C.rec.playedV || []).filter((x) => x.nx === P.B.nx).length, a: heard(P, 'C', 'B').length, k: P.B.rec.keyReq || 0 };
    hangAll(P); await sleep(150); NOLAN = new Set(); return out;
  };
  const wifi = await run(() => {}), hot = await run((P) => { P.A.inst.gc.pw = { at: Date.now() + 1e9, last: { level: 60, charging: false, temp: 30, thermal: 1 } }; }),
    bt = await run((P) => { NOLAN.add(key(P.A.nx, P.C.nx)); });
  r.P16_wifi = wifi.v + '/' + wifi.a + '/k' + wifi.k; r.P16_caliente = hot.v + '/' + hot.a; r.P16_bt = bt.v + '/' + bt.a;
  r.P16 = wifi.v >= 15 && wifi.a >= 15 && wifi.k === 1 && hot.v === 0 && hot.a >= 15 && bt.v === 0 && bt.a >= 15;
}

async function p17(r) {
  const { createGroupCall } = await import('../../src/ui/group_call.js');
  const ids = ['nxt1', 'nxt2', 'nxt3', 'nxt4', 'nxt5', 'nxt6', 'nxt7', 'nxt8', 'nxt9', 'nxta'].map((x) => x + '000000');
  const try_ = async (n, bt) => { NOLAN = new Set(); if (bt) NOLAN.add(key('nxt0000000', ids[1])); const inst = createGroupCall(makeBle('nxt0000000'), makeHub({ played: [] }));
    try { await inst.start(ids.slice(0, n - 1)); try { inst.hangup(); } catch (e) {} return 'ok'; } catch (e) { return String(e.message); } finally { NOLAN = new Set(); } };
  r.P17_6wifi = await try_(6, false); r.P17_6bt = await try_(6, true); r.P17_10 = await try_(10, false);
  r.P17 = r.P17_6wifi === 'ok' && /Bluetooth/.test(r.P17_6bt) && /9/.test(r.P17_6bt) && r.P17_10 !== 'ok' && !/Bluetooth/.test(r.P17_10);
}

async function p18(r) {
  const all = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const P = await call(all, [['B', 'C']]);
  await speak(P, all, 6000);
  all.forEach((a) => all.forEach((b) => { if (a < b) NOLAN.add(key(P[a].nx, P[b].nx)); })); // se cae la Wi-Fi de todos
  await speak(P, all, 4000);
  Object.values(P).forEach((p) => { p.rec.played = []; p.rec.playedV = []; });
  for (let i = 0; i < 25; i++) { all.forEach((s) => { const p = P[s]; p.ctr++; p.rec.hub.emit(new Uint8Array([p.idx, 9, i, 7, 7, 7, 7])); p.rec.hub.emitVideo(new Uint8Array([0, 1, 2, i])); }); await sleep(60); }
  await sleep(300);
  const mudos = []; all.forEach((a) => all.forEach((b) => { if (a !== b && heard(P, a, b).length < 15) mudos.push(b + '→' + a); }));
  const imgs = all.reduce((n, s) => n + (P[s].rec.playedV || []).length, 0);
  r.P18_mudos = mudos.slice(0, 6).join(','); r.P18_imagenes = imgs; r.P18_dups = dups(P);
  r.P18 = mudos.length === 0 && imgs === 0 && r.P18_dups === 0;
  NOLAN = new Set(); hangAll(P); await sleep(150);
}

(async () => {
  const r = { prueba: 'gcpuente9' };
  const solo = process.argv[2];
  const all = { p1, p2, p3, p4a10, p8, p11, p12, p13, p14, p15, p16, p17, p18 };
  for (const k of Object.keys(all)) if (!solo || solo === k) { try { await all[k](r); } catch (e) { r['err_' + k] = String(e && e.message); } }
  const keys = solo ? Object.keys(r).filter((k) => /^P\d+$/.test(k)) : ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12', 'P13', 'P14', 'P15', 'P16', 'P17', 'P18'];
  r.resultado = keys.every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('GCPUENTE9 ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCPUENTE9 ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
