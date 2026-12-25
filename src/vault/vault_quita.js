// vault_quita.js — D-13 (dueño 22-12): quitar del teléfono el ARCHIVO de un mensaje (el tope de espacio de un chat, src/ui/tope_chat.js) y dejar el
// mensaje: su texto, su nombre y su hora siguen. La marca attQuitado va primero al disco y después se borran los archivos: si la app muere en
// medio, el mensaje queda bien y el archivo suelto lo recoge la pasada siguiente (el id de un grande queda en la marca hasta que se borre). Con la marca puesta, una copia repetida, un HD tardío, Fénix o
// la sincronía no lo devuelven (vault_messages.js).
import { idxDe } from '../core/id_autor.js';
import { _nativePlugin, _safeNativeCall, _msgCache, _normId, _withMsgLock } from './vault_shared.js';
import { vaultLoadMessages, vaultMessagesDurable, _persistMessages, _deleteMessageFiles } from './vault_messages.js';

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
  var big = (m.attQuitado && m.attQuitado.big) || ((m.attachmentMeta && m.attachmentMeta.big) || {}).id, pl = _nativePlugin();
  if (!big || !pl || typeof pl.bigDelete !== 'function') return;
  _safeNativeCall(pl, 'bigDelete', { id: big, from: m._own ? '' : _normId(m.senderNexoId || '') }).then(function() {
    return _withMsgLock(cid, async function() {
      var l = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid)), i = idxDe(l, id, '');
      if (i < 0 || !l[i].attQuitado || !l[i].attQuitado.big) return;
      l[i] = Object.assign({}, l[i], { attQuitado: { t: l[i].attQuitado.t, s: l[i].attQuitado.s } });
      _persistMessages(cid, l);
    });
  }).catch(function() {}); // no se borró: la marca lo recuerda y se intenta en la pasada siguiente
}
