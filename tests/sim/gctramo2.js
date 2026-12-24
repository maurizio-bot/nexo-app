// SEG-PQ2: llamada de grupo. La llave de cada tramo salía SOLO de las dos identidades (P-256): quien grabe hoy y las tenga mañana (robadas, o con
// un ordenador cuántico) oía la llamada. Ahora entra además un secreto al azar de cada lado que solo viaja en las señales 1 a 1 (cifradas
// con el ratchet, que ya es poscuántico).
//  R1 con las identidades de todos y lo grabado del aire no se abre nada       R2 todos se oyen
//  R3 uno con versión anterior: se oyen todos, y los que sí la tienen siguen protegidos entre ellos
//  R4 un paquete con la llave de antes, de quien ya usa la nueva: fuera         R5 quien sale y vuelve se oye otra vez, con secreto nuevo
//  R7 uno contesta mientras al otro aún le suena (su oferta llega sonando)      R8 la oferta llega antes que la invitación
//  R6 el secreto no sale nunca por el aire, solo en la señal
// Teléfonos simulados: los de gcp2p.js. Uso: node gctramo2.js
// (sin 'use strict': el eval de abajo deja aquí los teléfonos de gcp2p.js)
const fs = require('fs'), path = require('path');
const AIRE = []; // todo lo que pasa por el enlace directo
eval(fs.readFileSync(path.join(__dirname, 'gcp2p.js'), 'utf8').split('\n(async () => {')[0].replace(/^'use strict';$/m, '')
  .replace(/^(const|let) /gm, 'var ').replace('let p; try { p = JSON.parse(json); } catch (e) { return Promise.resolve(); }', "let p; try { p = JSON.parse(json); } catch (e) { return Promise.resolve(); } AIRE.push({ de: nx, a: _n(toNx), p, json });")
  .replace("let o; try { o = JSON.parse(json); } catch (e) { return; }", "let o; try { o = JSON.parse(json); } catch (e) { return; } if (VIEJO.has(nx) || VIEJO.has(_n(toNx))) delete o.ls; else if (o.ls) SECRETOS.add(o.ls);"));
