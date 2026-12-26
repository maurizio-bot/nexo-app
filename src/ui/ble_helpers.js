import { corta } from './corta.js';
import { idDeAqui } from '../core/id_autor.js';
import { storeGuard } from '../vault/carga_segura.js';
import { initE2E, e2eMyPublicKey } from '../vault/e2e_crypto.js'; // seguridad 07-12: el NEXO ID de una cuenta nueva sale de la clave
import { t } from './i18n.js'; // 10-12: hora relativa de la lista de chats
import { vencido, ocultoEspera } from '../core/late_ts.js'; // F-11c, F-22
import { ponLetrero } from './toast.js';
/**
 * NEXO — Funciones auxiliares de la interfaz Bluetooth (sacadas de ble_interface.js en la ronda 2752, sin cambios):
 * NEXO ID, UUID, contactos y fijados en el vault, ids de enlace (lan:/net:), vista previa, estados, llamadas seguras al
 * plugin nativo, eventos y registro de mensajes.
 */

/**
 * BLE Interface v6.14.0-NEXO
 * v6.14.0: contadores de no leídos (bumpUnread/clearUnread/unreadSummary) para notify.js, por todas las vías.
 * v6.13.1: el registro de arranque dice la versión real (decía v6.1.1 desde hace meses).
 * v6.13.0: internet (net_link.js): enlace "net:<NEXO ID>" por relés públicos o Tor, buzón de textos, nt:1 en el kx.
 * v6.12.0: poscuántico (e2e_ratchet v1.1): el paquete de claves lleva la clave ML-KEM; el kx dice cuál del otro tengo
 *         ('ph') para no repetirla (1,6 KB) en cada conexión.
 * v6.11.1: solo se sella si el primer puente lo reenvía bien (kx ss:1; una build anterior envolvía el sobre como texto
 *         suyo y no llegaba): _sxHops / hopSeals. El destino también desenvuelve ese caso. El chat lleva ss:1 (dentro de
 *         un mensaje que se descifra bien cuenta como aviso: contactos compartidos que nunca hicieron kx).
 * v6.11.0: remitente sellado (como el "sealed sender" de Signal): lo que va por Jump a un contacto que lo entiende
 *         (kx ss:1) viaja en un sobre anónimo para el destino (S1, e2e_crypto): los puentes ven a quién va, no quién lo
 *         manda. También las confirmaciones dirigidas, el kx dirigido y el remitente de los flujos.
 * v6.10.0: Wi-Fi normal (lan.js): un contacto en la misma red es el enlace "lan:<NEXO ID>", preferido sobre
 *         Bluetooth; si se cae, lo pendiente sigue por Bluetooth / Jump (_lanUp, _lanDown, _onLanPayload, linkOf).
 * v6.9.1: un paquete dañado (JSON roto o trozo suelto) se descarta; antes salía en el chat como texto.
 * v6.9.0: chat tipo WhatsApp: textos con respuesta/reenviado ('nexo_txt') en la vista previa; las acciones
 *         ('nexo_act', eliminar para todos) no se guardan como mensaje ni cuentan como no leídas. * v6.8.0: Protocolo Fénix (src/fenix/fenix.js): el kx anuncia fx:1 (y 'rs' tras recuperar una cuenta: los
 *         contactos borran las sesiones del protocolo 2 con ella); paquetes de control 'fp'/'fo'/'fq'/'fd'.
 * v6.7.0: Protocolo 2 de cifrado (como Signal): el kx y las tarjetas de contacto llevan el paquete de claves
 *         'b2'; solo se guarda si es de la clave aceptada del contacto (el de una clave pendiente espera a que
 *         el usuario la acepte). El contacto pasa a proto 2 y ya no se le cifra con el 1; lo que llegue de él
 *         con el 1 se descarta pasado el margen (e2eAllowsE1). Un reintento de un texto ya descifrado tras
 *         reiniciar (DUP) se confirma solo si está en el historial.
 * v6.6.0: Seguridad (anti-suplantación): la clave de un contacto no cambia sola. Una clave distinta queda
 *         pendiente (pendingKey); lo que llega cifrado con ella se retiene y no se le envía nada hasta que
 *         el usuario la acepte (acceptContactKey) o la rechace (rejectContactKey).
 * v6.5.0: Wi-Fi Direct (wifi_direct.js): el kx anuncia wd:1 si el teléfono lo tiene; paquetes de control
 *         'wq'/'wa'/'wn'/'wf' por Bluetooth; una transferencia por Wi-Fi Direct cuenta como en vuelo.
 * v6.4.0: Jump con cualquier teléfono NEXO: lo visto al escanear se anota (relay.noteSeen); sin enlace ni
 *         ruta se busca camino bajo demanda (relay.discover); se responde al kx (el lado servidor también
 *         dice que entiende Jump) y los escaneos de Jump no muestran el aviso de dispositivo nuevo.
 * v6.3.0: Jump (ble_relay.js): si el contacto no está a alcance pero otro teléfono conectado tiene ruta,
 *         textos y adjuntos salen por él ('to'/'dt' = destino); lo que llega por otro teléfono no se
 *         asocia a la dirección del puente y su ack vuelve dirigido al origen; kx de extremo a extremo.
 * v6.2.0: Cifrado de extremo a extremo: intercambio de claves públicas al conectar ('kx', o a petición
 *         con rq), clave del contacto guardada la primera vez y aviso si cambia; textos cortos
 *         descifrados en un paso previo en orden (ble_ack cifra/descifra el resto). La re-búsqueda solo
 *         se aplaza por un envío de archivo que avanza (uno parado ya no la bloquea).
 * v6.1.13: la re-búsqueda no escanea mientras hay una transferencia de archivo (comparten la radio).
 * v6.1.12: abrir chat ya no carga el historial completo con sus adjuntos (lo pagina main.js).
 * v6.1.11: Contactos compartidos (addSharedContacts) con parpadeo hasta abrir su chat. Un contacto que
 *          aún no se ha visto por radio se puede abrir y escribir: los mensajes quedan en cola y se
 *          entregan al encontrarlo (antes: "Dispositivo no encontrado" / no se abría el chat).
 * v6.1.10: la pestaña Perfil abre el registro de diagnóstico.
 * FIX v6.1.9: Cola de mensajes por contacto (antes por dirección Bluetooth: al reabrir la app el otro
 *             cambia de dirección y la cola vieja no salía nunca). sendFile sin el otro presente ya no
 *             espera ~40 s a una dirección concreta: falla rápido (PEER_ABSENT) y el adjunto queda para
 *             el reenvío al reconectar (antes se perdía). Adjuntos 'sending' sin transferencia viva se
 *             reenvían.
 * FIX v6.1.8: Lista de contactos ordenada por el último mensaje enviado o recibido (lastMessageAt);
 *             antes por lastSeen, que cambia con cada ping/escaneo y hacía saltar la lista. La hora y
 *             el texto de la fila son los del último mensaje. Redibujado agrupado (máx. cada 300 ms).
 * FIX v6.1.7: Al volver a la app (aviso nativo o visibilitychange) se reconecta, se sincroniza y se
 *             vacía la cola (dependía de @capacitor/app, no instalado). Re-búsqueda sin el tope de
 *             10 min, también con la app oculta (escaneo filtrado), y búsqueda de 2 min al abrir/volver.
 * FIX v6.1.6: Mensajes que no aparecían al reabrir la app: cola de pendientes con ack y reintentos;
 *             reenvío inmediato al recibir cualquier paquete del otro; conexiones abiertas por el
 *             nativo antes del JS se recuperan (getConnectedDevices); reconexión también desde ERROR;
 *             se prefiere un enlace listo aunque su dirección no sea la del escaneo.
 * FIX v6.1.5: textos cortos con confirmación y reintentos (sendWithRetry); guarda el MTU que devuelve
 *             el nativo (getMtu) para que ble_ack ajuste el tamaño de los trozos.
 * FIX v6.1.4: Tras reiniciar la app, los mensajes que quedaron en 'sending' se reenvían.
 * FIX v6.1.4: Re-búsqueda automática (cada 15s, máx ~10 min) de contactos desconectados o con
 *             mensajes en cola; antes nadie re-escaneaba y la cola no salía hasta abrir "Gente".
 *             Conexión entrante (rol servidor) también vacía la cola de pendientes.
 * FIX v6.1.3: Estados, cola de pendientes y esperas READY usan MAC normalizada como clave.
 *             El mapeo NXID->MAC devuelve 'aabbcc..' y los eventos nativos 'AA:BB:CC..';
 *             el envío nunca veía el dispositivo como listo y los mensajes se quedaban en cola.
 * FIX v6.1.2: _sendMessageNative envía "message" (no "content") con sobre v1 chat;
 *             desde v6.1.1 todos los envíos llegaban vacíos al nativo.
 * FIX v6.1.1: Espera post-cámara 100% bloqueante + reintento automático.
 *             Resolución de deviceId reforzada (evita MAC nulo/obsoleto).
 *             Supervisor no fuerza reconexión destructiva mientras hay
 *             transferencia de archivo activa (consulta ackSystem).
 * FIX v6.1.0: resumeBLEAfterCamera reconecta ACTIVAMENTE a los dispositivos
 *             que pauseBLEForCamera desconectó.
 * FIX: pauseBLEForCamera realmente bloquea envíos hasta resume
 * FIX: sendFile espera a que la cámara libere BLE si estaba pausado
 * FIX: Eliminado sendFileNative y listeners de archivo nativo (Opcion C)
 * FIX: Sync bidireccional — ambos lados envían sessionSync al conectar
 * FIX: Filtro de protocolo v3 (block_ack 'ba') para ble_ack.js v3.x
 * Base: v6.0.9-NEXO
 */
