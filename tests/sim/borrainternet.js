// «Borrar mis datos de internet» (dueño 27-12), por el camino real: la tarjeta de Ajustes, copia_cuenta.js con el Google de la réplica
// (mock_copia.js) y net_wake.js contra el servicio de avisos de verdad (push-sender/cloudflare/worker.js con sus objetos).
//  B1 el aviso dice qué se pierde: con contactos de confianza, que solo queda esa vía; sin ellos, que no podrá recuperarla. Cancelar no borra nada.
//  B2 Borrar quita la copia de Google y el toque guardado; los contactos quitados siguen sin poder despertar y el tope de toques sigue.
//  B3 la copia NO vuelve a subir sola (ni al cambiar la cuenta ni al reabrir la app); la vieja llave no se reutiliza al volver a encenderla.
//  B4 «Volver a guardar mi cuenta en Google» la sube otra vez.
//  B5 si Google falla no se dice «listo» y se reintenta solo; si el servicio no conoce la petición (el de antes) o no hay red, se dice.
//  B6 con pregunta personal puesta, sin contestarla no se borra (quien tome el teléfono no deja al dueño sin su copia).
//  B7 nadie sin la llave de ese teléfono puede pedir el borrado; una petición vieja no vale.
// Uso: node borrainternet.js <dir_build>
'use strict';
const path = require('path'), { webcrypto } = require('crypto'), { pathToFileURL } = require('url');
const { importSrc } = require('./srcmod'), { copiaApi } = require('./mock_copia');
if (!globalThis.crypto) globalThis.crypto = webcrypto;
const fallos = [], r = { prueba: 'borrainternet' };
const ok = (k, v, info) => { r[k] = !!v; if (!v) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
const espera = async (f, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 4000)) { if (await f()) return true; await new Promise((q) => setTimeout(q, 25)); } return false; };
(async () => {
  // ── el servicio de avisos, el de verdad ──
  const W = await import(pathToFileURL(path.join(__dirname, '../../push-sender/cloudflare/worker.js')).href);
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const pem = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('pkcs8', kp.privateKey))).toString('base64');
  const env = { SA_B64: JSON.stringify({ client_email: 'a@prueba', private_key: '-----BEGIN PRIVATE KEY-----\n' + pem.match(/.{1,64}/g).join('\n') + '\n-----END PRIVATE KEY-----\n' }), WAKE_KEY: Buffer.alloc(32, 7).toString('base64') };
  const objs = new Map(); let sello = null, modo = 'bien'; const pedidos = [];
  env.WAKE_GUARD = { idFromName: (n) => n, get: (id) => {
    if (!objs.has(id)) { const m = new Map(), o = { m, alarma: null }; o.g = new W.WakeGuard({ storage: { get: async (k) => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async (k) => m.delete(k), list: async () => new Map(m), getAlarm: async () => o.alarma, setAlarm: async (t) => { o.alarma = t; } } }, env); objs.set(id, o); }
    return { fetch: (u, i) => objs.get(id).g.fetch(new Request(u, i)) };
  } };
  const aW = (body) => W.default.fetch(new Request('https://w.test/', { method: 'POST', body: JSON.stringify(body) }), env, { waitUntil: () => {} });
  globalThis.fetch = async (url, init) => {
    if (String(url).includes('oauth2')) return new Response('{"access_token":"at","expires_in":3600}', { status: 200 });
    if (String(url).includes('googleapis')) { const m = JSON.parse(init.body).message; if (m.data.t === 'seal') sello = m.data; return new Response('{"name":"x"}', { status: 200 }); }
    const b = JSON.parse(init.body); pedidos.push(b);
    if (modo === 'sinred') throw new TypeError('Failed to fetch');
    if (modo === 'viejo') return new Response('{"error":"falta \\"to\\" (token FCM)"}', { status: 400 });
    return aW(b);
  };
  const tel0 = () => [...objs].find(([id]) => !/^nexo-/.test(id))[1];
  await aW({ seal: 'fcm-borrainternet' + 'x'.repeat(140) });

  // ── la app ──
  const { JSDOM } = require('jsdom'); const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
  global.window = global; global.document = dom.window.document; global.localStorage = dom.window.localStorage; global.CustomEvent = dom.window.CustomEvent;
  const eventos = []; global.addEventListener = () => {}; global.dispatchEvent = (e) => { eventos.push(e.type); return true; };
  const archivos = new Map([['nexo_e2e_identity.json', '{"pub":"x","priv":"y"}']]), tel = { docs: new Map(), blockStore: new Map() }, nativo = { opts: { telefono: tel } };
  let googleMal = false;
  const api = copiaApi(nativo, (n, f) => (a) => new Promise((si, no) => { if (n === 'bsBorrar' && googleMal) return si({ ok: false }); f({ resolve: si, reject: (e) => no(new Error(e)) }, a || {}); }));
  global.Capacitor = { Plugins: { NexoBLE: Object.assign(api, {
    loadFromFile: async ({ filename }) => (archivos.has(filename) ? { exists: true, content: archivos.get(filename) } : { exists: false }),
    saveToFile: async ({ filename, content }) => { archivos.set(filename, content); return {}; } }) } };
  const regla = await importSrc('fenix/fenix_regla.js'), C = await importSrc('fenix/copia_cuenta.js'), { netWake } = await importSrc('net/net_wake.js');
  const UI = await importSrc('ui/borrar_internet.js').catch((e) => { ok('B0_existe_el_boton', false, e.message); return null; });
  const net = Object.assign(Object.create(netWake), { state: { senderUrl: 'https://w.test/' }, me: () => 'nxaaaaaaaa', _saveState() {}, peers: new Map() });
  net._wakeSeal({ token: 'x', sealed: sello.s, sk: sello.k });
  let pide = false, pase = false, contactos = [];
  const fenix = { pz: { s: 'cd'.repeat(16), i: regla.FX_PIN_A2, kp: 'ab'.repeat(32) }, state: null, recovery: null,
    puertaEstado: async () => ({ pide, q: '¿Cómo se llamaba?' }), puertaPregunta: async (a) => { pase = a === 'luna'; return pase ? { ok: true } : { err: 'mal' }; }, puertaPasar: async () => { const p = !pide || pase; pase = false; return p; } };
  global.bleInterface = { localNexoId: 'nxaaaaaaaa', localDeviceName: 'A', getBLEContacts: () => contactos, fenix, net };
  const enGoogle = () => tel.blockStore.size, texto = () => document.body.textContent;
  const tk = async (cid, ep) => W.makeTicket(sello.s, sello.k, cid, ep, Math.floor(Date.now() / 1000) + 86400);
  await C.copiaInstalar(global.bleInterface); await C.copiaSync();
  ok('B0_copia_en_google', enGoogle() > 0, JSON.stringify([...tel.blockStore.keys()]));
  if (UI) {
    const hoja = document.createElement('div'); hoja.innerHTML = '<div id="nx-bi-st"></div><div id="nx-bi-bt"></div>'; /* la tarjeta de profile.js */ document.body.appendChild(hoja); UI.borrarInternetPon(hoja);
    const q = (s) => document.querySelector(s), abre = async () => { q('#nx-bi-btn').click(); return espera(() => q('#nx-bi-aviso')); };
    const borra = async () => { await abre(); q('.bi-si').click(); return espera(() => q('.bi-fin')); };
    // B1
    await abre(); ok('B1_sin_contactos', /no podrás recuperar/.test(texto()), texto()); q('.bi-no').click();
    fenix.state = { t: 2, nodes: { nxbbbbbbbb: {}, nxcccccccc: {}, nxdddddddd: { lost: 1 } } };
    await abre(); ok('B1_con_contactos', /contactos de confianza/.test(texto()) && !/no podrás recuperar/.test(texto()), texto()); q('.bi-no').click();
    ok('B1_cancelar', enGoogle() > 0 && !q('#nx-bi-aviso') && !pedidos.length);
    // B6
    pide = true; await abre(); q('.bi-si').click(); await espera(() => q('.preg-ok') || q('.bi-fin'), 1500);
    ok('B6_pide_la_pregunta', q('.preg-ok') && enGoogle() > 0 && !pedidos.length, texto());
    ok('B6_nucleo_cerrado', (await C.nubeBorrar()) === 'puerta' && enGoogle() > 0);
    document.querySelectorAll('.nx-ask, #nx-bi-aviso').forEach((x) => x.remove()); pide = false;
    // B2
    const A = 'a1'.repeat(8), Q = 'b2'.repeat(8);
    net.wakeRevoke('nxqqqqqqqq'); await espera(() => pedidos.some((b) => b.revoke)); await aW({ to: await tk(A, 1) });
    const k0 = [...tel0().m.keys()], ret = pedidos.find((b) => b.revoke);
    ok('B2_habia_toque', k0.includes('p') && k0.some((k) => k.startsWith('rv:')), k0.join());
    ok('B2_dice_hecho', await borra() && /✅/.test(texto()), texto()); q('.bi-fin').click();
    const k1 = [...tel0().m.keys()];
    ok('B2_google_vacio', enGoogle() === 0); ok('B2_toque_borrado', !k1.includes('p'), k1.join());
    ok('B2_quitado_sigue_quitado', (await aW({ to: await tk(ret.cid, 0) })).status === 403);
    ok('B2_tope_sigue', (tel0().m.get('h:wake') || []).length === 1);
    // B3
    contactos = [{ nexoId: 'nxeeeeeeee', deviceName: 'E' }]; await C.copiaSync(); await C.copiaSync();
    ok('B3_no_vuelve_sola', enGoogle() === 0 && C.copiaEstado().sinNube === true);
    fenix.pz.i = regla.FX_PIN_ITERS; eventos.length = 0; await C.copiaSync();
    ok('B3_sin_avisos_de_google', !eventos.includes('nexo:copia:pinviejo') && !C.copiaEstado().pinViejo, eventos.join()); fenix.pz.i = regla.FX_PIN_A2;
    const g = JSON.parse(archivos.get('nexo_copia.json')); ok('B3_queda_guardado', g.sinNube === true);
    // B4
    ok('B4_boton', await espera(() => q('#nx-bi-volver'))); q('#nx-bi-volver').click();
    ok('B4_vuelve', await espera(() => enGoogle() > 0) && !C.copiaEstado().sinNube);
    await espera(() => !q('#nx-bi-volver')); ok('B4_llave_nueva', JSON.parse(archivos.get('nexo_copia.json')).M !== g.M);
    // B5
    googleMal = true; modo = 'viejo'; await borra();
    ok('B5_no_dice_hecho', !/✅/.test(q('#nx-bi-aviso').textContent) && /Google/.test(q('#nx-bi-aviso').textContent), q('#nx-bi-aviso').textContent); q('.bi-fin').click();
    googleMal = false; await C.copiaSync(); ok('B5_google_se_reintenta', enGoogle() === 0);
    modo = 'sinred'; ok('B5_sin_red', (await net.avisosBorrar()) === 'fallo'); modo = 'viejo'; ok('B5_servicio_de_antes', (await net.avisosBorrar()) === 'fallo'); modo = 'bien';
    ok('B5_sin_servicio_nada', (await Object.assign(Object.create(netWake), { state: { senderUrl: 'https://w.test/' }, me: () => 'nxaaaaaaaa' }).avisosBorrar()) === 'nada');
    // B7
    await aW({ to: await tk(A, 1) }); pedidos.length = 0; await net.avisosBorrar(); const bueno = pedidos[0];
    ok('B7_buena', bueno && !tel0().m.has('p')); await aW({ to: await tk(A, 1) });
    ok('B7_otra_llave', (await aW(Object.assign({}, bueno, { m: 'A'.repeat(22) }))).status === 403 && tel0().m.has('p'));
    const D = Date.now; Date.now = () => D() + 3600e3; const vieja = await aW(bueno), dv = await vieja.json(); Date.now = D;
    ok('B7_vieja', vieja.status === 403 && Number.isInteger(dv.ahora) && tel0().m.has('p'));
    Date.now = () => D() - 7200e3; const m0 = Date.now; // reloj del teléfono mal: se corrige con la hora del servicio
    globalThis.fetch = ((f) => async (u, i) => { if (!/w\.test/.test(u)) return f(u, i); Date.now = D; try { return await f(u, i); } finally { Date.now = m0; } })(globalThis.fetch);
    ok('B7_reloj_mal', (await net.avisosBorrar()) === 'borrado' && !tel0().m.has('p')); Date.now = D;
  }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('BORRAINTERNET ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('BORRAINTERNET ' + JSON.stringify({ prueba: 'borrainternet', resultado: 'FALLO', fallos, error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
