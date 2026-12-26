// Lo vencido se BORRA del servicio de toques (antes solo dejaba de valer): las horas de los toques a los 5 min del último, los boletos
// retirados a los 160 días, y lo del servidor de paso al acabar su plazo. También lo que ya estaba guardado y vencido, en cuanto se toca
// ese teléfono. Sin retrasar el guardado y con un gasto con tope. Reloj propio: salta de alarma en alarma. Uso: node test_borra.mjs
import worker, { WakeGuard, makeTicket, revokeMac } from './worker.js';
const MIN = 60000, DIA = 86400000, T0 = Date.UTC(2026, 11, 26, 12, 0, 0); let ahora = T0; Date.now = () => ahora;
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const pem = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64');
const SA_B64 = JSON.stringify({ client_email: 'a@prueba', private_key: '-----BEGIN PRIVATE KEY-----\n' + pem.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n' });
const WAKE_KEY = Buffer.alloc(32, 7).toString('base64');
let falla = false, mandados = [], sello = null;
globalThis.fetch = async (url, init) => {
  if (String(url).includes('oauth2')) return new Response('{"access_token":"at","expires_in":3600}', { status: 200 });
  if (falla) return new Response('{"error":{"status":"UNAVAILABLE"}}', { status: 503 });
  const m = JSON.parse(init.body).message; if (m.data.t === 'seal') sello = m.data; else mandados.push({ at: ahora, g: m.data.g, guardado: !!m.android.collapse_key });
  return new Response('{"name":"x"}', { status: 200 });
};
function nube(conf) {
  const objs = new Map(), env = { SA_B64, WAKE_KEY }, gasto = { filas: 0, pedidos: 0 }; conf = conf || {};
  const obj = (id) => {
    if (!objs.has(id)) {
      const m = new Map(), o = { m, alarma: null }, cupo = () => { if (conf.sinCupo) throw new Error('sin cupo'); gasto.filas++; };
      const st = { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { cupo(); m.set(k, structuredClone(v)); }, delete: async (k) => { if (m.has(k)) cupo(); return m.delete(k); },
        list: async (q) => new Map([...m].filter(([k]) => k.startsWith((q && q.prefix) || '')).sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([k, v]) => [k, structuredClone(v)])),
        getAlarm: async () => o.alarma, setAlarm: async (t) => { cupo(); o.alarma = Number(t); }, deleteAlarm: async () => { o.alarma = null; } };
      o.g = new WakeGuard({ storage: st }, env); objs.set(id, o);
    }
    return objs.get(id);
  };
  env.WAKE_GUARD = { idFromName: (n) => n, get: (id) => ({ fetch: (u, init) => { gasto.pedidos++; return obj(id).g.fetch(new Request(u, init)); } }) };
  const pide = async (body) => { const ps = [], r = await worker.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), env, { waitUntil: (p) => ps.push(p) }); if (body.to && !String(body.to).startsWith('s2.')) await Promise.all(ps); return r.status; };
  const pasa = async (ms) => { // de alarma en alarma
    const fin = ahora + ms; let vueltas = 0;
    for (;;) { const o = [...objs.values()].filter((x) => x.alarma !== null && x.alarma <= fin).sort((a, b) => a.alarma - b.alarma)[0]; if (!o) break; if (++vueltas > 5000) throw new Error('alarma sin fin'); ahora = Math.max(ahora, o.alarma); o.alarma = null; gasto.pedidos++; await o.g.alarm(); }
    ahora = fin;
  };
  const mio = () => { const l = [...objs].filter(([id]) => !/^nexo-/.test(id)); if (l.length !== 1) throw new Error('objetos: ' + l.length); return l[0][1]; };
  const directo = async (op) => (await env.WAKE_GUARD.get('tel').fetch('https://guard/', { method: 'POST', body: JSON.stringify(op) })).json();
  return { pide, pasa, obj, mio, directo, gasto, conf };
}
let n = 0; const nuevo = () => 'fcm-borra-' + String(++n).padStart(5, '0') + 'x'.repeat(140);
const claves = (o) => [...o.m.keys()].sort().join(' '), CID = 'a'.repeat(16), CID2 = 'b'.repeat(16), r = {}, info = {};
const boletos = async (c, tok) => { await c.pide({ seal: tok }); const s = sello; return { s, de: (cid, ep) => makeTicket(s.s, s.k, cid, ep, Math.floor(ahora / 1000) + 30 * 86400), retira: async (cid, ep) => c.pide({ revoke: s.s, cid, ep, m: await revokeMac(s.k, cid, ep) }) }; };
{ // 1 · un toque suelto: el guardado sale a los 200 s como siempre, y a los 5 min no queda nada ni alarma puesta
  const c = nube(), a = nuevo(); mandados = []; const t = ahora; await c.pide({ to: a }); const o = c.mio();
  await c.pasa(200000); r.guardado_a_su_hora = mandados.length === 2 && mandados[1].guardado && mandados[1].at === t + 200000 && !!mandados[1].g;
  await c.pasa(99000); r.antes_del_plazo_sigue = claves(o) === 'h:wake'; await c.pasa(2000); r.horas_borradas = claves(o) === ''; await c.pasa(400 * DIA); r.sin_alarma_de_mas = o.alarma === null && claves(o) === '';
}
{ // 2 · el tope no se afloja: 8 toques; a los 299 s del primero, frenado
  const c = nube(), a = nuevo(); for (let i = 0; i < 8; i++) await c.pide({ to: a }); await c.pasa(299000); r.tope_igual = await c.pide({ to: a }) === 429; await c.pasa(2000); r.tope_se_libera = await c.pide({ to: a }) === 200;
}
{ // 3 · el retiro de un boleto vale 160 días y entonces se borra; los toques de en medio no lo adelantan ni lo pierden
  const c = nube(), a = nuevo(), b = await boletos(c, a), viejo = await b.de(CID, 0), otro = await b.de(CID2, 0), t = ahora; r.retiro_ok = await b.retira(CID, 1) === 200; const o = c.mio();
  await c.pasa(10 * MIN); r.sello_borrado = claves(o) === 'rv:' + CID; r.retirado_no_pasa = await c.pide({ to: viejo }) === 403 && await c.pide({ to: otro }) === 200;
  await c.pasa(10 * MIN); r.queda_solo_el_retiro = claves(o) === 'rv:' + CID; await c.pasa(t + 160 * DIA - 1000 - ahora); r.retiro_hasta_el_final = claves(o) === 'rv:' + CID; await c.pasa(2000); r.retiro_borrado = claves(o) === '' && o.alarma === null;
}
{ // 4 · dos retiros con fechas distintas: cada uno a la suya
  const c = nube(), b = await boletos(c, nuevo()); await b.retira(CID, 1); await c.pasa(10 * DIA); await b.retira(CID2, 1); const o = c.mio();
  await c.pasa(150 * DIA + MIN); r.cada_retiro_a_su_fecha = claves(o) === 'rv:' + CID2; await c.pasa(10 * DIA); r.los_dos_borrados = claves(o) === '';
}
{ // 5 · lo que dejó la versión de antes (vencido y sin alarma) se limpia en cuanto se toca ese teléfono, y lo vigente se queda
  for (const con of ['wake', 'seal', 'retirado']) {
    const c = nube(), a = nuevo(), b = await boletos(c, a), viejo = await b.de(CID, 0), o = c.mio(); o.m.clear(); o.alarma = null;
    o.m.set('h:wake', [[ahora - 9 * DIA, CID]]); o.m.set('h:seal', [ahora - 9 * DIA]); o.m.set('rv:' + CID2, { ep: 3, until: ahora - 1 }); o.m.set('rv:' + CID, { ep: 2, until: ahora + 50 * DIA }); o.m.set('td', { dia: '2026-01-01', n: 2 }); o.m.set('tts', []); o.m.set('tc', [{ u: 'x', exp: ahora - 1 }]);
    const st = await c.pide(con === 'seal' ? { seal: a } : { to: con === 'wake' ? a : viejo }); await c.pasa(11 * MIN);
    r['viejo_limpio_' + con] = st === (con === 'retirado' ? 403 : 200) && claves(o) === 'rv:' + CID && await c.pide({ to: viejo }) === 403; await c.pasa(50 * DIA); r['viejo_todo_' + con] = claves(o) === '';
  }
}
{ // 6 · Google caído: el guardado sigue esperando con su número (g) aunque la hora del toque ya haya vencido
  const c = nube(), a = nuevo(); await c.pide({ to: a }); const o = c.mio(), num = String(o.m.get('h:wake')[0][0]); falla = true; await c.pasa(3 * 3600000); mandados = []; r.espera_con_lo_suyo = claves(o) === 'h:wake p'; falla = false; await c.pasa(2 * 3600000);
  r.sale_con_su_numero = mandados.length === 1 && mandados[0].g === num; await c.pasa(6 * MIN); r.y_se_borra = claves(o) === '';
}
{ // 7 · un toque justo cuando toca borrar no espera más de sus 200 s
  const c = nube(), a = nuevo(); await c.pide({ to: a }); await c.pasa(299999); mandados = []; const t = ahora; await c.pide({ to: a }); await c.pasa(200000); r.toque_al_borde = mandados.length === 2 && mandados[1].at === t + 200000; await c.pasa(10 * MIN); r.borde_borrado = claves(c.mio()) === '';
}
{ // 8 · servidor de paso: cuenta y credencial valen lo de siempre; después no queda nada. Las cuentas de todos no se tocan
  const c = nube(), s = () => Math.floor(ahora / 1000), p = await c.directo({ t: 'pide', ts: s() }), rep = await c.directo({ t: 'pide', ts: s() }); await c.directo({ t: 'anota', u: 'u1', dia: '2026-12-26' }); const o = c.obj('tel');
  await c.pasa(40 * MIN); r.paso_viva = p.ok && rep.why === 'repetida' && (await c.directo({ t: 'busca', ts: s(), u: 'u1' })).ok; for (let i = 1; i < 20; i++) { ahora += 1000; await c.directo({ t: 'pide', ts: s() }); }
  await c.pasa(2 * 3600000); r.paso_tope_del_dia = (await c.directo({ t: 'pide', ts: s() })).why === 'tope'; await c.pasa(2 * DIA); r.paso_borrado = claves(o) === '' && o.alarma === null;
  const g = c.obj('nexo-turn-v1'); await g.g.fetch(new Request('https://g/', { method: 'POST', body: JSON.stringify({ t: 'reserva', s: 60, max: 1e9 }) })); await g.g.fetch(new Request('https://g/', { method: 'POST', body: JSON.stringify({ t: 'vivas', pon: 'x' }) })); r.cuentas_de_todos_quietas = g.alarma === null;
}
{ // 9 · gasto (filas escritas: 100.000 al día gratis): el toque en sí, cero más; suelto, dos más; conversando, una más por cada guardado
  const c = nube(), a = nuevo(), b = await boletos(c, a), t = await b.de(CID, 0); await c.pasa(DIA); const g0 = { ...c.gasto };
  await c.pide({ to: t }); info.toque = c.gasto.filas - g0.filas; await c.pasa(DIA); info.suelto = { filas: c.gasto.filas - g0.filas, pedidos: c.gasto.pedidos - g0.pedidos };
  const g1 = { ...c.gasto }; mandados = []; for (let i = 0; i < 60; i++) { await c.pide({ to: t }); await c.pasa(MIN); } await c.pasa(DIA); const gu = mandados.filter((x) => x.guardado).length; info.hora = { filas: c.gasto.filas - g1.filas, guardados: gu };
  r.gasto_toque = info.toque === 3; r.gasto_suelto = info.suelto.filas <= 6 && info.suelto.pedidos <= 3; r.gasto_conversando = info.hora.filas <= 60 + 4 * gu + 1;
}
{ // 10 · sin cupo a mitad: el toque sale igual y, al volver el cupo, el siguiente toque limpia
  const c = nube(), a = nuevo(); await c.pide({ to: a }); await c.pasa(210000); c.conf.sinCupo = true; await c.pasa(10 * MIN); mandados = []; r.sin_cupo_sale = await c.pide({ to: a }) === 200 && mandados.length === 2;
  c.conf.sinCupo = false; await c.pide({ to: a }); await c.pasa(11 * MIN); r.vuelve_cupo_limpia = claves(c.mio()) === '';
}
const mal = Object.keys(r).filter((k) => r[k] !== true); console.log('TEST_BORRA ' + JSON.stringify({ ...r, info, mal, resultado: mal.length ? 'FALLO' : 'OK' })); process.exit(mal.length ? 1 : 0);
