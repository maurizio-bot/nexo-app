import { baseScan } from './ble_base.js';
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

export function _generateNexoId() {
  var now = new Date();
  var seconds = now.getSeconds();
  var secBase36 = seconds.toString(36).toUpperCase().padStart(2, '0');
  var uuidPart = _generateUUID().replace(/-/g, '').substring(0, 6).toUpperCase();
  return 'NX' + secBase36 + uuidPart;
}

export function _saveNexoIdToVault(nexoId) {
  return new Promise(function(resolve) {
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (plugin && typeof plugin.saveToFile === 'function') {
      _safeNativeCall(plugin, 'saveToFile', {
        filename: BLE_NEXO_ID_VAULT_FILE,
        content: JSON.stringify({ nexoId: nexoId, createdAt: Date.now() })
      }).then(function() { resolve(nexoId); }).catch(function() { resolve(nexoId); });
    } else { resolve(nexoId); }
  });
}

export function _loadNexoIdFromVault() {
  return new Promise(function(resolve) {
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (plugin && typeof plugin.loadFromFile === 'function') {
      _safeNativeCall(plugin, 'loadFromFile', { filename: BLE_NEXO_ID_VAULT_FILE })
        .then(function(result) {
          if (result && result.exists && result.content) {
            try {
              var data = JSON.parse(result.content);
              if (data.nexoId && data.nexoId.length === 10 && data.nexoId.indexOf('NX') === 0) {
                resolve(data.nexoId); return;
              }
            } catch (e) {}
          }
          resolve(null);
        }).catch(function() { resolve(null); });
    } else { resolve(null); }
  });
}

