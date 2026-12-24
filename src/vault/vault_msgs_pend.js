// vault_msgs_pend.js — A2 (análisis 07-12, pérdida de datos): chats cuyo historial NO se pudo leer del disco (vault_messages.js).
// ANTES un chat ilegible (el plugin rechaza: Keystore aún no listo, error de E/S; o el índice no es JSON) se tomaba como VACÍO: lo nuevo
// se apuntaba sobre [] y, al escribir, se borraban sus bloques y el vivo quedaba como [nuevo] = historial borrado. AHORA el chat queda
// marcado «no leído» (nada se escribe en sus archivos), lo nuevo va a un archivo de PENDIENTES (<prefijo><cid>.pend.json) que se mezcla
// en cuanto se puede leer, y se reintenta solo (1 s, 2 s, 5 s… hasta cada minuto).
import { _safeNativeCall, VAULT_MESSAGES_PREFIX } from './vault_shared.js';

var RETRY_MS = [1000, 2000, 5000, 10000, 30000, 60000];
var _bad = new Map();    // cid → { since, at, tries, err, timer }
var _pend = new Map();   // cid → lo llegado mientras no se pudo leer (en memoria; también en su archivo)
var _known = new Set();  // cid cuyo archivo de pendientes ya se leyó (o no existe): se puede reescribir sin pisar nada
var _seq = new Map();    // cid → número de guardado de pendientes (el archivo solo se borra si no cambió desde que se mezcló)
var _chain = new Map();  // cid → escrituras del archivo de pendientes, en fila
var _wasBad = new Set(); // chats que no se pudieron leer en esta sesión: vaultSaveMessages ya no quita nada en ellos

export function pendFile(cid) { return VAULT_MESSAGES_PREFIX + cid + '.pend.json'; }
export function pendIsBad(cid) { return _bad.has(cid); }
export function pendWasBad(cid) { return _wasBad.has(cid); }
// ¿Toca volver a leer el disco? (como mucho una vez por segundo; entre medias, lo pendiente)
export function pendDue(cid) { var b = _bad.get(cid); return !b || Date.now() - b.at >= RETRY_MS[0]; }
export function pendList(cid) { return _pend.get(cid) || []; }
export function pendSeq(cid) { return _seq.get(cid) || 0; }
// Marca una lista como «salida de un chat no leído» (no se guarda nunca sobre sus archivos)
export function pendFlag(list) { try { Object.defineProperty(list, '_nxPend', { value: true }); } catch (e) {} return list; }

// Lee el archivo de pendientes: su lista ([] si no existe). Lanza si no se pudo leer (y entonces no se reescribe).
export async function pendRead(plugin, cid) {
  var r = await _safeNativeCall(plugin, 'loadFromFile', { filename: pendFile(cid) });
  var list = [];
  if (r && r.exists && r.content) {
    try {
      var o = JSON.parse(r.content);
      // 3247 (zona 1, hermano): JSON válido de otra forma = como no JSON (antes [] y el archivo se borraba al mezclar)
      if (!(o && Array.isArray(o.messages) && o.messages.every(function(m) { return m && typeof m === 'object' && !Array.isArray(m); }))) throw new Error('otra forma');
      list = o.messages;
    } catch (e) {
      // no es JSON (u otra forma) (no se arregla reintentando): copia tal cual aparte y se sigue sin él (si la copia no se puede guardar, lanza)
      await _safeNativeCall(plugin, 'saveToFile', { filename: pendFile(cid) + '.roto', content: String(r.content) });
      console.warn('[VaultManager] pendientes de ' + cid + ' no son JSON: copia en ' + pendFile(cid) + '.roto'); // i18n-ok: registro
    }
  }
  _known.add(cid);
  return list;
}
// a + b por msgId (sin repetidos). bWins: en un id repetido gana el de b; si no, el de a.
export function pendUnion(a, b, bWins) {
  var out = (a || []).slice(), pos = new Map();
  out.forEach(function(m, i) { if (m && m.msgId) pos.set(m.msgId, i); });
  (b || []).forEach(function(m) {
    if (!m) return;
    var i = m.msgId ? pos.get(m.msgId) : undefined;
    if (i === undefined) { if (m.msgId) pos.set(m.msgId, out.length); out.push(m); } else if (bWins) out[i] = m;
  });
  return out;
}