export var BLE_NEXO_ID_VAULT_FILE = 'nexo_advertising_id.json';

export var BLE_PINNED_VAULT_FILE = 'nexo_ble_pinned.json';

export var BLE_UUID_VAULT_FILE = 'nexo_device_uuid.json';

export var BLE_SEQ_COUNTER_FILE = 'nexo_seq_counter.json';

export var GRADIENTS = [
  'ble-gradient-1', 'ble-gradient-2', 'ble-gradient-3', 'ble-gradient-4',
  'ble-gradient-5', 'ble-gradient-6', 'ble-gradient-7', 'ble-gradient-8'
];

export var _blePinnedCache = [];

export var _bleUUIDCache = null;

export function _getGradientForUUID(uuid) {
  var hash = 0;
  for (var i = 0; i < uuid.length; i++) {
    hash = ((hash << 5) - hash) + uuid.charCodeAt(i);
    hash |= 0;
  }
  return GRADIENTS[Math.abs(hash) % GRADIENTS.length];
}

export function _getInitials(name) {
  name = (name || '').toString().trim();
  // Ronda 2765: la primera letra o número de cada palabra (un grupo "👥 Familia" salía "�F": se partía el emoji)
  var parts = name.split(/\s+/).map(function(p) { return Array.from(p).find(function(c) { return /[\p{L}\p{N}]/u.test(c); }) || ''; }).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].toUpperCase();
  return (parts[0] + parts[parts.length - 1]).toUpperCase();
}

// Seguridad 07-12 (punto 3): ANTES el NEXO ID salía de Math.random y de la hora (no dependía de la clave). AHORA, en una cuenta NUEVA, sale
// de la clave pública de identidad (nexoIdFromPk): mismo formato visible 'NX' + 8 (base36, mayúsculas). Sin identidad (no hay WebCrypto o
// en pausa), al azar con crypto.getRandomValues. Las cuentas que ya existen conservan su ID (nexoIdMatchesPk solo suma como señal).
var B36 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
function _rndBytes(n) {
  var u = new Uint8Array(n);
  var c = (typeof globalThis !== 'undefined' && globalThis.crypto) || (typeof window !== 'undefined' && window.crypto);
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(u);
  else for (var i = 0; i < n; i++) u[i] = Math.floor(Math.random() * 256); // i18n-ok: sin WebCrypto (no pasa en Android)
  return u;
}
function _b36x8(bytes) {
  var v = 0n;
  for (var i = 0; i < 6; i++) v = (v << 8n) | BigInt(bytes[i]);
  var s = '';
  for (var k = 0; k < 8; k++) { s = B36.charAt(Number(v % 36n)) + s; v = v / 36n; }
  return s;
}
export function _generateNexoId() { return 'NX' + _b36x8(_rndBytes(6)); }
// El NEXO ID que corresponde a una clave pública (base64): 'NX' + 8 base36 de SHA-256('NEXO-ID-v1|' + clave). null sin WebCrypto.
export function nexoIdFromPk(pkB64) {
  var c = (typeof window !== 'undefined' && window.crypto) || (typeof globalThis !== 'undefined' && globalThis.crypto);
  if (!pkB64 || !c || !c.subtle) return Promise.resolve(null);
  return c.subtle.digest('SHA-256', new TextEncoder().encode('NEXO-ID-v1|' + pkB64)).then(function(h) { return 'NX' + _b36x8(new Uint8Array(h)); }, function() { return null; });
}
// ¿Este NEXO ID sale de esta clave? (señal de verificación; un ID viejo, al azar, da false y NO se rechaza por eso)
export function nexoIdMatchesPk(nexoId, pkB64) {
  return nexoIdFromPk(pkB64).then(function(d) { return !!d && d.toLowerCase() === String(nexoId || '').toLowerCase(); });
}
// Cuenta nueva: el ID de la clave de identidad (la crea si no existe; espera como mucho 8 s), o al azar si no la hay
function _newNexoId() {
  var done = false;
  return new Promise(function(resolve) {
    var fin = function(id) { if (done) return; done = true; resolve(id && /^NX[0-9A-Z]{8}$/.test(id) ? id : _generateNexoId()); };
    setTimeout(function() { fin(null); }, 8000);
    initE2E().then(function() { var pk = e2eMyPublicKey(); return pk ? nexoIdFromPk(pk) : null; }).then(fin, function() { fin(null); });
  });
}

