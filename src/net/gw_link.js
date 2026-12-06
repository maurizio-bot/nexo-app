/**
 * NEXO — PUENTE A INTERNET por un NEXO cercano (dueño 13-11, parte 1: solo textos)
 *
 * «Mando un mensaje y no tengo internet: sale por Bluetooth a alguien cercano que sí tiene, ese lo sube al buzón de
 * internet y le llega a mi contacto; la respuesta vuelve por ahí». Y la RED (dueño 13-11): si el puente de la ida ya no
 * está para el regreso, no se pierde nada — la respuesta queda en MI buzón de los relés y cualquier NEXO con internet
 * que esté cerca me la recoge («recoge lo mío»); se usan hasta 3 puentes a la vez. Sin ubicación (Bluetooth declara
 * neverForLocation): la cercanía la da el propio enlace.
 *
 * Cómo: el teléfono sin internet (A) usa al vecino (B) como si fuera un RELÉ más. Para net_link.js es una conexión de
 * relé «virtual» (clave gw:<nexoId de B>) cuyo «socket» manda cada frame NIP-01 por Bluetooth/Wi-Fi local a B; B abre
 * su PROPIA conexión al relé que A eligió (uno de los que B usa) y le pasa los frames en los dos sentidos. Todo lo de
 * net_link sigue igual por encima: el sobre va cifrado para el contacto (B no lo puede leer: ve un evento firmado con
 * una clave de un solo uso), la suscripción a MIS etiquetas es la que recoge lo mío, el saludo dice «en línea», el
 * ✓ es «un relé lo guardó» y el ✓✓ vuelve cuando lo confirma el contacto.
 *
 * Paquetes por Bluetooth ({v:1,type:'ig',op,from,s,…}; la parte nativa los ignora: BgInbox → IGNORE):
 *   A→B  q  ¿tienes internet para prestarme?          B→A  a  sí (u: relés que uso) / no (u: [])
 *   A→B  o  abre la sesión s con el relé u            B→A  k  abierta (ok:1) / no (ok:0)
 *   A→B  f  frame para el relé (d)                    B→A  e  frame del relé (d)
 *   A→B  c  cierra la sesión s                        B→A  x  la sesión s se cerró
 *   A→B  w  «toque» FCM al token t (el despertador del contacto también sale por el puente)
 *
 * Límites del que presta (para que no se abuse de su internet): solo eventos de mensajes privados (kind 1059) y trozos del
 * buzón de archivos (parte 3: fotos y notas de voz pequeñas, hasta GW_FILE_MAX_B64) firmados, suscripciones solo a esos
 * mensajes, pedir trozos por id (≤ 16), AUTH (NIP-42) y CLOSE; vídeos y archivos grandes quedan ⏳ (net_link.mailboxFilesOk).
 * Tope de BYTES por teléfono que pide (2 MB/h, 10 MB/día), de eventos por minuto y por día, pocas sesiones a la vez,
 * y nada con la batería baja (Jump.canRelay). SIN interruptor (dueño 13-11: «si alguien escoge NEXO es para estar comunicado,
 * no para romper esa red»): todo NEXO con internet presta el suyo, con estos topes.
 */
import { wakePost } from './wake_post.js';
import { netEventValid } from './net_link.js';
import { BLOB_KIND, FETCH_BATCH } from './blob_mailbox.js';
import { helped, noteHelp, GW_TEXT_MAX } from './gw_helpers.js';

