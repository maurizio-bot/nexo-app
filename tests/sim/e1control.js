// S2 de la cola de seguridad 3341 (E-2, privado seguridad/COLA_3341.md): el protocolo 1 (llave FIJA de pareja, la del emisor leída de
// parts[1] sin datos atados) se usa FUERA de e2e_proto, sin huella, sin corte y sin comprobar quién lo manda, en los paquetes de CONTROL:
// trozos de Fénix por internet ('rec', fenix_rec.js), credenciales de Wi-Fi Direct ('wa', wifi_direct.js) y de los caminos nuevos ('ya',
// caminos_nuevos.js). Cualquiera que sepa la pública de la víctima (es pública) le cifra credenciales falsas: la víctima se une a SU grupo
// y le manda el archivo; o le mete trozos de Fénix.
//  F0 contraprueba: el trozo que arma el guardián (answerRecovery → sendFenix) entra al teléfono nuevo (1 trozo).
//  F1 un trozo 'rec' en E1 de una clave AJENA (M, no el guardián) → 0 trozos.          (rojo antes: 1)
//  F2 un trozo 'rec' REFLEJADO (un E1 propio con parts[1] cambiado por la del otro) → 0.  (rojo antes: 1)
//  W0 contraprueba: oferta 'wq' → el otro monta el grupo → 'wa' → quien envía se une (1 llamada a wifiDirectSend).
//  W1 'wa' con credenciales en E1 de una clave AJENA → no se une.                          (rojo antes: se une)
//  W2 con el corte del 1 VENCIDO (NEXO_E1_CUTOFF), 'wa' en E1 aun con la clave del contacto → no se une. (rojo antes: se une)
//  Y0 contraprueba del camino nuevo (Bluetooth clásico): 'yq' → 'ya' → caminoSend 1 vez.
//  Y1 'ya' con credenciales en E1 de una clave AJENA → no se usa.                         (rojo antes: se usa)
// Condiciones 1 y 3 de la revisora (APROBACIONES 13-12 14:35):
//  F3 recuperación con 2 trozos buenos del guardián (t = 2) y, entre ellos, un trozo del MISMO número sellado por un EXTRAÑO (M, con su
//     propia clave; en C1 si ya existe src/vault/e2e_ctl.js → ctlSealWith, si no en E1) → el de M no pisa al bueno: los dos buenos siguen,
//     se intenta recuperar y la combinación de los dos buenos está entre las que se prueban (el de M queda como candidato más y lo
//     descarta AES-GCM; CAMBIOS 13-12 16:23: sin «primera clave gana»).        (rojo antes: el de M pisa al bueno del mismo número)
//  F3b el MISMO extraño, pero su trozo llega ANTES que los buenos → los buenos entran igual y se intenta recuperar (sin «primera clave
//      gana»: candidatos por número y clave; lo que no reconstruye lo descarta AES-GCM al probar).    (rojo con 7b06aa1: buenos=false/false)
//  F3c el extraño manda antes trozos de TODOS los números (1, 2 y 3) → los buenos entran y se intenta recuperar.
//                                                                               (rojo con 7b06aa1: buenos=false/false, intentos=0)
//  F3d tope por número: con los 2 buenos dentro, 21 claves extrañas más para el número 1 → quedan 20 candidatos de ese número (tope; sale
//      el más nuevo de la ráfaga, no el que llega), una línea «[FENIX] … candidatos del fragmento 1» y la combinación de los buenos sigue
//      entre las que se prueban. (Antes: 4 extrañas y tope 3; el validador 17:50 pide que el tope no tire al que llega.)
//  F3e (validador 17:50) 3 claves extrañas para CADA número llegan antes que los 2 buenos → los buenos entran (con el tope lleno no se
//      tira el que llega) y su combinación está entre las ≤ 300 que se prueban.     (rojo con 24a5977: el bueno sale con «no entra»)
//  F3f (validador 21:55) un trozo extraño con ep = MAX_SAFE_INTEGER y t = 200 (y otro con t = 1) llega antes → los 2 buenos RECUPERAN la
//      cuenta (< 60 s, _tryRestore1 real).                                     (rojo con f3348ea: t del trozo de ep más alto → nunca)
//  F3g (validador 21:55) (a) la parte en persona (kb) por internet no cuenta: kbs vacío y need_bt; (b) 40 trozos extraños por internet con
//      kb y copia distintos → la pasada de _tryRestore1 < 5 s y se recupera.  (rojo con f3348ea: kbs × copias × 300 combinaciones)
//  F3e real: lo de F3e pero la cuenta SE RECUPERA de verdad (< 60 s, tope 300), sin _tryRestore falseado.
//  F3h sin clave (lo interno, de cerca): 4 guardianes distintos sin clave → los 4 entran (fenixpiezas rojo en CI: REC_MAX_POR_CLAVE con sk vacío).
//  H1 E1 de control con la pública de parts[1] cambiada (misma huella iv + datos) llega ANTES que el bueno → no abre y NO quema la huella:
//     el bueno abre después y repetido da DUP.                         (rojo con 7b06aa1: el bueno da DUP; CAMBIOS 13-12 16:23 p. 3)
//  T  anti-repetición del control por hora y por huella, con 'wa' legítimos (W0) capturados:
//     T1 tras 500 controles más del mismo emisor y +5 min, el 'wa' repetido → no se une (huella; el tope no olvida dentro de la ventana);
//     T0 a +5 min un intercambio NUEVO sí se une (no se rechaza todo);
//     T2 a +11 min otro 'wa' repetido → no se une (fuera de la ventana de ±10 min) y queda una línea «[CTL] … hora …» en el registro.
//                                                                               (rojo antes: los repetidos se unen)
// Los dos lados viven en este proceso con LA MISMA identidad (un módulo e2e_crypto): lo legítimo va de mí a mí; M es una clave aparte.
// Uso: node e1control.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');
const subtle = globalThis.crypto.subtle;
const b64 = (u) => Buffer.from(u).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const realNow = Date.now; let skew = 0; Date.now = () => realNow() + skew;
const mem = new Map();
global.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const calls = { wifiDirectSend: 0, caminoSend: 0 };
global.window = global.window || {};
Object.assign(global.window, {
  crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; },
  Capacitor: { Plugins: { NexoBLE: {
    wifiDirectHost: async () => ({ ssid: 'DIRECT-xy', passphrase: 'clave1234', port: 8988 }),
    wifiDirectSend: async () => { calls.wifiDirectSend++; return { joinMs: 1, xferMs: 1, bytes: 1 }; },
    wifiDirectCancel: async () => ({}),
    caminoHost: async () => ({ mac: '11:22:33:44:55:66', ch: 1 }),
    caminoSend: async () => { calls.caminoSend++; return { setupMs: 1, xferMs: 1 }; },
    caminoCancel: async () => ({}) } } }
});
global.CustomEvent = global.CustomEvent || function CustomEvent(n, o) { this.type = n; this.detail = o && o.detail; };