// NEXO ID (07-12, pérdida de datos, mismo patrón que la identidad E2E): ANTES cualquier fallo al LEER su archivo (Keystore aún no listo,
// E/S) creaba un NEXO ID nuevo y lo GUARDABA encima = la cuenta cambiaba de identidad. AHORA solo se crea si no existen ni el archivo ni
// su copia (.bak); si no se puede leer queda en pausa (la promesa espera) y se reintenta solo; nunca se escribe encima. Prueba nexoidpisado.js.
export var BLE_NEXO_ID_BAK = 'nexo_advertising_id.bak.json';
var NXID_RETRY = [1000, 2000, 5000, 10000, 30000, 60000];
var _nxP = null, _nxPause = null;
function _nxPlugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _nxOk(id) { return typeof id === 'string' && id.length === 10 && id.indexOf('NX') === 0; }
function _nxJson(id) { return JSON.stringify({ nexoId: id, createdAt: Date.now() }); }
function _nxSave(file, content) { return _safeNativeCall(_nxPlugin(), 'saveToFile', { filename: file, content: content }); }
// → { st: 'ok', id, content, fixed } | { st: 'none' } | { st: 'fail', err } (no se pudo leer) | { st: 'bad', content } (se leyó y no sirve)
function _nxRead(file) {
  return _safeNativeCall(_nxPlugin(), 'loadFromFile', { filename: file }).then(function(r) {
    if (!r || !r.exists) return { st: 'none' };
    var txt = String(r.content || ''), id = null;
    try { var d = JSON.parse(txt); id = d && d.nexoId; } catch (e) {}
    if (_nxOk(id)) return { st: 'ok', id: id, content: txt };
    var m = /"nexoId"\s*:\s*"(NX[0-9A-Z]{8})"/.exec(txt); // cortado: el ID aún se lee dentro
    return m ? { st: 'ok', id: m[1], content: txt, fixed: true } : { st: 'bad', content: txt };
  }, function(e) { return { st: 'fail', err: (e && e.message) || String(e) }; });
}
function _nxPaused(err, retry) {
  var first = !_nxPause;
  _nxPause = _nxPause || { since: Date.now(), tries: 0 };
  _nxPause.tries++; _nxPause.err = err;
  console.warn('[BLEInterface] NEXO ID en pausa (existe y no se pudo leer: ' + err + '); intento ' + _nxPause.tries + ', no se crea otro'); // i18n-ok: registro
  if (first) { try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'nexoid_pausa', info: err } })); } catch (e) {} }
  setTimeout(retry, NXID_RETRY[Math.min(_nxPause.tries - 1, NXID_RETRY.length - 1)]);
}
// Lo dañado se guarda aparte antes de rehacer el archivo (si no se puede guardar, lanza y no se rehace)
function _nxKeepBad(file, content) { return _nxSave(file.replace(/\.json$/, '') + '.roto.' + Date.now() + '.json', content); }
async function _nxAttempt() {
  var main = await _nxRead(BLE_NEXO_ID_VAULT_FILE);
  if (main.st === 'ok') {
    if (main.fixed) { await _nxKeepBad(BLE_NEXO_ID_VAULT_FILE, main.content); await _nxSave(BLE_NEXO_ID_VAULT_FILE, _nxJson(main.id)); }
    _nxSave(BLE_NEXO_ID_BAK, _nxJson(main.id)).catch(function() {});
    return main.id;
  }
  var bak = await _nxRead(BLE_NEXO_ID_BAK);
  if (bak.st === 'ok') {
    if (main.st === 'bad') await _nxKeepBad(BLE_NEXO_ID_VAULT_FILE, main.content);
    if (main.st !== 'fail') await _nxSave(BLE_NEXO_ID_VAULT_FILE, _nxJson(bak.id)); // se repone (nunca sobre uno que no se pudo leer)
    return bak.id;
  }
  if (main.st === 'fail' || bak.st === 'fail') throw new Error(main.err || bak.err);
  // Ni el archivo ni la copia sirven: primera instalación o (los dos dañados, ya guardados aparte) un NEXO ID nuevo
  if (main.st === 'bad') await _nxKeepBad(BLE_NEXO_ID_VAULT_FILE, main.content);
  if (bak.st === 'bad') await _nxKeepBad(BLE_NEXO_ID_BAK, bak.content);
  var id = await _newNexoId();
  if (main.st === 'bad' || bak.st === 'bad') { // aviso al usuario y al diagnóstico (ble_startup, al tener el NEXO ID); queda hasta darlo
    console.warn('[BLEInterface] NEXO ID guardado y su copia DAÑADOS (guardados aparte): se crea otro, ' + id); // i18n-ok: registro
    try { localStorage.setItem(NXID_NOTICE_KEY, JSON.stringify({ at: Date.now(), nx: id, why: 'archivo ' + main.st + ', copia ' + bak.st })); } catch (e) {}
  }
  var save = function(n) {
    // si no se puede guardar se usa igual (como antes) y se reintenta guardar ESE mismo (no otro en cada intento)
    _nxSave(BLE_NEXO_ID_VAULT_FILE, _nxJson(id)).then(function() { _nxSave(BLE_NEXO_ID_BAK, _nxJson(id)).catch(function() {}); },
      function() { if (n < 6) setTimeout(function() { save(n + 1); }, 5000 * (n + 1)); });
  };
  save(0);
  // F-150: cuenta creada aquí (no recuperada ni rehecha por un archivo dañado): la cuenta del internet prestado empieza como nueva
  if (main.st === 'none' && bak.st === 'none') _safeNativeCall(_nxPlugin(), 'gwRecip', { op: 'nace', id: _normId(id) }).catch(function(e) { console.warn('[GW] cuenta nueva sin apuntar: ' + (e && e.message)); }); // i18n-ok: registro
  return id;
}
// NEXO ID nuevo porque el guardado y su copia estaban dañados: { at, nx, why } hasta que se avisa (nexoIdNoticeDone)
var NXID_NOTICE_KEY = 'nexo_nexoid_nuevo';
export function nexoIdNotice() { try { var o = JSON.parse(localStorage.getItem(NXID_NOTICE_KEY) || 'null'); return o && o.nx ? o : null; } catch (e) { return null; } }
export function nexoIdNoticeDone() { try { localStorage.removeItem(NXID_NOTICE_KEY); } catch (e) {} }
// ¿NEXO ID en pausa (existe y aún no se pudo leer)? → { since, tries, err } o null
export function nexoIdPaused() { return _nxPause ? Object.assign({}, _nxPause) : null; }

export function _saveNexoIdToVault(nexoId) {
  return new Promise(function(resolve) {
    var plugin = _nxPlugin();
    if (plugin && typeof plugin.saveToFile === 'function') {
      _nxSave(BLE_NEXO_ID_VAULT_FILE, _nxJson(nexoId)).then(function() { _nxSave(BLE_NEXO_ID_BAK, _nxJson(nexoId)).catch(function() {}); resolve(nexoId); }).catch(function() { resolve(nexoId); });
    } else { resolve(nexoId); }
  });
}

// El NEXO ID guardado, o null si no hay (o aún no se pudo leer)
export function _loadNexoIdFromVault() {
  var plugin = _nxPlugin();
  if (!plugin || typeof plugin.loadFromFile !== 'function') return Promise.resolve(null);
  return _nxRead(BLE_NEXO_ID_VAULT_FILE).then(function(r) { return r.st === 'ok' ? r.id : null; });
}

// El NEXO ID propio: el guardado; uno nuevo solo si no hay ninguno. En pausa, la promesa espera a poder leerlo.
export function _getOrCreateNexoId() {
  if (_nxP) return _nxP;
  var plugin = _nxPlugin();
  if (!plugin || typeof plugin.loadFromFile !== 'function' || typeof plugin.saveToFile !== 'function') { _nxP = _newNexoId(); return _nxP; }
  _nxP = new Promise(function(resolve) {
    var go = function() {
      _nxAttempt().then(function(id) {
        if (_nxPause) console.log('[BLEInterface] NEXO ID leído tras ' + _nxPause.tries + ' intento(s)');
        _nxPause = null; resolve(id);
      }, function(e) { _nxPaused((e && e.message) || String(e), go); });
    };
    go();
  });
  return _nxP;
}

// Texto corto del último mensaje para la lista de contactos
// Todo lo que se manda por Bluetooth es un objeto JSON con v, t o type arriba; lo demás es un trozo de otro
// mensaje (p. ej. un objeto de dentro que la recomposición nativa sacó suelto tras perderse un trozo)
// v6.10.0: enlace Wi-Fi con un contacto = dispositivo "lan:<NEXO ID>" (normalizado: "lannx…")
export function _lanId(nx) { return 'lan:' + _normId(nx); }

// v6.13.0: enlace por internet (relés públicos, net_link.js) = dispositivo "net:<NEXO ID>" (normalizado: "netnx…")
export function _netId(nx) { return 'net:' + _normId(nx); }

