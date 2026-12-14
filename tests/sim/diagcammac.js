// D1 (diagnóstico del dueño 13-12, build del tren 3): dos fallas de la capa EVENTOS v2.
//   C1 camDeDispositivo: el MAC llega NORMALIZADO (`_normMac`: 12 hex sin «:») → todas las MSG salían cam=?; también con «-» y en mayúsculas → BT;
//      contraprueba: 11 o 13 hex, «jump:», vacío y lan:/net:/wd:/gw: siguen como antes (nunca un BT falso).
//   C2 hora doble: el registro antepone su propia hora (diag.js: «HH:MM:SS.mmm » [+ W/E/etiqueta]) a la línea v2, que ya trae la suya
//      → en EVENTOS v2 cada línea salía con dos horas. Debe salir UNA (la de v2, hora de México) y el tipo justo después;
//      hermanos: CAMB/ENL+/ANOM/T con y sin etiqueta y con « W ». Contraprueba: el crudo (fuera de EVENTOS v2) no se toca.
// Uso: node diagcammac.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'diagcammac' };
  const { camDeDispositivo, msgEntregado } = await importSrc('core/ruta/diag_v2.js');
  r.C1 = camDeDispositivo('aabbccddeeff') === 'BT' && camDeDispositivo('AABBCCDDEEFF') === 'BT' && camDeDispositivo('AA-BB-CC-DD-EE-FF') === 'BT' &&
    /cam=BT/.test(msgEntregado('nx0abcde12', 'msg1', 'a1b2c3d4e5f6', 10, 0, 0));
  r.C1_contra = camDeDispositivo('aabbccddeef') === '?' && camDeDispositivo('aabbccddeeff0') === '?' && camDeDispositivo('jump:nx0abcde12') === '?' &&
    camDeDispositivo('') === '?' && camDeDispositivo('aa:bb:cc:dd:ee:ff') === 'BT' && camDeDispositivo('lan:nx0abcde12') === 'WL' &&
    camDeDispositivo('net:nx0abcde12') === 'NET' && camDeDispositivo('wd:nx0abcde12') === 'WD' && camDeDispositivo('gw:nx0abcde12') === 'GW' &&
    camDeDispositivo('ggbbccddeeff') === '?';
  const { armarDiag } = await importSrc('core/diag/compose.js');
  const full = ['NEXO diagnóstico x', 'NEXO ID: nx1n36c283', 'Build: 3333', '', '===== SESIÓN ACTUAL (últimos 30 min) =====',
    '17:30:00.250 11:30:00.250 MSG ctc=…de12 cam=BT id=8husaxcj n=2 ok=1 ms=1234',
    '17:30:01.000 [ACK] 11:30:01.000 CAMB ctc=…de12 cam=BT de=NET',
    '17:30:02.000 W 11:30:02.000 ENL- ctc=…de12 cam=BT dur=5s',
    '17:30:03.000 [ERROR] algo falló'].join('\n');
  const d = armarDiag(full, { kind: 'zombi', build: '3333' });
  const ev = (d.split('===== EVENTOS v2')[1] || '').split('\n=====')[0].split('\n').slice(1).filter(Boolean);
  r.ev = ev;
  r.C2 = ev.length === 3 && ev[0] === '11:30:00.250 MSG ctc=…de12 cam=BT id=8husaxcj n=2 ok=1 ms=1234' &&
    ev[1] === '11:30:01.000 CAMB ctc=…de12 cam=BT de=NET' && ev[2] === '11:30:02.000 ENL- ctc=…de12 cam=BT dur=5s' &&
    ev.every(function(l) { return (l.match(/\d\d:\d\d:\d\d\.\d{3}/g) || []).length === 1; });
  r.C2_contra_crudo = /17:30:03\.000 \[ERROR\] algo falló/.test(d) && /17:30:00\.250 11:30:00\.250 MSG/.test(d.split('CRUDO')[1] || '');
  const ok = r.C1 && r.C1_contra && r.C2 && r.C2_contra_crudo;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGCAMMAC ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGCAMMAC ' + JSON.stringify({ prueba: 'diagcammac', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
