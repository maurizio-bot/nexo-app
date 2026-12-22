
// Constantes y ayudantes de BLEInterface (reestructuración 15-11: antes, la cabecera de ble_interface.js).
var CODED_HOLD_MS = 3000, CODED_ONLY_MS = 60000;
// F-17 S4 (diag. real build 3592: LE Coded con status=147 a teléfonos pegados, rssi −41): con señal FUERTE el teléfono está al lado y su
// dirección normal va a llegar → la copia de largo alcance la espera más (si no llega nunca, se usa igual: el camino no se cierra)
var CODED_NEAR_RSSI = -70, CODED_HOLD_NEAR_MS = 12000;

export { CODED_HOLD_MS, CODED_ONLY_MS, CODED_NEAR_RSSI, CODED_HOLD_NEAR_MS };
