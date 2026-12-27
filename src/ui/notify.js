/**
 * NEXO — Mensajes sin leer y notificaciones (v1.0, ronda 2750)
 *
 * Un único punto por el que pasan todos los mensajes recibidos (texto corto o largo, foto, vídeo, archivo; por
 * Bluetooth, Wi-Fi, internet o Jump): main.js llama a incoming() desde _handleIncomingMessage.
 * - Si el chat de ese contacto está abierto y la app a la vista: no cuenta como no leído.
 * - Si no: suma 1 al contador del chat (la burbuja numerada de la lista) y, con la app en segundo plano, avisa con
 *   una notificación del teléfono (una por chat, con el número de mensajes; el icono de la app muestra ese número).
 * - La confirmación de "leído" de un chat abierto solo sale con la app a la vista; si llega en segundo plano espera.
 * - Al abrir un chat o volver a la app con él abierto se quita su notificación.
 * - F-223 (dueño 27-12: «La marca del visto lo manda el último mensaje que está en la pantalla»): con el chat abierto y la app a la vista queda leído
 *   hasta el último que de verdad se ve; lo que está más abajo sigue sin leer (y cuenta) hasta que se baje.
 * Con el bloqueo de la app activado la notificación no lleva el texto del mensaje.
 */
import { ocultoMudo, ocultoVibra } from './chats_ocultos.js'; // D-11
import { storeGuard } from '../vault/carga_segura.js';
var MAX_SEEN = 2000;
// 3069 (desatasco, resync.js): lo ya contado se guarda en el teléfono (los últimos SEEN_KEEP). Tras reiniciar, un mensaje que el otro
// REENVÍA (desatasco del cifrado, o cualquier reenvío por id) y que ya estaba aquí no vuelve a avisar ni a sumar «no leídos»
var SEEN_FILE = 'nexo_notify_seen.json', SEEN_KEEP = 500;
// 3158 (PENDIENTES 13-11, leidoaviso.js): los msgId SIN LEER por chat también se guardan. Si Android mata la app después de avisar, al
// tocar el aviso la app arranca de cero y abre el chat: sin esto no quedaba nada que confirmar (vivían solo en memoria; el contador
// sí estaba guardado) y el que escribió veía «entregado» para siempre
var UNREAD_FILE = 'nexo_notify_unread.json', UNREAD_CHATS = 100, UNREAD_IDS = 200; // F-223: eran 50 por chat; de más de 200 el «leído» sale igual (el último vale por los anteriores)
var MIRA_MS = 500, AUSENTE_MS = 1500;

