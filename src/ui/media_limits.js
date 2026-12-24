/**
 * NEXO — Límites de tamaño y URLs de vídeos/imágenes en pantalla (sacado de main.js en la ronda 2752, sin cambios):
 * máximo por Bluetooth y por Wi-Fi Direct, aviso de "demasiado grande" y liberar las URL al salir del chat.
 */
import { t } from './i18n.js'; import { esNotas } from './notas.js'; // D-2
import { _wdReach, _netReach, _bigLocalRoute } from './ui_bits.js';


export var _objectURLRegistry = [];

/** Tope base64 para BLE (aprox. \~250KB binario). Fotos comprimidas suelen quedar bajo esto. */
// v9.9.26: ~3 MB en base64 (~2,2 MB de archivo). A la velocidad real de BLE (unos KB/s) 8 MB eran
// más de 20 minutos y bloqueaban la app; por encima de esto no se envía.
export var MAX_BLE_B64_BYTES = 3000000;

export var MAX_BLE_FILE_BYTES = Math.floor(MAX_BLE_B64_BYTES * 3 / 4);

// v9.9.39: con Wi-Fi Direct (contacto a alcance que también lo tiene) el límite sube a ~22 MB
export var WD_MAX_B64_BYTES = 30000000;

// Ronda 2780: por internet (Tor directo o buzón de los relés) las fotos y archivos SIEMPRE se pueden mandar, aunque el
// otro no esté cerca ni en Wi-Fi. 28-10 (pedido del dueño: «archivos grandes por internet; Tor y si no, relés; todos los
// tamaños»): el tope por internet sube de ~6 MB a ~22 MB (igual que Wi-Fi Direct), tanto por Tor como por el buzón de los
// relés. El archivo ya se parte en trozos (como hasta ahora con ~6 MB) y CADA trozo prueba primero Tor (sin relés, sin
// carga) y, si no hay Tor con ese contacto, cae a los relés (más eventos; aceptable para envíos puntuales). Por encima de
// ~22 MB hace falta Wi-Fi/Wi-Fi Direct con el otro cerca (o la Fase B: archivos muy grandes por Tor directo). El vídeo HD
// ya manda la previa.
// #dueño 01-11: «internet rápido hasta 40 MB». Sube de ~22 MB a ~40 MB reales (56 MB en base64) el tope por internet por
// los RELÉS (el camino rápido ahora que Tor no va por defecto). El archivo se parte en trozos como hasta ahora; 40 MB por
// relés son ~700 eventos (envío puntual, aceptable). Para más grande: Wi-Fi/Wi-Fi Direct cerca o Tor directo nativo (P3).
import { NET_MAX_B64_BYTES } from '../core/ruta/topes.js'; // 14 E4a: el valor vive en core (ble_send.js lo usa sin cargar la interfaz)
export { NET_MAX_B64_BYTES };

// Ronda 2786 (pedido del dueño: "que permita el envío de archivos grandes cuando hay internet"): con Tor DIRECTO (una
// conexión .onion entre los dos teléfonos, sin relés) no hay tope de 64 KB por evento, así que por ahí los archivos
// grandes también salen por internet, como por Wi-Fi Direct. #dueño 01-11: igual que por los relés, hasta ~40 MB (antes
// ~22 MB) por este camino troceado-en-memoria. Para más grande: Wi-Fi/Wi-Fi Direct cerca o (P3) streaming nativo por Tor
// directo, de disco a disco, sin cargar en memoria.
export var NET_TOR_MAX_B64_BYTES = 56000000;

// ¿hay una conexión Tor DIRECTA con el contacto ahora mismo? (net.via() === 'tor'; p.torOk en net_link.js). Si la hay,
// un archivo grande puede ir por internet por ese canal P2P (sin el límite por evento de los relés públicos).
export function _torDirect(contactId) {
  var bi = window.bleInterface;
  if (!bi || !contactId || !bi.net || typeof bi.net.via !== 'function') return false;
  try { return bi.net.via(contactId) === 'tor'; } catch (e) { return false; }
}

export function _maxB64For(contactId) {
  if (_wdReach(contactId) || esNotas(contactId)) return WD_MAX_B64_BYTES;   // Wi-Fi local / Wi-Fi Direct: ~22 MB
  // internet para fotos y archivos SOLO si no hay camino local de archivos grandes (L2CAP): lo local va antes (regla del
  // dueño) y un archivo grande cerca debe salir por L2CAP, no en trozos por el sobre. Por Tor directo, hasta ~22 MB;
  // por los relés, medianos (~6 MB).
  if (_netReach(contactId) && !_bigLocalRoute(contactId)) return _torDirect(contactId) ? NET_TOR_MAX_B64_BYTES : NET_MAX_B64_BYTES;
  return MAX_BLE_B64_BYTES;                            // solo Bluetooth: ~2,2 MB
}

export function _tooBigMessage(bytes, contactId) {
  if (_wdReach(contactId) || esNotas(contactId)) return 'Archivo demasiado grande (' + (bytes / 1048576).toFixed(1) + ' MB). Máximo ~' + (WD_MAX_B64_BYTES * 3 / 4 / 1048576).toFixed(0) + ' MB.';
  // 24-11 (dueño, 3b-c): con el otro cerca (entiende archivos grandes) el aviso es corto y dice lo que hay que hacer
  var bi0 = window.bleInterface, bg = bi0 && bi0.bigFiles;
  if (bg && typeof bg.waitsWifi === 'function' && bg.waitsWifi(contactId)) return t('wd_wifi_off_peer_big', 'Pídele que encienda el Wi-Fi (no hace falta red); el archivo se manda solo al encenderlo.');
  if (_netReach(contactId)) {
    return 'Archivo demasiado grande para internet (' + (bytes / 1048576).toFixed(1) + ' MB). Por internet van hasta ~' + (NET_MAX_B64_BYTES * 3 / 4 / 1048576).toFixed(0) + ' MB; para archivos más grandes, por Wi-Fi o Wi-Fi Direct con el otro cerca.';
  }
  var bi = window.bleInterface;
  var hint = (bi && bi.wifiDirect && bi.wifiDirect.supported()) ? ' Con Wi-Fi Direct (los dos con Nexbeat actualizado y cerca) se pueden enviar hasta ~22 MB.' : '';
  return 'Archivo demasiado grande para Bluetooth (' + (bytes / 1048576).toFixed(1) + ' MB). Máximo ~' + (MAX_BLE_FILE_BYTES / 1048576).toFixed(1) + ' MB.' + hint;
}

export function _cleanupObjectURLs() {
  try {
    _objectURLRegistry.forEach(function(url) {
      try { URL.revokeObjectURL(url); } catch (e) {}
    });
    _objectURLRegistry = [];
    console.log('[MAIN] ObjectURLs limpiados');
  } catch (e) {
    console.warn('[MAIN] _cleanupObjectURLs error:', e);
  }
}
