// F-76b: credenciales del servidor de paso (TURN de Cloudflare). Entra por el fetch del Worker, con Google, FCM y Cloudflare simulados.
// Uso: node test_turn.mjs
import worker, * as W from './worker.js';

const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = '-----BEGIN PRIVATE KEY-----\n' + Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64') + '\n-----END PRIVATE KEY-----\n';
const SA_B64 = JSON.stringify({ client_email: 'x@nexo-7994a.iam.gserviceaccount.com', private_key: pem });
const WAKE_KEY = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64');
const sent = [], cf = [], gql = []; let gb = null; let cfModo = 'bien', nU = 0;
globalThis.fetch = async (url, init) => {
  url = String(url);
  if (url.includes('oauth2')) return Response.json({ access_token: 'at' });
  if (url === 'https://api.cloudflare.com/client/v4/graphql') {
    gql.push({ auth: new Headers(init.headers).get('Authorization'), body: JSON.parse(init.body) });
    if (gb === 'cae') throw new TypeError('sin red');
    if (gb === 'error') return Response.json({ data: null, errors: [{ message: 'no autorizado LECTURA' }] });
    return Response.json({ data: { viewer: { accounts: [{ callsTurnUsageAdaptiveGroups: gb === null ? [] : [{ sum: { egressBytes: gb * 1e9 } }] }] } }, errors: null });
  }
  if (url.startsWith('https://rtc.live.cloudflare.com/')) {
    cf.push({ url, auth: new Headers(init.headers).get('Authorization'), body: init.body ? JSON.parse(init.body) : null });
    if (cfModo === 'cae') throw new TypeError('sin red');
    if (cfModo === 'mal') return Response.json({ error: 'llave SECRETO-API' }, { status: 401 });
    if (url.endsWith('/revoke')) return new Response(null, { status: cfModo === 'ya' ? 404 : 204 });
    return Response.json({ iceServers: [
      { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'] },
      { urls: ['turn:turn.cloudflare.com:3478?transport=udp', 'turn:turn.cloudflare.com:53?transport=udp', 'turns:turn.cloudflare.com:443?transport=tcp'], username: 'u/' + (++nU), credential: 'c' + nU }] }, { status: 201 });
  }
  sent.push(JSON.parse(init.body).message); return Response.json({ name: 'm' });
};
function fakeNs() {
  const objs = new Map();
  return { idFromName: (n) => n, get: (id) => {
    if (!objs.has(id)) { const m = new Map(); objs.set(id, new W.WakeGuard({ storage: { setAlarm: async () => {}, delete: async (k) => m.delete(k), get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); } } })); }
    return { fetch: (u, init) => objs.get(id).fetch(new Request(u, init)) };
  } };
}
const nuevo = (mas) => Object.assign({ SA_B64, WAKE_KEY, WAKE_GUARD: fakeNs(), TURN_KEY_ID: 'llave1', TURN_API_TOKEN: 'SECRETO-API' }, mas);
let espera = 0; const ctx = { waitUntil: () => { espera++; } };
const post = async (env, body) => { const r = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), env, ctx); const t = await r.text(); return { status: r.status, t, body: JSON.parse(t) }; };
// Un teléfono consigue su sello y su llave como en la vida real: los recibe por FCM
async function telefono(env, n) { await post(env, { seal: 'fcm-token-' + n + '-' + 'x'.repeat(140) }); const d = sent.pop().data; return { s: d.s, k: d.k }; }
async function mac(k, msg) {
  const key = await crypto.subtle.importKey('raw', Buffer.from(k, 'base64url'), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return Buffer.from(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg))).subarray(0, 16).toString('base64url');
}
const ahora = Math.floor(Date.now() / 1000);
let reloj = ahora - 200;                      // cada petición lleva una hora mayor que la anterior
const pide = async (env, p, ts) => { ts = ts || ++reloj; return post(env, { turn: p.s, ts, m: await mac(p.k, 'nexo-turn-t1|' + ts) }); };
const acaba = async (env, p, u, k) => { const ts = ++reloj; return post(env, { turnEnd: p.s, ts, u, m: await mac(k || p.k, 'nexo-turn-e1|' + ts + '|' + u) }); };
const r = {};