export function _getOrCreateNexoId() {
  return new Promise(function(resolve) {
    _loadNexoIdFromVault().then(function(existingId) {
      if (existingId) { resolve(existingId); return; }
      var newId = _generateNexoId();
      _saveNexoIdToVault(newId).then(function(id) { resolve(id); });
    });
  });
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
// Build 2959: cupo reservado del escaneo. El fondo (reconexión) se detiene en bgMax; el usuario puede hasta userMax.
// Con bgMax < userMax siempre queda al menos un hueco de la ventana de Android (5/30 s) para el escaneo del usuario,
// así «Agregar» nunca se difiere por culpa del bucle de fondo. true = esa fuente ya llenó su cupo y debe esperar.
export function _scanWindowFullAt(count, max) {
  return (count || 0) >= (max || 0);
}

// Build 2960: dedup de enlaces Bluetooth repetidos al MISMO NEXO (fase «conectar» del orden del Bluetooth). Android abre
// varias conexiones a una persona (su dirección BT rota por privacidad + anunciar vs conectar); al mandar ya elegimos el
// mejor enlace (mayor MTU, _bleReadyFor), pero los de sobra quedan ABIERTOS y tapan la radio (parte de la «foto lenta de
// cerca» y de la lentitud). Dado el grupo de enlaces LISTOS a un NEXO, decide cuál se QUEDA y cuáles se pueden CERRAR.
// Regla: se queda el MEJOR (no-muerto y mayor MTU; empate → el más reciente, mayor `since`); se cierran los demás que NO
// estén ocupados (`busy`: transferencia en curso o chat activo). NUNCA cierra un enlace ocupado ni el único que haya
// (con <2 enlaces devuelve []). Cada enlace: { key(MAC), mtu, dead, since, busy }. Pura y exportada: prueba bledup.js.
// 3027 (diagnósticos S24↔Motorola 12-11, «enlace_abre_cierra» en los DOS teléfonos): cuando los dos se conectan a la vez
// (cada uno como cliente del otro) hay dos enlaces físicos; cada teléfono deduplicaba por su cuenta y, con el mismo MTU, el
// desempate «el más reciente» podía elegir enlaces DISTINTOS a cada lado → cada uno cerraba el del otro, caían los dos y
// vuelta a empezar. Desempate común a los dos: se queda el enlace cuyo CLIENTE es el teléfono de NEXO ID menor (opts.iAmLower:
// soy el menor → me quedo con mi enlace de cliente; si no, con el de servidor). Los dos calculan lo mismo → cierran el mismo.
// 3327 (🔴 1, diez «zombi» del S24 el 24-11 con Roberto, Alex y Zhelowsky): el desempate común por PAPEL dejaba al de NEXO ID mayor con
// su enlace de SERVIDOR, que al volver la app era el viejo (el S24 lo veía a MTU 23 y dejaba de contestar pings), y el menor, de
// acuerdo, cerraba el bueno. Ni el papel ni el MTU sirven para ponerse de acuerdo (cada lado ve el MTU del mismo enlace distinto:
// 3137/3139). ACUERDO EXPLÍCITO: decide UNO SOLO, el de NEXO ID menor (opts.iAmLower), con lo mejor que él ve (vivo, el más
// reciente, luego el MTU); cerrar un enlace lo cierra para los dos, así que el otro solo ve que se cae y usa el que queda. El mayor
// no cierra repetidos (salvo todos muertos, 16c) a menos que el menor lleve > 3 min sin hacerlo (opts.waitedMs: su app dormida).
export var DUP_DECIDER_GRACE_MS = 180000;
export function _dupBleLinksToClose(links, opts) {
  if (!Array.isArray(links) || links.length < 2) return [];
  var valid = links.filter(function (l) { return l && l.key; });
  if (valid.length < 2) return [];
  var alive = valid.filter(function (l) { return !l.dead; });
  // 16c (diagnóstico 20-11 12:32, VICK↔S24): con TODOS los repetidos muertos no se elige uno (cada lado elegía otro y el «elegido»
  // también estaba muerto): se cierran todos los que no estén ocupados y el supervisor abre uno limpio.
  if (!alive.length) return valid.filter(function (l) { return !l.busy; }).map(function (l) { return l.key; });
  if (opts && opts.iAmLower === false && !((opts.waitedMs || 0) >= DUP_DECIDER_GRACE_MS)) return []; // 3327: decide el otro
  var keep = alive[0];
  for (var i = 1; i < alive.length; i++) {
    var l = alive[i], ls = l.since || 0, ks = keep.since || 0;
    // 3262: lo que mejor distingue el bueno es el ORDEN en que se abrieron (la dirección actual del otro, el enlace de después de
    // volver la app); el MTU solo desempata si no se sabe cuál es más nuevo
    var better = ls !== ks ? ls > ks : (l.mtu || 0) > (keep.mtu || 0);
    if (better) keep = l;
  }
  // 3233 (diagnóstico S23 17-11 21:39 con Yaelito): si el que se queda lleva > 15 s sin recibir nada y otro SÍ recibe, ahora no se
  // cierra ninguno (se cerraba el único que funcionaba); el vigilante de pings tumba al callado y en la próxima vuelta se decide.
  var now = opts && opts.now, QUIET = 15000;
  if (now && keep.heard && now - keep.heard > QUIET && valid.some(function (l) { return l.key !== keep.key && l.heard && now - l.heard <= QUIET; })) return [];
  var out = [];
  for (var j = 0; j < valid.length; j++) {
    var x = valid[j];
    if (x.key === keep.key) continue;
    if (x.busy) continue; // nunca cortar uno en transferencia o el del chat activo
    out.push(x.key);
  }
  return out;
}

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
  try { var p = JSON.parse(content); return (p && (p.type === 'nexo_txt' || p.type === 'nexo_act' || p.type === 'nexo_sticker' || p.type === 'nexo_cita' || p.type === 'nexo_diag')) ? p : null; } catch (e) { return null; }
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
export function _cut(s, n) { s = String(s == null ? '' : s); if (s.length <= n) return s; var c = s.charCodeAt(n - 1); return s.substring(0, (c >= 0xD800 && c <= 0xDBFF) ? n - 1 : n); }

// C-1 (07-11): backoff exponencial CON "jitter" (igual), una sola regla para TODO reintento de reconexión (JS y Kotlin
// usan la misma fórmula). Por qué: cuando varios teléfonos se cortan a la vez —el dueño de un grupo se va, todos pierden
// la señal en un concierto, el Bluetooth del coche se apaga— SIN jitter TODOS reintentan en el MISMO instante (2 s, 4 s,
// 8 s…) y chocan en la radio, que es compartida: colisiones de GATT (error 133), la ventana de escaneo de Android (5/30 s)
// se llena para todos a la vez, y la reconexión se alarga justo cuando más se necesita. El jitter los reparte en el tiempo.
// "Igual" (no "full", receta de AWS «Exponential Backoff And Jitter»): mitad FIJA (suelo = exp/2) + mitad ALEATORIA, para
// repartir sin martillar la radio con esperas casi cero. Devuelve ms enteros en [exp/2, exp], con exp = min(base·2^intento, tope).
export function _jitteredBackoff(attempt, baseMs, capMs) {
  var base = baseMs || 2000, cap = capMs || 30000;
  var a = (typeof attempt === 'number' && attempt > 0) ? attempt : 0;
  var exp = Math.min(base * Math.pow(2, a), cap);
  var half = exp / 2;
  return Math.round(half + Math.random() * half);
}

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
  if (k) return _cut(k.t, 50);
  if (!t && typeof content === 'string' && content.charAt(0) === '{') {
    try { var p = JSON.parse(content); if (p && p.attachmentType) t = p.attachmentType; } catch (e) {}
  }
  if (t === 'image') return '📷 Foto';
  if (t === 'video') return '🎬 Vídeo';
  if (t === 'audio' || t === 'voice') return '🎤 Audio';
  if (t === 'location') return '📍 Ubicación';
  if (t === 'contact') return '👤 Contacto';
  if (t) return '📎 Archivo';
  return _cut(content, 50);
}

