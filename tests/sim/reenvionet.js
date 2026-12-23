// 3353 (dueño 27-11, diag. S24 23:33, build 3161; diseño docs/ENRUTADO_27-11.md §4): al volver a la app, 2 textos pendientes a un
// contacto que no confirma (4 trozos de 8000 c. cada uno) se republicaban por internet en cada vencimiento de ventana, 8 veces en 85 s
// (~70 sobres de ~8 KB) → damus «banned: too many rate-limit violations». Por internet el relé YA guarda lo publicado: un trozo que un
// relé guardó no se vuelve a publicar (ni en el mismo flujo ni en la siguiente vuelta de pendientes) durante 30 min; se espera el ✓✓
// con UN calendario (toque + revisar en 15 → 30 → 60 → 120 s) y a los 10 min queda ⏳. Con contraprueba: sin «guardado» se reenvía como
// siempre; archivos y puentes no cambian. Uso: node reenvionet.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'reenvionet' };
  const { ChatStream } = await importSrc('ui/chat_stream.js');
  const timers = [];
  const make = (over) => {
    const st = Object.create(ChatStream.prototype);
    const status = [];
    let sends = 0, wakes = 0;
    Object.assign(st, {
      aborted: false, type: 'chat', deviceId: 'net:nxb0000001', msgId: 'msgprueba01', meta: {}, total: 4, windowStart: 0, windowSize: 4,
      ackedMask: [false, false, false, false], sentMask: [true, true, true, true], _windowStartAtSend: 0, _windowEndAtSend: 4,
      windowTimeoutMs: 3800, startTime: Date.now() - 120000, windowRetryCount: 0, maxWindowRetries: 8, pacingDelayMs: 0, chunks: ['a', 'b', 'c', 'd'],
      ackSystem: { _resolveNexoId: () => 'nxb0000001', _dispatchStatus: (id, s) => status.push(s), _otherProgressing: () => false, outgoingStreams: new Map(), _netStored: shared },
      ble: { net: { resync() {}, wakeKeepAlive() { wakes++; }, canReach: () => true, online: () => true } },
      _sendChunk() { sends++; return Promise.resolve(); },
      _startWindowTimer(ms) { timers.push(ms || this.windowTimeoutMs); },
      _linkUp: () => true,
    }, over || {});
    return { st, status, get sends() { return sends; }, get wakes() { return wakes; } };
  };
  let shared = new Map();

  // (1) EL CASO: 4 trozos publicados (cada uno guardado por un relé) y el otro no confirma: 10 vencimientos seguidos → 0 republicaciones,
  // ningún reintento gastado, toque en cada uno, y la espera crece hasta 2 min.
  const a = make();
  for (let i = 0; i < 4; i++) a.st._noteNetStored(i);
  timers.length = 0;
  for (let k = 0; k < 10; k++) a.st._onWindowTimeout();
  r.vencimientos_sin_republicar = a.sends === 0;
  r.no_gasta_reintentos = a.st.windowRetryCount === 0;
  r.toque_cada_vez = a.wakes === 10;
  r.espera_crece = JSON.stringify(timers.slice(0, 5)) === JSON.stringify([15000, 30000, 60000, 120000, 120000]);

  // (2) Siguiente VUELTA de pendientes (flujo nuevo, mismo mensaje): ya guardado → no se republica nada
  const b = make();
  r.vuelta_nueva_sabe_guardado = b.st._netWindowStored() === true && b.st._netStoredRecently(0) === true;

  // (3) A los 10 min sin ✓✓: queda ⏳ (pendiente), sin republicar
  const c = make();
  c.st._storedSince = Date.now() - 11 * 60 * 1000;
  let gave = false; c.st._giveUpPending = () => { gave = true; };
  c.st._onWindowTimeout();
  r.diez_min_pendiente = gave && c.status.indexOf('pending') >= 0 && c.sends === 0;

  // (4) Pasados 30 min del guardado: ya no cuenta (se puede republicar una vez)
  const viejo = shared.get('msgprueba01'); Object.keys(viejo.idx).forEach((k) => { viejo.idx[k] -= 31 * 60 * 1000; });
  r.guardado_caduca = make().st._netStoredRecently(0) === false;

  // CONTRAPRUEBAS
  // (5) Sin «guardado» (el relé no lo tomó): reintento de siempre (gasta reintento y reenvía la ventana)
  shared = new Map();
  const d = make(); let retx = 0; d.st._retransmitWindow = () => { retx++; };
  d.st._onWindowTimeout();
  r.sin_guardado_reenvia = retx === 1 && d.st.windowRetryCount === 1;
  // (6) Un ARCHIVO por internet no entra aquí (tiene su sondeo propio)
  const e = make({ type: 'file' }); e.st._noteNetStored(0);
  r.archivo_no_cambia = !(shared.get('msgprueba01')) && e.st._netWindowStored() === false;
  // (7) Por Bluetooth (también un puente por Bluetooth) no entra aquí
  const g = make({ deviceId: 'AA:BB:CC:DD:EE:01', meta: { dst: 'nxc' } }); g.st._noteNetStored(0);
  r.bt_no_cambia = shared.size === 0;
  // (7b) EL CASO DEL DIAG. 23:33: lo que este teléfono guarda para otro (meta.dst) y sale por INTERNET sí entra: no se republica
  const f = make({ meta: { dst: 'nxb0000001', fwd: true } }); for (let i = 0; i < 4; i++) f.st._noteNetStored(i);
  for (let k = 0; k < 8; k++) f.st._onWindowTimeout();
  r.puente_por_internet_no_republica = f.sends === 0 && f.st.windowRetryCount === 0;
  shared.delete('msgprueba01');
  // (8) Si el otro ya confirmó parte, solo cuentan los trozos sin confirmar
  const h = make(); h.st._noteNetStored(2); h.st._noteNetStored(3); h.st.ackedMask = [true, true, false, false];
  r.solo_sin_confirmar = h.st._netWindowStored() === true;
  h.st.ackedMask = [true, false, false, false];
  r.falta_uno_sin_guardar = h.st._netWindowStored() === false;

  // (9) 06-12 (diag. S24 3229 19:08–19:32, grupo a Marcos …2876, gm…soagma): el otro PIDE los trozos (NACK) = demostró que la copia
  // del relé no le llegó. Esa marca «guardado» es una creencia que el NACK desmiente: se olvida (como hace la sincronía desde el 02-12).
  // Antes seguía 30 min: cada vuelta de pendientes decía «Ya guardado en un relé hace poco: no se republica» y acababa en GLOBAL TIMEOUT
  // → «Abortado» ×4 sin volver a publicarlo nunca.
  shared = new Map();
  const n = make(); for (let i = 0; i < 4; i++) n.st._noteNetStored(i);
  n.st.handleNack([0, 1, 2, 3]);
  await new Promise((ok2) => setTimeout(ok2, 1100));
  r.nack_reenvia = n.sends === 4;
  r.nack_olvida_guardado = [0, 1, 2, 3].every((i) => n.st._netStoredRecently(i) === false);
  r.nack_vuelta_nueva_republica = make().st._netWindowStored() === false;
  // contraprueba: un NACK de 2 trozos solo olvida esos 2
  shared = new Map();
  const n2 = make(); for (let i = 0; i < 4; i++) n2.st._noteNetStored(i);
  n2.st.handleNack([2, 3]);
  await new Promise((ok2) => setTimeout(ok2, 1100));
  r.nack_parcial_solo_esos = n2.st._netStoredRecently(0) && n2.st._netStoredRecently(1) && !n2.st._netStoredRecently(2) && !n2.st._netStoredRecently(3);

  // (10) F-111 (Ciudad 23-12): confirmó una PARTE y lo demás, guardado hace rato, no: no le llegó (el que recibe no sabe que falta el final).
  // Sale otra vez, dos veces como mucho mientras no confirme nada más; si avanza, la cuenta empieza de nuevo.
  const parte = (over, hace) => {
    shared = new Map(); const x = make(over); x.st.ackedMask = [true, false, false, false]; x.st.windowStart = 1; x.st._ackAt = Date.now() - (hace || 20000);
    for (let i = 1; i < 4; i++) x.st._noteNetStored(i);
    x.retx = 0; x.st._retransmitWindow = () => { x.retx++; };
    x.pasa = () => { const m = shared.get('msgprueba01'); [1, 2, 3].forEach((i) => { m.idx[i] = Date.now() - 20000; }); x.st._onWindowTimeout(); }; return x;
  };
  const p1 = parte(); p1.st._onWindowTimeout(); r.parte_recien_guardada_espera = p1.retx === 0; for (let k = 0; k < 5; k++) p1.pasa(); r.parte_sale_dos_veces = p1.retx === 2;
  p1.st.ackedMask[1] = true; p1.st.windowStart = 2; p1.pasa(); r.parte_avanza_otra_oportunidad = p1.retx === 3;
  // contrapruebas: hace rato que no confirma nada (se durmió) o un relé está limitando → la espera de siempre
  const p2 = parte({}, 4 * 60e3); p2.pasa(); r.parte_dormido_no = p2.retx === 0;
  const p3 = parte(); p3.st.ble.net.relayLimitedRecently = () => true; p3.pasa(); r.parte_rele_limita_no = p3.retx === 0;
  // (11) el envío a medias se corta: la vuelta siguiente (flujo nuevo) publica otra vez; si no confirmó nada, sigue «guardado» (3353)
  const p4 = parte(); p4.st.abort(); r.corte_a_medias_vuelta_nueva_publica = make().st._netWindowStored() === false && make().st._netStoredRecently(1) === false;
  shared = new Map(); const p5 = make(); for (let i = 0; i < 4; i++) p5.st._noteNetStored(i); p5.st.abort(); r.corte_sin_nada_sigue_guardado = make().st._netWindowStored() === true;

  // (12) lectura en frío de F-111: el envío empezó por internet, pasó a Bluetooth y se cortó allí: la vuelta siguiente también publica
  const p6 = parte(); p6.st.deviceId = 'AA:BB:CC:DD:EE:01'; p6.st.abort(); r.corte_en_otro_camino_publica = make().st._netStoredRecently(1) === false;
  // (13) relés que se caen y vuelven: cada corte a medias NO vuelve a publicar todo; la primera vez sí, la segunda espera (y al minuto, sí)
  const corta = () => { const x = make(); x.st.ackedMask = [true, false, false, false]; x.st.windowStart = 1; for (let i = 1; i < 4; i++) x.st._noteNetStored(i); x.st.abort(); };
  const p7 = parte(); p7.st.abort(); const una = make().st._netStoredRecently(1) === false; corta(); const dos = make().st._netStoredRecently(1) === true;
  const real = Date.now; Date.now = () => real() + 61000; const tras = make().st._netStoredRecently(1) === false; Date.now = real;
  r.corte_repetido_espera = una && dos && tras;
  // (14) con un relé limitando no se vuelve a publicar lo ya guardado; cuando deja de limitar, sí (no se queda atascado)
  const lim = (v) => { const x = make(); x.st.ble.net.relayLimitedRecently = () => v; return x.st; };
  const p8 = parte(); p8.st.ble.net.relayLimitedRecently = () => true; p8.st.abort();
  const l1 = lim(true)._netStoredRecently(1) === true; r.corte_rele_limita_espera = l1 && lim(false)._netStoredRecently(1) === false;
  // (15) el relé contesta «guardado» de un trozo después del corte: no lo deja marcado para la vuelta nueva
  const p9 = parte(); p9.st.abort(); p9.st._noteNetStored(3); r.guardado_tras_corte_no_marca = make().st._netStoredRecently(3) === false;

  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('REENVIONET ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('REENVIONET FALLO:', e && e.stack); process.exit(1); });
