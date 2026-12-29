/**
 * wifi_direct.js v1.2 — Fotos, vídeos y archivos por Wi-Fi Direct con un contacto a alcance.
 * v1.3: entregado en cuanto el receptor confirma por el propio socket (tiene todos los bytes): antes se esperaba
 *       además 'wf' por Bluetooth y, si tardaba >45 s, se daba por fallido y el vídeo se volvía a mandar como
 *       previa + HD por Bluetooth aunque ya hubiera llegado. Tiempos por fase en el diagnóstico.
 * v1.2: si falla con un contacto, no se vuelve a intentar con él durante FAIL_COOLDOWN_MS (todo va por
 *       Bluetooth); sin permiso en este teléfono deja de anunciarse y de usarse; esperas acotadas (permiso
 *       y envío). Hasta la 2712 el permiso de Android 13+ no estaba declarado y nunca se concedía.
 *
 * Bluetooth es el canal de control; Wi-Fi Direct solo lleva el contenido (ya cifrado de extremo a extremo):
 *   A → B  'wq' { id, size, meta }        ¿recibes por Wi-Fi Direct?
 *   B      crea un grupo (nombre y contraseña aleatorios, nuevos en cada envío) y abre un socket
 *   B → A  'wa' { id, c: E1(credenciales) } (cifradas para A) — o 'wn' si no puede
 *   A      se une al grupo y manda el contenido; B confirma por el socket, lo entrega a la app y
 *   B → A  'wf' { id }                     entregado (✓✓)
 * Si algo falla, el archivo sigue por Bluetooth como siempre. Solo con teléfonos que anuncian que lo
 * tienen (kx con wd:1, Android 10+) y para contenidos de más de WD_MIN_BYTES (para poco no compensa
 * montar el grupo). Una transferencia a la vez.
 * v1.4 (ronda 2756): archivos grandes (big_file.js): 'wq' con big:1; el receptor abre el socket con un token (va en
 *       las credenciales cifradas) y lo recibido va a disco (BigFile.kt), no a la app; el emisor manda desde el disco.
 */