export function _netNx(deviceId) {
  var d = (deviceId || '').toString().toLowerCase();
  if (d.indexOf('net:') === 0) return d.substring(4);
  return /^netnx[0-9a-z]{8}$/.test(d) ? d.substring(3) : null;
}

// NEXO ID de un enlace que no es Bluetooth (Wi-Fi o internet)
export function _vNx(deviceId) { return _lanNx(deviceId) || _netNx(deviceId); }
// #dueño 08-11 (scan rápido): fuerza de señal (rssi) → nº de barritas (como el wifi), para ver de un vistazo quién está más
// cerca SIN re-ordenar la lista. 4 = muy cerca, 1 = lejos; 0 si no hay dato. El nativo ya descarta por debajo de -95
// (MIN_RSSI), así que el rango real es ~-95…-40. Pura y exportada: prueba rssibars.js.
// M1c paso B (06-12): aquí estaba `_scanWindowFullAt` (el cupo de 5/30 s que contaba solo la app, Build 2959). Ahora el cupo de TODO el
// proceso lo lleva el único escáner nativo (ScanHub/ScanPlan; prueba scancupo.js contra el gemelo del simulador).

// Fase 2 de Bluetooth, paso 3: aquí estaba el desempate de enlaces repetidos de la app (`_dupBleLinksToClose`, 2960/3027/3327). Los
// repetidos los resuelve el nativo con UNA regla que los dos teléfonos calculan igual (LinkDial: se queda el que abrió el NEXO ID menor).

// 3016/3328: ¿este fallo de una vuelta de reenvío de pendientes pide ESPERAR antes de la siguiente (15 s → 2 min)? Lo que no confirma
// (ACK timeout, ya en el buzón) y, desde 3328, que los relés limiten («rate-limited», «slow down», «too many…»): otra vuelta enseguida
// es otro sobre y más castigo. Pura: prueba reenviolimite.js.
export function _resendWaitErr(e) {
  var m = String((e && e.message) || '');
  if (/ACK timeout/i.test(m) || (e && e.code === 'IN_MAILBOX')) return true;
  return !!(e && e.code === 'NET_REJECTED' && /rate.?limit|slow down|too many|banned|en espera/i.test(m)); // fase 1: «en espera» (ninguno de sus relés abierto)
}

export function _rssiToBars(rssi) {
  if (typeof rssi !== 'number' || !isFinite(rssi)) return 0;
  if (rssi >= -60) return 4;   // muy cerca
  if (rssi >= -72) return 3;   // cerca
  if (rssi >= -84) return 2;   // medio
  return 1;                    // lejos
}

// 3077 (diagnósticos S23 y realme 13-11 18:00–18:56, build 3047: «connectToDevice raw='netnx1n36c283'»): un camino que NO es una
// dirección Bluetooth —internet, Wi-Fi local o Wi-Fi Direct— llega con dos puntos («net:nx…») o ya normalizado sin ellos («netnx…»).
// Las protecciones de 3072/3075 solo miraban la forma con dos puntos: la otra seguía pidiendo al nativo una conexión Bluetooth.
export function _isPathDev(deviceId) {
  var d = (deviceId || '').toString().toLowerCase();
  return /^(net|lan|wd):?nx[0-9a-z]{8}$/.test(d);
}
export function _lanNx(deviceId) {
  var d = (deviceId || '').toString().toLowerCase();
  if (d.indexOf('lan:') === 0) return d.substring(4);
  return /^lannx[0-9a-z]{8}$/.test(d) ? d.substring(3) : null;
}

export function _isProtocolShaped(s) {
  try { var o = JSON.parse(s); return !!o && typeof o === 'object' && (o.v !== undefined || o.t !== undefined || o.type !== undefined); } catch (e) { return false; }
}

// v6.9.0: texto con respuesta / reenviado ('nexo_txt') y acciones del chat ('nexo_act': eliminar para todos)
// 2829: stickers ('nexo_sticker': solo el ID del sticker, el dibujo es un SVG incorporado)
export function _chatKind(content) {
  if (typeof content !== 'string' || content.charAt(0) !== '{' || content.indexOf('"nexo_') < 0) return null;
  try { var p = JSON.parse(content); return (p && (p.type === 'nexo_txt' || p.type === 'nexo_act' || p.type === 'nexo_sticker' || p.type === 'nexo_cita' || p.type === 'nexo_diag')) ? (p.type === 'nexo_txt' && p.lat === 1 && (p.t = t('lat_txt', '🐙 ¡Latigazo!')), p) : null; } catch (e) { return null; }
}

// 2973/2974: ¿este adjunto (mensaje del vault, hidratado o no) NO cabe por Bluetooth? Tamaño declarado (meta.size, bytes) o el
// adjunto ya en memoria (base64). Tope = BLE_FILE_MAX_CHARS de ble_ack.js (3 MB de base64 + cabecera de cifrado). Un archivo así
// por Bluetooth (directo o por un puente Jump) SIEMPRE se aplaza, así que no vale la pena ni leerlo del disco ni sellarlo.
export var BT_FILE_MAX_CHARS = 3100000;
export function _tooBigForBt(m) {
  if (!m) return false;
  var t = m.attachmentType, p = m.attachmentPayload, mm = m.attachmentMeta;
  if ((!t || !p) && m.content && typeof m.content === 'string' && m.content.charAt(0) === '{') {
    try { var pr = JSON.parse(m.content); if (pr && pr.type === 'attachment') { t = pr.attachmentType; p = pr.payload; mm = pr.meta || mm; } } catch (e) {}
  }
  if (!t || (mm && mm.big)) return false;
  var chars = (p && typeof p === 'string') ? p.length : Math.ceil(((mm && Number(mm.size)) || 0) * 4 / 3);
  return chars > BT_FILE_MAX_CHARS;
}

// Recortar texto sin partir un emoji ni otro carácter de dos unidades (quedaría "�")
export { corta as _cut }; // corta.js

// Fase 2 de Bluetooth, paso 3: aquí estaba `_jitteredBackoff` (la espera con azar de los reintentos de la app). La app ya no
// reintenta conexiones: la espera (Full Jitter) y la memoria de fallos son del nativo (LinkMemory).

