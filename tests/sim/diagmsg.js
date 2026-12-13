// D1 resto (plan de diagnóstico 13-12; DIAGNOSTICO.md §2.2): evento v2 MSG al confirmarse un texto propio.
//   M1 msgEntregado: «HH:MM:SS.mmm MSG ctc=…xxxx cam=… id=<8> n=<reintentos> ok=1 ms=<encolado→✓✓>» con el camino DE VERDAD
//      (lan: → WL, net: → NET, wd: → WD, gw: → GW, un MAC → BT, otro → «?», nunca un BT falso);
//   M2 lo conectado: ble_ack._applyAck lo escribe junto al «[SEND] Texto entregado» (mismo t0 y reintentos), con el NEXO ID normalizado;
//   M3 la capa de eventos del diagnóstico (compose.js, FOCO.eventos con MSG) lleva la línea.
// Contraprueba: el código de antes no tiene msgEntregado → FALLO.
// Uso: node diagmsg.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const r = { prueba: 'diagmsg' };
  const { msgEntregado, camDeDispositivo } = await importSrc('core/ruta/diag_v2.js');
  const t = Date.UTC(2026, 11, 13, 17, 30, 0, 250);
  const l = msgEntregado('nx0abcde12', 'msg1797156573793v8husaxcj', 'AA:BB:CC:DD:EE:FF', 1234.4, 2, t);
  r.M1_linea = l;
  r.M1_ok = l === '11:30:00.250 MSG ctc=…de12 cam=BT id=8husaxcj n=2 ok=1 ms=1234' &&
    camDeDispositivo('lan:nx0abcde12') === 'WL' && camDeDispositivo('net:nx0abcde12') === 'NET' && camDeDispositivo('wd:nx0abcde12') === 'WD' && camDeDispositivo('gw:nx0abcde12') === 'GW' &&
    camDeDispositivo('aa:bb:cc:dd:ee:ff') === 'BT' && camDeDispositivo('jump:nx0abcde12') === '?' && camDeDispositivo('') === '?';
  const ack = fs.readFileSync(path.join(buildDir, 'src/ui/ble_ack.js'), 'utf8');
  r.M2_conectado = /console\.log\(msgEntregado\(_normId\(ack\.from\), ackMsgId, entry\.deviceId, Date\.now\(\) - entry\.t0, entry\.retries\)\)/.test(ack);
  const { armarDiag } = await importSrc('core/diag/compose.js');
  const full = ['NEXO diagnóstico x', 'NEXO ID: nx1n36c283', 'Build: 3333', '', '===== SESIÓN ACTUAL (últimos 30 min) =====', '11:30:00.250 [ACK] ' + l].join('\n');
  r.M3_en_eventos = /===== EVENTOS v2 \(1\) =====\n11:30:00\.250 \[ACK\] 11:30:00\.250 MSG ctc=…de12/.test(armarDiag(full, { kind: 'zombi', build: '3333' }));
  const ok = r.M1_ok && r.M2_conectado && r.M3_en_eventos;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGMSG ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGMSG ' + JSON.stringify({ prueba: 'diagmsg', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
