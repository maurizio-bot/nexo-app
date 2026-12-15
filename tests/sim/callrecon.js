// Llamadas por INTERNET + reconexión (#dueño 31-10). Prueba de UNIDAD de calls.js con un `ble` de prueba:
//  - El enlace de una llamada puede ser Wi-Fi (lan:), Bluetooth o INTERNET (net:); el vídeo va por Wi-Fi o internet
//    (por Bluetooth solo voz). Sin ningún camino, no se puede llamar.
//  - En una llamada activa: si deja de llegar voz, a los pocos segundos entra en «Reconectando…» (estado reconnecting)
//    y, si no se restablece dentro del margen, se corta con motivo 'lost' (la pantalla, en calls_ui, ofrece «Volver a
//    llamar» 5 s y vuelve al chat; eso se prueba en el navegador).
// Los tiempos se aceleran con window.NEXO_CALL_WEAK_MS / NEXO_CALL_RECONNECT_MS. Uso: node callrecon.js
'use strict';
const { webcrypto } = require('crypto');
if (!global.crypto) global.crypto = webcrypto;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let events = [];
global.window = { dispatchEvent(ev) { if (ev && ev.type === 'nexo:call') events.push(ev.detail); return true; }, NEXO_CALL_WEAK_MS: 500, NEXO_CALL_RECONNECT_MS: 2500, NEXO_CALL_RING_MS: 60000, NEXO_CALL_NOREACH_MS: 600 };
global.CustomEvent = class { constructor(n, i) { this.type = n; this.detail = i && i.detail; } };

// `ble` de prueba con enlaces conmutables (bt / wifi / net)
function makeBle(nx, caps) {
  return {
    localNexoId: 'nxself00001',
    _quietOut: new Set(), _callOut: new Set(),
    _bleReadyFor() { return caps.bt ? ('BT:' + nx) : null; },
    lan: { quality() { return { up: !!caps.wifi }; }, canReach() { return !!caps.wifi; } },
    net: { canReach() { return !!caps.net; }, mailboxOk() { return false; }, via() { return caps.tor ? 'tor' : 'relés'; }, tor: { ready: !!caps.torReady }, peers: new Map(caps.torUp ? [[nx, { torUp: true }]] : []) },
    sent: [],
    sendChatMessage(to, str) { try { this.sent.push(JSON.parse(str)); } catch (e) {} return Promise.resolve(); },
    _sendMessageNative() { return Promise.resolve(); },
  };
}
function mockMedia() { return { start() { return Promise.resolve({ codec: 'opus', mic: true }); }, stop() {}, mute() {} }; }

