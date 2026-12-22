// Z DORMIDO (B33 20-12; diseño APR revisora con condiciones, CONF validador pedida): rojo #3548 radiollamada Z (63–81 KB a la tablet
// dormida en 150 s, tope 60 KB). Causa medida (traza de 5 s): el nativo da el enlace por «medio muerto» → APP_CALLA (DORMIDO), pero
// el texto largo por trozos (ChatStream) sigue por ese Bluetooth reintentando ventanas y la reanudación con «pista» lo rearranca;
// y un «Pending OK» por relé (✓ del puente, no del contacto) borraba la espera del camino directo.
//  u1  DORMIDO de nx → sus flujos salientes por BLUETOOTH se paran a ⏳ pending (no ✗) y queda la espera de reenvío (n ≥ 1, dormido)
//  u2  dos caminos a la vez: el flujo del MISMO contacto por internet o Wi-Fi local NO se para (Nexbeat: no se recorta camino)
//  u4  una vuelta por relé que sale «OK» (✓ del puente) no borra la espera del camino directo
//  ub  con la espera «dormido» vigente, una reanudación con pista no rearranca el flujo por Bluetooth
// Uso: solo por zona.js / CI
'use strict';
const { importSrc } = require('./srcmod');
// la espera del dormido guarda su temporizador (Timeout, circular): en el detalle solo si está armado
const js = (o) => JSON.stringify(o, (k, v) => (k === 'timer' ? !!v : v));

