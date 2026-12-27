// vault_quita.js — D-13 (dueño 22-12): quitar del teléfono el ARCHIVO de un mensaje (el tope de espacio de un chat, src/ui/tope_chat.js) y dejar el
// mensaje: su texto, su nombre y su hora siguen. La marca attQuitado va primero al disco y después se borran los archivos: si la app muere en
// medio, el mensaje queda bien y el archivo suelto lo recoge la pasada siguiente (el id de un grande queda en la marca hasta que se borre). Con la marca puesta, una copia repetida, un HD tardío, Fénix o
// la sincronía no lo devuelven (vault_messages.js).
import { idxDe, idArchivo } from '../core/id_autor.js';
import { _nativePlugin, _safeNativeCall, _msgCache, _normId, _withMsgLock } from './vault_shared.js';
import { vaultLoadMessages, vaultMessagesDurable, _persistMessages, _saveMessagesNow, _deleteMessageFiles, _attFileName, vaultHdFileName } from './vault_messages.js';

/** Una copia que llega de un mensaje con el archivo ya quitado: entra sin él. */
export function quitadoFuera(m, viejo) {
  m.attachmentPayload = null; m.attachmentRef = null; m.hdRef = null; m.hdStatus = null;
  m.attachmentMeta = viejo.attachmentMeta; m.attQuitado = viejo.attQuitado;
  if (typeof m.content === 'string' && m.content.indexOf('"payload"') >= 0) { m.content = ''; m.text = ''; }
}
/** Un grande recibido puede llevar los datos de su archivo dentro del contenido (big_file.js): los pasa a sus campos. */
export function conMeta(m) {
  if (!m || (m.attachmentMeta && m.attachmentMeta.big) || typeof m.content !== 'string' || m.content.indexOf('"big"') < 0) return m;
  try {
    var w = JSON.parse(m.content);
    if (w && w.payload === 'big' && w.meta && w.meta.big) return Object.assign({}, m, { attachmentType: m.attachmentType || w.attachmentType, attachmentMeta: Object.assign({}, w.meta, m.attachmentMeta || {}), content: '[adjunto]', text: '[adjunto]' });
  } catch (e) {}
  return m;
}
/** vale(m, lista): se vuelve a preguntar con el mensaje de ahora, dentro del cerrojo. → true si se quitó. */
export async function vaultQuitaAdjunto(contactNexoId, msgId, vale) {
  var cid = _normId(contactNexoId), viejo = null;
  if (!cid || !msgId) return false;
  var ok = await _withMsgLock(cid, async function() {
    var l = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid)), i = idxDe(l, msgId, '');
    if (i < 0 || l[i].attQuitado || !vale(l[i], l)) return false;
    var m = viejo = conMeta(l[i]), meta = Object.assign({}, m.attachmentMeta || {});
    ['thumb', 'blobPtr', 'cita', 'big', 'lazyRef', 'fullRef', 'thumbOnly'].forEach(function(k) { delete meta[k]; });
    var marca = { t: Date.now(), s: Number(meta.size) || 0 }, big = m.attachmentMeta && m.attachmentMeta.big;
    if (big && big.id) marca.big = String(big.id);
    // los de nombre viejo no salen del id: se recuerdan, por si la app muere antes de borrarlos
    var f = [m.attachmentRef, m.hdRef].filter(function(x) { return x && x !== _attFileName(idArchivo(m)) && x !== vaultHdFileName(idArchivo(m)); });
    if (f.length) marca.f = f;
    l[i] = Object.assign({}, m, { attQuitado: marca, attachmentPayload: null, attachmentRef: null, hdRef: null, hdStatus: null, attachmentMeta: meta });
    _persistMessages(cid, l);
    return true;
  });
  if (!ok || !(await vaultMessagesDurable(cid, msgId))) return ok; // sin la marca en el disco no se borra nada
  vaultQuitaArchivos(cid, viejo);
  return true;
}
/** Sus archivos: el adjunto, el HD, la miniatura y el grande. */
export function vaultQuitaArchivos(cid, m) {
  var id = m.msgId || m.messageId;
  _deleteMessageFiles(m, id);
  ((m.attQuitado && m.attQuitado.f) || []).forEach(function(n) { var p = _nativePlugin(); if (p) _safeNativeCall(p, 'deleteFile', { filename: n }).catch(function() {}); });
  var big = (m.attQuitado && m.attQuitado.big) || ((m.attachmentMeta && m.attachmentMeta.big) || {}).id, pl = _nativePlugin();
  if (!big || !pl || typeof pl.bigDelete !== 'function') return;
  _safeNativeCall(pl, 'bigDelete', { id: big, from: m._own ? '' : _normId(m.senderNexoId || '') }).then(function() {
    return _withMsgLock(cid, async function() {
      var l = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid)), i = idxDe(l, id, '');
      if (i < 0 || !l[i].attQuitado || !l[i].attQuitado.big) return;
      var q = Object.assign({}, l[i].attQuitado); delete q.big;
      l[i] = Object.assign({}, l[i], { attQuitado: q });
      _persistMessages(cid, l);
    });
  }).catch(function() {}); // no se borró: la marca lo recuerda y se intenta en la pasada siguiente
}

/** Los archivos recibidos que la persona vio (src/ui/visto_archivo.js). vistos = { id: cuándo }. Lo que cambió después de verse (el HD) no cuenta. */
export async function vaultMarcaVistos(contactNexoId, vistos) {
  var cid = _normId(contactNexoId);
  if (!cid) return 0;
  return _withMsgLock(cid, async function() {
    var l = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid)), n = 0;
    Object.keys(vistos).forEach(function(id) {
      var i = idxDe(l, id, ''), m = i < 0 ? null : conMeta(l[i]);
      if (!m || m._own || m.attVisto || m.attQuitado || m.deleted || !(m.attachmentRef || (m.attachmentMeta && m.attachmentMeta.big)) || !(vistos[id] > (m.attCambio || 0))) return;
      l[i] = Object.assign({}, l[i], { attVisto: vistos[id] }); n++;
    });
    if (n) _persistMessages(cid, l);
    return n;
  });
}
/** F-223: de los que devuelve elige(lista), los míos que están ENTREGADOS pasan a leídos (una sola escritura). → sus ids */
export async function vaultMarcaLeidos(contactNexoId, elige) {
  var cid = _normId(contactNexoId);
  if (!cid) return [];
  return _withMsgLock(cid, async function() {
    var l = await vaultLoadMessages(cid), ids = [];
    elige(l).forEach(function(m) { if (m._own !== true || m.status !== 'delivered' || m.hidden) return; ids.push(m.msgId || m.messageId || m.id); l[l.indexOf(m)] = Object.assign({}, m, { status: 'read' }); });
    if (ids.length) _persistMessages(cid, l);
    return ids;
  });
}
/** Cambia la lista ENTERA de un chat (unir contactos, Fénix) sin perder lo que se apunte entretanto: fn recibe la de ahora y devuelve la nueva. */
export function vaultUneMensajes(contactNexoId, fn) {
  var cid = _normId(contactNexoId);
  return _withMsgLock(cid, async function() { return _saveMessagesNow(cid, fn((await vaultLoadMessages(cid)) || [])); });
}
