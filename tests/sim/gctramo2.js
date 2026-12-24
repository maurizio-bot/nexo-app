// SEG-PQ2: llamada de grupo. La llave de cada tramo salía SOLO de las dos identidades (P-256): quien grabe hoy y las tenga mañana (robadas, o con
// un ordenador cuántico) oía la llamada. Ahora entra además un secreto al azar de cada lado que solo viaja en las señales 1 a 1 (cifradas
// con el ratchet, que ya es poscuántico).
//  R1 con las identidades de todos y lo grabado del aire no se abre nada       R2 todos se oyen
//  R3 uno con versión anterior: se oyen todos, y los que sí la tienen siguen protegidos entre ellos
//  R4 un paquete con la llave de antes, de quien ya usa la nueva: fuera         R5 quien sale y vuelve se oye otra vez, con secreto nuevo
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
  // R3
  AIRE.length = 0; P = await call(N3, [], { pre: (Q) => { enLan(Q); VIEJO.add(Q.B.nx); } }); gid = P.A.inst.gc.gid; await sleep(400);
  clear(P); await speak(P, N3, 1500); await sleep(200); l = await ladron(gid);
  r.R3_mal = oyen(P, N3); r.R3_AC = [l[P.A.nx + '>' + P.C.nx], l[P.C.nx + '>' + P.A.nx]]; r.R3_ok = !r.R3_mal.length && r.R3_AC.every((c) => c && c[0] > 5 && c[1] === 0);
  hangAll(P);
  r.resultado = ['R1_ok', 'R2_ok', 'R3_ok', 'R4_ok', 'R5_ok', 'R6_ok'].every((k) => r[k]) ? 'OK' : 'FALLO';
  console.log('GCTRAMO2 ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('GCTRAMO2 FALLO ' + (e && e.stack)); process.exit(1); });
