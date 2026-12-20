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
      const b = Object.assign({}, BLE_LINK_VIEW_METHODS, { _linkLostNote: new Map(), _linkCtx: () => '', _addCut: noop, _resendBackoff: new Map() });
      const ack = Object.create(BleAckSystem.prototype), st = [];
      Object.assign(ack, { ble: b, outgoingStreams: new Map(), _dispatchStatus: (id, s) => st.push(id + ':' + s), _resolveNexoId: () => NX });
      b.ackSystem = ack; b._st = st; return b;
    };
    // u1 + u2
    { const b = mk(), sBle = mkStream(MAC, 'm_ble'), sNet = mkStream('net:' + NX, 'm_net'), sLan = mkStream('lan:' + NX, 'm_lan');
      b.ackSystem.outgoingStreams.set('m_ble', sBle); b.ackSystem.outgoingStreams.set('m_net', sNet); b.ackSystem.outgoingStreams.set('m_lan', sLan);
      b._linkLost(NX, 'medio_muerto');
      const bo = b._resendBackoff.get(NX);
      ok('u1_dormido_para_flujo_bluetooth_a_pending', sBle.aborted === true && b._st.includes('m_ble:pending') && !b._st.some((x) => /failed/.test(x)), JSON.stringify(b._st));
      ok('u1_dormido_arma_espera_de_prueba', !!bo && bo.n >= 1 && bo.dormido === true && bo.until > Date.now() && bo.until - Date.now() <= 120000, JSON.stringify(bo));
      ok('u1_el_flujo_parado_avisa_como_espera', !!sBle.err && /ACK timeout/.test(sBle.err.message), String(sBle.err && sBle.err.message));
      ok('u2_otros_caminos_siguen', sNet.aborted === false && sLan.aborted === false); }
    // u7 (CONF d1): solo el veredicto nativo «nada se oye» pausa; un corte por otra razón (la app, cámara, identidad; app del par cerrada
    // con su nativo contestando) NO para el Bluetooth ni arma la espera
    { const b = mk(), s = mkStream(MAC, 'm7'); b.ackSystem.outgoingStreams.set('m7', s);
      for (const why of ['app', 'camara', 'identidad']) b._linkLost(NX, why);
      ok('u7_corte_que_no_es_dormido_no_pausa', s.aborted === false && !b._resendBackoff.get(NX), JSON.stringify(b._st)); }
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
      ok('ub_pista_no_rearranca_al_dormido', dorm === 0 && pista === 1, 'dormido=' + dorm + ' contraprueba=' + pista); }
    // u4: el ✓ del puente (relé) no borra la espera del camino directo (lectura del código de la vuelta)
    { const fs = require('fs'), path = require('path'), { buildDir } = require('./srcmod');
      const s = fs.readFileSync(path.join(buildDir, 'src/ui/ble_messages.js'), 'utf8').split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
      ok('u4_ok_por_rele_no_borra_espera_directa', /run\.relay\b/.test(s) && /if\s*\(\s*run\.relay\b/.test(s), 'falta run.relay en finish'); }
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
      ok('d5_peer_ready_quita_espera_y_reintenta', pr.q === 1 && !pr.bo && pr.rs[0] === NX, JSON.stringify(pr));
      ok('u6_bt_encendido_quita_espera_y_reintenta', bt.q === 1 && !bt.bo && bt.rs[0] === NX, JSON.stringify(bt));
      ok('d5_anuncio_continuo_no_es_vida', advC.q === 0 && !!advC.bo && advC.rs.length === 0);
      ok('d5_anuncio_que_reaparece_si', advR.q === 1 && !advR.bo && advR.rs[0] === NX);
      const fs = require('fs'), path = require('path'), { buildDir } = require('./srcmod'), rd = (f) => fs.readFileSync(path.join(buildDir, 'src/ui/' + f), 'utf8');
      ok('d5_cableado_peer_ready_adv_bt', /_dormidoVida\(.*'peer_ready'\)/.test(rd('ble_startup.js')) && /_dormidoVida\(nx, 'adv'\)/.test(rd('ble_conn_scan.js')) && /_dormidoVida\('\*', 'bt'\)/.test(rd('ble_connections.js')));
      // u6 de verdad: _onBtState con «encendido» quita la espera
      const { BLE_CONNECTION_METHODS } = await importSrc('ui/ble_connections.js');
      const c = Object.assign({}, BLE_LINK_VIEW_METHODS, BLE_CONNECTION_METHODS, { _resendBackoff: new Map([[NX, { n: 1, until: Date.now() + 60000, dormido: true }]]), _resendPendingMessages: noop, _btIsOff: () => true, _calRestartPending: noop, _flushAllPendingMessages: noop });
      c._onBtState({ enabled: true });
      ok('u6_onBtState_encendido_quita_espera', !c._resendBackoff.has(NX)); }
    // u5 (CONF d5): con cola acumulada, la vuelta tras la pausa es UNA prueba (lo más corto): la espera «dormido» deja n ≥ 1, que es lo
    // que hace prueba a la vuelta (3058) y la ordena por tamaño
    { const fs = require('fs'), path = require('path'), { buildDir } = require('./srcmod');
      const s = fs.readFileSync(path.join(buildDir, 'src/ui/ble_messages.js'), 'utf8');
      ok('u5_cola_una_prueba_lo_mas_corto', /var probe = !!\(bo && bo\.n >= 1\)/.test(s) && /if \(probe && pending\.length > 1\)[\s\S]{0,300}sort\(function\(a, b\) \{ return sizeOf\(a\) - sizeOf\(b\)/.test(s)); }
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
  } catch (e) { fallos.push('error ' + (e && e.stack)); }
  console.log = olog; console.warn = owarn;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('ZDORMIDO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
