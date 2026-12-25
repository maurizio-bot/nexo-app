// D1b (plan de diagnóstico 13-12 §3): el diagnóstico automático en 3 capas (src/core/diag/compose.js) y las firmas abiertas (foco.js).
//   F1 tamaño: un registro de ~60 KB sale en ≤ 16 KB y la ficha en ≤ 1,5 KB; trae BAT, la firma y los caminos por contacto;
//   F2 eventos v2: las líneas CAMB/ARCH/ENL+ de la ventana van todas; las de otros tipos no;
//   F3 firmas: abierta con build < arreglo → 'silenciar'; abierta con build >= arreglo → 'REAPARECE' y la cabecera lo dice;
//      síntoma «error» (en FOCO.crudo) → CRUDO con ±40 líneas alrededor del [ERROR]; sin firma → null y CRUDO con el final del registro;
//      con firma y síntoma fuera de FOCO.crudo → sin crudo;
//   F4 emparejado (par:) sin crudo; F5 no hay diagnóstico completo de 40 KB, ni pidiéndolo (F-92, B10);
//   F6 lo conectado: autodiag usa armarDiag/firmaDe, cuenta los silenciados en el resumen diario y los topes son 12/día y 10 de camino.
// Uso: node diagficha.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const { armarDiag, firmaDe } = await importSrc('core/diag/compose.js');
  const r = { prueba: 'diagficha' };
  const relleno = (n, txt) => Array.from({ length: n }, (_, i) => '03:' + String(10 + (i % 50)).padStart(2, '0') + ':00.000 [NET] ' + txt + ' ' + i);
  const est = ['===== ESTADO (04:00:00 hora local) =====', 'Zona horaria: UTC-06:00 (America/Mexico_City)',
    'Teléfono: pantalla app visible · batería 55% (cargando no) · red Wi-Fi', 'Contactos (2):',
    '  …de12: camino bluetooth · BT listo MTU 517 · build 3330', '  …9b3b: camino none · build 3330',
    'Mensajes propios recientes (línea de tiempo):', '  aaaa1111 → …de12: 03:50:00 sending → delivered'];
  const v2 = ['03:41:00.000 [RUTA] 03:41:00.000 CAMB ctc=…de12 cam=NET de=BT causa=caida', '03:42:00.000 [ARCH] 03:42:00.000 ARCH ctc=…de12 cam=WL',
    '03:43:00.000 [ENL] 03:43:00.000 ENL+ ctc=…de12 cam=BT', '03:43:30.000 [X] 03:43:30.000 SRV ctc=…de12'];
  const mk = (cola) => ['NEXO diagnóstico 2026-12-13T10:00:00.000Z (últimos 30 min)', 'NEXO ID: nx1n36c283', 'Build: 3330', 'UA: x']
    .concat(est, ['', '===== SESIÓN ACTUAL (últimos 30 min) ====='], relleno(500, 'ruido de relleno largo para llegar a muchos KB del registro crudo'), v2, cola, relleno(500, 'más ruido después')).join('\n');
  const sinFirma = mk(['03:44:00.000 [ERROR] TypeError: x is undefined']);
  const conFirma = mk(Array.from({ length: 4 }, (_, i) => '03:45:0' + i + '.000 [BLE] No se pudo descifrar el mensaje m1 de nx0abcde12 (protocolo 2)'));
  const o = { kind: 'zombi', info: '', build: '3330', iso: '2026-12-13T10:00:00.000Z' };
  // F1/F2/F3 sin firma
  const a = armarDiag(sinFirma, Object.assign({}, o, { kind: 'error', firma: firmaDe(sinFirma, '3330') }));
  const limpio = mk([]), n = armarDiag(limpio, Object.assign({}, o, { firma: firmaDe(limpio, '3330') }));
  const ficha = a.split('\n===== EVENTOS v2')[0];
  r.F1_tamano = sinFirma.length > 50000 && a.length <= 16000 && ficha.length <= 1500 && /\nBAT 55%/.test(ficha) && /firma: error_codigo ×1 \(conocida\)/.test(ficha) && /firma: ninguna conocida/.test(n) &&
    /…de12: camino bluetooth/.test(ficha) && /Build: 3330/.test(ficha);
  r.F2_eventos = /CAMB ctc=…de12/.test(n) && /ARCH ctc=…de12/.test(n) && /ENL\+ ctc=…de12/.test(n) && !/SRV ctc/.test(n);
  const fA = firmaDe(conFirma, '3026'), fB = firmaDe(conFirma, '3330');
  const b = armarDiag(conFirma, Object.assign({}, o, { firma: fB }));
  r.F3_firmas = firmaDe(limpio, '3330') === null && /CRUDO/.test(n) && /más ruido después 499/.test(n) && /CRUDO/.test(a) && /\[ERROR\] TypeError/.test(a) &&
    !!fA && fA.id === 'repeticion_no_descifra' && fA.estado === 'silenciar' && !!fB && fB.estado === 'REAPARECE' &&
    /· REAPARECE repeticion_no_descifra \(arreglada en 3029\)/.test(b.split('\n')[0]) && !/CRUDO/.test(b);
  // F4/F5
  const p = armarDiag(sinFirma, Object.assign({}, o, { kind: 'par:error', par: true }));
  r.F4_par_sin_crudo = !/CRUDO/.test(p) && /EVENTOS v2/.test(p);
  // F5 (F-92, B10): el pedido completo de 40 KB se quitó: aunque llegue pidiéndolo, no pasa del tope normal
  r.F5_sin_completo = armarDiag(sinFirma, Object.assign({}, o, { crudo: true })).length <= 16000;
  // F6 lo conectado
  const ad = fs.readFileSync(path.join(buildDir, 'src/ui/autodiag.js'), 'utf8');
  r.F6_conectado = /armarDiag\(/.test(ad) && /firmaDe\(/.test(ad) && /silenciados/.test(ad) && /MAX_PER_DAY = 12\b/.test(ad) && /CAM_MAX_DAY = 10\b/.test(ad);
  // F7 (F-92, B18): lo que ya va en la ficha (zona, teléfono, contactos) no se repite en el ESTADO; lo demás del ESTADO sigue
  const veces = (t, x) => t.split(x).length - 1;
  r.F7_sin_repetir = [a, n, p].every((t) => veces(t, 'Zona horaria:') === 1 && veces(t, 'Teléfono: pantalla') === 1 && veces(t, '…de12: camino bluetooth') === 1 && veces(t, 'aaaa1111 → …de12') === 1);
  const ok = ['F7_sin_repetir', 'F1_tamano', 'F2_eventos', 'F3_firmas', 'F4_par_sin_crudo', 'F5_sin_completo', 'F6_conectado'].every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGFICHA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGFICHA ' + JSON.stringify({ prueba: 'diagficha', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
