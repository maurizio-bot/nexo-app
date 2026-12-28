import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { sha256 } from '@noble/hashes/sha2.js';
// Constantes y ayudantes de NetLink (reestructuración 15-11: antes, la cabecera de net_link.js).
var DEFAULT_RELAYS = ['wss://relay.damus.io', 'wss://nos.lol', 'wss://relay.primal.net', 'wss://nostr.mom'];
// 3114 (dueño 15-11: «si un servidor no funciona se ocupa otro y eso debe ser algo rápido, no debe detectarse en el uso diario»): relés
// de RESERVA, en este orden (los dos teléfonos eligen el mismo: así se siguen encontrando). Uno de los de siempre que no conecta
// RELAY_DEAD_FAILS veces seguidas se da por caído y entra el siguiente de reserva para tener RELAY_TARGET_OPEN sanos; cuando los de
// siempre vuelven, se sueltan. Solo con los relés por defecto (con una lista propia o en el simulador: window.NEXO_SPARE_RELAYS).
var SPARE_RELAYS = ['wss://offchain.pub', 'wss://relay.snort.social', 'wss://nostr.oxtr.dev', 'wss://relay.nostr.bg', 'wss://nostr-pub.wellorder.net'];
var RELAY_TARGET_OPEN = 3;
var RELAY_DEAD_FAILS = 2;
// 3193 (dueño 17-11: «Ok» a 2 conexiones y 2 copias con datos móviles; diagnóstico S24 del mismo día: con datos, en 116 min bajó de los
// relés 2,5 MB en 1896 eventos y 1723 eran «ya vistos»: cada evento llega por cada relé suscrito y, tras cada cambio de red, cada relé
// vuelve a mandar la ventana reciente; una nota de voz de 97 KB tardó 14,3 s en subir porque cada trozo iba a todos los relés).
// Con DATOS MÓVILES: se sigue PUBLICANDO en todos los relés abiertos (lo que sale es poco y así un contacto que escucha otros no
// pierde nada), pero se ESCUCHA (REQ) solo en CELL_READ_RELAYS: los primeros abiertos según el orden fijo de la lista (el mismo en
// los dos teléfonos), saltando los caídos; y cada trozo del buzón de archivos se sube a CELL_BLOB_COPIES relés. Con Wi-Fi, como antes.
// CELL_SETTLE_MS: uno de los preferidos que está conectando (aún no abre) se espera hasta esto antes de escuchar en el siguiente
// (si no, al reconectar todos a la vez, el primero que abre —cualquiera— pediría la ventana reciente y luego se soltaría).
// 3355 (dueño 27-11, docs/ENRUTADO_27-11.md §5: «no autolimitarse»): con datos se escuchan TODOS los abiertos (antes 2: lo que el otro
// publicaba en un tercero no llegaba hasta volver al Wi-Fi). Se mide el gasto y luego se bajan repetidos, sin cerrar puertas.
var CELL_READ_RELAYS = 99;
var CELL_BLOB_COPIES = 2;
var CELL_SETTLE_MS = 3000;
// 3151 (dueño 16-11: «NEXO tendrá su PROPIO servidor de relé, de pago, para que mensajes y archivos vayan tan rápido como en WhatsApp;
// los públicos quedan de respaldo»). Relés PROPIOS (strfry tras TLS; qué debe aceptar: docs/SERVIDOR_PROPIO.md). VACÍO = todo como
// siempre (solo públicos). Con alguno (net_own.js): se conecta primero; se leen los mensajes de él y de UN público (no de todos: cada
// evento llegaba repetido por cada relé); lo pesado (trozos del buzón de archivos, partes de llamada, trozos de un archivo en vivo) va
// solo a él; se quedan OWN_PUBLIC_BACKUP públicos abiertos para publicar mensajes y saludos (contactos que aún solo leen los públicos)
// y para caer a ellos en segundos si el propio falla; al volver sano, se vuelve a él. Pruebas: window.NEXO_OWN_RELAYS (una lista
// explícita de relés de prueba, window.NEXO_NET_RELAYS, sin NEXO_OWN_RELAYS = sin propio: el simulador nunca sale al servidor real).
var OWN_RELAYS = [];
var OWN_PUBLIC_BACKUP = 2;         // públicos abiertos junto al propio (el resto de la lista pasa a la reserva)
var OWN_RETRY_MAX_MS = 10000;      // el propio caído se reintenta como mucho cada 10 s (se vuelve a él en segundos, no en minutos)
var OWN_FLAP_PENALTY_MS = 60000;   // el propio que flapea se aparta 1 min (no 5: es el camino rápido)
var OWN_BLOB_PAR = 8;              // trozos del buzón de archivos a la vez hacia el propio (no tiene los límites de ritmo de los públicos)
var OWN_BAD_MS = 30000;            // el propio no guardó algo que iba solo a él: 30 s todo va a todos los relés
var OWN_ANNOUNCE_GAP_MS = 5000;    // aviso a los contactos de «leo del propio / ya no» como mucho cada 5 s

