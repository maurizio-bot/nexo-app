// De aquí sale tests/vectores/elegir.json (vectores comunes del decisor único de caminos: src/core/ruta/elegir.js y su gemelo Kotlin RutaElegir.kt).
// Grande 14 E5a. Los casos son hechos {h, tipo}; lo esperado es la salida COMPLETA de elegir() de la app (el JS manda: el gemelo copia al JS).
// Tras cambiar algo:  node tests/vectores/elegir.gen.cjs   (reescribe el JSON; tests/sim/elegirvectores.js falla si elegir.js dice otra cosa)
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const MB = 1048576;
(async () => {
  const E = await import(pathToFileURL(path.join(__dirname, '../../src/core/ruta/elegir.js')).href);
  const casos = [];
  const caso = (nombre, h, tipo) => casos.push({ nombre, h, tipo, esperado: JSON.parse(JSON.stringify(E.elegir(h, tipo))) });
  const NOW = 1000000;
  // ── TEXTO: las situaciones S1–S9 ──
  caso('texto S1: Wi-Fi local manda sobre todo', { lan: true, ble: true, net: true }, 'text');
  caso('texto S4: solo Bluetooth listo', { ble: true }, 'text');
  caso('texto S3: Bluetooth e internet de los dos: Bluetooth primero (escalón 3)', { ble: true, net: true }, 'text');
  caso('texto S5: solo internet propio, con buzón', { net: true, buzon: true }, 'text');
  caso('texto S6: internet propio, él no se oye (elNet falso)', { net: true, buzon: true, elNet: false }, 'text');
  caso('texto S7: solo puente', { gw: true, buzon: true }, 'text');
  caso('texto S8: sin directo, hay Jump', { jump: true, buzon: true }, 'text');
  caso('texto S9: nada de nada: PAUSADO', {}, 'text');
  caso('texto sin directo ni jump, con buzón: buzon', { buzon: true }, 'text');
  caso('texto: p2p antes que internet', { net: true, p2p: true }, 'text');
  caso('texto: Wi-Fi Direct entra detrás de internet', { net: true, wd: true }, 'text');
  caso('texto: hechos ausentes (undefined)', undefined, 'text');
  // ── calidad (regla 3): MALO y prueba ──
  caso('texto: Wi-Fi local MALO, sale por Bluetooth', { lan: true, ble: true, malo: { lan: true } }, 'text');
  caso('texto: todos MALO medido: el de siempre', { lan: true, ble: true, malo: { lan: true, ble: true } }, 'text');
  caso('texto: Bluetooth en prueba, hay internet bueno', { ble: true, net: true, prueba: { ble: true } }, 'text');
  caso('texto: solo Bluetooth en prueba: ese', { ble: true, prueba: { ble: true } }, 'text');
  caso('texto: el primero MALO, el segundo en prueba, el tercero bueno', { lan: true, ble: true, net: true, malo: { lan: true }, prueba: { ble: true } }, 'text');
  // ── error tipificado del Bluetooth (regla 2) ──
  caso('texto: RADIO_APAGADA reciente: Bluetooth al final', { ble: true, net: true, btErr: { at: NOW - 1000, causa: 'RADIO_APAGADA', tipo: 'RADIO' }, bleDesde: NOW - 5000, now: NOW }, 'text');
  caso('texto: SIN_PERMISO sin otro camino: no cambia', { ble: true, btErr: { at: NOW - 1000, causa: 'SIN_PERMISO' }, bleDesde: NOW - 5000, now: NOW }, 'text');
  caso('texto: APP_CALLA (DORMIDO): espera, no cambia', { ble: true, net: true, btErr: { at: NOW - 1000, causa: 'APP_CALLA', tipo: 'DORMIDO' }, bleDesde: NOW - 5000, now: NOW }, 'text');
  caso('texto: MTU_MINIMA: espera', { ble: true, net: true, btErr: { at: NOW - 1000, causa: 'MTU_MINIMA' }, bleDesde: NOW - 5000, now: NOW }, 'text');
  caso('texto: error viejo (> 60 s): no cuenta', { ble: true, net: true, btErr: { at: NOW - 120000, causa: 'RADIO_APAGADA' }, bleDesde: NOW - 500000, now: NOW }, 'text');
  caso('texto: error de un enlace anterior: no cuenta', { ble: true, net: true, btErr: { at: NOW - 10000, causa: 'RADIO_APAGADA' }, bleDesde: NOW - 1000, now: NOW }, 'text');
  caso('texto: error SIN_AVANCE: lo refleja el enlace, no se cuenta', { ble: true, net: true, btErr: { at: NOW - 1000, causa: 'SIN_AVANCE', tipo: 'OTRO' }, bleDesde: NOW - 5000, now: NOW }, 'text');
  // ── Bluetooth sin probar, datos de pago (regla 1d) ──
  caso('texto: Bluetooth sin probar va detrás', { ble: true, net: true, sinProbar: { ble: true } }, 'text');
  caso('texto con datos de pago: Bluetooth bueno primero, internet detrás', { ble: true, net: true, costo: { net: 1 } }, 'text');
  caso('texto con datos de pago: Wi-Fi local gratis primero', { lan: true, net: true, ble: true, costo: { net: 1 } }, 'text');
  caso('texto con datos de pago: Bluetooth sin ✓ en plazo: sube a internet', { ble: true, net: true, costo: { net: 1 }, sinAvance: { ble: 30000 }, p90: 2000 }, 'text');
  caso('texto con datos de pago: Bluetooth sin ✓ pero dentro de plazo', { ble: true, net: true, costo: { net: 1 }, sinAvance: { ble: 5000 }, p90: 2000 }, 'text');
  caso('texto con datos de pago: Bluetooth MALO: internet primero', { ble: true, net: true, costo: { net: 1 }, malo: { ble: true } }, 'text');
  caso('texto con datos de pago: con puente al final', { ble: true, net: true, gw: true, costo: { net: 1 } }, 'text');
  caso('texto con costo gratis (net 0): el orden de hoy', { ble: true, net: true, costo: { net: 0 } }, 'text');
  // ── él con internet prestado (1c) ──
  caso('texto: él prestado (elPrestado): internet al final', { net: true, ble: true, elPrestado: true }, 'text');
  caso('texto: est.suyo.i p: internet al final', { net: true, p2p: true, ble: true, est: { suyo: { i: 'p' } } }, 'text');
  caso('texto: él prestado, solo internet y Jump local: Jump antes', { net: true, elPrestado: true, jumpBt: true, jump: true }, 'text');
  caso('texto: él prestado, solo internet, sin Jump local: internet', { net: true, elPrestado: true, buzon: true }, 'text');
  // ── S2 y banderas de situación ──
  caso('texto: yoPrestado explícito', { gw: true, net: true, yoPrestado: false, buzon: true }, 'text');
  caso('texto: cerca/yoNet/elNet explícitos', { ble: true, net: true, cerca: false, yoNet: true, elNet: true, buzon: true }, 'text');
  // ── LLAMADA ──
  caso('llamada: Wi-Fi local primero', { lan: true, p2p: true, ble: true, net: true }, 'call');
  caso('llamada: conexión directa antes que Bluetooth', { p2p: true, ble: true, net: true }, 'call');
  caso('llamada: Bluetooth antes que internet por relés', { ble: true, net: true }, 'call');
  caso('llamada: puente al final', { gw: true, net: true }, 'call');
  caso('llamada: con datos de pago no cambia el orden', { ble: true, net: true, p2p: true, costo: { net: 1 } }, 'call');
  caso('llamada: él prestado no mueve internet', { ble: true, net: true, elPrestado: true }, 'call');
  caso('llamada: nada: PAUSADO', {}, 'call');
  // ── ARCHIVO: orden de siempre y caminos ausentes ──
  caso('archivo: orden de siempre con todo (lan, net, p2p, aware, wd, rf, ble, hs, gw)', { lan: true, net: true, p2p: true, aware: true, wd: true, rf: true, ble: true, hs: true, gw: true }, 'file');
  caso('archivo: tipo ausente se trata como archivo', { net: true, ble: true }, undefined);
  caso('archivo: camino ausente: solo Bluetooth', { ble: true }, 'file');
  caso('archivo: sin ningún camino, con buzón', { buzon: true }, 'file');
  caso('archivo: netArchivo falso: internet y puente no cuentan', { net: true, gw: true, ble: true, netArchivo: false }, 'file');
  caso('archivo: sin lan por «sin»', { lan: true, net: true, ble: true, sin: 'lan' }, 'file');
  // ── ARCHIVO: Wi-Fi Direct contra internet (3261) y P3 ──
  caso('archivo grande: wd llega claro antes que internet lento', { net: true, wd: true, tiempo: { bytes: 5 * MB, netKbps: 30, wdSetupS: 4 } }, 'file');
  caso('archivo: wd no llega claro antes (internet rápido)', { net: true, wd: true, tiempo: { bytes: 200000, netKbps: 2000, wdSetupS: 4 } }, 'file');
  caso('archivo: sin medida de internet (30 KB/s supuestos)', { net: true, wd: true, tiempo: { bytes: 3 * MB } }, 'file');
  caso('archivo: batería baja aquí: sin wd si internet lo lleva', { net: true, wd: true, est: { mio: { b: 1 } }, tiempo: { bytes: 5 * MB, netKbps: 30 } }, 'file');
  caso('archivo: batería baja en él, él prestado: wd sí', { net: true, wd: true, est: { suyo: { b: 1, i: 'p' } }, tiempo: { bytes: 5 * MB, netKbps: 30 } }, 'file');
  caso('archivo: montaje de wd medido muy lento', { net: true, wd: true, tiempo: { bytes: 2 * MB, netKbps: 100, wdSetupS: 60 } }, 'file');
  // ── ARCHIVO: wd contra Bluetooth (wdContraBt) ──
  caso('archivo: wd, archivo chico con Bluetooth normal: Bluetooth', { wd: true, ble: true, wdBt: { bytes: 50000 } }, 'file');
  caso('archivo: wd, archivo chico con grupo listo: wd', { wd: true, ble: true, wdBt: { bytes: 50000, listo: true } }, 'file');
  caso('archivo: wd, tamaño suficiente sin medida: wd', { wd: true, ble: true, wdBt: { bytes: 500000 } }, 'file');
  caso('archivo: wd, montaje medido lento: Bluetooth', { wd: true, ble: true, wdBt: { bytes: 150000, setupS: 30, btKbps: 17 } }, 'file');
  caso('archivo: wd, montaje lento pero Bluetooth en MTU mínima: wd', { wd: true, ble: true, wdBt: { bytes: 150000, setupS: 30, btLento: true } }, 'file');
  // ── ARCHIVO: canal rápido del Bluetooth (3289) ──
  caso('archivo: canal rápido más veloz que wd', { wd: true, ble: true, l2: true, vel: { l2: 1200, wd: 800 } }, 'file');
  caso('archivo: canal rápido sin margen: wd primero', { wd: true, ble: true, l2: true, vel: { l2: 900, wd: 800 } }, 'file');
  caso('archivo: canal rápido sin medida de wd', { wd: true, ble: true, l2: true, vel: { l2: 1200 } }, 'file');
  // ── ARCHIVO: caminos nuevos (1f) ──
  caso('archivo: aware llega claro antes que internet', { net: true, aware: true, tiempo: { bytes: 20 * MB, netKbps: 100 } }, 'file');
  caso('archivo: aware no llega claro antes (archivo chico)', { net: true, aware: true, tiempo: { bytes: 50000, netKbps: 500 } }, 'file');
  caso('archivo: aware delante de wd con vel medida', { wd: true, aware: true, vel: { aware: 9000, wd: 4000 } }, 'file');
  caso('archivo: canal rápido delante de aware si mide más', { aware: true, ble: true, l2: true, vel: { l2: 2000, aware: 1000 } }, 'file');
  caso('archivo: rf delante de los trozos', { rf: true, ble: true }, 'file');
  caso('archivo: con canal rápido, ble antes que rf', { rf: true, ble: true, l2: true }, 'file');
  caso('archivo: con canal rápido, rf mide más rápido con margen', { rf: true, ble: true, l2: true, vel: { rf: 1500, l2: 1000 } }, 'file');
  caso('archivo: hs delante del Bluetooth si llega claro antes', { hs: true, ble: true, tiempo: { bytes: 5 * MB, hsSetupS: 8 } }, 'file');
  caso('archivo: hs no llega claro antes del Bluetooth', { hs: true, ble: true, tiempo: { bytes: 20000 } }, 'file');
  caso('archivo: hs contra internet con P3 batería baja', { net: true, hs: true, est: { suyo: { b: 1 } }, tiempo: { bytes: 20 * MB, netKbps: 30 } }, 'file');
  caso('archivo: RADIO_APAGADA manda ble y rf al final', { rf: true, ble: true, net: true, wd: true, btErr: { at: NOW - 100, causa: 'RADIO_APAGADA' }, bleDesde: NOW - 9000, now: NOW }, 'file');
  // ── ARCHIVO con datos de pago ──
  caso('archivo pequeño con datos de pago: Bluetooth si cabe y no hay otro gratis', { ble: true, net: true, costo: { net: 1 }, tiempo: { bytes: 1 * MB } }, 'file');
  caso('archivo grande (> tope Bluetooth) con datos de pago: internet', { ble: true, net: true, costo: { net: 1 }, tiempo: { bytes: 3 * MB, netKbps: 50 } }, 'file');
  caso('archivo con datos de pago y Wi-Fi Direct gratis: wd antes', { ble: true, net: true, wd: true, costo: { net: 1 }, tiempo: { bytes: 1 * MB, netKbps: 1000 } }, 'file');
  caso('archivo con datos de pago y Bluetooth sin probar: detrás', { ble: true, net: true, costo: { net: 1 }, sinProbar: { ble: true }, tiempo: { bytes: 100000 } }, 'file');
  // ── otras funciones puras ──
  const costo = [{ noMedida: true }, { noMedida: false }, { wifi: true }, { wifi: false }, {}, { noMedida: true, wifi: false }, { noMedida: 'x', wifi: true }].map((st) => [st, E.costoDeRed(st)]);
  costo.push([null, E.costoDeRed(null)]);
  const wdPlan = [[5 * MB, 30, 4], [200000, 2000, 4], [MB, 0, 0], [MB, -1, -1], [100, 1, 1], [3 * MB, 17, 20]].map((a) => [a[0], a[1], a[2], E.wdPlan(a[0], a[1], a[2])]);
  const wdContraBt = [{ bytes: 50000 }, { bytes: 50000, listo: true }, { bytes: 10000, listo: true }, { bytes: 150000, setupS: 30, btKbps: 5 }, { bytes: 150000, setupS: 30, btLento: true }, { bytes: 500000, setupS: 1 }, {}, { bytes: 100000, setupS: 6, btKbps: 40 }].map((t) => [t, E.wdContraBt(t)]);
  const ea = [
    [null, 0, 0], [{ causa: 'RADIO_APAGADA', at: 900 }, 0, 1000], [{ causa: 'SIN_PERMISO', at: 900 }, 800, 1000], [{ causa: 'SIN_PERMISO', at: 900 }, 950, 1000],
    [{ causa: 'X', tipo: 'DORMIDO', at: 900 }, 0, 1000], [{ causa: 'X', tipo: 'OCUPADO', at: 900 }, 0, 1000], [{ causa: 'MTU_MINIMA', at: 900 }, 0, 1000],
    [{ causa: 'RADIO_APAGADA', at: 100 }, 0, 100000], [{ causa: 'RADIO_APAGADA' }, 0, 1000], [{ causa: 'ENLACE_CAIDO', tipo: 'OTRO', at: 900 }, 0, 1000], [{ causa: 'RADIO_APAGADA', at: 900 }, null, null],
  ].map((a) => [a[0], a[1], a[2], E.errorDecide(a[0], a[1] === null ? undefined : a[1], a[2] === null ? undefined : a[2])]);
  const tiempo = [['aware', 1000000, {}], ['hs', 1000000, {}], ['wd', 1000000, { tiempo: { wdSetupS: 10 } }], ['rf', 1000000, { vel: { rf: 200 } }], ['ble', 1000000, {}], ['ble', 1000000, { vel: { ble: 5 } }],
    ['ble', 1000000, { l2: true }], ['ble', 1000000, { l2: true, vel: { l2: 500 } }], ['net', 1000000, { tiempo: { netKbps: 100 } }], ['gw', 1000000, {}], ['lan', 1000000, {}], ['aware', 0, {}]]
    .map((a) => [a[0], a[1], a[2], E.tiempoCamino(a[0], a[1], a[2]) === Infinity ? 'Infinity' : E.tiempoCamino(a[0], a[1], a[2])]);
  if (casos.length < 40) throw new Error('faltan casos: ' + casos.length);
  const out = { _: 'Generado por elegir.gen.cjs; casos = salida completa de elegir(h, tipo)', casos, costoDeRed: costo, wdPlan, wdContraBt, errorDecide: ea, tiempoCamino: tiempo };
  fs.writeFileSync(path.join(__dirname, 'elegir.json'), JSON.stringify(out, null, 1) + '\n');
  console.log('elegir.json: ' + casos.length + ' casos');
})();
