// D1 (diag. del dueño 3479 y 3483: «Sin clave pública» con NET bueno, 1852 min; diseño docs/diseños_grandes/D1_kx_net.md r2, dueño opción b,
// revisora 12:46, validador k1/k2): la clave pública por el buzón de solicitudes de internet (kq/kx), firmada, ligada al destino y «sin verificar».
//  K1 solo-NET sin clave ⇒ kq publicado en el reqTag del destinatario (y una sola vez en 10 min; con clave, nada)
//  K2 contacto sin clave + kq válido ⇒ clave puesta kv:'net' + pkHearsay (NO verificada), lo pendiente sale ya y se contesta con kx
//  K3 replay: nonce repetido ⇒ se niega; ts de hace 11 min ⇒ se niega
//  K4 firma de otra clave (mismo ID y pk) ⇒ se niega; pk que no da el NEXO ID ⇒ se niega
//  K5 no-contacto ⇒ ni clave, ni respuesta, ni solicitud
//  K6 contacto con OTRA clave ⇒ no la pisa: pendiente de aceptar con aviso; al aceptarla sigue «sin verificar» (kv:'net')
//  K7 comparar el número de seguridad quita la marca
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
  const { netReq } = await importSrc('net/net_req.js');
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

  // K2 receptor: R tiene a S sin clave, esperando su clave (P6c)
  contactos = [{ nexoId: SID, name: 'S' }];
  bleR._kxWaitBump(SID);
  await R._onReq(pubS[0].content);
  await new Promise((res) => setTimeout(res, 300));
  const c2 = cR();
  ok('K2_clave_puesta_sin_verificar', !!c2 && c2.publicKey === pkS && c2.kv === 'net' && c2.pkHearsay === 1 && !c2.verified, JSON.stringify(c2));
  ok('K2b_pendientes_salen_ya', avisos.indexOf(SID + ':kx_listo') >= 0, avisos.join(','));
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

  console.warn = warn0; console.log = log0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('D1KXNET ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('D1KXNET ' + JSON.stringify({ prueba: 'd1kxnet', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
