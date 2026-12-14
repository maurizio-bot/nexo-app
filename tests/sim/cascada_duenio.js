// Grande 14 E2 (docs/diseños_grandes/14_un_decisor.md §4; APROBADO revisora 13-12 22:20 con 3 condiciones): ROJA de la cascada del dueño
// 12-12 «gratis primero» en `elegir()` (único decisor). Hecho nuevo `h.costo` ({ net: 1 } = internet por datos móviles; 0/ausente = Wi-Fi).
//  C1 (i)   Wi-Fi común + datos → archivo por lan (contraprueba)
//  C2 (ii)  sin Wi-Fi, Aware y datos → archivo por aware (hoy net: ROJA); C2b lo mismo con Wi-Fi Direct
//  C3 (iii) solo BLE + datos: archivo de 25 MB → net (no cabe en BLE); texto → ble
//  C4 (iv)  datos y BLE bueno: texto → ble; archivo pequeño → ble (gratis primero; hoy net: ROJA); C4c en Wi-Fi sin costo → como hoy
//  C7 (vii, condición 1 de la revisora: que llegue manda sobre el ahorro) BLE bueno que no confirma: pasado sinAckMs → sale por datos
//          (hoy se queda en ble: ROJA); antes de ese plazo, sigue por ble
//  C0 sin `h.costo` (par o build vieja) el orden es el de hoy
// Uso: node cascada_duenio.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'cascada_duenio' };
  const fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const E = await importSrc('core/ruta/elegir.js');
  const C = await importSrc('core/ruta/calendario.js');
  const pri = (h, t) => { const e = E.elegir(h, t); return e.orden[0] || e.carril; };
  const DATOS = { net: 1 };
  const MB = 1024 * 1024;

  let c = pri({ lan: true, net: true, costo: DATOS }, 'file');
  ok('C1_wifi_comun_archivo_lan', c === 'lan', c);
  c = pri({ aware: true, net: true, costo: DATOS }, 'file');
  ok('C2_aware_antes_que_datos', c === 'aware', c);
  c = pri({ wd: true, net: true, costo: DATOS }, 'file');
  ok('C2b_wd_antes_que_datos', c === 'wd', c);
  c = pri({ ble: true, net: true, costo: DATOS, tiempo: { bytes: 25 * MB } }, 'file');
  ok('C3_25MB_no_cabe_en_ble_va_por_datos', c === 'net', c);
  c = pri({ ble: true, net: true, costo: DATOS }, 'text');
  ok('C3b_texto_por_ble', c === 'ble', c);
  c = pri({ ble: true, net: true, costo: DATOS, tiempo: { bytes: 100 * 1024 } }, 'file');
  ok('C4_archivo_chico_ble_bueno_no_gasta_datos', c === 'ble', c);
  c = pri({ ble: true, net: true, costo: { net: 0 }, tiempo: { bytes: 100 * 1024 } }, 'file');
  ok('C4c_wifi_sin_costo_como_hoy', c === pri({ ble: true, net: true, tiempo: { bytes: 100 * 1024 } }, 'file'), c);
  const T = C.sinAckMs(0);
  c = pri({ ble: true, net: true, costo: DATOS, sinAvance: { ble: T + 1000 } }, 'text');
  ok('C7_ble_que_no_confirma_sube_a_datos', c === 'net', c + ' (T=' + T + ' ms)');
  c = pri({ ble: true, net: true, costo: DATOS, sinAvance: { ble: Math.max(0, T - 1000) } }, 'text');
  ok('C7b_antes_del_plazo_sigue_ble', c === 'ble', c);
  c = pri({ ble: true, net: true, costo: DATOS, tiempo: { bytes: 100 * 1024 }, sinAvance: { ble: T + 1000 } }, 'file');
  ok('C7c_archivo_ble_que_no_avanza_sube_a_datos', c === 'net', c);
  const viejo = E.ordenCaminos('file').filter((x) => x === 'net' || x === 'ble');
  c = pri({ ble: true, net: true, tiempo: { bytes: 100 * 1024 } }, 'file');
  ok('C0_sin_costo_orden_de_hoy', c === viejo[0], c);

  r.fallos = fallos;
  r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('CASCADA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('CASCADA {"resultado":"FALLO","error":"' + String(e && e.stack || e).replace(/"/g, "'").slice(0, 600) + '"}'); process.exit(1); });
