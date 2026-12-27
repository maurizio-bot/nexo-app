// D1 (diag. del dueño 3479 y 3483: «Sin clave pública» con NET bueno, 1852 min; diseño docs/diseños_grandes/D1_kx_net.md r2, dueño opción b,
// revisora 12:46, validador k1/k2): la clave pública por el buzón de solicitudes de internet (kq/kx), firmada, ligada al destino y «sin verificar».
//  K1 solo-NET sin clave ⇒ kq publicado en el reqTag del destinatario (y una sola vez en 10 min; con clave, nada)
//  K2 contacto sin clave + kq válido ⇒ clave puesta kv:'net' + pkHearsay (NO verificada), lo pendiente sale ya y se contesta con kx
//  K3 replay: nonce repetido ⇒ se niega; ts de hace 11 min ⇒ se niega
//  K4 firma de otra clave (mismo ID y pk) ⇒ se niega; pk que no da el NEXO ID ⇒ se niega
//  K5 no-contacto ⇒ ni clave, ni respuesta, ni solicitud
//  K6 contacto con OTRA clave ⇒ no la pisa: pendiente de aceptar con aviso; al aceptarla sigue «sin verificar» (kv:'net')
//  K7 comparar el número de seguridad quita la marca
//  KC1/KC2 pendiente directa no se pisa; clave rechazada no vuelve · KCc cola · KCd buzón 9 min · KCe dos caminos y Fénix · KCf topes
//  K9 sin red no sale ni gasta el turno de 10 min; relé que falla (lleno/límite) lo devuelve; al volver la red (NET listo) sale
//  K8 con e1 y camino internet ⇒ la espera del pedido cuenta (≤ 1 aviso por espera, no cada 5 s)
// Uso: node d1kxnet.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'd1kxnet' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const disk = {};
  const plug = { loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return {}; } };
  let contactos = [];
  global.window = { crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plug } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true }, vaultLoadContacts: () => contactos, vaultSaveContacts: (c) => { contactos = c; } };
  if (typeof global.CustomEvent === 'undefined') global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } };
  const log0 = console.log, warn0 = console.warn;
  if (!process.env.DBG) { console.log = () => {}; console.warn = () => {}; }
  const C = await importSrc('vault/e2e_crypto.js');
  await C.initE2E().catch(() => null);
  const H = await importSrc('ui/ble_helpers.js');
  const SH = await importSrc('net/net_link_shared.js');
  const netReq = Object.assign({ _oidaAun: () => false }, (await importSrc('net/net_req.js')).netReq); // F-212: _oidaAun, en la app, viene de net_oida
  const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  const { ackKeys } = await importSrc('ui/ble_ack_keys.js');
  const pkS = C.e2eMyPublicKey();
  const SID = String(await H.nexoIdFromPk(pkS)).toLowerCase(), RID = 'nx5r0000aa';
  const pubS = [], pubR = [];
  const S = Object.assign({}, netReq, { me: () => SID, online: () => true, _publish: async (ev) => { pubS.push(ev); return true; } });
  const avisos = [];
  const bleR = Object.assign({}, BLE_KEY_METHODS, { _avisar: (nx, q) => avisos.push(nx + ':' + q), _resendPendingMessages() {}, _notePeerBundle: () => Promise.resolve(false) });
  const R = Object.assign({}, netReq, { me: () => RID, ble: bleR, online: () => true, _publish: async (ev) => { pubR.push(ev); return true; } });
  bleR.net = R;
  // en esta prueba los dos comparten identidad: la respuesta de R se cuenta aquí (su envío real es el de S, K1)
  const replies = []; R.sendKeyMsg = async (to, t) => { replies.push(to + ':' + t); return true; };
  const pTag = (ev) => ((ev.tags || []).find((t) => t[0] === 'p') || [])[1];
  // un paquete a mano (para replay / ts / firma ajena), cifrado como lo hace sendKeyMsg
  const sigText = (o, to) => 'nexo-kx-1|' + o.t + '|' + o.from + '|' + to + '|' + o.pk + '|' + o.ts + '|' + o.n;
  const hex = (b) => Array.from(b).map((x) => x.toString(16).padStart(2, '0')).join('');
  const seal = async (o, to) => {
    const key = await crypto.subtle.importKey('raw', SH._reqAesKey(to), 'AES-GCM', false, ['encrypt']);
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(o))));
    const all = new Uint8Array(12 + ct.length); all.set(iv); all.set(ct, 12); return Buffer.from(all).toString('base64');
  };
  const mk = async (over, signer) => {
    const o = Object.assign({ v: 1, t: 'kq', from: SID, to: RID, pk: pkS, ts: Date.now(), n: hex(crypto.getRandomValues(new Uint8Array(16))) }, over || {});
    const sg = signer ? new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, new TextEncoder().encode(sigText(o, RID))))
      : await C.e2eSign(new TextEncoder().encode(sigText(o, RID)));
    o.sg = Buffer.from(sg).toString('base64');
    return seal(o, RID);
  };
  const cR = () => contactos.find((c) => c.nexoId === SID);
  const reset = () => { R._kxAcc = new Map(); };

  // K1 emisor: S tiene a R sin clave
  contactos = [{ nexoId: RID, name: 'R' }];
  const bleS = Object.assign({}, BLE_KEY_METHODS, { net: S });
  const a1 = bleS._netKeyAsk(RID);
  await new Promise((res) => setTimeout(res, 300));
  ok('K1_kq_publicado_en_su_reqTag', a1 === true && pubS.length === 1 && pTag(pubS[0]) === SH._reqTagPub(RID, SH._day(0)), 'a1=' + a1 + ' pub=' + pubS.length);
  ok('K1b_una_vez_en_10_min', bleS._netKeyAsk(RID) === false && pubS.length === 1);
  contactos = [{ nexoId: RID, name: 'R', publicKey: pkS }];
  ok('K1c_con_clave_no_pide', bleS._netKeyAsk('nx5r0000ab') === false && bleS._netKeyAsk(RID) === false);

  // K9 casos límite: sin red no sale ni gasta su turno; relé que falla (límite/saturado) devuelve el turno; al volver la red sale
  contactos = [{ nexoId: 'nx5r0000b9', name: 'R9' }];
  let on9 = false, pub9 = 0, int9 = 0, falla9 = true;
  const S9 = Object.assign({}, netReq, { me: () => SID, online: () => on9, _publish: async () => { int9++; if (falla9) throw Object.assign(new Error('relé lleno'), { code: 'NET_REJECTED' }); pub9++; return true; } });
  const ble9 = Object.assign({}, BLE_KEY_METHODS, { net: S9 });
  const a9 = ble9._netKeyAsk('nx5r0000b9');
  on9 = true; const a9b = ble9._netKeyAsk('nx5r0000b9');
  await new Promise((res) => setTimeout(res, 300));
  const int9a = int9; // relé lleno: 1 intento, sin tormenta de reintentos
  await new Promise((res) => setTimeout(res, 300));
  ok('K9b_rele_lleno_sin_tormenta', int9a === 1 && int9 === 1, 'intentos=' + int9);
  ok('K9c_sendKeyMsg_da_false_si_el_rele_rechaza', (await S9.sendKeyMsg('nx5r0000b9', 'kq').catch(() => 'lanzó')) === false);
  falla9 = false; ble9._netKeyAskAll();
  await new Promise((res) => setTimeout(res, 300));
  ok('K9_sin_red_y_rele_fallido_no_gastan_turno', a9 === false && a9b === true && pub9 === 1, 'a9=' + a9 + ' a9b=' + a9b + ' pub=' + pub9);

  // K2 receptor: R tiene a S sin clave, esperando su clave (P6c)
  contactos = [{ nexoId: SID, name: 'S' }];
  bleR._kxWaitBump(SID);
  await R._onReq(pubS[0].content);
  await new Promise((res) => setTimeout(res, 300));
  const c2 = cR();
  ok('K2_clave_puesta_sin_verificar', !!c2 && c2.publicKey === pkS && c2.kv === 'net' && c2.pkHearsay === 1 && !c2.verified, JSON.stringify(c2));
  // S-7 (dueño 21-12: decide el código): la 1.ª llave por internet NO suelta lo pendiente sola: queda en espera (netHold) hasta que la
  // persona la acepta en el chat («Aceptar y enviar») o verifica el número; mientras, no se cifra nada para esa llave
  ok('K2b_pendientes_esperan_aceptar', avisos.indexOf(SID + ':kx_listo') < 0 && c2.netHold === 1, avisos.join(',') + ' ' + JSON.stringify(c2));
  const ackH = Object.assign({}, ackKeys, { ble: bleR, _target: () => null, _contactOf: () => cR(), _e1Of: () => null, _resolveNexoId: () => SID });
  const eH = await Promise.resolve().then(() => ackH._ensurePeerKey('dev-s', SID)).catch((e) => e);
  ok('K2e_envio_retenido_NO_KEY', !!eH && eH.code === 'NO_KEY', String(eH && (eH.code || eH.message || eH)));
  bleR.acceptNetKey(SID);
  await new Promise((res) => setTimeout(res, 100));
  ok('K2d_aceptar_suelta_pendientes', avisos.indexOf(SID + ':kx_listo') >= 0 && !cR().netHold && cR().pkHearsay === 1, avisos.join(',') + ' ' + JSON.stringify(cR()));
  ok('K2c_contesta_kx', replies.join(',') === SID + ':kx', replies.join(','));
  // cuenta vieja (mi ID no sale de mi clave): no manda nada por el buzón
  const V = Object.assign({}, netReq, { me: () => 'nx01d00000', online: () => true, _publish: async (ev) => { pubR.push(ev); return true; } });
  ok('K2d_cuenta_vieja_no_manda', (await V.sendKeyMsg(RID, 'kq')) === false && pubR.length === 0);

  // K3 replay
  contactos = [{ nexoId: SID, name: 'S' }]; reset();
  await R._onReq(pubS[0].content);
  ok('K3_nonce_repetido_negado', !cR().publicKey);
  reset();
  await R._onReq(await mk({ ts: Date.now() - 11 * 60 * 1000 }));
  ok('K3b_ts_viejo_negado', !cR().publicKey);

  // K4 firma de otra clave; pk que no da el ID
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pkX = Buffer.from(new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey))).toString('base64');
  reset(); await R._onReq(await mk({}, kp.privateKey));
  ok('K4_firma_ajena_negada', !cR().publicKey);
  reset(); await R._onReq(await mk({ pk: pkX }, kp.privateKey));
  ok('K4b_pk_sin_su_id_negada', !cR().publicKey);

  // K5 no-contacto
  contactos = []; reset(); let solic = 0; bleR._onNetRequest = () => { solic++; };
  const n5 = replies.length;
  await R._onReq(await mk({}));
  await new Promise((res) => setTimeout(res, 200));
  ok('K5_no_contacto_nada', contactos.length === 0 && solic === 0 && replies.length === n5);

  // K6 contacto con otra clave
  contactos = [{ nexoId: SID, name: 'S', publicKey: pkX, verified: pkX }]; reset();
  await R._onReq(await mk({ t: 'kx' }));
  const c6 = cR();
  ok('K6_no_pisa_pide_aceptar', c6.publicKey === pkX && c6.pendingKey === pkS && c6.pendingKv === 'net', JSON.stringify(c6));
  bleR.acceptContactKey(SID);
  const c6b = cR();
  ok('K6b_aceptada_sigue_sin_verificar', c6b.publicKey === pkS && c6b.kv === 'net' && c6b.pkHearsay === 1 && !c6b.verified && !c6b.pendingKv, JSON.stringify(c6b));

  // K7 número de seguridad
  bleR.setContactVerified(SID, true);
  const c7 = cR();
  ok('K7_numero_quita_marca', c7.verified === pkS && !c7.kv && !c7.pkHearsay, JSON.stringify(c7));

  // K8 e1 por internet: la espera del pedido cuenta
  const e1ble = { _e1Wait: new Map(), _kxWait: null, _kxWaitOf: BLE_KEY_METHODS._kxWaitOf, _kxWaitBump: BLE_KEY_METHODS._kxWaitBump, _sendKx() {}, _destNx: () => null };
  contactos = [{ nexoId: 'nx5e10000a', name: 'E', publicKey: pkX }];
  const ack = Object.assign({}, ackKeys, { ble: e1ble, _target: () => null, _contactOf: () => contactos[0], _e1Of: () => 'e1x', _resolveNexoId: () => 'nx5e10000a' });
  const e8 = await ack._ensurePeerKey('net:nx5e10000a', null, 'nx5e10000a').catch((e) => e);
  const e8b = await ack._ensurePeerKey('net:nx5e10000a', null, 'nx5e10000a').catch((e) => e);
  ok('K8_e1_internet_espera', !!(e8 && e8.kxWait) && !!(e8b && e8b.kxWait) && e8b.message.indexOf('pedida') >= 0, (e8 && e8.message) + ' | ' + (e8b && e8b.message));

  // CAMBIOS 13:20 (1) pendiente DIRECTA no se pisa con la de internet; (2) clave rechazada no vuelve
  contactos = [{ nexoId: SID, name: 'S', publicKey: 'A'.repeat(88), pendingKey: pkX }]; reset();
  await R._onReq(await mk({ t: 'kx' }));
  ok('KC1_pendiente_directa_no_se_pisa', cR().pendingKey === pkX && !cR().pendingKv, JSON.stringify(cR()));
  contactos = [{ nexoId: SID, name: 'S', publicKey: pkX, rejectedKey: pkS }]; reset();
  await R._onReq(await mk({ t: 'kx' }));
  ok('KC2_rechazada_no_vuelve', !cR().pendingKey && cR().publicKey === pkX, JSON.stringify(cR()));

  // (c) cola acumulada: 5 pendientes ⇒ un solo kq; al llegar la clave salen todos
  contactos = [{ nexoId: 'nx5c0000c1', name: 'Q' }];
  let kqC = 0;
  const bleC = Object.assign({}, BLE_KEY_METHODS, { net: { online: () => true, sendKeyMsg: async () => { kqC++; return true; } }, _sendKx() {}, _destNx: () => null, _avisar() {} });
  const keyOf = () => (contactos[0].publicKey && !contactos[0].netHold ? contactos[0].publicKey : null);
  const ackC = Object.assign({}, ackKeys, { ble: bleC, _target: keyOf, _contactOf: () => contactos[0], _e1Of: () => null, _resolveNexoId: () => 'nx5c0000c1' });
  const cola = []; for (let i = 0; i < 5; i++) cola.push(ackC._ensurePeerKey('net:nx5c0000c1', null, 'nx5c0000c1').then((k) => k, () => null));
  await new Promise((res) => setTimeout(res, 300));
  bleC._noteNetKey('nx5c0000c1', pkX); // llega su clave por internet
  const salen = await Promise.all(cola); // S-7: en espera de aceptar: ninguno sale; al aceptar, todos
  bleC.acceptNetKey('nx5c0000c1');
  const salen2 = await Promise.all([1, 2, 3, 4, 5].map(() => ackC._ensurePeerKey('net:nx5c0000c1', null, 'nx5c0000c1').catch(() => null)));
  ok('KCc_cola_un_kq_y_salen_todos_al_aceptar', kqC === 1 && salen.every((k) => !k) && salen2.every((k) => k === pkX), 'kq=' + kqC + ' antes=' + salen.filter(Boolean).length + ' luego=' + salen2.filter(Boolean).length);

  // (d) app cerrada: lo que esperaba 9 min en el buzón se acepta; 11 min no (K3b)
  contactos = [{ nexoId: SID, name: 'S' }]; reset(); R._kxNonces = new Map();
  await R._onReq(await mk({ t: 'kx', ts: Date.now() - 9 * 60 * 1000 }));
  ok('KCd_buzon_9_min_se_acepta', cR().publicKey === pkS);

  // (e) dos caminos: la misma por BLE sobre kv:'net' no duplica pendiente; otra por BLE queda pendiente directa y NET no la pisa; Fénix no la cuenta
  bleR._noteSenderKey(SID, pkS);
  ok('KCe_misma_por_ble_sin_doble_pendiente', !cR().pendingKey && cR().publicKey === pkS);
  bleR._noteSenderKey(SID, pkX);
  reset(); await R._onReq(await mk({ t: 'kx' }));
  ok('KCe2_directa_pendiente_y_net_no_pisa', cR().pendingKey === pkX && !cR().pendingKv, JSON.stringify(cR()));
  const FC = await importSrc('fenix/fenix_ctl.js');
  contactos = [{ nexoId: SID, name: 'S', publicKey: pkS, pkHearsay: 1, kv: 'net' }];
  ok('KCe3_fenix_no_cuenta_kv_net', (await FC.fctlOk({ sg: 'x', ts: Date.now() }, SID, RID)) === false);

  // (f) topes: KX_GAP (2.ª válida del mismo en 10 min no entra), KX_NONCE_MAX 512, KX_REPLY_HORA 30
  contactos = [{ nexoId: SID, name: 'S' }]; reset();
  await R._onReq(await mk({ t: 'kx' })); delete contactos[0].publicKey; delete contactos[0].pkHearsay; delete contactos[0].kv;
  await R._onReq(await mk({ t: 'kx' }));
  ok('KCf_gap_10_min', !cR().publicKey);
  for (let i = 0; i < 600; i++) R._kxNonces.set('n' + i, Date.now());
  reset(); await R._onReq(await mk({ t: 'kx' }));
  ok('KCf2_tope_nonces', R._kxNonces.size <= 512 && cR().publicKey === pkS, 'size=' + R._kxNonces.size);
  const r0 = replies.length; R._kxReplies = [];
  for (let i = 0; i < 31; i++) { contactos = [{ nexoId: SID, name: 'S' }]; reset(); R._kxNonces = new Map(); await R._onReq(await mk({ t: 'kq' })); }
  ok('KCf3_tope_30_respuestas_hora', replies.length - r0 === 30, 'resp=' + (replies.length - r0));

  // S-7 (revisión en frío, 5 huecos): con la llave de internet EN ESPERA no se cifra nada para ella por ningún camino
  const { BLE_PRIVACY_METHODS } = await importSrc('ui/ble_privacy.js');
  const { BLE_NEARREQ_METHODS } = await importSrc('ui/ble_near_req.js');
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const FEN = await importSrc('fenix/fenix_entorno.js'), CD = await importSrc('fenix/cuenta_datos.js');
  const enEspera = async () => { contactos = [{ nexoId: SID, deviceUUID: SID, name: 'S' }]; reset(); R._kxNonces = new Map(); R._kxReplies = []; avisos.length = 0; await R._onReq(await mk({ t: 'kx' })); return cR(); };
  const ackS = Object.assign({}, ackKeys, { ble: bleR, _contactOf: () => cR(), _resolveNexoId: () => SID });
  // S1: Wi-Fi local (_target), credenciales de Wi-Fi (_peerKey) y llave del código Bluetooth (k2 en el kx)
  const cs = await enEspera(); Object.assign(cs, { proto: 1 });
  const priv = Object.assign({}, BLE_PRIVACY_METHODS, { localNexoId: RID, _ridMyKey2: async () => 'a'.repeat(64) });
  const campos = await priv._ridKxFields(SID);
  ok('S1_en_espera_nada_se_cifra', !ackS._peerKey(null, SID) && !ackS._target(null, SID) && !campos.k2, 'peerKey=' + !!ackS._peerKey(null, SID) + ' target=' + !!ackS._target(null, SID) + ' k2=' + !!campos.k2);
  bleR.acceptNetKey(SID);
  ok('S1b_aceptada_se_cifra', ackS._peerKey(null, SID) === pkS && !!(await priv._ridKxFields(SID)).k2);
  // S2: agregarse de cerca con la misma llave y la sucesión de Fénix quitan la espera; de cerca suelta lo pendiente
  await enEspera();
  const near = Object.assign({}, bleR, BLE_NEARREQ_METHODS, { _kxPeers: new Map([[SID, { pk: pkS }]]), _saveContactsNear: (l) => { contactos = l; }, _avisar: bleR._avisar, _reqSave() {}, _reqStore: () => [], renderContactsList() {} });
  try { near._nearAddContact(SID, 'S', pkS, null, true); } catch (e) { r.near_err = String(e && e.message); }
  ok('S2_de_cerca_quita_espera_y_suelta', !cR().netHold && !cR().pkHearsay && !cR().kv && avisos.indexOf(SID + ':kx_listo') >= 0, JSON.stringify(cR()) + ' ' + avisos.join(','));
  // S2b (SEG-M4): aceptar a mano, en la bandeja, una solicitud de cerca SIN prueba de que la clave es suya no quita la espera; con prueba, sí
  const { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
  for (const pf of [0, 1]) {
    await enEspera();
    let bandeja = [{ id: SID, pk: pkS, name: 'S', near: 1, kind: 'req', pf }], sueltos = 0;
    const nb = Object.assign({}, near, BLE_LINK_METHODS, BLE_NEARREQ_METHODS, { _kxPeers: new Map([[SID, { pk: pkS }]]), net: null, _held: [{ nx: SID, release() { sueltos++; } }], _reqStore: (n) => (n === 'nexo_req_in' ? bandeja : []), _reqSave: (n, l) => { if (n === 'nexo_req_in') bandeja = l; }, _sendNear: async () => true });
    try { await nb.acceptRequest(SID); } catch (e) { r['s2b_err' + pf] = String(e && e.message); }
    const x = cR(), quieto = !!x.netHold && !!x.pkHearsay && x.kv === 'net' && !sueltos && avisos.indexOf(SID + ':kx_listo') < 0;
    ok('S2b_a_mano_' + (pf ? 'con_prueba_suelta' : 'sin_prueba_sigue_en_espera'), bandeja.length === 0 && (pf ? !x.netHold && sueltos === 1 : quieto), JSON.stringify(x) + ' sueltos=' + sueltos);
  }
  // S2c: aceptación por internet de una solicitud mía de cerca: sin firma válida no quita la espera; firmada, sí
  for (const sgOk of [false, true]) {
    await enEspera();
    let sal = [{ id: SID, near: 1, pk: pkS, name: 'S' }];
    const nc = Object.assign({}, near, BLE_LINK_METHODS, BLE_NEARREQ_METHODS, { _kxPeers: new Map([[SID, { pk: pkS }]]), net: null, _held: [], _reqFlood: () => true, _reqStore: (n) => (n === 'nexo_req_out' ? sal : []), _reqSave: (n, l) => { if (n === 'nexo_req_out') sal = l; } });
    let e1 = ''; const con = contactos; try { nc._nearAddContact = function (nx, nm, pk, dev, cerca) { r['s2c_cerca_' + sgOk] = cerca; return BLE_NEARREQ_METHODS._nearAddContact.apply(this, arguments); }; contactos = []; const p = nc._onNetRequest({ id: SID, pk: pkS, name: 'S', kind: 'acc', sgOk }); contactos = con; await p; } catch (e) { e1 = String(e && e.message); }
    ok('S2c_acepta_por_internet_' + (sgOk ? 'firmada' : 'sin_firma'), r['s2c_cerca_' + sgOk] === sgOk, 'cerca=' + r['s2c_cerca_' + sgOk] + ' ' + e1);
  }
  const cf = Object.assign({}, await enEspera());
  FEN.feApplyRecord(cf, { n: 'n', ep: 1, ts: 1, nw: { ik: pkX } }, { now: 1 });
  ok('S2b_fenix_quita_espera', !cf.netHold);
  // S2c: la copia de la cuenta no lleva una llave sin aceptar (al recuperar volvería ya aceptada)
  await enEspera();
  ok('S2c_copia_sin_llave_en_espera', CD.cuentaContactos(contactos)[0].publicKey === '');
  // S3 y S5: aviso con botones en el chat del contacto y en el del grupo donde está; rechazar
  const nodo = () => { const n = { style: {}, dataset: {}, hijos: [], classList: { toggle() {}, remove() {}, add() {} }, setAttribute() {}, removeAttribute() {}, appendChild(h) { n.hijos.push(h); return h; }, insertBefore(h) { n.hijos.unshift(h); return h; } };
    Object.defineProperty(n, 'innerHTML', { set() { n.hijos.length = 0; } }); let tx = ''; Object.defineProperty(n, 'textContent', { get: () => tx + n.hijos.map((h) => h.textContent).join(' '), set(v) { tx = String(v); n.hijos.length = 0; } }); return n; };
  const mcN = nodo(); let ban = null;
  global.document = { getElementById: (id) => (id === 'messages-container' ? mcN : id === 'e2e-banner' ? ban : null), createElement: () => nodo(), addEventListener() {}, querySelector: () => null, querySelectorAll: () => [], documentElement: nodo(), body: nodo() };
  const botones = (n, cls) => n.hijos.reduce((a, h) => a.concat(h.className === cls ? [h] : [], botones(h, cls)), []);
  const GID = 'gr12345678', BN = await importSrc('ui/e2e_banner.js'), GR = await importSrc('ui/groups.js'), CF = await importSrc('ui/chat_format.js');
  const VC = await importSrc('vault/vault_contacts.js');
  const pinta = (id) => { VC.vaultSaveContacts(contactos); ban = null; mcN.hijos.length = 0; window.NEXO = { app: { activeContact: { nexoId: id } } }; window.bleInterface = bleR; BN._renderE2EBanner(); ban = mcN.hijos[0] || null; return ban; };
  await enEspera();
  bleR.groups = { get: () => ({ id: GID, name: 'G', members: [RID, SID] }), list: {} };
  r.gid_ok = GR.isGroupId(GID); void CF;
  const bG = pinta(GID), acG = bG ? botones(bG, 'e2e-accept') : [];
  if (acG[0]) acG[0].onclick({ stopPropagation() {} });
  ok('S3_grupo_con_boton_que_suelta', acG.length === 1 && !cR().netHold && avisos.indexOf(SID + ':kx_listo') >= 0, 'banner=' + !!bG + ' botones=' + acG.length);
  await enEspera();
  const bC = pinta(SID), reC = bC ? botones(bC, 'e2e-reject') : [];
  if (reC[0]) reC[0].onclick({ stopPropagation() {} });
  const cRe = cR();
  bleR._noteSenderKey(SID, pkS); bleR._noteNetKey(SID, pkS);
  ok('S5_rechazar_quita_la_llave_y_no_vuelve', reC.length === 1 && cRe.rejectedKey === pkS && !cRe.netHold && !cR().publicKey, 'botones=' + reC.length + ' ' + JSON.stringify(cR()));
  // S5b: una tarjeta (de grupo o compartida) tampoco trae de vuelta la rechazada; «Aceptar y enviar» deshace un rechazo por error y suelta lo retenido
  const { BLE_CONTACT_METHODS } = await importSrc('ui/ble_contacts.js');
  const addSh = Object.assign({}, BLE_CONTACT_METHODS, bleR, { localNexoId: RID, _markPeerLost() {}, renderContactsList() {} });
  try { addSh.addSharedContacts([{ nexoId: SID, name: 'S', publicKey: pkS }], 'nx5r0000zz', { quiet: true }); } catch (e) { r.s5b_err = String(e && e.message); }
  ok('S5b_tarjeta_no_trae_la_rechazada', !cR().publicKey, JSON.stringify(cR()));
  let soltados = 0; bleR._held = [{ nx: SID, release() { soltados++; } }]; avisos.length = 0;
  const bU = pinta(SID), acU = bU ? botones(bU, 'e2e-accept') : [];
  if (acU[0]) acU[0].onclick({ stopPropagation() {} });
  ok('S5c_rechazo_se_deshace', acU.length === 1 && cR().publicKey === pkS && cR().pkHearsay === 1 && !cR().netHold && !cR().rejectedKey && soltados === 1 && avisos.length > 0, 'botones=' + acU.length + ' soltados=' + soltados + ' ' + JSON.stringify(cR()));
  // S6: el aviso dice que la clave no está verificada (llega sin su paquete del protocolo 2: salía «usa una versión vieja»)
  await enEspera();
  ok('S6_aviso_dice_sin_verificar', /llegó por internet, SIN verificar/.test((pinta(SID) || {}).textContent || ''), String((ban && ban.textContent) || '').slice(0, 120));
  // S7: ni mi boleto del toque, ni mi llave de presencia, ni mi dirección Tor van a una clave en espera; aceptada, sí. Tampoco la reparto en tarjetas
  const { netWake } = await importSrc('net/net_wake.js'), { netPres } = await importSrc('net/net_pres.js'), NL = await importSrc('net/net_link.js');
  const nl = Object.assign(Object.create(NL.NetLink.prototype), { state: {}, fcmToken: 's1.' + 'Q'.repeat(60), tor: { ready: true, onion: 'x.onion', port: 1 }, _ownHealthy: () => false, _repH: () => null, _noAbren: () => [], myReads: () => [], _readsVersion: () => 0, _saveState() {}, me: () => RID });
  void netWake; void netPres;
  const sale = () => { const b1 = {}; nl._helloFields(b1, SID); nl._presFields(SID, b1, true); return b1; };
  const b7 = sale(); bleR.acceptNetKey(SID); const b7b = sale();
  ok('S7_saludo_sin_credenciales', !b7.f && !b7.pk && !b7.o && !!b7b.f && !!b7b.pk && !!b7b.o, JSON.stringify([!!b7.f, !!b7.pk, !!b7.o, !!b7b.f, !!b7b.pk, !!b7b.o]));
  await enEspera(); VC.vaultSaveContacts(contactos);
  const GU = await importSrc('ui/groups_ui.js');
  ok('S7b_no_se_reparte_en_tarjetas', GU.memberCards({ members: [SID] }).length === 0);
  delete global.document;
  // S4: en espera, la vuelta de reenvío no intenta nada (sale por el hecho: aceptar)
  // S8: agregarlo de cerca con la clave en espera no suelta lo retenido de OTRA clave aún sin aceptar
  Object.assign(await enEspera(), { pendingKey: pkX }); let otra = 0;
  near._held = [{ nx: SID, release() { otra++; } }];
  try { near._nearAddContact(SID, 'S', pkS, null, true); } catch (e) { r.s8_err = String(e && e.message); }
  ok('S8_no_suelta_lo_de_otra_clave', !cR().netHold && cR().pendingKey === pkX && otra === 0 && near._held.length === 1, 'soltados=' + otra);
  await enEspera();
  let lee = 0; const vm = window.vaultLoadMessages; window.vaultLoadMessages = async () => { lee++; return []; };
  const reB = Object.assign({}, BLE_MESSAGE_METHODS, { ackSystem: Object.assign({}, ackS, { flushReceipts() {} }), _kxWaitOf: () => null, _getDeviceState: () => null, _resolveDeviceIdForNexoId: () => 'net:' + SID, getBLEContacts: () => contactos, _resendCamino: () => 'net' });
  try { reB._resendPendingMessages(SID); } catch (e) { r.s4_err = String(e && e.message); }
  await new Promise((res) => setTimeout(res, 100));
  const lee0 = lee; bleR.acceptNetKey(SID);
  try { reB._resendPendingMessages(SID); } catch (e) { r.s4_err2 = String(e && e.message); }
  await new Promise((res) => setTimeout(res, 100));
  window.vaultLoadMessages = vm;
  ok('S4_sin_vueltas_en_espera', lee0 === 0 && lee > 0, 'en_espera=' + lee0 + ' aceptada=' + lee);

  console.warn = warn0; console.log = log0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('D1KXNET ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('D1KXNET ' + JSON.stringify({ prueba: 'd1kxnet', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