// Build 2967 (Fase A, entrega offline — docs/CONTRATOS_ENTREGA_OFFLINE_FASE_AB.md): calendario del «toque» (wake FCM) para un
// contacto con PENDIENTES. Funciones PURAS (el calendario exacto + jitter + rendición se testean sin DOM). El emisor toca al
// otro con freno creciente hasta que despierte; al techo (20 intentos o min(TTL,7 días)) deja de tocar activo → PASSIVE (sigue
// ⏳, se entrega al verlo o al abrir su chat). Números del contrato.
export var WAKE_BACKOFF_MS = [30000, 120000, 480000, 1800000, 7200000, 21600000]; // 30s, 2m, 8m, 30m, 2h, 6h (techo)
export var WAKE_MAX_FAILS = 20;
export var WAKE_GIVEUP_MS = 7 * 24 * 3600 * 1000; // 7 días
// Intervalo base antes del intento n (1-indexado); se queda en el techo (6 h).
export function _wakeBackoffMs(attempt) {
  var a = (typeof attempt === 'number' && attempt > 0) ? attempt : 1;
  return WAKE_BACKOFF_MS[Math.min(a - 1, WAKE_BACKOFF_MS.length - 1)];
}
// Jitter ±20 % (rnd en [0,1); inyectable para test determinista).
export function _wakeJitter(baseMs, rnd) {
  var r = (typeof rnd === 'number') ? rnd : Math.random();
  return Math.round((baseMs || 0) * (0.8 + 0.4 * r));
}
// ¿Rendirse? Techo de intentos O de tiempo, lo que llegue primero.
export function _wakeGaveUp(attempt, firstAtMs, nowMs, giveUpMs) {
  var cap = (typeof giveUpMs === 'number' && giveUpMs > 0) ? Math.min(giveUpMs, WAKE_GIVEUP_MS) : WAKE_GIVEUP_MS;
  if ((attempt || 0) >= WAKE_MAX_FAILS) return true;
  var first = (typeof firstAtMs === 'number') ? firstAtMs : nowMs; // por tipo, no por verdad: el instante 0 es válido (sim)
  return (nowMs - first) >= cap;
}
// Entrada nueva: el primer toque sale enseguida (nextAt = now).
export function _wakeNewEntry(nowMs) {
  return { attempt: 0, firstAt: nowMs, nextAt: nowMs, passive: false };
}
// Decisión en un tick: 'fire' (toca ahora), 'wait' (aún no), 'passive' (rendido — marcar explícito).
export function _wakeShouldFire(entry, nowMs, giveUpMs) {
  if (!entry || entry.passive) return 'passive';
  if (_wakeGaveUp(entry.attempt, entry.firstAt, nowMs, giveUpMs)) return 'passive';
  return (nowMs >= (entry.nextAt || 0)) ? 'fire' : 'wait';
}
// Tras un toque exitoso: sube el intento y programa el siguiente con backoff + jitter.
export function _wakeAdvance(entry, nowMs, rnd) {
  var attempt = ((entry && entry.attempt) || 0) + 1;
  var delay = _wakeJitter(_wakeBackoffMs(attempt), rnd);
  var firstAt = (entry && typeof entry.firstAt === 'number') ? entry.firstAt : nowMs; // se conserva el PRIMER instante (también si es 0)
  return { attempt: attempt, firstAt: firstAt, nextAt: nowMs + delay, passive: false };
}

export function _messagePreview(content, attachmentType) {
  var t = attachmentType;
  var k = !t ? _chatKind(content) : null;
  if (k && (k.type === 'nexo_act' || k.type === 'nexo_diag')) return null; // 2974: el diagnóstico automático tampoco es un mensaje
  if (k && k.type === 'nexo_sticker') return '🎟️ Sticker';
  if (k) return corta(k.t, 50);
  if (!t && typeof content === 'string' && content.charAt(0) === '{') {
    try { var p = JSON.parse(content); if (p && p.attachmentType) t = p.attachmentType; } catch (e) {}
  }
  if (t === 'image') return '📷 Foto';
  if (t === 'video') return '🎬 Vídeo';
  if (t === 'audio' || t === 'voice') return '🎤 Audio';
  if (t === 'location') return '📍 Ubicación';
  if (t === 'contact') return '👤 Contacto';
  if (t) return '📎 Archivo';
  return corta(content, 50);
}

// Dueño 09-12: la hora del último mensaje en la lista de chats, relativa: < 1 h «hace N min»; < 24 h «hace 3 h 20 min»; luego días
// hasta una semana; luego semanas; desde 4 semanas, meses. (Antes: «5m», «14:32», «Ayer», «Lun».) now: para las pruebas.
export function _formatTime(ts, now) {
  if (!ts) return '';
  var tr = function(k, fb, o) { var s = String(t(k, fb)); for (var x in o) s = s.split('{' + x + '}').join(String(o[x])); return s; };
  var diff = Math.max(0, (now || Date.now()) - ts), min = Math.floor(diff / 60000), day = Math.floor(diff / 86400000);
  if (min < 1) return tr('rel_now', 'Ahora', {});
  if (min < 60) return tr('rel_min', 'hace {n} min', { n: min });
  if (day < 1) return tr('rel_hm', 'hace {h} h {m} min', { h: Math.floor(min / 60), m: min % 60 });
  if (day < 7) return tr('rel_days', 'hace {n} d', { n: day });
  if (day < 28) return tr('rel_weeks', 'hace {n} sem', { n: Math.floor(day / 7) });
  var mo = Math.max(1, Math.floor(day / 30));
  return mo === 1 ? tr('rel_mon', 'hace {n} mes', { n: mo }) : tr('rel_mons', 'hace {n} meses', { n: mo });
}
try { if (typeof window !== 'undefined') window.__nexoRelTime = _formatTime; } catch (e) {} // gancho de pruebas (puro)

export function _generateUUID() {
  // Seguridad 07-12: con crypto.getRandomValues (antes Math.random)
  var b = _rndBytes(16), i = 0;
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    var r = b[i++] & 15;
    var v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

export function _loadDeviceUUID() {
  return new Promise(function(resolve) {
    if (_bleUUIDCache) { resolve(_bleUUIDCache); return; }
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (plugin && typeof plugin.loadFromFile === 'function') {
      _safeNativeCall(plugin, 'loadFromFile', { filename: BLE_UUID_VAULT_FILE })
        .then(function(result) {
          if (result && result.exists && result.content) {
            try {
              var data = JSON.parse(result.content);
              if (data.uuid) { _bleUUIDCache = data.uuid; resolve(data.uuid); return; }
            } catch (e) {}
          }
          var newUUID = _generateUUID();
          _bleUUIDCache = newUUID;
          _safeNativeCall(plugin, 'saveToFile', {
            filename: BLE_UUID_VAULT_FILE,
            content: JSON.stringify({ uuid: newUUID, createdAt: Date.now() })
          }).catch(function() {});
          resolve(newUUID);
        }).catch(function() {
          var newUUID = _generateUUID();
          _bleUUIDCache = newUUID;
          resolve(newUUID);
        });
    } else {
      var newUUID = _generateUUID();
      _bleUUIDCache = newUUID;
      resolve(newUUID);
    }
  });
}

// Auditoría 23-11 (I-X1): un id de mensaje recibido solo vale con letras, números y _ . : - (hasta 80): lo elige quien manda y
// acaba en atributos y selectores de la burbuja.
export function _msgIdOk(id) { return typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(id) && !idDeAqui(id); }

export function _normId(id) {
  return (id || '').toString().toLowerCase().trim();
}

export function _normMac(mac) {
  return (mac || '').toString().toLowerCase().replace(/[:-]/g, '').trim();
}

// Fase 2 de Bluetooth, paso 0: un mapa cuya clave es SIEMPRE la dirección normalizada (`_normMac`). PORQUÉ: la hora del último
// paquete (entonces «_lastPong…») se escribía con la dirección tal cual («AA:BB:…») y el desempate de repetidos y el tope de enlaces la
// leían con la normalizada («aabb…»): siempre veían 0 («nunca oído»). Así da igual con cuál se escriba o se lea.
export class MacMap extends Map {
  get(k) { return super.get(_normMac(k)); }
  set(k, v) { return super.set(_normMac(k), v); }
  has(k) { return super.has(_normMac(k)); }
  delete(k) { return super.delete(_normMac(k)); }
}

export function _getBLEContacts() {
  if (window.vaultLoadContacts && typeof window.vaultLoadContacts === 'function') {
    return window.vaultLoadContacts();
  }
  return [];
}

// S-7: su 1.ª clave llegó por internet, sin verificar, y la persona aún no la aceptó en el chat: no se cifra nada para ella por ningún camino
export function _netHeld(c) { return !!(c && c.netHold && c.pkHearsay && c.kv === 'net'); }
export function _netHeldNx(nx) { nx = _normId(nx); return _getBLEContacts().some(function(c) { return c.netHold && _normId(c.nexoId || c.deviceUUID) === nx && _netHeld(c); }); }
// S-7: rechazada por la persona y sin otra clave aún: el aviso sigue ahí por si fue un error
export function _netRejected(c) { return !!(c && c.netRej && c.rejectedKey && !c.publicKey && !c.pendingKey); }

export function _saveBLEContacts(contacts) {
  if (window.vaultSaveContacts && typeof window.vaultSaveContacts === 'function') {
    window.vaultSaveContacts(contacts);
  }
  // 14-12 (diag. 3323): las llaves de pareja van al nativo por el hecho (ble_startup._pushAckKeysIfChanged), no al repaso de 6 s
  _safeDispatchEvent('nexo:ble:contactsSaved', {});
}

export function _addBLEContact(contact) {
  var uuid = _normId(contact.deviceUUID || contact.nexoId);
  if (!uuid) return false;
  var contacts = _getBLEContacts();
  var now = Date.now();
  var existingIdx = contacts.findIndex(function(c) {
    return _normId(c.nexoId || c.deviceUUID) === uuid;
  });
  if (existingIdx >= 0) {
    var existing = contacts[existingIdx];
    existing.nexoId = uuid;
    existing.deviceUUID = uuid;
    if (contact.name) existing.name = contact.name;
    existing.lastSeen = now;
    existing.online = true;
    if (contact.deviceId) existing.deviceId = contact.deviceId;
    _saveBLEContacts(contacts);
    return true;
  }
  contacts.push({
    nexoId: uuid,
    deviceUUID: uuid,
    name: contact.name || '',
    deviceId: contact.deviceId || null,
    s9: 1, // S9: contacto nuevo (los anteriores no llevan la marca); nearPk lo pone _nearAddContact si se agregó con prueba de cerca
    addedAt: now,
    lastSeen: now,
    online: true,
    unreadCount: 0,
    lastMessage: '',
    isNewShared: true // dueño 22-12: recién agregado (por el camino que sea) = arriba y parpadeando hasta el primer mensaje o abrir su chat
  });
  _saveBLEContacts(contacts);
  _safeDispatchEvent('nexo:ble:contactAdded', { nexoId: uuid }); // 3129: su foto y sus datos se piden de nuevo (avatar.js)
  return true;
}

// Ronda 2764 (informe del dueño: al buscar salían "desconocidos"): el anuncio Bluetooth casi nunca trae el nombre del
// teléfono y el nativo ponía "Unknown". Nombre a mostrar: el del teléfono si se sabe; si no, "NEXO" y 4 letras del ID
// (el nombre de verdad llega con su kx al conectar: nm)
export function _isGenericName(name) { return !name || /^(unknown|nexo peer|nexo device|nexo [0-9a-z]{4})$/i.test(String(name).trim()); }
export function _niceName(name, nexoId) {
  if (!_isGenericName(name)) return String(name).trim();
  var nx = String(nexoId || '').toUpperCase();
  return nx ? 'NEXO ' + nx.slice(-4) : 'NEXO';
}

export function _removeBLEContact(deviceUUID) {
  var uuid = _normId(deviceUUID);
  var contacts = _getBLEContacts().filter(function(c) { return _normId(c.nexoId || c.deviceUUID) !== uuid; });
  _saveBLEContacts(contacts);
  _safeDispatchEvent('nexo:ble:contactRemoved', { nexoId: uuid }); // 3129: se olvida su foto (avatar.js)
}

export function _isBLEContact(deviceUUID) {
  var uuid = _normId(deviceUUID);
  if (!uuid) return false;
  return _getBLEContacts().some(function(c) {
    return _normId(c.nexoId || c.deviceUUID) === uuid;
  });
}

export function _getContactByUUID(deviceUUID) {
  var uuid = _normId(deviceUUID);
  return _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === uuid; });
}

