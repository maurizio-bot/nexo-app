// F-104: el servicio de verdad (push-sender/cloudflare/worker.js) con los objetos de Cloudflare de mentira. No es una prueba.
'use strict';
const path = require('path'), { pathToFileURL } = require('url');
// Cuentas y vales hechos aquí aparte (no con el código de la app). El vale de A para B: su firma sobre la clave de la pareja, que sale de la
// clave de B y del secreto s; solo B (con d) puede firmar con ella.
const sub = globalThis.crypto.subtle, EC = { name: 'ECDSA', namedCurve: 'P-256' }, FI = { name: 'ECDSA', hash: 'SHA-256' };
const b64 = (u) => Buffer.from(u).toString('base64'), te = (s) => new TextEncoder().encode(s), sha = async (s) => Buffer.from(await sub.digest('SHA-256', te(s)));
const firma = async (key, t) => b64(await sub.sign(FI, key, te(t)));
async function cuenta(nx) {
  const p = await sub.generateKey(EC, true, ['sign', 'verify']), k = b64(await sub.exportKey('raw', p.publicKey));
  return { nx, p, k, h: (await sha('nexo-huella-1|' + k)).toString('hex'), d: Buffer.from((await sub.exportKey('jwk', p.privateKey)).d, 'base64url') };
}
// num: el número de la vez (sube cada vez que se vuelve a señalar; va firmado)
async function vale(A, B, n, num = 10) {
  const { p256 } = await import(pathToFileURL(path.join(__dirname, '.deps/node_modules/@noble/curves/nist.js')).href), P = p256.Point, big = (u) => P.Fn.create(BigInt('0x' + Buffer.from(u).toString('hex')));
  const s = b64(Buffer.alloc(16, n || 5)), x = big(await sha('nexo-vale-q|' + A.k + '|' + B.k + '|' + s)), Q = P.fromBytes(new Uint8Array(Buffer.from(B.k, 'base64'))).add(P.BASE.multiply(x)).toBytes(false), q = b64(Q);
  const v = { k: A.k, s, q, f: await firma(A.p.privateKey, 'nexo-vale-2|' + A.k + '|' + q) };
  if (B.d) {
    const u = (a) => Buffer.from(a).toString('base64url'), key = await sub.importKey('jwk', { kty: 'EC', crv: 'P-256', d: u(P.Fn.toBytes(P.Fn.add(big(B.d), x))), x: u(Q.slice(1, 33)), y: u(Q.slice(33)) }, EC, false, ['sign']);
    v.pon = { senal: { k: v.k, q, f: v.f, n: num }, g: await firma(key, 'nexo-senal-pon|' + v.k + '|' + q + '|' + num) }; v.quita = { quita: { k: v.k, q, n: num }, g: await firma(key, 'nexo-senal-quita|' + v.k + '|' + q + '|' + num) };
  }
  return v;
}
module.exports = async function nube(ajustes) {
  const W = await import(pathToFileURL(path.join(__dirname, '../../push-sender/cloudflare/worker.js')).href);
  const objs = new Map(), env = Object.assign({ WAKE_KEY: Buffer.alloc(32, 7).toString('base64'), SENAL_ANTES_HASTA: '2026-11-25' }, ajustes), gasto = { filas: 0, objetos: 0, lee: 0 };
  const obj = (id) => {
    if (!objs.has(id)) {
      const m = new Map(), o = { m, alarma: null };
      const st = { get: async (k) => { gasto.lee++; return structuredClone(m.get(k)); }, put: async (k, v) => { gasto.filas++; m.set(k, structuredClone(v)); }, delete: async (k) => { if (m.has(k)) gasto.filas++; return m.delete(k); },
        list: async (q) => { const l = [...m].filter(([k]) => k.startsWith((q && q.prefix) || '')).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, (q && q.limit) || Infinity); gasto.lee += l.length; return new Map(structuredClone(l)); },
        getAlarm: async () => o.alarma, setAlarm: async (t) => { gasto.filas++; o.alarma = Number(t); }, deleteAlarm: async () => { o.alarma = null; } };
      o.g = new W.WakeGuard({ storage: st }, env); objs.set(id, o);
    }
    return objs.get(id);
  };
  env.WAKE_GUARD = { idFromName: (n) => n, get: (id) => ({ fetch: (u, init) => { gasto.objetos++; return obj(id).g.fetch(new Request(u, init)); } }) };
  // como la petición simple de la app: texto plano, con la IP que pone Cloudflare
  const pide = (cuerpo, ip) => W.default.fetch(new Request('https://w.test/', { method: 'POST', headers: { 'CF-Connecting-IP': ip || '10.0.0.1' }, body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) }), env, { waitUntil() {} });
  const guardado = () => [...objs].map(([id, o]) => id + ' ' + JSON.stringify([...o.m])).join('\n');
  return { W, env, objs, gasto, pide, guardado };
};
Object.assign(module.exports, { cuenta, vale, firma });