import { conTurno, cruce, cede, alAcabar } from './turno_cruce.js'; // F-89
import { _deQuien } from '../core/id_autor.js';
import { e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { e2eAnyEncrypted, e2eSealControl, e2eOpenControl, e2ePeerC1 } from '../vault/e2e_proto.js'; // S2: credenciales en C1
import { t } from './i18n.js';
import { _showToast } from './ble_helpers.js';
import { elegir, wdPlan, wdSlowSetup, WD_SETUP_S, WD_KBPS, NET_KBPS_PRIOR, BT_KBPS_PRIOR, WD_MIN_BYTES, WD_MIN_BYTES_READY } from '../core/ruta/elegir.js'; // 07-12 (C1): Wi-Fi Direct o internet lo decide el mando único
import { bigOfertaDe, bigCuotaOk, bigEnlaceOk } from './big_file.js';
import { bigPipeArgs } from './big_pipe.js'; // F13a-2: tubería por Wi-Fi Direct, de la meta E2E sellada // S10 (P-29): el SHA-256 del .enc de la meta E2E, igual que LAN/L2
import { WifiTarjeta } from './wifi_tarjeta.js'; import { modoAviso } from './wifi_aviso.js';
import { WdListo } from './wd_listo.js'; // F-30: el grupo preparado al abrir el chat
import { readPower, powerNow } from './call_power.js'; // 3258: batería y temperatura al empezar/terminar cada transferencia

// 3023 (dueño 12-11: «quiero que entre en automático si hay Bluetooth y el Wi-Fi de los dos activo»): desde ~100 KB en base64
// (~75 KB de archivo). Medido en sus teléfonos el 12-11: por Bluetooth binario (MTU 517) una foto de 143 K letras tardó 8 s;
// montar el grupo cuesta ~5 s: por encima de esto Wi-Fi Direct ya gana. Sin tope arriba: lo de más de ~22 MB va como «archivo
// grande» (big_file.js, de disco a disco) también por Wi-Fi Direct, hasta 1 GB.
// Paso 2/3 de la política de caminos (dueño 04-11): si el grupo WD ya está PREPARADO (caliente), el montaje ya se pagó →
// umbral más bajo (WD_MIN_BYTES_READY: WD vale la pena para archivos medianos). F5 (auditoría de caminos, 07-12): los dos mínimos y
// la regla «¿Wi-Fi Direct antes que el Bluetooth para ESTE archivo?» viven en el mando único (elegir.js, wdContraBt); aquí se re-exportan.
export { WD_MIN_BYTES, WD_MIN_BYTES_READY };
export var WD_MAX_BYTES = 30000000;  // contenido cifrado en base64 (~22 MB de archivo)
// 3261 (diseño del dueño 20-11): Wi-Fi Direct NO tiene preferencia sobre internet; entra si llega ANTES (wdPlan). 07-12 (C1): esa regla, la
// del montaje lento (wdSlowSetup) y sus constantes viven en el módulo del mando único (src/core/ruta/elegir.js); aquí se re-exportan.
export { wdPlan, wdSlowSetup, WD_SETUP_S, WD_KBPS, NET_KBPS_PRIOR, BT_KBPS_PRIOR };
// 3356 (dueño 27-11: «no cortar un envío mientras avance»; diag. 23-11: Wi-Fi Direct a 2,9 KB/s de principio a fin): el plazo del envío ya
// no supone 100 KB/s (un envío lento que avanzaba se cortaba a mitad). Es solo un respaldo a 2 KB/s: lo que corta de verdad un envío
// parado es el nativo, por inactividad (el que recibe lee con plazo por lectura y cierra; el que manda espera la confirmación 60 s).
var WD_BACKSTOP_BPMS = 2;
function _wdSetupS() { try { var ms = typeof window !== 'undefined' && typeof window.NEXO_recentConnect === 'function' ? window.NEXO_recentConnect('wifi-direct') : null; return ms > 0 ? ms / 1000 : null; } catch (e) { return null; } }
var WD_READY_TTL_MS = 45000;
var OFFER_TIMEOUT_MS = 25000;
// 01-12 (diag. 27-11: oferta sin respuesta, 25 s perdidos antes de seguir por otro camino): quien recibe la oferta contesta al instante 'wk'
// («recibida, montando el grupo»). Si en OFFER_ACK_MS no llega NADA (ni 'wk' ni 'wa'/'wn'), la oferta se perdió o el otro está dormido:
// se sigue ya por el siguiente camino en vez de esperar los 25 s, que quedan solo para montar el grupo de verdad.
export var OFFER_ACK_MS = 8000;
// F-31 (S24 21-12: 25 s y «sin respuesta» sin motivo): tope de quien RECIBE para tener el grupo montado (permiso incluido). Pasado, contesta el motivo,
// suelta su turno y quien envía sigue por otro camino. Mayor que el del nativo (WdDecide.HOST_WATCH_MS, 18 s) y menor que OFFER_TIMEOUT_MS.
export var HOST_WATCH_MS = 20000;
export var WD_ACK_WAIT_MS = 20000;   // T-E1: quien recibe tiene el socket abierto hasta esto esperando a descifrarlo (nativo: WD_ACK_WAIT_MS)
var PERM_TIMEOUT_MS = 60000;
var FAIL_COOLDOWN_MS = 10 * 60000;
// 3013 (dueño 11-11: «primero es Wi-Fi Direct… no veo que funcione»; diagnósticos 08 y 10-11: «No se pudo crear el grupo (2)»):
// - el estado (¿Wi-Fi encendido?) se vuelve a leer antes de cada intento: con el Wi-Fi APAGADO Android contesta «ocupado» y
//   Wi-Fi Direct no puede funcionar; ahora se dice claro (aviso al usuario) y NO cuenta como fallo (no hay 10 min de castigo);
// - si falla el MONTAJE del grupo (el nativo ya reintentó ~5 s), se vuelve a probar a los 2 min, no a los 10.
var STATUS_FRESH_MS = 4000;
var PEER_WIFI_OFF_TTL_MS = 10 * 60000; // 01-12: lo que vale su «Wi-Fi apagado» sin otro aviso
var GROUP_FAIL_COOLDOWN_MS = 2 * 60000;
var WIFI_OFF_NOTE_MS = 60000;
var WIFI_OFF_NOTE_BIG_MS = 600000;
var WIFI_OFF_RE = /wi-?fi apagado/i;

// 04-12 (auditoría de Wi-Fi Direct): el otro dijo «ocupado» = está recibiendo otra cosa por Wi-Fi Direct; no es un fallo del camino.
// Antes contaba como fallo y dejaba al contacto 10 MIN sin Wi-Fi Direct (en el vagón, dos archivos seguidos = el 2.º y todo lo de esos
// 10 min por Bluetooth). Ahora solo una pausa corta, lo que suele durar su transferencia.
var WD_TURNO = { cedido: 'WD_CEDIDO', ocupado: 'WD_BUSY', parOcupado: 'WDP_BUSY', bpms: 2000 }; // F-89 (turno_cruce.js)
var PEER_BUSY_PAUSE_MS = 30000;
var PEER_BUSY_RE = /el otro no puede \(ocupado\)/i;
// 06-12 (auditoría, hallazgos 7 y 11): CÓDIGOS estables en vez de leer el texto en español (que viaja entre teléfonos y puede cambiar o
// traducirse). Quien rechaza una oferta manda «wn» con { why (texto, para el registro), code }; los errores de aquí y del nativo llevan
// e.code. El texto solo se lee como respaldo cuando no hay código (otro teléfono con una build anterior).
//  WD_*  = lo vio este teléfono (o su nativo): WD_BUSY (aquí ya hay una transferencia), WD_WIFI_OFF, WD_PERM, WD_NO_ANSWER (la oferta no tuvo acuse), WD_GROUP, WD_UNSUPPORTED,
//          WD_CONNECT, WD_TIMEOUT, WD_SEND, WD_SEND_STUCK, WD_SOCKET, WD_UNAVAILABLE, WD_OTHER
//  WDP_* = lo dijo el otro en su «wn»: WDP_BUSY, WDP_UNSUPPORTED, WDP_WIFI_OFF, WDP_PERM, WDP_GROUP, WDP_SIZE, WDP_NO_KEY,
//          WDP_NOT_CONTACT, WDP_HAVE (ya lo tiene), WDP_NO_DIRECT, WDP_OTHER
var PEER_CODE = { 'WD_BUSY': 'WDP_BUSY', 'WD_WIFI_OFF': 'WDP_WIFI_OFF', 'WD_PERM': 'WDP_PERM', 'WD_GROUP': 'WDP_GROUP', 'WD_HOST_TIMEOUT': 'WDP_GROUP', 'WD_HOST_WAIT': 'WDP_BUSY', 'WD_UNSUPPORTED': 'WDP_UNSUPPORTED', 'WD_UNAVAILABLE': 'WDP_UNSUPPORTED' };
// El código de un error (o de un texto, como respaldo para builds anteriores)
export function wdCodigo(e) {
  var code = e && typeof e === 'object' ? e.code : null;
  if (typeof code === 'string' && /^WDP?_[A-Z_]+$/.test(code)) {
    // el nativo anterior a 06-12 daba WD_GROUP también con el motivo 1 de Android (no soportado): el motivo afina el código
    if (code === 'WD_GROUP' && /crear el grupo \(1[;)]/i.test(String(e.message || ''))) return 'WD_UNSUPPORTED';
    return code;
  }
  if (e && typeof e === 'object' && e.wifiOff) return e.wifiOff === 'peer' ? 'WDP_WIFI_OFF' : 'WD_WIFI_OFF';
  var m = String((e && typeof e === 'object' ? e.message : e) || '');
  var peer = /^el otro no puede/i.test(m);
  if (peer) {
    if (PEER_BUSY_RE.test(m)) return 'WDP_BUSY';
    if (WIFI_OFF_RE.test(m)) return 'WDP_WIFI_OFF';
    if (/no soportado|crear el grupo \(1/i.test(m)) return 'WDP_UNSUPPORTED';
    if (/sin permiso/i.test(m)) return 'WDP_PERM';
    if (/crear el grupo/i.test(m)) return 'WDP_GROUP';
    if (/tamaño/i.test(m)) return 'WDP_SIZE';
    if (/sin clave/i.test(m)) return 'WDP_NO_KEY';
    if (/no es contacto/i.test(m)) return 'WDP_NOT_CONTACT';
    if (/ya lo tengo/i.test(m)) return 'WDP_HAVE';
    if (/sin enlace directo/i.test(m)) return 'WDP_NO_DIRECT';
    return 'WDP_OTHER';
  }
  if (WIFI_OFF_RE.test(m)) return 'WD_WIFI_OFF';
  if (/^wi-?fi direct ocupado/i.test(m)) return 'WD_BUSY';
  if (/sin permiso/i.test(m)) return 'WD_PERM';
  if (/sin acuse/i.test(m)) return 'WD_NO_ACK';
  if (/sin credenciales/i.test(m)) return 'WD_NO_CREDS';
  if (/sin respuesta/i.test(m)) return 'WD_NO_ANSWER'; // builds anteriores
  if (/crear el grupo \(1/i.test(m)) return 'WD_UNSUPPORTED';
  if (/crear el grupo/i.test(m)) return 'WD_GROUP';
  if (/no se pudo conectar/i.test(m)) return 'WD_CONNECT';
  if (/grupo no se form/i.test(m)) return 'WD_TIMEOUT';
  if (/envío sin terminar/i.test(m)) return 'WD_SEND_STUCK';
  if (/envío fallido/i.test(m)) return 'WD_SEND';
  return 'WD_OTHER';
}
// 06-12 (hallazgo 11): castigo por código y CRECIENTE con la racha de fallos con ese contacto (n = 1 el primero; la racha se borra con un
// envío bueno o a los 30 min). Antes: 10 min por UN fallo de cualquier tipo (un acuse perdido dejaba al contacto 10 min sin Wi-Fi Direct).
var CASTIGO_MAX_MS = FAIL_COOLDOWN_MS, RACHA_MS = 30 * 60000;
function _crece(base, n, f) { return Math.min(CASTIGO_MAX_MS, base * Math.pow(f, Math.max(0, n - 1))); }
export function wdCastigoMs(code, n) {
  n = n > 0 ? n : 1;
  switch (code) {
    case 'WD_NO_KEY': case 'WD_WIFI_OFF': case 'WDP_WIFI_OFF': case 'WDP_HAVE': case 'WD_BUSY': case 'WD_CEDIDO': return 0; // no es un fallo de Wi-Fi Direct
    case 'WDP_BUSY': return PEER_BUSY_PAUSE_MS;                                      // el otro está recibiendo otra cosa: pausa corta
    case 'WD_NO_CREDS': return _crece(60000, n, 3);                                 // F-31: aceptó y el grupo no llegó: castiga desde la 1.ª
    case 'WD_NO_ACK': case 'WD_NO_ANSWER': return n === 1 ? 0 : _crece(60000, n - 1, 3);               // un acuse perdido no castiga; repetido, sí
    case 'WD_UNSUPPORTED': case 'WDP_UNSUPPORTED': return 60 * 60000;                // no va a cambiar
    case 'WD_PERM': case 'WDP_PERM': case 'WDP_NOT_CONTACT': case 'WDP_NO_KEY': case 'WDP_SIZE': return CASTIGO_MAX_MS;
    case 'WD_GROUP': case 'WDP_GROUP': return _crece(GROUP_FAIL_COOLDOWN_MS, n, 2); // Android ocupado: 2, 4, 8, 10 min
    case 'WD_CONNECT': case 'WD_TIMEOUT': case 'WD_SEND': case 'WD_SEND_STUCK': case 'WD_SOCKET': return _crece(60000, n, 3); // 1, 3, 9, 10 min
    default: return _crece(GROUP_FAIL_COOLDOWN_MS, n, 2);
  }
}
// F-31: la oferta venció. Con acuse («wk») es que el otro no llegó a montar el grupo; sin él, que ni la recibió.
function _sinCreds(st) { return st.acked ? _err('sin credenciales', 'WD_NO_CREDS') : _err('sin acuse', 'WD_NO_ACK'); }
function _err(msg, code, extra) { var e = new Error(msg); e.code = code; if (extra) Object.assign(e, extra); return e; }
// P8 (dueño 01-11): al ver el 1er contacto cercano con Wi-Fi Direct, pedir el permiso un poco después (no justo al
// conectar, para no chocar con la interfaz de conexión) y UNA sola vez por sesión, para que esté listo antes de la 1ª
// transferencia grande. Antes solo se pedía al intentar una transferencia; si el usuario estaba lejos entonces, se perdía.
var PERM_PROACTIVE_DELAY_MS = 2500;

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
// 3258: medidas del día (usage_stats.js) — solo números; nunca rompen el envío
function _noteWd(ev, o) { try { if (typeof window !== 'undefined' && typeof window.NEXO_noteWd === 'function') window.NEXO_noteWd(ev, o); } catch (e) {} }
// F-9: avisa a la cabecera del chat de que empezó o acabó una transferencia por Wi-Fi Direct (no es linkChange: no mueve colas)
function _avisoCamino() { try { if (typeof window !== 'undefined' && typeof window.CustomEvent === 'function') window.dispatchEvent(new window.CustomEvent('nexo:wd:turno')); } catch (e) {} }
function _noteConn(ms) { try { if (typeof window !== 'undefined' && typeof window.NEXO_noteConnect === 'function' && ms >= 0) window.NEXO_noteConnect('wifi-direct', ms); } catch (e) {} }
// 3258: batería y temperatura del teléfono durante una transferencia por Wi-Fi Direct (las dos puntas: quien envía y quien recibe).
// p0 = muestra al empezar (readPower); al terminar se lee otra y sale una línea. Menos de 5 s no dice nada (un punto de batería no se mide en eso).
function _wdPowerStart() { var box = { p0: null, t0: Date.now() }; try { readPower().then(function(x) { box.p0 = x; }).catch(function() {}); } catch (e) {} return box; }
function _wdPowerEnd(box, tag, ok) {
  try {
    if (!box || Date.now() - box.t0 < 5000) return;
    readPower().then(function(p1) {
      var secs = Math.round((Date.now() - box.t0) / 1000);
      console.log('[WIFI-DIRECT] ' + tag + (ok ? '' : ' (falló)') + ' en ' + secs + ' s: ' + powerNow(box.p0) + ' → ' + powerNow(p1)); // i18n-ok: texto para el desarrollador
    }).catch(function() {});
  } catch (e) {}
}
// Códigos de WifiP2pManager.ActionListener.onFailure que el nativo devuelve al montar el grupo
var GROUP_CODES = { 0: 'interno', 1: 'no soporta', 2: 'ocupado' }; // cortos: las medidas del día guardan la causa en 40 letras // i18n-ok: texto para el desarrollador
// 3272 (COLA 4): qué decirle al usuario según la causa (texto verdadero y qué puede hacer). Una vez por minuto por causa y lado.
var AVISO_MS = 60000;
var BT_MAX_CHARS = 3100000;   // tope de un archivo por Bluetooth (BLE_FILE_MAX_CHARS de ble_ack_shared.js): más grande no cabe y espera
function _avisoText(kind, peer, grande) {
  var head = '';
  if (kind === 'perm') head = peer
    ? t('wd_aviso_perm_peer', 'Al otro teléfono le falta el permiso «Dispositivos cercanos» de Nexbeat.')
    : t('wd_aviso_perm_me', 'Falta el permiso «Dispositivos cercanos» de Nexbeat (Ajustes → Apps → Nexbeat → Permisos).');
  else if (kind === 'nosoporta') head = peer
    ? t('wd_aviso_nosoporta_peer', 'El otro teléfono no admite Wi-Fi Direct.')
    : t('wd_aviso_nosoporta_me', 'Este teléfono no admite Wi-Fi Direct.');
  else if (kind === 'grupo') head = peer
    ? t('wd_aviso_grupo_peer', 'El otro teléfono no pudo montar Wi-Fi Direct (Android lo tenía ocupado).')
    : t('wd_aviso_grupo_me', 'Android no pudo montar Wi-Fi Direct (lo tenía ocupado). Si se repite, apaga y enciende el Wi-Fi.');
  else if (kind === 'union') head = t('wd_aviso_union', 'No se pudo unir al grupo de Wi-Fi Direct del otro teléfono. Acerquen los teléfonos.');
  else if (kind === 'corte') head = t('wd_aviso_corte', 'Se cortó Wi-Fi Direct a mitad del envío (¿se alejaron?). Acerquen los teléfonos para ir rápido.');
  if (!head) return '';
  // lo que pasa con el archivo: lo chico sigue por Bluetooth; lo que no cabe en Bluetooth queda pendiente (no se pierde)
  return head + ' ' + (grande
    ? t('wd_aviso_cola_pend', 'Este archivo no cabe en Bluetooth: queda pendiente hasta que haya Wi-Fi Direct o el mismo Wi-Fi.')
    : t('wd_aviso_cola_bt', 'Mientras, los archivos van por Bluetooth (más lento).'));
}
// ¿Qué aviso merece este error? ('' = ninguno: cosas pasajeras como «ocupado con otra transferencia» o «sin respuesta»)
function _avisoKind(e) {
  var c = wdCodigo(e); // 06-12 (hallazgo 7): por código
  return ({ WD_PERM: 'perm', WDP_PERM: 'perm', WD_UNSUPPORTED: 'nosoporta', WDP_UNSUPPORTED: 'nosoporta', WD_GROUP: 'grupo', WD_HOST_TIMEOUT: 'grupo', WDP_GROUP: 'grupo',
    WD_CONNECT: 'union', WD_TIMEOUT: 'union', WD_SEND: 'corte', WD_SEND_STUCK: 'corte' })[c] || ''; // el del Wi-Fi apagado ya lo da _wifiOffNote
}
// F-107: ¿en qué canal estaban el grupo (g, MHz; 0 = no se montó o no se sabe) y el Wi-Fi normal (ap)? Solo en lo que puede ser cosa del canal, o si el grupo llegó a montarse
var CANAL_RE = /^(WD_NO_CREDS|WD_TIMEOUT|WD_CONNECT|WD_SEND|WD_SEND_STUCK|WD_GROUP|WD_HOST_TIMEOUT|WDP_GROUP|WDP_HOST_TIMEOUT)$/;
function _conCanal(o, wd, g, e) { var ap = wd.status && wd.status.apMhz; if (typeof ap === 'number' && (!e || g > 0 || CANAL_RE.test(wdCodigo(e)))) { o.g = g > 0 ? g : 0; o.ap = ap; } return o; }
function _wdCause(e) {
  var code = e && e.code, m = String((e && e.message) || e || ''), c = wdCodigo(e);
  if (e && e.cancelled) return 'lo canceló quien envía'; // i18n-ok: texto para el desarrollador
  if (e && e.montado) return 'grupo listo, pero no se le pudo avisar al otro'; // i18n-ok: texto para el desarrollador
  if (c === 'WDP_BUSY') return 'el otro estaba ocupado';
  if (c === 'WD_NO_ACK') return 'el otro no acusó la oferta (8 s)'; // i18n-ok: texto para el desarrollador
  if (c === 'WD_NO_CREDS') return 'el otro aceptó pero el grupo no llegó (25 s)'; // i18n-ok: texto para el desarrollador
  if (c === 'WD_HOST_TIMEOUT' || /no se montó el grupo/i.test(m)) return 'el grupo no se montó a tiempo'; // i18n-ok: texto para el desarrollador
  if (c === 'WD_HOST_WAIT' || /permiso sin contestar/i.test(m)) return 'permiso sin contestar'; // i18n-ok: texto para el desarrollador
  if (c === 'WD_NO_ANSWER') return 'el otro no respondió (25 s)'; // i18n-ok: texto para el desarrollador
  if (code === 'WD_GROUP' || code === 'WD_UNSUPPORTED' || /crear el grupo/i.test(m)) { // 3272: con el código de Android (0 error interno, 1 no soportado, 2 ocupado) para saber CUÁL fue
    var gc = /crear el grupo \((\d+)/i.exec(m);
    return 'no se pudo crear el grupo' + (gc ? ' (' + gc[1] + (GROUP_CODES[gc[1]] ? ' ' + GROUP_CODES[gc[1]] : '') + ')' : ''); // i18n-ok: texto para el desarrollador
  }
  if (c === 'WD_UNSUPPORTED' || c === 'WDP_UNSUPPORTED') return 'no soportado'; // (con el motivo de Android en el texto, arriba lo dice con él)
  if (code === 'WD_CONNECT' || /no se pudo conectar/i.test(m)) return 'no se pudo conectar al grupo'; // i18n-ok: texto para el desarrollador
  if (code === 'WD_TIMEOUT' || /grupo no se form/i.test(m)) return 'el grupo no se formó (20 s)'; // i18n-ok: texto para el desarrollador
  if (code === 'WD_SEND' || /envío fallido/i.test(m)) return 'envío cortado';
  if (code === 'WD_WIFI_OFF' || (e && e.wifiOff) || WIFI_OFF_RE.test(m)) return 'Wi-Fi apagado';
  if (code === 'WD_UNAVAILABLE' || /no disponible/i.test(m)) return 'no disponible';
  if (code === 'WD_SOCKET') return 'socket';
  if (/sin permiso/i.test(m)) return 'sin permiso';
  if (/sin respuesta/i.test(m)) return 'el otro no respondió (25 s)'; // i18n-ok: texto para el desarrollador
  if (/el otro no puede \(ocupado/i.test(m)) return 'el otro estaba ocupado';
  if (/el otro no puede/i.test(m)) return 'el otro no puede'; // i18n-ok: texto para el desarrollador
  if (/envío sin terminar/i.test(m)) return 'envío sin terminar';
  if (/accept timed out/i.test(m)) return 'el otro no llegó a conectar (90 s)'; // i18n-ok: texto para el desarrollador
  return 'otro';
}
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

export class WifiDirect {
  constructor(ble) {
    this.ble = ble;
    this.status = null;          // { supported, granted, wifiOn }
    this.peers = new Set();      // nexoIds que anunciaron wd:1
    this.out = new Map();        // id → { onCreds, onDone, reject }
    this.incoming = new Map();   // id → { meta, deviceId, from, ts }
    // 06-12 (auditoría, hallazgo 10): UN turno de Wi-Fi Direct con dueño e id ({ dir: 'out'|'in', id, at }) en vez del booleano «busy».
    // Antes send() ponía busy sin mirar (dos envíos a la vez: el primero en terminar lo soltaba con el otro en marcha) y el tope de 120 s de
    // una recepción lo soltaba aunque el turno ya fuera de otra transferencia. Ahora solo lo suelta quien lo tiene (por su id), al llegar
    // el aviso de fin; `busy` queda como lectura (y compatibilidad) y los que esperan a que quede libre se enteran por _onLibre.
    this.turno = null;
    this._libres = [];
    this.denied = false;         // el permiso se pidió y no se concedió
    this.failUntil = {};         // nexoId → hasta cuándo no se intenta (falló)
    this._asked = false;
    this._listener = null;
    this.peerWifiOff = new Map(); // 01-12: nexoId → hasta cuándo se da por APAGADO su Wi-Fi (lo dijo: kx «wo», aviso «ws» o un «no» por Wi-Fi apagado)
    this.wdReady = new Map();    // paso 2: nexoId → hasta cuándo ÉL tiene su grupo preparado para mí (lo dice con «ws» rd)
    this.listo = new WdListo(this);
    this.tarjeta = new WifiTarjeta(this); // F-140
  }

  init() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.wifiDirectStatus !== 'function') return Promise.resolve(null);
    if (!self._listener && typeof pl.addListener === 'function') {
      self._listener = pl.addListener('onWifiDirectReceived', function(ev) { self._onReceived(ev); });
      // 01-12 (diagnósticos 24-11 y 28-11: 9/17 y 0/6, casi todo con el Wi-Fi del OTRO apagado): el nativo avisa al encender/apagar
      // el Wi-Fi (sin red no cambia el tipo de red y nadie se enteraba); se les dice a los de cerca para que no ofrezcan en vano
      try { pl.addListener('onWifiStateChanged', function(ev) { self.tarjeta.avisoMiWifi(!!(ev && ev.wifiOn)); }); } catch (e) {}
    }
    return pl.wifiDirectStatus().then(function(st) {
      self.status = st || null;
      if (st && st.granted) self.denied = false;
      if (st && st.supported) console.log('[WIFI-DIRECT] Disponible' + (st.granted ? '' : ' (falta permiso)') + (st.wifiOn ? '' : ', Wi-Fi apagado'));
      return st;
    }).catch(function() { return null; });
  }

  supported() { return !!(this.status && this.status.supported) && !this.denied; }
  // 01-12: mi Wi-Fi cambió (aviso del nativo): estado al día y aviso «ws» por cada enlace Bluetooth directo con quien tiene Wi-Fi Direct
  _onMyWifi(on) {
    var was = this.status ? this.status.wifiOn : undefined;
    this.status = Object.assign({}, this.status || {}, { wifiOn: on });
    this._statusAt = Date.now(); this.tarjeta.miWifi(on, was !== on);
    if (was === on) return;
    console.log('[WIFI-DIRECT] Mi Wi-Fi ' + (on ? 'encendido' : 'APAGADO') + ': se avisa a los de cerca'); // i18n-ok: registro
    var self = this, sent = {};
    if (on) { try { var bf = self.ble && self.ble.bigFiles; if (bf && bf._wait) Object.keys(bf._wait).forEach(function(id) { var c = bf.st && bf.st[id]; if (c && c.state === 'waitwifi' && c.nx) bf.retryNow(c.nx, id); }); } catch (e) {} }
    this.peers.forEach(function(nx) {
      var dev = null;
      try { dev = self._btDev(nx); } catch (e) {}
      if (!dev || sent[_mac(dev)] || !self._directReady(dev)) return;
      sent[_mac(dev)] = 1;
      self._ctl(dev, { type: 'ws', on: on ? 1 : 0 }).catch(function() {});
    });
  }
  // Con TTL: si su «encendido» se perdió, como mucho una oferta en vano cada PEER_WIFI_OFF_TTL_MS (y su «no» lo vuelve a marcar)
  _peerOff(nx) { var u = this.peerWifiOff.get(nx) || 0; if (u && u < Date.now()) { this.peerWifiOff.delete(nx); return false; } return u > 0; }
  // 01-12: el Wi-Fi del otro (para Wi-Fi Direct). Al encenderse, lo que esperaba su Wi-Fi (archivos grandes) se reintenta ya.
  notePeerWifi(nexoId, on) {
    var nx = _nid(nexoId);
    if (!nx) return;
    var had = this._peerOff(nx);
    if (on) this.peerWifiOff.delete(nx); else this.peerWifiOff.set(nx, Date.now() + PEER_WIFI_OFF_TTL_MS);
    this.tarjeta.suWifi(nx, on, had);
    if (had === !on) return;
    console.log('[WIFI-DIRECT] ' + nx + ' tiene el Wi-Fi ' + (on ? 'encendido: Wi-Fi Direct otra vez' : 'APAGADO: sin Wi-Fi Direct con él hasta que lo encienda')); // i18n-ok: registro
    if (on) { try { var bf = this.ble && this.ble.bigFiles; if (bf && bf._wait) Object.keys(bf._wait).forEach(function(id) { var c = bf.st && bf.st[id]; if (c && c.state === 'waitwifi' && _nid(c.nx) === nx) bf.retryNow(nx, id); }); } catch (e) {} }
  }
  // Falló con este contacto: un rato todo por Bluetooth (no se deja nada esperando a Wi-Fi Direct)
  // 06-12 (hallazgo 11): `why` = el error (con código) o su texto (respaldo); castigo por código y creciente con la racha (wdCastigoMs)
  noteFail(nexoId, why) {
    var nx = _nid(nexoId);
    if (!nx) return;
    var code = wdCodigo(why), now = Date.now();
    this._racha = this._racha || {};
    var r0 = this._racha[nx], n = r0 && now - r0.at < RACHA_MS ? r0.n + 1 : 1;
    this._racha[nx] = { n: n, at: now };
    this._dropWdReady(nx);       // si falló, el «preparado» ya no vale
    var ms = wdCastigoMs(code, n);
    if (!ms) { console.log('[WIFI-DIRECT] Con ' + nx + ' falló (' + code + ', n.º ' + n + '): sin castigo'); return; } // i18n-ok: registro
    this.failUntil[nx] = Math.max(this.failUntil[nx] || 0, now + ms);
    console.warn('[WIFI-DIRECT] Con ' + nx + ' no funcionó (' + code + (n > 1 ? ', n.º ' + n : '') + '): por Bluetooth durante ' + (ms < 60000 ? Math.round(ms / 1000) + ' s' : Math.round(ms / 60000) + ' min')); // i18n-ok: registro
  }
  _noteOk(nexoId) { var nx = _nid(nexoId); if (nx && this._racha) delete this._racha[nx]; this.tarjeta.bien(nx); }
  _perdona(nx) { delete this.failUntil[nx]; if (this._racha) delete this._racha[nx]; } // F-140: «Reintentar»
  // 3013: estado al día antes de cada intento (¿sigue el Wi-Fi encendido? ¿se concedió el permiso?)
  _refreshStatus() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.wifiDirectStatus !== 'function') return Promise.resolve(self.status);
    if (self._statusAt && Date.now() - self._statusAt < STATUS_FRESH_MS) return Promise.resolve(self.status);
    return pl.wifiDirectStatus().then(function(st) {
      if (!st) return self.status;
      var was = self.status ? self.status.wifiOn : undefined;
      self.status = Object.assign({}, self.status || {}, st);
      self._statusAt = Date.now();
      if (st.granted) self.denied = false;
      if (was !== undefined && was !== st.wifiOn) console.log('[WIFI-DIRECT] Wi-Fi ' + (st.wifiOn ? 'encendido: Wi-Fi Direct disponible otra vez' : 'apagado'));
      return self.status;
    }).catch(function() { return self.status; });
  }
  // 3013: Wi-Fi apagado (aquí o en el otro teléfono): al registro siempre; aviso al usuario como mucho una vez por minuto
  // 24-11 (dueño, 3b): con un archivo grande el aviso es otro (no va por Bluetooth: espera y se manda solo al encender el Wi-Fi) y
  // se repite poco (el archivo reintenta solo cada ~15 s)
  _wifiOffNote(peerSide, big, nx, modo) { // modo (wifi_tarjeta.js modoAviso): 'no' = a nadie, 'grupo' = sin tarjeta
    console.warn('[WIFI-DIRECT] Wi-Fi APAGADO en ' + (peerSide ? 'el otro teléfono' : 'este teléfono') + ': va por Bluetooth (Wi-Fi Direct necesita el Wi-Fi encendido, aunque no haya red)');
    var visto = modo === 'no' || (!modo && this.tarjeta.noPudo(nx, peerSide ? 'otro' : 'yo', big)); // F-140: sin tarjeta, el aviso corto
    var now = Date.now(), k = (peerSide ? 'peer' : 'me') + (big ? ':big' : '');
    this._offNoteAt = this._offNoteAt || {};
    if (now - (this._offNoteAt[k] || 0) < (big ? WIFI_OFF_NOTE_BIG_MS : WIFI_OFF_NOTE_MS)) return;
    this._offNoteAt[k] = now;
    try { if (typeof window !== 'undefined' && typeof CustomEvent === 'function') window.dispatchEvent(new CustomEvent('nexo:wd:wifiOff', { detail: { peer: !!peerSide, big: !!big, visto: visto } })); } catch (e) {}
  }
  // 3272: aviso al usuario de por qué este archivo va por Bluetooth (peer = la causa está en el OTRO teléfono)
  _aviso(kind, peer, grande) {
    var txt = _avisoText(kind, peer, grande);
    if (!txt) return;
    console.warn('[WIFI-DIRECT] Aviso al usuario (' + kind + (peer ? ', el otro' : ', este') + '): ' + txt); // i18n-ok: registro
    var now = Date.now(), k = kind + (peer ? ':peer' : ':me');
    this._avisoAt = this._avisoAt || {};
    if (now - (this._avisoAt[k] || 0) < AVISO_MS) return;
    this._avisoAt[k] = now;
    try { _showToast(txt, 'warn'); } catch (e) {}
  }
  _avisoErr(e, mine, size, nx, modo) {  // mine = el error lo vimos nosotros (si viene de «el otro no puede (…)», la causa es del otro teléfono)
    var k = _avisoKind(e), grande = size > BT_MAX_CHARS;
    if (modo === 'no') return;
    if (modo) nx = '';
    if (/^WD_NO_(ACK|ANSWER|CREDS)$/.test(wdCodigo(e))) this.tarjeta.noPudo(nx, 'mudo', grande); // F-140
    if (!k) return;
    var peer = !mine || /el otro no puede/i.test(String((e && e.message) || ''));
    if (k === 'perm' && this.tarjeta.noPudo(nx, peer ? 'permiso_otro' : 'permiso', grande)) return;
    this._aviso(k, peer, grande);
  }
  _cooling(nx) { return (this.failUntil[nx] || 0) > Date.now(); }
  unmarkPeer(nexoId) { var nx = _nid(nexoId); this._dropWdReady(nx); if (nx && this.peers.delete(nx)) console.log('[WIFI-DIRECT] ' + nx + ' ya no lo tiene disponible'); }
  markPeer(nexoId) { var nx = _nid(nexoId); if (nx && !this.peers.has(nx)) { this.peers.add(nx); console.log('[WIFI-DIRECT] ' + nx + ' también lo tiene'); this._maybeAskPerm(); } }
  // P8 (dueño 01-11): ¿pedir ahora el permiso de Wi-Fi Direct de forma proactiva? Sí si: este teléfono lo soporta, aún no
  // está concedido, no se denegó, y no se ha pedido ya (ni lazy ni proactivo) en esta sesión. (función pura, para la prueba)
  _shouldAskPermNow() {
    if (!this.supported() || this.denied || this._asked || this._permProactive) return false;
    if (this.status && this.status.granted) return false;
    return true;
  }
  // P8: lanza la petición del permiso una vez, con un pequeño retraso (no al conectar), para tenerlo listo antes de la 1ª
  // transferencia grande. El throttle real (self._asked) y el timeout están en _ensurePermission.
  _maybeAskPerm() {
    if (!this._shouldAskPermNow()) return;
    this._permProactive = true;
    var self = this;
    setTimeout(function() { self._ensurePermission().catch(function() {}); }, PERM_PROACTIVE_DELAY_MS);
  }

  _ackWait(st, fileId, offerTimer, reject, offerMs) {
    var self = this, vivo = function() { return !st.acked && self.out.get(fileId) === st; };
    if (!offerMs) setTimeout(function() { if (vivo() && st.otra) st.otra(); }, 3000); // F-107 (S24 28-12): la oferta o su acuse se perdió: otra vez, una sola; quien ya la tiene repite el acuse
    setTimeout(function() {
      if (!vivo()) return;
      clearTimeout(offerTimer); self.out.delete(fileId);
      console.warn('[WIFI-DIRECT] ' + fileId + ': la oferta no tuvo acuse en ' + OFFER_ACK_MS / 1000 + ' s → otro camino'); // i18n-ok: registro
      reject(_err('sin acuse', 'WD_NO_ACK'));
    }, Math.min(OFFER_ACK_MS, offerMs || OFFER_ACK_MS));
  }
  _nexoOf(deviceId) { return _nid(this.ble && this.ble._macToNexoId && this.ble._macToNexoId.get(_mac(deviceId))); }
  // S2 (seguridad 3341, E-2): las credenciales 'wa' solo valen selladas en C1 por la clave GUARDADA de este par, para mí y para esta
  // transferencia (o, mientras dure, en E1 de un par sin 'c1' con su clave guardada). Antes cualquiera que supiera mi pública me daba
  // credenciales de SU grupo y yo le mandaba el archivo.
  _openCreds(c, deviceId, peer, fileId) {
    var nx = _nid(peer || this._nexoOf(deviceId)), key = this.ble && this.ble.ackSystem && this.ble.ackSystem._peerKey(deviceId, nx);
    // S16 (R-5): SIN clave guardada del par el control valía de cualquier emisor (patrón X): no se acepta; el envío sigue por el siguiente camino
    if (!key) return Promise.reject(_err('sin clave guardada de ' + nx, 'WD_NO_KEY')); // i18n-ok
    return e2eOpenControl('wa', nx, _nid(this.ble && this.ble.localNexoId), c, { fromPub: key || null, id: fileId, c1: e2ePeerC1(nx) }).then(function(r) { return r.obj; });
  }
  // Auditoría 23-11 (T-E1): una respuesta ('wa'/'wn'/'wf') solo vale si llega por el MISMO enlace al que se ofreció (la misma
  // dirección o, si el Bluetooth la ve por el otro lado de la conexión, la del mismo NEXO). Antes valía desde cualquier enlace.
  _sameLink(a, b) {
    if (_mac(a) && _mac(a) === _mac(b)) return true;
    var na = this._nexoOf(a);
    return !!na && na === this._nexoOf(b);
  }
  // T-E1: el nativo tiene el socket abierto esperando esto: ok = ya se pudo leer (manda el byte de «recibido», la entrega de quien
  // envía); no = no se pudo (cierra sin confirmar: quien envía sigue por Bluetooth, no lo da por entregado)
  _nativeAck(id, ok) {
    var pl = _plugin();
    if (pl && typeof pl.wifiDirectCancel === 'function') { try { pl.wifiDirectCancel({ transferId: id, ack: ok ? 1 : 0 }).catch(function() {}); } catch (e) {} }
  }

  // 06-12 (auditoría, hallazgo 1): el enlace Bluetooth DIRECTO con este contacto (nunca «lan:»/«net:»). Antes se usaba el camino
  // elegido para mensajes (_resolveDeviceIdForNexoId), que con el contacto solo por internet da «net:nx», listo para chatear: Wi-Fi Direct
  // se daba por alcanzable con alguien a kilómetros y el archivo grande se ofrecía por internet, esperaba y fallaba.
  _btDev(nexoId) {
    var b = this.ble;
    return b && typeof b._bleReadyFor === 'function' ? (b._bleReadyFor(_nid(nexoId)) || null) : null;
  }
  // Enlace que no es Bluetooth directo (Wi-Fi local o internet): por ahí no se negocia Wi-Fi Direct (hace falta tenerlo al lado)
  _notDirect(deviceId) { var d = String(deviceId || '').toLowerCase(); return /^(lan|net):/.test(d) || /^(lan|net)nx[0-9a-z]{8}$/.test(d); }

  _directReady(deviceId) {
    if (this._notDirect(deviceId)) return false;
    var st = this.ble && typeof this.ble._getDeviceState === 'function' ? this.ble._getDeviceState(deviceId) : null;
    return !!(st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready'));
  }

  // ¿Se puede usar con este contacto ahora? (los dos lo tienen y hay enlace Bluetooth directo)
  // 3260: ignoreCool = para un archivo GRANDE que no tiene otro camino, el castigo por un fallo reciente no debe cerrarle la puerta
  // (sin eso un solo fallo de Wi-Fi Direct dejaba el archivo de 150 MB «sin camino» durante 2–10 min en vez de volver a intentarlo)
  canReach(nexoId, ignoreCool) {
    var nx = _nid(nexoId);
    if (!this.supported() || !this.peers.has(nx) || (!ignoreCool && this._cooling(nx)) || !this.ble) return false;
    // 3013: con el Wi-Fi apagado no hay Wi-Fi Direct (el estado se refresca solo, sin esperar)
    if (!this._statusAt || Date.now() - this._statusAt > 15000) this._refreshStatus();
    if (this.status && this.status.wifiOn === false) return false;
    if (!ignoreCool && this._peerOff(nx)) return false;   // 01-12 (un archivo grande sí lo intenta: espera su Wi-Fi)
    var dev = this._btDev(nx);
    return !!dev && this._directReady(dev);
  }

  // 3258: ¿por qué Wi-Fi Direct sí o no para este archivo? (para los contadores del día; pura, sin efectos)
  _whyNot(deviceId, bytes, big) {
    if (!this.status || !this.status.supported) return { no: 'este teléfono no lo tiene' }; // i18n-ok: texto para el desarrollador
    if (this.denied) return { no: 'sin permiso' };
    if (!big && bytes > WD_MAX_BYTES) return { no: 'demasiado grande (va como archivo grande)' };
    if (this.busy) return { no: 'ocupado con otra transferencia' };
    var nx = this._nexoOf(deviceId);
    // 3341: ya hay Wi-Fi local con él por la red de un grupo de Wi-Fi Direct (192.168.49.x): montar otro grupo lo tiraría (y con él un archivo
    // grande que vaya por ahí); el archivo va por ese Wi-Fi, igual de rápido
    try { if (this.ble && this.ble.lan && this.ble.lan.canReach(nx) && this.ble.lan._wdAddr(nx)) return { no: 'ya hay Wi-Fi local por un grupo de Wi-Fi Direct' }; } catch (e) {} // i18n-ok: texto para el desarrollador
    if (!this.peers.has(nx)) return { no: 'el otro no lo anuncia' }; // i18n-ok: texto para el desarrollador
    if (this._cooling(nx)) return { no: 'castigo por un fallo reciente' }; // i18n-ok: texto para el desarrollador
    if (this.status.wifiOn === false) return { no: 'Wi-Fi apagado aquí' };
    if (!big && this._peerOff(nx)) return { no: 'Wi-Fi apagado en el otro' }; // i18n-ok: texto para el desarrollador
    if (!this._directReady(deviceId)) return { no: 'sin enlace Bluetooth directo' };
    if (big) return { use: 'archivo grande' }; // un archivo grande no depende del tamaño mínimo
    var w = this._contraBt(deviceId, bytes, nx); // F5 (07-12): la MISMA decisión que eligible (elegir.js, wdContraBt)
    return w.use ? { use: w.por } : { no: w.por };
  }
  // 3261: el contacto está en línea por internet (el camino elegido) Y cerca por Bluetooth (enlace directo listo): ¿este archivo llega
  // antes por Wi-Fi Direct? Devuelve { use, dev (el enlace Bluetooth por el que se arma), tNet, tWd } o null si Wi-Fi Direct no se puede.
  // Hallazgo que lo motiva (19-11): con el contacto en línea por internet un archivo nunca probaba Wi-Fi Direct (foto: 25 s; aquí ≈ 3 s).
  planFor(nexoId, bytes) {
    var nx = _nid(nexoId);
    if (!this.supported() || this.busy || !(bytes >= WD_MIN_BYTES) || bytes > WD_MAX_BYTES) return null;
    var off = this.status && this.status.wifiOn === false ? 'yo' : this._peerOff(nx) ? 'otro' : '';
    if (!this.peers.has(nx) || this._cooling(nx)) return null;
    var dev = (this.ble && typeof this.ble._bleReadyFor === 'function') ? this.ble._bleReadyFor(nx) : null;
    if (!dev || !this._directReady(dev)) return null;
    // 07-12 (C1): aquí solo se ve si Wi-Fi Direct SE PUEDE (arriba); si va antes que internet lo decide elegir() (src/core/ruta/elegir.js):
    // P3 (batería baja aquí o en él con internet → no se monta el grupo) y los tiempos de 3261 (wdPlan), con los hechos de ahora
    var kbps = null, est = null;
    try { kbps = (typeof window !== 'undefined' && typeof window.NEXO_recentSpeed === 'function') ? window.NEXO_recentSpeed('internet', 'out') : null; } catch (e) {}
    try { var cal = this.ble && this.ble.calidad; if (cal) est = { mio: cal.miEst(), suyo: cal.estDe(nx) }; } catch (eP3) {}
    var pres = false; try { var nt = this.ble && this.ble.net; pres = !!(nt && typeof nt.elPrestado === 'function' && nt.elPrestado(nx)); } catch (eP) {}
    var ru = elegir({ net: true, wd: true, tiempo: { bytes: bytes, netKbps: kbps, wdSetupS: _wdSetupS() }, est: est, elPrestado: pres }, 'file');
    if (off) { if (ru.plan && ru.orden[0] === 'wd') this.tarjeta.noPudo(nx, off); return null; } // F-140: habría ido por aquí
    if (!ru.plan) { var why = ru.motivo.replace(/^wd: /, '').replace(/: por internet$/, ''); console.log('[WIFI-DIRECT] ' + nx + ': ' + why + ' → por internet'); _noteWd('no', { why: why }); return null; } // i18n-ok: registro
    var p = ru.plan;
    p.use = ru.orden[0] === 'wd'; p.dev = dev; p.netKbps = kbps;
    console.log('[WIFI-DIRECT] ' + nx + ' está en línea por internet y cerca por Bluetooth: ' + Math.round(bytes / 1024) + ' KB ≈ ' + p.tNet + ' s por internet (' +
      (kbps ? kbps + ' KB/s medidos' : 'sin medida: se suponen ' + NET_KBPS_PRIOR + ' KB/s') + ') y ≈ ' + p.tWd + ' s por Wi-Fi Direct → ' + (p.use ? 'Wi-Fi Direct' : 'internet')); // i18n-ok: registro
    _noteWd(p.use ? 'use' : 'no', { why: p.use ? 'más rápido que internet' : 'internet llega antes' }); // i18n-ok: texto para el desarrollador
    return p;
  }
  noteChoice(deviceId, bytes) {
    if (!(bytes >= WD_MIN_BYTES_READY)) return;
    var w = this._whyNot(deviceId, bytes);
    _noteWd(w.no ? 'no' : 'use', { why: w.no || w.use });
  }

  // ¿Wi-Fi Direct para este archivo, antes que el Bluetooth de este enlace? Aquí solo se ve si SE PUEDE (soportado, libre, él lo tiene, sin
  // castigo, Bluetooth directo vivo, su Wi-Fi no apagado); si va ANTES que el Bluetooth lo decide elegir() (F5, 07-12: wdContraBt):
  // umbral dinámico (política de caminos, dueño 04-11): WD vale la pena para archivos MEDIANOS cuando el grupo ya está PREPARADO
  // (wd_listo.js) o el Bluetooth con este contacto quedó en MTU MÍNIMO (23, lentísimo: un
  // mediano son MINUTOS; diagnóstico del dueño 05-11); con el mínimo normal, no si el montaje medido hoy pesa más que el archivo (01-12).
  // Si WD falla, `_sendFileBest` cae a Bluetooth igual (nunca se pierde). Interruptor NEXO_WD_TINY para apagar el atajo del MTU mínimo.
  eligible(deviceId, bytes, modo) {
    if (this.busy || !this.supported() || bytes > WD_MAX_BYTES) return false;
    var nx = this._nexoOf(deviceId);
    var yo = this.status.wifiOn === false, frio = this._cooling(nx);
    if (!(this.peers.has(nx) && (!frio || yo || this._peerOff(nx)) && this._directReady(deviceId))) return false;
    var w = this._contraBt(deviceId, bytes, nx);
    if (w.chico) return false;
    // 01-12: su Wi-Fi está apagado (lo dijo él): ni se ofrece (antes: oferta, espera y «no» en cada archivo); aviso al usuario
    if (this._peerOff(nx)) { this._wifiOffNote(!yo, false, nx, w.use ? modo : 'no'); return false; }
    if (frio) { this._wifiOffNote(false, false, nx, w.use ? modo : 'no'); return false; } // F-140
    if (w.lento) console.log('[WIFI-DIRECT] ' + Math.round(bytes / 1024) + ' KB: montarlo hoy tarda ≈ ' + w.lento.tWd + ' s y por Bluetooth ≈ ' + w.lento.tNet + ' s → Bluetooth'); // i18n-ok: registro
    return !!w.use;
  }
  // ¿El Bluetooth de ESE enlace en MTU mínima? (hecho para elegir(); interruptor NEXO_WD_TINY)
  _btLento(deviceId) {
    var mtu = (this.ble && typeof this.ble.getMtu === 'function') ? this.ble.getMtu(deviceId) : 0;
    var tiny = (typeof window !== 'undefined' && Number(window.NEXO_TINY_MTU)) || 50;
    return ((typeof window === 'undefined') || window.NEXO_WD_TINY !== false) && mtu > 0 && mtu <= tiny;
  }
  // F5 (07-12): la decisión «Wi-Fi Direct antes que el Bluetooth para ESTE archivo» la toma elegir(); aquí solo los hechos de ahora
  // (tamaño, montaje medido hoy, el Bluetooth con ESE contacto —M4b—, grupo preparado, MTU mínima). Devuelve su wdContraBt.
  _contraBt(deviceId, bytes, nx) {
    var bt = null;
    try { bt = (typeof window !== 'undefined' && typeof window.NEXO_recentSpeed === 'function') ? window.NEXO_recentSpeed('bluetooth', 'out', nx) : null; } catch (e) {}
    var ru = elegir({ ble: true, wd: true, wdBt: { bytes: bytes, setupS: _wdSetupS(), btKbps: bt, listo: this._isWdReady(nx), btLento: this._btLento(deviceId) } }, 'file');
    return ru.wdBt || { use: false, chico: true, por: 'sin dato' };
  }

  // ----- Paso 2 (política de caminos): Wi-Fi Direct preparado antes del 1er envío, para no pagar el montaje. Quién lo pide y quién lo
  // monta: wd_listo.js (F-30); aquí, hasta cuándo vale. -----
  _isWdReady(nx) { nx = _nid(nx); var u = this.wdReady.get(nx) || 0; if (u && u < Date.now()) { this.wdReady.delete(nx); return false; } return u > 0; }
  _setWdReady(nx, ttlMs) { nx = _nid(nx); if (nx) this.wdReady.set(nx, Date.now() + (ttlMs || WD_READY_TTL_MS)); }
  _dropWdReady(nx) { nx = _nid(nx); if (nx && this.wdReady) this.wdReady.delete(nx); }
  // ¿Conviene preparar WD con este contacto ahora? (pura, para la prueba) Reusa canReach (soportado + él lo tiene + no en
  // cooldown + enlace Bluetooth DIRECTO vivo); solo si no está ya preparado. NO prepara sin BT directo (no hay por dónde
  // armarlo y no debe tocar el Wi-Fi/internet normal).
  _shouldPrepareWD(nx) { return this.canReach(nx) && !this._isWdReady(_nid(nx)); }

  _ensurePermission() {
    var self = this, pl = _plugin();
    if (self.status && self.status.granted) return Promise.resolve(true);
    if (self._preguntando) return Promise.reject(_err('Wi-Fi Direct ocupado', 'WD_BUSY')); // F-31: la pregunta sigue en pantalla: aún no es un «no»
    if (!pl || typeof pl.requestWifiDirectPermission !== 'function' || self._asked) return Promise.resolve(false);
    self._asked = self._preguntando = true;
    var timer = null;
    return Promise.race([
      pl.requestWifiDirectPermission().then(function(r) { return !!(r && r.granted); }).catch(function() { return false; }),
      new Promise(function(res) { timer = setTimeout(function() { res(null); }, PERM_TIMEOUT_MS); })
    ]).then(function(ok) {
      clearTimeout(timer); self._preguntando = false;
      if (ok === null) { self._asked = false; return false; } // sin respuesta: se puede volver a pedir
      if (self.status) self.status.granted = ok;
      if (!ok) { self.denied = true; console.warn('[WIFI-DIRECT] Permiso no concedido: todo por Bluetooth'); self._aviso('perm', false); }
      return ok;
    });
  }

  // «wn» del otro → error con código (WDP_*). Sin código (build anterior), por el texto (respaldo).
  _peerNo(why, code, deviceId) {
    var eNo = new Error('el otro no puede (' + (why || '?') + ')');
    var c = (typeof code === 'string' && /^WDP_[A-Z_]+$/.test(code)) ? code : wdCodigo(eNo);
    eNo.code = c;
    if (c === 'WDP_WIFI_OFF') { eNo.wifiOff = 'peer'; this.notePeerWifi(this._nexoOf(deviceId), false); }
    return eNo;
  }
  _ctl(deviceId, obj) {
    obj.v = 1;
    obj.from = _nid(this.ble.localNexoId);
    return this.ble._sendMessageNative(deviceId, JSON.stringify(obj), null);
  }

  get busy() { var k = this.ble && this.ble.caminos; return !!this.turno || !!(k && k.enlace && k.enlace.enDirecto()); } // F-255: una llamada va por el grupo
  set busy(v) { if (!v) this._soltar(this.turno && this.turno.dir, this.turno && this.turno.id); else if (!this.turno) this.turno = { dir: '?', id: null, at: Date.now() }; }
  // F-9 (dueño 21-12): el turno guarda con quién (nx) para que la cabecera del chat cambie su símbolo a Wi-Fi Direct mientras dura
  _tomar(dir, id, nx) {
    var t = this.turno;
    if (t && !(t.dir === dir && t.id === id)) return false;
    var nuevo = !t;
    this.turno = { dir: dir, id: id, at: Date.now(), nx: _nid(nx) };
    if (nuevo) { this.listo.gasta(dir, nx); _avisoCamino(); }
    if (dir === 'in' && this._alEntrar) this._alEntrar(); // F-89
    return true;
  }
  // F-9: ¿hay ahora una transferencia por Wi-Fi Direct con nx? (solo para el símbolo; no decide caminos)
  enCurso(nexoId) { var t = this.turno, nx = _nid(nexoId); return !!(t && nx && t.nx === nx); }
  // Suelta el turno SOLO si es de esa transferencia; avisa a quien esperaba que quedara libre
  _soltar(dir, id) {
    var t = this.turno;
    if (!t || t.dir !== dir || t.id !== id) return false;
    this.turno = null; this.listo.suelta();
    _avisoCamino();
    if (!this.incoming.size) { var l = this._libres; this._libres = []; l.forEach(function(f) { try { f(); } catch (e) {} }); }
    return true;
  }
  // Promesa que se cumple cuando no hay turno ni recepción (true) o vence `ms` (false). Sin sondear.
  _onLibre(ms) {
    var self = this;
    if (!self.turno && !self.incoming.size) return Promise.resolve(true);
    return new Promise(function(res) {
      var done = false, f = function() { if (done) return; done = true; clearTimeout(t); res(true); };
      var t = setTimeout(function() { if (done) return; done = true; self._libres = self._libres.filter(function(x) { return x !== f; }); res(false); }, ms);
      self._libres.push(f);
    });
  }

  // Envío: resuelve cuando el otro confirma que lo tiene; rechaza si hay que ir por Bluetooth
  // opts (puente a internet, parte 4: gw_link.js): { offerMs: espera corta a que el otro monte el grupo, gw: 1 (el
  // fallo lo lleva el puente: sin castigo de 10 min con un contacto), nx: con quién (puede no ser contacto) }
  send(deviceId, fileId, data, meta, opts) {
    var self = this;
    return conTurno(self, fileId, Object.assign({ deviceId: deviceId }, WD_TURNO), function(tr, callado) { return self._sendUna(deviceId, fileId, data, meta, opts, tr, callado); });
  }
  // F-89: la oferta del otro se cruzó con la nuestra y va primero la suya (turno_cruce.js); null = ocupado de verdad
  _cruce(deviceId, from, tr) { return cruce(this, deviceId, from, this.ble.localNexoId, tr); }
  _miTurno(id) { var t = this.turno; if (!t || t.dir !== 'out' || t.id !== id) throw _err('cedo el turno', 'WD_CEDIDO'); return t; } // i18n-ok: registro
  _sendUna(deviceId, fileId, data, meta, opts, tr, callado) {
    var self = this, o = opts || {};
    var peer = o.nx || self._nexoOf(deviceId);
    if (!(self.ble && self.ble.ackSystem && self.ble.ackSystem._peerKey(deviceId, _nid(peer)))) return Promise.reject(_err('sin clave guardada de ' + _nid(peer), 'WD_NO_KEY')); // i18n-ok // S16 c1: sin clave del par no se ofrece (el 'wa' no valdría): sigue por el siguiente camino al instante, sin pagar la oferta
    if (!self._tomar('out', fileId, peer)) return Promise.reject(_err('Wi-Fi Direct ocupado', 'WD_BUSY')); // 06-12 (hallazgo 10): antes, sin mirar
    self.turno.tr = !!tr; self.turno.gw = !!o.gw;
    var hosted = false, gMhz = 0;
    var t0 = Date.now();
    var pw = _wdPowerStart();
    if (!tr) _noteWd('try', { dir: 'out' });
    return self._ensurePermission().then(function(ok) {
      if (!ok) throw _err('sin permiso de Wi-Fi Direct', 'WD_PERM');
      return self._refreshStatus();
    }).then(function(ws) {
      if (ws && ws.wifiOn === false) throw _err('Wi-Fi apagado en este teléfono', 'WD_WIFI_OFF', { wifiOff: 'me' });
      var turno = self._miTurno(fileId);
      return new Promise(function(resolve, reject) {
        var st = { reject: reject, deviceId: deviceId };
        var offerTimer = setTimeout(function() { self.out.delete(fileId); reject(_sinCreds(st)); }, o.offerMs || OFFER_TIMEOUT_MS);
        self._ackWait(st, fileId, offerTimer, reject, o.offerMs);
        st.onNo = function(why, code) { hosted = false; clearTimeout(offerTimer); self.out.delete(fileId); var eNo = self._peerNo(why, code, deviceId); reject(eNo); };
        st.ceder = function(sinOferta) { clearTimeout(offerTimer); self.out.delete(fileId); reject(_err('cedo el turno', 'WD_CEDIDO', { sinOferta: sinOferta })); }; // i18n-ok: registro
        st.onCreds = function(c) {
          clearTimeout(offerTimer); turno.fija = true; st.ceder = null;
          var tCreds = Date.now();
          st.onDone = function() {}; // 'wf' llega después; la entrega ya la confirmó el socket
          self._openCreds(c, deviceId, peer, fileId).then(function(cr) {
            console.log('[WIFI-DIRECT] Enviando ' + fileId + ' (' + Math.round(data.length / 1024) + ' KB) a ' + peer);
            // Tope: unirse al grupo (~20 s) + el contenido a WD_BACKSTOP_BPMS + lo que el otro tarda en descifrarlo antes de confirmar (T-E1)
            var sendTimer = null; gMhz = cr.f;
            return Promise.race([
              _plugin().wifiDirectSend({ ssid: cr.s, passphrase: cr.p, port: cr.o, transferId: fileId, data: data, token: typeof cr.t === 'string' ? cr.t : '', jsTs: Date.now() }),
              new Promise(function(res, rej) { sendTimer = setTimeout(function() { rej(_err('envío sin terminar', 'WD_SEND_STUCK')); }, 30000 + WD_ACK_WAIT_MS + Math.round(data.length / WD_BACKSTOP_BPMS)); })
            ]).then(function(v) { clearTimeout(sendTimer); return v; }, function(e) { clearTimeout(sendTimer); throw e; });
          }).then(function(res) {
            var sec = function(ms) { return Math.round((ms || 0) / 100) / 10 + ' s'; };
            // Fases: oferta→credenciales (el otro crea el grupo), paso de datos a Android, unirse al grupo, envío
            console.log('[WIFI-DIRECT] ' + fileId + ' fases: grupo del otro ' + sec(tCreds - t0) + ', a Android ' + sec(res && res.bridgeMs) +
              ', unirse ' + sec(res && res.joinMs) + ', envío ' + sec(res && res.xferMs) + ' (' + Math.round((data.length / 1024) / Math.max(0.1, ((res && res.xferMs) || 1) / 1000)) + ' KB/s)');
            // 3258: tiempos del día (quien envía): unirse, velocidad pura, Wi-Fi normal, «conexión lista»
            if (res && res.joinMs >= 0) _noteWd('join', { ms: res.joinMs });
            if (res && res.xferMs > 0) _noteWd('xfer', { bytes: data.length, ms: res.xferMs });
            if (res && typeof res.apStart === 'number') _noteWd('ap', { before: res.apStart, after: res.apJoined });
            if (!self.listo.conListo) _noteConn((tCreds - t0) + ((res && res.joinMs) || 0));
            self.out.delete(fileId);
            resolve();
          }).catch(function(e) { self.out.delete(fileId); reject(e); });
        };
        self.out.set(fileId, st);
        var wire = Object.assign({}, meta);
        if (wire.xs) { delete wire.caption; delete wire.once; } delete wire.rp; // 4A (23-11): con el sello (xs), el comentario y «ver una vez» no van en claro en la oferta
        turno.ofrecida = true;
        hosted = true;   // desde aquí el otro puede estar montando (o tener montado) el grupo para esto
        var of = { type: 'wq', id: fileId, tr: tr ? 1 : 0, size: data.length, meta: wire, pk: e2eMyPublicKey() }; st.otra = function() { self._ctl(deviceId, of).catch(function() {}); };
        self._ctl(deviceId, of).catch(function(e) { hosted = false; clearTimeout(offerTimer); self.out.delete(fileId); reject(e); });
      });
    }).then(function() {
      self._soltar('out', fileId);
      self._noteOk(peer);
      _noteWd('ok', _conCanal({ dir: 'out', act: Date.now() - t0 }, self, gMhz));
      _wdPowerEnd(pw, 'envío ' + fileId, true);
      console.log('[WIFI-DIRECT] ' + fileId + ' entregado en ' + Math.round((Date.now() - t0) / 100) / 10 + ' s');
      try { if (typeof window.NEXO_noteSpeed === 'function') window.NEXO_noteSpeed('wifi-direct', 'out', Math.round(String(data || '').length * 3 / 4), Date.now() - t0, peer || deviceId); } catch (e) {} // 3081; M4b: y con ESE contacto
    }, function(e) {
      self._soltar('out', fileId);
      if (hosted) self._cancelPeer(deviceId, fileId);
      if (callado(e)) { _wdPowerEnd(pw, 'turno ' + fileId, false); console.log('[WIFI-DIRECT] ' + fileId + ': ' + (e.code === 'WD_CEDIDO' ? 'el otro ofreció uno a la vez y va primero el suyo; luego sale este' : 'el otro aún cierra lo anterior; se le vuelve a ofrecer')); throw e; } // i18n-ok: registro (F-89: no es un fallo)
      _noteWd('fail', _conCanal({ dir: 'out', cause: _wdCause(e), act: Date.now() - t0 }, self, gMhz, e));
      _wdPowerEnd(pw, 'envío ' + fileId, false);
      console.warn('[WIFI-DIRECT] ' + fileId + ': ' + (e && e.message) + ' → por Bluetooth');
      // 3013: Wi-Fi apagado (aquí, o lo dijo el otro, o lo dijo Android al unirse) no es un fallo de Wi-Fi Direct: sin castigo
      if (e && (e.wifiOff || e.code === 'WD_WIFI_OFF')) { if (!o.gw) self._wifiOffNote(e.wifiOff === 'peer', false, peer, modoAviso(fileId, meta)); }
      else { if (!o.gw) self._avisoErr(e, true, String(data || '').length, peer, modoAviso(fileId, meta)); if (!o.gw) self.noteFail(peer, e); }
      throw e;
    });
  }

  // Archivo grande ya cifrado en disco (big_file.js): misma negociación; el contenido va de disco a disco
  sendBig(deviceId, fileId, size, grp) { // grp (F-7a): de un grupo, sin ms:1 (su oferta no va sellada en el 1-a-1)
    var self = this;
    return conTurno(self, fileId, Object.assign({ deviceId: deviceId }, WD_TURNO), function(tr, callado) { return self._sendBigUna(deviceId, fileId, size, grp, tr, callado); });
  }
  _sendBigUna(deviceId, fileId, size, grp, tr, callado) {
    var self = this, peer = self._nexoOf(deviceId);
    if (!(self.ble && self.ble.ackSystem && self.ble.ackSystem._peerKey(deviceId, _nid(peer)))) return Promise.reject(_err('sin clave guardada de ' + _nid(peer), 'WD_NO_KEY')); // i18n-ok // S16 c1: sin clave del par no se ofrece (el 'wa' no valdría): sigue por el siguiente camino al instante, sin pagar la oferta
    if (!self._tomar('out', fileId, peer)) return Promise.reject(_err('Wi-Fi Direct ocupado', 'WD_BUSY'));
    self.turno.tr = !!tr;
    var hosted = false, gMhz = 0;
    var t0 = Date.now();
    var pw = _wdPowerStart();
    if (!tr) _noteWd('try', { dir: 'out' });
    return self._ensurePermission().then(function(ok) {
      if (!ok) throw _err('sin permiso de Wi-Fi Direct', 'WD_PERM');
      return self._refreshStatus();
    }).then(function(ws) {
      if (ws && ws.wifiOn === false) throw _err('Wi-Fi apagado en este teléfono', 'WD_WIFI_OFF', { wifiOff: 'me' });
      var turno = self._miTurno(fileId);
      return new Promise(function(resolve, reject) {
        var st = { deviceId: deviceId };
        var offerTimer = setTimeout(function() { self.out.delete(fileId); reject(_sinCreds(st)); }, OFFER_TIMEOUT_MS);
        self._ackWait(st, fileId, offerTimer, reject, 0);
        st.onNo = function(why, code) { hosted = false; clearTimeout(offerTimer); self.out.delete(fileId); var eNo = self._peerNo(why, code, deviceId); reject(eNo); };
        st.ceder = function(sinOferta) { clearTimeout(offerTimer); self.out.delete(fileId); reject(_err('cedo el turno', 'WD_CEDIDO', { sinOferta: sinOferta })); }; // i18n-ok: registro
        st.onCreds = function(c) {
          clearTimeout(offerTimer); turno.fija = true; st.ceder = null;
          var tCreds = Date.now();
          st.onDone = function() {};
          self._openCreds(c, deviceId, peer, fileId).then(function(cr) {
            if (!cr.t) throw new Error('sin token'); gMhz = cr.f;
            return _plugin().wifiDirectSend({ ssid: cr.s, passphrase: cr.p, port: cr.o, transferId: fileId, bigToken: cr.t, jsTs: Date.now() });
          }).then(function(res) {
            // 3258: lo mismo que en send(): unirse, velocidad pura, Wi-Fi normal, «conexión lista»
            if (res && res.joinMs >= 0) _noteWd('join', { ms: res.joinMs });
            if (res && res.xferMs > 0 && res.bytes > 0) _noteWd('xfer', { bytes: res.bytes, ms: res.xferMs });
            if (res && typeof res.apStart === 'number') _noteWd('ap', { before: res.apStart, after: res.apJoined });
            if (!self.listo.conListo) _noteConn((tCreds - t0) + ((res && res.joinMs) || 0));
            self.out.delete(fileId); resolve(res);
          }, function(e) { self.out.delete(fileId); reject(e); });
        };
        self.out.set(fileId, st);
        turno.ofrecida = true; hosted = true;
        var of = { type: 'wq', id: fileId, tr: tr ? 1 : 0, size: size, big: 1, ms: grp ? 0 : 1, meta: {}, pk: e2eMyPublicKey() }; st.otra = function() { self._ctl(deviceId, of).catch(function() {}); }; self._ctl(deviceId, of).catch(function(e) { hosted = false; clearTimeout(offerTimer); self.out.delete(fileId); reject(_err('la oferta no salió: ' + (e && e.message), 'WD_NO_ACK')); }); // i18n-ok: registro // F-131: big_file espera y reintenta
      });
    }).then(function(r) { self._soltar('out', fileId); self._noteOk(peer); _noteWd('ok', _conCanal({ dir: 'out', act: Date.now() - t0 }, self, gMhz)); _wdPowerEnd(pw, 'envío grande ' + fileId, true); return r; }, function(e) {
      self._soltar('out', fileId);
      if (hosted) self._cancelPeer(deviceId, fileId);
      if (callado(e)) { _wdPowerEnd(pw, 'turno ' + fileId, false); console.log('[WIFI-DIRECT] ' + fileId + ': ' + (e.code === 'WD_CEDIDO' ? 'el otro ofreció uno a la vez y va primero el suyo; luego sale este' : 'el otro aún cierra lo anterior; se le vuelve a ofrecer')); throw e; } // i18n-ok: registro (F-89: no es un fallo)
      _noteWd('fail', _conCanal({ dir: 'out', cause: _wdCause(e), act: Date.now() - t0 }, self, gMhz, e));
      _wdPowerEnd(pw, 'envío grande ' + fileId, false);
      console.warn('[WIFI-DIRECT] Archivo grande ' + fileId + ': ' + (e && e.message));
      // Cortado a mitad (WD_SEND: se alejó, se apagó…): Wi-Fi Direct sí funciona con él; se puede reintentar ya
      // (3013: Wi-Fi apagado tampoco es un fallo de Wi-Fi Direct)
      if (e && (e.wifiOff || e.code === 'WD_WIFI_OFF')) self._wifiOffNote(e.wifiOff === 'peer', true, peer, grp ? 'grupo' : '');
      else { self._avisoErr(e, true, Infinity, peer, grp ? 'grupo' : ''); if (!(e && e.code === 'WD_SEND')) self.noteFail(peer, e); }
      throw e;
    });
  }

  // Fin de un archivo grande recibido (lo avisa big_file.js): libera Wi-Fi Direct para otra transferencia
  // 3258: también anota cómo terminó un archivo grande recibido (ok o con su causa) y cuánto tardó de principio a fin
  bigFinished(id, ok, error) {
    var inc = this.incoming.get(id);
    if (!this.incoming.delete(id)) return;
    this._soltar('in', id);
    if (inc) _wdPowerEnd(inc.pw, 'recepción grande ' + id, !(ok === false || error));
    if (ok === false || error) _noteWd('fail', _conCanal({ dir: 'in', cause: _wdCause({ message: error }), act: Date.now() - ((inc && inc.ts) || Date.now()) }, this, inc && inc.g));
    else _noteWd('ok', _conCanal({ dir: 'in', act: Date.now() - ((inc && inc.ts) || Date.now()) }, this, inc && inc.g));
  }

  // Paquetes de control (llegan por Bluetooth). true si era de Wi-Fi Direct.
  handle(p, deviceId) {
    var self = this;
    if (!p || !/^w[qanfxsk]$/.test(p.type || '')) return false;
    // 01-12: «mi Wi-Fi se encendió / apagó» (de quien está al otro lado de ESTE enlace)
    if (p.type === 'ws') { self.notePeerWifi(self._nexoOf(deviceId), p.on === 1); self.listo.recibe(p, deviceId, self._nexoOf(deviceId)); self.tarjeta.recibe(p, deviceId, self._nexoOf(deviceId)); return true; }
    var id = String(p.id || '');
    if (!id) return true;
    var st = self.out.get(id);
    if (/^w[anfk]$/.test(p.type) && st && !self._sameLink(st.deviceId, deviceId)) { console.warn('[WIFI-DIRECT] ' + id + ': respuesta por otro enlace: ignorada'); return true; }
    if (p.type === 'wk') { if (st) st.acked = true; return true; }
    if (p.type === 'wa') { if (st) st.acked = true; if (st && st.onCreds) st.onCreds(p.c); return true; }
    if (p.type === 'wn') { if (st) st.acked = true; if (p.tu === 1 && st && st.ceder && self.turno && self.turno.id === id) cede(self, true); else if (st && st.onNo) st.onNo(p.why, p.code); return true; } // F-89: tu = «voy yo primero»
    if (p.type === 'wf') { if (st && st.onDone) st.onDone(); return true; }
    if (p.type === 'wx') { self._onCancel(id, deviceId); return true; }
    // 'wq': nos ofrecen un archivo
    var from = _nid(p.from);
    // 06-12 (hallazgo 7): el «no» lleva un código estable (WDP_*) además del texto
    var no = function(why, code) { self._ctl(deviceId, { type: 'wn', id: id, why: why, code: code || 'WDP_OTHER' }).catch(function() {}); };
    // 3258: un rechazo nuestro también cuenta como intento fallido de recibir (con su causa)
    var refuse = function(why, code) { _noteWd('try', { dir: 'in' }); _noteWd('fail', { dir: 'in', cause: 'rechazamos: ' + why }); no(why, code); };
    // 06-12 (hallazgo 1): una oferta llegada por Wi-Fi local o internet no tiene enlace directo: no se monta un grupo para quien puede estar lejos
    if (self._notDirect(deviceId)) { refuse('sin enlace directo', 'WDP_NO_DIRECT'); return true; }
    if (self.turno && self.turno.dir === 'in' && self.turno.id === id) { self._ctl(deviceId, { type: 'wk', id: id }).catch(function() {}); return true; } // F-107: repetida
    if (!self.supported()) { refuse('no soportado', 'WDP_UNSUPPORTED'); return true; }
    var cr0 = self.busy && !(p.meta && p.meta.gw) ? self._cruce(deviceId, from, p.tr === 1) : null; // F-89: ofertas cruzadas entre los mismos dos
    if (cr0 === 'acaba') { alAcabar(self, p, deviceId); return true; }
    if (cr0 === 'espera') { self._ctl(deviceId, { type: 'wn', id: id, why: 'ocupado', code: 'WDP_BUSY', tu: 1 }).catch(function() {}); return true; }
    if ((self.busy && !cr0) || self.incoming.size) { refuse('ocupado', 'WDP_BUSY'); return true; }
    var big = p.big === 1 && self.ble.bigFiles;
    if (!(p.size > 0) || p.size > (big ? 1.1 * 1024 * 1024 * 1024 : WD_MAX_BYTES)) { refuse('tamaño', 'WDP_SIZE'); return true; }
    // Clave para cifrar las credenciales: la guardada del contacto o, si aún no es contacto, la que trae la
    // oferta (las credenciales solo sirven para mandarnos datos, que igualmente deben venir cifrados)
    var ckey = self.ble.ackSystem && self.ble.ackSystem._peerKey(deviceId, from);
    var key = ckey || ((typeof p.pk === 'string' && /^[A-Za-z0-9+/=]{80,100}$/.test(p.pk)) ? p.pk : null);
    if (!key) { refuse('sin clave', 'WDP_NO_KEY'); return true; }
    // Auditoría 23-11 (T-L1): montar el grupo (Wi-Fi normal a medias, batería, ocupado para otros) solo para un contacto con clave
    // guardada… o para el paquete del PUENTE a internet que esperamos de ese vecino (gw_link: sesión abierta con él por este enlace;
    // el puente no es contacto por naturaleza). Cualquier otro desconocido: «no» y su archivo llega igual en trozos por Bluetooth
    // (nada se pierde: solo no se le monta Wi-Fi Direct a quien no conocemos).
    var gwDir = p.meta && p.meta.gw, gwL = self.ble.net && self.ble.net.gw;
    if (!ckey && !((gwDir === 'u' || gwDir === 'd') && gwL && typeof gwL.wdExpect === 'function' && gwL.wdExpect(from, deviceId, gwDir))) { refuse('no es contacto', 'WDP_NOT_CONTACT'); return true; }
    // Auditoría 23-11 (T-D1): un archivo GRANDE (a disco, hasta 1,1 GB) solo de un contacto con clave guardada, nunca con la que trae la oferta
    if (big && !(from && typeof self.ble._contactKey === 'function' && self.ble._contactKey(from))) { refuse('no es contacto', 'WDP_NOT_CONTACT'); return true; }
    if (big && self.ble.bigFiles.saved && self.ble.bigFiles.saved[id] === 'got') { refuse('ya lo tengo', 'WDP_HAVE'); return true; }
    // S10 CAMBIOS (revisora 05:08, punto 1): p3 y p4 también por Wi-Fi Direct: el emisor es el del ENLACE autenticado (si está vacío o no es el
    // «from» declarado, se rechaza: antes caía al «from» de la oferta) y se aplica la misma cuota por emisor de 24 h que LAN/L2
    var linkNx = '';
    if (big) {
      linkNx = self.ble && self.ble._macToNexoId ? _nid(self.ble._macToNexoId.get(String(deviceId || '').toLowerCase().replace(/[:-]/g, ''))) : '';
      if (!bigEnlaceOk(linkNx, from)) { refuse('enlace que no es suyo', 'WDP_NOT_CONTACT'); return true; }  // i18n-ok: motivo de protocolo al emisor
      var bq = self.ble.bigFiles.saved && (self.ble.bigFiles.saved['~q'] = (self.ble.bigFiles.saved['~q'] && typeof self.ble.bigFiles.saved['~q'] === 'object') ? self.ble.bigFiles.saved['~q'] : {});
      if (bq && !bigCuotaOk(bq, from, id, p.size, Date.now())) { refuse('cuota', 'WDP_QUOTA'); return true; }
    }
    if (cr0 === 'cedo') cede(self);
    if (!self._tomar('in', id, from)) { refuse('ocupado', 'WDP_BUSY'); return true; }
    self.turno.bytes = p.size;
    self._ctl(deviceId, { type: 'wk', id: id }).catch(function() {}); // 01-12: «recibida, montando»: quien ofrece deja de esperar a ciegas
    var host = self._hosting = { id: id, deviceId: deviceId };   // por si llega su «cancelar» mientras se monta el grupo
    var tH = Date.now(), gIn = null; // gIn: la frecuencia del grupo ya montado (null: no se montó)
    var pwIn = _wdPowerStart();
    _noteWd('try', { dir: 'in' });
    // Token de la conexión (T-L1: también para lo no grande): va en las credenciales cifradas; el nativo solo acepta a quien lo traiga
    var bigToken = Array.from(crypto.getRandomValues(new Uint8Array(16))).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    var montar = function(args) { if (host.vencido) throw _err('no se montó el grupo a tiempo', 'WD_HOST_TIMEOUT'); return _plugin().wifiDirectHost(args); }; // i18n-ok: motivo de protocolo
    self._topeMontaje(host, self._ensurePermission().then(function(ok) {
      host.permiso = true;
      if (!ok) throw _err('sin permiso', 'WD_PERM');  // (denied ya marcado: el próximo kx no lo anuncia)
      return self._refreshStatus();
    }).then(function(ws) {
      // 3013: con el Wi-Fi apagado no se puede montar el grupo (Android contesta «ocupado»): se dice claro al otro
      if (ws && ws.wifiOn === false) throw _err('Wi-Fi apagado', 'WD_WIFI_OFF', { wifiOff: true });
      var args = { transferId: id, size: p.size, nx: self._nexoOf(deviceId) || from };
      if (big) args.bigToken = bigToken; else args.token = bigToken;
      if (!big) return montar(args);
      // S10 (P-29, p2/p3) también por Wi-Fi Direct: emisor = NEXO ID del enlace autenticado (nombra el .enc/.part aparte) y SHA-256
      // del .enc de la meta E2E (no coincide → ni 'got' ni archivo), como LAN/L2
      args.from = linkNx; // S10 CAMBIOS punto 1: ya comprobado arriba que es el «from» declarado
      // F13a-2: con ms:1 la oferta va sellada en el mensaje E2E (se espera a que llegue); tubería solo de ahí (n1)
      return bigOfertaDe(args.from, id, !!p.ms).then(function(bg) {
        if (p.ms && !bg) throw _err('sin oferta', 'BIG_NO_OFFER'); // i18n-ok: motivo de protocolo
        var h = bg && typeof bg.h === 'string' && /^[0-9a-f]{64}$/i.test(bg.h) ? bg.h : ''; if (h) args.sha = h;
        var pipe = bigPipeArgs(bg);
        if (pipe) { if (pipe.len !== p.size) throw _err('tamaño', 'BIG_NO_OFFER'); args.pipe = pipe; } // i18n-ok: motivo de protocolo
        return montar(args);
      });
    })).then(function(cr) {
      // 3258 (quien recibe monta el grupo): tiempo, reintentos del sistema y su código, y el Wi-Fi normal al empezar
      if (cr && cr.groupMs >= 0 && !cr.listo) _noteWd('group', { ms: cr.groupMs, attempts: cr.attempts, reasons: cr.reasons });
      self._hosting = null; gIn = (cr && cr.groupMhz) || 0;
      // el otro ya se rindió mientras se montaba el grupo: se baja ya (no se le mandan las credenciales)
      if (self._cancelled && self._cancelled.delete(id)) { self._nativeCancel(id); var eC = new Error('cancelado por quien envía'); eC.cancelled = true; throw eC; }
      self.incoming.set(id, { meta: p.meta || {}, deviceId: deviceId, from: from, ts: Date.now(), big: !!big, pw: pwIn, apStart: cr && typeof cr.apStart === 'number' ? cr.apStart : null, g: cr && cr.groupMhz });
      // Un archivo grande puede tardar: el tope lo pone el propio socket (sin datos 60 s → error → bigFinished)
      if (big) self.ble.bigFiles._set(id, { dir: 'in', state: 'receiving', bytes: 0, total: p.size, nx: from });
      // 06-12 (hallazgo 10): lo suelta el aviso del nativo (onWifiDirectReceived, con datos o con error: su espera es de 90 s). Esto es solo
      // el respaldo por si ese aviso se pierde, y suelta SOLO esta transferencia (antes soltaba el turno aunque fuera ya de otra)
      else setTimeout(function() { if (self.incoming.delete(id)) { console.warn('[WIFI-DIRECT] ' + id + ': sin aviso de fin del nativo en 120 s: libero su turno'); self._soltar('in', id); } }, 120000);
      var creds = { s: cr.ssid, p: cr.passphrase, o: cr.port, t: bigToken }; if (cr.groupMhz > 0) creds.f = cr.groupMhz; // F-107: en qué canal quedó
      return e2eSealControl('wa', _nid(self.ble.localNexoId), from, key, creds, { id: id }); // S2: atadas a quien las da, a quién y a esta transferencia
    }).then(function(c) {
      return self._ctl(deviceId, { type: 'wa', id: id, c: c });
    }).catch(function(e) {
      self._hosting = null; if (gIn !== null && e && typeof e === 'object') e.montado = true;
      if (self._cancelled) self._cancelled.delete(id);
      self.incoming.delete(id);
      self._soltar('in', id);
      // S10 CAMBIOS (revisora 06:02, A): el nativo ya tiene el .enc (BIG_HAVE: completo y con su SHA, ya reparó 'got'; BIG_EXISTS: sin SHA
      // con que comprobarlo): no es un fallo de Wi-Fi Direct sino un rechazo nuestro «ya lo tengo», como en LAN/L2 (big_file.js)
      var cY = e && e.code;
      if (cY === 'BIG_NO_OFFER' || cY === 'BIG_FALTA_H') { // F13a-2: sin la oferta sellada aún / todos los registros y falta su h
        _wdPowerEnd(pwIn, 'recepción ' + id, false);
        if (big && cY === 'BIG_FALTA_H') self.ble.bigFiles._set(id, { dir: 'in', state: 'incompleto' });
        refuse(cY === 'BIG_FALTA_H' ? 'falta h' : 'sin oferta', cY === 'BIG_FALTA_H' ? 'WDP_FALTA_H' : 'WDP_NO_OFFER'); // i18n-ok: motivo de protocolo
        return;
      }
      if (cY === 'BIG_HAVE' || cY === 'BIG_EXISTS') {
        _wdPowerEnd(pwIn, 'recepción ' + id, false);
        if (big) self.ble.bigFiles._set(id, { dir: 'in', state: 'done' });
        refuse('ya lo tengo', 'WDP_HAVE');
        return;
      }
      _noteWd('fail', _conCanal({ dir: 'in', cause: _wdCause(e), act: Date.now() - tH }, self, gIn || 0, e));
      _wdPowerEnd(pwIn, 'recepción ' + id, false);
      console.warn('[WIFI-DIRECT] No puedo recibir ' + id + ': ' + (e && e.message));
      if (e && e.cancelled) return;   // lo canceló el otro: ni aviso ni respuesta
      var c = wdCodigo(e), off = c === 'WD_WIFI_OFF';
      if (!off) self._avisoErr(e, true, p.size); else if (!self.tarjeta.sabe.has(self._nexoOf(deviceId))) self._wifiOffNote(false);
      no(off ? 'Wi-Fi apagado' : (e && e.message), PEER_CODE[c] || 'WDP_OTHER');
    });
    return true;
  }

  // F-31: el montaje con tope (HOST_WATCH_MS). Antes, si Android no contestaba o la pregunta del permiso seguía en pantalla, quien envía perdía 25 s
  // sin saber por qué y este teléfono se quedaba con el turno cogido. Si el grupo llega tarde, se baja.
  _topeMontaje(host, monta) {
    var self = this, t = null;
    var tope = new Promise(function(res, rej) {
      t = setTimeout(function() {
        host.vencido = true;
        rej(host.permiso ? _err('no se montó el grupo a tiempo', 'WD_HOST_TIMEOUT') : _err('permiso sin contestar', 'WD_HOST_WAIT')); // i18n-ok: motivo de protocolo
      }, HOST_WATCH_MS);
    });
    monta.then(function() {
      clearTimeout(t);
      if (host.vencido) self._nativeCancel(host.id);
    }, function() { clearTimeout(t); });
    return Promise.race([monta, tope]);
  }

  // 3287 (23-11, «cancelar»): quien ofreció un archivo y no pudo mandarlo (no logró unirse al grupo, se cortó, se cansó de esperar)
  // se lo dice al otro, que tenía el grupo montado esperándolo hasta 90 s (ocupado para cualquier otra transferencia, con el Wi-Fi
  // normal a medias y gastando batería). Con «wx» lo baja al momento.
  _cancelPeer(deviceId, id) {
    this._ctl(deviceId, { type: 'wx', id: id }).catch(function() {});
  }
  _nativeCancel(id) {
    var pl = _plugin();
    if (pl && typeof pl.wifiDirectCancel === 'function') { try { pl.wifiDirectCancel({ transferId: id }).catch(function() {}); } catch (e) {} }
  }
  // Llega «wx» de quien nos ofreció `id`: solo vale del mismo enlace por el que vino la oferta
  _onCancel(id, deviceId) {
    var inc = this.incoming.get(id);
    if (inc && inc.deviceId === deviceId) {
      console.log('[WIFI-DIRECT] ' + id + ': quien envía canceló (no pudo unirse o se cortó): bajo el grupo ya');
      this._nativeCancel(id);   // el nativo cierra y avisa (onWifiDirectReceived / onBigDone con error): ahí se libera todo
      return;
    }
    var h = this._hosting;
    if (h && h.id === id && h.deviceId === deviceId) { (this._cancelled = this._cancelled || new Set()).add(id); console.log('[WIFI-DIRECT] ' + id + ': quien envía canceló mientras se montaba el grupo'); }
  }

  _onReceived(ev) {
    var self = this;
    var id = ev && ev.transferId;
    var inc = id && self.incoming.get(id);
    self.incoming.delete(id);
    self._soltar('in', id);
    if (!inc) return;
    // 3258: lo recibido por Wi-Fi Direct al día (tiempo de principio a fin, velocidad pura de lectura, Wi-Fi normal)
    if (ev.error || !ev.data) _noteWd('fail', _conCanal({ dir: 'in', cause: _wdCause({ message: ev.error }), act: Date.now() - inc.ts }, self, inc.g));
    else {
      _wdPowerEnd(inc.pw, 'recepción ' + id, true);
      _noteWd('ok', _conCanal({ dir: 'in', act: Date.now() - inc.ts }, self, inc.g));
      if (ev.readMs > 0) _noteWd('xfer', { bytes: ev.bytes || ev.data.length, ms: ev.readMs });
      if (inc.apStart !== null && inc.apStart !== undefined && typeof ev.apMhz === 'number') _noteWd('ap', { before: inc.apStart, after: ev.apMhz });
    }
    // Puente a internet (parte 4): un paquete de frames del relé (trozos del buzón ya cifrados para el contacto: aquí no
    // hay nada que abrir) → gw_link.js, que lo valida como si hubiera llegado por Bluetooth
    var gwDir = inc.meta && inc.meta.gw;
    if (gwDir === 'u' || gwDir === 'd') {
      var gw = self.ble && self.ble.net && self.ble.net.gw;
      if (ev.error || !ev.data || !gw) { console.warn('[WIFI-DIRECT] Paquete del puente ' + id + ' fallido: ' + (ev.error || 'vacío')); return; }
      console.log('[WIFI-DIRECT] Paquete del puente ' + id + ' (' + Math.round(ev.data.length / 1024) + ' KB)' + (ev.readMs ? ', lectura ' + Math.round(ev.readMs / 100) / 10 + ' s' : ''));
      var gwOk = gw.wdIn(inc.from, inc.deviceId, ev.data, gwDir) !== false;
      self._nativeAck(id, gwOk);
      if (gwOk) self._ctl(inc.deviceId, { type: 'wf', id: id }).catch(function() {});
      return;
    }
    if (ev.error || !ev.data || !e2eAnyEncrypted(ev.data)) {
      if (!ev.error) self._nativeAck(id, false);
      console.warn('[WIFI-DIRECT] Recepción de ' + id + ' fallida: ' + (ev.error || 'contenido no válido'));
      return;
    }
    console.log('[WIFI-DIRECT] Recibido ' + id + ' (' + Math.round(ev.data.length / 1024) + ' KB)' +
      (ev.ts ? ', de Android a la app ' + Math.round((Date.now() - ev.ts) / 100) / 10 + ' s' : '') + (ev.readMs ? ', lectura ' + Math.round(ev.readMs / 100) / 10 + ' s' : ''));
    var ack = self.ble.ackSystem;
    if (!ack) { self._nativeAck(id, false); return; }
    // T-E1 (como los trozos desde la 2767): completo y confirmado SOLO tras descifrarlo bien. Antes se marcaba completo y el byte de
    // «recibido» salía al tener los bytes: si no se podía leer (desfase de claves) se perdía en silencio con ✓✓ en quien envía.
    var m = Object.assign({}, inc.meta, { fr: inc.meta.fr || inc.from, senderNexoId: inc.meta.fr || inc.from, fromNexoId: inc.meta.fr || inc.from });
    var called = false;
    ack._dispatchFileComplete(id, ev.data, m, function(ok) {
      if (called) return; called = true;
      // Como un flujo terminado: si luego llega también por Bluetooth, se descarta (solo si se pudo leer: si no, los trozos sí valen)
      if (ok && ack.completedMessages) ack.completedMessages.set(id, { total: 1, de: _deQuien(m), expireAt: Date.now() + 600000 });
      self._nativeAck(id, ok);
      if (ok) self._ctl(inc.deviceId, { type: 'wf', id: id }).catch(function() {});
      else console.warn('[WIFI-DIRECT] ' + id + ': llegó pero no se pudo descifrar: sin confirmar (quien envía sigue por Bluetooth)');
    });
  }
}

export function createWifiDirect(ble) { return new WifiDirect(ble); }