export function _getContactByDeviceId(deviceId) {
  if (!deviceId) return null;
  var nd = _normMac(deviceId);
  return _getBLEContacts().find(function(c) { return _normMac(c.deviceId) === nd; });
}

export function _getPinnedContacts() {
  return _blePinnedCache || [];
}

export function _togglePinnedContact(deviceUUID) {
  var uuid = _normId(deviceUUID);
  var pinned = _getPinnedContacts();
  var idx = pinned.indexOf(uuid);
  if (idx >= 0) pinned.splice(idx, 1); else pinned.push(uuid);
  _blePinnedCache = pinned;
  _savePinned();
  return idx < 0;
}
// 07-12 (pérdida de datos): sin poder leer los fijados guardados no se escribe encima (se guarda al leerlos; carga_segura.js)
var _pinGuard = null;
function _pinG() { return _pinGuard || (_pinGuard = storeGuard(BLE_PINNED_VAULT_FILE, _savePinned)); }
function _savePinned() {
  var pinned = _blePinnedCache || [];
  var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
  if (plugin && typeof plugin.saveToFile === 'function' && !_pinG().hold()) {
    _safeNativeCall(plugin, 'saveToFile', {
      filename: BLE_PINNED_VAULT_FILE,
      content: JSON.stringify({ pinned: pinned, savedAt: Date.now() })
    }).catch(function() {});
  }
}

export function _loadPinnedFromVault() {
  return new Promise(function(resolve) {
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (plugin && typeof plugin.loadFromFile === 'function') {
      _pinG().load(plugin, function(data) {
        // lo fijado en memoria antes de poder leerlos se une a lo guardado
        if (data && Array.isArray(data.pinned)) { var mem = _blePinnedCache || []; _blePinnedCache = data.pinned.concat(mem.filter(function(x) { return data.pinned.indexOf(x) < 0; })); }
      }).then(function() { resolve(); });
    } else { resolve(); }
  });
}

// 07-12 (pérdida de datos, mismo patrón): ANTES el contador de secuencia volvía a 0 si su archivo no se podía LEER (y el siguiente
// mensaje lo guardaba encima): números de secuencia repetidos. AHORA, sin poder leerlo se sigue desde un mínimo por la hora (más alto
// que cualquiera guardado contando de 1 en 1) y no se escribe encima; se reintenta y, al leerlo, onLate(guardado) (gana el mayor).
// Dañado (no es JSON): también desde el mínimo por la hora. Prueba ajustespisados.js (S7).
var _seqStarted = false, _seqOk = false;
var SEQ_RETRY_MS = [1000, 2000, 5000, 10000, 30000, 60000];
export function _seqFloor() { return Math.floor(Date.now() / 1000) >>> 0; }
export function _loadSeqCounter(onLate) {
  _seqStarted = true;
  return new Promise(function(resolve) {
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (!plugin || typeof plugin.loadFromFile !== 'function') { _seqOk = true; resolve(0); return; }
    var tries = 0;
    var go = function(first) {
      _safeNativeCall(plugin, 'loadFromFile', { filename: BLE_SEQ_COUNTER_FILE }).then(function(result) {
        var seq = 0;
        if (result && result.exists) {
          var data = null; try { data = JSON.parse(result.content); } catch (e) {}
          seq = (data && typeof data.seq === 'number') ? (data.seq >>> 0) : _seqFloor();
        }
        _seqOk = true;
        if (tries) console.log('[BLEInterface] Contador de secuencia leído tras ' + tries + ' intento(s): ' + seq);
        if (first) resolve(seq); else if (typeof onLate === 'function') onLate(seq);
      }, function(e) {
        tries++;
        console.warn('[BLEInterface] Contador de secuencia NO LEÍDO (' + ((e && e.message) || e) + '): sigo desde la hora, sin escribir encima'); // i18n-ok: registro
        if (first) resolve(_seqFloor());
        setTimeout(function() { go(false); }, SEQ_RETRY_MS[Math.min(tries - 1, SEQ_RETRY_MS.length - 1)]);
      });
    };
    go(true);
  });
}

export function _saveSeqCounter(seq) {
  return new Promise(function(resolve) {
    if (_seqStarted && !_seqOk) { resolve(); return; } // 07-12: sin haberlo leído no se escribe encima
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (plugin && typeof plugin.saveToFile === 'function') {
      _safeNativeCall(plugin, 'saveToFile', {
        filename: BLE_SEQ_COUNTER_FILE,
        content: JSON.stringify({ seq: seq, updatedAt: Date.now() })
      }).then(function() { resolve(); }).catch(function() { resolve(); });
    } else { resolve(); }
  });
}

