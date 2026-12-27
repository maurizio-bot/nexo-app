// F-104, paso 3: el sello de fecha. El servicio de verdad firma «resumen de la huella + día»; el teléfono lo pide UNA vez y va dentro de la solicitud.
//  F1 firmado, y el servicio no guarda nada de la cuenta · F2 hasta la fecha puesta al desplegar dice «de antes», y sin fecha puesta no da sellos · F3 se pide una sola vez, también tras reiniciar
//  F4 servicio sin publicar, sin red o con «Usar Tor siempre»: la solicitud sale igual, no se insiste y NO se dice nada · F5 días, y nada desde los 30
//  F6 sin sello: «no se sabe» (solo si mi teléfono puede comprobar sellos) · F7 el de otra cuenta, o con el día cambiado, no vale
//  F11 lo que se le pide no dice de qué cuenta es
//  F10 cuenta que ya existía y pide pasada la fecha: no manda sello (diría que es nueva) y no insiste
//  F8 vuelve con la cuenta recuperada · F9 con otra identidad se pide otro
'use strict';
const { importSrc } = require('./srcmod'), nube = require('./_senalnube');
const LOG = console.log;
(async () => {
  const r = { prueba: 'senalfecha' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info !== undefined ? ' ' + String(info).slice(0, 300) : '')); };
  const disk = {}, ls = {}, DIA = 86400000, T0 = Date.UTC(2027, 0, 10, 12); let ahora = T0; Date.now = () => ahora;
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return {}; } };
  global.localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
  global.window = { crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plug } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, vaultLoadContacts: () => [], vaultSaveContacts() {} };
  const w0 = console.warn; if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  try {
    const C = await importSrc('vault/e2e_crypto.js'); await C.initE2E();
    const H = await importSrc('ui/ble_helpers.js'), M = await importSrc('net/net_req.js'), CD = await importSrc('fenix/cuenta_datos.js');
    const BL = await importSrc('ui/ble_links.js'), S = await importSrc('core/senal/servicio.js').catch(() => ({}));
    const PK = C.e2eMyPublicKey(), YO = String(await H.nexoIdFromPk(PK)).toLowerCase(), B = 'nx5r0000aa';
    const n = await nube({ SENAL_ANTES_HASTA: new Date(T0 + 17 * DIA).toISOString() }); let modo = 'bien', pedidos = [];
    global.fetch = async (u, init) => { pedidos.push(JSON.parse(init.body)); if (modo === 'sinred') throw new Error('sin red'); if (modo === 'viejo') return new Response('{"error":"falta"}', { status: 400 }); return n.pide(init.body); };
    let tor = false; const pub = [];
    const tel = Object.assign({}, M.netReq, { state: {}, _oidaAun: () => false /* F-212: en la app viene de net_oida */, _sealKeyFor: async () => null, me: () => YO, online: () => true, senderUrl: () => 'https://w.test/', torAlways: () => tor, _publish: async (ev) => { pub.push(ev); return true; } });
    const bi = () => Object.assign(Object.create(BL.BLE_LINK_METHODS), { localNexoId: B, net: null, _macToNexoId: new Map(), _kxPeers: new Map() });
    const manda = async () => { pub.length = 0; await tel.sendRequest(B, 'req', 'Ana', {}); return pub[0].content; };
    const recibe = async (c) => { M._sgReset(); const b = bi(); b._reqSave('nexo_req_in', []); await Object.assign({}, M.netReq, { me: () => B, online: () => true, ble: b })._onReq(c); return b._reqStore('nexo_req_in')[0] || {}; };
    const arranca = async () => { if (S.reiniciaSenal) await S.reiniciaSenal(); if (tel.senalPide) await tel.senalPide(); };
    const dice = async (e) => { if (!S.fechaDe) return 'no hay'; let v = S.fechaDe(e); await S.fechaLista(); return S.fechaDe(e); };

    modo = 'viejo'; await arranca(); const n1 = pedidos.length; await arranca(); let e = await recibe(await manda());
    ok('F4_sin_publicar_no_insiste_y_nada_se_dice', n1 === 1 && pedidos.length === 1 && e.id === YO && (await dice(e)) === null, [n1, pedidos.length, await dice(e)]);
    tor = true; ahora += 2 * DIA; await arranca(); ok('F4b_con_tor_siempre_no_sale', pedidos.length === 1, pedidos.length); tor = false;
    modo = 'sinred'; await arranca(); const n2 = pedidos.length; await arranca(); ok('F4c_sin_red_no_insiste', n2 === 2 && pedidos.length === 2, pedidos.length);
    modo = 'bien'; ahora += DIA; await arranca(); const n3 = pedidos.length; await arranca(); ahora += 5 * DIA; await arranca();
    ok('F3_una_sola_vez', n3 === 3 && pedidos.length === 3 && /^[0-9a-f]{64}$/.test(pedidos[2].fecha) && Object.keys(pedidos[2]).join() === 'fecha', JSON.stringify(pedidos));
    const inicio = T0 + 3 * DIA; e = await recibe(await manda());
    ok('F2_los_primeros_14_dias_de_antes', !!e.sd && e.sd.d === 'antes' && (await dice(e)) === null, JSON.stringify([e.sd, await dice(e)]));
    ok('F1_no_guarda_nada_de_la_cuenta', pedidos.length === 3 && !n.guardado().includes(pedidos[2].fecha), n.guardado());
    // F11: lo que se pide no es la huella (el servicio no sabe de qué cuenta es), y solo quien recibe la solicitud puede comprobarlo
    ok('F11_el_servicio_no_recibe_la_huella', pedidos.every((q) => q.fecha !== S.huella(PK)) && new Set(pedidos.map((q) => q.fecha)).size === 3 && !!e.sd.n && !JSON.stringify(pedidos).includes(e.sd.n), JSON.stringify(pedidos));
    const firmado = async (h, t) => { ahora = t; return (await n.pide({ fecha: h })).json(); }, h = (pedidos[2] || {}).fecha || 'a'.repeat(64);
    const a13 = await firmado(h, inicio + 13.9 * DIA), a14 = await firmado(h, inicio + 14.1 * DIA);
    ok('F2b_luego_el_dia', a13.d === 'antes' && a14.d === new Date(inicio + 14.1 * DIA).toISOString().slice(0, 10), JSON.stringify([a13.d, a14.d]));
    ok('F1b_firmado', !!a14.p && await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', Buffer.from(a14.p, 'base64'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), Buffer.from(a14.f, 'base64'), Buffer.from('nexo-fecha-1|' + h + '|' + a14.d)));
    n.env.SENAL_ANTES_HASTA = ''; const sf = await n.pide({ fecha: h }), sm = await n.pide({ mira: 'ab' }); n.env.SENAL_ANTES_HASTA = new Date(inicio + 14 * DIA).toISOString(); ok('F2c_sin_fecha_puesta_no_da_sellos', sf.status === 503 && sm.status === 200, [sf.status, sm.status]);
    ok('F1c_mal_pedido_no', (await n.pide({ fecha: 'x' })).status === 400 && (await n.pide({ fecha: h + '|2020-01-01' })).status === 400);
    // F8: la copia de la cuenta lo lleva y al recuperarla vuelve (sin pedir otro, que diría que la cuenta es nueva)
    disk['nexo_e2e_identity.json'] = disk['nexo_e2e_identity.json'] || '{}'; const acc = JSON.parse(JSON.stringify(await CD.cuentaLeer({ localNexoId: YO, localDeviceName: 'Ana' }, [])));
    const nada = JSON.parse(JSON.stringify(ls)); for (const k in ls) delete ls[k]; delete disk['nexo_senal.json']; await CD.cuentaEscribirLlaves(acc, async (f, c) => { disk[f] = c; });
    await arranca(); e = await recibe(await manda()); ok('F8_vuelve_con_la_cuenta', pedidos.length === 3 && !!e.sd && e.sd.d === 'antes', JSON.stringify([pedidos.length, acc.sn, e.sd])); void nada;
    // F5: cuenta nueva (otro teléfono, sin nada guardado), ya pasados los 14 días
    for (const k in ls) if (/senal/.test(k)) delete ls[k]; delete disk['nexo_senal.json']; ahora = inicio + 20 * DIA; await arranca(); e = await recibe(await manda()); const p10 = pedidos.length; await arranca(); ahora += 2 * DIA; await arranca(); ahora -= 2 * DIA;
    ok('F10_la_de_antes_no_sale_como_nueva', !e.sd && e.id === YO && (await dice(e)) === 'nose' && p10 === 4 && pedidos.length === 4, JSON.stringify([e.sd, await dice(e), p10, pedidos.length]));
    for (const k in ls) if (/senal/.test(k)) delete ls[k]; delete disk['nexo_senal.json']; await S.reiniciaSenal(); await S.pideFecha(tel, PK, ahora); e = await recibe(await manda());
    const d0 = await dice(e); ahora += 2 * DIA; const d2 = await dice(e); ahora += 27 * DIA; const d29 = await dice(e); ahora += DIA; const d30 = await dice(e); ahora -= 28 * DIA;
    ok('F5_dias_y_nada_desde_los_30', d0 === 0 && d2 === 2 && d29 === 29 && d30 === null, [d0, d2, d29, d30]);
    ok('F6_sin_sello_no_se_sabe', (await dice(Object.assign({}, e, { sd: null }))) === 'nose' && (await dice({ id: YO, pk: PK })) === 'nose');
    const otra = await firmado('b'.repeat(64), ahora);
    ok('F7_de_otra_o_cambiado_no_vale', (await dice(Object.assign({}, e, { sd: { d: otra.d, f: otra.f, n: e.sd.n } }))) === 'nose' && (await dice(Object.assign({}, e, { sd: Object.assign({}, e.sd, { d: 'antes' }) }))) === 'nose' && (await dice(Object.assign({}, e, { sd: Object.assign({}, e.sd, { n: 'AAAAAAAAAAAAAAAAAAAAAA==' }) }))) === 'nose');
    ok('F6b_a_quien_ya_acepto_no', (await dice(Object.assign({}, e, { acc: true }))) === null);
    // F9: otra identidad en este teléfono
    if (S.selloMio) ok('F9_con_otra_identidad_no_se_usa', !!S.selloMio(PK) && S.selloMio(a14.p) === null); else ok('F9_con_otra_identidad_no_se_usa', false);
  } catch (e) { ok('sin_excepcion', false, (e && e.stack) || e); }
  console.warn = w0; console.log = LOG;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('SENALFECHA ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