var VIEJO = new Set(), SECRETOS = new Set(); // VIEJO: ni manda ni entiende el secreto (versión anterior)
// La llave de antes, hecha por quien tiene las identidades
async function llaveVieja(gid, x, y) {
  const dh = await crypto.subtle.deriveBits({ name: 'ECDH', public: KEYS[y].kp.publicKey }, KEYS[x].kp.privateKey, 256);
  const k = await crypto.subtle.importKey('raw', dh, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const b = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode('NEXO-GCALL-LEG-v1|' + gid + '|' + [x, y].sort().join('|')));
  return crypto.subtle.importKey('raw', b, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
// Llama A; B contesta ya y C a los 400 ms (tarde: además, a C la invitación le llega con ese retraso)
async function escalonada(names, tarde) {
  const { createGroupCall } = await import('../../src/ui/group_call.js'); N++; const Q = {};
  for (const s of names) {
    const nx = 'nx' + s.toLowerCase() + '0' + N + '00000', kp = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); KEYS[nx] = { kp, pub: b64(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))) }; IDOK[nx] = true;
    const rec = { played: [] }, ble = makeBle(nx), envia = ble.sendChatMessage; if (s === 'A' && tarde) ble.sendChatMessage = (to, j) => { if (/"op":"invite"/.test(j) && /^nxc/.test(to)) { setTimeout(() => envia(to, j), tarde); return Promise.resolve(); } return envia(to, j); };
    const inst = createGroupCall(ble, makeHub(rec)); inst.p2pFactory = (o) => fakeP2P(nx, o); registry[nx] = inst; Q[s] = { nx, inst, rec, ctr: 0, idx: names.indexOf(s) };
  }
  enLan(Q); await Q.A.inst.start([Q.B.nx, Q.C.nx]); await sleep(80); Q.B.inst.accept(); await sleep(tarde + 400); Q.C.inst.accept(); await sleep(300); return Q;
}
const aad = (gid, de, p) => new TextEncoder().encode(gid + '|' + de + '|' + (p.k || '') + p.s);
async function ladron(gid) { // { 'x>y': [paquetes, abiertos] }
  const n = {};
  for (const { de, a, p } of AIRE) {
    if (p.type !== 'vf') continue; const raw = Buffer.from(p.d, 'base64'), k = de + '>' + a, c = n[k] = n[k] || [0, 0]; c[0]++;
    try { await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: aad(gid, de, p) }, await llaveVieja(gid, de, a), raw.subarray(12)); c[1]++; } catch (e) {}
  }
  return n;
}
const enLan = (P) => { const v = Object.values(P); v.forEach((a) => v.forEach((b) => { if (a !== b) LANUP.add(key(a.nx, b.nx)); })); };
const oyen = (P, l) => { const mal = []; l.forEach((a) => l.forEach((b) => { if (a !== b && heard(P, a, b).length < 8) mal.push(a + '<' + b + ':' + heard(P, a, b).length); })); return mal; };
(async () => {
  const r = { prueba: 'gctramo2' }; global.console.log = ((l) => (...a) => { if (/^GCTRAMO2/.test(String(a[0]))) l(...a); })(console.log);
  const N3 = ['A', 'B', 'C'];
  let P = await call(N3, [], { pre: enLan }), gid = P.A.inst.gc.gid; await sleep(400);
  clear(P); await speak(P, N3, 1500); await sleep(200);
  let l = await ladron(gid); r.R1 = l; r.R1_ok = Object.keys(l).length === 6 && Object.values(l).every(([n, ab]) => n > 5 && ab === 0);
  r.R2_mal = oyen(P, N3); r.R2_ok = !r.R2_mal.length && !dups(P);
  // R4: A→B con la llave de antes
  const g = P.B.inst.gc, leg = g.legs.get(P.A.nx), n0 = heard(P, 'B', 'A').length, iv = crypto.getRandomValues(new Uint8Array(12)), p4 = { s: 900000 };
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad(gid, P.A.nx, p4) }, await llaveVieja(gid, P.A.nx, P.B.nx), new Uint8Array([9, 9, 9, 9, 9, 9, 9, 9])));
  registry[P.B.nx].onFrame({ type: 'vf', c: leg.id, s: p4.s, d: Buffer.concat([iv, ct]).toString('base64') }, 'lan:' + P.A.nx); await sleep(100);
  r.R4_ok = heard(P, 'B', 'A').length === n0;
  // R5: C cuelga y lo vuelven a llamar en la misma llamada
  const s0 = SECRETOS.size; P.C.inst.hangup(); await sleep(600); P.A.inst.addMember(P.C.nx); await sleep(200); P.C.inst.accept(); await sleep(700);
  AIRE.length = 0; clear(P); await speak(P, N3, 1500); await sleep(200);
  r.R5_mal = oyen(P, N3); l = await ladron(gid); r.R5_ok = !r.R5_mal.length && SECRETOS.size > s0 && Object.values(l).every(([, ab]) => ab === 0);
  const aire = AIRE.map((x) => x.json).join('\n'); r.R6_ok = SECRETOS.size >= 6 && !Array.from(SECRETOS).some((s) => aire.includes(s));
  hangAll(P); await sleep(200);
  // R7 / R8: B contesta y abre el tramo con C cuando a C todavía le suena, o antes de que le llegue la invitación. Lo directo B↔C, sin puentes
  for (const [r0, tarde] of [['R7', 0], ['R8', 500]]) {
    AIRE.length = 0; P = await escalonada(N3, tarde);
    clear(P); await speak(P, N3, 1200); await sleep(200); l = await ladron(P.A.inst.gc.gid);
    r[r0] = ['B>C', 'C>B'].map((x) => { const [a, b] = x.split('>'); return P[b].inst.gc.legs.get(P[a].nx).lastRx > Date.now() - 1500 && heard(P, b, a).length > 8; }); r[r0 + '_ok'] = r[r0].every(Boolean) && viaOf(P, 'C', 'B') !== 'relay' && Object.values(l).every(([, ab]) => ab === 0);
    hangAll(P); await sleep(200);
  }
  // R3
  AIRE.length = 0; P = await call(N3, [], { pre: (Q) => { enLan(Q); VIEJO.add(Q.B.nx); } }); gid = P.A.inst.gc.gid; await sleep(400);
  clear(P); await speak(P, N3, 1500); await sleep(200); l = await ladron(gid);
  r.R3_mal = oyen(P, N3); r.R3_AC = [l[P.A.nx + '>' + P.C.nx], l[P.C.nx + '>' + P.A.nx]]; r.R3_ok = !r.R3_mal.length && r.R3_AC.every((c) => c && c[0] > 5 && c[1] === 0);
  hangAll(P);
  r.resultado = ['R1_ok', 'R2_ok', 'R3_ok', 'R4_ok', 'R5_ok', 'R6_ok', 'R7_ok', 'R8_ok'].every((k) => r[k]) ? 'OK' : 'FALLO';
  console.log('GCTRAMO2 ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCTRAMO2 FALLO ' + (e && e.stack)); process.exit(1); });