export function _formatTime(ts) {
  if (!ts) return '';
  var now = Date.now();
  var diff = now - ts;
  if (diff < 60000) return 'Ahora';
  if (diff < 3600000) return Math.floor(diff / 60000) + 'm';
  if (diff < 86400000) {
    var d = new Date(ts);
    return d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
  }
  if (diff < 172800000) return 'Ayer';
  var days = ['Dom', 'Lun', 'Mar', 'Mie', 'Jue', 'Vie', 'Sab'];
  return days[new Date(ts).getDay()];
}

export function _generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    var r = Math.random() * 16 | 0;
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
export function _msgIdOk(id) { return typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,80}$/.test(id); }

export function _normId(id) {
  return (id || '').toString().toLowerCase().trim();
}

export function _normMac(mac) {
  return (mac || '').toString().toLowerCase().replace(/[:-]/g, '').trim();
}

// Fase 2 de Bluetooth, paso 0: un mapa cuya clave es SIEMPRE la dirección normalizada (`_normMac`). PORQUÉ: la hora del último
// paquete (`_lastPongTime`) se escribía con la dirección tal cual («AA:BB:…») y el desempate de repetidos y el tope de enlaces la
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

export function _saveBLEContacts(contacts) {
  if (window.vaultSaveContacts && typeof window.vaultSaveContacts === 'function') {
    window.vaultSaveContacts(contacts);
  }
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
    addedAt: now,
    lastSeen: now,
    online: true,
    unreadCount: 0,
    lastMessage: ''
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
  var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
  if (plugin && typeof plugin.saveToFile === 'function') {
    _safeNativeCall(plugin, 'saveToFile', {
      filename: BLE_PINNED_VAULT_FILE,
      content: JSON.stringify({ pinned: pinned, savedAt: Date.now() })
    }).catch(function() {});
  }
  return idx < 0;
}

export function _loadPinnedFromVault() {
  return new Promise(function(resolve) {
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (plugin && typeof plugin.loadFromFile === 'function') {
      _safeNativeCall(plugin, 'loadFromFile', { filename: BLE_PINNED_VAULT_FILE })
        .then(function(result) {
          if (result && result.exists && result.content) {
            try {
              var data = JSON.parse(result.content);
              if (data.pinned && Array.isArray(data.pinned)) { _blePinnedCache = data.pinned; }
            } catch (e) {}
          }
          resolve();
        }).catch(function() { resolve(); });
    } else { resolve(); }
  });
}

