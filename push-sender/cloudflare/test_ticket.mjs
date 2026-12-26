// SEG-1 (07-12): boletos del toque por contacto, caducidad, retirada al borrar un contacto y tope compartido (Durable Object).
// Sin red: se simulan Google (OAuth) y FCM. Uso: node test_ticket.mjs
import worker, { makeTicket, WakeGuard, revokeMac } from './worker.js';

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64').match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n';
const SA_B64 = JSON.stringify({ client_email: 'x@nexo-7994a.iam.gserviceaccount.com', private_key: pem });
const WAKE_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const sent = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes('oauth2')) return new Response(JSON.stringify({ access_token: 'at' }), { status: 200 });
  sent.push(JSON.parse(init.body).message);
  return new Response(JSON.stringify({ name: 'projects/x/messages/1' }), { status: 200 });
};
// Durable Object simulado: un WakeGuard por nombre, con almacenamiento en un Map (compartido entre «copias» del servicio)
function fakeNs() {
  const objs = new Map();
  return {
    idFromName: (n) => n,
    get: (id) => {
      if (!objs.has(id)) { const m = new Map(); objs.set(id, new WakeGuard({ storage: { setAlarm: async () => {}, delete: async (k) => m.delete(k), get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } } }, env)); }
      const o = objs.get(id);
      return { fetch: (u, init) => o.fetch(new Request(u, init)) };
    },
  };
}
const post = async (env, body) => { const r = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), env); return { status: r.status, body: await r.json() }; };
const TOK = 'fcm-token-boleto-' + 'x'.repeat(140);
const env = { SA_B64, WAKE_KEY, WAKE_GUARD: fakeNs() };
const r = {};
const nowS = Math.floor(Date.now() / 1000);

// 1) el sello trae la llave de boletos (solo al propio teléfono)
await post(env, { seal: TOK });
const sm = sent.pop();
r.llave_al_propio = !!sm && sm.token === TOK && /^s1\./.test(sm.data.s) && /^[A-Za-z0-9_-]{40,}$/.test(sm.data.k || '');
const S = sm.data.s, K = sm.data.k;
const CA = '0123456789abcdef', CB = 'fedcba9876543210';
const tA = await makeTicket(S, K, CA, 0, nowS + 30 * 86400), tB = await makeTicket(S, K, CB, 0, nowS + 30 * 86400);
// 2) boleto vigente → toque al token real
const a = await post(env, { to: tA });
r.boleto_vale = a.status === 200 && sent.pop().token === TOK;
// 3) caducado / eterno / firma de otro / cid alterado → 403
r.caducado_403 = (await post(env, { to: await makeTicket(S, K, CA, 0, nowS - 5) })).status === 403;
r.eterno_403 = (await post(env, { to: await makeTicket(S, K, CA, 0, nowS + 400 * 86400) })).status === 403;
const otroK = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url');
r.llave_ajena_403 = (await post(env, { to: await makeTicket(S, otroK, CA, 0, nowS + 86400) })).status === 403;
r.cid_cambiado_403 = (await post(env, { to: tA.replace('.' + CA + '.', '.' + CB + '.') })).status === 403;
// 4) retirar al contacto A: su boleto deja de valer; el de B sigue; uno nuevo de A con época 1 vale (si lo vuelve a agregar)
r.retiro_falso_403 = (await post(env, { revoke: S, cid: CA, ep: 1, m: await revokeMac(otroK, CA, 1) })).status === 403;
r.retiro_ok = (await post(env, { revoke: S, cid: CA, ep: 1, m: await revokeMac(K, CA, 1) })).status === 200;
r.retirado_403 = (await post(env, { to: tA })).status === 403;
r.otro_sigue = (await post(env, { to: tB })).status === 200;
r.nueva_epoca_vale = (await post(env, { to: await makeTicket(S, K, CA, 1, nowS + 86400) })).status === 200;
// la retirada es compartida: otra «copia» del servicio con el mismo Durable Object también la ve
r.retiro_compartido = (await post(Object.assign({}, env), { to: tA })).status === 403;
// 5) tope compartido: 8 toques cada 5 min por token, lo cuente la copia que lo cuente
sent.length = 0;
const env2 = { SA_B64, WAKE_KEY, WAKE_GUARD: fakeNs() }, TOK2 = TOK.replace('x', 'q');
await post(env2, { seal: TOK2 }); const s2 = sent.pop().data;
const t2 = await makeTicket(s2.s, s2.k, CB, 0, nowS + 86400);
const codes = []; for (let i = 0; i < 10; i++) codes.push((await post(Object.assign({}, env2), { to: t2 })).status);
r.tope_compartido = codes.slice(0, 8).every((c) => c === 200) && codes.slice(8).every((c) => c === 429);
// 6) transición: s1 y crudo valen; con ONLY_TICKETS=1 solo boletos
const env3 = { SA_B64, WAKE_KEY, WAKE_GUARD: fakeNs() };
r.s1_en_transicion = (await post(env3, { to: S })).status === 200;
const estricto = Object.assign({ ONLY_TICKETS: '1' }, env3);
r.s1_rechazado_estricto = (await post(estricto, { to: S })).status === 403;
r.crudo_rechazado_estricto = (await post(estricto, { to: TOK })).status === 403;
r.boleto_en_estricto = (await post(estricto, { to: tB })).status === 200;
// 7) sin Durable Object (aún no publicado): sigue funcionando con el tope en memoria
r.sin_guardian = (await post({ SA_B64, WAKE_KEY }, { to: tB })).status === 200;
const ok = Object.values(r).every((v) => v === true);
console.log('BOLETO ' + JSON.stringify(Object.assign(r, { resultado: ok ? 'OK' : 'FALLO' })));
process.exit(ok ? 0 : 1);
