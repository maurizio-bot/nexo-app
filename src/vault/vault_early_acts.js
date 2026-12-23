// 3175 (prueba de ciudad 17-11): acciones del chat que llegan ANTES que su mensaje.
// Una reacción, una edición o un «eliminar para todos» viaja como acción oculta (nexo_act) y puede adelantarse a su mensaje:
// la acción va por internet en segundos y la foto se queda horas en la custodia de un Jump, o el texto largo espera al buzón.
// Antes la acción se tiraba (no había mensaje que cambiar) y, al llegar el mensaje, se veía y se guardaba entero: la reacción
// se perdía y lo que el otro ELIMINÓ PARA TODOS aparecía igual (privacidad). Ahora se guarda aquí (en el disco, cifrado en
// reposo como el resto) por chat y por id de mensaje, y se aplica al guardarse el mensaje (vault_messages._appendMessageNow):
//   - eliminar para todos → «lápida»: el mensaje queda en blanco («Se eliminó este mensaje»), sin contenido ni adjunto, y la
//     app no avisa de él (main_chats). La lápida se queda hasta caducar: otra copia que llegue después tampoco revive.
//   - edición → el texto nuevo (solo a un texto suyo, no a un adjunto) con la marca «editado»;
//   - reacción → su emoji (vacío = la quitó).
// Solo cuentan las acciones de quien escribió el mensaje, sobre mensajes de su chat 1-a-1 (las mismas reglas que con el mensaje
// presente: chat_actions._applyChatAction). Caducan a los 7 días y hay tope (por chat y en total): un contacto no llena el disco.
// 3195 (dueño 17-11: «al pulsar un mensaje enviado agrega la posibilidad de editarlo»): también la edición de un mensaje de GRUPO
// (cid = el grupo). Quién lo escribió se sabe al llegar el mensaje: cada edición se guarda por quien la manda y al llegar solo se
// aplica la de su autor (la de otro miembro es un intento de suplantación). Entre dos ediciones gana la más nueva por la hora del que
// la manda (ts), aunque lleguen desordenadas o repetidas.
import { _nativePlugin, _safeNativeCall, _normId, _editableText, _editedContent } from './vault_shared.js';

var EARLY_FILE = 'nexo_early_acts.json';
var KEEP_MS = 7 * 24 * 3600000;   // más que la ventana de «eliminar para todos» (24 h) más lo que puede tardar una custodia
var MAX_ALL = 400, MAX_CHAT = 80; // topes: lo más viejo se olvida primero
var EDIT_MAX_CHARS = 8000;        // una edición más larga no se guarda a la espera (se aplica solo si el mensaje ya está)
var EDIT_AUTHORS_MAX = 4;         // 3195: ediciones a la espera de un mismo mensaje de hasta 4 que las mandan (en un grupo)
var GID_RE = /^gr[0-9a-z]{8}$/;   // 3195: el chat es un grupo (groups.js)

// 'cid|msgId' → { t, d: 1 (eliminado para todos), eb: { quien: { e: texto editado, t: hora del que la manda } }, r: { quien: emoji }, rt: { quien: hora } }
// (e: texto editado sin quién ni hora, como lo guardaban las versiones anteriores a la 3195: se sigue leyendo en 1-a-1)
var _w = Object.create(null);
var _loaded = false, _loading = null, _saveT = null;

function _key(cid, msgId) { return _normId(cid) + '|' + String(msgId); }
// SEG-M6 (22-12): en un GRUPO, lo que espera va aparte por quien lo manda ('cid|msgId|quien'): lo de otro miembro ni pisa ni desaloja lo del
// autor. (Lo guardado sin quién por una versión anterior se sigue leyendo.) _cupo: de quién es el sitio que ocupa cada uno.
function _keyDe(cid, msgId, who) { return _key(cid, msgId) + (GID_RE.test(_normId(cid)) && who ? '|' + _normId(who) : ''); }
function _cupo(k) { var p = k.split('|'); return GID_RE.test(p[0]) && p.length > 2 ? p[0] + '|' + p[p.length - 1] : p[0]; }

export function vaultEarlyLoaded() { return _loaded; }

