// Fase 2 de Bluetooth, paso 2: GEMELO para el simulador de plugins/nexo-ble/.../LinkLp.kt (la prueba de vida del enlace, `lp` → `lpa`).
// El nativo simulado (native_mock.js) pregunta y contesta con esto, igual que el Kotlin. Los dos corren los vectores
// tests/vectores/link_lp.json (linkvec.js aquí, LinkLpTest.kt en Kotlin): si se cambia uno sin el otro, fallan.
// sign(nx, campos) = la firma de pareja con ese contacto, o null si no hay clave.
'use strict';

const MAX_LEN = 240;
const ID = /^[0-9a-f]{8}$/, NX = /^nx[0-9a-z]{8}$/, TAG = /^[A-Za-z0-9+/=]{8,44}$/;
const low = (s) => String(s || '').trim().toLowerCase();

const looksLike = (json) => typeof json === 'string' && json.length <= MAX_LEN && (json.indexOf('"type":"lp"') >= 0 || json.indexOf('"type":"lpa"') >= 0);

function read(json) {
  if (!looksLike(json)) return null;
  let o;
  try { o = JSON.parse(json); } catch (e) { return null; }
  if (!o || typeof o !== 'object' || (o.type !== 'lp' && o.type !== 'lpa')) return null;
  const id = typeof o.id === 'string' ? o.id : '';
  if (!ID.test(id)) return null;
  const fr = typeof o.fr === 'string' ? low(o.fr) : '', t = typeof o.t === 'string' ? o.t : '';
  const aw = !('aw' in o) ? -1 : (o.aw === 1 || o.aw === '1') ? 1 : 0;
  return { ack: o.type === 'lpa', id, fr: NX.test(fr) ? fr : '', aw, t: TAG.test(t) ? t : '' };
}

function build(id, me, to, awake, sign) {
  const my = low(me), peer = low(to);
  if (!NX.test(my) || !NX.test(peer)) return '{"v":1,"type":"lp","id":"' + id + '"}';
  const aw = awake ? 1 : 0;
  const t = sign(peer, 'lp|' + id + '|' + my + '|' + peer + '|' + aw);
  if (t == null) return '{"v":1,"type":"lp","id":"' + id + '","fr":"' + my + '"}';
  return '{"v":1,"type":"lp","id":"' + id + '","fr":"' + my + '","aw":' + aw + ',"t":"' + t + '"}';
}

function proofOf(p, me, sign) {
  if (p.ack || !p.fr) return 'ANONIMO';
  const want = sign(p.fr, 'lp|' + p.id + '|' + p.fr + '|' + low(me) + '|' + p.aw);
  if (want == null) return 'SIN_CLAVE';
  return p.aw >= 0 && p.t && want === p.t ? 'FIRMADO' : 'MALO';
}

function answer(p, me, awake, keysLoaded, sign) {
  const my = low(me), proof = proofOf(p, my, sign);
  const named = NX.test(my) && (proof === 'FIRMADO' || (proof === 'SIN_CLAVE' && !keysLoaded));
  if (!named) return '{"v":1,"type":"lpa","id":"' + p.id + '"}';
  const aw = awake ? 1 : 0;
  const t = proof === 'FIRMADO' ? sign(p.fr, 'lpa|' + p.id + '|' + my + '|' + p.fr + '|' + aw) : null;
  return '{"v":1,"type":"lpa","id":"' + p.id + '","fr":"' + my + '","aw":' + aw + (t != null ? ',"t":"' + t + '"' : '') + '}';
}

function check(p, me, to, sign, askedSigned) {
  const peer = low(to);
  if (!p.ack) return 'MALA';
  if (!peer) return 'OK';
  // diag. 3232 / btcopias.js (Kotlin LinkLp.check): la pregunta salió sin firma (sin clave aún): la respuesta se juzga sin clave
  if (askedSigned === false) return (!p.fr || p.fr === peer) ? 'SIN_CLAVE' : 'MALA';
  const want = sign(peer, 'lpa|' + p.id + '|' + peer + '|' + low(me) + '|' + p.aw);
  if (want == null) return (!p.fr || p.fr === peer) ? 'SIN_CLAVE' : 'MALA';
  return (p.fr === peer && p.aw >= 0 && p.t && want === p.t) ? 'OK' : 'MALA';
}

module.exports = { MAX_LEN, looksLike, read, build, proofOf, answer, check };
