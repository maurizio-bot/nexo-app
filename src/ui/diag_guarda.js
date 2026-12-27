// diag_guarda.js — F-210 (dueño 27-12): cuándo se guarda el registro entero en disco. Cada 20 s, como siempre; con una llamada viva, cada 2 min, y
// una vez al colgar (_frenoSuelta). PORQUÉ: son ~65 KB escritos y ~48 leídos cada vez: 66 veces en una llamada de 22 min.
export var EN_LLAMADA_MS = 120000;
var _guarda = null, _at = 0;
export function diagGuardaCon(f) { _guarda = f; }
export function diagTocaGuardar(ahora) {
  var bi = typeof window !== 'undefined' && window.bleInterface;
  return !(bi && typeof bi._llamadaViva === 'function' && bi._llamadaViva()) || ahora - _at >= EN_LLAMADA_MS || ahora < _at;
}
export function diagGuarda() { _at = Date.now(); if (_guarda) _guarda(); }