export function _loadSeqCounter() {
  return new Promise(function(resolve) {
    var plugin = (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null;
    if (plugin && typeof plugin.loadFromFile === 'function') {
      _safeNativeCall(plugin, 'loadFromFile', { filename: BLE_SEQ_COUNTER_FILE })
        .then(function(result) {
          if (result && result.exists && result.content) {
            try { var data = JSON.parse(result.content); if (typeof data.seq === 'number') { resolve(data.seq); return; } } catch (e) {}
          }
          resolve(0);
        }).catch(function() { resolve(0); });
    } else { resolve(0); }
  });
}

export function _saveSeqCounter(seq) {
  return new Promise(function(resolve) {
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

export var SUPERVISOR_STATES = {
  UNKNOWN: 'unknown', HEALTHY: 'healthy', CHECKING: 'checking',
  DEGRADED: 'degraded', ZOMBIE: 'zombie', RECONNECTING: 'reconnecting', OFFLINE: 'offline'
};

export function _hasNativeMethod(plugin, method) {
  return plugin && typeof plugin[method] === 'function';
}

export function _safeNativeCall(plugin, method, args) {
  return new Promise(function(resolve, reject) {
    if (!plugin) { reject(new Error('Plugin nativo no disponible')); return; }
    if (typeof plugin[method] !== 'function') { reject(new Error('Metodo ' + method + ' no disponible')); return; }
    if (method === 'startScan') baseScan(); // fase 2, paso 0: línea de base (solo cuenta)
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
  document.body.appendChild(toast);
  requestAnimationFrame(function() { toast.style.opacity = '1'; });
  setTimeout(function() { toast.style.opacity = '0'; setTimeout(function() { if (toast.parentNode) toast.remove(); }, 300); }, 3500);
}

export function _isControlPacket(content) {
  if (!content || typeof content !== 'string' || content.charAt(0) !== '{') return false;
  try {
    var obj = JSON.parse(content);
    if (obj.type === 'ack' || obj.type === 'read_receipt' || obj.type === 'ping' || obj.type === 'pong' || obj.type === 'kx' || obj.type === 'nq' || obj.type === 'ni' || obj.type === 'rt' || obj.type === 'rk' || obj.type === 'rq' || obj.type === 'rp' ||
        obj.type === 'wq' || obj.type === 'wa' || obj.type === 'wn' || obj.type === 'wf' || obj.type === 'wx' ||
        obj.type === 'lq' || obj.type === 'la' || obj.type === 'ln' || obj.type === 'lx' ||
        obj.type === 'gq' || obj.type === 'ga' || obj.type === 'gn' || obj.type === 'gf' || obj.type === 'gr' || obj.type === 'vf' ||
        obj.type === 'fp' || obj.type === 'fo' || obj.type === 'fq' || obj.type === 'fd' || obj.type === 'ig' || obj.type === 'oc' || obj.type === 'or' ||
        obj.type === 'chat_meta' || obj.type === 'chat_chunk' || obj.type === 'block_ack' ||
        obj.type === 'file_meta' || obj.type === 'file_chunk' || obj.type === 'file_resume') return true;
    if (obj.t === 'c' || obj.t === 'f' || obj.t === 'n' || obj.t === 'a' || obj.t === 'ba' || obj.t === 'ss' || obj.t === 'sr') return true;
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
export function _isQuietHidden(m) { return !!m && m.hidden === true && !_isGroupCopy(m); }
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
  return (err && (err.code === 'NO_KEY' || err.code === 'PEER_ABSENT' || err.code === 'LAN_DOWN' || err.code === 'NET_DOWN' || err.code === 'NET_REJECTED' || /^Rechazado por los relés/.test(String(err.message || '')))) ? 'pending' : 'failed'; // 3343: el código se pierde al pasar por los reintentos (diag. 17:19, «failed» 11 s)
}

export function _vaultUpdateMessageStatus(nexoId, msgId, status) {
  try {
    if (window.vaultUpdateMessageStatus && typeof window.vaultUpdateMessageStatus === 'function') {
      return window.vaultUpdateMessageStatus(nexoId, msgId, status);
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

export function _vaultAppendMessage(nexoId, msg, isOwn) {
  try {
    if (window.vaultAppendMessage && typeof window.vaultAppendMessage === 'function') {
      return window.vaultAppendMessage(nexoId, msg, isOwn);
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