// 1) un teléfono de la app recibe credenciales cortas; el secreto no sale; sin el puerto 53 (los navegadores lo bloquean)
const e1 = nuevo(), A = await telefono(e1, 'A'), B = await telefono(e1, 'B');
const a1 = await pide(e1, A), srv = (a1.body.iceServers || []).find((x) => x.username) || {};
r.da_credenciales = a1.status === 200 && !!srv.credential && srv.urls.some((u) => u.startsWith('turns:'));
r.vida_corta = cf.length === 1 && cf[0].body.ttl > 0 && cf[0].body.ttl <= 3600 && a1.body.ttl === cf[0].body.ttl;
r.llave_en_su_sitio = cf.length === 1 && cf[0].url.includes('/keys/llave1/') && cf[0].auth === 'Bearer SECRETO-API' && !a1.t.includes('SECRETO');
r.sin_puerto_53 = a1.status === 200 && !a1.t.includes(':53');
// 2) quien no prueba ser el teléfono no recibe nada, ni se llega a Cloudflare
let n = cf.length;
r.token_crudo_403 = (await post(e1, { turn: 'fcm-token-A-' + 'x'.repeat(140), ts: ++reloj, m: 'x' })).status === 403;
r.llave_de_otro_403 = (await pide(e1, { s: A.s, k: B.k })).status === 403;
r.sin_firma_403 = (await post(e1, { turn: A.s, ts: ++reloj })).status === 403;
const ts = ++reloj; await pide(e1, B, ts); n++;
r.repetida_403 = (await pide(e1, B, ts)).status === 403;
const vieja = await pide(e1, A, ahora - 86400);
r.hora_mala_403_y_dice_la_hora = vieja.status === 403 && Math.abs(vieja.body.ahora - ahora) < 60;
r.negadas_no_llegan_a_cloudflare = cf.length === n;
// 3) tope por teléfono: uno se agota, el otro sigue
const e2 = nuevo(), C = await telefono(e2, 'C'), D = await telefono(e2, 'D'), cods = [];
for (let i = 0; i < 40; i++) cods.push((await pide(e2, C)).status);
r.tope_por_telefono = cods[0] === 200 && cods.at(-1) === 429 && (await pide(e2, D)).status === 200;
// 4) tope del mes, de todos juntos: con 10 GB caben 4 horas reservadas (2,5 GB por hora)
const e3 = nuevo({ TURN_MAX_GB: '10' }), m = [];
for (let i = 0; i < 6; i++) m.push((await pide(e3, await telefono(e3, 'M' + i))).status);
r.tope_del_mes = m.join() === '200,200,200,200,429,429';
// 5) al colgar se anula la credencial y se devuelve lo no usado, una sola vez y solo a su dueño
const e4 = nuevo({ TURN_MAX_GB: '2.5' }), E = await telefono(e4, 'E'), F = await telefono(e4, 'F');
const u = ((await pide(e4, E)).body.iceServers || []).map((x) => x.username).find(Boolean) || '';
r.lleno = (await pide(e4, F)).status === 429;
r.fin_ajeno_no = (await acaba(e4, F, u)).status === 404 && (await acaba(e4, E, u, F.k)).status === 403;
n = cf.length;
r.fin_anula = (await acaba(e4, E, u)).status === 200 && cf.length === n + 1 && cf[n].url.endsWith('/credentials/' + encodeURIComponent(u) + '/revoke');
r.fin_una_vez = (await acaba(e4, E, u)).status === 404;
r.fin_cobra_minimo = (await pide(e4, F)).status === 429; // lo usado (mínimo 5 min) no se devuelve: la hora entera ya no cabe
const e4b = nuevo({ TURN_MAX_GB: '5' }), E2 = await telefono(e4b, 'E'), F2 = await telefono(e4b, 'F');
const u2 = ((await pide(e4b, E2)).body.iceServers || []).map((x) => x.username).find(Boolean) || '';
await pide(e4b, F2); const lleno2 = (await pide(e4b, F2)).status; await acaba(e4b, E2, u2);
const u3 = ((await pide(e4b, F2)).body || {}).error;
r.fin_devuelve = lleno2 === 429 && u3 !== undefined; // 5 GB − 1 h − 5 min: aún no cabe otra hora…
const e4c = nuevo({ TURN_MAX_GB: '5.3' }), E3 = await telefono(e4c, 'E'), F3 = await telefono(e4c, 'F');
const u4 = ((await pide(e4c, E3)).body.iceServers || []).map((x) => x.username).find(Boolean) || '';
await pide(e4c, F3); const lleno3 = (await pide(e4c, F3)).status; await acaba(e4c, E3, u4);
r.fin_devuelve = r.fin_devuelve && lleno3 === 429 && (await pide(e4c, F3)).status === 200; // …y con 0,3 GB más, sí
// 6) Cloudflare falla: respuesta sin detalles y la reserva se devuelve
const e5 = nuevo({ TURN_MAX_GB: '2.5' }), G = await telefono(e5, 'G');
cfModo = 'mal'; const f1 = await pide(e5, G); cfModo = 'cae'; const f2 = await pide(e5, G); cfModo = 'bien';
r.fallo_502_sin_secreto = f1.status === 502 && f2.status === 502 && !(f1.t + f2.t).includes('SECRETO');
r.fallo_no_gasta = (await pide(e5, G)).status === 200;
// 7) si no se puede anular, no se devuelve y se puede reintentar
const u5 = 'u/' + nU; cfModo = 'cae'; const x1 = (await acaba(e5, G, u5)).status; cfModo = 'bien';
r.fin_reintenta = x1 === 502 && (await acaba(e5, G, u5)).status === 200;
// 8) sin configurar (o sin el guardián, que es quien lleva los topes) contesta 503 y los toques siguen
const e6 = nuevo({ TURN_API_TOKEN: undefined }), H = await telefono(e6, 'H');
r.sin_secreto_503 = (await pide(e6, H)).status === 503;
r.sin_guardian_503 = (await pide(Object.assign({}, e6, { TURN_API_TOKEN: 'x', WAKE_GUARD: undefined }), H)).status === 503;
r.toque_sigue = (await post(e6, { to: H.s })).status === 200;
// 9) lectura en frío: el valor del tope mal puesto o en 0 CORTA (no lo deja en el máximo)
r.tope_cero_corta = true;
for (const v of ['0', '-1', '300 GB', '300,5', '']) { const e = nuevo({ TURN_MAX_GB: v }); if ((await pide(e, await telefono(e, 'Z'))).status !== 503) r.tope_cero_corta = false; }
// 10) los fallos de Cloudflare no gastan el cupo del día del teléfono
const e7 = nuevo(), I = await telefono(e7, 'I'); cfModo = 'mal'; for (let i = 0; i < 30; i++) await pide(e7, I); cfModo = 'bien';
r.fallos_no_gastan_cupo = (await pide(e7, I)).status === 200;
// 11) reloj adelantado y luego corregido; y pedir y colgar en el mismo segundo
const e8 = nuevo(), J = await telefono(e8, 'J'); await pide(e8, J, ahora + 500);
const tsJ = ++reloj, j2 = await pide(e8, J, tsJ), uJ = ((j2.body.iceServers || []).find((x) => x.username) || {}).username || '';
r.reloj_corregido = j2.status === 200;
r.colgar_mismo_segundo = (await post(e8, { turnEnd: J.s, ts: tsJ, u: uJ, m: await mac(J.k, 'nexo-turn-e1|' + tsJ + '|' + uJ) })).status === 200;
// 12) si Cloudflare dice que esa credencial ya no existe, cuenta como anulada; y la petición termina aunque el teléfono corte
const e9 = nuevo({ TURN_MAX_GB: '2.9' }), L = await telefono(e9, 'L'); espera = 0; await pide(e9, L); r.termina_aunque_corte = espera >= 1;
cfModo = 'ya'; r.ya_anulada_vale = (await acaba(e9, L, 'u/' + nU)).status === 200; cfModo = 'bien';
r.ya_anulada_devuelve = (await pide(e9, L)).status === 200;
// 13) vivas a la vez por teléfono, y cupo del día aunque se vayan anulando
const e10 = nuevo(), N = await telefono(e10, 'N'); let vivas = 0; for (let i = 0; i < 8; i++) if ((await pide(e10, N)).status === 200) vivas++;
r.pocas_vivas = vivas === 4;
const O = await telefono(e10, 'O'); let dia = 0; for (let i = 0; i < 25; i++) { if ((await pide(e10, O)).status !== 200) break; dia++; await acaba(e10, O, 'u/' + nU); }
r.cupo_del_dia = dia === 20;
// 14) un día no se lleva el mes (80 GB al día entre todos) y el tope del mes nunca pasa de 800 GB, se ponga lo que se ponga
const real = Date.now, d0 = Date.UTC(2027, 2, 1, 1); let t = d0; Date.now = () => t;
const e11 = nuevo({ TURN_MAX_GB: '999999' }), porDia = [];
for (let d = 0; d < 12; d++) { t = d0 + d * 86400000; let k = 0; for (let i = 0; i < 34; i++) if ((await pide(e11, await telefono(e11, d + 'G' + i), t / 1000)).status === 200) k++; porDia.push(k); }
Date.now = real;
r.tope_del_dia = porDia[0] === 32; r.tope_no_se_puede_quitar = porDia.reduce((a, b) => a + b, 0) === 320;
// 15) corte por consumo REAL (secreto de lectura opcional)
const lee = { TURN_USAGE_TOKEN: 'LECTURA', TURN_ACCOUNT_ID: 'cuenta1' }, da = async (e, n) => (await pide(e, await telefono(e, n))).status;
let base = Date.now(); Date.now = () => base; const pasa = (s) => { base += s * 1000; reloj += s; };
gql.length = 0; await da(nuevo(), 'R0'); r.sin_secreto_no_consulta = gql.length === 0;
const e12 = nuevo(lee); gb = null; const c0 = await da(e12, 'R1');
r.consulta_bien_hecha = c0 === 200 && gql.length === 1 && gql[0].auth === 'Bearer LECTURA' && gql[0].body.variables.cuenta === 'cuenta1' && /egressBytes/.test(gql[0].body.query);
pasa(90); gb = 799; const c1 = await da(e12, 'R2'); pasa(90); gb = 800; const c2 = await da(e12, 'R3');
r.corta_con_lo_real = c1 === 200 && c2 === 429;
pasa(90); gb = 'cae'; r.sigue_cortado_si_falla = (await da(e12, 'R4')) === 429;
pasa(90); gb = 10; r.vuelve_al_bajar = (await da(e12, 'R5')) === 200;
// sin dato (falla o no autorizado) manda el tope estimado, nunca sin tope
r.sin_dato_manda_lo_estimado = true;
for (const g of ['cae', 'error']) { gb = g; const e = nuevo(Object.assign({ TURN_MAX_GB: '5' }, lee)), x = []; for (let i = 0; i < 3; i++) x.push(await da(e, 'S' + i)); if (x.join() !== '200,200,429') r.sin_dato_manda_lo_estimado = false; }
gb = 1; const e13 = nuevo(Object.assign({ TURN_MAX_GB: '5' }, lee)), y = []; for (let i = 0; i < 3; i++) y.push(await da(e13, 'T' + i));
r.lo_estimado_sigue_mandando = y.join() === '200,200,429';
// el reloj del servicio anula también las credenciales VIVAS al llegar al tope; por debajo no toca nada
const tic = async (e) => { if (worker.scheduled) await worker.scheduled({}, e, ctx); };
const e14 = nuevo(lee), P = await telefono(e14, 'P'), Q = await telefono(e14, 'Q'); gb = 1; await pide(e14, P); const uP = 'u/' + nU; await pide(e14, Q); const uQ = 'u/' + nU;
await acaba(e14, P, uP); n = cf.length; pasa(300); await tic(e14); r.reloj_no_toca_por_debajo = cf.length === n;
pasa(300); gb = 801; cfModo = 'cae'; await tic(e14); cfModo = 'bien'; n = cf.length; pasa(300); await tic(e14);
r.reloj_anula_las_vivas = cf.length === n + 1 && cf[n].url.endsWith(encodeURIComponent(uQ) + '/revoke');
n = cf.length; pasa(300); await tic(e14); r.reloj_no_repite = cf.length === n;
Date.now = real;
const ok = Object.values(r).every((v) => v === true);
console.log('TURN ' + JSON.stringify(Object.assign(r, { resultado: ok ? 'OK' : 'FALLO' })));
process.exit(ok ? 0 : 1);
