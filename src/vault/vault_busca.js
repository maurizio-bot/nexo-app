/**
 * F-105: leer un historial SOLO para buscar en él. No pasa por la caché de chats (20 chats: recorrerlos todos la vaciaría) ni escribe
 * nada: ni índice de palabras, ni copia, ni pasar el historial al formato nuevo. Lo guardado sigue cifrado como estaba.
 */
import { _nativePlugin, _normId, _msgCache } from './vault_shared.js';
import { _readDisk, _mergeDisk, _unsaved } from './vault_messages.js';
import { pendIsBad, pendList } from './vault_msgs_pend.js';

// La lista de mensajes de un chat, sin orden asegurado. Lo de memoria manda (el disco puede ir por detrás). Lo que no se puede leer: vacío.
export async function vaultLeeParaBuscar(id) {
  var cid = _normId(id);
  var mem = _msgCache.get(cid) || _unsaved.get(cid);
  if (mem) return mem;
  if (pendIsBad(cid)) return pendList(cid);
  var plugin = _nativePlugin();
  if (!plugin) return [];
  try {
    var d = await _readDisk(plugin, cid);
    return _msgCache.get(cid) || _unsaved.get(cid) || _mergeDisk(cid, d).msgs; // lo que se guardó mientras se leía es más nuevo
  } catch (e) { return []; }
}