// Un E1 hecho a mano con OTRA identidad (lo que hace cualquiera que sepa mi pública): formato y llave de e2e_crypto (protocolo 1)
async function otraClave() {
  const kp = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  return { kp, pub: b64(new Uint8Array(await subtle.exportKey('raw', kp.publicKey))) };
}
async function e1De(k, paraPub, bytes) {
  const peer = await subtle.importKey('raw', unb64(paraPub), { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const secret = await subtle.deriveBits({ name: 'ECDH', public: peer }, k.kp.privateKey, 256);
  const hk = await subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  const key = await subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(0), info: new TextEncoder().encode('NEXO-E2E-v1|' + [k.pub, paraPub].sort().join('|')) },
    hk, { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes));
  return 'E1:' + k.pub + ':' + b64(iv) + ':' + b64(ct);
}
const utf8 = (s) => new TextEncoder().encode(s);

(async () => {
  const r = { prueba: 'e1control' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const logs = []; const oLog = console.log, oWarn = console.warn;
  console.log = (...a) => logs.push(a.join(' ')); console.warn = (...a) => logs.push(a.join(' '));
  const E2E = await importSrc('vault/e2e_crypto.js'); await E2E.initE2E();
  const yo = E2E.e2eMyPublicKey();
  const M = await otraClave(), G = await otraClave();
  window.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000; // el 1 aún vale para mensajes (antes del corte): lo de control no debe valer igual

  // ---------- Fénix por internet ----------
  const fenixRecMixin = Object.assign({}, (await importSrc('fenix/fenix_rec.js')).fenixRecMixin, (await importSrc('fenix/fenix_pregunta.js')).fenixPreguntaMixin, (await importSrc('fenix/fenix_firma.js')).fenixFirmaMixin); // las tres piezas juntas, como en la app (SEG-M2)
  const NUEVO = 'nxnuevo001', GUARD = 'nxguard001', DUENO = 'nxdueno001';
  const piezas = [];
  const nuevo = Object.assign(Object.create(fenixRecMixin), {
    me: () => NUEVO, init: () => Promise.resolve(), recovery: { pieces: {}, kbs: {}, gs: {}, pz: {} },
    _onRecoveryPiece: (p, from) => { piezas.push({ p, from }); return Promise.resolve(); }
  });
  const llegaNet = async (o) => { nuevo.onNet(o); await sleep(150); };
  // F0: lo que arma el guardián de verdad (la app), para la clave del teléfono nuevo (yo)
  let enviado = null;
  const guard = Object.assign(Object.create(fenixRecMixin), {
    me: () => GUARD, ent: null,
    requests: new Map([['r1', { from: NUEVO, deviceId: 'net:' + NUEVO, pk: yo, ts: Date.now(), answered: false, net: true, direct: false, fe: null, rid0: 'r1', key: 'r1', sas: '123456', void: false }]]),
    store: { owners: { [DUENO]: { ep: 1, n: 3, t: 2, idx: 1, share: 'ab'.repeat(32), bh: 'cd'.repeat(16), blob: 'QUJD' } } },
    ble: { net: { sendFenix: (to, payload) => { enviado = { to, payload }; return Promise.resolve(); } } }
  });
  await guard.answerRecovery('r1', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
  if (enviado) await llegaNet(Object.assign({ from: GUARD }, enviado.payload));
  ok('F0_trozo_legitimo_entra', piezas.length === 1 && piezas[0].p && piezas[0].p.idx === 1, 'piezas=' + piezas.length + ' enviado=' + !!enviado);
  piezas.length = 0;
  const trozo = { v: 1, k: 'rec', o: DUENO, ep: 1, n: 3, t: 2, idx: 2, share: 'ef'.repeat(32), bh: 'cd'.repeat(16), by: GUARD };
  await llegaNet({ k: 'rec', from: GUARD, d: await e1De(M, yo, utf8(JSON.stringify(trozo))) });
  ok('F1_trozo_E1_de_clave_ajena_no_entra', piezas.length === 0, 'piezas=' + piezas.length);
  piezas.length = 0;
  // F2: un E1 que YO cifré para G (llave de pareja yo–G, la misma en los dos sentidos) vuelve con parts[1] = G
  const mio = await E2E.e2eEncryptB64(G.pub, b64(utf8(JSON.stringify(Object.assign({}, trozo, { idx: 3 })))));
  const p = mio.split(':'); p[1] = G.pub;
  await llegaNet({ k: 'rec', from: GUARD, d: p.join(':') });
  ok('F2_trozo_reflejado_no_entra', piezas.length === 0, 'piezas=' + piezas.length);

  // ---------- Wi-Fi Direct ----------
  const W = await importSrc('ui/wifi_direct.js');
  const NA = 'nxaaaaaaa1', NB = 'nxbbbbbbb1', MA = 'aa:aa:aa:aa:aa:01', MB = 'bb:bb:bb:bb:bb:02';
  const mkW = (me, otro, macOtro, salida) => {
    const ble = { localNexoId: me, _bleReadyFor: () => macOtro, _getDeviceState: () => ({ state: 'ready_to_chat' }), _macToNexoId: new Map([[macOtro.replace(/:/g, '').toLowerCase(), otro], [macOtro, otro]]),
      _sendMessageNative: (dev, s) => { salida(JSON.parse(s)); return Promise.resolve(); }, ackSystem: { _peerKey: () => yo }, _contactKey: () => yo };
    const wd = new W.WifiDirect(ble);
    wd.status = { supported: true, granted: true, wifiOn: true }; wd._statusAt = Date.now() + 3600000; wd.peers.add(otro);
    wd._ensurePermission = () => Promise.resolve(true); wd._refreshStatus = () => Promise.resolve({ wifiOn: true });
    return wd;
  };
  // W0: los dos lados de verdad
  let wA = null, wB = null;
  wA = mkW(NA, NB, MB, (o) => setTimeout(() => wB.handle(o, MA), 5));
  wB = mkW(NB, NA, MA, (o) => setTimeout(() => wA.handle(o, MB), 5));
  wA.send(MB, 'w0', 'x'.repeat(300000), {}).catch(() => {});
  await sleep(600);
  ok('W0_credenciales_legitimas_se_usan', calls.wifiDirectSend === 1, 'wifiDirectSend=' + calls.wifiDirectSend);
  // W1 / W2: el 'wa' lo pone otro
  const credsFalsas = utf8(JSON.stringify({ s: 'DIRECT-atacante', p: 'clave-atacante', o: 8988, t: 'ab'.repeat(16) }));
  const ofertaCon = async (id, c) => {
    const w = mkW(NA, NB, MB, () => {});
    const antes = calls.wifiDirectSend;
    w.send(MB, id, 'x'.repeat(300000), {}).catch(() => {});
    await sleep(50);
    w.handle({ type: 'wa', id, c, from: NB, v: 1 }, MB);
    await sleep(300);
    return calls.wifiDirectSend - antes;
  };
  const w1 = await ofertaCon('w1', await e1De(M, yo, credsFalsas));
  ok('W1_wa_E1_de_clave_ajena_no_se_une', w1 === 0, 'uniones=' + w1);
  window.NEXO_E1_CUTOFF = Date.now() - 60000;
  const w2 = await ofertaCon('w2', await E2E.e2eEncryptText(yo, JSON.stringify({ s: 'DIRECT-viejo', p: 'clave-vieja', o: 8988, t: 'cd'.repeat(16) })));
  window.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000;
  ok('W2_wa_E1_con_corte_vencido_no_se_une', w2 === 0, 'uniones=' + w2);

  // ---------- Camino nuevo (Bluetooth clásico) ----------
  const C = await importSrc('ui/caminos_nuevos.js');
  const mkC = (me, otro, macOtro, salida) => {
    const ble = { localNexoId: me, _getDeviceState: () => ({ state: 'ready_to_chat' }), _macToNexoId: new Map([[macOtro.replace(/:/g, '').toLowerCase(), otro], [macOtro, otro]]),
      _sendMessageNative: (dev, s) => { salida(JSON.parse(s)); return Promise.resolve(); }, ackSystem: { _peerKey: () => yo }, _contactKey: () => yo };
    const c = new C.CaminoNuevo(ble, C.CAMINOS.rf); c.ok = true; c.peers.add(otro);
    return c;
  };
  let cA = null, cB = null;
  cA = mkC(NA, NB, MB, (o) => setTimeout(() => cB.handle(o, MA), 5));
  cB = mkC(NB, NA, MA, (o) => setTimeout(() => cA.handle(o, MB), 5));
  cA.send(MB, 'y0', 'x'.repeat(100000), {}).catch(() => {});
  await sleep(600);
  ok('Y0_credenciales_legitimas_se_usan', calls.caminoSend === 1, 'caminoSend=' + calls.caminoSend);
  const cX = mkC(NA, NB, MB, () => {});
  const antesY = calls.caminoSend;
  cX.send(MB, 'y1', 'x'.repeat(100000), {}).catch(() => {});
  await sleep(50);
  cX.handle({ type: 'ya', id: 'y1', c: await e1De(M, yo, utf8(JSON.stringify({ mac: '66:66:66:66:66:66', ch: 3, t: 'ef'.repeat(16) }))), from: NB, v: 1, k: 'rf' }, MB);
  await sleep(300);
  ok('Y1_ya_E1_de_clave_ajena_no_se_usa', calls.caminoSend - antesY === 0, 'usos=' + (calls.caminoSend - antesY));

  // W3 / Y2 (S16, R-5): SIN clave guardada del par (fromPub null) el control 'wa'/'ya' valía de CUALQUIER emisor (patrón X): quien conoce mi pública
  // dictaba credenciales de su Wi-Fi / camino. Ahora no se acepta (se sigue por el siguiente camino); con clave guardada W0/Y0 siguen igual.
  const PX = await importSrc('vault/e2e_proto.js');
  const mkSinClave = (K, ...a) => { const o = K(...a); o.ble.ackSystem = { _peerKey: () => null }; o.ble._contactKey = () => null; return o; };
  const antesW3 = calls.wifiDirectSend;
  const wS = mkSinClave((me, otro, mac, f) => { const w = mkW(me, otro, mac, f); return { ble: w.ble, w }; }, NA, NB, MB, () => {}).w;
  wS.send(MB, 'w3', 'x'.repeat(300000), {}).catch(() => {}); await sleep(50);
  wS.handle({ type: 'wa', id: 'w3', c: await PX.e2eSealControl('wa', NB, NA, yo, { s: 'DIRECT-cualquiera', p: 'clave-x', o: 8988, t: 'ab'.repeat(16) }, { id: 'w3' }), from: NB, v: 1 }, MB);
  await sleep(300);
  ok('W3_wa_sin_clave_guardada_no_se_une', calls.wifiDirectSend - antesW3 === 0, 'uniones=' + (calls.wifiDirectSend - antesW3));
  const antesY2 = calls.caminoSend;
  const cS = mkC(NA, NB, MB, () => {}); cS.ble.ackSystem = { _peerKey: () => null }; cS.ble._contactKey = () => null;
  cS.send(MB, 'y2', 'x'.repeat(100000), {}).catch(() => {}); await sleep(50);
  cS.handle({ type: 'ya', id: 'y2', c: await PX.e2eSealControl('ya', NB, NA, yo, { mac: '77:77:77:77:77:77', ch: 3, t: 'ef'.repeat(16) }, { id: 'y2' }), from: NB, v: 1, k: 'rf' }, MB);
  await sleep(300);
  ok('Y2_ya_sin_clave_guardada_no_se_usa', calls.caminoSend - antesY2 === 0, 'usos=' + (calls.caminoSend - antesY2));
  // W6 / Y5 (S16 c1, pregunta de la revisora): el 2.º archivo sin clave NO ofrece Wi-Fi/camino (sin espera: rechaza antes de 'wq'/'yq').
  const wSin = mkSinClave((me, otro, mac, f) => { const w = mkW(me, otro, mac, f); return { ble: w.ble, w }; }, NA, NB, MB, () => {}).w;
  const t6 = Date.now(); let cod6 = '';
  await wSin.send(MB, 'w6', 'x'.repeat(300000), {}).catch((e) => { cod6 = e && e.code; });
  ok('W6_sin_clave_rechaza_sin_ofrecer', cod6 === 'WD_NO_KEY' && Date.now() - t6 < 200, 'cod=' + cod6 + ' ms=' + (Date.now() - t6));
  const cSin = mkC(NA, NB, MB, () => {}); cSin.ble.ackSystem = { _peerKey: () => null }; cSin.ble._contactKey = () => null;
  const t7 = Date.now(); let cod7 = '';
  await cSin.send(MB, 'y5', 'x'.repeat(100000), {}).catch((e) => { cod7 = e && e.code; });
  ok('Y5_sin_clave_rechaza_sin_ofrecer', cod7 === 'CN_NO_KEY' && Date.now() - t7 < 200, 'cod=' + cod7 + ' ms=' + (Date.now() - t7));
  // W5 / Y4 (S16 c1): tras el rechazo sin clave, llega la clave del par (kx o D1) → el SIGUIENTE archivo sí reofrece y se une (no queda vetado).
  wS.ble.ackSystem = { _peerKey: () => yo }; wS.ble._contactKey = () => yo;
  const antesW5 = calls.wifiDirectSend;
  wS.send(MB, 'w5', 'x'.repeat(300000), {}).catch(() => {}); await sleep(50);
  wS.handle({ type: 'wa', id: 'w5', c: await PX.e2eSealControl('wa', NB, NA, yo, { s: 'DIRECT-ok', p: 'clave-ok', o: 8988, t: 'ab'.repeat(16) }, { id: 'w5' }), from: NB, v: 1 }, MB);
  await sleep(300);
  ok('W5_llega_la_clave_el_siguiente_archivo_une', calls.wifiDirectSend - antesW5 === 1, 'uniones=' + (calls.wifiDirectSend - antesW5));
  cS.ble.ackSystem = { _peerKey: () => yo }; cS.ble._contactKey = () => yo;
  const antesY4 = calls.caminoSend;
  cS.send(MB, 'y4', 'x'.repeat(100000), {}).catch(() => {}); await sleep(50);
  cS.handle({ type: 'ya', id: 'y4', c: await PX.e2eSealControl('ya', NB, NA, yo, { mac: '77:77:77:77:77:77', ch: 3, t: 'ef'.repeat(16) }, { id: 'y4' }), from: NB, v: 1, k: 'rf' }, MB);
  await sleep(300);
  ok('Y4_llega_la_clave_el_siguiente_archivo_usa', calls.caminoSend - antesY4 === 1, 'usos=' + (calls.caminoSend - antesY4));
  // W4 / Y3 (S16 c1): «sin clave guardada» no es fallo del camino: no castiga, y al llegar la clave del par (kx o D1) el SIGUIENTE archivo reofrece Wi-Fi.
  const WDm = await importSrc('ui/wifi_direct.js'), CNm = await importSrc('ui/caminos_nuevos.js');
  ok('W4_WD_NO_KEY_no_castiga', WDm.wdCastigoMs('WD_NO_KEY', 1) === 0 && WDm.wdCastigoMs('WD_NO_KEY', 3) === 0, 'ms=' + WDm.wdCastigoMs('WD_NO_KEY', 1));
  ok('Y3_CN_NO_KEY_no_castiga', CNm.castigoMs('CN_NO_KEY', 1) === 0 && CNm.castigoMs('CN_NO_KEY', 3) === 0, 'ms=' + CNm.castigoMs('CN_NO_KEY', 1));

  // Con candidatos por número y clave, ¿se llega a probar la combinación de los dos buenos? (el mismo orden y las mismas combinaciones que
  // _tryRestore1: ep más nueva primero, número; sin dos del mismo número)
  let PURE = null; try { PURE = await importSrc('fenix/fenix_pure.js'); } catch (e) { PURE = null; }
  const comboBueno = (pcsO) => {
    const list = Object.keys(pcsO || {}).map((k) => pcsO[k]).sort((a, b) => (b.ep - a.ep) || (a.idx - b.idx));
    if (!PURE || !PURE._nextComboIdx || !list.length) return false;
    const idxs = list.map((p) => p.idx);
    let pick = PURE._nextComboIdx(null, idxs, 2), n = 0;
    while (pick && n++ < 300) {
      const sh = pick.map((k) => list[k].share);
      if (sh.indexOf(share1) >= 0 && sh.indexOf(share2) >= 0) return true;
      pick = PURE._nextComboIdx(pick, idxs, 2);
    }
    return false;
  };

  // ---------- F3: un extraño con un trozo del mismo número ----------
  let CTL = null; try { CTL = await importSrc('vault/e2e_ctl.js'); } catch (e) { CTL = null; }
  r.F3_con_C1 = !!(CTL && CTL.ctlSealWith);
  const intentos = [];
  const nuevo3 = Object.assign(Object.create(fenixRecMixin), {
    me: () => NUEVO, init: () => Promise.resolve(), recovery: { done: false, pieces: {}, kbs: {}, gs: {}, pz: {} },
    _recoveryEvent() {}, _askNetPending() {}, _tryRestore(o) { intentos.push(o); return Promise.resolve(); }
  });
  const share1 = '11'.repeat(32), share2 = '22'.repeat(32), shareM = '99'.repeat(32);
  const env3 = [];
  const guardDe = (idx, share) => Object.assign(Object.create(fenixRecMixin), {
    me: () => GUARD, ent: null,
    requests: new Map([['q' + idx, { from: NUEVO, deviceId: 'net:' + NUEVO, pk: yo, ts: Date.now(), answered: false, net: true, direct: false, fe: null, rid0: 'q' + idx, key: 'q' + idx, sas: '123456', void: false }]]),
    store: { owners: { [DUENO]: { ep: 1, n: 3, t: 2, idx, share, bh: 'cd'.repeat(16), blob: 'QUJD', gs: [GUARD] } } },
    ble: { net: { sendFenix: (to, payload) => { env3.push(payload); return Promise.resolve(); } } }
  });
  await guardDe(1, share1).answerRecovery('q1', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
  await guardDe(2, share2).answerRecovery('q2', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
  const trozoM = { v: 1, k: 'rec', o: DUENO, ep: 1, n: 3, t: 2, idx: 1, share: shareM, bh: 'cd'.repeat(16), blob: 'QUJD', by: GUARD, gs: [GUARD] };
  let dM = null;
  try {
    dM = r.F3_con_C1 ? await CTL.ctlSealWith({ priv: M.kp.privateKey, pub: M.pub }, 'rec', GUARD, NUEVO, yo, trozoM)
      : await e1De(M, yo, utf8(JSON.stringify(trozoM)));
  } catch (e) { r.F3_error = String(e && e.message).slice(0, 120); }
  if (env3[0]) { nuevo3.onNet(Object.assign({ from: GUARD }, env3[0])); await sleep(150); }
  if (dM) { nuevo3.onNet({ k: 'rec', from: GUARD, d: dM }); await sleep(150); }
  if (env3[1]) { nuevo3.onNet(Object.assign({ from: GUARD }, env3[1])); await sleep(150); }
  const guardado = JSON.stringify((nuevo3.recovery.pieces || {})[DUENO] || {});
  const cb3 = comboBueno((nuevo3.recovery.pieces || {})[DUENO]);
  ok('F3_extrano_no_estropea_y_los_buenos_siguen', guardado.indexOf(share1) >= 0 && guardado.indexOf(share2) >= 0 && cb3 && intentos.length >= 1,
    'buenos=' + (guardado.indexOf(share1) >= 0) + '/' + (guardado.indexOf(share2) >= 0) + ' extraño=' + (guardado.indexOf(shareM) >= 0) + ' combo_bueno=' + cb3 + ' intentos=' + intentos.length);

  // ---------- F3b / F3c: el extraño llega ANTES que los buenos ----------
  const ordenExtranoPrimero = async (nombre, idxsM) => {
    const ints = [];
    const nv = Object.assign(Object.create(fenixRecMixin), {
      me: () => NUEVO, init: () => Promise.resolve(), recovery: { done: false, pieces: {}, kbs: {}, gs: {}, pz: {} },
      _recoveryEvent() {}, _askNetPending() {}, _tryRestore(o) { ints.push(o); return Promise.resolve(); }
    });
    for (const idx of idxsM) {
      const tz = Object.assign({}, trozoM, { idx, share: (idx === 1 ? '99' : idx === 2 ? '98' : '97').repeat(32) });
      let d = null;
      try {
        d = r.F3_con_C1 ? await CTL.ctlSealWith({ priv: M.kp.privateKey, pub: M.pub }, 'rec', GUARD, NUEVO, yo, tz)
          : await e1De(M, yo, utf8(JSON.stringify(tz)));
      } catch (e) { r[nombre + '_error'] = String(e && e.message).slice(0, 120); }
      if (d) { nv.onNet({ k: 'rec', from: GUARD, d }); await sleep(150); }
    }
    // (sobres buenos NUEVOS: los de F3 ya se abrieron y su huella está marcada)
    const desde = env3.length;
    await guardDe(1, share1).answerRecovery('q1', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
    await guardDe(2, share2).answerRecovery('q2', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
    for (const e of env3.slice(desde)) { nv.onNet(Object.assign({ from: GUARD }, e)); await sleep(150); }
    const g = JSON.stringify((nv.recovery.pieces || {})[DUENO] || {});
    const cb = comboBueno((nv.recovery.pieces || {})[DUENO]);
    ok(nombre, g.indexOf(share1) >= 0 && g.indexOf(share2) >= 0 && cb && ints.length >= 1,
      'buenos=' + (g.indexOf(share1) >= 0) + '/' + (g.indexOf(share2) >= 0) + ' extraño=' + (g.indexOf(shareM) >= 0) + ' combo_bueno=' + cb + ' intentos=' + ints.length);
  };
  await ordenExtranoPrimero('F3b_extrano_primero_los_buenos_entran', [1]);
  await ordenExtranoPrimero('F3c_extrano_todos_los_numeros_antes_los_buenos_entran', [1, 2, 3]);

  // ---------- F3d: tope por número (4 claves extrañas para el número 1 → entran 3 como mucho, con línea; los buenos siguen) ----------
  {
    const ints = [];
    const nv = Object.assign(Object.create(fenixRecMixin), {
      me: () => NUEVO, init: () => Promise.resolve(), recovery: { done: false, pieces: {}, kbs: {}, gs: {}, pz: {} },
      _recoveryEvent() {}, _askNetPending() {}, _tryRestore(o) { ints.push(o); return Promise.resolve(); }
    });
    const desde = env3.length;
    await guardDe(1, share1).answerRecovery('q1', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
    await guardDe(2, share2).answerRecovery('q2', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
    for (const e of env3.slice(desde)) { nv.onNet(Object.assign({ from: GUARD }, e)); await sleep(150); }
    const nL = logs.length;
    for (let i = 0; i < 21 && r.F3_con_C1; i++) {
      const X = await otraClave();
      const d = await CTL.ctlSealWith({ priv: X.kp.privateKey, pub: X.pub }, 'rec', GUARD, NUEVO, yo, Object.assign({}, trozoM, { share: (('0' + (i + 1).toString(16)).slice(-2) + 'e9').repeat(16) }));
      nv.onNet({ k: 'rec', from: GUARD, d }); await sleep(150);
    }
    const pc = (nv.recovery.pieces || {})[DUENO] || {};
    const del1 = Object.keys(pc).filter((k) => pc[k].idx === 1).length;
    const lineaTope = logs.slice(nL).some((l) => /\[FENIX\].*candidatos del fragmento 1/.test(l));
    ok('F3d_tope_por_numero_con_linea', del1 === 20 && lineaTope && comboBueno(pc), 'del_1=' + del1 + ' linea=' + lineaTope + ' combo_bueno=' + comboBueno(pc));
  }

  // ---------- F3e (CAMBIOS del validador 13-12 17:50): 3 claves extrañas para CADA número llegan ANTES que los 2 buenos ----------
  // → los buenos entran (un trozo con el tope lleno NO se tira) y la combinación de los dos buenos está entre las ≤ 300 que se prueban
  {
    const ints = [];
    const nv = Object.assign(Object.create(fenixRecMixin), {
      me: () => NUEVO, init: () => Promise.resolve(), recovery: { done: false, pieces: {}, kbs: {}, gs: {}, pz: {} },
      _recoveryEvent() {}, _askNetPending() {}, _tryRestore(o) { ints.push(o); return Promise.resolve(); }
    });
    for (let n = 1; n <= 2 && r.F3_con_C1; n++) for (let i = 0; i < 3; i++) {
      const X = await otraClave();
      const d = await CTL.ctlSealWith({ priv: X.kp.privateKey, pub: X.pub }, 'rec', GUARD, NUEVO, yo, Object.assign({}, trozoM, { idx: n, share: (16 * n + i + 160).toString(16).repeat(32).slice(0, 64) }));
      nv.onNet({ k: 'rec', from: GUARD, d }); await sleep(120);
    }
    const desde = env3.length;
    await guardDe(1, share1).answerRecovery('q1', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
    await guardDe(2, share2).answerRecovery('q2', DUENO, '123456'); // S7: el guardián confirmó el código de 6 cifras
    for (const e of env3.slice(desde)) { nv.onNet(Object.assign({ from: GUARD }, e)); await sleep(150); }
    const pc = (nv.recovery.pieces || {})[DUENO] || {};
    const g = JSON.stringify(pc);
    ok('F3e_tres_extranos_por_numero_antes_los_buenos_entran', g.indexOf(share1) >= 0 && g.indexOf(share2) >= 0 && comboBueno(pc) && ints.length >= 1,
      'buenos=' + (g.indexOf(share1) >= 0) + '/' + (g.indexOf(share2) >= 0) + ' candidatos=' + Object.keys(pc).length + ' combo_bueno=' + comboBueno(pc) + ' intentos=' + ints.length);
  }

  // ---------- F3f / F3g / F3e real (CAMBIOS del validador 13-12 21:55, APROBACIONES 66395a5): con _tryRestore1 REAL (sin stub) ----------
  // Reparto 2 de 3 de verdad (GF(256) 0x11b como ShardCrypto) y copia AES-GCM como Fénix; la llave es lo interpolado ⊕ K_bt (en persona).
  {
    const nc = require('crypto');
    const gmul = (a, b) => { let p = 0; for (let i = 0; i < 8; i++) { if (b & 1) p ^= a; const hi = a & 0x80; a = (a << 1) & 0xff; if (hi) a ^= 0x1b; b >>= 1; } return p; };
    const EPR = 5, TR = 2, NR = 3;
    const S = nc.randomBytes(32), KBT = nc.randomBytes(32), KR = Buffer.from(S.map((x, i) => x ^ KBT[i])), coef = [S, nc.randomBytes(32)];
    const shareR = (x) => { const out = Buffer.alloc(32); for (let b = 0; b < 32; b++) { let acc = 0, xp = 1; for (let j = 0; j < TR; j++) { acc ^= gmul(coef[j][b], xp); xp = gmul(xp, x); } out[b] = acc; } return out.toString('hex'); };
    const ivR = nc.randomBytes(12), cR = nc.createCipheriv('aes-256-gcm', KR, ivR);
    cR.setAAD(Buffer.from('NEXO-FENIX|v1|' + DUENO + '|' + EPR));
    const blobR = Buffer.concat([ivR, cR.update(JSON.stringify({ nexoId: DUENO, n: NR, t: TR, contacts: [], nodes: {}, identity: '{}' })), cR.final(), cR.getAuthTag()]).toString('base64');
    const basePz = { o: DUENO, ep: EPR, n: NR, t: TR, blob: blobR, gs: ['nxguard001', 'nxguard002'] };
    const mkNv = () => {
      const st = { restored: [], ev: [] };
      st.nv = Object.assign(Object.create(fenixRecMixin), {
        me: () => NUEVO, init: () => Promise.resolve(), recovery: { done: false, rid: 'rr', pieces: {}, kbs: {}, gs: {}, pz: {}, asked: {}, askedNet: {} },
        _recoveryEvent(e) { st.ev.push(e); }, _askNetPending() {}, _restore: async (a, k) => { st.restored.push({ a, k: Buffer.from(k).toString('hex') }); }
      });
      return st;
    };
    const buenos = async (nv) => {
      await nv._onRecoveryPiece(Object.assign({}, basePz, { idx: 1, share: shareR(1), kb: KBT.toString('hex') }), 'nxguard001', { s: 'clave-g1' }); // en persona (BT directo)
      await nv._onRecoveryPiece(Object.assign({}, basePz, { idx: 2, share: shareR(2) }), 'nxguard002', { net: true, s: 'clave-g2' });
    };
    const espera = async (st, ms) => { const t0 = Date.now(); while (!st.restored.length && Date.now() - t0 < ms) await sleep(50); return Date.now() - t0; };
    const bien = (st) => st.restored.length === 1 && st.restored[0].k === KR.toString('hex') && st.nv.recovery.done === true;
    // F3f: un trozo extraño con ep = MAX_SAFE_INTEGER y t = 200 (y otro con t = 1) llega ANTES → los 2 buenos recuperan la cuenta
    {
      const st = mkNv();
      await st.nv._onRecoveryPiece({ o: DUENO, idx: 1, share: '9a'.repeat(32), blob: 'QUJD', ep: Number.MAX_SAFE_INTEGER, n: 255, t: 200 }, 'nxguard001', { net: true, s: 'clave-x1' });
      await st.nv._onRecoveryPiece({ o: DUENO, idx: 1, share: '9b'.repeat(32), blob: 'QUJE', ep: Number.MAX_SAFE_INTEGER - 1, n: 3, t: 1 }, 'nxguard002', { net: true, s: 'clave-x2' });
      await buenos(st.nv);
      const ms = await espera(st, 60000);
      ok('F3f_ep_y_t_del_trozo_no_bloquean', bien(st), 'recuperada=' + st.restored.length + ' llave_buena=' + bien(st) + ' ms=' + ms);
    }
    // F3g (a): la parte en persona (kb) que llega por INTERNET no cuenta: kbs vacío y need_bt
    {
      const st = mkNv();
      await st.nv._onRecoveryPiece(Object.assign({}, basePz, { idx: 1, share: shareR(1), kb: KBT.toString('hex') }), 'nxguard001', { net: true, s: 'clave-g1' });
      await st.nv._onRecoveryPiece(Object.assign({}, basePz, { idx: 2, share: shareR(2) }), 'nxguard002', { net: true, s: 'clave-g2' });
      await sleep(300);
      const kbs = Object.keys(st.nv.recovery.kbs[DUENO] || {}).length;
      ok('F3g_kb_por_internet_no_cuenta', kbs === 0 && st.ev.indexOf('need_bt') >= 0 && !st.restored.length, 'kbs=' + kbs + ' need_bt=' + (st.ev.indexOf('need_bt') >= 0) + ' recuperada=' + st.restored.length);
    }
    // F3g (b): 40 trozos extraños por internet con kb y copia distintos → la pasada de _tryRestore1 < 5 s y los buenos recuperan
    {
      const st = mkNv();
      await buenos(st.nv); await espera(st, 3000);
      const st2 = mkNv();
      for (let i = 0; i < 25; i++) { // R-10: tope 30/min por cuenta y 10/min por clave → 25 extraños de 25 claves distintas (no suplantan a los guardianes buenos)
        st2.nv.recovery.done = false;
        await st2.nv._onRecoveryPiece({ o: DUENO, idx: 1 + (i % 2), share: nc.randomBytes(32).toString('hex'), blob: nc.randomBytes(80).toString('base64'), kb: nc.randomBytes(32).toString('hex'), ep: EPR, n: NR, t: TR }, 'nxextra' + String(100 + i), { net: true, s: 'clave-z' + i });
      }
      const t0 = Date.now();
      const carrera = await Promise.race([buenos(st2.nv).then(() => espera(st2, 5000)).then(() => 'fin'), sleep(5000).then(() => 'tope')]);
      const ms = Date.now() - t0;
      ok('F3g_40_extranos_con_kb_y_copia_pasada_rapida', carrera === 'fin' && ms < 5000 && bien(st2) && bien(st), 'ms=' + ms + ' carrera=' + carrera + ' recuperada=' + st2.restored.length + ' sin_extranos=' + bien(st));
    }
    // F3e real: 3 claves extrañas para CADA número llegan ANTES que los 2 buenos → la cuenta SE RECUPERA (< 60 s, tope 300)
    {
      const st = mkNv();
      for (let n = 1; n <= 2; n++) for (let i = 0; i < 3; i++) await st.nv._onRecoveryPiece(Object.assign({}, basePz, { idx: n, share: nc.randomBytes(32).toString('hex'), blob: nc.randomBytes(80).toString('base64') }), 'nxguard00' + n, { net: true, s: 'clave-e' + n + i });
      await buenos(st.nv);
      const ms = await espera(st, 60000);
      ok('F3e_real_tres_extranos_por_numero_se_recupera', bien(st), 'recuperada=' + st.restored.length + ' llave_buena=' + bien(st) + ' ms=' + ms);
    }
    // sk vacío (lo interno: el trozo del guardián que llega de cerca, sin sobre): 4 guardianes distintos sin clave → los 4 entran
    {
      const st = mkNv();
      for (let i = 1; i <= 4; i++) await st.nv._onRecoveryPiece(Object.assign({}, basePz, { n: 5, t: 5, idx: i, share: nc.randomBytes(32).toString('hex') }), 'nxguard00' + i);
      const pc = st.nv.recovery.pieces[DUENO] || {};
      ok('F3h_sin_clave_cada_guardian_cuenta_aparte', Object.keys(pc).length === 4, 'candidatos=' + Object.keys(pc).length);
    }
  }

  // ---------- H1: la huella del E1 de control se libera si no abre ----------
  {
    let PROTO = null; try { PROTO = await importSrc('vault/e2e_proto.js'); } catch (e) { PROTO = null; }
    if (PROTO && PROTO.e2eOpenControl) {
      const bueno = await e1De(G, yo, utf8(JSON.stringify({ x: 'h1' })));
      const pr = bueno.split(':'); const forjado = [pr[0], M.pub, pr[2], pr[3]].join(':'); // misma huella (iv + datos), otra pública
      let errF = '', abre = false, errB = '';
      try { await PROTO.e2eOpenControl('wa', NB, NA, forjado, { fromPub: G.pub }); } catch (e) { errF = (e && e.code) || '?'; }
      try { const o = await PROTO.e2eOpenControl('wa', NB, NA, bueno, { fromPub: G.pub }); abre = !!(o && o.obj && o.obj.x === 'h1'); } catch (e) { errB = (e && e.code) || '?'; }
      let errR = '';
      try { await PROTO.e2eOpenControl('wa', NB, NA, bueno, { fromPub: G.pub }); } catch (e) { errR = (e && e.code) || '?'; }
      ok('H1_huella_liberada_si_no_abre', !!errF && abre && errR === 'DUP', 'forjado=' + (errF || 'abrió') + ' bueno=' + (abre ? 'abre' : errB) + ' repetido=' + (errR || 'abrió'));
    } else ok('H1_huella_liberada_si_no_abre', false, 'sin e2eOpenControl');
  }

  // ---------- T: repetición del control por hora y por huella ----------
  const intercambio = async (id, guarda) => {
    let a = null, b = null; const antes = calls.wifiDirectSend;
    a = mkW(NA, NB, MB, (o) => setTimeout(() => b.handle(o, MA), 1));
    b = mkW(NB, NA, MA, (o) => { if (o.type === 'wa' && guarda) guarda.push(o); setTimeout(() => a.handle(o, MB), 1); });
    a.send(MB, id, 'x'.repeat(300000), {}).catch(() => {});
    for (let i = 0; i < 60 && calls.wifiDirectSend === antes; i++) await sleep(5);
    return calls.wifiDirectSend - antes;
  };
  const capT = [];
  await intercambio('t1', capT); await intercambio('t2', capT);
  r.T_capturados = capT.length;
  for (let i = 0; i < 500; i++) await intercambio('n' + i, null);
  skew = 5 * 60000;
  const repite = async (wa) => { if (!wa) return -1; const w = mkW(NA, NB, MB, () => {}); const antes = calls.wifiDirectSend; w.send(MB, wa.id, 'x'.repeat(300000), {}).catch(() => {}); await sleep(30); w.handle(JSON.parse(JSON.stringify(wa)), MB); await sleep(200); return calls.wifiDirectSend - antes; };
  const t1 = await repite(capT.find((o) => o.id === 't1'));
  ok('T1_repetido_tras_500_y_5min_no_se_une', t1 === 0, 'uniones=' + t1);
  const t0 = await intercambio('t0', null);
  ok('T0_nuevo_a_5min_si_se_une', t0 === 1, 'uniones=' + t0);
  skew = 11 * 60000;
  const nLog = logs.length;
  const t2 = await repite(capT.find((o) => o.id === 't2'));
  const linea = logs.slice(nLog).some((l) => /\[CTL\].*hora/i.test(l));
  ok('T2_repetido_a_11min_no_se_une_y_se_apunta', t2 === 0 && linea, 'uniones=' + t2 + ' linea=' + linea);
  skew = 0;

  console.log = oLog; console.warn = oWarn;
  r.errores = logs.filter((l) => /TypeError|ReferenceError|undefined is not/.test(l)).slice(0, 4);
  if (r.errores.length) fallos.push('errores');
  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('E1CONTROL ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('E1CONTROL ' + JSON.stringify({ prueba: 'e1control', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
