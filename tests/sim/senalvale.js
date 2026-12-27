// F-104, paso 1: el vale va dentro de la solicitud, con su firma aparte, y se queda con el contacto al aceptar.
//  V1 lo que comprueban las versiones de antes (sg y sg3, copiadas aquí tal cual) sigue valiendo · V2 llega y es el mío · V3 el mismo en cada
//  envío · V4 a otra persona, otro · V5 tocado por el camino no entra y la buena sí · V6 sin él (versión de antes) entra sin vale ·
//  V7 quitado por el camino: la buena lo repone · V8 la parte nueva bien firmada pero sin un vale mío
//  (el de otro destinatario, sin vale, o cerrada sin que se pueda abrir) no entra, ni de cerca, y la buena sí después · V9 aceptar lo guarda en el contacto y va en la copia ·
//  V10 de cerca, igual · V11 lo que sale para señalar lo puede comprobar cualquiera con la clave y no dice para quién era
//  V12 por ID a secas (no se sabe la clave de quien recibe) la solicitud va sin vale, y el que traiga no cuenta · V13 el vale es para la clave de quien lo recibe
'use strict';
const { importSrc } = require('./srcmod');
const LOG = console.log;
(async () => {
  const r = { prueba: 'senalvale' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const disk = {}, ls = {};
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return {}; } };
  global.localStorage = { getItem: (k) => (k in ls ? ls[k] : null), setItem: (k, v) => { ls[k] = String(v); }, removeItem: (k) => { delete ls[k]; } };
  let libreta = [];
  global.window = { crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plug } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; }, vaultLoadContacts: () => libreta, vaultSaveContacts: (c) => { libreta = c; } };
  const w0 = console.warn; if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  try {
    const C = await importSrc('vault/e2e_crypto.js'); await C.initE2E();
    const H = await importSrc('ui/ble_helpers.js');
    const M = await importSrc('net/net_req.js'), { netReq } = M;
    const BL = await importSrc('ui/ble_links.js'), BC = await importSrc('ui/ble_contacts.js'), BN = await importSrc('ui/ble_near_req.js');
    const CD = await importSrc('fenix/cuenta_datos.js'), SH = await importSrc('net/net_link_shared.js');
    const V = await importSrc('core/senal/vale.js').catch(() => null);
    const PK = C.e2eMyPublicKey(), SID = String(await H.nexoIdFromPk(PK)).toLowerCase(), RID = 'nx5r0000aa';
    const pub = []; let clave = PK; // la de quien recibe: en esta prueba los dos teléfonos tienen la misma identidad
    const S = Object.assign({}, netReq, { _oidaAun: () => false /* F-212: en la app viene de net_oida */, _sealKeyFor: async () => clave, me: () => SID, online: () => true, _publish: async (ev) => { pub.push(ev); return true; } });
    const manda = async (a) => { pub.length = 0; await S.sendRequest(a || RID, 'req', 'Ana', {}); return pub[0].content; };
    const llave = (id, usos) => crypto.subtle.importKey('raw', SH._reqAesKey(id), 'AES-GCM', false, usos);
    const abre = async (b, id) => { const raw = SH._unb64(b); return JSON.parse(new TextDecoder().decode(new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, await llave(id || RID, ['decrypt']), raw.subarray(12))))); };
    const cierra = async (o) => C.e2eSealAnon(PK, JSON.stringify(o)); const cierraID = async (o, id) => { const iv = SH._rnd(12); return SH._b64(SH._cat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await llave(id || RID, ['encrypt']), new TextEncoder().encode(JSON.stringify(o)))))); };
    const firma = async (txt, sg, pk) => crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await crypto.subtle.importKey('raw', SH._unb64(pk || PK), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), SH._unb64(sg), new TextEncoder().encode(txt));
    const nuevo = () => { M._sgReset(); const b = Object.assign(Object.create(Object.assign({}, BC.BLE_CONTACT_METHODS, BL.BLE_LINK_METHODS, BN.BLE_NEARREQ_METHODS)), { localNexoId: RID, net: null, renderContactsList() {}, _pushAddKeysIfChanged() {}, _markPeerLost() {}, _startPresenceSearch() {}, _macToNexoId: new Map(), _kxPeers: new Map() }); ls.nexo_req_in = '[]'; return b; };
    const red = (b) => Object.assign({}, netReq, { me: () => RID, online: () => true, ble: b });
    const bandeja = (b) => b._reqStore('nexo_req_in')[0] || {};

    const p1 = await manda(), o1 = JSON.parse(await C.e2eOpenAnon(p1));
    const antes2 = 'nexo-req-2|' + o1.t + '|' + o1.from + '|' + RID + '|' + o1.pk + '|' + o1.ts + '||';
    const antes3 = 'nexo-req-3|' + JSON.stringify([o1.t, o1.from, RID, o1.pk, o1.ts, '', '', o1.name, '', '', 1]);
    ok('V1_las_versiones_de_antes_la_aceptan', !!o1.x4 && !!o1.sg4 && await firma(antes2, o1.sg) && await firma(antes3, o1.sg3), JSON.stringify(Object.keys(o1)));
    let b = nuevo(); await red(b)._onReq(p1);
    const va = bandeja(b).va; ok('V2_llega_con_su_vale', !!va && va.k === PK && !!va.s && !!va.f, JSON.stringify(bandeja(b)));
    const s = va || {};
    const o2 = JSON.parse(await C.e2eOpenAnon(await manda())); ok('V3_el_mismo_en_cada_envio', !!o2.x4 && JSON.parse(o2.x4).s === s.s);
    const o3 = JSON.parse(await C.e2eOpenAnon(await manda('nx5r0000bb'))); ok('V4_a_otra_persona_otro', !!o3.x4 && JSON.parse(o3.x4).s !== s.s);
    b = nuevo(); const x = JSON.parse(o1.x4 || '{}'); x.s = 'AAAAAAAAAAAAAAAAAAAAAA==';
    await red(b)._onReq(await cierra(Object.assign({}, o1, { x4: JSON.stringify(x) }))); const n5 = b._reqStore('nexo_req_in').length;
    await red(b)._onReq(p1); ok('V5_tocado_no_entra_y_la_buena_si', n5 === 0 && !!bandeja(b).va, 'n=' + n5);
    b = nuevo(); const sinNombre = Object.assign({}, o1, { name: 'Mamá' }); delete sinNombre.sg3;
    await red(b)._onReq(await cierra(sinNombre)); ok('V5b_quitarle_la_firma_del_nombre_no_cuela', b._reqStore('nexo_req_in').length === 0);
    b = nuevo(); const viejo = Object.assign({}, o1); delete viejo.x4; delete viejo.sg4;
    await red(b)._onReq(await cierra(viejo)); ok('V6_sin_vale_entra', bandeja(b).id === SID && !bandeja(b).va, JSON.stringify(bandeja(b)));
    await red(b)._onReq(p1); ok('V7_la_buena_lo_repone', !!bandeja(b).va);
    b._reqSeen = new Map(); M._sgReset(); await red(b)._onReq(await cierra(viejo)); ok('V7b_y_la_copia_no_se_lo_quita', !!bandeja(b).va);
    M._sgReset(); await red(b)._onReq(p1); const cuantas = []; const espia = Object.assign({}, netReq, { me: () => RID, online: () => true, ble: { _onNetRequest: (e) => { cuantas.push(e); } } });
    await espia._onReq(p1); await espia._onReq(await cierra(viejo)); const sin3 = Object.assign({}, viejo); delete sin3.sg3; await espia._onReq(await cierra(sin3)); ok('V7c_repetida_se_ignora', cuantas.length === 0, 'n=' + cuantas.length);
    // el vale que ella hizo para la clave de otro, metido por ella misma en la mía (con todo bien firmado): es alterada, no entra
    const sinSuyo = async (o, x4) => { const f = Object.assign({}, o, { x4 }); f.sg4 = SH._b64(await C.e2eSign(new TextEncoder().encode(V.textoExtra(f, RID)))); return f; };
    const { s: _s1, f: _f1, ...sinVale } = JSON.parse(o1.x4), ajena = { from: o1.from, pk: o1.pk, ts: o1.ts, sg3: o1.sg3 }; await V.ponExtra(ajena, RID, { clave: (await require('./_senalnube').cuenta()).k });
    const malas = { otro: ajena.x4, sin: JSON.stringify(sinVale), cerrada: 'S1:' + 'A'.repeat(200) }, entran = [];
    for (const k in malas) { b = nuevo(); await red(b)._onReq(await cierra(await sinSuyo(o1, malas[k]))); entran.push(k + b._reqStore('nexo_req_in').length); await red(b)._onReq(p1); entran.push(bandeja(b).va ? 'buena' : 'nada'); }
    ok('V8_sin_un_vale_mio_no_entra', entran.join() === 'otro0,buena,sin0,buena,cerrada0,buena', entran.join());
    libreta = []; b = nuevo(); await red(b)._onReq(p1); await b.acceptRequest(SID).catch(() => {});
    const c9 = libreta[0] || {}, enCopia = CD.cuentaContactos(libreta), vuelta = CD.cuentaContactosRecuperados({ contacts: JSON.parse(JSON.stringify(enCopia)) }, 1)[0] || {};
    ok('V9_aceptar_lo_guarda_y_va_en_la_copia', !!c9.va && c9.va.s === s.s && !!vuelta.va && vuelta.va.s === s.s && vuelta.va.f === s.f && vuelta.va.k === PK, JSON.stringify([c9.va, vuelta.va]));
    const debo = CD.cuentaContactosRecuperados({ contacts: JSON.parse(JSON.stringify(CD.cuentaContactos([{ nexoId: 'nx5r0000cc', name: 'C', publicKey: PK, vp: 77 }]))) }, 1)[0] || {}; ok('V9c_si_le_debo_el_mio_va_en_la_copia', debo.vp === 77, debo.vp);
    ok('V9b_sin_vale_la_copia_no_cambia', !('va' in JSON.parse(JSON.stringify(CD.cuentaContactos([{ nexoId: 'nx5r0000cc', name: 'C' }])[0]))));
    // de cerca: el paquete de verdad que sale por el enlace directo
    let cable = ''; const mio = Object.assign(Object.create(BN.BLE_NEARREQ_METHODS), { localNexoId: SID, localDeviceName: 'Ana', _sendMessageNative: async (d, t) => { cable = t; } });
    mio._kxPeers = new Map([[RID, { pk: PK }]]); await mio._sendNear(RID, 'req', 'AA:BB'); const nq = JSON.parse(cable || '{}');
    libreta = []; b = nuevo(); b._nearAuto = async () => false; const llego = new Promise((res) => { const f = b._onNetRequest; b._onNetRequest = function(e) { const q = f.call(this, e); res(); return q; }; });
    b._onNearReq('AA:BB', nq); await llego;
    ok('V10_de_cerca_igual', !!bandeja(b).va && bandeja(b).va.s === s.s && bandeja(b).near === 1, JSON.stringify(bandeja(b)));
    // de cerca, sin vale: se manda de verdad y se le quita antes de cerrar el paquete (con todo bien firmado, como haría una app cambiada)
    libreta = []; b = nuevo(); b._nearAuto = async () => false; let paso = 0, sigue = 0; const g = b._nqProof, on = b._onNearReq;
    b._nqProof = function(q) { return g.call(this, q).then((si) => { paso = si ? 1 : 0; return si; }); }; b._onNearReq = function(d, q, t, si) { if (si !== undefined) sigue++; return on.call(this, d, q, t, si); };
    await b._onNearReq('AA:BB', await sinSuyo(nq, await C.e2eSealAnon(PK, malas.sin))); ok('V10b_de_cerca_sin_vale_no_entra', paso === 1 && sigue === 0 && b._reqStore('nexo_req_in').length === 0, paso + ' ' + sigue);
    clave = null; const p12 = await manda(), o12 = await abre(p12); clave = PK; b = nuevo(); await red(b)._onReq(p12); const e12 = bandeja(b);
    b = nuevo(); await red(b)._onReq(await cierraID(o1)); ok('V12_por_id_sin_vale', !/"[sf]"/.test(o12.x4 || '') && e12.id === SID && !e12.va && bandeja(b).id === SID && !bandeja(b).va, JSON.stringify([o12.x4, bandeja(b)]));
    const nube = require('./_senalnube'), A = await nube.cuenta(), B2 = await nube.cuenta(), vB = await nube.vale(A, { k: PK }), pB = V.valePublico(vB, PK), pO = V.valePublico(vB, B2.k);
    ok('V13_para_su_clave', !!pB && pB.q === vB.q && pO.q !== vB.q && await firma('nexo-vale-2|' + A.k + '|' + pB.q, pB.f, A.k));
    const p = V && V.valePublico(s, PK);
    ok('V11_lo_que_sale_se_comprueba_y_no_dice_para_quien', !!p && p.k === PK && await firma('nexo-vale-2|' + p.k + '|' + p.q, p.f) && Object.keys(p).sort().join() === 'f,k,q' && JSON.stringify(p).indexOf(s.s) < 0 && JSON.stringify(p).toLowerCase().indexOf(RID) < 0 && p.q !== PK, JSON.stringify(p));
  } catch (e) { ok('sin_excepcion', false, (e && e.stack) || e); }
  console.warn = w0; console.log = LOG;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  LOG('SENALVALE ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
