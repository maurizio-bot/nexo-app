// 07-12 — Una sincronía que ya terminó IGUAL no tira la siguiente (src/ui/ble_sync.js _syncStart).
// CI 3244 (sincro.js S1, radio lenta): la comparación de al abrir el chat terminó «igual desde el suelo común» y quedó «en marcha»
// 20 s; en ese rato se perdieron un texto de cada lado y la sincronía pedida a propósito se tiró entera: nadie volvió a comparar
// hasta la vuelta del calendario (≈ 70 s después) y el texto perdido no volvió a tiempo.
// O1: tras una comparación terminada igual, la siguiente (con el chat ya distinto) compara al instante.
// O2: con una comparación DE VERDAD en marcha, la nueva no arranca otra (02-12: reenviaba lo mismo dos veces), pero se repite UNA vez
//     al acabar la que estaba en marcha (dos choques seguidos = una sola repetición).
// O3 (F-80b, regla 1, dueño 23-12): la repetición de O2 es solo si la persona la pidió (deslizó); la automática no se repite.
// Uso: node syncocupado.mjs
globalThis.window = globalThis; globalThis.localStorage = { getItem() {}, setItem() {}, removeItem() {} };
const { ackSync } = await import('../../src/ui/ble_sync.js');
const T0 = 1794000000000, STEP = 600000, N = 20, msgs = [];
for (let i = 0; i < N; i++) msgs.push({ msgId: 'msg' + (T0 + i * STEP) + 'abcdefgh', content: 't' + i, status: 'delivered', _own: i % 2 === 0 });
const raw = { A: msgs.slice(), B: msgs.slice() };
window.vaultLoadMessages = (nx) => Promise.resolve(nx === 'nxb' ? raw.A : raw.B);
const log = [], wait = (ms) => new Promise((r) => setTimeout(r, ms));
function phone(me, other) {
  const p = Object.create(ackSync);
  p.ble = null; p.repite = 0;
  p.sendSessionSync = () => { p.repite++; };
  p._syncCanSign = () => ({ proto: 2, publicKey: 'k' });
  p._syncSend = function(dev, peer, sess, s, r, body) {
    log.push({ from: me, n: sess.n, s, r });
    if (s === 'i') return Promise.resolve(true);
    const o = phones[other], os = o._syncSess().get(me + '|' + sess.n);
    if (os) setTimeout(() => o._syncStep('dev', me, os, { s, r, b: body }), 0);
    return Promise.resolve(true);
  };
  return p;
}
const phones = {}; phones.nxa = phone('nxa', 'nxb'); phones.nxb = phone('nxb', 'nxa');
const A = phones.nxa, B = phones.nxb;
const ronda = async (n, conB) => {
  const SB = await B._syncSummary('nxa', 0);
  if (conB) B._syncAnswered('dev', 'nxa', n, SB.floor);
  A._syncStart('dev', 'nxb', n, { z: conB ? 'zz' + n : SB.z + 'x', o: SB.own });
  await wait(200);
};
const r = { prueba: 'syncocupado' };
// O1: 1.ª comparación (el total difería, los meses no) → termina igual
await ronda('1111111111111111', true);
r.o1_primera_igual = log.some((x) => x.n === '1111111111111111' && x.s === 'm' && x.r === 0) && !log.some((x) => x.n === '1111111111111111' && x.s === 'd');
// enseguida B pierde un texto → la siguiente compara de verdad
raw.B = raw.B.filter((m, i) => i !== 7);
await ronda('2222222222222222', true);
r.o1_segunda_compara = log.some((x) => x.n === '2222222222222222' && x.s === 'm' && x.r === 0);
r.o1_llega_a_ids = log.some((x) => x.n === '2222222222222222' && x.s === 'i');
r.o1_sin_repeticion = !(A._syncLaterT && A._syncLaterT.nxb);
// O2: la 2.ª sigue en marcha (mandó huellas, falta la respuesta): dos pedidas nuevas no arrancan otra; una sola repetición al acabar
const s2 = A._syncSess().get('nxb|2222222222222222'); if (s2) s2.at = Date.now() - 19300;
await ronda('5555555555555555', false); await wait(1200); r.o3_sola_no_repite = A.repite === 0;
if (s2) s2.at = Date.now() - 19300;
A._syncPullSt = { nxb: { at: Date.now(), rounds: 0, sent: 0 } }; // la persona deslizó (syncPull pide un id de 10 y aquí son de 3)
await ronda('3333333333333333', false); await ronda('4444444444444444', false);
r.o2_no_arranca = !log.some((x) => x.n === '3333333333333333' || x.n === '4444444444444444');
r.o2_repite_antes = A.repite;
await wait(1500);
r.o2_repite_despues = A.repite;
const ok = r.o3_sola_no_repite && r.o1_primera_igual && r.o1_segunda_compara && r.o1_llega_a_ids && r.o1_sin_repeticion && r.o2_no_arranca && r.o2_repite_antes === 0 && r.o2_repite_despues === 1;
r.resultado = ok ? 'OK' : 'FALLO';
console.log('SYNCOCUPADO ' + JSON.stringify(r));
process.exit(ok ? 0 : 1);