// La carga falló: chat «no leído». fileList = lo que había en su archivo de pendientes (si se pudo leer). retry(cid) vuelve a leerlo.
export function pendMarkBad(cid, err, fileList, retry) {
  var b = _bad.get(cid), now = Date.now();
  if (!b) {
    b = { since: now, tries: 0 }; _bad.set(cid, b);
    console.warn('[VaultManager] historial de ' + cid + ' NO LEÍDO (' + err + '): no se escribe encima; lo nuevo va a pendientes y se reintenta'); // i18n-ok: registro
    if (!_wasBad.has(cid)) { try { window.dispatchEvent(new CustomEvent('nexo:diag:symptom', { detail: { kind: 'chat_ilegible', info: cid + ' ' + err } })); } catch (e) {} }
  }
  _wasBad.add(cid);
  b.at = now; b.tries++; b.err = err;
  if (fileList && fileList.length) _pend.set(cid, pendUnion(fileList, pendList(cid), true)); // lo de memoria es más nuevo
  if (b.timer) clearTimeout(b.timer);
  b.timer = setTimeout(function() { b.timer = null; if (_bad.get(cid) === b) retry(cid); }, RETRY_MS[Math.min(b.tries - 1, RETRY_MS.length - 1)]);
}
// Se pudo leer: deja de estar «no leído» (lo pendiente ya lo mezcló quien llama; su archivo se borra con pendDrop tras escribir)
export function pendRecovered(cid) { var b = _bad.get(cid); if (b && b.timer) clearTimeout(b.timer); _bad.delete(cid); _pend.delete(cid); }

// Guarda lo pendiente de un chat: en memoria ya; en su archivo, en fila. Si el archivo aún no se pudo leer, primero se lee y se une
// (nunca se pisa sin leerlo); si no se puede, queda en memoria y se reintenta.
export function pendSave(plugin, cid, list) {
  _pend.set(cid, list);
  _seq.set(cid, pendSeq(cid) + 1);
  var prev = _chain.get(cid) || Promise.resolve();
  var p = prev.then(function() { return _pendWrite(plugin, cid); });
  _chain.set(cid, p.catch(function() {}));
  return p;
}
// S-29: ¿está en el disco lo pendiente de este chat? Espera lo que se esté escribiendo y, si algo falló, prueba otra vez ahora
export function pendDurable(plugin, cid) {
  if (!plugin) return Promise.resolve(false);
  if (!_pend.has(cid)) return (_chain.get(cid) || Promise.resolve()).then(function() { return true; });
  return pendSave(plugin, cid, pendList(cid));
}
async function _pendWrite(plugin, cid) {
  if (!_pend.has(cid)) return true; // ya se mezcló con el historial
  try {
    if (!_known.has(cid)) { var f = await pendRead(plugin, cid); _pend.set(cid, pendUnion(f, pendList(cid), true)); }
    await _safeNativeCall(plugin, 'saveToFile', { filename: pendFile(cid), content: JSON.stringify({ messages: pendList(cid), savedAt: Date.now(), pend: true }) });
    return true;
  } catch (e) {
    console.warn('[VaultManager] no se pudieron guardar los pendientes de ' + cid + ': ' + ((e && e.message) || e) + ' (siguen en memoria; reintento)'); // i18n-ok: registro
    setTimeout(function() { if (_pend.has(cid)) pendSave(plugin, cid, pendList(cid)); }, 3000);
    return false;
  }
}
// El chat ya se escribió con lo pendiente mezclado: se borra su archivo (si desde entonces no llegó nada pendiente)
export function pendDrop(plugin, cid, seq) {
  var prev = _chain.get(cid) || Promise.resolve();
  _chain.set(cid, prev.then(function() {
    if (_bad.has(cid) || _pend.has(cid) || pendSeq(cid) !== seq) return;
    return _safeNativeCall(plugin, 'deleteFile', { filename: pendFile(cid) });
  }).catch(function() {}));
}
// F-90: contacto eliminado: ni pendientes ni reintentos de leer su chat (se espera lo que se esté escribiendo; el archivo lo borra quien llama)
export function pendOlvida(cid) { pendRecovered(cid); _wasBad.delete(cid); return (_chain.get(cid) || Promise.resolve()).then(function() { _chain.delete(cid); _known.delete(cid); _seq.delete(cid); }); }
