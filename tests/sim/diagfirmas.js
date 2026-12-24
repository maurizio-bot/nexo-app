// D1b (plan de diagnóstico 13-12 §3; revisora 13-12): las FIRMAS y lo que cambian en el diagnóstico automático.
//   S1 firma abierta (FOCO.firmasAbiertas) con build < arreglo → 'silenciar' (autodiag no la manda y la suma a «silenciados»);
//   S2 abierta con build >= arreglo → 'REAPARECE' y la cabecera lo dice;
//   S3 sin firma → null y CON crudo;
//   S4 (prueba roja de la revisora) una firma solo «conocida», no abierta (error_codigo por un [ERROR] suelto) en un «zombi» → se anota
//      en la ficha pero NO quita el crudo, y autodiag sí pide el emparejado (decide con fm.abierta, no con fm);
//   S5 los silenciados del resumen diario se descuentan SOLO cuando el resumen salió (si no salió, siguen).
// Uso: node diagfirmas.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const { armarDiag, firmaDe } = await importSrc('core/diag/compose.js');
  const r = { prueba: 'diagfirmas' };
  const relleno = (n, txt) => Array.from({ length: n }, (_, i) => '03:' + String(10 + (i % 50)).padStart(2, '0') + ':00.000 [NET] ' + txt + ' ' + i);
  const mk = (cola) => ['NEXO diagnóstico 2026-12-13T10:00:00.000Z', 'NEXO ID: nx1n36c283', 'Build: 3330', '===== ESTADO =====', 'Zona horaria: UTC-06:00',
    '', '===== SESIÓN ACTUAL (últimos 30 min) ====='].concat(relleno(300, 'ruido'), cola, relleno(300, 'después')).join('\n');
  const o = { kind: 'zombi', info: '', build: '3330', iso: '2026-12-13T10:00:00.000Z' };
  const bucle = mk(Array.from({ length: 4 }, (_, i) => '03:45:0' + i + '.000 [BLE] No se pudo descifrar el mensaje m1 de nx0abcde12 (protocolo 2)'));
  const fS = firmaDe(bucle, '3026'), fR = firmaDe(bucle, '3330');
  r.S1_silenciar = !!fS && fS.id === 'repeticion_no_descifra' && fS.estado === 'silenciar' && fS.abierta === true;
  r.S2_reaparece = !!fR && fR.estado === 'REAPARECE' && /· REAPARECE repeticion_no_descifra/.test(armarDiag(bucle, Object.assign({}, o, { firma: fR })).split('\n')[0]);
  const limpio = mk([]), fN = firmaDe(limpio, '3330');
  r.S3_sin_firma_con_crudo = fN === null && /SESIÓN ACTUAL \(CRUDO/.test(armarDiag(limpio, Object.assign({}, o, { firma: fN })));
  const suelto = mk(['03:44:00.000 [ERROR] TypeError: x is undefined']), fE = firmaDe(suelto, '3330'), dz = armarDiag(suelto, Object.assign({}, o, { firma: fE }));
  r.S4_conocida_no_quita = !!fE && fE.id === 'error_codigo' && fE.abierta === false && /firma: error_codigo ×1 \(conocida\)/.test(dz) &&
    /SESIÓN ACTUAL \(CRUDO/.test(dz) && /\[ERROR\] TypeError/.test(dz);
  const ad = fs.readFileSync(path.join(buildDir, 'src/ui/autodiag.js'), 'utf8');
  r.S4_emparejado = /if \(!cam && !\(fm && fm\.abierta\)\) _askPeer/.test(ad) && /fm\.estado === 'silenciar'/.test(ad) && /_silenciar\(all, kind\)/.test(ad);
  const sum = (ad.split('export function autoDiagSendSummary')[1] || '').split('\n}\n')[0];
  r.S5_silenciados_tras_salir = !!sum && !/delete st\.silenciados; _saveState\(st\); \}\n\s*var full/.test(sum) && sum.indexOf("return 'no_envio'") >= 0 &&
    sum.indexOf("return 'no_envio'") < sum.indexOf('cur[k] = (cur[k] || 0) - sl[k]');
  const ok = ['S1_silenciar', 'S2_reaparece', 'S3_sin_firma_con_crudo', 'S4_conocida_no_quita', 'S4_emparejado', 'S5_silenciados_tras_salir'].every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGFIRMAS ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGFIRMAS ' + JSON.stringify({ prueba: 'diagfirmas', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
