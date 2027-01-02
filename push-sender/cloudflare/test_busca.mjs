// F-165/F-166 (dueño 2-01): el despertador de la búsqueda. Google y Cloudflare simulados; reloj propio. Uso: node test_busca.mjs
import worker, { WakeGuard } from './worker.js';
let ahora = Date.UTC(2027, 0, 2, 12); Date.now = () => ahora;
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64');
const SA_B64 = JSON.stringify({ client_email: 'a@prueba', private_key: '-----BEGIN PRIVATE KEY-----\n' + pem.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n' });
let van = [], falla = false; const mal = [], ok = (k, v, i) => { if (!v) mal.push(k + ' ' + JSON.stringify(i === undefined ? v : i)); };
globalThis.fetch = async (u, i) => { if (String(u).includes('oauth2')) return new Response('{"access_token":"at","expires_in":3600}', { status: 200 }); if (falla) return new Response('{}', { status: 503 }); van.push(JSON.parse(i.body).message); return new Response('{"name":"x"}', { status: 200 }); };
function nube(objeto) {
  const objs = new Map(), env = { SA_B64, WAKE_KEY: Buffer.alloc(32, 7).toString('base64'), ONLY_TICKETS: '1' };
  if (objeto) env.WAKE_GUARD = { idFromName: (n) => n, get: (id) => { if (objeto === 'caido') return { fetch: () => Promise.reject(new Error('sin cupo')) };
    if (!objs.has(id)) { const m = new Map(); objs.set(id, { m, g: new WakeGuard({ storage: { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => m.delete(k), list: async () => new Map(m), getAlarm: async () => null, setAlarm: async () => {}, deleteAlarm: async () => {} } }, env) }); } return { fetch: (u, i) => objs.get(id).g.fetch(new Request(u, i)) }; } };
  return { objs, pide: async (b, ip) => (await worker.fetch(new Request('https://w.test/', { method: 'POST', headers: { 'CF-Connecting-IP': ip || '1.1.1.1' }, body: JSON.stringify(b) }), env, { waitUntil: () => {} })).status };
}
const H = (n) => String(n).padStart(43, 'A');
for (const o of [true, false, 'caido']) {
  const N = nube(o); van = []; const t = (k) => o + ' ' + k, base = (o === true ? 1 : o ? 2 : 3) * 1000;
  ok(t('sale'), await N.pide({ busca: H(base) }, o + 'a') === 200 && van.length === 1); const m = van[0];
  ok(t('tema'), m.topic === 'nxb-' + H(base) && !m.token && m.data.t === 'wake' && m.data.b === '1' && m.android.priority === 'high' && m.android.ttl === '259200s' && !m.notification, m);
  for (const x of ['', 'x', H(1) + 'A', H(1).slice(1) + '/', "' in topics", 7, null, {}, [H(1)]]) ok(t('no vale'), await N.pide({ busca: x }, 'z' + Math.random()) === 400, x); ok(t('nada más'), van.length === 1);
  let s = 0; for (let i = 0; i < 60; i++) if (await N.pide({ busca: H(base) }, o + 'ip' + i) === 200) s++; ok(t('50 por persona'), s === 49, s);
  s = 0; for (let i = 0; i < 40; i++) if (await N.pide({ busca: H(base + 1 + i) }, o + 'una') === 200) s++; ok(t('30 por conexión'), s === 30, s);
  ahora += 301000; ok(t('a los 5 min, otra vez'), await N.pide({ busca: H(base) }, o + 'una') === 200);
  falla = true; ok(t('Google falla: se dice'), await N.pide({ busca: H(base + 90) }, o + 'b') === 502); falla = false;
  if (o === true) ok('no guarda el hash', ![...N.objs].some(([k, v]) => k.includes(H(base)) || JSON.stringify([...v.m]).includes(H(base))));
  ok(t('el toque de siempre, igual'), await N.pide({ to: 'x'.repeat(140) }, o + 'c') === 403);
}
console.log('BUSCA_SERVICIO ' + JSON.stringify({ resultado: mal.length ? 'FALLO' : 'OK', mal })); process.exit(mal.length ? 1 : 0);