(async () => {
  const r = { prueba: 'callrecon' };
  const { createCalls } = await import('../../src/ui/calls.js');
  const NX = 'nxb0000002';

  // 1) Transporte: internet (net:) permitido para llamar Y para vídeo
  let calls = createCalls(makeBle(NX, { net: true }), mockMedia);
  r.net_link = calls._link(NX) === 'net:' + NX;
  r.net_canCall = calls.canCall(NX) === true;
  r.net_canVideo = calls.canVideo(NX) === true;

  // 2) Wi-Fi gana al resto; Bluetooth solo voz (no vídeo); sin nada, no se puede
  calls = createCalls(makeBle(NX, { wifi: true, net: true }), mockMedia);
  r.wifi_pref = calls._link(NX) === 'lan:' + NX && calls.canVideo(NX) === true;
  calls = createCalls(makeBle(NX, { bt: true }), mockMedia);
  r.bt_voz = calls._link(NX) === 'BT:' + NX && calls.canCall(NX) === true && calls.canVideo(NX) === false;
  calls = createCalls(makeBle(NX, {}), mockMedia);
  r.nada_no_llama = calls._link(NX) === null && calls.canCall(NX) === false;

  // 2b) Diagnóstico (13-11, S24 APK 3033: videollamada por internet con «vídeo enviado 0» que el registro decía «por Bluetooth»):
  // el camino se nombra bien; por internet dice si va por relés (3055: vídeo en imágenes pequeñas) o por Tor directo, y cómo está Tor
  const said = (caps) => { const cc = createCalls(makeBle(NX, caps), mockMedia); const out = []; const ol = console.log; console.log = (x) => out.push(String(x)); try { cc._diag({ nx: NX, startedAt: Date.now(), video: true }); } finally { console.log = ol; } const m = out.join(' ').match(/, por (.*)$/); return m ? m[1] : null; };
  r.diag_net_reles = said({ net: true });
  r.diag_net_tor = said({ net: true, tor: true });
  r.diag_net_tor_arrancado = said({ net: true, torReady: true, torUp: true });
  r.diag_net_tor_apagado = (() => { const cc = createCalls(Object.assign(makeBle(NX, { net: true }), {}), mockMedia); cc.ble.net.torState = () => 'APAGADO en Ajustes'; const out = []; const ol = console.log; console.log = (x) => out.push(String(x)); try { cc._diag({ nx: NX, startedAt: Date.now(), video: true }); } finally { console.log = ol; } const m = out.join(' ').match(/, por (.*)$/); return m ? m[1] : null; })();
  r.diag_bt = said({ bt: true });
  r.diag_wifi = said({ wifi: true });
  r.diag_ok = r.diag_net_reles === 'internet (relés: vídeo en imágenes pequeñas; Tor sin arrancar)' && r.diag_net_tor === 'internet (Tor directo)' &&
    r.diag_net_tor_arrancado === 'internet (relés: vídeo en imágenes pequeñas; Tor listo, enlace con él abierto sin confirmar)' && r.diag_bt === 'Bluetooth' && r.diag_wifi === 'Wi-Fi' &&
    r.diag_net_tor_apagado === 'internet (relés: vídeo en imágenes pequeñas; Tor APAGADO en Ajustes)';

  // 3) Reconexión: una llamada activa que deja de recibir → «Reconectando…» → se corta con 'lost'
  calls = createCalls(makeBle(NX, { net: true }), mockMedia);
  events = [];
  calls.call = { id: 'cl1', nx: NX, dir: 'out', state: 'calling', key: 'k', createdAt: Date.now(), sendSeq: 0, vSeq: 0, lastRx: 0, video: false };
  calls._begin(); // pasa a activa y arranca el vigilante (no alimentamos voz entrante)
  await sleep(1300); // > WEAK(500): debe estar reconectando
  r.reconnecting = !!(calls.call && calls.call.reconnecting) && events.some((e) => e && e.reconnecting === true);
  await sleep(2200); // total > RECONNECT(2500): se corta
  const fin = events.filter((e) => e && e.state === 'ended').pop();
  r.corta_lost = !!fin && fin.reason === 'lost';
  r.llamada_cerrada = calls.call === null;

  // P1·F1a (CAMBIOS revisora 08:23): por la ruta real de la respuesta, el llamante ve los códecs del que contesta aunque traigan dígitos
  // («opus2»); antes /^[a-z,]/ los tiraba y RED y el eco iban en un solo sentido. Basura sigue fuera.
  calls = createCalls(makeBle(NX, { net: true }), mockMedia);
  calls.call = { id: 'cl8', nx: NX, dir: 'out', state: 'calling', key: 'k', createdAt: Date.now(), sendSeq: 0, vSeq: 0, lastRx: 0, video: false };
  calls.onSignal(NX, { op: 'accept', id: 'cl8', co: 'opus2,opus,ulaw' });
  r.f1a_accept_opus2 = !!calls.call && calls.call.peerCodecs === 'opus2,opus,ulaw';
  if (calls.call) calls._finish('ended', false);
  calls = createCalls(makeBle(NX, { net: true }), mockMedia);
  calls.call = { id: 'cl7', nx: NX, dir: 'out', state: 'calling', key: 'k', createdAt: Date.now(), sendSeq: 0, vSeq: 0, lastRx: 0, video: false };
  calls.onSignal(NX, { op: 'accept', id: 'cl7', co: 'opus2;<x>' });
  r.f1a_accept_basura = !!calls.call && calls.call.peerCodecs !== 'opus2;<x>';
  if (calls.call) calls._finish('ended', false);

  // 4) P1·F1a (llamada ~300 ms): eco cifrado 'p'→'q' para medir el ida y vuelta de la voz, y bytes/s por camino en el diagnóstico.
  //    Dos Calls cableados entre sí por Wi-Fi (lan:) con la misma clave; el eco solo si el par anuncia opus2.
  {
    const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
    const mkPar = (coA, coB) => {
      const A = createCalls(makeBle(NX, { wifi: true }), mockMedia), B = createCalls(makeBle(NX, { wifi: true }), mockMedia);
      const base = (dir, co) => ({ id: 'cl9', nx: NX, dir, state: 'active', cryptoKey: key, startedAt: Date.now(), sendSeq: 0, vSeq: 0, lastRx: Date.now(), peerCodecs: co });
      A.call = base('out', coA); B.call = base('in', coB);
      const lleva = (de, a) => { de.ble._sendMessageNative = (link, str) => { setTimeout(() => a.onFrame(JSON.parse(str), 'lan:' + NX), 0); return Promise.resolve(); }; };
      lleva(A, B); lleva(B, A);
      return { A, B };
    };
    const par = mkPar('opus2,opus,ulaw', 'opus2,opus,ulaw');
    const log = [], ol = console.log; console.log = (x) => log.push(String(x));
    par.A._vpTick(par.A.call);
    await sleep(150);
    par.A._diag(par.A.call); // (el diagnóstico también manda su 'p': se espera su eco antes de medir)
    console.log = ol;
    await sleep(150);
    r.f1a_eco_rtt = typeof par.A.call.rttMs === 'number' && par.A.call.rttMs >= 0 && par.A.call.rttMs < 1000 && par.A.call.vpSent.size === 0;
    r.f1a_diag_bytes = log.some((l) => /, mandado .*lan \d+ B\/s/.test(l)) && log.some((l) => /ida y vuelta de la voz \d+ ms/.test(l));
    // un 'q' que no es respuesta a un 'p' mío (marca de tiempo que no mandé) no cambia el ida y vuelta (ni lo inventa)
    par.A.call.rttMs = null;
    const b8 = new Uint8Array(8); new DataView(b8.buffer).setFloat64(0, Date.now() - 5000);
    par.B._sendPacket(b8, 'q');
    await sleep(150);
    r.f1a_q_sin_pedir = par.A.call.rttMs === null;
    // un par sin opus2 (versión anterior): no se manda ningún 'p' (tiraría la clase que no conoce)
    const viejo = mkPar('opus,ulaw', 'opus,ulaw'); let enviados = 0;
    viejo.A.ble._sendMessageNative = () => { enviados++; return Promise.resolve(); };
    viejo.A._vpTick(viejo.A.call); await sleep(100);
    r.f1a_sin_opus2_no_manda_p = enviados === 0 && !viejo.A.call.vpSent;
  }

  // P2·F2 (timbre con acuse): el 'ring' del que recibe llega al que llama → «Sonando…»; 15 s (aquí 600 ms) sin ring → «No le llega»
  // (la llamada sigue); ring tarde lo quita; el ring solo cuenta del contacto llamado y de ESA llamada. El receptor manda ring con id y tr:1.
  {
    const mk = () => createCalls(makeBle(NX, { net: true }), mockMedia);
    let cc = mk(); events = [];
    await cc.start(NX);
    const id = cc.call.id;
    r.f2_inicial = cc.call.state === 'calling' && !cc.call.rang && !cc.call.noReach;
    cc.onSignal('nxc0000003', { op: 'ring', id, tr: 1 }); // otro contacto
    cc.onSignal(NX, { op: 'ring', id: 'otra', tr: 1 });   // otra llamada
    r.f2_ring_ajeno_ignorado = !!cc.call && cc.call.id === id && !cc.call.rang && !cc.call.peerTr;
    await sleep(900);
    r.f2_noreach = cc.call.noReach === true && !cc.call.rang && events.some((e) => e && e.noReach === true) && cc.call.state === 'calling';
    cc.onSignal(NX, { op: 'ring', id, tr: 1 });
    r.f2_ring_tarde = cc.call.rang === true && cc.call.noReach === false && cc.call.peerTr === true && events.some((e) => e && e.rang === true);
    cc._finish('ended', false);
    cc = mk(); await cc.start(NX); // ring sin tr (versión anterior): sonando, sin trickle
    cc.onSignal(NX, { op: 'ring', id: cc.call.id });
    r.f2_ring_sin_tr = cc.call.rang === true && !cc.call.peerTr && cc.p2p.opts.trickle(NX) === false;
    cc._finish('ended', false);
    cc = mk(); await cc.start(NX); await sleep(300); cc.onSignal(NX, { op: 'ring', id: cc.call.id, tr: 1 }); await sleep(600); // ring a tiempo: nunca noReach
    r.f2_ring_a_tiempo = cc.call.rang === true && !cc.call.noReach && cc.p2p.opts.trickle(NX) === true;
    cc._finish('ended', false);
    // el receptor responde ring con el id de la llamada y tr:1
    cc = mk(); events = [];
    cc.onSignal(NX, { op: 'offer', id: 'clrx1', ts: Date.now(), k: 'a'.repeat(64), co: 'opus' });
    const rg = cc.ble.sent.filter((o) => o.op === 'ring').pop();
    r.f2_receptor_ring = !!rg && rg.id === 'clrx1' && rg.tr === 1;
    cc._finish('missed', false);
  }

  const ok = r.net_link && r.net_canCall && r.net_canVideo && r.wifi_pref && r.bt_voz && r.nada_no_llama && r.diag_ok &&
    r.reconnecting && r.corta_lost && r.llamada_cerrada &&
    r.f1a_accept_opus2 && r.f1a_accept_basura && r.f1a_eco_rtt && r.f1a_diag_bytes && r.f1a_q_sin_pedir && r.f1a_sin_opus2_no_manda_p &&
    r.f2_inicial && r.f2_ring_ajeno_ignorado && r.f2_noreach && r.f2_ring_tarde && r.f2_ring_sin_tr && r.f2_ring_a_tiempo && r.f2_receptor_ring;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('CALLRECON ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('CALLRECON FALLO:', e && e.stack); process.exit(1); });