// Carga lo guardado (una vez). Lo que llegó mientras tanto en memoria manda sobre lo del disco.
export function vaultEarlyReady() {
  if (_loaded) return Promise.resolve();
  if (_loading) return _loading;
  var plugin = _nativePlugin();
  var read = plugin ? _readDisk(plugin) : Promise.resolve((_diskOk = true));
  var timeout = new Promise(function(res) { setTimeout(function() { res(null); }, 2500); });
  _loading = Promise.race([read, timeout]).then(function() {
    _loaded = true;
    _prune(Date.now());
  });
  return _loading;
}
// 07-12 (pérdida de datos, mismo patrón que A2): ANTES, si el archivo no se podía LEER (Keystore aún no listo, E/S) o tardaba más de
// 2,5 s, se seguía con lo de memoria y el siguiente guardado lo escribía encima (lápidas de «eliminar para todos» perdidas: lo eliminado
// volvía a verse). AHORA, hasta leerlo no se guarda (_dirty); se reintenta solo y lo leído (aunque llegue tarde) se une con lo de memoria.
var _diskOk = false, _dirty = false, _tries = 0;
function _readDisk(plugin) {
  return _safeNativeCall(plugin, 'loadFromFile', { filename: EARLY_FILE }).then(function(r) {
    try {
      var o = (r && r.exists && r.content) ? JSON.parse(r.content) : null;
      var disk = (o && o.w && typeof o.w === 'object') ? o.w : {};
      Object.keys(disk).forEach(function(k) { if (!_w[k] && disk[k] && typeof disk[k] === 'object') _w[k] = disk[k]; });
    } catch (e) {}
    _diskOk = true;
    if (_dirty) { _dirty = false; _saveSoon(); }
  }, function(e) {
    _tries++;
    console.warn('[VaultManager] ' + EARLY_FILE + ' NO LEÍDO (' + ((e && e.message) || e) + '): no se escribe encima; reintento'); // i18n-ok: registro
    setTimeout(function() { _readDisk(plugin); }, [1000, 3000, 10000, 30000, 60000][Math.min(_tries - 1, 4)]);
  });
}

function _saveSoon() {
  if (!_diskOk && _nativePlugin()) { _dirty = true; if (!_loading && !_loaded) vaultEarlyReady(); return; } // 07-12: sin haberlo leído no se escribe encima
  if (_saveT) return;
  _saveT = setTimeout(function() {
    _saveT = null;
    var plugin = _nativePlugin();
    if (plugin) _safeNativeCall(plugin, 'saveToFile', { filename: EARLY_FILE, content: JSON.stringify({ v: 1, w: _w }) }).catch(function() {});
  }, 300);
}

function _prune(now) {
  var keys = Object.keys(_w), changed = false;
  keys.forEach(function(k) { if (!_w[k] || now - (_w[k].t || 0) > KEEP_MS) { delete _w[k]; changed = true; } });
  keys = Object.keys(_w).sort(function(a, b) { return (_w[a].t || 0) - (_w[b].t || 0); }); // lo más viejo primero
  var perChat = Object.create(null);
  keys.forEach(function(k) { var c = _cupo(k); perChat[c] = (perChat[c] || 0) + 1; });
  keys.forEach(function(k) { var c = _cupo(k); if (perChat[c] > MAX_CHAT) { perChat[c]--; delete _w[k]; changed = true; } });
  keys = Object.keys(_w).sort(function(a, b) { return (_w[a].t || 0) - (_w[b].t || 0); });
  while (keys.length > MAX_ALL) { // SEG-M6: sale lo más viejo de quien más ocupa (antes, lo más viejo de cualquiera)
    var n = Object.create(null), top = '';
    keys.forEach(function(k) { var c = _cupo(k); n[c] = (n[c] || 0) + 1; if (!top || n[c] > n[top]) top = c; });
    var i = keys.findIndex(function(k) { return _cupo(k) === top; });
    delete _w[keys[i]]; keys.splice(i, 1); changed = true;
  }
  return changed;
}

// Guardar una acción de un mensaje que aún no está. kind: 'del' | 'edit' | 'react'. (La llaman vault_messages dentro del candado
// del chat, así no se cruza con el guardado del mensaje.) Devuelve true si quedó a la espera. who: quien la manda (reacción y, desde
// la 3195, edición); ts: hora de la edición en el teléfono que la manda (3195)
export function vaultEarlyQueue(cid, msgId, kind, value, who, ts) {
  if (!cid || !msgId) return false;
  var k = _keyDe(cid, msgId, who), now = Date.now();
  var w = _w[k] || { t: now };
  if (kind === 'del') { w = { t: w.t || now, d: 1 }; if (who) w.da = _normId(who); } // 28-11: en un grupo, quién lo pidió (solo vale si lo escribió él)
  else if (w.d) return true; // ya eliminado para todos: nada más que hacer
  else if (kind === 'edit') {
    if (typeof value !== 'string' || value.length > EDIT_MAX_CHARS) return false;
    // 3195: por quien la manda; gana la más nueva (una repetida o más vieja no cambia nada; sin hora, como antes, la última)
    var a = _normId(who || cid), et = (typeof ts === 'number' && ts > 0) ? ts : 0;
    var eb = w.eb || {}, cur = eb[a];
    if (cur && (et ? et <= (cur.t || 0) : cur.t)) return true;
    if (!cur && Object.keys(eb).length >= EDIT_AUTHORS_MAX) return false;
    eb[a] = { e: value, t: et };
    w.eb = eb;
  }
  else if (kind === 'react') { // F-23b: gana la más nueva por su hora (rt), como la edición
    var q = _normId(who || cid), rt = w.rt || {}, nt = (typeof ts === 'number' && ts > 0) ? ts : 0;
    if (rt[q] && nt <= rt[q]) return true;
    w.r = w.r || {}; w.r[q] = (typeof value === 'string') ? value.slice(0, 8) : '';
    if (nt) { rt[q] = nt; w.rt = rt; }
  }
  else return false;
  _w[k] = w;
  _prune(now);
  _saveSoon();
  return !!_w[k];
}

