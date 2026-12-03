// 03-12 — Sincronía con el chat en el TOPE: los dos teléfonos deben comparar desde el MISMO suelo (src/ui/ble_sync.js).
// Diag. dueño S23↔S24 3208 (02-12 22:10–22:40): con el chat lleno (2000) y conversando, «el chat difiere» en cada vuelta (1442 frente a
// 1450); el S23 pedía 9 textos de hace dos semanas que YA tenía («ya estaba, total 2000») y el S24 le reenviaba 6 «que le faltan».
// CAUSA: el que contesta (B) fija su suelo con lo más viejo que el que pidió (A) dijo en el «ss»; mientras tanto A guarda mensajes
// nuevos, el tope saca sus más viejos y A calcula su suelo con lo más viejo de AHORA (más alto): A deja fuera textos que B cuenta.
// ARREGLO: A manda su suelo en el primer «sd» (meses) y B usa el mayor de los dos. Debe quedar sin días distintos.
// Uso: node syncsuelo.mjs
globalThis.window = globalThis; globalThis.localStorage = { getItem() {}, setItem() {}, removeItem() {} };
const { ackSync } = await import('../../src/ui/ble_sync.js');
const T0 = 1794000000000, STEP = 600000, N = 2000, msgs = [];
for (let i = 0; i < N; i++) msgs.push({ msgId: 'msg' + (T0 + i * STEP) + 'abcdefgh', content: 't' + i, status: 'delivered', _own: i % 2 === 0 });
const raw = { A: msgs.slice(), B: msgs.slice() };   // A guarda el chat con B (nxb) y B el chat con A (nxa)
window.vaultLoadMessages = (nx) => Promise.resolve(nx === 'nxb' ? raw.A : raw.B);
const log = [];
function phone(me, other) {
  const p = Object.create(ackSync);
  p.ble = null;
  p._syncCanSign = () => ({ proto: 2, publicKey: 'k' });
  p._syncSend = function(dev, peer, sess, s, r, body) {
    log.push({ from: me, s, r, body });
    if (s === 'd' || s === 'i') return Promise.resolve(true);     // hasta aquí: lo que importa es si hay días distintos
    const o = phones[other], os = o._syncSess().get(me + '|' + sess.n);
    if (os) setTimeout(() => o._syncStep('dev', me, os, { s, r, b: body }), 0);
    return Promise.resolve(true);
  };
  return p;
}
const phones = {}; phones.nxa = phone('nxa', 'nxb'); phones.nxb = phone('nxb', 'nxa');
const A = phones.nxa, B = phones.nxb, n = '0123456789abcdef';
// 1) A pide («ss») con lo más viejo que guarda AHORA
const SA = await A._syncSummary('nxb', 0);
// 2) B contesta («sr») con su suelo, calculado con lo que A dijo
const SB = await B._syncSummary('nxa', 0, SA.own);
B._syncAnswered('dev', 'nxa', n, SB.floor);
// 3) entre tanto A guarda 12 mensajes nuevos y el tope saca sus 12 más viejos
for (let i = 0; i < 12; i++) raw.A.push({ msgId: 'msg' + (T0 + (N + i) * STEP) + 'nuevo' + i, content: 'n' + i, status: 'delivered', _own: true });
raw.A = raw.A.slice(-N);
for (let i = 0; i < 12; i++) raw.B.push(raw.A[N - 12 + i]);
// 4) A recibe el «sr» y compara
A._syncStart('dev', 'nxb', n, { z: SB.z, o: SB.own, oa: SA.own });
await new Promise((r) => setTimeout(r, 300));
const dias = log.filter((x) => x.s === 'd');
const ok = log.some((x) => x.s === 'm') && dias.length === 0;
console.log('SYNCSUELO ' + JSON.stringify({ resultado: ok ? 'OK' : 'FALLO', paquetes: log.map((x) => x.from + ':' + x.s + x.r), dias_distintos: dias.length ? dias[0].body.d.length : 0, suelo_b: SB.floor }));
process.exit(ok ? 0 : 1);
