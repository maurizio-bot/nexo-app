// S6 / R-6 (A12 15-12, diseño APROBADO 15:44): ventana «weak». Harness copiado de gcllave.js. Uso: node gcweak.js
//  W1 un 'c' mv:1 forjado con la llave COMÚN (M) antes de que el tramo X–Y tenga llave propia puede marcar a X «sin marcas» (oldVer);
//     en cuanto X demuestra su llave de tramo (lkOk) esa marca débil se borra (lk es de mv 2: X no es «sin marcas»)
//  W2 una versión vieja de verdad (sin lk, mv:1 por la común) sigue marcada: la compatibilidad no se toca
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
      setTimeout(() => { const t = registry[_n(toNx)]; if (!t) return; let o; try { o = JSON.parse(json); } catch (e) { return; } if (SIN_LS && o) delete o.ls; if (o && o.type === 'nexo_gcall') t.onSignal(nx, o); }, 0);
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
  registry[P[to].nx].onFrame(p, 'lan:' + P[from].nx); // llega como si fuera por el enlace de X (dirección suplantada o camino que no se puede atar)
  return true;
}
var SIN_LS = true; // W1 y W2 miran la ventana de un par SIN secreto de tramo (versión anterior a SEG-PQ2): entre dos nuevas no existe
(async () => {
  const r = { prueba: 'gcweak' };
  const P = await call(['X', 'Y', 'M']);
  const gY = P.Y.inst.gc, lY = gY.legs.get(P.X.nx);
  // ventana inicial: el tramo X–Y de Y aún sin llave propia demostrada
  lY.lkOk = false; lY.lkStrict = false; lY.peerMark = undefined; delete gY.oldVer; 
  await forja(P, 'X', 'Y', 'M', 'c', new TextEncoder().encode(JSON.stringify({ mv: 1, h: [] })), 910000);
  await sleep(60);
  r.W1_marcado_debil = !!(gY.oldVer && gY.oldVer[P.X.nx]);
  // X de verdad (autenticado con su llave de tramo) llega: la marca débil se borra
  await speak(P, ['X', 'Y', 'M'], 1500); await sleep(100);
  r.W1_lk = !!lY.lkOk; r.W1_marca_tras_lk = !!(gY.oldVer && gY.oldVer[P.X.nx]);
  // W2: sin llave de tramo (versión vieja de verdad) la marca se queda
  lY.lkOk = false; lY.lkStrict = false; lY.peerMark = undefined; delete gY.oldVer; gY.oldVerW = {};
  await forja(P, 'X', 'Y', 'M', 'c', new TextEncoder().encode(JSON.stringify({ mv: 1, h: [] })), 910001); await sleep(60);
  r.W2_marcado = !!(gY.oldVer && gY.oldVer[P.X.nx]);
  SIN_LS = false;
  // R1 (roja hoy): sale alguien → la llave común cambia y la vieja (que se lleva el que salió) ya no abre nada tras el margen
  const P2 = await call(['A', 'B', 'C', 'D']); await speak(P2, ['A', 'B', 'C', 'D'], 800);
  const gB = P2.B.inst.gc, vieja = gB.cryptoKey, keyVieja = gB.key;
  P2.D.inst.hangup(); await sleep(900);
  r.R1_rota = gB.key !== keyVieja && !!gB.keyEp; r.R1_todos_misma = [P2.A, P2.B, P2.C].every((p) => p.inst.gc && p.inst.gc.key === gB.key);
  // la nueva abre, la vieja no (pasado el margen de 4 s + el de quien recibe 8 s)
  await sleep(9000);
  const gA = P2.A.inst.gc, lAB = gA.legs.get(P2.B.nx);
  lAB.lkOk = false; lAB.lkStrict = false; lAB.peerMark = undefined; delete gA.oldVer;
  const cViejo = gB.cryptoKey; gB.cryptoKey = vieja; // B (como si fuera el que salió) cifra con la llave vieja
  await forja(P2, 'B', 'A', 'B', 'c', new TextEncoder().encode(JSON.stringify({ mv: 1, h: [] })), 920000); gB.cryptoKey = cViejo;
  await sleep(80); r.R1_vieja_no_abre = !(gA.oldVer && gA.oldVer[P2.B.nx]);
  r.R2_sin_aviso_a_quien_salio = !P2.D.inst.gc;
  hangAll(P2); await sleep(100);
  // R8 (CI rojo agregarvideo #3510): cancelar una invitación que suena (C ya tiene la llave de la invitación) rota la llave como una salida; si no, B (que
  // rota por su respaldo de 5 s al recibir el «leave» de C) y A quedaban con llaves distintas y la reinvitación a C no la veía B
  const P8 = await call(['A', 'B', 'C']); await speak(P8, ['A', 'B', 'C'], 500);
  const g8 = P8.A.inst.gc, k8 = g8.key; g8.legs.get(P8.C.nx).state = 'inviting';
  P8.A.inst.cancelInvite(P8.C.nx); await sleep(900);
  r.R8_rota_al_cancelar = !!g8.keyEp && g8.key !== k8 && P8.B.inst.gc && P8.B.inst.gc.key === g8.key;
  hangAll(P8); await sleep(100);
  // R7 (validador 18:10, r2): quien colgó conoce la llave vieja (g.prevKey dentro de _prevKeyFor): su 'offer' con ella NO lo vuelve a meter al roster
  const P7 = await call(['A', 'B', 'C', 'D']); await speak(P7, ['A', 'B', 'C', 'D'], 600);
  const g7 = P7.A.inst.gc, k7 = g7.key, gid7 = g7.gid, dx = P7.D.nx;
  P7.D.inst.hangup(); await sleep(900); // sale D: se rota la llave (la vieja queda como prevKey 4–8 s)
  const dentro = () => !!P7.A.inst.gc && P7.A.inst.gc.roster.has(dx);
  r.R7_antes = !dentro() && P7.A.inst.gc.key !== k7;
  P7.A.inst.onSignal(dx, { op: 'offer', from: dx, gid: gid7, k: P7.A.inst.gc.prevKey, ts: Date.now() }); const dentroYa = dentro(); await sleep(150);
  r.R7_offer_vieja_descartada = !dentroYa; // (mirar al instante: después el tramo muerto de D lo vuelve a sacar)
  hangAll(P7); await sleep(100);
  // R3 (CAMBIOS 16:02 a): un miembro que NO es el rotador manda 'rekey' → no se acepta
  const P3 = await call(['A', 'B', 'C']); await speak(P3, ['A', 'B', 'C'], 600);
  const ids = ['A', 'B', 'C'].map((k) => P3[k].nx).sort(), noRot = ['A', 'B', 'C'].find((k) => P3[k].nx === ids[2]), otro = ['A', 'B', 'C'].find((k) => P3[k].nx === ids[1]);
  const gO = P3[otro].inst.gc, kO = gO.key;
  // R3 (CAMBIOS 16:30): quien no es del roster no rota la llave
  P3[otro].inst._onRekey('nxzzzzzzzz', { k: 'cd'.repeat(32), ep: 5 }); await sleep(80);
  r.R3_ajeno_ignorado = gO.key === kO && !gO.keyEp;
  // R4 (CAMBIOS 16:02 b): dos rotadores a la vez en la misma época → gana el menor id, todos quedan con la misma llave
  const rot = ['A', 'B', 'C'].find((k) => P3[k].nx === ids[0]), mid = otro;
  const gR = P3[rot].inst.gc; gR.keyEp = 0;
  const lg = P3[mid].inst.gc.legs.get(P3[rot].nx), st0 = lg.state; lg.state = 'gone'; // «mid» ve distinto el roster: cree que el rotador es él
  P3[mid].inst._rekeyIfMine(); P3[rot].inst._rekeyIfMine(); await sleep(4500); lg.state = st0; r.R4_dos_rotaron = !!P3[mid].inst.gc.keyEp && !!gR.keyEp; await sleep(500);
  const ks = ['A', 'B', 'C'].map((k) => P3[k].inst.gc && P3[k].inst.gc.key);
  r.R4_misma_llave = ks.every((k) => k && k === ks[0]);
  // R6 (CAMBIOS 16:37): un tercero con id MAYOR que quien me dio la llave, pero menor que el mío, no me la cambia (misma época)
  { const o3 = ['A', 'B', 'C'].sort((x, y) => (P3[x].nx < P3[y].nx ? -1 : 1)); const [m0, m1, m2] = o3; // m2 recibió de m0 (menor); m1 intenta ep igual con otra llave
    const gm2 = P3[m2].inst.gc; await P3[m2].inst._onRekey(P3[m0].nx, { k: 'ee'.repeat(32), ep: 70 }); await sleep(100);
    const kf = gm2.key; P3[m2].inst._onRekey(P3[m1].nx, { k: 'ff'.repeat(32), ep: 70 }); await sleep(100);
    r.R6_tercero_no_cambia = gm2.key === kf && gm2.keyFrom === P3[m0].nx; }
  r.R3 = r.R3_ajeno_ignorado; r.R4 = r.R4_misma_llave && r.R4_dos_rotaron && r.R6_tercero_no_cambia;
  hangAll(P3); await sleep(100);
  // R5 (CAMBIOS 16:30): el MENOR id muere sin decir «me voy» y luego sale otro: nadie rota por «menor vivo» → respaldo escalonado (5 s × puesto)
  const P5 = await call(['A', 'B', 'C', 'D']); await speak(P5, ['A', 'B', 'C', 'D'], 600);
  const ord = ['A', 'B', 'C', 'D'].sort((x, y) => (P5[x].nx < P5[y].nx ? -1 : 1)), muerto = ord[0], sale = ord[3], v1 = ord[1], v2 = ord[2];
  const k5 = P5[v1].inst.gc.key;
  ['A', 'B', 'C', 'D'].forEach((o) => { if (o !== muerto) BLOCK.add(key(P5[muerto].nx, P5[o].nx)); }); // el menor «muere» (nadie recibe nada de él ni él de nadie)
  P5[sale].inst.hangup(); await sleep(16000);
  r.R5_rota = P5[v1].inst.gc && P5[v2].inst.gc && P5[v1].inst.gc.key !== k5 && P5[v1].inst.gc.key === P5[v2].inst.gc.key;
  hangAll(P5); await sleep(100);
  r.R1 = r.R1_rota && r.R1_todos_misma && r.R1_vieja_no_abre;
  // R10 (validador, r2): quien NO CONTESTÓ la invitación también conoce la llave (iba en la invitación): al sacarlo por tiempo se anota g.salio[X]
  // como en una salida; si no, tras otra salida (rekey) entraría con la prevKey.
  const P10 = await call(['A', 'B', 'C']); await speak(P10, ['A', 'B', 'C'], 500);
  const g10 = P10.A.inst.gc, k10 = g10.key; g10.legs.get(P10.C.nx).state = 'inviting'; P10.A.inst._inviteTimeout(P10.C.nx); await sleep(4400);
  r.R10_salio_al_no_contestar = !g10.roster.has(P10.C.nx) && g10.salio && g10.salio[P10.C.nx] !== undefined && P10.A.inst._salioConPrev(P10.C.nx);
  // R11 (#4 P2·S2): quien no contestó conoce la llave VIGENTE (iba en la invitación): «no contestó» rota como cancelar (:271) y salir (:911)
  await sleep(1500); r.R11_rota_al_no_contestar = g10.key !== k10 && !!g10.keyEp && P10.B.inst.gc && P10.B.inst.gc.key === g10.key;
  hangAll(P10); await sleep(100);
  // R9 (causa raíz agregarvideo 15-12): parseGroupCallSignal descartaba 'rekey'/'rekeyok' (la llave nueva nunca llegaba a onSignal; en la app
  // real llegaban como texto de chat). Deben pasar como señal.
  const { parseGroupCallSignal } = await import('../../src/ui/group_call.js');
  const sg = (op) => parseGroupCallSignal(JSON.stringify({ type: 'nexo_gcall', op: op, gid: 'abc123def' }));
  r.R9_parse_rekey = !!sg('rekey') && !!sg('rekeyok') && !!sg('leave') && !sg('otra');
  // R12 (#2 P2·S2): 'rtc' (voz por relé/internet, gcp2p) es señal: antes caía al chat con SDP e IPs
  r.R12_parse_rtc = !!sg('rtc');
  // R13 (#2 hermano): todo sobre nexo_gcall que no es señal válida (op/gid desconocido) se descarta en las dos entradas, nunca al chat
  const gcm = await import('../../src/ui/group_call.js'), fs = require('fs'), path = require('path');
  const env = gcm.isGroupCallEnvelope || (() => false), J = (o) => JSON.stringify(Object.assign({ type: 'nexo_gcall' }, o));
  const srcR = fs.readFileSync(path.join(__dirname, '../../src/ui/ble_receive.js'), 'utf8'), srcC = fs.readFileSync(path.join(__dirname, '../../src/main_chats.js'), 'utf8');
  r.R13_sobre_desconocido = env(J({ op: 'otra', gid: 'abc123def' })) && env(J({ op: 'rtc', gid: 'X!' })) && !env('hola') && !env(JSON.stringify({ type: 'nexo_call', op: 'x' }))
    && /isGroupCallEnvelope\(msgContent\)/.test(srcR) && /isGroupCallEnvelope\(msg\.content\)/.test(srcC);
  r.W1 = r.W1_lk && !r.W1_marca_tras_lk; r.W2 = r.W2_marcado;
  r.resultado = r.W1 && r.W2 && r.R1 && r.R3 && r.R4 && r.R5_rota && r.R7_antes && r.R7_offer_vieja_descartada && r.R8_rota_al_cancelar && r.R9_parse_rekey && r.R10_salio_al_no_contestar && r.R11_rota_al_no_contestar && r.R12_parse_rtc && r.R13_sobre_desconocido ? 'OK' : 'FALLO';
  hangAll(P); await sleep(150);
  console.log('GCWEAK ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCWEAK ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
