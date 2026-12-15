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
  r.ok = r.una_sola_copia && r.acuse_suelta_copias;
  r.resultado = r.ok ? 'OK' : 'FALLO';
  console.log('ACKESPERA ' + JSON.stringify(r));
  process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.log('ACKESPERA ' + JSON.stringify({ prueba: 'ackespera_unit', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