// F9 (auditoría ronda 2774): solo relés CIFRADOS (wss://). Por un relé en claro (ws://) un espía de la red vería las
// ETIQUETAS de tu suscripción (las 'p' de tu buzón) y podría ligarte a tus contactos. Se permite ws:// únicamente a
// localhost/loopback (pruebas y relé propio en el mismo equipo), nunca a un host remoto.
function _relaySafe(u) {
  u = String(u || '');
  if (/^wss:\/\//i.test(u)) return true;
  if (/^ws:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(u)) return true;
  if (/^ws:\/\//i.test(u)) { try { console.warn('[NET] Relé en claro ignorado (usa wss://): ' + u); } catch (e) {} }
  return false;
}
var KIND = 1059;              // el de los mensajes privados envueltos de Nostr (los relés lo aceptan)
var BLOB_KIND = 1064;         // Fase B (2969): eventos-TROZO del buzón de archivos (sin etiqueta p; se bajan por id). No 1059: los relés con NIP-42 solo dejan leer 1059 al etiquetado
var UP_MS = 150000;           // visto hace menos: en línea
var HELLO_MS = 60000;         // saludo a los contactos en línea mientras la app está abierta
var TICK_MS = 15000;
// 3266 (COLA 27; S24 y Motorola 20-11 14:07–14:09: 2 min 17 s sin camino por internet con un Wi-Fi SIN salida hasta que Android pasó
// solo a datos móviles): con Wi-Fi y NINGÚN relé abierto durante NO_NET_AFTER_MS se avisa al teléfono (ConnectivityManager
// .reportNetworkConnectivity) de que esa red no da internet: Android la vuelve a comprobar ya y, si es verdad, pasa a datos. Si la red
// sí tiene internet, no cambia nada. Como mucho un aviso cada NO_NET_EVERY_MS. Pura: prueba sinred.js. st = { since, saidAt }.
export var NO_NET_AFTER_MS = 12000, NO_NET_EVERY_MS = 60000;
export function noNetStep(st, online, wifi, now) {
  if (online || !wifi) { st.since = 0; return false; }
  if (!st.since) { st.since = now; return false; }
  if (now - st.since < NO_NET_AFTER_MS || (st.saidAt && now - st.saidAt < NO_NET_EVERY_MS)) return false;
  st.saidAt = now;
  return true;
}
var TTL_MSG = 7 * 86400, TTL_CHUNK = 86400, TTL_HELLO = 600; // caducidad en los relés (s)
// 3128 (diagnóstico S24 3067 15-11: 176 MB en el día; una llamada de 12,6 min por relés y, ya colgada, 66 MB más en 17 min):
// las partes de voz/imagen de una llamada por relés caducaban a los 7 días como un mensaje. Cada vez que un relé se caía y
// volvía (damus.io «se cae sin parar»), la nueva suscripción (desde lo último visto − 10 min) volvía a bajar hasta 10 min de
// llamada. Una parte de llamada vieja no sirve: caduca a los 2 min y el relé deja de guardarla y de mandarla otra vez.
var TTL_RT = 120;
var MAX_CONTENT = 60000;      // tamaño máximo de un evento que aceptan los relés habituales (~64 KB)
var MAX_RELAY_FRAME = 300000; // SEC-4 (auditoría 28-10): tope de un frame de relé antes de analizarlo (como SafeJson nativo)
// P5 (dueño 01-11): un relé que FLAPEA (abre y se cae enseguida, muchas veces) desestabiliza internet (en el diagnóstico
// damus.io se cerró 37×). Se detecta por conexiones de vida corta y se aparta un rato — pero SOLO si quedan otros relés
// abiertos (mejor un relé que flapea que quedarse sin internet).
var NET_CHANGE_SETTLE_MS = 250;      // 3109: avisos de cambio de red más juntos que esto se tratan como uno (el último manda)
var RELAY_STABLE_MS = 20000;        // una conexión de relé de menos de esto cuenta como «flap» (abrió y se cayó enseguida)
var RELAY_FLAP_WINDOW_MS = 300000;  // ventana para contar flaps (5 min)
var RELAY_FLAP_MAX = 3;             // nº de flaps en la ventana para considerar el relé inestable
var RELAY_FLAP_PENALTY_MS = 300000; // cuánto se aparta un relé inestable (5 min) antes de reintentar
var RELAY_FLAP_PENALTY_MAX_MS = 1800000; // 01-12: tope del apartado que se dobla cada vez (30 min)
var RELAY_FLAP_PENALTY_MAX_MS = 1800000; // 01-12: tope del apartado que se dobla cada vez (30 min)
// 3011 (diagnóstico S24 3010, 11-11 19:25 UTC): conexión a un relé «abierta» pero MUERTA (tras un rato en segundo plano o un
// cambio de red el teléfono no se entera hasta minutos después). Se le hace una pregunta mínima y, si no contesta, se reconecta.
var RELAY_PROBE_MS = 5000;          // tiempo para contestar a la pregunta de comprobación
var RELAY_IDLE_PROBE_MS = 120000;   // un relé callado más que esto (con la app a la vista) se comprueba
var RELAY_BG_PROBE_MS = 10000;      // al volver a la app tras al menos esto en segundo plano, se comprueban todos
var RELAY_PROBE_ID = '0000000000000000000000000000000000000000000000000000000000000000';
// 3174 (dueño 17-11, diagnóstico S24 19:49: con los datos móviles trabados un texto tardó 14 s): un envío sin NINGUNA respuesta de
// NINGÚN relé en SEND_SILENT_MS (ni su OK ni nada) no espera los 12 s: se les hace la pregunta mínima y, si en SEND_PROBE_MS
// tampoco contesta ninguno, la conexión del teléfono está trabada: se reconectan ya y el envío se reintenta por las nuevas.
// Si alguno contesta algo (OK, la pregunta o cualquier otra cosa), solo van lentos: se espera como siempre.
var SEND_SILENT_MS = 3000;
var SEND_PROBE_MS = 2000;
var RELAY_OFFLINE_RETRY_MS = 15000; // medición de caminos (3050): sin NINGÚN relé propio abierto, se reintenta como mucho cada 15 s
var RELAY_MIN_OTHERS = 2;           // solo se aparta si quedan al menos tantos OTROS relés abiertos (no quedarse sin red)
var WAKE_MIN_MS = 8000;       // M1 (auditoría 28-10): como mucho un «toque» FCM por par cada 8 s (ráfaga de textos)
var WAKE_DEG_MIN_MS = 60000;  // F11 (dueño 16-12): sus toques llegan degradados → como mucho 1 por contacto por minuto, pero NUNCA callar 30 min
var CALL_WAKE_MIN_MS = 3000;  // #130 (dueño 30-10): una llamada insiste en despertar — throttle propio, más corto y
                              // aparte del de textos (un texto reciente NO silencia el toque de una llamada entrante)
var XFER_WAKE_MIN_MS = 15000; // #dueño 06-11 (latido de despertador para archivo grande por internet): mientras una
                              // transferencia por internet NO avanza (el que recibe se durmió), re-despertarlo como
                              // mucho cada 15 s (bucket propio, sparse: no gasta la cuota de FCM; con avance no hay
                              // timeout → no hay toques). 15 s = el dueño lo pidió corto porque el envío ya es lento.
                              // Configurable para las pruebas con window.NEXO_XFER_WAKE_MS.
// FCM «despertador» (#87, Fase 2): enviador por defecto. Se desplegó en Cloudflare Workers (gratis, sin tarjeta) en vez de
// Firebase Functions (que exige el plan Blaze); hace lo mismo (POST { to } -> «toque» solo-datos de alta prioridad) firmando
// con la cuenta de servicio del proyecto nexo-7994a. Se puede cambiar con setSender. Al mandar a un contacto por el buzón de
// los relés, se le pide a este enviador que dispare el «toque» de Google que despierta su teléfono aunque esté cerrado. Por
// aquí SOLO va el token (nunca el contenido). Ver push-sender/cloudflare/ y docs/FCM.md.
var DEFAULT_SENDER = 'https://nexo-wake.maurizioamistani.workers.dev';
var STATE_FILE = 'nexo_net.json';
var N = BigInt('0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141'); // orden de secp256k1

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _relayHost(url) { return String(url || '').replace(/^wss?:\/\//, '').replace(/\/.*$/, ''); } // P5: host del relé para el registro
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _day(offset) { return new Date(Date.now() + (offset || 0) * 86400000).toISOString().substring(0, 10); }
// F-234: qué días escucho: hoy y ayer (0 y −1) y, SOLO en los últimos 15 min del día UTC, también mañana: quien tiene el reloj algo adelantado ya
// escribe allí y no se le oía hasta mi medianoche. Son las mismas etiquetas que tocarían al cambiar el día, pedidas un poco antes. Nativo: NetBgVispera
var VISPERA_MS = 15 * 60000;
function _diasEscucho() { return 86400000 - Date.now() % 86400000 <= VISPERA_MS ? [0, -1, 1] : [0, -1]; }
function _utf8(s) { return new TextEncoder().encode(s); }
function _b64(bytes) { var s = ''; for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
function _unb64(b) { var s = atob(b), o = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) o[i] = s.charCodeAt(i); return o; }
function _cat(a, b) { var o = new Uint8Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }
function _rnd(n) { return crypto.getRandomValues(new Uint8Array(n)); }
// Clave secp256k1 válida a partir de 32 bytes (para la etiqueta del día: los dos la calculan igual)
function _scalar(bytes) { var x = BigInt('0x' + bytesToHex(bytes)) % (N - 1n) + 1n; return hexToBytes(x.toString(16).padStart(64, '0')); }

// Evento Nostr firmado (NIP-01) con la clave sk
function _event(sk, kind, tags, content, at) {
  var pubkey = bytesToHex(schnorr.getPublicKey(sk));
  var created_at = at || Math.floor(Date.now() / 1000);
  var id = sha256(_utf8(JSON.stringify([0, pubkey, created_at, kind, tags, content])));
  return { id: bytesToHex(id), pubkey: pubkey, created_at: created_at, kind: kind, tags: tags, content: content, sig: bytesToHex(schnorr.sign(id, sk)) };
}

// Defensa en profundidad (auditoría, 2998): antes NO se comprobaba la firma del evento Nostr ni que su id fuera el sha256 de su contenido, así
// que un relé podía tocar cualquier campo (fecha, etiquetas) de un evento que reenvía. Ahora un evento del buzón solo entra si su id es el
// sha256 canónico (NIP-01) y su firma Schnorr es válida para su pubkey. (El contenido ya iba cifrado y autenticado por pareja: esto cierra
// la manipulación de lo de fuera del sobre.)
export function netEventValid(ev) {
  try {
    if (!ev || typeof ev.id !== 'string' || typeof ev.pubkey !== 'string' || typeof ev.sig !== 'string') return false;
    if (!/^[0-9a-f]{64}$/.test(ev.id) || !/^[0-9a-f]{64}$/.test(ev.pubkey) || !/^[0-9a-f]{128}$/.test(ev.sig)) return false;
    var id = sha256(_utf8(JSON.stringify([0, ev.pubkey, ev.created_at, ev.kind, ev.tags, ev.content])));
    if (bytesToHex(id) !== ev.id) return false;
    return schnorr.verify(hexToBytes(ev.sig), id, hexToBytes(ev.pubkey)) === true;
  } catch (e) { return false; }
}
export var netMakeEvent = _event;   // para las pruebas (tests/sim/evsig.js)

// Alta por ID (ronda 2779): "buzón de solicitudes" de un NEXO ID. A diferencia de la etiqueta de pareja (que necesita el
// secreto ECDH de las dos claves), este buzón se deriva SOLO del NEXO ID, así que cualquiera que conozca tu ID (te lo
// pasas por WhatsApp) puede dejarte una solicitud de contacto; tú la aceptas o la eliminas (anti-spam). Clave secp256k1
// de la etiqueta (p del evento) y clave AES para cifrar el contenido: el contenido solo lo lee quien conoce el ID
// completo (no es secreto fuerte —el ID es corto— pero evita que un relé lo lea a ciegas). Rota por día (hoy y ayer).
function _reqScalar(id, day) { return _scalar(sha256(_utf8('NEXO-REQ-v1|' + _nid(id) + '|' + day))); }
function _reqTagPub(id, day) { return bytesToHex(schnorr.getPublicKey(_reqScalar(id, day))); }
function _reqAesKey(id) { return sha256(_utf8('NEXO-REQ-ENC-v1|' + _nid(id))); }

export { _diasEscucho, DEFAULT_RELAYS, SPARE_RELAYS, RELAY_TARGET_OPEN, RELAY_DEAD_FAILS, CELL_READ_RELAYS, CELL_BLOB_COPIES, CELL_SETTLE_MS, OWN_RELAYS, OWN_PUBLIC_BACKUP, OWN_RETRY_MAX_MS, OWN_FLAP_PENALTY_MS, OWN_BLOB_PAR, OWN_BAD_MS, OWN_ANNOUNCE_GAP_MS, _relaySafe, KIND, BLOB_KIND, UP_MS, HELLO_MS, TICK_MS, TTL_MSG, TTL_CHUNK, TTL_HELLO, TTL_RT, MAX_CONTENT, MAX_RELAY_FRAME, NET_CHANGE_SETTLE_MS, RELAY_STABLE_MS, RELAY_FLAP_WINDOW_MS, RELAY_FLAP_MAX, RELAY_FLAP_PENALTY_MS, RELAY_FLAP_PENALTY_MAX_MS, RELAY_PROBE_MS, RELAY_IDLE_PROBE_MS, RELAY_BG_PROBE_MS, RELAY_PROBE_ID, SEND_SILENT_MS, SEND_PROBE_MS, RELAY_OFFLINE_RETRY_MS, RELAY_MIN_OTHERS, WAKE_MIN_MS, WAKE_DEG_MIN_MS, CALL_WAKE_MIN_MS, XFER_WAKE_MIN_MS, DEFAULT_SENDER, STATE_FILE, N, _nid, _relayHost, _plugin, _day, _utf8, _b64, _unb64, _cat, _rnd, _scalar, _event, _reqScalar, _reqTagPub, _reqAesKey };