export function _isPinned(deviceUUID) {
  return _getPinnedContacts().indexOf(_normId(deviceUUID)) >= 0;
}

export var BLE_STATES = {
  DISCONNECTED: 'disconnected', CONNECTING: 'connecting',
  DISCOVERING_SERVICES: 'discovering_services', NOTIFICATIONS_READY: 'notifications_ready',
  READY_TO_CHAT: 'ready_to_chat', ERROR: 'error', RECONNECTING: 'reconnecting'
};

export function _hasNativeMethod(plugin, method) {
  return plugin && typeof plugin[method] === 'function';
}

export function _safeNativeCall(plugin, method, args) {
  return new Promise(function(resolve, reject) {
    if (!plugin) { reject(new Error('Plugin nativo no disponible')); return; }
    if (typeof plugin[method] !== 'function') { reject(new Error('Metodo ' + method + ' no disponible')); return; }
    try {
      var result = plugin[method](args);
      if (result && typeof result.then === 'function') {
        result.then(resolve).catch(reject);
      } else { resolve(result); }
    } catch (e) { reject(e); }
  });
}

export function _safeDispatchEvent(eventName, detail) {
  try { window.dispatchEvent(new CustomEvent(eventName, { detail: detail })); } catch (e) {}
}

export function _showToast(message, type) {
  type = type || 'info';
  var colors = { info: '#0082FC', warn: '#FFC107', error: '#FF5252', success: '#4CAF50' };
  var toast = document.createElement('div');
  toast.textContent = message;
  // B-EST (26-11): el aviso corto de la app (nexo_theme.css), no un color liso por tipo. Sin «toast» ni «log» en la clase: critical.css esconde esas
  toast.className = 'nx-aviso' + (type === 'error' ? ' nx-aviso-err' : type === 'warn' ? ' nx-aviso-warn' : '');
  toast.style.cssText = 'position:fixed;top:24px;left:50%;transform:translateX(-50%);padding:12px 20px;border-radius:10px;background:' + (colors[type] || colors.info) + ';color:' + (type === 'warn' ? '#000' : '#fff') + ';font-size:14px;font-weight:600;z-index:2147483647;box-shadow:0 4px 16px rgba(0,0,0,0.4);opacity:0;transition:opacity 0.3s ease;pointer-events:none;max-width:80%;text-align:center;';
  ponLetrero(toast, 0, function() { toast.style.opacity = '0'; setTimeout(function() { if (toast.parentNode) toast.remove(); }, 300); });
  requestAnimationFrame(function() { toast.style.opacity = '1'; });
}

export function _isControlPacket(content) {
  if (!content || typeof content !== 'string' || content.charAt(0) !== '{') return false;
  try {
    var obj = JSON.parse(content);
    if (obj.type === 'ack' || obj.type === 'acks' || obj.type === 'read_receipt' || obj.type === 'ping' || obj.type === 'pong' || obj.type === 'kx' || obj.type === 'nq' || obj.type === 'ni' || obj.type === 'rt' || obj.type === 'rk' || obj.type === 'rq' || obj.type === 'rp' ||
        obj.type === 'wq' || obj.type === 'wa' || obj.type === 'wn' || obj.type === 'wf' || obj.type === 'wx' || obj.type === 'ws' || obj.type === 'wk' || obj.type === 'cq' || obj.type === 'pv' ||
        obj.type === 'lq' || obj.type === 'la' || obj.type === 'ln' || obj.type === 'lx' ||
        /^y[qankx]$/.test(obj.type || '') ||   // B.2.10 (07-12): caminos nuevos (caminos_nuevos.js)
        obj.type === 'gq' || obj.type === 'ga' || obj.type === 'gn' || obj.type === 'gf' || obj.type === 'gr' || obj.type === 'vf' ||
        /^(f[poqdsvanerkcywz]|fq[crnp])$/.test(obj.type || '') || // (SEG-0: faltaban fs, fv, fc, fy, fw y fz: salían como un chat y el otro los tiraba)
        obj.type === 'ig' || obj.type === 'oc' || obj.type === 'or' ||
        obj.type === 'chat_meta' || obj.type === 'chat_chunk' || obj.type === 'block_ack' ||
        obj.type === 'file_meta' || obj.type === 'file_chunk' || obj.type === 'file_resume') return true;
    if (obj.t === 'c' || obj.t === 'f' || obj.t === 'n' || obj.t === 'a' || obj.t === 'ba' || obj.t === 'ss' || obj.t === 'sr' || obj.t === 'sd') return true;
    return false;
  } catch (e) { return false; }
}

// Mensajes propios que deben reenviarse. Incluye 'sending'/'queued': tras cerrar la app ya no hay
// nada en vuelo y antes se quedaban así para siempre. Adjuntos en 'sending' los reanuda
// resumeOutgoingTransfers (ble_ack), no aquí, para no duplicar la transferencia.
// cid (3033, opcional): de qué contacto es (como callback de filter llega el índice: se ignora)
// 3076 (dueño 14-11, notificaciones): en el chat de quien manda se guardan como «ocultos» dos cosas muy distintas:
//  - acciones sin nada que leer (diagnóstico automático, estado, foto de perfil, me gusta, borrar, juego…): van «calladas»
//    (sin aviso en el otro) y no merecen despertarle con un toque FCM;
//  - la COPIA de un mensaje de GRUPO para un miembro (id gm…_xxxxxxxx, sobre nexo_grp): oculta solo en el chat 1-a-1 del que
//    manda, pero para el miembro ES un mensaje: tiene que avisar y despertar. Antes las dos se trataban igual al reenviar.
export function _isGroupCopy(m) {
  if (!m) return false;
  var id = String(m.msgId || m.messageId || m.id || '');
  if (/^gm[0-9a-z]+_[0-9a-z]{8}$/.test(id)) return true;
  return typeof m.content === 'string' && m.content.indexOf('"type":"nexo_grp"') >= 0;
}
// F-172 (dueño 25-12): lo interno de un grupo (pedir o dar su estado o sus claves: gs:1 sin texto) también es copia de grupo, pero no es un mensaje
export function _isGroupCtl(m) { try { var w = _isGroupCopy(m) && m.content.indexOf('gs') > 0 && JSON.parse(JSON.parse(m.content).c); return !!(w && w.gs === 1 && !w.t); } catch (e) { return false; } }
export function _isQuietHidden(m) { return !!m && m.hidden === true && (!_isGroupCopy(m) || _isGroupCtl(m)); }
// Id del grupo de una copia de grupo (para el aviso con la app del otro cerrada: BgInbox lee env.g); '' si no es copia
export function _groupCopyGid(m) {
  if (!_isGroupCopy(m) || typeof m.content !== 'string') return '';
  var g = /"g":"(gr[0-9a-z]{8})"/.exec(m.content);
  return g ? g[1] : '';
}

