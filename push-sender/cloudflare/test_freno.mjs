// F-161 (26-12): el toque llega al momento con el teléfono en línea y queda guardado si no lo está. Google simulado CON su freno: los mensajes
// con collapse_key, 20 seguidos por teléfono y luego 1 cada 3 min (guarda el último); con ttl 0 no frena, pero sin conexión se tiran.
// Reloj propio (nada depende de la hora ni del azar). Uso: node test_freno.mjs
import worker, { WakeGuard, makeTicket } from './worker.js';
import { readFileSync } from 'node:fs';
const MAX_TEL = Number(/^const MAX_TEL = (\d+);/m.exec(readFileSync(new URL('./worker.js', import.meta.url), 'utf8'))[1]); // Cloudflare no deja exportar números
let ahora = Date.UTC(2026, 11, 26, 12, 0, 0); Date.now = () => ahora;
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64');
const SA_B64 = JSON.stringify({ client_email: 'a@prueba', private_key: '-----BEGIN PRIVATE KEY-----\n' + pem.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n' });
const WAKE_KEY = Buffer.alloc(32, 7).toString('base64');
// ---- Google
const tels = new Map(); let falla = 0, alMandar = null;
const tel = (id) => { if (!tels.has(id)) tels.set(id, { linea: true, cubo: 20, cuboAt: ahora, cola: [], llega: [], fuera: false }); return tels.get(id); };
function entrega(t) {
  t.cubo = Math.min(20, t.cubo + (ahora - t.cuboAt) / 180000); t.cuboAt = ahora;
  t.cola = t.cola.filter((m) => m.hasta >= ahora); if (!t.linea) return;
  t.cola = t.cola.filter((m) => { if (m.ck) { if (t.cubo < 1) return true; t.cubo -= 1; } t.llega.push({ at: ahora, data: m.data, ck: m.ck }); return false; });
}
globalThis.fetch = async (url, init) => {
  if (String(url).includes('oauth2')) return new Response('{"access_token":"at","expires_in":3600}', { status: 200 });
  const m = JSON.parse(init.body).message, t = tel(m.token), a = m.android;
  if (alMandar) { const f = alMandar; alMandar = null; await f(m); }
  if (t.fuera) return new Response('{"error":{"status":"UNREGISTERED"}}', { status: 404 });
  if (falla > 0) { falla--; return new Response('{"error":{"status":"UNAVAILABLE"}}', { status: 503 }); }
  if (m.data.t === 'seal') { t.sello = m.data; return new Response('{"name":"x"}', { status: 200 }); }
  const seg = parseInt(a.ttl, 10), ck = a.collapse_key || '';
  if (a.priority !== 'high') t.baja = true;
  if (seg === 0) { if (t.linea) t.llega.push({ at: ahora, data: m.data, ck: '' }); return new Response('{"name":"x"}', { status: 200 }); }
  if (ck) t.cola = t.cola.filter((x) => x.ck !== ck);
  t.cola.push({ ck, data: m.data, hasta: ahora + seg * 1000 }); entrega(t);
  return new Response('{"name":"x"}', { status: 200 });
};
// ---- Cloudflare: un objeto por teléfono, con su alarma (una sola: ponerla otra vez la cambia)
function nube(conf) {
  const objs = new Map(), env = Object.assign({ SA_B64, WAKE_KEY }, conf && conf.env); let filas = 0;
  if (!(conf && conf.sinObjeto)) env.WAKE_GUARD = { idFromName: (n) => n, get: (id) => {
    if (!objs.has(id)) {
      const m = new Map(), o = { m, alarma: null };
      const st = { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { filas++; m.set(k, structuredClone(v)); }, delete: async (k) => { filas++; return m.delete(k); },
        list: async () => new Map([...m].map(([k, v]) => [k, structuredClone(v)])), getAlarm: async () => o.alarma, setAlarm: async (t) => { if (conf && conf.sinAlarma) throw new Error('sin cupo'); filas++; o.alarma = Number(t); }, deleteAlarm: async () => { o.alarma = null; } };
      o.g = new WakeGuard({ storage: st }, env); objs.set(id, o);
    }
    return { fetch: (u, init) => conf && conf.objetoCaido ? Promise.reject(new Error('sin cupo')) : objs.get(id).g.fetch(new Request(u, init)) };
  } };
  const pide = async (body) => { const r = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), env, { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); } }); return r.status; };
  const pasa = async (s, quieta) => { for (let i = 0; i < s; i++) { ahora += 1000; for (const o of objs.values()) if (!quieta && o.alarma !== null && o.alarma <= ahora) { o.alarma = null; await o.g.alarm(); } for (const t of tels.values()) entrega(t); } };
  return { pide, pasa, objs, filas: () => filas };
}
let n = 0; const nuevo = () => 'fcm-freno-' + String(++n).padStart(5, '0') + 'x'.repeat(140);
const cubre = (t, at) => t.llega.some((x) => x.at >= at);
const r = {};
{ // 1 · en línea, 3 h de toques, uno cada 40 s: cada uno llega en el acto
  const c = nube(), tk = nuevo(), t = tel(tk); let peor = 0;
  for (let i = 0; i < 270; i++) { const at = ahora; await c.pide({ to: tk }); let e = 0; for (; e < 40 && !cubre(t, at); e++) await c.pasa(1); peor = Math.max(peor, e); await c.pasa(40 - e); }
  r.info1 = { peor_s: peor, llegadas: t.llega.length, filas: c.filas() }; r.al_momento = peor === 0 && !t.baja; r.sin_freno = t.cubo >= 1;
}
{ // 2 · dos horas sin conexión: al volver, uno solo; y los de los últimos minutos no pasan de los guardados
  const c = nube(), tk = nuevo(), t = tel(tk); t.linea = false;
  for (let i = 0; i < 100; i++) { await c.pide({ to: tk }); await c.pasa(72); }
  await c.pasa(420); t.linea = true; await c.pasa(900); r.apagado_uno_solo = t.llega.length === 1;
}
{ // 3 · sin conexión en cualquier momento y por cualquier rato: ningún toque queda sin una llegada después
  let mal = [];
  for (const desde of [0, 1, 30, 90, 170, 199, 200, 201, 230, 320]) for (const dura of [1, 20, 120, 299, 301, 600, 4000]) {
    const c = nube(), tk = nuevo(), t = tel(tk), t0 = ahora, toques = [];
    for (let s = 0; s < 420; s++) { t.linea = !(s >= desde && s < desde + dura); if ([0, 5, 35, 95, 175, 198, 200, 203, 325].includes(s)) { toques.push(ahora); await c.pide({ to: tk }); } await c.pasa(1); }
    const falta = desde + dura - 420; if (falta > 0) await c.pasa(falta); t.linea = true; await c.pasa(300);
    if (!toques.every((x) => cubre(t, x))) mal.push(desde + '/' + dura); tels.delete(tk);
  }
  r.info3 = mal.slice(0, 5); r.ninguno_perdido = mal.length === 0;
}
{ // 4 · un toque suelto: el del momento con su número n, y un solo guardado que dice en g cuál fue el último (la app nueva no hace nada con él)
  const c = nube(), b = nuevo(), t = tel(b); await c.pide({ to: b }); await c.pasa(100); await c.pide({ to: b }); await c.pasa(900); const l = t.llega;
  r.app_de_hoy = l.length === 3 && l.every((x) => x.data.t === 'wake'); r.guardado_dice_cual = l.length === 3 && !!l[1].data.n && l[1].data.n > l[0].data.n && l[2].data.g === l[1].data.n;
}
{ // 5 · el tope por contacto y por teléfono; con MAX_TEL mayor que 8, los toques de un contacto no dejan sin toque a la llamada de otro
  const c = nube(), a = nuevo(), t = tel(a); await c.pide({ seal: a }); const exp = Math.floor(ahora / 1000) + 86400, bol = (x) => t.sello ? makeTicket(t.sello.s, t.sello.k, x.repeat(16), 0, exp) : a;
  const ana = await bol('a'), luis = await bol('b'); let st = []; for (let i = 0; i < 9; i++) { st.push(await c.pide({ to: ana })); await c.pasa(8); }
  const at = ahora, sl = await c.pide({ to: luis }); r.tope_por_contacto = st.filter((x) => x === 200).length === 8 && st[8] === 429; if (MAX_TEL > 8) r.llamada_de_otro_pasa = sl === 200 && cubre(t, at);
  let bien = 0; for (const x of '0123456789') for (let i = 0; i < 8; i++) if (await c.pide({ to: await bol(x) }) === 200) bien++; r.tope_por_telefono = 8 + (sl === 200 ? 1 : 0) + bien === MAX_TEL;
}
{ // 6 · sin objeto, sin llave o sin alarma: los dos en el acto, nunca perdido
  let ok = true;
  for (const conf of [{ sinObjeto: true }, { objetoCaido: true }, { sinAlarma: true }]) {
    const c = nube(conf), a = nuevo(), b = nuevo(), tb = tel(b); tb.linea = false; const sa = await c.pide({ to: a }), sb = await c.pide({ to: b }); await c.pasa(3600); tb.linea = true; await c.pasa(1);
    ok = ok && sa === 200 && sb === 200 && tel(a).llega.some((x) => !x.ck) && tb.llega.length === 1 && tel(a).llega.some((x) => x.data.n) && !!tb.llega[0].data.g;
  }
  r.sin_nube_tambien = ok;
}
{ // 7 · Google falla al mandar el guardado: se repite hasta que sale; un teléfono que ya no existe no se repite
  const c = nube(), a = nuevo(), t = tel(a); t.linea = false; await c.pide({ to: a }); await c.pasa(100); falla = 8; await c.pasa(14400); t.linea = true; await c.pasa(5);
  r.google_falla = falla === 0 && t.llega.length === 1; falla = 0;
  const d = nuevo(), td = tel(d); td.linea = false; await c.pide({ to: d }); await c.pasa(100); falla = 6; await c.pasa(500); falla = 0; const dt = ahora; await c.pide({ to: d }); await c.pasa(400); td.linea = true; await c.pasa(1);
  r.vuelve_google_no_espera_1h = td.llega.some((x) => x.ck && x.at >= dt);
  const b = nuevo(); await c.pide({ to: b }); tel(b).fuera = true; await c.pasa(300); const f = c.filas(); await c.pasa(3600); r.ya_no_existe = c.filas() === f;
}
{ // 8 · pasado el tope (8 en 5 min) se contesta 429, pero queda uno guardado
  const c = nube(), a = nuevo(), t = tel(a); t.linea = false; for (let i = 0; i < 8; i++) { await c.pide({ to: a }); await c.pasa(30); }
  const at = ahora, st = await c.pide({ to: a }); await c.pasa(900); t.linea = true; await c.pasa(5); const u = t.llega.filter((x) => x.at >= at && x.ck); r.tope_guarda = st === 429 && u.length === 1 && !u[0].data.g; // sin g: nadie recibió ese toque
}
{ // 9 · un toque que entra mientras la alarma está mandando el guardado
  const c = nube(), a = nuevo(), t = tel(a); await c.pide({ to: a }); await c.pasa(150); let at = 0;
  alMandar = async () => { t.linea = false; at = ahora; await c.pide({ to: a }); }; await c.pasa(51); const linea = t.linea; await c.pasa(900); t.linea = true; await c.pasa(5); r.cruce_con_la_alarma = !linea && at > 0 && cubre(t, at);
}
{ // 9b · la alarma se atrasa 50 s y entra un toque frenado: no se le empuja la hora
  const c = nube(), a = nuevo(), t = tel(a); t.linea = false; for (let i = 0; i < 8; i++) await c.pide({ to: a }); await c.pasa(250, true); await c.pide({ to: a }); await c.pasa(2); await c.pasa(60);
  t.linea = true; await c.pasa(1); r.atrasada_no_se_empuja = t.llega.some((x) => x.ck);
}
{ // 9c · sin la clave WAKE_KEY puesta a mano: basta pegar el archivo; sello y boleto funcionan, y la clave no es la de otra cuenta
  const c = nube({ env: { WAKE_KEY: '' } }), a = nuevo(), t = tel(a), st = await c.pide({ seal: a }), at = ahora;
  r.basta_pegar = st === 200 && !!t.sello && await c.pide({ to: t.sello.s }) === 200 && await c.pide({ to: await makeTicket(t.sello.s, t.sello.k, '0123456789abcdef', 0, Math.floor(ahora / 1000) + 86400) }) === 200 && cubre(t, at) && await nube().pide({ to: t.sello.s }) === 403;
}
{ // 10 · la dirección del teléfono no se guarda en claro
  const c = nube(), a = nuevo(); await c.pide({ to: a }); const todo = JSON.stringify([...c.objs.values()].map((o) => [...o.m])); r.guardado_cifrado = c.objs.size > 0 && /s1\./.test(todo) && !todo.includes(a);
}
const ok = Object.entries(r).every(([k, v]) => /^info/.test(k) || v === true);
r.resultado = ok ? 'OK' : 'FALLO'; console.log('TEST_FRENO ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