// F-223: qué se ve ahora del chat abierto. null = nada (bloqueo puesto, algo encima, chat aún sin pintar). Si no, ve(id): true si está en la
// pantalla o más arriba, false si queda más abajo, undefined si no está dibujado; y abajo: se ve el último recibido
function _pantalla() {
  var mc = document.getElementById('messages-container');
  if (!mc || document.getElementById('nexo-lock')) return null;
  var els = new Map(), ult = null, sinMaqueta = !document.documentElement.clientHeight, fondo = 0, techo = 0;
  mc.querySelectorAll('.message[data-msg-id]').forEach(function(e) { if (!e.classList.contains('own')) { els.set(e.dataset.msgId, e); ult = e; } });
  if (!ult && !mc.children.length) return null; // sin nada recibido dibujado, pero ya pintado (solo lo mío o avisos): lo sin leer es de lo que no se dibuja
  if (!sinMaqueta) {
    var c = mc.getBoundingClientRect(), barra = document.getElementById('input-area'), b = barra && barra.getBoundingClientRect(), x = c.left + c.width / 2;
    fondo = Math.min(c.bottom, b && b.height > 0 ? b.top : c.bottom); // la barra de escribir tapa el final
    techo = c.top; if (!(fondo > techo)) return null;
    if (typeof document.elementFromPoint === 'function' && ![0.2, 0.5, 0.8].some(function(k) { var h = document.elementFromPoint(x, c.top + (fondo - c.top) * k); return !!h && mc.contains(h); })) return null;
  }
  var ve = function(e) { if (sinMaqueta) return true; var r = e.getBoundingClientRect(); return r.bottom - Math.min(r.height / 2, 40) <= fondo || (r.top <= techo + 4 && r.bottom >= fondo); }; // uno más alto que la pantalla: al verse su final o llenarla
  var el = function(id) { return els.get(String(id).replace(/#cita$/, '')); };
  return { abajo: !ult || ve(ult), ve: function(id) { var e = el(id); return e ? ve(e) : undefined; }, archivo: function(id) { var e = el(id); return !!e && !!e.querySelector('.file-attachment, .msg-content img, video, audio'); } };
}

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _call(name, args) {
  var pl = _plugin();
  if (!pl || typeof pl[name] !== 'function') return Promise.resolve(null);
  try { return Promise.resolve(pl[name](args || {})).catch(function() { return null; }); } catch (e) { return Promise.resolve(null); }
}
function _visible() { return typeof document === 'undefined' || document.visibilityState !== 'hidden'; }
// Dueño 14-11 (APK 3052: «a pantalla apagada no suena ni hay notificaciones; a pantalla encendida llegan puntuales»): el chat
// ABIERTO calla su aviso solo en un PARPADEO a segundo plano, como el nativo (BgNotifyPolicy.OPEN_CHAT_GRACE_MS, 3086). Pasado ese
// margen (pantalla apagada, otra app encima) avisa como cualquier otro chat.
// F-200 (dueño 26-12: «Este no me llegó notificación», un audio a los 9 s de salir): eran 15 s y lo callado no avisaba NUNCA. Ahora 5, y callar
// es esperar: si al acabar el margen la app sigue detrás, avisa entonces; si volvió antes, ya lo está leyendo.
var OPEN_CHAT_GRACE_MS = 5000;

export class Notifier {
  constructor(opts) {
    this.ble = opts.ble;                       // () => bleInterface
    this.currentChat = opts.currentChat;       // () => NEXO ID del chat abierto (o null)
    this.hidePreview = opts.hidePreview || function() { return false; };
    this.muted = opts.muted || function() { return false; };   // 3219: chat silenciado (chat_mute.js): cuenta como no leído, sin aviso
    this.suave = opts.suave || function() {};  // F-202: con la app a la vista y sin usarse, un sonido leve
    this.sendRead = opts.sendRead;             // (nexoId, msgId o varios, archivo) => confirmación de leído
    this.seen = new Map();                     // msgId de lo ya contado
    this.notified = new Set();                 // chats con notificación puesta
    this.unreadIds = new Map();                // chat → msgId sin leer (al abrirlo se confirma su lectura)
    this._yaVistos = new Map();                // F-196: chat|msgId que ya leí en su aviso (contesté) y aún no han entrado
    this._porAvisar = new Set();               // F-200: chat|msgId callado al salir de su chat, que avisará al acabar el margen
    this._mudos = new Set();                   // F-223: sin leer que no suman (avisos informativos)
    this._aus = new Map();                     // F-223: chat|msgId sin leer que no está dibujado → desde cuándo
    this._seenWait = null;                     // 3069: lo que llega antes de leer lo guardado espera (un instante)
    var self = this;
    this._loadSeen();
    this._hiddenAt = _visible() ? 0 : Date.now(); // desde cuándo la app no está a la vista (0 = a la vista)
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function() {
      if (_visible()) { self._hiddenAt = 0; self.onVisible(); } else if (!self._hiddenAt) { self._hiddenAt = Date.now(); self._cuenta(_nid(self.currentChat())); }
    });
    if (typeof document !== 'undefined') document.addEventListener('scroll', function(e) { if (e.target && e.target.id === 'messages-container') self._mira(80); }, true); // F-223
    if (typeof window !== 'undefined') {
      window.addEventListener('nexo:unread', function(e) { self._onUnread((e && e.detail) || {}); });
      // #dueño 08-11: avisar al NATIVO qué chat está ABIERTO, para que el aviso de respaldo (el que da el nativo cuando el
      // teléfono congela la app en 2.º plano) NUNCA avise de la persona que tenés en pantalla. El nativo no lo sabía por su
      // cuenta (el chat abierto vivía solo en el JS) → podía asomar un aviso del chat abierto en un parpadeo a segundo plano.
      window.addEventListener('nexo:ble:openChat', function(e) {
        var d = (e && e.detail) || {};
        var cid = _nid(d.contactId || (d.contact && (d.contact.nexoId || d.contact.deviceUUID || d.contact.id)) || '');
        _call('setActiveChat', { chatId: cid });
      });
      window.addEventListener('nexo:ble:closeChat', function() { if (_visible() && self._chat) self._cuenta(self._chat); self._chat = null; _call('setActiveChat', { chatId: '' }); });
    }
  }

  _loadSeen() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.loadFromFile !== 'function') return;
    self._seenWait = [];
    var done = function() { var q = self._seenWait || []; self._seenWait = null; q.forEach(function(m) { self.incoming(m); }); };
    var t = setTimeout(done, 3000); // sin respuesta del disco: no se retiene nada más
    // 07-12 (pérdida de datos): sin poder LEER estos archivos ya no se escriben encima (antes los no leídos guardados se perdían al
    // primer aviso nuevo): el guardado espera, se reintenta y lo de memoria se une a lo leído (carga_segura.js)
    self._gSeen = storeGuard(SEEN_FILE, function() { self._saveSeenSoon(); });
    self._gUnread = storeGuard(UNREAD_FILE, function() { self._saveUnreadSoon(); });
    var pSeen = self._gSeen.load(pl, function(arr) {
      if (Array.isArray(arr)) arr.forEach(function(k) { if (typeof k === 'string' && !self.seen.has(k)) self.seen.set(k, 0); });
    });
    var pUnread = self._gUnread.load(pl, function(o) { // 3158: lo guardado va antes de lo nuevo
      if (o && typeof o === 'object') Object.keys(o).forEach(function(cid) {
        var cur = self.unreadIds.get(cid) || [];
        if (Array.isArray(o[cid])) self.unreadIds.set(cid, o[cid].filter(function(id) { return typeof id === 'string' && cur.indexOf(id) < 0; }).concat(cur).slice(-UNREAD_IDS));
      });
    });
    Promise.all([pSeen, pUnread]).then(function() { clearTimeout(t); if (self._seenWait) done(); });
  }
  // 3158: guarda/añade un msgId sin leer del chat (el «leído» sale al abrirlo) y lo deja en el teléfono enseguida
  _keepUnread(cid, msgId) {
    var ids = this.unreadIds.get(cid) || [];
    ids.push(msgId);
    if (ids.length > UNREAD_IDS) ids.shift();
    this.unreadIds.set(cid, ids);
    this._saveUnreadSoon();
  }
  _saveUnreadSoon() {
    var self = this;
    if (self._unreadT) return;
    self._unreadT = setTimeout(function() {
      self._unreadT = null;
      if (self._gUnread && self._gUnread.hold()) return; // 07-12: sin haberlo leído no se escribe encima
      var o = {}, keys = Array.from(self.unreadIds.keys());
      keys.slice(Math.max(0, keys.length - UNREAD_CHATS)).forEach(function(k) { o[k] = self.unreadIds.get(k); });
      _call('saveToFile', { filename: UNREAD_FILE, content: JSON.stringify(o) });
    }, 1000);
  }
  _saveSeenSoon() {
    var self = this;
    if (self._seenT) return;
    self._seenT = setTimeout(function() {
      self._seenT = null;
      if (self._gSeen && self._gSeen.hold()) return; // 07-12: sin haberlo leído no se escribe encima
      var keys = Array.from(self.seen.keys());
      _call('saveToFile', { filename: SEEN_FILE, content: JSON.stringify(keys.slice(Math.max(0, keys.length - SEEN_KEEP))) });
    }, 3000);
  }

  // Mensaje recibido. m: { cid, name, msgId, preview, quiet, mencion }
  incoming(m) {
    var cid = _nid(m && m.cid);
    if (!cid) return;
    if (this._seenWait) { this._seenWait.push(m); return; }
    if (m.quiet && m.msgId) this._mudos.add(m.msgId);
    var key = cid + '|' + (m.msgId || '');
    if (m.msgId) {
      if (this.seen.has(key)) return;
      this.seen.set(key, Date.now());
      if (this.seen.size > MAX_SEEN) this.seen.delete(this.seen.keys().next().value);
      this._saveSeenSoon();
    }
    if (m.msgId && this._yaVistos.delete(key)) { if (this.sendRead) this.sendRead(cid, m.msgId); return; } // F-196
    // #dueño 08-11: el chat que tenés ABIERTO nunca avisa ni suma no-leídos, AUNQUE la app esté un instante en segundo plano
    // (un parpadeo del sistema). Al volver ya ves el mensaje, así que una notificación de la persona que estás leyendo no
    // tiene sentido y molesta. Antes el corte solo valía con la app A LA VISTA (open && _visible): abierto + app oculta
    // sumaba no-leído y mandaba notificación de ese chat. Ahora: con el chat abierto se corta (a la vista o en un parpadeo, abajo). La confirmación de
    // leído sale al toque si la app está a la vista; en segundo plano se guarda y se manda al volver (onVisible → _onUnread).
    // 14-11: «siempre» era demasiado: con la pantalla apagada y la app aún despierta, el chat abierto callaba para siempre (el
    // vivo recibió y confirmó 10 textos sin un solo aviso). Ahora solo a la vista o en un parpadeo (OPEN_CHAT_GRACE_MS) a segundo plano.
    var open = _nid(this.currentChat()) === cid && (_visible() || (this._hiddenAt > 0 && Date.now() - this._hiddenAt < OPEN_CHAT_GRACE_MS));
    if (open) {
      if (m.msgId && this.sendRead) this._keepUnread(cid, m.msgId);
      if (_visible()) { this._chat = cid; this._mira(80); } // F-223: queda leído cuando se vea
      if (!_visible()) this._luego(cid, m); else this._suave(cid, m);
      return;
    }
    if (m.msgId) this._keepUnread(cid, m.msgId);
    this._avisa(cid, m);
  }
  // F-223: lo que ya se ve del chat abierto queda leído; mientras quede algo sin verse, se vuelve a mirar (también al deslizar)
  _mira(ms) {
    var self = this, hasta = Date.now() + ms;
    if (this._miraT && this._miraA <= hasta) return;
    clearTimeout(this._miraT); this._miraA = hasta;
    this._miraT = setTimeout(function() { self._miraT = null; self._revisa(); }, ms);
  }
  _revisa() {
    var self = this, cid = _nid(this.currentChat()), ids = this.unreadIds.get(cid) || [], ahora = Date.now();
    if (!cid || !_visible() || !this.sendRead) return;
    if (this._seenWait) { this._mira(200); return; }
    this._chat = cid;
    if (!ids.length) { this._aus.clear(); return; }
    var p = _pantalla(), espera = false, ult = -1;
    var leido = ids.map(function(id, i) {
      var v = p ? p.ve(id) : false, k = cid + '|' + id;
      if (v === undefined) { // sin dibujar: recién llegado, más viejo que lo pintado, o de los que no se dibujan
        if (!self._aus.has(k)) self._aus.set(k, ahora);
        v = p.abajo && ahora - self._aus.get(k) >= AUSENTE_MS;
        if (!v) espera = true;
      }
      if (v) ult = i;
      return v;
    });
    ids.forEach(function(id, i) { if (p && !leido[i] && i < ult && p.ve(id) === undefined) leido[i] = true; });
    var vistos = ids.filter(function(id, i) { return leido[i]; }), quedan = ids.filter(function(id, i) { return !leido[i]; });
    if (vistos.length) {
      vistos.forEach(function(id) { self._aus.delete(cid + '|' + id); self._mudos.delete(id); });
      if (quedan.length) this.unreadIds.set(cid, quedan); else this.unreadIds.delete(cid);
      this._saveUnreadSoon();
      this.sendRead(cid, vistos, p && p.archivo); // uno por tanda: el último vale por los anteriores
    }
    this._ciego = p ? 0 : (this._ciego || 0) + 1; // recién abierto aún no hay nada pintado: no es que quede sin verse
    if (vistos.length || (p ? !espera : this._ciego > 2)) this._cuenta(cid);
    if (quedan.length) this._mira(MIRA_MS);
  }
  // El número de la lista = lo que queda sin verse
  _cuenta(cid) {
    var self = this, bi = this.ble();
    if (!cid || this._seenWait || !bi || typeof bi.ponSinLeer !== 'function') return;
    if (bi.ponSinLeer(cid, (this.unreadIds.get(cid) || []).filter(function(id) { return !self._mudos.has(id); }).length)) this.syncNative();
  }
  _luego(cid, m) {
    var self = this, desde = this._hiddenAt;
    var k = cid + '|' + (m.msgId || ''); if (m.msgId) this._porAvisar.add(k);
    setTimeout(function() {
      if (m.msgId && !self._porAvisar.delete(k)) return; // F-196: su aviso, puesto por el teléfono, ya se contestó
      if (!_visible() && self._hiddenAt === desde) self._avisa(cid, m);
    }, Math.max(0, OPEN_CHAT_GRACE_MS - (Date.now() - desde)) + 50);
  }
  _suave(cid, m) { if (!m.quiet && !m.yaSuena && !ocultoMudo(cid) && (m.mencion || !this.muted(cid))) this.suave(); } // F-202: los mismos que avisarían con la app detrás
  _avisa(cid, m) {
    if (m.quiet) return; // 26-11: aviso informativo (p. ej. «Se unió al grupo»): su «leído» sale al abrir, pero no suma ni avisa
    var bi = this.ble();
    var count = bi && typeof bi.bumpUnread === 'function' ? bi.bumpUnread(cid) : 0;
    // Notificación del teléfono solo con la app en segundo plano (a la vista ya se ve la burbuja numerada)
    // 3219: un chat SILENCIADO no avisa (ni suena ni vibra); el número de no leídos sí sube (en gris en la lista)
    if (_visible()) { this._suave(cid, m); return; }
    if (!_visible() && this.muted(cid) && !m.mencion /* D-1: lo que me menciona sí avisa */) { console.log('[NOTIF] ' + cid + ' está silenciado: sin aviso'); return; }
    if (!_visible() && ocultoMudo(cid)) { // D-11: ni aviso ni nombre; si se eligió, el nativo da un toque de vibración
      if (ocultoVibra(cid)) _call('notifyMessage', { chatId: cid, name: '', msgId: m.msgId || String(Date.now()), text: '', count: count });
      return;
    }
    if (!_visible()) {
      this.notified.add(cid);
      _call('notifyMessage', { chatId: cid, name: m.name || 'NEXO', msgId: m.msgId || String(Date.now()), text: this.hidePreview(cid) ? '' : (m.preview || ''), count: count, mencion: !!m.mencion }); // F-196: silenciado en su aviso y aún sin saberlo aquí, lo para el teléfono
    }
  }

  // La app vuelve a estar a la vista: el chat abierto queda leído
  onVisible() {
    var cid = _nid(this.currentChat());
    if (cid) {
      var bi = this.ble();
      if (bi && typeof bi.clearUnread === 'function') bi.clearUnread(cid); else this._onUnread({ nexoId: cid, count: 0 });
    }
    this.syncNative();
  }

  // Cambió el contador de un chat (lo avisa ble_interface). A 0 (chat abierto): se confirma la lectura de lo que
  // estaba sin leer —solo con la app a la vista— y se quita su notificación
  _onUnread(d) {
    var cid = _nid(d.nexoId);
    if (!cid || d.count > 0) return;
    if (!_visible()) return;
    // 3158: con la app recién arrancada (abrir desde el aviso) se espera a tener lo sin leer guardado (un instante)
    if (this._seenWait) { var me = this; setTimeout(function() { me._onUnread(d); }, 200); return; }
    if (_nid(this.currentChat()) === cid) this._mira(80); // F-223: leído solo lo que se ve
    // #dueño 04-11: al abrir/leer un chat con la app a la vista se quita SIEMPRE su notificación del teléfono, aunque
    // la haya puesto la parte NATIVA (aviso de respaldo cuando el teléfono congela la app en 2.º plano) y por eso no
    // esté en this.notified. Antes solo se quitaba la que puso el JS, así que en esos teléfonos quedaba el aviso del
    // chat que YA estás leyendo. Además syncNative() reconcilia el resto (número del icono y otras notificaciones):
    // sólo corría al volver a la vista, NO al entrar a un chat estando ya a la vista (navegar de la lista al chat).
    this.notified.delete(cid);
    _call('clearChatNotification', { chatId: cid });
    this.syncNative();
  }

  // F-196: contesté desde el aviso: el chat queda leído como al abrirlo, hasta ese momento. vistos = lo que enseñaba el aviso (la app pudo no
  // haberlo recibido aún); lo que llegó después de contestar (hora de entrada > at) sigue sin leer
  contestado(cid, vistos, at) {
    cid = _nid(cid); vistos = vistos || [];
    var self = this, bi = this.ble(), ids = this.unreadIds.get(cid) || [];
    if (this._seenWait) { setTimeout(function() { self.contestado(cid, vistos, at); }, 200); return; }
    vistos.forEach(function(id) { self._porAvisar.delete(cid + '|' + id); });
    var espera = function(id) { return self._porAvisar.has(cid + '|' + id); }; // F-200: callado al salir del chat, aún sin aviso: nadie lo ha visto
    var leido = function(id) { return vistos.indexOf(id) >= 0 || !(espera(id) || (self.seen.get(cid + '|' + id) || 0) > at); }, quedan = ids.filter(function(id) { return !leido(id); });
    this.unreadIds.delete(cid);
    if (bi && typeof bi.clearUnread === 'function') bi.clearUnread(cid);
    if (this.sendRead) ids.filter(leido).reverse().forEach(function(id) { self.sendRead(cid, id); });
    vistos.forEach(function(id) { if (!self.seen.has(cid + '|' + id)) self._yaVistos.set(cid + '|' + id, 1); });
    if (quedan.length) { this.unreadIds.set(cid, quedan); quedan.forEach(function(id) { if (!espera(id) && bi && typeof bi.bumpUnread === 'function') bi.bumpUnread(cid); }); }
    this._saveUnreadSoon();
  }

  // Los contadores de la app mandan: el teléfono ajusta o quita las notificaciones que haya (también las que puso
  // la parte nativa con la app en segundo plano) y el número del icono
  syncNative() {
    var bi = this.ble();
    var list = bi && typeof bi.unreadSummary === 'function' ? bi.unreadSummary() : [];
    return _call('syncUnread', { chats: list });
  }
}

export function createNotifier(opts) { return new Notifier(opts); }
