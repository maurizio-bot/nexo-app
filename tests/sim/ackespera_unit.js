// 15-12 (rojo btcopias rev/e171d00 y NEXOCHAT 1 de 4 bajo carga) — prueba de UNIDAD de la espera del acuse por Bluetooth (src/ui/ble_ack.js):
// enlace lento (MTU 23): la 1.ª copia de un texto tarda en salir (el nativo dice «already-queued» con los trozos que le quedan) y, cuando
// termina, el acuse aún cruza la cola del otro ~1,5 s. Antes, la espera volvía a 1 s y salía OTRA copia entera justo antes del acuse
// (tapaba los acuses siguientes). Ahora: (1) cada espera tras «already-queued» dobla la anterior (RFC 6298 §5.5) → una sola copia;
// (2) al llegar el acuse se pide al nativo soltar las copias aún sin empezar (dropQueuedText).
// Uso: node ackespera_unit.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }

(async () => {
  const M = await importSrc('ui/ble_ack.js');
  const r = { prueba: 'ackespera_unit', build: path.basename(buildDir) };
  // Reloj falso: el texto sale entero a los 4,0 s (≈60 trozos) y el acuse vuelve 1,5 s después (detrás de la cola del otro)
  let now = 0; const timers = [];
  const realNow = Date.now, realST = global.setTimeout, realCT = global.clearTimeout;
  Date.now = () => now;
  global.setTimeout = (fn, ms) => { const t = { at: now + (ms || 0), fn, off: false }; timers.push(t); return t; };
  global.clearTimeout = (t) => { if (t) t.off = true; };
  const flush = async () => { for (let i = 0; i < 5; i++) await Promise.resolve(); };
  const OUT_AT = 4000, ACK_AT = OUT_AT + 1500;
  let copias = 0, soltadas = 0;
  const ble = {
    _sendMessageNative() {
      if (now < OUT_AT && copias > 0) { const left = Math.ceil((OUT_AT - now) / 60); return Promise.resolve({ sent: true, mode: 'already-queued', left, hasta: left }); }
      copias++; return Promise.resolve({ sent: true, mode: 'queued' });
    },
    _dropQueuedText() { soltadas++; return Promise.resolve(1); },
  };
  const sys = new M.BleAckSystem(ble);
  sys._dispatchStatus = () => {}; sys._resolveNexoId = () => 'nxbbbbbbb2'; sys._contactOf = () => ({ id: 'nxbbbbbbb2', proto: 1, publicKey: 'k1' });
  const dev = 'BB:BB:BB:BB:BB:02', mid = 'msg1test';
  const entry = { msgId: mid, deviceId: dev, content: '{"v":1,"type":"chat","msgId":"msg1test"}', retries: 0, quiet: true, resolve() { r.entregado = true; }, reject() {}, timer: null, sentAt: 0, t0: 0, seal: 0, outMs: 0 };
  sys.pendingAcks.set(mid, entry);
  sys._doSend(entry); await flush();
  let acked = false;
  while (now < 30000 && !acked) {
    const due = timers.filter((t) => !t.off).sort((a, b) => a.at - b.at)[0];
    const next = due ? Math.min(due.at, ACK_AT) : ACK_AT;
    if (!acked && next >= ACK_AT && now < ACK_AT) {
      now = ACK_AT; acked = true;
      try { sys.processIncomingAck(JSON.stringify({ v: 1, type: 'ack', msgId: mid, from: 'nxbbbbbbb2', ts: 1 }), dev); } catch (e) { r.error = String(e && e.message); }
      if (sys.pendingAcks.has(mid)) { const e = sys.pendingAcks.get(mid); realCT(e.timer); clearTimeout(e.timer); sys.pendingAcks.delete(mid); r.ack_a_mano = true; }
      await flush(); break;
    }
    if (!due) break;
    now = due.at; due.off = true; due.fn(); await flush();
  }
  Date.now = realNow; global.setTimeout = realST; global.clearTimeout = realCT;
  r.copias = copias;
  r.una_sola_copia = copias === 1;
  r.soltadas = soltadas;
  r.acuse_suelta_copias = soltadas === 1 && !r.ack_a_mano;
  const espera = (ms) => new Promise((res) => setTimeout(res, ms));
  const nuevo = (contacto, drops) => {
    const s = new M.BleAckSystem({ _sendMessageNative: () => Promise.resolve({ sent: true, mode: 'queued' }), _dropQueuedText: (d, m) => { drops.push([d, m]); return Promise.resolve(1); } });
    s._dispatchStatus = () => {}; s._resolveNexoId = () => 'nxbbbbbbb2'; s._contactOf = () => contacto; s._whenMyNx = () => Promise.resolve('nxaaaaaaa1');
    return s;
  };
  const pend = (s, m, retries) => { const e = { msgId: m, deviceId: dev, content: '{}', retries, quiet: true, resolve() {}, reject() {}, timer: null, sentAt: Date.now() - 20000, t0: Date.now() - 20000, firstOut: Date.now() - 20000, seal: 0, outMs: 0 }; s.pendingAcks.set(m, e); return e; };
  const rtt = (s) => (s._btRtt ? s._btRtt.get('bbbbbbbbbb02') || s._btRtt.get(dev) : undefined);
  // 20-12 (rojo común #91/#95/#96): pasado el corte del protocolo 1 (E1_CUTOFF_MS, 18-12) un acuse SIN firma de un contacto con clave se
  // ignora (SEG-4, ble_ack.js processIncomingAck): estas partes corren con el reloj real, así que usan un contacto de protocolo 2 y acuses
  // firmados como los de verdad (antes un contacto 'proto: 1' de prueba: el rojo llegó con la fecha, no con un cambio de código)
  if (!window.crypto || !window.crypto.subtle) Object.defineProperty(window, 'crypto', { value: require('crypto').webcrypto, configurable: true });
  const E = await importSrc('vault/e2e_crypto.js');
  await E.initE2E(); for (let i = 0; i < 50 && !E.e2eMyPublicKey(); i++) await espera(20);
  const PUB = E.e2eMyPublicKey(), C2 = { id: 'nxbbbbbbb2', name: 'B', proto: 2, publicKey: PUB };
  const ackF = async (m) => JSON.stringify({ v: 1, type: 'ack', msgId: m, from: 'nxbbbbbbb2', ts: 1, a: await E.e2eAckTag(PUB, 'ack|' + m + '|nxbbbbbbb2|nxaaaaaaa1') });
  // y2 (Karn, RFC 6298 §3): de un texto con 2 copias no se aprende lo que tarda el acuse; de uno con una sola copia, sí
  { const d = [], s = nuevo(C2, d); pend(s, 'msgK1', 1);
    s.processIncomingAck(await ackF('msgK1'), dev); await espera(100);
    r.karn_reintentado_no_aprende = rtt(s) === undefined && !s.pendingAcks.has('msgK1');
    pend(s, 'msgK2', 0); s.processIncomingAck(await ackF('msgK2'), dev); await espera(100);
    r.karn_una_copia_aprende = rtt(s) > 15000; }
  // y2a (validador): tampoco aprende de un texto que esperó a que saliera la copia anterior (qWaits, una sola copia pero con la cola)
  { const d = [], s = nuevo(C2, d); const e = pend(s, 'msgQ1', 0); e.qWaits = 2;
    s.processIncomingAck(await ackF('msgQ1'), dev); await espera(100);
    r.karn_espera_no_aprende = rtt(s) === undefined && !s.pendingAcks.has('msgQ1'); }
  // y2b (validador, RFC 6298 §5.7): el margen doblado queda POR ENLACE: el texto siguiente empieza donde quedó el anterior; una muestra
  // limpia (una copia, sin esperas) lo borra
  r.enlace_guarda_margen = sys._btQLvl(dev) >= 1;
  { const s = new M.BleAckSystem({ _sendMessageNative: () => Promise.resolve({ sent: true, mode: 'already-queued', left: 0, hasta: 0 }), _dropQueuedText: () => Promise.resolve(1) });
    s._dispatchStatus = () => {}; s._resolveNexoId = () => 'nxbbbbbbb2'; s._contactOf = () => C2; s._whenMyNx = () => Promise.resolve('nxaaaaaaa1');
    s._btQLvl(dev, 2); const e = pend(s, 'msgL1', 1); s._doSend(e); await espera(20);
    r.segundo_texto_qlvl = e.qLvl; r.segundo_empieza_doblado = e.qLvl === 3; clearTimeout(e.timer); s.pendingAcks.delete('msgL1');
    pend(s, 'msgL2', 0); s.processIncomingAck(await ackF('msgL2'), dev); await espera(100);
    r.limpio_vuelve_al_medido = s._btQLvl(dev) === 0; }
  // y1: con protocolo 2, el acuse de firma FALSA no suelta copias (y el texto sigue esperando); el bien firmado sí, con su enlace y su id
  try {
    if (!window.crypto || !window.crypto.subtle) Object.defineProperty(window, 'crypto', { value: require('crypto').webcrypto, configurable: true });
    const E = await importSrc('vault/e2e_crypto.js');
    await E.initE2E(); for (let i = 0; i < 50 && !E.e2eMyPublicKey(); i++) await espera(20);
    const pub = E.e2eMyPublicKey(), d = [], s = nuevo({ id: 'nxbbbbbbb2', name: 'B', proto: 2, publicKey: pub }, d);
    pend(s, 'msgY1', 1);
    s.processIncomingAck(JSON.stringify({ v: 1, type: 'ack', msgId: 'msgY1', from: 'nxbbbbbbb2', ts: 1, a: 'AAAAAAAAAAAAAAAA' }), dev); await espera(100);
    r.y1_falsa_no_suelta = !!pub && d.length === 0 && s.pendingAcks.has('msgY1');
    const a = await E.e2eAckTag(pub, 'ack|msgY1|nxbbbbbbb2|nxaaaaaaa1');
    s.processIncomingAck(JSON.stringify({ v: 1, type: 'ack', msgId: 'msgY1', from: 'nxbbbbbbb2', ts: 1, a }), dev); await espera(100);
    r.y1_valida_suelta = !!a && d.length === 1 && d[0][0] === dev && d[0][1] === 'msgY1' && !s.pendingAcks.has('msgY1');
  } catch (e) { r.y1_error = String(e && e.message).slice(0, 200); }
  r.ok = r.una_sola_copia && r.acuse_suelta_copias && r.karn_reintentado_no_aprende && r.karn_una_copia_aprende && r.karn_espera_no_aprende && r.enlace_guarda_margen && r.segundo_empieza_doblado && r.limpio_vuelve_al_medido && r.y1_falsa_no_suelta && r.y1_valida_suelta;
  r.resultado = r.ok ? 'OK' : 'FALLO';
  console.log('ACKESPERA ' + JSON.stringify(r));
  process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.log('ACKESPERA ' + JSON.stringify({ prueba: 'ackespera_unit', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