export function _isResendable(m, cid) {
  if (!m || m._own !== true) return false;
  // 3033: copia oculta de un estado que ya no se manda así (foto dentro de builds anteriores, estado vencido): no se reenvía
  if (m.hidden === true && typeof window !== 'undefined' && typeof window.NEXO_staleStatusCopy === 'function' && window.NEXO_staleStatusCopy(m, typeof cid === 'string' ? cid : '')) return false;
  // 3038 (diagnóstico S24 13-11: APK de 25 MB a …c1ee y …707a, 56 h ⏳/✗ releyéndose del disco cada vuelta): un adjunto que no se pudo
  // leer del teléfono tras varios intentos queda ✗ con «Reintentar» y ya no entra solo en el reenvío (ni en «pendiente viejo»)
  if (m.attMissing === true) return false;
  if (vencido(m)) return false; // F-11c/F-80b: pasó su plazo (texto 3 días, archivo 24 h): solo con «Intentar ya»
  if (ocultoEspera(m, typeof cid === 'string' ? cid : '')) return false; // F-22: acción oculta vieja esperando su siguiente intento
  if (m.status === 'pending' || m.status === 'failed') return true;
  // v6.1.9: también adjuntos. Si la transferencia sigue viva, _isMsgInFlight la excluye y
  // ble_ack.sendFile reutiliza la que esté en curso con el mismo id (no se duplica).
  if (m.status === 'sending' || m.status === 'queued') return true;
  return false;
}

// v6.2.0: sin clave de cifrado del contacto (aún no la envió) o contacto ausente → sigue pendiente, no fallido
export function _failStatus(err) {
  // Ronda 2767: 'LAN_DOWN' (el Wi-Fi se cortó y se espera a que vuelva, regla del dueño): pendiente, no "!" (al acabar
  // la espera sale por Bluetooth o por el Wi-Fi que volvió)
  // 3211: IN_MAILBOX = sin confirmación por Bluetooth pero ya en el buzón de internet (red de seguridad): enviado (✓)
  if (err && err.code === 'IN_MAILBOX') return 'sent';
  // 3252 (diagnóstico del S24 19-11 14:54): internet caído un momento (NET_DOWN: relés reconectando) tampoco es un fallo del mensaje:
  // queda pendiente y sale solo al volver (antes «fallido» y entregado 1 s después)
  // 3342 (diag. S24 25-11 14:14, un texto a Roberto ✗ en 9 s): los relés que lo rechazan por límite («banned: rate-limit») tampoco: no salió, queda
  // pendiente y lo retoma el reenvío (con su espera, 3328) por otro relé, otro puente u otro camino
  return (err && (err.code === 'NO_KEY' || err.code === 'NO_CRYPTO' || err.code === 'PEER_ABSENT' || err.code === 'LAN_DOWN' || err.code === 'NET_DOWN' || err.code === 'NET_REJECTED' || /^Rechazado por los relés/.test(String(err.message || '')))) ? 'pending' : 'failed'; // 3343: el código se pierde al pasar por los reintentos (diag. 17:19, «failed» 11 s)
}

// F15 (dueño 16-12): ✕ «failed» solo al vencer (24 h, envio_estado.js) o si es imposible; todo fallo de envío con reintento por delante
// queda ⏳ pendiente «Esperando a que lo reciba» (el reenvío lo retoma). IN_MAILBOX = ya en el buzón de internet: enviado.
export function _esperaStatus(err) {
  if (err && err.code === 'IN_MAILBOX') return 'sent';
  return (err && err.imposible === true) ? 'failed' : 'pending';
}

export function _vaultUpdateMessageStatus(nexoId, msgId, status, opts) {
  try {
    if (window.vaultUpdateMessageStatus && typeof window.vaultUpdateMessageStatus === 'function') {
      return window.vaultUpdateMessageStatus(nexoId, msgId, status, opts);
    }
  } catch (e) {}
  return Promise.resolve();
}

export function _vaultGetOrCreateContact(nexoId, displayName, deviceName) {
  try {
    if (window.vaultGetOrCreateContact && typeof window.vaultGetOrCreateContact === 'function') {
      return window.vaultGetOrCreateContact(nexoId, displayName || deviceName);
    }
  } catch (e) {}
  return Promise.resolve();
}

// 10-12 (AREAS (a)3): lo RECIBIDO que aún se está guardando (fuera de _payloadChain). La puerta de llegadas (llegadas.js) espera a que
// esto quede vacío —un hecho— en vez de adivinar con «nada nuevo en 500 ms».
var _rxSaving = new Set();
export function rxSavesPending() { return _rxSaving.size ? Promise.all(Array.from(_rxSaving)).then(function() { return rxSavesPending(); }) : Promise.resolve(); }
export function _vaultAppendMessage(nexoId, msg, isOwn) {
  try {
    if (window.vaultAppendMessage && typeof window.vaultAppendMessage === 'function') {
      var pr = Promise.resolve(window.vaultAppendMessage(nexoId, msg, isOwn));
      if (!isOwn) { var done = pr.then(function() {}, function() {}); _rxSaving.add(done); done.then(function() { _rxSaving.delete(done); }); }
      return pr;
    }
  } catch (e) {}
  return Promise.resolve();
}

export function _hydrateAttachments(msgs) {
  try {
    if (window.vaultHydrateAttachments && typeof window.vaultHydrateAttachments === 'function') return window.vaultHydrateAttachments(msgs);
  } catch (e) {}
  return Promise.resolve(msgs);
}

// EDC_LIMITES cambio 3 (07-12): ¿puede tener algo mío pendiente? (índice de pendientes; sin él o ante cualquier duda: sí, y se lee su historial como siempre)
// conEnviados: también lo que solo tiene el ✓ de hace menos de un día (lo que espera el calendario de búsqueda, _pendingAgeOf)
export function _pendMaybe(nx, conEnviados) {
  try { if (typeof window !== 'undefined' && typeof window.vaultPendMaybe === 'function') return Promise.resolve(window.vaultPendMaybe(nx, !!conEnviados)).then(function(v) { return v !== false; }, function() { return true; }); } catch (e) {}
  return Promise.resolve(true);
}

export function _vaultLoadMessages(nexoId) {
  try {
    if (window.vaultLoadMessages && typeof window.vaultLoadMessages === 'function') {
      return window.vaultLoadMessages(nexoId);
    }
  } catch (e) {}
  return Promise.resolve([]);
}

export function _autoScanRegister(nexoId) {
  try { if (window.autoScan && typeof window.autoScan.register === 'function') window.autoScan.register(nexoId); } catch (e) {}
}

export function _autoScanUnregister(nexoId) {
  try { if (window.autoScan && typeof window.autoScan.unregister === 'function') window.autoScan.unregister(nexoId); } catch (e) {}
}

export function _autoScanStart() {
  try { if (window.autoScan && typeof window.autoScan.start === 'function') window.autoScan.start(); } catch (e) {}
}

// 2995 (diagnóstico del dueño 10-11 12:46: la app se reinició enviando un APK de 25 MB y, al volver, el adjunto pendiente «no se pudo
// leer del teléfono» y se marcaba ✗ de inmediato y en cada reenvío): un adjunto cuyo archivo aún no se lee (a medio escribir, disco
// ocupado) NO pasa a ✗ a la primera: queda ⏳ y se reintenta. Solo se da por perdido tras 3 intentos fallidos Y 5 minutos desde el 1.º.
export function _attMissDecision(memo, mid, now) {
  var m = memo[mid] || (memo[mid] = { n: 0, t0: now });
  m.n++;
  m.tl = now;
  return (m.n >= 3 && now - m.t0 >= 300000) ? 'fail' : 'wait';
}
// 3003 (diagnóstico automático S24 build 3001, 11-11 03:42): el mismo adjunto sin datos se volvía a cargar del disco (25 MB, 450–750 ms) en
// CADA vuelta del reenvío (decenas por minuto, para tres contactos) hasta reiniciar la app. Tras un intento fallido se enfría: no se
// vuelve a leer hasta pasados 5 s, 10 s, 20 s, 40 s y 60 s (tope) del último intento. Mientras tanto el adjunto sigue ⏳ pendiente.
export function _attMissCooling(memo, mid, now) {
  var m = memo && memo[mid];
  if (!m || !m.tl) return false;
  var wait = Math.min(60000, 5000 * Math.pow(2, Math.max(0, m.n - 1)));
  return now - m.tl < wait;
}