// ¿El que lo escribió ya lo eliminó para todos? (sin esperar: lo usan la llegada del mensaje y su aviso)
// who (SEG-M6): en un grupo, quien escribió el mensaje: solo vale lo que pidió él
export function vaultEarlyTombstoned(cid, msgId, who) {
  if (!cid || !msgId) return false;
  var g = GID_RE.test(_normId(cid)), a = _normId(who || '');
  if (g && !a) return false;
  return [_key(cid, msgId), _keyDe(cid, msgId, a)].some(function(k) { var w = _w[k]; return !!(w && w.d && (!g || !w.da || w.da === a) && Date.now() - (w.t || 0) <= KEEP_MS); });
}

// SEG-M6: lo que espera a un mensaje de un grupo, ya sabiendo quién lo escribió: de «eliminar» y «editar» solo lo del autor; reacciones, todas
function _juntaGrupo(cid, msgId, autor) {
  var k = _key(cid, msgId), out = null, now = Date.now();
  Object.keys(_w).forEach(function(x) {
    if (x !== k && x.indexOf(k + '|') !== 0) return;
    var w = _w[x], suyo = x === k || x === k + '|' + autor;
    if (!w || now - (w.t || 0) > KEEP_MS) return;
    out = out || { t: now };
    if (suyo && w.d && (!w.da || w.da === autor)) out.d = 1;
    if (suyo && w.eb && w.eb[autor] && !((((out.eb || {})[autor] || {}).t || 0) > (w.eb[autor].t || 0))) { out.eb = {}; out.eb[autor] = w.eb[autor]; }
    if (w.r) Object.keys(w.r).forEach(function(q) {
      var a = (out.rt || {})[q] || 0, b = (w.rt || {})[q] || 0;
      if (b < a) return;
      (out.r = out.r || {})[q] = w.r[q]; if (b) (out.rt = out.rt || {})[q] = b;
    });
  });
  return out;
}

// Al guardarse un mensaje RECIBIDO (n: el mensaje normalizado; existing: la copia que ya había, si había): aplica lo que
// esperaba. Cambia n. Devuelve { del, edit, react } con lo aplicado, o null.
export function vaultEarlyApply(cid, n, existing) {
  if (!n || !n.msgId) return null;
  var k = _key(cid, n.msgId), w = _w[k], enGrupo = GID_RE.test(_normId(cid));
  if (enGrupo) w = _juntaGrupo(cid, n.msgId, _normId(n.senderNexoId));
  if (!w) return null;
  if (Date.now() - (w.t || 0) > KEEP_MS) { delete _w[k]; _saveSoon(); return null; }
  if (w.d) {
    n.deleted = true; n.content = ''; n.text = '';
    n.attachmentType = null; n.attachmentPayload = null; n.attachmentRef = null; n.attachmentMeta = null;
    return { del: 1 };
  }
  var out = {};
  var isText = !n.attachmentType && _editableText(n.content) != null && !(existing && (existing.attachmentType || existing.deleted));
  // 3195: solo la edición del AUTOR (en un grupo, quien escribió el mensaje; en 1-a-1, el contacto). Una respuesta conserva su cita.
  var group = GID_RE.test(_normId(cid)), author = group ? _normId(n.senderNexoId) : _normId(cid);
  var ed = (w.eb && author) ? w.eb[author] : null;
  if (!ed && !group && typeof w.e === 'string') ed = { e: w.e, t: 0 };
  if (ed && typeof ed.e === 'string' && isText) {
    n.content = _editedContent(n.content, ed.e); n.text = n.content; n.edited = true; if (ed.t) n.editTs = ed.t; out.edit = 1;
  }
  if (w.r) {
    var rs = Object.assign({}, (existing && existing.reactions) || {}), rts = Object.assign({}, existing && existing.reactTs), wt = w.rt || {};
    Object.keys(w.r).forEach(function(who) { if (rts[who] && !(wt[who] > rts[who])) return; if (wt[who]) rts[who] = wt[who]; if (w.r[who]) rs[who] = w.r[who]; else delete rs[who]; });
    n.reactions = rs; n.reactTs = rts; out.react = 1;
  }
  delete _w[k]; if (enGrupo) Object.keys(_w).forEach(function(x) { // SEG-M6: de otros solo se gasta la reacción; su «eliminar» o «editar» sigue (este mensaje pudo traer un id ajeno)
    if (x === k + '|' + author) delete _w[x]; else if (x.indexOf(k + '|') === 0) { delete _w[x].r; delete _w[x].rt; if (!_w[x].d && !_w[x].eb) delete _w[x]; }
  }); // aplicadas: una copia que llegue después no las repite (la reacción pudo cambiar entretanto)
  _saveSoon();
  return (out.edit || out.react) ? out : null;
}