(async () => {
  const r = { prueba: 'zdormido' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
  const noop = () => {};
  global.window = global.window || global; window.addEventListener = window.addEventListener || noop; window.dispatchEvent = window.dispatchEvent || (() => true);
  global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
  try { if (!global.localStorage) global.localStorage = { getItem() { return null; }, setItem() {}, removeItem() {} }; } catch (e) {}
  const olog = console.log, owarn = console.warn; console.log = noop; console.warn = noop;
  const NX = 'nxbbbbbbbb', MAC = 'AA:BB:CC:DD:EE:01';
  try {
    const { BLE_LINK_VIEW_METHODS } = await importSrc('ui/ble_link_view.js');
    const { BleAckSystem } = await importSrc('ui/ble_ack.js');
    const mkStream = (dev, id) => ({ msgId: id, deviceId: dev, _dn: NX, type: 'chat', aborted: false, abort() { this.aborted = true; }, reject(e) { this.err = e; } });
    const mk = () => {
      const b = Object.assign({}, BLE_LINK_VIEW_METHODS, { _linkLostNote: new Map(), _linkCtx: () => '', _addCut: noop, _resendBackoff: new Map(),
        _avisar(k) { return typeof this._resendPendingMessages === 'function' && this._resendPendingMessages(k); } }); // como BLE_MESSAGE_METHODS._avisar (L1)
      const ack = Object.create(BleAckSystem.prototype), st = [];
      Object.assign(ack, { ble: b, outgoingStreams: new Map(), _dispatchStatus: (id, s) => st.push(id + ':' + s), _resolveNexoId: () => NX });
      b.ackSystem = ack; b._st = st; return b;
    };
    // u1 + u2
    { const b = mk(), sBle = mkStream(MAC, 'm_ble'), sNet = mkStream('net:' + NX, 'm_net'), sLan = mkStream('lan:' + NX, 'm_lan');
      b.ackSystem.outgoingStreams.set('m_ble', sBle); b.ackSystem.outgoingStreams.set('m_net', sNet); b.ackSystem.outgoingStreams.set('m_lan', sLan);
      b._linkLost(NX, 'medio_muerto');
      const bo = b._resendBackoff.get(NX);
      ok('u1_dormido_para_flujo_bluetooth_a_pending', sBle.aborted === true && b._st.includes('m_ble:pending') && !b._st.some((x) => /failed/.test(x)), js(b._st));
      ok('u1_dormido_arma_espera_de_prueba', !!bo && bo.n >= 1 && bo.dormido === true && bo.until > Date.now() && bo.until - Date.now() <= 120000, js(bo));
      ok('u1_el_flujo_parado_avisa_como_espera', !!sBle.err && /ACK timeout/.test(sBle.err.message), String(sBle.err && sBle.err.message));
      ok('u2_otros_caminos_siguen', sNet.aborted === false && sLan.aborted === false); }
    // u8 (rojo rev/cafde09 RADIOLLAMADA Z bimodal 24 k / 72 k, medido 20-12 B36): el texto largo sin ACK en 2 ventanas va ENTERO
    // (M10c _btWholeRescue → _sendWithRetryRaw): sus copias esperan en la cola NATIVA y su reintento vive en pendingAcks, no en
    // outgoingStreams. El dormido para también eso: sin reintento, copias sin empezar soltadas (_dropQueuedText), ⏳ (no ✗). Lo
    // de internet y los acuses/control (raw) siguen.
    { const b = mk(), drops = [], tm = setTimeout(noop, 60000), errs = {};
      b._dropQueuedText = (dev, mid) => { drops.push(dev + '|' + mid); return Promise.resolve(1); };
      const ent = (dev, id, extra) => Object.assign({ msgId: id, deviceId: dev, retries: 1, timer: tm, resolve: noop, reject: (e) => { errs[id] = e; } }, extra || {});
      b.ackSystem.pendingAcks = new Map([['m_res', ent(MAC, 'm_res', { rescue: true })], ['m_raw', ent(MAC, 'm_raw', { raw: true })], ['m_net', ent('net:' + NX, 'm_net')]]);
      b._linkLost(NX, 'medio_muerto'); clearTimeout(tm);
      const pa = b.ackSystem.pendingAcks;
      ok('u8_dormido_para_rescate_entero', !pa.has('m_res') && drops.includes(MAC + '|m_res') && !!errs.m_res && errs.m_res.code === 'DORMIDO' && b._st.includes('m_res:pending') && !b._st.some((x) => /m_res:failed/.test(x)), js({ drops, st: b._st, err: errs.m_res && errs.m_res.code }));
      ok('u8_internet_y_control_siguen', pa.has('m_net') && pa.has('m_raw') && !errs.m_net && !errs.m_raw && !drops.some((d) => /m_net|m_raw/.test(d)), js({ drops, keys: [...pa.keys()] })); }
    // z3 (CONF 272f4cae, causa raíz): lo vaciado no vuelve a entrar mientras dure la pausa: un rescate ENTERO (M10c) o un envío corto
    // por Bluetooth al dormido que llega DESPUÉS de la pausa no se encola (ni pendingAcks ni nativo) → DORMIDO, ⏳; internet sale.
    { const b = mk(), nat = [], errs = {};
      b._sendMessageNative = (dev, txt, id) => { nat.push(dev + '|' + id); return Promise.resolve(); };
      b.ackSystem.pendingAcks = new Map(); b._dormidoPausa(NX); const bo = b._resendBackoff.get(NX); if (bo && bo.timer) clearTimeout(bo.timer);
      const s = Object.assign(mkStream(MAC, 'msg1res'), { content: 'cifrado', meta: { seq: 1 }, windowRetryCount: 2,
        resolve: noop, reject: (e) => { errs.res = e; }, ackSystem: Object.assign(b.ackSystem, { _btWholeFits: () => true }) });
      const { streamPath } = await importSrc('ui/chat_stream_path.js'); let fue = false;
      try { fue = streamPath._btWholeRescue.call(s); } catch (e) { errs.x = e; }
      const pc = b.ackSystem._sendWithRetryRaw(MAC, 'cifrado', 'msg1corto', 2, undefined, undefined, { claro: 'puente' }).catch((e) => { errs.corto = e; });
      const pn = b.ackSystem._sendWithRetryRaw('net:' + NX, 'cifrado', 'msg1net', 3, undefined, undefined, { claro: 'puente' }).catch((e) => { errs.net = e; });
      await new Promise((r) => setTimeout(r, 20)); void pc; void pn;
      const pa = b.ackSystem.pendingAcks;
      ok('z3_tras_pausa_no_se_encola_por_bluetooth', !pa.has('msg1res') && !pa.has('msg1corto') && !nat.some((x) => x.startsWith(MAC)) && !!errs.corto && errs.corto.code === 'DORMIDO'
        && (!fue || (!!errs.res && errs.res.code === 'DORMIDO')) && !b._st.some((x) => /failed/.test(x)), js({ nat, pa: [...pa.keys()], st: b._st, e: errs.corto && errs.corto.code, r: errs.res && errs.res.code }));
      ok('z3_internet_sale_durante_la_pausa', pa.has('msg1net') && !errs.net, js({ pa: [...pa.keys()] }));
      pa.forEach((e) => clearTimeout(e.timer)); }
    // u7 (CONF d1): solo el veredicto nativo «nada se oye» pausa; un corte por otra razón (la app, cámara, identidad; app del par cerrada
    // con su nativo contestando) NO para el Bluetooth ni arma la espera
    { const b = mk(), s = mkStream(MAC, 'm7'); b.ackSystem.outgoingStreams.set('m7', s);
      for (const why of ['app', 'camara', 'identidad']) b._linkLost(NX, why);
      ok('u7_corte_que_no_es_dormido_no_pausa', s.aborted === false && !b._resendBackoff.get(NX), js(b._st)); }
    // ub: reanudación con pista y espera «dormido» vigente → no se encola; contraprueba: la misma pista sin «dormido» sí (3058, la pista vale)
    { const { ackResume } = await importSrc('ui/ble_ack_resume.js');
      const corre = async (zb) => {
        const ack = Object.assign(Object.create(BleAckSystem.prototype), ackResume);
        const tx = { transferId: 't1', status: 'pending', type: 'chat', meta: {} };
        Object.assign(ack, { ble: { _resendBackoff: new Map([[NX, zb]]), getBLEContacts: () => [{ nexoId: NX, deviceId: MAC }] },
          outgoingStreams: new Map(), _resumeQueue: [], _resumeSeen: new Set(), _resumeFail: new Map(), _resumeActive: 0, _resumeHint: new Set(), _blobBusyFor: () => null,
          _dropDeliveredTransfers: (c, l) => Promise.resolve(l), _pumpResume: noop, _resolveNexoId: () => NX });
        window.vaultGetPendingOutgoingTransfers = () => Promise.resolve([tx]);
        ack.resumeOutgoingTransfers(MAC);
        await new Promise((res) => setTimeout(res, 300));
        if (ack._resumeScanTimer) clearTimeout(ack._resumeScanTimer);
        return ack._resumeQueue.length;
      };
      const dorm = await corre({ n: 1, until: Date.now() + 60000, dormido: true }), pista = await corre({ n: 1, until: Date.now() + 60000 });
      ok('ub_pista_no_rearranca_al_dormido', dorm === 0 && pista === 1, 'dormido=' + dorm + ' contraprueba=' + pista);
      // deb6ecb c: vencida la espera pero sin ✓ de la prueba, sigue sin rearrancarlo (vencer no es despertar)
      const venc = await corre({ n: 1, until: Date.now() - 1, dormido: true });
      ok('ub_vencida_sin_confirmar_tampoco', venc === 0, 'vencida=' + venc); }
    // u3 (CONF d4): con el ChatStream DE VERDAD (su abort rechaza con «Abortado»): la pausa rechaza con DORMIDO/«ACK timeout» (pide
    // espera y no borra la de la prueba: _resendWaitErr), el temporizador global de 60 s no corre en la pausa
    { const { ChatStream } = await importSrc('ui/chat_stream.js'), { _resendWaitErr } = await importSrc('ui/ble_helpers.js');
      const b = mk(), s = Object.create(ChatStream.prototype); let err = null, fired = false;
      Object.assign(s, { msgId: 'm3', deviceId: MAC, _dn: NX, type: 'chat', aborted: false, reject: (e) => { if (!err) err = e; }, globalTimeout: setTimeout(() => { fired = true; }, 60) });
      b.ackSystem.outgoingStreams.set('m3', s);
      b._linkLost(NX, 'sin_respuesta');
      await new Promise((res) => setTimeout(res, 120));
      ok('u3_pausa_rechaza_como_espera_no_abortado', !!err && err.code === 'DORMIDO' && _resendWaitErr(err) === true, String(err && err.message));
      ok('u3_pausa_no_cuenta_al_timeout_global', s.aborted === true && fired === false); }
    // d5 + u6: señales de vida del par quitan la espera «dormido» y dan la vuelta al momento; el anuncio CONTINUO del dormido no
    // (su nativo anuncia aunque la app duerma: si no, volvía la radiollamada); que REAPAREZCA tras > 30 s, sí
    { const vida = (senal, prep) => { const b = mk(), rs = []; b._resendPendingMessages = (k) => rs.push(k); b._linkLost(NX, 'medio_muerto');
        if (prep) prep(b._resendBackoff.get(NX)); const q = b._dormidoVida(senal === 'bt' ? '*' : NX, senal); const bo = b._resendBackoff.get(NX); if (bo && bo.timer) clearTimeout(bo.timer); return { q, bo, rs }; };
      const pr = vida('peer_ready'), bt = vida('bt'), advC = vida('adv'), advR = vida('adv', (bo) => { bo.advAt = Date.now() - 31000; });
      ok('d5_peer_ready_quita_espera_y_reintenta', pr.q === 1 && !pr.bo && pr.rs[0] === NX, js(pr));
      ok('u6_bt_encendido_quita_pausa_y_queda_prueba', bt.q === 1 && !!bt.bo && bt.bo.n === 1 && bt.bo.dormido === true && bt.bo.until === 0 && bt.rs[0] === NX, js(bt)); // CAMBIOS 3
      ok('d5_anuncio_continuo_no_es_vida', advC.q === 0 && !!advC.bo && advC.rs.length === 0);
      ok('d5_anuncio_que_reaparece_quita_pausa_y_queda_prueba', advR.q === 1 && !!advR.bo && advR.bo.n === 1 && advR.bo.dormido === true && advR.bo.until === 0 && advR.rs[0] === NX); // CAMBIOS 3
      // u6 de verdad: _onBtState con «encendido» quita la espera
      const { BLE_CONNECTION_METHODS } = await importSrc('ui/ble_connections.js');
      const c = Object.assign({}, BLE_LINK_VIEW_METHODS, BLE_CONNECTION_METHODS, { _resendBackoff: new Map([[NX, { n: 1, until: Date.now() + 60000, dormido: true }]]), _resendPendingMessages: noop, _btIsOff: () => true, _calRestartPending: noop, _flushAllPendingMessages: noop });
      c._onBtState({ enabled: true });
      const cb = c._resendBackoff.get(NX); ok('u6_onBtState_encendido_quita_pausa', !!cb && cb.dormido === true && cb.n === 1 && cb.until === 0, js(cb)); }
    // u4b (CONF d3): lo ya entregado (✓✓ que llegó por el puente) no se reenvía por Bluetooth; y con la pausa vigente el rescate directo
    // por Bluetooth de lo que salió por el puente espera a la prueba (no se le manda al dormido)
    { const { BLE_JUMP_METHODS } = await importSrc('ui/ble_jump_send.js');
      const corre = async (dormido, status) => {
        const sent = [], j = Object.assign({}, BLE_LINK_VIEW_METHODS, BLE_JUMP_METHODS, {
          _resendBackoff: new Map(dormido ? [[NX, { n: 1, until: Date.now() + 60000, dormido: true }]] : []), _roLoaded: true, _roLoadP: Promise.resolve(),
          _relayedOut: new Map([['r1', { nx: NX, ts: Date.now() }]]), _relayedOutSave: noop, _isMsgInFlight: () => false, _callRadioHold: () => false,
          ackSystem: { sendWithRetry: (d, t, id) => { sent.push(id); return Promise.resolve(); }, sendChunkedMessage: (d, t, m, id) => { sent.push(id); return Promise.resolve(); }, sendFile: () => Promise.resolve() } });
        window.vaultLoadMessages = () => Promise.resolve([{ msgId: 'r1', content: 'hola', status: status }]);
        j._resendRelayedDirect(NX, MAC);
        await new Promise((res) => setTimeout(res, 50));
        return sent.length;
      };
      const entregado = await corre(false, 'delivered'), pausa = await corre(true, 'sent'), libre = await corre(false, 'sent');
      ok('u4b_entregado_por_puente_no_se_reenvia_y_pausa_espera', entregado === 0 && pausa === 0 && libre === 1, 'entregado=' + entregado + ' pausa=' + pausa + ' contraprueba=' + libre); }
    // ---- CONDUCTA con la vuelta de pendientes DE VERDAD (CAMBIOS 8a43f10: freno por prefijo, relé/buzón no se frenan, prueba fallida se
    // rearma, u4/u5 sin regex, cadencia 15 → 120 s, ACK quita la pausa, cableado d5). Arnés como auditcaminos.js (resolvedor real).
    { const { bleStartup } = await importSrc('ui/ble_startup.js'), { BLE_LINK_METHODS } = await importSrc('ui/ble_links.js');
      const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js'), { esperaReenvio } = await importSrc('core/ruta/calendario.js');
      const RMAC = 'CC:CC:CC:CC:CC:09', NXR = 'nxrrrrrrrr';
      const mkR = (f) => {
        const b = Object.assign({}, BLE_LINK_METHODS);
        ['_resolveDeviceIdForNexoId', '_resolveFallback', '_rutaHechos', '_internetCuenta', '_netLlego', '_rutaElegir', '_rutaCamb'].forEach((k) => { b[k] = bleStartup[k]; });
        Object.assign(b, BLE_LINK_VIEW_METHODS, BLE_MESSAGE_METHODS, { _callRadioHold: () => false, _isMsgInFlight: () => false, _noteWakePending: noop, _outboxNote: noop, _noteRelayedOut: noop,
          _linkLostNote: new Map(), _linkCtx: () => '', _addCut: noop });
        b._deviceStates = new Map(); b._macToNexoId = new Map(); b._nexoIdToMac = new Map(); b._mtuByDevice = new Map(); b._bleDeadUntil = new Map(); b._lostPeers = new Set();
        b.connectedDevices = new Map(); b.foundDevices = new Map(); b._macOfOther = () => false;
        if (f.ble) { b._deviceStates.set(MAC, { state: 'ready_to_chat', since: Date.now() - 5000 }); b._macToNexoId.set(MAC, NX); b._mtuByDevice.set(MAC, 517); }
        b._getDeviceState = (d) => b._deviceStates.get(d) || b._deviceStates.get(String(d).toLowerCase().replace(/[:-]/g, '')) || {};
        b.lan = { canReach: () => false }; b.net = { canReach: () => false, online: () => true, gwOnly: () => false, mailboxOk: () => false };
        b.calidad = { malo: () => false }; b.linkOf = () => 'none'; b._markPeerLost = noop;
        b.relay = f.rele ? { relayHop: () => ({ deviceId: RMAC, via: NXR }), discover: noop, onLinkChange: noop } : null;
        b.sent = [];
        const res = () => f.okSend ? Promise.resolve() : Promise.reject(Object.assign(new Error('ACK timeout 5/5'), { code: 'ACK_TIMEOUT' }));
        b.ackSystem = { outgoingStreams: new Map(), relink: noop, isDone: () => false, _dispatchStatus: noop, _resolveNexoId: () => NX,
          sendWithRetry: (d, t, id) => { b.sent.push(id + '@' + d); return res(); }, sendChunkedMessage: (d, t, m, id) => { b.sent.push(id + '@' + d); return res(); } };
        b._resendBackoff = new Map(); b._resendRun = new Map();
        return b;
      };
      const msg = (id, txt) => ({ msgId: id, id: id, content: txt, text: txt, sender: 'me', status: 'pending', timestamp: Date.now() });
      const espera = async (b) => { for (let i = 0; i < 200 && b._resendRun.has(NX); i++) await new Promise((r) => setTimeout(r, 5)); await new Promise((r) => setTimeout(r, 10)); };
      const limpia = (b) => { const bo = b._resendBackoff.get(NX); if (bo && bo.timer) clearTimeout(bo.timer); };
      // C1: dormido con su Bluetooth AÚN listo → la vuelta no le manda nada (antes cam 'ble' ≠ 'ble:<mac>' = «camino nuevo» y salía)
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('c1', 'hola')]);
        const b = mkR({ ble: true }); b._dormidoPausa(NX); const bo = b._resendBackoff.get(NX);
        b._resendPendingMessages(NX); await espera(b); limpia(b);
        ok('c1_dormido_con_enlace_listo_no_se_le_manda', b.sent.length === 0 && /^ble:/.test(bo.cam), 'enviados ' + b.sent.join() + ' cam ' + bo.cam); }
      // C2 + u4: sin enlace directo, por el RELÉ sale ya (no se frena otro camino); su ✓ (del puente) no quita la pausa directa
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('c2', 'hola')]);
        const b = mkR({ rele: true, okSend: true }); b._dormidoPausa(NX);
        b._resendPendingMessages(NX); await espera(b); const bo = b._resendBackoff.get(NX); limpia(b);
        ok('c2_rele_no_se_frena', b.sent.some((x) => x.endsWith('@' + RMAC)), 'enviados ' + b.sent.join());
        ok('u4_ok_por_rele_no_quita_pausa_directa', !!bo && bo.dormido === true, js(bo && { n: bo.n, dormido: bo.dormido })); }
      // C3 + cadencia: la prueba (vencida la espera) no confirma → n sube, la siguiente se ARMA sola (sin red ni avisos) y dentro de 15 → 120 s
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('c3', 'hola')]);
        const b = mkR({ ble: true }); b._resendBackoff.set(NX, { n: 1, until: Date.now() - 1, timer: null, cam: 'ble:' + MAC.toLowerCase().replace(/:/g, ''), dormido: true });
        b._resendPendingMessages(NX); await espera(b); const bo = b._resendBackoff.get(NX), arm = !!(bo && bo.timer), falta = bo ? bo.until - Date.now() : -1; limpia(b);
        ok('c3_prueba_fallida_rearma_sola', b.sent.length === 1 && !!bo && bo.n === 2 && bo.dormido === true && arm && falta > 0 && falta <= 120000, 'enviados ' + b.sent.join() + ' bo ' + js(bo && { n: bo.n, arm, falta }));
        const cad = [1, 2, 3, 4, 5, 6, 7].map((n) => esperaReenvio(n, 0.5));
        ok('cadencia_15_a_120_s', cad[0] >= 10000 && cad[0] <= 20000 && cad.every((v, i) => i === 0 || v >= cad[i - 1]) && Math.max(...cad) <= 120000 && cad[6] >= 100000, cad.join()); }
      // deb6ecb a: tras quitar la pausa por anuncio que reaparece, la prueba que FALLA se rearma sola (sigue «dormido» hasta su ✓)
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('c4', 'hola')]);
        const b = mkR({ ble: true }); b._dormidoPausa(NX); b._resendBackoff.get(NX).advAt = Date.now() - 31000; limpia(b);
        b._resendPendingMessages = BLE_MESSAGE_METHODS._resendPendingMessages; b._dormidoVida(NX, 'adv'); await espera(b);
        const bo = b._resendBackoff.get(NX), arm = !!(bo && bo.timer); limpia(b);
        ok('c4_anuncio_y_prueba_fallida_se_rearma', b.sent.length === 1 && !!bo && bo.n === 2 && bo.dormido === true && arm, 'enviados ' + b.sent.join() + ' ' + js(bo && { n: bo.n, arm })); }
      // FOCO 10 (deb6ecb c): dormido y el RELÉ saturado («rate-limited»): el mensaje no se pierde ni pasa a ✗, la vuelta se rearma y
      // n queda con tope tras muchas vueltas fallidas
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('c5', 'hola')]);
        const st = []; window.vaultUpdateMessageStatus = (nx, id, s) => { st.push(id + ':' + s); return Promise.resolve(); };
        const b = mkR({ rele: true }); b.ackSystem.sendWithRetry = (d, t, id) => { b.sent.push(id + '@' + d); return Promise.reject(Object.assign(new Error('NET rate-limited, slow down'), { code: 'NET_REJECTED' })); };
        b._dormidoPausa(NX); b._resendPendingMessages(NX); await espera(b);
        let bo = b._resendBackoff.get(NX); const arm = !!(bo && bo.timer); limpia(b);
        for (let i = 0; i < 12; i++) { bo = b._resendBackoff.get(NX); bo.until = Date.now() - 1; bo.cam = 'ble'; b._resendPendingMessages(NX); await espera(b); limpia(b); }
        bo = b._resendBackoff.get(NX); delete window.vaultUpdateMessageStatus;
        ok('c5_rele_saturado_dormido_no_pierde_y_rearma', b.sent.some((x) => x.endsWith('@' + RMAC)) && !st.some((x) => /failed/.test(x)) && arm && !!bo && bo.dormido === true, 'enviados ' + b.sent.length + ' estados ' + st.join() + ' arm ' + arm);
        ok('c5_n_con_tope', !!bo && bo.n <= 8 && bo.until - Date.now() <= 120000, js(bo && { n: bo.n })); }
      // F-18 (diag. 3598: «reenvio_sin_fin … 0 sin confirmar, 3 vueltas»): dormido y SIN nada pendiente, la vuelta no se repite sola cada 2 min
      // para siempre ni cuenta como fallo; con pendientes que no confirman, el síntoma sale una sola vez por racha y con cuántos faltan
      { const sint = [], de = window.dispatchEvent; window.dispatchEvent = (e) => { if (e && e.type === 'nexo:diag:symptom' && e.detail.kind === 'reenvio_sin_fin') sint.push(e.detail.info); return true; };
        const vueltas = async (b, n) => { let arm = 0; for (let i = 0; i < n; i++) { const bo = b._resendBackoff.get(NX); if (bo) bo.until = Date.now() - 1; b._resendPendingMessages(NX); await espera(b); const d = b._resendBackoff.get(NX); if (d && d.timer) { arm++; clearTimeout(d.timer); d.timer = null; } } return arm; };
        window.vaultGetPendingMessages = () => Promise.resolve([]);
        const b = mkR({ ble: true }); b._dormidoPausa(NX); limpia(b); b._resendBackoff.get(NX).timer = null;
        const arm = await vueltas(b, 5), bo = b._resendBackoff.get(NX);
        ok('f18_sin_pendientes_no_se_rearma_ni_cuenta', arm === 0 && sint.length === 0 && !!bo && bo.dormido === true && bo.n === 1, js({ arm, sint, n: bo && bo.n, d: bo && bo.dormido }));
        window.vaultGetPendingMessages = () => Promise.resolve([msg('f18', 'hola')]);
        const arm2 = await vueltas(b, 6);
        ok('f18_con_pendientes_un_solo_sintoma', arm2 === 6 && sint.length === 1 && / 1 sin confirmar/.test(sint[0]), js({ arm2, sint }));
        // la pausa rechaza (DORMIDO) con n ya en 3: no es otra vuelta fallida, el síntoma no se repite
        sint.length = 0; const c = mkR({ ble: true }); c.ackSystem.sendWithRetry = () => Promise.reject(Object.assign(new Error('ACK timeout: dormido'), { code: 'DORMIDO' }));
        c._resendBackoff.set(NX, { n: 3, until: 0, timer: null, cam: 'ble', dormido: true }); await vueltas(c, 3);
        ok('f18_pausa_no_repite_sintoma', sint.length === 0, js(sint)); window.dispatchEvent = de; }
      // u5: con cola acumulada, la vuelta tras la pausa manda UNA prueba y es el texto más viejo sin adjunto (F-11b2: no lo más corto)
      { const t0 = Date.now(), at = (m, d, x) => Object.assign(m, { timestamp: t0 - d }, x || {});
        window.vaultGetPendingMessages = () => Promise.resolve([at(msg('corto', 'hola'), 1000), at(msg('adjunto', 'foto'), 9000, { attachmentType: 'image' }), at(msg('viejo', 'x'.repeat(600)), 5000), at(msg('medio', 'y'.repeat(120)), 3000)]);
        const b = mkR({ ble: true }); b._resendBackoff.set(NX, { n: 1, until: Date.now() - 1, timer: null, cam: 'ble', dormido: true });
        b._resendPendingMessages(NX); await espera(b); limpia(b);
        ok('u5_cola_una_prueba_la_mas_vieja', b.sent.length === 1 && b.sent[0].startsWith('viejo@'), 'enviados ' + b.sent.join()); }
      // u9 (z1): dormido → señal de vida → sale UNA vez con el MISMO msgId (dos avisos seguidos no duplican); y si la copia que iba en
      // vuelo sí llegó (su ✓✓ tardío, isDone) no se reenvía
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('m9', 'hola')]);
        const b = mkR({ ble: true, okSend: true }); b._dormidoPausa(NX); limpia(b);
        b._resendPendingMessages(NX); await espera(b); const antes = b.sent.length;
        b._dormidoVida(NX, 'peer_ready'); b._resendPendingMessages(NX); await espera(b); limpia(b);
        const b2 = mkR({ ble: true, okSend: true }); b2.ackSystem.isDone = (id) => id === 'm9'; b2._dormidoPausa(NX); limpia(b2);
        b2._dormidoVida(NX, 'peer_ready'); await espera(b2); b2._resendPendingMessages(NX); await espera(b2); limpia(b2);
        ok('u9_tras_vida_sale_una_vez_mismo_id', antes === 0 && b.sent.length === 1 && b.sent[0] === 'm9@' + MAC && b2.sent.length === 0, js({ antes, s: b.sent, s2: b2.sent })); }
      // u10 (z2): con internet listo el dormido del Bluetooth no lo frena: sale ya por internet (no espera al BT)
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('m10', 'hola')]);
        const b = mkR({ ble: true }); b.net.canReach = () => true; b._deviceStates.set('net:' + NX, { state: 'ready_to_chat', since: Date.now(), net: true }); b._dormidoPausa(NX);
        b._resendPendingMessages(NX); await espera(b); limpia(b);
        ok('u10_internet_no_espera_al_bluetooth', b.sent.length === 1 && !b.sent[0].endsWith('@' + MAC), 'enviados ' + b.sent.join()); }
      // u11 (z4): app muerta en la pausa → al arrancar (sin estado en memoria) lo ⏳ del disco se reenvía; z1: DORMIDO no es ✗ ni cuenta
      // como intento (la espera de la pausa queda como estaba, sin subir n)
      { window.vaultGetPendingMessages = () => Promise.resolve([msg('m11', 'hola')]);
        const b = mkR({ ble: true, okSend: true }); b._avisar = function(k) { return this._resendPendingMessages(k); }; b._avisar(NX, 'arranque'); await espera(b); limpia(b);
        const fails = []; window.NEXO_updateMessageStatus = (id, s) => { if (s === 'failed') fails.push(id); };
        const c = mkR({ ble: true }); c.ackSystem.sendWithRetry = (d, t, id) => { c.sent.push(id + '@' + d); return Promise.reject(Object.assign(new Error('ACK timeout: ' + NX + ' dormido (Bluetooth en pausa hasta la prueba)'), { code: 'DORMIDO' })); };
        c._resendBackoff.set(NX, { n: 1, until: Date.now() - 1, timer: null, cam: 'ble', dormido: true });
        c._resendPendingMessages(NX); await espera(c); const cb = c._resendBackoff.get(NX); limpia(c); delete window.NEXO_updateMessageStatus;
        ok('u11_arranque_reenvia_lo_pendiente', b.sent.length === 1 && b.sent[0].startsWith('m11@'), 'enviados ' + b.sent.join());
        ok('z1_dormido_no_es_fallo_ni_intento', c.sent.length === 1 && fails.length === 0 && !!cb && cb.dormido === true && cb.n === 1, js({ s: c.sent, fails, cb: cb && { n: cb.n, d: cb.dormido } })); }
      // ACK firmado aceptado del contacto (_applyAck) quita la pausa «dormido»
      { const ack = Object.create(BleAckSystem.prototype), bm = new Map([[NX, { n: 2, until: Date.now() + 60000, timer: null, dormido: true }]]);
        Object.assign(ack, { ble: { _resendBackoff: bm, _avisar: noop, _resendPendingMessages: noop }, pendingAcks: new Map(), receivedAcks: new Set(), maxReceivedAcks: 100, _dispatchStatus: noop });
        try { ack._applyAck({ type: 'ack', from: NX }, 'mack'); } catch (e) {}
        ok('ack_del_contacto_quita_pausa', !bm.has(NX)); }
      // cableado d5 DE VERDAD: Peer ready (_notifyPeerReady) y el anuncio de un contacto (onDeviceFound) llaman a la señal de vida
      { const U = () => { const P = new Proxy(function() {}, { get: (t, k) => (k === 'then' ? undefined : k === Symbol.toPrimitive ? () => '' : P), apply: () => P }); return P; };
        const spy = [], base = (extra) => new Proxy(Object.assign({ _dormidoVida: (nx, s) => { spy.push(nx + ':' + s); return 0; } }, extra), { get: (t, k) => (k in t ? t[k] : U()) });
        try { bleStartup._notifyPeerReady.call(base({}), MAC, NX); } catch (e) {}
        const { BLE_CONN_SCAN } = await importSrc('ui/ble_conn_scan.js');
        window.vaultLoadContacts = () => [{ nexoId: NX }];
        try { BLE_CONN_SCAN.onDeviceFound.call(base({}), { id: MAC, name: 'x', rssi: -50, nexoId: NX.toUpperCase() }); } catch (e) {}
        ok('d5_cableado_peer_ready_y_anuncio', spy.includes(NX + ':peer_ready') && spy.includes(NX + ':adv'), spy.join()); }
    }
  } catch (e) { fallos.push('error ' + (e && e.stack)); }
  console.log = olog; console.warn = owarn;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('ZDORMIDO ' + js(r));
  process.exit(fallos.length ? 1 : 0);
})();