var GW_KIND = 1059;                 // mensajes privados (el KIND de net_link)
var GW_PRES_KIND = 30078;           // 06-12: avisos de presencia de mis contactos (PRES_KIND de net_pres.js; aquí sin importarlo)
var GW_AFTER_MS = 8000;             // sin relés propios al menos esto → buscar puente
var GW_MAX = 3;                     // puentes a la vez (dueño: «al menos dos opciones más»)
var GW_ASK_MS = 30000;              // a un mismo vecino se le pregunta como mucho cada 30 s (si no contesta: 1, 2, 4… hasta 5 min)
var GW_ASK_MAX_MS = 300000;
var GW_NO_MS = 120000;              // un vecino que dijo «no» no se vuelve a preguntar en 2 min
var GW_SEEK_MS = 30000;             // parte 2: sin puente y CON algo mío esperando, como mucho cada 30 s se prueba con NEXO desconocidos cercanos
var GW_SEEK_RECENT_MS = 60000;      // … sin nada que mandar pero con un puente usado hace < 30 min (espero respuestas): cada minuto
var GW_RECENT_MS = 30 * 60000;
var GW_SEEK_IDLE_MS = 10 * 60000;   // … si no, solo cada 10 min (para «recoge lo mío»): no gastar radio en un apagón general
var GW_NEED_MS = 3 * 60000;         // «algo mío esperando» = Jump buscó camino para un mensaje propio hace menos de 3 min
var GW_SEEK_TRY_MS = 60000;        // 01-12: a un cercano ya intentado en la búsqueda no se le vuelve a llamar en 1 min (que pase el siguiente)
var GW_SEEK_N = 2;                  // … con 2 a la vez (los de mejor señal)
// 3072 (dueño 13-11: «si el vivo no sirve o otro teléfono no sirve, se tiene que buscar otro, y así sucesivamente hasta encontrar
// un puente válido»): BÚSQUEDA EN CADENA. Al preguntar, si en GW_ANSWER_MS nadie ofreció (dormido, sin internet), se prueba en el
// acto con los siguientes NEXO cercanos —contactos sin enlace incluidos— sin esperar al latido de 15/30 s; así hasta dar con uno
// (o como mucho GW_CHAIN_MS seguidos; luego, el ritmo de siempre). Cada paso queda en el diagnóstico.
var GW_ANSWER_MS = 5000;
var GW_CHAIN_MS = 3 * 60000;
var GW_OFFER_TTL_MS = 90000;        // una oferta «sí» vale 90 s si no se usa
var GW_OPEN_MS = 10000;             // la sesión tiene que abrirse en 10 s
var GW_REAL_BACK_MS = 5000;         // volvió el internet propio y sigue 5 s → se sueltan los puentes
var SRV_MAX_SESSIONS = 4;           // sesiones a la vez en el que presta
var SRV_IDLE_MS = 10 * 60000;       // sesión callada 10 min → se cierra
// 03-12 (diag. vivo + S24 11:54–11:56, al sol con Wi-Fi débil): el que presta pasa de Wi-Fi a datos, sus relés vuelven en 0,4 s, pero
// cortaba la sesión AL MOMENTO («sin internet») y el que pide quedaba 7–14 s sin internet y sin camino con todos, cada 20–30 s. Ahora
// un «sin internet» del que presta se espera SRV_BLIP_MS antes de cortar; una sesión cuyo relé se cae avisa «reabre ya» (x con r:1) y el
// que pide la reabre en ~1 s; una sesión pedida en ese rato se abre en cuanto vuelve su internet (no se dice «no»).
var SRV_BLIP_MS = 15000;
var SRV_EV_PER_MIN = 40;            // eventos por minuto por sesión
var SRV_EV_PER_DAY = 1500;          // eventos por día por teléfono que pide
var SRV_UP_MAX = 70000;             // tamaño máximo de un frame que sube (un evento de texto cabe de sobra)
var SRV_DOWN_MAX = 200000;          // tamaño máximo de un frame que baja
var SRV_WAKE_MIN_MS = 8000;         // un toque por token cada 8 s como mucho
var SRV_WAKE_PER_HOUR = 60;
var TX_TRIES = 3;
// Parte 3 (dueño 13-11): FOTOS PEQUEÑAS por el puente. Los trozos del buzón de archivos (BLOB_KIND, ≤ 60 KB cada uno) pasan
// en los dos sentidos con un tope de BYTES por teléfono que pide; un adjunto de hasta GW_FILE_MAX_B64 caracteres (≈ 300 KB:
// una foto o una nota de voz del chat) sale por el puente; vídeos y archivos grandes siguen ⏳ hasta tener internet propio.
export var GW_FILE_MAX_B64 = 400 * 1024;
var SRV_BLOB_PER_HOUR = 2 * 1024 * 1024;  // bytes (subida + bajada) por teléfono que pide, por hora: todo lo que sube y lo que
var SRV_BLOB_PER_DAY = 10 * 1024 * 1024;  // baja de más de SRV_BYTES_MIN (un texto no cuenta; una foto, sí: buzón o en línea)
var SRV_BYTES_MIN = 4096;
// Puente por WI-FI DIRECT (dueño 13-11: «el cambio de Bluetooth/Wi-Fi Direct también al puente Bluetooth/internet, y que el
// cambio sea ágil»). Los TEXTOS siguen por Bluetooth (montar Wi-Fi Direct cuesta ~5 s); lo PESADO (los trozos del buzón de
// archivos de una foto/archivo) va en UN paquete por Wi-Fi Direct al puente, que lo mete en la sesión del relé de A (las
// confirmaciones vuelven por el camino de siempre); al bajar, el puente junta lo que pidió A y se lo devuelve por Wi-Fi Direct.
// Si Wi-Fi Direct no está o no contesta en GW_WD_OFFER_MS, ese mismo paquete sigue por Bluetooth al instante y Wi-Fi Direct
// con ese puente se aparta GW_WD_COOL_MS (sin esperas largas en cada envío).
export var GW_WD_FILE_MAX_B64 = Math.ceil(5 * 1024 * 1024 * 4 / 3) + 8; // con Wi-Fi Direct al puente: hasta 5 MB (el buzón de archivos)
var GW_WD_MIN = 60000;              // menos que esto (en caracteres) no compensa montar el Wi-Fi Direct: por Bluetooth
var GW_WD_OFFER_MS = 8000;          // el otro no monta el Wi-Fi Direct en este tiempo → por Bluetooth
var GW_WD_COOL_MS = 2 * 60000;      // falló con ese teléfono: lo pesado por Bluetooth estos minutos (sin esperas en cada envío)
var GW_WD_BUSY_MS = 4000;           // Wi-Fi Direct ocupado con otra cosa (un archivo con un contacto): esto como mucho, luego Bluetooth
var GW_BULK_WAIT_MS = 80;           // juntar los trozos que se publican a la vez en un paquete
export var GW_BULK_PAR = 24;        // trozos por paquete por Wi-Fi Direct (~1,3 MB); por Bluetooth, los de siempre (3)
export var GW_BULK_FETCH = 48;      // trozos que se piden por id de una vez por Wi-Fi Direct (por Bluetooth, 16)
var SRV_BULK_GAP_MS = 40;           // el puente mete los trozos del paquete en el relé espaciados (sin saturarlo)
var SRV_BULK_EOSE_MS = 6000;        // bajada en paquete: como mucho se junta esto y se manda lo que haya
var TX_GAP_MS = 35;
var TX_BUSY_MS = 400, TX_BUSY_MAX_MS = 60000; // Bluetooth con la cola llena: se espera y se reintenta EN ORDEN (no se pierde)
var TX_QUEUE_MAX = 400;             // tope de la fila por vecino
// 06-12 (auditoría, hallazgo 3): los mismos tiempos en el nativo sin la app (GwServe.kt); vector común tests/vectores/gw_puente.json
export var GW_SRV_CONF = Object.freeze({ SRV_BLIP_MS: SRV_BLIP_MS, TX_BUSY_MS: TX_BUSY_MS, TX_BUSY_MAX_MS: TX_BUSY_MAX_MS, TX_QUEUE_MAX: TX_QUEUE_MAX, SRV_MAX_SESSIONS: SRV_MAX_SESSIONS, SRV_IDLE_MS: SRV_IDLE_MS });
var SRV_WIFI_PER_HOUR = 20 * 1024 * 1024, SRV_WIFI_PER_DAY = 100 * 1024 * 1024; // el que presta está en Wi-Fi (no gasta datos)
// Auditoría 23-11 (T-G1): los topes de arriba van por el `from` que DICE el paquete; alguien cerca podía decir ser 50 teléfonos
// distintos y multiplicarlos. Ahora cuentan también por ENLACE (el mismo tope que un teléfono: un enlace = un teléfono) y hay un
// TOPE DIARIO TOTAL de lo que este teléfono presta a todos juntos (holgado: ~4 teléfonos usando el puente a fondo todo el día).
var SRV_TOTAL_EV_PER_DAY = 4 * SRV_EV_PER_DAY;
var SRV_TOTAL_BLOB_PER_DAY = 4 * SRV_BLOB_PER_DAY, SRV_TOTAL_WIFI_PER_DAY = 4 * SRV_WIFI_PER_DAY;
var SRV_TOTAL_WAKE_PER_DAY = 500;

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _isNx(x) { return /^nx[0-9a-z]{8}$/.test(x); }
function _rid() { var a = new Uint8Array(6); crypto.getRandomValues(a); return Array.from(a, function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }
function _host(u) { return String(u || '').replace(/^wss?:\/\//, '').replace(/\/.*$/, ''); }
function _mac(m) { return (m || '').toString().toLowerCase().replace(/[:-]/g, '').trim(); }
function _today() { return new Date().toISOString().substring(0, 10); }
function _disabled() { return typeof window !== 'undefined' && window.NEXO_GW === false; }

// ¿Este frame NIP-01 puede subir por el puente? (lo que A le pide al relé a través de B)
export function gwAllowUp(str) {
  if (typeof str !== 'string' || str.length > SRV_UP_MAX) return '';
  var m; try { m = JSON.parse(str); } catch (e) { return ''; }
  if (!Array.isArray(m) || typeof m[0] !== 'string') return '';
  if (m[0] === 'EVENT') {
    var ev = m[1];
    if (m.length !== 2 || !ev || !netEventValid(ev)) return '';
    if (ev.kind === GW_KIND) return 'EVENT';
    if (ev.kind === BLOB_KIND) return 'BLOB'; // parte 3: trozo del buzón de archivos (foto pequeña)
    return '';
  }
  if (m[0] === 'AUTH') { var ea = m[1]; return (m.length === 2 && ea && ea.kind === 22242 && netEventValid(ea)) ? 'AUTH' : ''; }
  if (m[0] === 'CLOSE') return (m.length === 2 && typeof m[1] === 'string' && m[1].length <= 64) ? 'CLOSE' : '';
  if (m[0] === 'REQ') {
    if (m.length !== 3 || typeof m[1] !== 'string' || m[1].length > 64) return '';
    var f = m[2];
    if (!f || typeof f !== 'object' || Array.isArray(f)) return '';
    var ks = Object.keys(f);
    for (var i = 0; i < ks.length; i++) {
      var k = ks[i], v = f[k];
      if (k === 'kinds') { if (!Array.isArray(v) || v.length !== 1 || (v[0] !== GW_KIND && v[0] !== GW_PRES_KIND)) return ''; }
      else if (k === 'authors') { if (!Array.isArray(v) || !v.length || v.length > 400 || v.some(function(x) { return typeof x !== 'string' || !/^[0-9a-f]{64}$/.test(x); })) return ''; }
      else if (k === '#p') { if (!Array.isArray(v) || v.length > 400 || v.some(function(x) { return typeof x !== 'string' || !/^[0-9a-f]{64}$/.test(x); })) return ''; }
      else if (k === 'ids') { if (!Array.isArray(v) || !v.length || v.length > Math.max(FETCH_BATCH, GW_BULK_FETCH) || v.some(function(x) { return typeof x !== 'string' || !/^[0-9a-f]{64}$/.test(x); })) return ''; } // la comprobación (3011) y los trozos de una foto (parte 3)
      else if (k === 'since' || k === 'limit') { if (typeof v !== 'number' || !isFinite(v) || v < 0) return ''; }
      else return '';
    }
    // una suscripción de mensajes (kinds + #p) o la comprobación (ids): nada de «tráeme todo». 06-12: o la de los avisos de presencia
    // (kinds 30078 + authors, en su propia suscripción: net_relays._subscribe la manda aparte por un puente)
    var pres = f.kinds && f.kinds[0] === GW_PRES_KIND;
    if (pres ? (!f.authors || f['#p'] || f.ids) : (f.authors || (!(f.kinds && f['#p']) && !f.ids))) return '';
    return 'REQ';
  }
  return '';
}

// Socket «virtual»: lo que net_link manda al relé sale por Bluetooth hacia el puente
function VSock(gw, br, sid, url) {
  this.gw = gw; this.br = br; this.s = sid; this.url = url;
  this.onopen = null; this.onmessage = null; this.onclose = null; this.onerror = null;
  this._closed = false;
  var self = this;
  this._openTimer = setTimeout(function() { if (!self._opened) { console.warn('[GW] El puente ' + br.nx + ' no abrió la sesión a tiempo'); self._end(); } }, GW_OPEN_MS);
  gw._tx(br.dev, { op: 'o', s: sid, u: url, wd: gw._wdCan() ? 1 : 0 });
}
VSock.prototype.send = function(str) {
  if (this._closed) throw new Error('cerrado');
  str = String(str);
  if (this.gw._bulkUp(this, str)) return; // parte 4: un trozo de foto/archivo va en el paquete por Wi-Fi Direct
  var o = { op: 'f', s: this.s, d: str };
  if (this.gw._bulkReq(this, str)) o.b = 1; // parte 4: «tráeme estos trozos por Wi-Fi Direct»
  this.gw._tx(this.br.dev, o);
};
VSock.prototype.close = function() { if (this._closed) return; this.gw._tx(this.br.dev, { op: 'c', s: this.s }); this._end(); };
VSock.prototype._end = function() {
  if (this._closed) return;
  this._closed = true; clearTimeout(this._openTimer);
  if (this.bulk) { clearTimeout(this.bulk.timer); this.bulk = null; }
  this.gw.socks.delete(this.s);
  if (!this._opened) this.br.fails = (this.br.fails || 0) + 1; // un puente que no abre dos veces se suelta (tick)
  var fn = this.onclose; if (typeof fn === 'function') { try { fn(); } catch (e) {} }
};

export class GwLink {
  constructor(net) {
    this.net = net;
    // lado del que NO tiene internet (cliente)
    this.offers = new Map();   // nx del vecino → { dev, urls, at }
    this.asked = new Map();    // nx → hasta cuándo no se le vuelve a preguntar
    this.unanswered = new Map(); // nx → preguntas seguidas sin respuesta (espera creciente: no gastar batería en un vecino dormido)
    this.askAt = new Map();    // 3072: nx → cuándo se le preguntó (sin respuesta aún): a los GW_ANSWER_MS se pasa al siguiente
    this._chainTimer = null; this._chainSince = 0;
    this.bridges = new Map();  // nx → { nx, dev, url, key }
    this.socks = new Map();    // sid → VSock
    this._realOffSince = 0;
    this._realOnSince = 0;
    // lado del que presta (servidor)
    this.sess = new Map();     // from|sid → { ws, dev, from, url, open, rxAt, evMin: [], buf: [] }
    this.daily = new Map();    // from → { day, n }
    this.linkDaily = new Map(); // T-G1: enlace → { day, n } (eventos del día)
    this.totals = new Map();    // T-G1: 'ev' | 'blob' | 'wake' → total del día (todos juntos)
    this.blobBytes = new Map(); // parte 3: from → { h0, h, day, d } (bytes de lo grande, subida + bajada)
    this.wakes = new Map();    // token → cuándo; from → [tiempos]
    this.stats = { up: 0, down: 0, rejected: 0, sessions: 0, wd: 0, wdKB: 0, wdFail: 0 };
    // parte 4: los dos lados
    this.txq = new Map();      // dev → { items, busy } (envío en orden por Bluetooth)
    this.wdUntil = new Map();  // nx → hasta cuándo no se usa Wi-Fi Direct con él (falló)
    this._wdChain = null;      // una transferencia de Wi-Fi Direct del puente a la vez
    this.askedBy = new Map();  // 3050 (servidor): nx → { dev, at } a quien dije «no» (sin internet): se le avisa al tenerlo
    // 3323: alguien con sesión abierta acaba de ayudarme → se le dice ya que también le paso fotos y audios (oferta nueva con f:1)
    var self = this;
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:gwhelp', function(e) {
      var nx = _nid(e && e.detail);
      self.sess.forEach(function(s) { if (s.from === nx && s.open) self._srvAsk(nx, s.dev); });
    });
  }

  ble() { return this.net && this.net.ble; }
  // T-G1: el teléfono de un enlace (Wi-Fi local: 'lan:<id>'; Bluetooth: el NEXO ID que se le conoce a esa dirección; si no se le
  // conoce, la dirección misma). Sirve de llave de los topes «por enlace» y para saber si dos paquetes vienen del mismo enlace.
  _linkKey(dev) {
    var d = String(dev || '');
    if (d.indexOf('lan:') === 0) return _nid(d.slice(4));
    var ble = this.ble(), nx = '';
    try { nx = _nid(ble && ble._macToNexoId && ble._macToNexoId.get(_mac(d))); } catch (e) {}
    return nx || ('mac:' + _mac(d));
  }
  _sameLink(a, b) { return String(a || '') === String(b || '') || (!!a && !!b && this._linkKey(a) === this._linkKey(b)); }
  // T-L1 (wifi_direct.js): ¿esperamos un paquete del puente por Wi-Fi Direct de `from` por este enlace? 'u' = soy el que presta y
  // tengo su sesión abierta; 'd' = soy el que pidió y `from` es mi puente. Solo así se le monta el grupo a alguien que no es
  // contacto (el puente casi nunca lo es).
  wdExpect(from, dev, dir) {
    from = _nid(from); var self = this, ok = false;
    if (dir === 'u') this.sess.forEach(function(s) { if (s.from === from && s.open && self._sameLink(s.dev, dev)) ok = true; });
    else if (dir === 'd') this.socks.forEach(function(vs) { if (!vs._closed && vs._opened && vs.br && vs.br.nx === from && self._sameLink(vs.br.dev, dev)) ok = true; });
    return ok;
  }
  // T-G1: contador diario (por enlace o total). true si aún cabe `n` (y lo gasta)
  _dayCount(map, key, n, max) {
    var day = _today(), d = map.get(key);
    if (!d || d.day !== day) { d = { day: day, n: 0 }; map.set(key, d); if (map.size > 300) map.delete(map.keys().next().value); }
    if (d.n + n > max) return false;
    d.n += n; return true;
  }
  _dayLeft(map, key, max) { var d = map.get(key); return !(d && d.day === _today() && d.n >= max); }
  me() { return this.net ? this.net.me() : ''; }

  // Vecinos con enlace listo (Bluetooth o Wi-Fi local; nunca «net:», que sería internet sobre internet)
  _neighbors() {
    var ble = this.ble(), out = new Map();
    try {
      var rel = ble && ble.relay;
      var m = rel && typeof rel._computeNeighbors === 'function' ? rel._computeNeighbors() : (rel && rel.neighbors) || new Map();
      m.forEach(function(dev, nx) { if (_isNx(_nid(nx)) && !/^net/i.test(String(dev))) out.set(_nid(nx), dev); });
    } catch (e) {}
    return out;
  }

  // Parte 4: por Bluetooth, EN ORDEN y sin perder nada por la cola llena. Android acepta un mensaje entero o ninguno (cola de
  // ~500 trozos de radio; el frame de un trozo de foto son ~110): antes, con la cola llena se reintentaba 3 veces en 1 s y se
  // perdía, y un EOSE pequeño podía adelantarse a los trozos que bajaban (la foto quedaba incompleta).
  _tx(dev, o) {
    var ble = this.ble();
    if (!ble || typeof ble._sendMessageNative !== 'function' || !dev) return;
    var pkt = Object.assign({ v: 1, type: 'ig', from: this.me() }, o);
    try { if (ble.relay && typeof ble.relay._touch === 'function') ble.relay._touch(dev); } catch (e) {} // una conexión de paso en uso no se cierra
    var q = this.txq.get(dev);
    if (!q) { q = { items: [], busy: false }; this.txq.set(dev, q); }
    // 06-12 (auditoría, hallazgo 9): con la fila llena, un trozo de una sesión ya no se tira en silencio (el relé recibía el flujo con un
    // hueco y la sesión seguía rota sin que nadie lo supiera): esa sesión se cierra y se reabre (_txLost), como hace el nativo (GwServe).
    // Lo de control (abrir, cerrar, ofertas) es pequeño y se pone igual.
    if (q.items.length >= TX_QUEUE_MAX && (pkt.op === 'e' || pkt.op === 'f')) { this._txLost(dev, q, pkt.op, pkt.s, 'fila llena'); return; }
    q.items.push({ str: JSON.stringify(pkt), t0: Date.now(), tries: 0, op: pkt.op, s: pkt.s });
    if (!q.busy) this._txPump(dev, q);
  }
  // 06-12 (auditoría, hallazgo 9): un trozo de la sesión `sid` no pudo salir (fila llena o error que no es de fila llena tras los reintentos).
  // Antes se descartaba y se seguía con el siguiente: el relé recibía el flujo con un hueco (una suscripción o un evento a medias) y la sesión
  // quedaba rota en silencio. Ahora: fuera de la fila lo que quedaba de esa sesión (ya no sirve) y la sesión se cierra y se REABRE:
  //  - quien presta (trozos «e» hacia el que pide): cierra su conexión al relé y le dice «reabre ya» (x con r:1);
  //  - quien pide (trozos «f» hacia el puente): avisa al puente que la cierre y la vuelve a pedir en ~1 s (_cliReopen).
  _txLost(dev, q, op, sid, why) {
    var self = this, n = 0;
    if (q) q.items = q.items.filter(function(it, i) { var drop = it.op === op && it.s === sid && !(i === 0 && q.busy && it.inFlight); if (drop) n++; return !drop; });
    var push = function(o) { var p = Object.assign({ v: 1, type: 'ig', from: self.me() }, o); var qq = self.txq.get(dev); if (!qq) { qq = { items: [], busy: false }; self.txq.set(dev, qq); } qq.items.push({ str: JSON.stringify(p), t0: Date.now(), tries: 0, op: o.op, s: o.s }); if (!qq.busy) self._txPump(dev, qq); };
    if (op === 'e') {
      var key = null;
      this.sess.forEach(function(x, k) { if (x.sid === sid && self._sameLink(x.dev, dev)) key = k; });
      var ss = key && this.sess.get(key);
      if (!ss) return;
      console.warn('[GW] Un trozo para ' + ss.from + ' no pudo salir (' + why + '): cierro su sesión y le pido que la reabra' + (n ? ' (' + n + ' trozo(s) suyos fuera de la fila)' : ''));
      this._srvClose(key, why, true);
      push({ op: 'x', s: sid, ok: 0, r: 1 });
    } else if (op === 'f') {
      var vs = this.socks.get(String(sid));
      if (!vs || vs._closed) return;
      console.warn('[GW] Un trozo hacia el puente ' + vs.br.nx + ' no pudo salir (' + why + '): cierro la sesión y la vuelvo a pedir' + (n ? ' (' + n + ' trozo(s) fuera de la fila)' : ''));
      push({ op: 'c', s: sid });
      vs._end(); this._cliReopen(vs);
    }
  }
  _txPump(dev, q) {
    var self = this, ble = this.ble(), it = q.items[0];
    if (!it || !ble) { q.busy = false; q.said = false; if (this.txq.get(dev) === q && !q.items.length) this.txq.delete(dev); return; }
    q.busy = true;
    if (!it.t1) it.t1 = Date.now(); // la espera por cola llena cuenta desde que le toca (no desde que entró a la fila)
    // 24-11: con fila larga (la ráfaga del arranque del puente: saludos y suscripciones de todos los contactos), un respiro entre frames para
    // no llenar la radio (el nativo soltaba un mensaje y el enlace se daba por muerto)
    var gap = q.items.length > 4 ? TX_GAP_MS : 0;
    it.inFlight = true;
    ble._sendMessageNative(dev, it.str, null).then(function() { it.inFlight = false; if (q.items[0] === it) q.items.shift(); if (gap) setTimeout(function() { self._txPump(dev, q); }, gap); else self._txPump(dev, q); }, function(e) {
      // 06-12 (auditoría, hallazgo 7): por el código del nativo (BLE_BUSY = cola llena); el texto solo si no trae código
      var busy = e && e.code ? e.code === 'BLE_BUSY' : /llena|busy/i.test(String((e && e.message) || ''));
      it.inFlight = false; it.tries++;
      if (busy ? Date.now() - it.t1 < TX_BUSY_MAX_MS : it.tries < TX_TRIES) { setTimeout(function() { self._txPump(dev, q); }, busy ? TX_BUSY_MS : 300 * it.tries); return; }
      if (q.items[0] === it) q.items.shift();
      if (it.op === 'e' || it.op === 'f') self._txLost(dev, q, it.op, it.s, busy ? 'Bluetooth sin avanzar' : 'error al enviar');
      self._txPump(dev, q);
    });
  }

  // ---------- entrada (ble_messages._prePayload) ----------
  handle(p, deviceId) {
    if (!p || p.type !== 'ig' || typeof p.op !== 'string') return false;
    if (_disabled()) return true;
    var from = _nid(p.from);
    if (!_isNx(from) || from === this.me()) return true;
    switch (p.op) {
      case 'q': this._srvAsk(from, deviceId); break;
      case 'o': this._srvOpen(from, deviceId, p); break;
      case 'f': this._srvUp(from, deviceId, p); break;
      case 'c': { var sc = this.sess.get(from + '|' + p.s); if (sc && this._sameLink(sc.dev, deviceId)) this._srvClose(from + '|' + p.s, 'el otro la cerró', true); break; } // T-G1: solo desde su enlace
      case 'w': this._srvWake(from, p, deviceId); break;
      case 'a': this._cliOffer(from, deviceId, p); break;
      case 'k': this._cliOpened(p); break;
      case 'e': this._cliFrame(p); break;
      case 'x': { var vs = this.socks.get(String(p.s)); if (vs) { console.log('[GW] El puente ' + from + ' cerró la sesión' + (p.r ? ': se le cayó el relé, la reabro ya' : '')); vs._end(); if (p.r) this._cliReopen(vs); } break; }
    }
    return true;
  }

  // ---------- cliente: el teléfono SIN internet ----------
  _realOpen() { var n = 0; this.net.relays.forEach(function(r) { if (r.open && !r.gw) n++; }); return n; }

  tick() {
    if (_disabled()) return;
    var now = Date.now(), net = this.net, self = this;
    this._srvTick(now);
    if (this._held && this._held.size && this._canShare() === 'ok') this._srvReleaseHeld('ya hay internet'); // 06-12 (hallazgo 13): respaldo del aviso
    var real = this._realOpen();
    if (real > 0) {
      this._realOffSince = 0; this._seekAt = 0; this._bridgeAt = 0; this._chainSince = 0; this.askAt.clear();
      if (this.askedBy.size) this._offerAskers(now);
      if (!this._realOnSince) this._realOnSince = now;
      if (this.bridges.size && now - this._realOnSince >= GW_REAL_BACK_MS) {
        console.log('[GW] Volvió el internet propio: suelto ' + this.bridges.size + ' puente(s)');
        this.bridges.forEach(function(b) { self._drop(b, null); });
      }
      return;
    }
    this._realOnSince = 0;
    if (!this._realOffSince) this._realOffSince = now;
    // Sin contactos por internet no hay nada que recoger ni mandar
    if (!net.inTags.size && !net.reqTags.size) return;
    // 3342 (dueño 25-11, Wi-Fi y datos apagados con 3 NEXO cerca: «debe ser más rápido»): sin ninguna red en el teléfono no hay relé propio
    // que esperar: se busca puente a los 1,5 s (con red, como antes: 8 s por si los relés propios vuelven solos)
    if (now - this._realOffSince < (net._noNet ? 1500 : GW_AFTER_MS)) return;
    var nb = this._neighbors();
    // Puentes que ya no están cerca: se sueltan (lo mío sigue en el buzón; otro lo recoge)
    // 3343 (diag. S24 3155 25-11 17:20 y 17:31): al volver a la app la limpieza de enlaces deja al puente un momento «sin enlace» (se recupera
    // 20 ms después) y se soltaba el internet prestado cada vez (otra vez preguntar y abrir sesión). Se suelta solo si sigue sin estar cerca 8 s
    this.bridges.forEach(function(b) {
      if (nb.has(b.nx)) { b.dev = nb.get(b.nx); b.goneAt = 0; return; }
      if (!b.goneAt) { b.goneAt = now; return; }
      if (now - b.goneAt >= 8000) self._drop(b, 'ya no está cerca');
    });
    // Puentes caídos: se reabre la sesión (o se suelta si ya no ofrece)
    this.bridges.forEach(function(b) {
      if ((b.fails || 0) >= 2) { self.asked.set(b.nx, now + GW_NO_MS); self.offers.delete(b.nx); self._drop(b, 'no abre la sesión'); return; }
      var r = net.relays.get(b.key);
      if (r && !r.ws && now >= (r.retryAt || 0)) net._connect(b.key);
      else if (r && r.open && b.sock) b.fails = 0;
    });
    if (this.bridges.size) this._bridgeAt = now;
    if (this.bridges.size >= GW_MAX) return;
    // Ofertas vigentes → puentes nuevos (repartiendo los relés: cada puente a uno distinto si se puede)
    var used = new Set(); this.bridges.forEach(function(b) { used.add(b.url); });
    this.offers.forEach(function(o, nx) {
      if (self.bridges.size >= GW_MAX || self.bridges.has(nx) || !nb.has(nx) || now - o.at > GW_OFFER_TTL_MS || !o.urls.length) return;
      var ok = self._goodUrls(o.urls);
      var url = ok.find(function(u) { return !used.has(u); }) || ok[self.bridges.size % ok.length];
      used.add(url);
      self._use(nx, nb.get(nx), url);
    });
    if (this.bridges.size >= GW_MAX) return;
    // Preguntar a los vecinos
    var askedNow = 0;
    nb.forEach(function(dev, nx) {
      if (self.bridges.has(nx)) return;
      var t = self.asked.get(nx) || 0;
      if (now < t) return;
      var n = self.unanswered.get(nx) || 0;
      self.unanswered.set(nx, n + 1);
      self.asked.set(nx, now + Math.min(GW_ASK_MAX_MS, GW_ASK_MS * Math.pow(2, n)));
      self._tx(dev, { op: 'q' });
      self.askAt.set(nx, now); askedNow++;
      console.log('[GW] Sin internet propio: pregunto a ' + nx + ' si me presta el suyo');
    });
    if (askedNow) this._armChain();
    // Parte 2 (dueño 13-11: «cualquier NEXO cercano»): sin ningún puente, se conecta «de paso» (como Jump) con NEXO cercanos que
    // no son contactos —vistos al escanear por su NEXO ID o por su código rotativo— solo para preguntarles; los de mejor señal.
    // Parte 2 (dueño 13-11: «si el teléfono que hizo de puente ya no está para el regreso, ya no me van a encontrar»): ningún
    // vecino conectado presta internet → NEXO desconocidos cercanos, de paso. Con algo mío esperando, cada 30 s (Jump ya
    // conecta de paso por eso mismo); sin nada que mandar pero con un puente usado hace poco —espero la respuesta, que
    // quedó en MI buzón—, cada minuto; si no, cada 10 min. Por teléfono rige además la espera por fallos de Jump (1, 2, 4… min).
    var rel = this.ble() && this.ble().relay, need = !!(rel && now - (rel.needAt || 0) < GW_NEED_MS);
    var recent = !!this._bridgeAt && now - this._bridgeAt < GW_RECENT_MS;
    var every = need ? GW_SEEK_MS : recent ? GW_SEEK_RECENT_MS : GW_SEEK_IDLE_MS;
    var since = this._seekAt || (need || recent ? 0 : this._realOffSince);
    // 30-11 (puente5.js): a los que se acaban de conectar de paso se les pregunta en cuanto estén listos (antes, en esta primera búsqueda,
    // la pregunta esperaba al latido de 15 s: el puente tardaba hasta 12 s más)
    if (!this.bridges.size && now - since >= every) { this._seekAt = now; if (this._seekStrangers(nb, now)) this._askSoon(); }
  }

  // again: segunda vuelta tras un escaneo propio (sin nada que mandar no hay re-búsqueda de contactos que escanee)
  _seekStrangers(nb, now, again) {
    var ble = this.ble(), rel = ble && ble.relay, self = this, tried = 0;
    if (!rel || typeof rel._connect !== 'function') return;
    var fresh = function(v) { return v && now - (v.ts || 0) < 60000; };
    var byRssi = function(a, b) { return (b.rssi || -100) - (a.rssi || -100); };
    var known = [], seekTry = this._seekTry || (this._seekTry = new Map());
    // 3072: también los CONTACTOS cercanos sin enlace (antes solo desconocidos); uno con el Bluetooth en pausa lo descarta _connect
    if (rel.nearby) rel.nearby.forEach(function(v, nx) {
      if (fresh(v) && !nb.has(nx) && !self.bridges.has(nx) && now >= (self.asked.get(nx) || 0) && now >= (seekTry.get(nx) || 0)) known.push({ nx: nx, dev: v.deviceId, rssi: v.rssi });
    });
    known.sort(byRssi).slice(0, GW_SEEK_N).forEach(function(c) { if (rel._connect(c.nx, c.dev)) { tried++; seekTry.set(c.nx, now + GW_SEEK_TRY_MS); } });
    if (tried < GW_SEEK_N && rel.anon && typeof rel._connectAnon === 'function') {
      var an = []; rel.anon.forEach(function(a) { if (fresh(a)) an.push(a); });
      an.sort(byRssi).slice(0, GW_SEEK_N - tried).forEach(function(a) { if (rel._connectAnon(a.deviceId, true)) tried++; });
    }
    // 01-12 (puente5.js tras el escalón 3: 52 s en vez de ~22): un contacto «cercano» al que no se llega (se fue) ocupaba la ronda y
    // hasta la siguiente (30 s) no se probaba a nadie más. Ahora el intentado no se repite en GW_SEEK_TRY_MS y, si en GW_ANSWER_MS
    // nadie de esta ronda llegó a contestar, la cadena sigue con los siguientes (_chainNext)
    if (tried) { console.log('[GW] Sin internet ni puente: pruebo con ' + tried + ' NEXO cercano(s) de paso'); this._armChain(); }
    else if (!again && typeof rel._scan === 'function') {
      // Nadie visto en el último minuto: escaneo (como Jump al buscar camino) y pruebo con lo que aparezca
      // 01-12 (CI 3192, puente5 64 s): si el escaneo no trae a nadie (o Android lo frena por el cupo de escaneos), la cadena vuelve a
      // probar a los GW_ANSWER_MS (dentro de sus 3 min) en vez de esperar a la siguiente ronda de 30 s
      var retry = function() { if (!self.bridges.size && !self._realOpen() && !_disabled()) self._armChain(); };
      rel._scan().then(function() { if (self.bridges.size || self._realOpen() || _disabled()) return; if (self._seekStrangers(self._neighbors(), Date.now(), true)) self._askSoon(); else retry(); }).catch(retry);
    }
    return tried;
  }

  // 3072: búsqueda en cadena (ver GW_ANSWER_MS)
  _armChain() {
    var self = this;
    if (this._chainTimer) return;
    this._chainTimer = setTimeout(function() { self._chainTimer = null; self._chainNext(); }, GW_ANSWER_MS);
  }
  _askSoon() {
    // a los recién conectados se les pregunta en cuanto estén listos (el latido de net_link es cada 15 s)
    var self = this;
    // 30-11 (puente5.js): y otra vez justo al cumplirse la espera de GW_AFTER_MS (con red: 8 s por si vuelven los relés propios); sin ella,
    // si los vecinos quedaban listos dentro de esos 8 s, la primera pregunta esperaba al latido de 15 s
    [2500, 6000, GW_AFTER_MS + 500].forEach(function(ms) { setTimeout(function() { if (!_disabled() && !self._realOpen() && self.bridges.size < GW_MAX) self.tick(); }, ms); });
  }
  _chainNext() {
    if (_disabled() || this._realOpen() || this.bridges.size) { this._chainSince = 0; return; }
    var now = Date.now(), self = this;
    var offer = false;
    this.offers.forEach(function(o) { if (now - o.at <= GW_OFFER_TTL_MS && o.urls.length) offer = true; });
    if (offer) { this.tick(); return; }
    if (!this._chainSince) this._chainSince = now;
    else if (now - this._chainSince > GW_CHAIN_MS) return; // sin suerte en 3 min: sigue el ritmo de siempre
    var silent = [];
    this.askAt.forEach(function(t, nx) { if (now - t >= GW_ANSWER_MS - 50) { silent.push(nx); self.askAt.delete(nx); } });
    if (silent.length) console.log('[GW] ' + silent.join(', ') + (silent.length > 1 ? ' no contestan' : ' no contesta') + ' en ' + (GW_ANSWER_MS / 1000) + ' s (dormido o sin servicio): pruebo con otro NEXO cercano');
    // su hueco de conexión de paso queda para el siguiente candidato (si no, los dormidos ocupan los 3 y nunca se prueba a otro)
    var rel = this.ble() && this.ble().relay;
    if (rel && typeof rel.releaseTransient === 'function') silent.forEach(function(nx) { rel.releaseTransient(nx, 'no presta internet: hueco para otro'); });
    // 3076 (batería de la 3049: resume.js y radiollamada.js fallaban desde la 3072): un «no tengo internet» de un vecino lanzaba
    // la búsqueda de desconocidos (con su escaneo) aunque no hubiera NADA mío esperando: gastaba el cupo de escaneos de Android
    // y conexiones de paso en plena llamada. La cadena es para cuando algo espera salir (o espero respuesta de un puente
    // reciente); si no, sigue el ritmo de siempre del latido (cada 10 min).
    var needNow = !!(rel && now - (rel.needAt || 0) < GW_NEED_MS) || (!!this._bridgeAt && now - this._bridgeAt < GW_RECENT_MS);
    if (!needNow) { this._chainSince = 0; return; }
    this._seekAt = now;
    if (this._seekStrangers(this._neighbors(), now)) this._askSoon();
    else this.tick(); // quizá ya hay vecinos nuevos (o se acaba de conectar uno): se les pregunta
  }
  // Medición de caminos (3050): se acaba de caer el último relé propio → buscar puente a los GW_AFTER_MS justos (no al siguiente
  // latido de 15 s). Antes: el puente tardaba hasta ~2 min en armarse.
  realLost() {
    var self = this;
    if (!this._realOffSince) this._realOffSince = Date.now(); // el plazo GW_AFTER_MS cuenta desde el corte (no desde el siguiente latido)
    clearTimeout(this._lostTimer);
    this._lostTimer = setTimeout(function() { if (!self._realOpen()) self.tick(); }, GW_AFTER_MS + 200);
  }
  // 3052: volvió un relé propio → soltar los puentes a los GW_REAL_BACK_MS justos (antes al latido siguiente: ~24 s ocupando al que presta)
  realBack() {
    var self = this;
    if (this._held && this._held.size) setTimeout(function() { if (self._canShare() === 'ok') self._srvReleaseHeld('volvió el internet'); }, 0); // 06-12 (hallazgo 13)
    if (!this.bridges.size) return;
    if (!this._realOnSince) this._realOnSince = Date.now();
    clearTimeout(this._backTimer);
    this._backTimer = setTimeout(function() { if (self._realOpen()) self.tick(); }, GW_REAL_BACK_MS + 200);
  }
  // ¿Está este vecino haciendo de puente? (Jump no cierra su conexión de paso por falta de uso)
  isBridge(nx) { return this.bridges.has(_nid(nx)); }

  _cliOffer(from, dev, p) {
    this.unanswered.delete(from);
    var urls = Array.isArray(p.u) ? p.u.filter(function(u) { return typeof u === 'string' && /^wss?:\/\//.test(u) && u.length < 200; }).slice(0, 8) : [];
    this.askAt.delete(from);
    if (!urls.length) {
      this.asked.set(from, Date.now() + GW_NO_MS); this.offers.delete(from);
      // 3072: no tiene internet para prestar → al siguiente, sin esperar
      if (!this.bridges.size && !this._realOpen()) { console.log('[GW] ' + from + ' no tiene internet para prestar: pruebo con otro NEXO cercano'); var self = this; setTimeout(function() { self._chainNext(); }, 50); }
      return;
    }
    // parte 4: ¿puede recibir/mandar lo pesado por Wi-Fi Direct? ¿está en Wi-Fi (no gasta sus datos)?
    this.offers.set(from, { dev: dev, urls: urls, at: Date.now(), wd: p.wd === 1, wifi: p.w === 1, files: p.f !== 0 }); // 3323: sin f (versión anterior) como antes
    var br0 = this.bridges.get(from); if (br0) br0.files = p.f !== 0; // 3323: una oferta nueva de un puente en uso (p. ej. ya me pasa archivos)
    if (!this.bridges.has(from) && this.bridges.size < GW_MAX && !this._realOpen()) this.tick();
  }

  // 01-12 (diag. S24 12:22 sin Wi-Fi, por el puente del vivo): el relé del puente se elegía en el orden en que el otro los ofrece, sin mirar
  // lo que YO sé de cada uno: primero relay.damus.io (me tenía castigado) y, al caerse el bueno, offchain.pub (en pausa por su política:
  // no publica lo mío ni lo de mis contactos) → 2 min sin recibir nada de la tablet. Ahora: fuera los que tengo en pausa para publicar
  // (si quedan otros) y el resto por sus puntos, como los relés propios.
  _goodUrls(urls) {
    var net = this.net, now = Date.now(), list = (urls || []).slice();
    if (!net) return list;
    var ok = list.filter(function(u) { var r = net.relays && net.relays.get(u); return !(r && typeof net.relayCooling === 'function' && net.relayCooling(r, now)); });
    if (!ok.length) ok = list;
    try { if (typeof net._ordenReles === 'function') ok = net._ordenReles(ok); } catch (e) {}
    return ok;
  }

  _use(nx, dev, url) {
    var self = this, net = this.net, key = 'gw:' + nx;
    var of = this.offers.get(nx) || {}, of0 = of;
    var b = { nx: nx, dev: dev, url: url, key: key, wd: !!of.wd, wifi: !!of.wifi, files: of.files !== false };
    this.bridges.set(nx, b);
    this._chainSince = 0; this.askAt.clear();
    var r = net.relays.get(key) || { backoff: 2000, waits: new Map() };
    r.gw = nx; r.realUrl = url;
    // 3344 (diag. S23 3155 25-11 17:19–17:21: por el puente de Yael, el relé nos.lol «no contesta a un envío» cada ~13 s y se reabría el MISMO
    // relé 7 veces: lo de recibir llegaba, lo mío no salía). Una sesión que muere a menos de 40 s de abrirse dos veces seguidas → la siguiente,
    // por el mismo puente, a otro de los relés que ofreció
    r.factory = function() {
      var now = Date.now(), of = self.offers.get(nx) || of0;
      if (b.sock && b.sock._openAt && now - b.sock._openAt < 40000) b.quick = (b.quick || 0) + 1; else if (b.sock) b.quick = 0;
      if (b.quick >= 2 && of && of.urls && of.urls.length > 1) {
        var cand = self._goodUrls(of.urls), i = cand.indexOf(b.url), nu = cand[(i + 1) % cand.length];
        if (nu && nu !== b.url) { console.log('[GW] El relé ' + _host(b.url) + ' por el puente ' + nx + ' se cae enseguida: pruebo ' + _host(nu)); b.url = nu; r.realUrl = nu; b.quick = 0; }
      }
      var sid = _rid(); var vs = new VSock(self, b, sid, b.url); self.socks.set(sid, vs); b.sock = vs; return vs;
    };
    r.retryAt = 0;
    net.relays.set(key, r);
    console.log('[GW] Sin internet propio: uso a ' + nx + ' de puente (relé ' + _host(url) + '; ' + this.bridges.size + ' de ' + GW_MAX + ')' +
      (b.wd ? (this._wdCan() ? ', fotos y archivos por Wi-Fi Direct' : ', Wi-Fi Direct no disponible en este teléfono') : ''));
    net._connect(key);
  }

  _drop(b, why) {
    var net = this.net, r = net.relays.get(b.key);
    this.bridges.delete(b.nx);
    if (why) console.log('[GW] Suelto el puente ' + b.nx + ' (' + why + ')');
    if (r) { try { if (r.ws) r.ws.close(); } catch (e) {} net.relays.delete(b.key); }
  }

  // 03-12: el puente perdió su relé (cambio de red): se reabre la sesión en ~1 s (antes esperaba la espera creciente del relé: 7–14 s)
  _cliReopen(vs) {
    var self = this, r = this.net.relays.get(vs.br.key);
    if (!r || !this.bridges.has(vs.br.nx)) return;
    r.retryAt = Date.now() + 1000; r.backoff = 2000;
    setTimeout(function() { self.tick(); }, 1050);
  }

  _cliOpened(p) {
    var vs = this.socks.get(String(p.s));
    if (!vs || vs._closed) return;
    if (!p.ok) {
      console.warn('[GW] El puente ' + vs.br.nx + ' no pudo abrir la sesión' + (p.why ? ' (' + String(p.why).slice(0, 60) + ')' : ''));
      var bnx = vs.br.nx, of = this.offers.get(bnx), self = this;
      this.bridges.delete(bnx); this.net.relays.delete(vs.br.key); vs._end();
      // 3342 (diag. S24 25-11 14:16: «no conecta» y el siguiente intento a los 34 s): ese relé no le abre al puente (p. ej. lo castigó por
      // límite); se prueba YA por el mismo puente con otro de los relés que ofreció (hasta 3), y si no queda ninguno, se suelta la oferta
      if (of) { of.urls = of.urls.filter(function(u) { return u !== vs.url; }); of.bad = (of.bad || 0) + 1; of.at = Date.now(); }
      // 29-11 (contrato G.3): el «no» trae la lista de relés que el puente tiene ahora: se sigue con ella (sin el que acaba de fallar)
      if (of && Array.isArray(p.u)) {
        var nu = p.u.filter(function(u) { return typeof u === 'string' && /^wss?:\/\//.test(u) && u.length < 200 && u !== vs.url; }).slice(0, 8);
        if (nu.length && (of.fresh || 0) < 2) { of.urls = nu; of.bad = 0; of.fresh = (of.fresh || 0) + 1; console.log('[GW] El puente ' + bnx + ' manda su lista de relés de ahora (' + nu.length + '): sigo con ella'); } // i18n-ok: registro
      }
      if (of && of.urls.length && of.bad <= 3) { console.log('[GW] Pruebo otro relé por el mismo puente ' + bnx); setTimeout(function() { self.tick(); }, 50); }
      else this.offers.delete(bnx);
      return;
    }
    vs._opened = true; vs._openAt = Date.now(); clearTimeout(vs._openTimer);
    if (p.f === 0 || p.f === 1) vs.br.files = p.f === 1; // 3323: lo que dice el puente al abrir manda sobre la oferta
    noteHelp(vs.br.nx, 'me prestó su internet'); // 3323
    console.log('[GW] Conectado a internet por el puente ' + vs.br.nx + ' (relé ' + _host(vs.url) + ')');
    var fn = vs.onopen; if (typeof fn === 'function') { try { fn(); } catch (e) {} }
  }

  _cliFrame(p) {
    var vs = this.socks.get(String(p.s));
    if (!vs || vs._closed || !vs._opened || typeof p.d !== 'string') return;
    var fn = vs.onmessage; if (typeof fn === 'function') { try { fn({ data: p.d }); } catch (e) {} }
  }

  // El «toque» FCM del contacto (el despertador va por HTTPS, que este teléfono no tiene): lo pide un puente
  wake(token) {
    var it = this.bridges.values().next();
    if (it.done || !token) return false;
    this._tx(it.value.dev, { op: 'w', t: String(token) });
    return true;
  }

  // 03-12 (AREAS 🔴3; diags vivo + S24 11:48–12:01): ¿le presto internet a nx por un enlace Bluetooth (no Wi-Fi Direct)? Entonces SU
  // internet pasa por ESE Bluetooth: «internet» con él no es otro camino (ida al relé y vuelta por el mismo enlace).
  servingBt(nx) {
    var on = false;
    this.sess.forEach(function(s) { if (s.from === nx && s.open && !s.wd && !/^wd:/i.test(String(s.dev || ''))) on = true; });
    return on;
  }

  // Para el diagnóstico y la interfaz
  summary() {
    var out = [];
    this.bridges.forEach(function(b) { out.push(b.nx + (b.sock && b.sock._opened ? '' : ' (abriendo)')); });
    return { bridges: out, serving: this.sess.size, stats: this.stats };
  }

  // ---------- parte 4: lo pesado por WI-FI DIRECT con el puente (los dos lados) ----------
  _wd() { var b = this.ble(); return b && b.wifiDirect; }
  // ¿Puede ESTE teléfono usar Wi-Fi Direct ahora? (permiso ya concedido: al que presta nunca se le pide nada)
  _wdCan() {
    var wd = this._wd();
    if (!wd || typeof wd.supported !== 'function' || !wd.supported() || typeof wd.send !== 'function') return false;
    var st = wd.status || {};
    return !!st.granted && st.wifiOn !== false;
  }
  _wdCooling(nx) { return Date.now() < (this.wdUntil.get(nx) || 0); }
  // Cliente: ¿lo pesado con este puente va por Wi-Fi Direct?
  wdUp(b) { return !!(b && b.wd && b.sock && b.sock._opened && !b.sock._closed && !this._wdCooling(b.nx) && this._wdCan()); }
  wdAny() { var self = this, any = false; this.bridges.forEach(function(b) { if (self.wdUp(b)) any = true; }); return any; }
  _bridgeOfRelay(r) { return r && r.gw ? this.bridges.get(r.gw) || null : null; }
  // Tamaño máximo de un adjunto por el puente: con Wi-Fi Direct y el que presta en Wi-Fi, lo del buzón de archivos (5 MB);
  // si no, fotos pequeñas (sus datos móviles no se gastan en vídeos)
  fileMaxB64() {
    var self = this, big = false;
    var any = false;
    this.bridges.forEach(function(b) { if (b.files === false) return; any = true; if (b.wifi && self.wdUp(b)) big = true; });
    if (!any && this.bridges.size) return 0; // 3323: ningún puente me pasa archivos (no le he ayudado): quedan ⏳ hasta otro camino
    return big ? GW_WD_FILE_MAX_B64 : GW_FILE_MAX_B64;
  }
  // Para blob_mailbox (vía net_link): trozos a la vez y esperas cuando todo va por puentes
  blobPar() { return this.wdAny() ? GW_BULK_PAR : 0; }
  // ¿Este relé-puente sirve para publicar un trozo? Si algún puente tiene Wi-Fi Direct, solo esos (uno sin él cargaría la
  // radio Bluetooth con la tanda grande y haría esperar a todos)
  blobRelayOk(r) { var b = this._bridgeOfRelay(r); return !this.wdAny() || this.wdUp(b); }
  publishMs(t) { return this.wdAny() ? 180000 : Math.max(t || 0, 60000); } // por Bluetooth un trozo son ~3 s de radio
  fetchBatch(r) { return this.wdUp(this._bridgeOfRelay(r)) ? GW_BULK_FETCH : FETCH_BATCH; }
  fetchMs(r, t) { return this.wdUp(this._bridgeOfRelay(r)) ? 60000 : Math.max(t || 0, 30000); } // sin progreso tanto tiempo (net_link)

  // Cliente: un trozo del buzón que sale → al paquete (se manda a los GW_BULK_WAIT_MS o al juntar GW_BULK_PAR)
  _bulkUp(vs, str) {
    if (str.length < SRV_BYTES_MIN || str.indexOf('["EVENT"') !== 0 || str.indexOf('"kind":' + BLOB_KIND) < 0 || !this.wdUp(vs.br)) return false;
    var self = this, q = vs.bulk || (vs.bulk = { frames: [], timer: null });
    q.frames.push(str);
    if (q.frames.length >= GW_BULK_PAR) this._bulkFlush(vs);
    else if (!q.timer) q.timer = setTimeout(function() { self._bulkFlush(vs); }, GW_BULK_WAIT_MS);
    return true;
  }
  _bulkFlush(vs) {
    var q = vs.bulk, self = this;
    if (!q) return;
    clearTimeout(q.timer); q.timer = null;
    var frames = q.frames; q.frames = [];
    if (!frames.length || vs._closed) return;
    var total = 0; frames.forEach(function(f) { total += f.length; });
    var ble = function() { frames.forEach(function(f) { if (!vs._closed) self._tx(vs.br.dev, { op: 'f', s: vs.s, d: f }); }); };
    if (total < GW_WD_MIN) { ble(); return; }
    this._wdRun(vs.br.nx, vs.br.dev, 'u', 'gw1\n' + vs.s + '\n' + frames.join('\n'), frames.length).then(function(ok) { if (!ok) ble(); });
  }
  // Cliente: ¿pedir estos trozos «por Wi-Fi Direct»? (el puente junta lo que baja hasta el EOSE y lo manda en un paquete)
  _bulkReq(vs, str) { return str.indexOf('["REQ"') === 0 && str.indexOf('"ids":[') > 0 && this.wdUp(vs.br); }

  // Una transferencia de Wi-Fi Direct del puente a la vez. Resuelve true si llegó; false → el que llama manda por Bluetooth.
  _wdRun(nx, dev, dir, data, n) {
    var self = this, again = true;
    var job = function() {
      var wd = self._wd();
      if (!wd || !self._wdCan() || self._wdCooling(nx)) return Promise.resolve(false);
      return self._wdIdle(wd, GW_WD_BUSY_MS).then(function(idle) {
        if (!idle) { console.log('[GW] Wi-Fi Direct ocupado con otra transferencia: ' + n + ' trozo(s) por Bluetooth'); return false; }
        var id = 'gw' + dir + _rid(), t0 = Date.now();
        return wd.send(dev, id, data, { gw: dir }, { offerMs: GW_WD_OFFER_MS, gw: 1, nx: nx }).then(function() {
          var s = (Date.now() - t0) / 1000;
          self.stats.wd++; self.stats.wdKB += Math.round(data.length / 1024);
          console.log('[GW] Wi-Fi Direct ' + (dir === 'u' ? 'al puente ' : 'a ') + nx + ': ' + n + ' trozo(s), ' + Math.round(data.length / 1024) + ' KB en ' + s.toFixed(1) + ' s');
          return true;
        }, function(e) {
          // el otro está con otra transferencia (p. ej. la bajada mientras subo): un reintento en un momento, si no, Bluetooth
          // 06-12 (hallazgo 7): por el código (WDP_BUSY lo dijo el otro, WD_BUSY ya había una aquí); el texto solo sin código
          var ocupado = e && typeof e.code === 'string' && /^WDP?_/.test(e.code) ? (e.code === 'WDP_BUSY' || e.code === 'WD_BUSY') : /ocupado/i.test(String(e && e.message));
          if (ocupado) {
            if (again) { again = false; return new Promise(function(res) { setTimeout(res, 2500); }).then(job); }
            console.log('[GW] El otro tiene Wi-Fi Direct ocupado: ' + n + ' trozo(s) por Bluetooth'); return false;
          }
          self.stats.wdFail++;
          self.wdUntil.set(nx, Date.now() + GW_WD_COOL_MS);
          console.warn('[GW] Wi-Fi Direct con ' + nx + ' no funcionó (' + String(e && e.message).slice(0, 60) + '): lo pesado por Bluetooth ' + Math.round(GW_WD_COOL_MS / 60000) + ' min');
          return false;
        });
      });
    };
    var p = (this._wdChain || Promise.resolve()).then(job, job);
    this._wdChain = p.catch(function() {});
    return p.catch(function() { return false; });
  }
  _wdIdle(wd, ms) {
    if (typeof wd._onLibre === 'function') return wd._onLibre(ms); // 06-12 (auditoría, hallazgos 10 y 14): por aviso, sin sondear cada 150 ms
    if (!wd.busy && !(wd.incoming && wd.incoming.size)) return Promise.resolve(true);
    return new Promise(function(res) {
      var t0 = Date.now(), iv = setInterval(function() {
        if (!wd.busy && !(wd.incoming && wd.incoming.size)) { clearInterval(iv); res(true); }
        else if (Date.now() - t0 > ms) { clearInterval(iv); res(false); }
      }, 150);
    });
  }

  // Llegó un paquete del puente por Wi-Fi Direct (wifi_direct.js, meta.gw). 'u': soy el que presta (trozos para el relé);
  // 'd': soy el que pidió (lo que bajó del relé)
  wdIn(from, dev, data, dir) {
    from = _nid(from);
    if (_disabled() || typeof data !== 'string' || data.indexOf('gw1\n') !== 0) return false;
    var lines = data.split('\n'), sid = lines[1], frames = lines.slice(2), self = this;
    if (!/^[0-9a-f]{12}$/.test(sid || '') || !frames.length) return false;
    if (dir === 'u') {
      var s = this.sess.get(from + '|' + sid);
      if (!s || !s.open) return false;
      // al relé espaciados (como si hubieran llegado de uno en uno; los mismos filtros y topes de siempre)
      frames.forEach(function(f, i) { setTimeout(function() { if (self.sess.get(from + '|' + sid) === s) self._srvUp(from, s.dev, { s: sid, d: f }); }, i * SRV_BULK_GAP_MS); });
      return true;
    }
    if (dir === 'd') {
      var vs = this.socks.get(sid);
      if (!vs || vs._closed || !vs._opened || vs.br.nx !== from) return false;
      frames.forEach(function(f) { self._cliFrame({ s: sid, d: f }); });
      return true;
    }
    return false;
  }

  // Servidor: el que pide sabe usar Wi-Fi Direct y yo también (y no falló hace poco con él)
  _srvWdOk(s) { return !!(s.wd && this._wdCan() && !this._wdCooling(s.from)); }
  _bulkMark(s, str) {
    if (!this._srvWdOk(s)) return;
    var sub = ''; try { sub = JSON.parse(str)[1]; } catch (e) {}
    if (!sub || s.bulk.has(sub) || s.bulk.size >= 4) return;
    var self = this, e = { frames: [], bytes: 0 };
    e.timer = setTimeout(function() { self._bulkEnd(s, sub); }, SRV_BULK_EOSE_MS);
    s.bulk.set(sub, e);
  }
  _bulkDown(s, d) {
    var m = /^\["(EVENT|EOSE|CLOSED)","([^"\\]{1,64})"/.exec(d.slice(0, 90));
    var e = m && s.bulk.get(m[2]);
    if (!e || d.indexOf('\n') >= 0) return false;
    e.frames.push(d); e.bytes += d.length;
    if (m[1] !== 'EVENT') this._bulkEnd(s, m[2]);
    return true;
  }
  _bulkEnd(s, sub, drop) {
    var e = s.bulk.get(sub), self = this;
    if (!e) return;
    s.bulk.delete(sub); clearTimeout(e.timer);
    if (drop || !e.frames.length) return;
    var ble = function() { e.frames.forEach(function(f) { self._tx(s.dev, { op: 'e', s: s.sid, d: f }); }); };
    if (e.bytes < GW_WD_MIN || !this._srvWdOk(s)) { ble(); return; }
    this._wdRun(s.from, s.dev, 'd', 'gw1\n' + s.sid + '\n' + e.frames.join('\n'), e.frames.length).then(function(ok) { if (!ok) ble(); });
  }

  // ---------- servidor: el teléfono que PRESTA su internet ----------
  _canShare() {
    if (_disabled()) return '';
    if (!this._realOpen()) return 'sin internet';
    var rel = this.ble() && this.ble().relay;
    if (rel && typeof rel.canRelay === 'function' && !rel.canRelay()) return 'batería baja';
    return 'ok';
  }
  _realUrls() { var out = []; this.net.relays.forEach(function(r, u) { if (r.open && !r.gw) out.push(u); }); return out; }

  _srvAsk(from, dev) {
    var why = this._canShare();
    // 3050: quien me preguntó y le dije «no» se entera en cuanto tenga internet (antes no volvía a preguntar en 2 min)
    if (why !== 'ok') { this.askedBy.set(from, { dev: dev, at: Date.now() }); if (this.askedBy.size > 50) this.askedBy.delete(this.askedBy.keys().next().value); }
    else this.askedBy.delete(from);
    var ok = why === 'ok';
    // 3323 (reciprocidad, decisión B del dueño 24-11): f:1 = también fotos y audios (me ayudó); f:0 = solo textos
    var urls = ok ? this._realUrls() : [];
    // 29-11 (contrato G.3): lo que le ofrecí, para aceptárselo aunque ese relé ya no esté abierto cuando pida la sesión
    if (ok) { var m = this._offeredTo || (this._offeredTo = new Map()); m.delete(from); m.set(from, { urls: urls, at: Date.now() }); if (m.size > 50) m.delete(m.keys().next().value); }
    this._tx(dev, { op: 'a', u: urls, wd: ok && this._wdCan() ? 1 : 0, w: ok && this.net.wifi ? 1 : 0, f: ok && helped(from) ? 1 : 0 });
  }
  // 29-11 (contrato G.3; diag. S24 28-11 16:44: 1 h sin internet propio y el puente contestando «relé desconocido»): la oferta es una foto
  // de los relés abiertos en ese momento y al pedir la sesión se exigía que el relé siguiera abierto AHORA; pero la sesión abre su PROPIA
  // conexión al relé, no usa la mía. Vale cualquier relé abierto, de los que le ofrecí hace poco (10 min) o de mi lista.
  _srvKnows(from, url) {
    if (this._realUrls().indexOf(url) >= 0) return true;
    var of = this._offeredTo && this._offeredTo.get(from);
    if (of && Date.now() - of.at < 600000 && of.urls.indexOf(url) >= 0) return true;
    try { return (this.net.relayUrls() || []).indexOf(url) >= 0; } catch (e) { return false; }
  }

  // 3050: tengo internet otra vez → «sí» a los vecinos que me preguntaron hace poco (≤ 10 min) y siguen cerca
  _offerAskers(now) {
    var self = this, nb = this._neighbors();
    if (this._canShare() !== 'ok') return;
    this.askedBy.forEach(function(a, nx) {
      self.askedBy.delete(nx);
      if (now - a.at > 600000 || !nb.has(nx)) return;
      console.log('[GW] Ya tengo internet: se lo ofrezco a ' + nx + ' (me había preguntado)');
      self._srvAsk(nx, nb.get(nx));
    });
  }

  _srvOpen(from, dev, p) {
    var self = this, sid = String(p.s || ''), key = from + '|' + sid, url = String(p.u || '');
    var no = function(why) { self.stats.rejected++; self._tx(dev, { op: 'k', s: sid, ok: 0, why: why }); };
    if (!/^[0-9a-f]{12}$/.test(sid)) return;
    var why = this._canShare();
    // 06-12 (auditoría, hallazgo 13): durante un corte corto de mi internet la petición se GUARDA y se atiende al volver los relés (realBack)
    // o al vencer el margen (SRV_BLIP_MS). Antes se reintentaba 12 × 700 ms = 8,4 s, MENOS que el margen de 15 s: con un corte de 9–15 s
    // el que pedía recibía «no» aunque el internet volviera dentro del margen.
    if (why !== 'ok' && this._srvBlip(why, Date.now())) { this._srvHold(from, dev, p); return; }
    if (why !== 'ok') return no(why);
    // 29-11: si de verdad no lo conozco, el «no» lleva mi lista de ahora para que siga con ella sin volver a preguntar
    if (!this._srvKnows(from, url)) { self.stats.rejected++; self._tx(dev, { op: 'k', s: sid, ok: 0, why: 'relé desconocido', u: this._realUrls() }); return; }
    // una sesión por teléfono que pide (la anterior se cierra) y pocas en total. T-G1: «el mismo teléfono» = el mismo ENLACE (antes
    // bastaba con decir el `from` de otro para cerrarle su sesión, y desde un enlace se abrían varias con `from` distintos)
    this.sess.forEach(function(s, k) { if (self._sameLink(s.dev, dev)) self._srvClose(k, 'sesión nueva', false); });
    if (this.sess.size >= SRV_MAX_SESSIONS) return no('ocupado');
    var ws;
    // 13A: con «Usar Tor siempre», lo que presto también sale por Tor (y si aún no está, «no»: nunca directo)
    try { ws = typeof this.net._newSocket === 'function' ? this.net._newSocket(url) : new WebSocket(url); } catch (e) { return no('no conecta'); }
    if (!ws) return no('esperando a Tor');
    var s = { ws: ws, dev: dev, from: from, sid: sid, url: url, open: false, rxAt: Date.now(), evMin: [], wd: p.wd === 1, bulk: new Map() };
    this.sess.set(key, s);
    this.stats.sessions++;
    ws.onopen = function() { s.open = true; s.rxAt = Date.now(); console.log('[GW] Presto internet a ' + from + ' (relé ' + _host(url) + ')'); self._tx(dev, { op: 'k', s: sid, ok: 1, f: helped(from) ? 1 : 0 }); }; // 3323: f al abrir (la oferta pudo ser de antes)
    ws.onmessage = function(ev) {
      var d = ev && ev.data;
      if (typeof d !== 'string' || d.length > SRV_DOWN_MAX) return;
      if (d.length > GW_TEXT_MAX && !helped(from)) { self.stats.rejected++; return; } // 3323: lo grande que baja, solo a quien me ayudó
      // parte 3: lo grande que baja (una foto, un trozo de archivo) también gasta del tope de bytes de quien lo pidió
      if (d.length > SRV_BYTES_MIN && !self._blobSpend(from, d.length, s.dev)) { self.stats.rejected++; return; }
      self.stats.down++;
      if (s.bulk.size && self._bulkDown(s, d)) return; // parte 4: trozos pedidos «por Wi-Fi Direct»: se juntan
      self._tx(s.dev, { op: 'e', s: sid, d: d });
    };
    ws.onclose = function() { if (self.sess.get(key) === s) { self.sess.delete(key); self._tx(s.dev, s.open ? { op: 'x', s: sid, ok: 0, r: 1 } : { op: 'k', s: sid, ok: 0 }); } };
    ws.onerror = function() {};
  }

  _srvUp(from, dev, p) {
    var key = from + '|' + String(p.s || ''), s = this.sess.get(key);
    if (!s || !s.open) return;
    if (!this._sameLink(s.dev, dev)) { this.stats.rejected++; return; } // T-G1: por la sesión solo habla su enlace
    s.dev = dev; s.rxAt = Date.now();
    var kind = gwAllowUp(p.d);
    if (!kind) { this.stats.rejected++; return; }
    if (kind === 'REQ' && p.b === 1) { s.wd = true; this._bulkMark(s, p.d); } // lo pide «por Wi-Fi Direct»: ahora sí puede
    else if (kind === 'CLOSE' && s.bulk.size) { try { this._bulkEnd(s, JSON.parse(p.d)[1], true); } catch (e) {} }
    // 3323: quien no me ha ayudado solo pasa textos (ni trozos de archivo ni eventos grandes)
    if (!helped(from) && (kind === 'BLOB' || (kind === 'EVENT' && p.d.length > GW_TEXT_MAX))) {
      var rid = ''; try { rid = JSON.parse(p.d)[1].id; } catch (e) {}
      this.stats.rejected++;
      this._tx(s.dev, { op: 'e', s: s.sid, d: JSON.stringify(['OK', rid, false, 'restricted: solo textos (reciprocidad del puente)']) });
      return;
    }
    if ((kind === 'BLOB' || (kind === 'EVENT' && p.d.length > SRV_BYTES_MIN)) && !this._blobSpend(from, p.d.length, dev)) {
      var bid = ''; try { bid = JSON.parse(p.d)[1].id; } catch (e) {}
      this.stats.rejected++;
      this._tx(s.dev, { op: 'e', s: s.sid, d: JSON.stringify(['OK', bid, false, 'rate-limited: tope de archivos del puente']) });
      return;
    }
    // los trozos de fotos/archivos los acota el tope de BYTES (parte 4: un archivo de 5 MB son ~95 trozos); los mensajes, esto
    if (kind === 'EVENT') {
      var now = Date.now(), id = '';
      try { id = JSON.parse(p.d)[1].id; } catch (e) {}
      s.evMin = s.evMin.filter(function(t) { return now - t < 60000; });
      var day = new Date().toISOString().substring(0, 10), d = this.daily.get(from);
      if (!d || d.day !== day) { d = { day: day, n: 0 }; this.daily.set(from, d); }
      var lk = this._linkKey(dev);
      if (s.evMin.length >= SRV_EV_PER_MIN || d.n >= SRV_EV_PER_DAY || !this._dayLeft(this.linkDaily, lk, SRV_EV_PER_DAY) || !this._dayLeft(this.totals, 'ev', SRV_TOTAL_EV_PER_DAY)) {
        this.stats.rejected++;
        // se le contesta como un relé (rechazado): su envío falla enseguida y queda ⏳ (no espera 12 s)
        this._tx(s.dev, { op: 'e', s: s.sid, d: JSON.stringify(['OK', id, false, 'rate-limited: tope del puente']) });
        return;
      }
      s.evMin.push(now); d.n++;
      this._dayCount(this.linkDaily, lk, 1, Infinity); this._dayCount(this.totals, 'ev', 1, Infinity);
    }
    try { s.ws.send(p.d); this.stats.up++; } catch (e) {}
  }

  // Parte 3: ¿le queda tope de bytes de archivos a este teléfono? (lo gasta si sí)
  // T-G1: el mismo tope por `from` y por ENLACE (dev), y uno diario total de todo lo que presta este teléfono
  _blobSpend(from, n, dev) {
    var now = Date.now(), day = _today(), self = this, keys = [from];
    if (dev) keys.push('link|' + this._linkKey(dev));
    var wifi = !!(this.net && this.net.wifi); // parte 4: en Wi-Fi no gasta datos del que presta: tope más alto
    var bs = keys.map(function(k) {
      var b = self.blobBytes.get(k);
      if (!b) { b = { h0: now, h: 0, day: day, d: 0 }; self.blobBytes.set(k, b); }
      if (now - b.h0 >= 3600000) { b.h0 = now; b.h = 0; }
      if (b.day !== day) { b.day = day; b.d = 0; }
      return b;
    });
    var over = bs.filter(function(b) { return b.h + n > (wifi ? SRV_WIFI_PER_HOUR : SRV_BLOB_PER_HOUR) || b.d + n > (wifi ? SRV_WIFI_PER_DAY : SRV_BLOB_PER_DAY); })[0];
    var td = this.totals.get('blob');
    if (!over && td && td.day === day && td.n + n > (wifi ? SRV_TOTAL_WIFI_PER_DAY : SRV_TOTAL_BLOB_PER_DAY)) over = { h: 0, d: td.n, total: true };
    if (over) {
      var b0 = bs[0];
      if (!b0.said || now - b0.said > 600000) { b0.said = now; console.log('[GW] ' + from + ' llegó al tope de datos por el puente' + (over.total ? ' (tope diario total)' : '') + ' (' + Math.round(over.h / 1024) + ' KB esta hora, ' + Math.round(over.d / 1024) + ' KB hoy)'); }
      return false;
    }
    bs.forEach(function(b) { b.h += n; b.d += n; });
    this._dayCount(this.totals, 'blob', n, Infinity);
    if (this.blobBytes.size > 400) this.blobBytes.delete(this.blobBytes.keys().next().value);
    return true;
  }

  _srvClose(key, why, quiet) {
    var s = this.sess.get(key);
    if (!s) return;
    this.sess.delete(key);
    if (s.bulk) { s.bulk.forEach(function(e) { clearTimeout(e.timer); }); s.bulk.clear(); }
    try { s.ws.onclose = null; s.ws.close(); } catch (e) {}
    if (!quiet) this._tx(s.dev, { op: 'x', s: s.sid });
    console.log('[GW] Dejo de prestar internet a ' + s.from + ' (' + why + ')');
  }

  // ¿un «sin internet» de hace menos de SRV_BLIP_MS? (cambio de red del que presta: sus relés suelen volver en segundos)
  _srvHold(from, dev, p) {
    var self = this;
    if (!this._held) this._held = new Map();
    this._held.set(from + '|' + String(p.s || ''), { from: from, dev: dev, p: p });
    if (!this._holdT) {
      var left = Math.max(50, (this._noShareAt || Date.now()) + SRV_BLIP_MS - Date.now() + 50);
      this._holdT = setTimeout(function() { self._holdT = null; self._srvReleaseHeld('vence el margen'); }, left);
    }
  }
  // Atiende lo guardado: con internet se abre; si el margen venció sin él, «no» (lo decide _srvOpen otra vez)
  _srvReleaseHeld(why) {
    var self = this, h = this._held;
    if (!h || !h.size) return;
    this._held = new Map();
    if (this._holdT) { clearTimeout(this._holdT); this._holdT = null; }
    console.log('[GW] ' + h.size + ' sesión(es) pedida(s) durante el corte: se atienden (' + why + ')');
    h.forEach(function(x) { self._srvOpen(x.from, x.dev, x.p); });
  }
  _srvBlip(share, now) {
    if (share !== 'sin internet') { this._noShareAt = 0; return false; }
    if (!this._noShareAt) this._noShareAt = now;
    return now - this._noShareAt < SRV_BLIP_MS;
  }

  _srvTick(now) {
    var self = this;
    if (!this.sess.size) return;
    var share = this._canShare(), blip = this._srvBlip(share, now);
    var nb = this._neighbors();
    this.sess.forEach(function(s, k) {
      if (share !== 'ok' && !blip) self._srvClose(k, share, false);
      else if (now - s.rxAt > SRV_IDLE_MS) self._srvClose(k, 'sin actividad', false);
      else if (!nb.has(s.from) && now - s.rxAt > 60000) self._srvClose(k, 'ya no está cerca', true);
    });
  }

  _srvWake(from, p, dev) {
    var t = String(p.t || ''), now = Date.now(), net = this.net;
    if (t.length < 20 || t.length > 4096 || this._canShare() !== 'ok') return;
    if (now - (this.wakes.get(t) || 0) < SRV_WAKE_MIN_MS) return;
    var hk = 'h|' + from, list = (this.wakes.get(hk) || []).filter(function(x) { return now - x < 3600000; });
    // T-G1: también por enlace, y un tope diario total
    var lkk = 'l|' + this._linkKey(dev), llist = (this.wakes.get(lkk) || []).filter(function(x) { return now - x < 3600000; });
    if (list.length >= SRV_WAKE_PER_HOUR || llist.length >= SRV_WAKE_PER_HOUR) return;
    if (!this._dayCount(this.totals, 'wake', 1, SRV_TOTAL_WAKE_PER_DAY)) return;
    llist.push(now); this.wakes.set(lkk, llist);
    list.push(now); this.wakes.set(hk, list); this.wakes.set(t, now);
    if (this.wakes.size > 500) this.wakes.delete(this.wakes.keys().next().value);
    var url = net.senderUrl && net.senderUrl();
    if (!url || typeof fetch !== 'function') return;
    // SOLO el token (como el despertador normal), nunca contenido
    wakePost(url, t, typeof net.wakeFetch === 'function' ? net.wakeFetch() : undefined).catch(function() {}); // 3248; 13A: por Tor si toca: petición simple (sin pregunta previa que el servicio no contestaba)
  }
}
