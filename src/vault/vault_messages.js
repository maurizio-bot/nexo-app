import { idEnLista, idxDe, idArchivo } from '../core/id_autor.js'; import { lateTs, vencido, ocultoEspera } from '../core/late_ts.js'; import { histCampos, sinFirmaSiEditado, histChoque, histCoser } from '../core/firma_forma.js'; // F-11a, F-11c, F-22 · SEG-F
import { sinEnvio } from './vault_transfers.js'; import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { _nativePlugin, _safeNativeCall, VAULT_MESSAGES_PREFIX, _normId, _msgCache, _msgLoading, _withMsgLock, _editableText, _editedContent, _cleanLocMap } from './vault_shared.js';
import { _vaultContacts, _getContactIdentity } from './vault_contacts.js';
import { vaultBigxBorra } from './vault_big.js'; import { miosQuita } from './vault_mios.js';
import { vaultEarlyReady, vaultEarlyLoaded, vaultEarlyQueue, vaultEarlyApply } from './vault_early_acts.js';
import { pendIdxNote } from './vault_pend_idx.js'; // EDC_LIMITES cambio 3: índice de pendientes por chat
import { pendIsBad, pendWasBad, pendDue, pendList, pendSeq, pendFlag, pendRead, pendUnion, pendMarkBad, pendRecovered, pendSave, pendDrop, pendDurable } from './vault_msgs_pend.js';
import { quitadoFuera } from './vault_quita.js'; import { attSave, attNota, attOlvida, attFalta, msgDurable, discoSave as _save } from './vault_disk.js'; // S-29
// vault_manager.js — MENSAJES y adjuntos: cargar, guardar, estados, editar, borrar, miniaturas.
// Reestructuración 15-11: movido TAL CUAL desde vault_manager.js (que lo sigue exportando).
// v2.3.0: los adjuntos grandes van en su propio archivo (nexo_att_<msgId>.b64) y el historial guarda
// solo 'attachmentRef'. Antes cada foto iba DOS veces dentro del JSON del historial (payload y
// content) y cada cambio de estado reescribía todas las fotos del chat: la app se congelaba.
var ATT_INLINE_LIMIT = 2048;
var _pendingAttachments = Object.create(null);
 // ref -> payload mientras se escribe a disco
// L6 F31e (16-12): un adjunto que no es base64 (o con longitud imposible) NO se guarda ni queda «pendiente» (leerlo luego da «atob … not
// correctly encoded» y el chat se rompe); se acepta también la variante URL (-_), sin relleno, y un tope de tamaño
function _b64Valido(s) {
  return typeof s === 'string' && s.length <= 200000000 && s.length % 4 !== 1 && /^[A-Za-z0-9+/_-]*={0,2}$/.test(s);
}
export function _attFileName(msgId) {
  return 'nexo_att_' + String(msgId).replace(/[^A-Za-z0-9_-]/g, '_') + '.b64';
}
// Saca el payload grande del mensaje (sin await: no abrir carreras de lectura-escritura del historial)
function _externalizeAttachment(m, existing, cid, falta) { // falta (S-29): su archivo no está en el disco: se escribe
  // 2987: el mensaje dibujado con miniatura (thumbOnly) jamás pisa el original: se descarta la miniatura y se conserva la referencia
  if (m && m.attachmentMeta && (m.attachmentMeta.thumbOnly || m.attachmentMeta.lazyRef)) {
    var mm = Object.assign({}, m.attachmentMeta); delete mm.thumbOnly; delete mm.fullRef; delete mm.lazyRef;
    m.attachmentMeta = mm; m.attachmentPayload = null;
    return false;
  }
  if (!m || !m.attachmentPayload || typeof m.attachmentPayload !== 'string' || m.attachmentPayload.length <= ATT_INLINE_LIMIT) return false;
  var ref = (existing && existing.attachmentRef) || m.attachmentRef || _attFileName(idArchivo(m));
  if (!(existing && existing.attachmentRef) || falta) {
    var payload = m.attachmentPayload;
    if (!_b64Valido(payload)) {
      // F31e (revisora 16-12): ni guardado ni la basura en línea dentro del historial: el adjunto queda «no disponible» (F31d) y se avisa
      console.warn('[VaultManager] Adjunto ' + ref + ' no es base64 válido: no se guarda');
      m.attachmentPayload = null; m.attachmentMeta = Object.assign({}, m.attachmentMeta || {}, { lazyRef: ref });
      try { window.dispatchEvent(new CustomEvent('nexo:vault:attInvalid', { detail: { ref: ref } })); } catch (e) {}
      return false;
    }
    var plugin = _nativePlugin();
    _pendingAttachments[ref] = payload;
    if (plugin) attSave(plugin, cid || '', ref, payload, _pendingAttachments);
  }
  m.attachmentRef = ref;
  m.attachmentPayload = null;
  if (typeof m.content === 'string' && m.content.indexOf('"payload"') >= 0) { m.content = '[adjunto]'; m.text = '[adjunto]'; }
  return true;
}
// Devuelve copias de los mensajes con el payload del adjunto cargado (para dibujar o reenviar)
export async function vaultHydrateAttachments(messages, opts) {
  var list = Array.isArray(messages) ? messages : [];
  var plugin = _nativePlugin();
  var preferHd = !!(opts && opts.preferHd);
  var out = [];
  for (var i = 0; i < list.length; i++) {
    var m = list[i];
    // Vídeo propio con original guardado: para verlo se usa el HD (lo enviado como mensaje es la previa)
    var ref = (preferHd && m && m.hdRef) ? m.hdRef : (m && m.attachmentRef);
    if (!m || !ref || (m.attachmentPayload && ref === m.attachmentRef)) { out.push(m); continue; }
    var copy = Object.assign({}, m);
    // 2987: FOTO (no «ver una vez») al dibujar el chat → solo su miniatura; el original se carga al tocarla (render.js)
    var wantThumb = !!(opts && opts.thumbs) && m.attachmentType === 'image' && ref === m.attachmentRef && !(m.attachmentMeta && m.attachmentMeta.once) && !_thumbFailed[vaultThumbFileName(idArchivo(m))];
    if (wantThumb) {
      var th = await _thumbLoad(vaultThumbFileName(idArchivo(m)));
      if (th) { copy.attachmentPayload = th; copy.attachmentMeta = Object.assign({}, m.attachmentMeta || {}, { thumbOnly: true, fullRef: ref }); out.push(copy); continue; }
    }
    if (ref === m.hdRef && m.hdMime) copy.attachmentMeta = Object.assign({}, m.attachmentMeta || {}, { mime: m.hdMime });
    // 2988: VÍDEO con miniatura (meta.thumb) al dibujar el chat → NO se lee del disco (un vídeo son varios MB, ~420 ms cada uno en el diagnóstico
    // del dueño del 10-11); la burbuja solo muestra la miniatura. El vídeo (el original si es propio y lo guardó) se carga al TOCARLO (render.js).
    // 2988: ARCHIVO (tarjeta: PDF, zip, documentos…) → tampoco se lee al abrir; solo lo necesita al tocarlo. Un PDF sin miniatura aún sí se lee
    // (una vez) para sacarla; si ya la tiene o ya falló (meta.thumbFailed), no.
    var _fm = m.attachmentMeta || {}, _fmime = String(_fm.mime || _fm.type || '').toLowerCase(), _fisPdf = /pdf/.test(_fmime) || /\.pdf$/i.test(String(_fm.name || ''));
    if (opts && opts.thumbs && m.attachmentType === 'file' && ref === m.attachmentRef && _fm.size && !_fm.big && !_fm.cita && !_fm.once && !/^(image|video)/.test(_fmime) && (!_fisPdf || _fm.thumb || _fm.thumbFailed)) {
      copy.attachmentPayload = 'L';
      copy.attachmentMeta = Object.assign({}, _fm, { lazyRef: ref });
      out.push(copy); continue;
    }
    // 3163: un vídeo «ver una vez» tampoco se lee al abrir el chat (su burbuja no lo enseña; se lee del teléfono al tocarla, once_bubble.js)
    var _vOnce = !!(m.attachmentMeta && m.attachmentMeta.once);
    if (opts && opts.thumbs && m.attachmentType === 'video' && ref && !m.attachmentDisplayUrl && (_vOnce || !(m.attachmentMeta && !m.attachmentMeta.thumb))) {
      copy.attachmentPayload = 'L';
      copy.attachmentMeta = Object.assign({}, copy.attachmentMeta || m.attachmentMeta || {}, { lazyRef: ref });
      out.push(copy); continue;
    }
    var mem = _pendingAttachments[ref];
    if (mem) copy.attachmentPayload = mem;
    else if (plugin) {
      try {
        var r = await _safeNativeCall(plugin, 'loadFromFile', { filename: ref });
        if (r && r.exists && r.content) copy.attachmentPayload = r.content;
      } catch (e) {}
    }
    if (wantThumb && copy.attachmentPayload) _thumbCreate(idArchivo(m), copy.attachmentPayload, (m.attachmentMeta && m.attachmentMeta.format) || 'jpeg');
    out.push(copy);
  }
  return out;
}
function _msgFileName(contactNexoId) {
  return VAULT_MESSAGES_PREFIX + _normId(contactNexoId) + '.json';
}
// PLAN_CAPACIDAD §1 (06-12, «mensajes sin tope de 2000»). ANTES: un archivo por chat con TODO el historial, recortado a los últimos
// 2000 (`slice(-2000)`: al pasar de 2000, lo más viejo se BORRABA sin avisar) y reescrito ENTERO en cada mensaje (~700 KB con 2000
// mensajes; prueba tests/sim/chat2000.js). AHORA, por chat:
//  · archivo VIVO (el de siempre, `<prefijo><cid>.json`): solo lo último (entre SEG_KEEP y SEG_KEEP+SEG_N-1 mensajes); es lo único
//    que se reescribe con cada mensaje nuevo;
//  · HISTÓRICO en bloques (`<prefijo><cid>.b<n>.json`): cuando el vivo llega a SEG_KEEP+SEG_N, sus SEG_N más viejos pasan a un bloque
//    que ya no se reescribe salvo que cambie uno de SUS mensajes (estado, reacción, edición, borrado); cada SEG_MERGE bloques chicos
//    seguidos se juntan en uno (menos archivos que leer al abrir el historial entero);
//  · ÍNDICE (`<prefijo><cid>.idx.json`): la lista ordenada de bloques; se escribe solo cuando cambia la lista.
// Orden de escritura: bloques → índice → vivo. Si la app muere a medias, al leer un mensaje puede estar en un bloque Y en el vivo:
// se queda uno (gana el vivo) y nada se pierde. Un historial viejo (sin índice) se pasa a este formato al leerlo (una vez).
// En memoria el chat sigue entero (las ~40 funciones que leen el historial no cambian); la memoria la acota la caché por peso
// (vault_shared MSG_CACHE_MAX_MSGS). Nada se borra por antigüedad ni por número.
var SEG_KEEP = 20, SEG_N = 100, SEG_MERGE = 5;
var TAIL_N = 80; // lo que pide de golpe la interfaz al abrir (HISTORY_PAGE 60 + margen)
export function _tailFileName(contactNexoId) { // cola del formato viejo (hasta 2000 en un archivo): solo se LEE en historiales aún sin pasar
  return VAULT_MESSAGES_PREFIX + _normId(contactNexoId) + '.tail.json';
}
function _idxFileName(cid) { return VAULT_MESSAGES_PREFIX + cid + '.idx.json'; }
function _blockFileName(cid, n) { return VAULT_MESSAGES_PREFIX + cid + '.b' + n + '.json'; }
// cid → { blocks: [{ f, lv, n, ws, opaque }], loc: Map(msgId → bloque), ctr, idxDirty, legacy, forceAll }
// ws = WeakSet de los objetos tal como se escribieron (las funciones de este archivo REEMPLAZAN el objeto al cambiar un mensaje: uno
// distinto = bloque por reescribir). opaque = bloque que no se pudo leer: se conserva tal cual en el índice y nunca se reescribe.
export var _segs = new Map(); // (los export con _: vault_olvida.js, F-90)
// Toda lista ENTERA de un chat pasa por aquí (leída o guardada): la caché y el índice de pendientes (vault_pend_idx.js)
function _cacheSet(cid, list) { _msgCache.set(cid, list); pendIdxNote(cid, list); }
// Prueba destructiva 3247 (zona 1): ANTES un JSON válido de otra forma ({"messages":123}, {"foo":1}…) devolvía [] → chat vacío y, al
// escribir, ese bloque «vacío» se BORRABA. Ahora solo vale una lista de objetos (o { messages: lista }); lo demás LANZA, igual que
// lo que no es JSON (bloque opaco / copia del vivo, A2).
function _parseList(content) {
  var data = JSON.parse(content);
  var list = Array.isArray(data) ? data : ((data && Array.isArray(data.messages)) ? data.messages : null);
  if (!list) throw new Error('historial con otra forma');
  for (var i = 0; i < list.length; i++) { var m = list[i]; if (!m || typeof m !== 'object' || Array.isArray(m)) throw new Error('historial con otra forma'); }
  return list;
}
function _fixIds(msgs) {
  msgs.forEach(function(m) { var mid = m.msgId || m.messageId || m.id || ('msg_' + (m.timestamp || Date.now())); m.msgId = mid; m.messageId = mid; });
  return msgs;
}
function _sortMsgs(msgs) {
  msgs.sort(function(a, b) {
    var tsA = a.timestamp || 0, tsB = b.timestamp || 0;
    if (tsA !== tsB) return tsA - tsB;
    var seqA = (typeof a.seq === 'number') ? a.seq : 0, seqB = (typeof b.seq === 'number') ? b.seq : 0;
    if (seqA !== seqB) return seqA - seqB;
    return (a.msgId || '').localeCompare(b.msgId || '');
  });
  return msgs;
}
async function _loadIdx(plugin, cid) {
  var r = await _safeNativeCall(plugin, 'loadFromFile', { filename: _idxFileName(cid) });
  if (!(r && r.exists && r.content)) return null;
  var o = JSON.parse(r.content);
  return (o && Array.isArray(o.blocks)) ? o : null;
}
// Lee del disco índice, bloques y vivo. Devuelve { idx, blocks: [{ f, lv, n, msgs|null }], live: [] | null (no existe), liveRaw }.
// Lanza si el índice o el vivo no se pudieron LEER, o si el índice no es JSON (chat «no leído», vault_msgs_pend.js). A2 (07-12): un
// bloque que no se lee o no es JSON queda «opaco» (se conserva tal cual); un vivo que no es JSON vuelve en liveRaw (ver _keepRawLive).
export async function _readDisk(plugin, cid) {
  var idx = await _loadIdx(plugin, cid);
  var list = idx ? idx.blocks.filter(function(b) { return b && typeof b.f === 'string'; }) : [];
  var reads = list.map(function(b) {
    var opaque = function(why) {
      console.warn('[VaultManager] bloque ' + b.f + ' de ' + cid + ' ilegible: ' + why + ' (se conserva)');
      return { f: b.f, lv: b.lv || 0, n: b.n || 0, msgs: null };
    };
    return _safeNativeCall(plugin, 'loadFromFile', { filename: b.f }).then(function(r) {
      // 3247 (zona 1): ANTES se quitaba del índice (al reescribirlo, perdido aunque el archivo volviera): se conserva como opaco
      if (!(r && r.exists && r.content)) return opaque('falta del disco');
      try { return { f: b.f, lv: b.lv || 0, n: 0, msgs: _fixIds(_parseList(r.content)) }; } catch (e) { return opaque('no es JSON'); }
    }, function(e) { return opaque((e && e.message) || e); });
  });
  var main = await _safeNativeCall(plugin, 'loadFromFile', { filename: _msgFileName(cid) });
  var blocks = (await Promise.all(reads)).filter(Boolean);
  var live = (main && !main.exists) ? null : [], liveRaw = null;
  if (main && main.exists && main.content) { try { live = _fixIds(_parseList(main.content)); } catch (e) { liveRaw = String(main.content); } }
  return { idx: idx, blocks: blocks, live: live, liveRaw: liveRaw };
}
// A2: el vivo no es JSON → su contenido se guarda TAL CUAL en un bloque nuevo «opaco» (en el índice, nunca se reescribe) ANTES de que
// se vuelva a escribir el vivo; el chat sigue con sus bloques. Si no se puede guardar la copia, lanza (chat «no leído»).
async function _keepRawLive(plugin, cid, d) {
  var ctr = (d.idx && d.idx.ctr) || 0;
  d.blocks.forEach(function(b) { var m = /\.b(\d+)\.json$/.exec(b.f); if (m && Number(m[1]) > ctr) ctr = Number(m[1]); });
  var f = _blockFileName(cid, ++ctr);
  // sin pisar un bloque que exista fuera del índice (escrito justo antes de un cierre a medias)
  for (var k = 0; k < 20; k++) { var ex = await _safeNativeCall(plugin, 'loadFromFile', { filename: f }); if (!(ex && ex.exists) || ex.content === d.liveRaw) break; f = _blockFileName(cid, ++ctr); }
  await _save(plugin, f, d.liveRaw);
  console.warn('[VaultManager] el vivo de ' + cid + ' no es JSON: su contenido se conserva en ' + f);
  d.blocks.push({ f: f, lv: 0, n: 0, msgs: null });
  d.live = []; d.liveRaw = null; d.rawKept = f;
}
// Une lo leído (sin repetidos; gana el vivo, luego el bloque más nuevo) y arma el estado de segmentos
export function _mergeDisk(cid, d) {
  var byId = new Map(), owner = new Map();
  d.blocks.forEach(function(b) { if (b.msgs) { b.n = b.msgs.length; b.msgs.forEach(function(m) { byId.set(m.msgId, m); owner.set(m.msgId, b); }); } });
  (d.live || []).forEach(function(m) { byId.set(m.msgId, m); owner.delete(m.msgId); });
  var S = { blocks: [], loc: new Map(), ctr: (d.idx && d.idx.ctr) || 0, idxDirty: !d.idx, legacy: !d.idx, forceAll: false };
  var entries = new Map();
  d.blocks.forEach(function(b) {
    var e = { f: b.f, lv: b.lv, n: b.n, ws: new WeakSet(), opaque: !b.msgs };
    var m = /\.b(\d+)\.json$/.exec(b.f); if (m && Number(m[1]) > S.ctr) S.ctr = Number(m[1]);
    entries.set(b, e); S.blocks.push(e);
  });
  owner.forEach(function(b, id) { var e = entries.get(b), m = byId.get(id); e.ws.add(m); S.loc.set(id, e); });
  return { S: S, msgs: Array.from(byId.values()) };
}

// Lectura RÁPIDA para pintar al instante: el vivo (y, si trae menos de lo pedido, el último bloque). NO toca _msgCache (no es el
// historial completo). Devuelve null si no se puede (el llamador carga el completo).
export async function vaultLoadRecent(contactNexoId, limit) {
  if (!contactNexoId) return [];
  var cid = _normId(contactNexoId);
  var n = (typeof limit === 'number' && limit > 0) ? limit : TAIL_N;
  var cached = _msgCache.get(cid) || _unsaved.get(cid); // 3173: lo aún sin escribir es más nuevo que el disco
  if (cached !== undefined) return cached.slice(-n); // caché caliente: el completo ya está, usa su cola
  if (pendIsBad(cid)) return pendList(cid).slice(-n); // A2: chat «no leído»: solo lo pendiente
  var plugin = _nativePlugin();
  if (!plugin) return null;
  try {
    var idx = await _loadIdx(plugin, cid);
    var msgs;
    if (idx) {
      var main = await _safeNativeCall(plugin, 'loadFromFile', { filename: _msgFileName(cid) });
      msgs = (main && main.exists && main.content) ? _parseList(main.content) : [];
      var last = idx.blocks.length ? idx.blocks[idx.blocks.length - 1] : null;
      if (msgs.length < n && last && last.f) {
        var rb = await _safeNativeCall(plugin, 'loadFromFile', { filename: last.f });
        if (rb && rb.exists && rb.content) {
          var seen = new Set(msgs.map(function(m) { return m.msgId; }));
          msgs = _parseList(rb.content).filter(function(m) { return !seen.has(m.msgId); }).concat(msgs);
        }
      }
    } else {
      var result = await _safeNativeCall(plugin, 'loadFromFile', { filename: _tailFileName(cid) });
      if (!(result && result.exists && result.content)) return null; // sin cola → cargar completo
      msgs = _parseList(result.content);
    }
    return _sortMsgs(_fixIds(msgs)).slice(-n);
  } catch (e) { return null; }
}

export async function vaultLoadMessages(contactNexoId) {
  if (!contactNexoId) return [];
  var cid = _normId(contactNexoId);
  var cached = _msgCache.get(cid);
  if (cached !== undefined) return cached.slice();
  // 3173: la caché soltó este chat con un cambio aún sin escribir: ese es el bueno (el disco está atrasado)
  var un = _unsaved.get(cid);
  if (un) { _cacheSet(cid, un); return un.slice(); }
  // A2: chat «no leído» (vault_msgs_pend.js): lo pendiente, marcado; el disco se relee como mucho una vez por segundo (y solo)
  if (pendIsBad(cid) && !pendDue(cid)) return pendFlag(pendList(cid).slice());
  var l = await _loadOnce(cid), out = l.slice();
  return l._nxPend ? pendFlag(out) : out;
}
function _loadOnce(cid) {
  if (_msgLoading.has(cid)) return _msgLoading.get(cid);
  var loading = _loadMessagesFromDisk(cid);
  _msgLoading.set(cid, loading);
  var done = function() { if (_msgLoading.get(cid) === loading) _msgLoading.delete(cid); };
  loading.then(done, done);
  return loading;
}
// Reintento de un chat «no leído», en la fila del chat (nada lo cambia mientras se mezcla lo pendiente)
function _retryLoad(cid) { _withMsgLock(cid, function() { return pendIsBad(cid) ? _loadOnce(cid) : null; }).catch(function() {}); }
// cid → número de guardado de pendientes ya mezclado: al escribir bien el chat, se borra su archivo de pendientes
var _pendMerged = new Map();

async function _loadMessagesFromDisk(cid) {
  var plugin = _nativePlugin();
  if (!plugin) return [];
  var d = null, pf = null, err = null;
  try { d = await _readDisk(plugin, cid); if (d.liveRaw !== null) await _keepRawLive(plugin, cid, d); } catch (e) { err = e; }
  try { pf = await pendRead(plugin, cid); } catch (e) { err = err || e; }
  if (err) {
    // A2: ANTES devolvía [] (chat vacío) y lo nuevo se apuntaba encima → al escribir se borraban sus bloques. Ahora «no leído».
    pendMarkBad(cid, String((err && err.message) || err), pf, _retryLoad);
    return pendFlag(pendList(cid).slice());
  }
  var wasBad = pendIsBad(cid), seq = pendSeq(cid);
  var pl = pendUnion(pf, pendList(cid), true); // lo pendiente (archivo + memoria; gana lo de memoria, más nuevo)
  pendRecovered(cid);
  if (pl.length) _pendMerged.set(cid, seq);
  if (wasBad) setTimeout(function() { try { window.dispatchEvent(new CustomEvent('nexo:vault:messagesLoaded', { detail: { contactId: cid } })); } catch (e) {} }, 0);
  // Si mientras se leía alguien guardó (caché ya puesta), lo guardado es más nuevo que lo leído
  var early = _msgCache.get(cid) !== undefined ? _msgCache.get(cid) : _unsaved.get(cid); // 3173: ídem, sin escribir aún
  if (early !== undefined) {
    if (pl.length) { early = _sortMsgs(pendUnion(early, pl, false)); _persistMessages(cid, early, true); } else _cacheSet(cid, early);
    return early.slice();
  }
  var md = _mergeDisk(cid, d), msgs = md.msgs;
  if (d.rawKept) md.S.idxDirty = true; // el bloque con la copia del vivo entra en el índice
  _segs.set(cid, md.S);
  // En un id repetido gana el disco: lo pendiente solo puede ser una copia que volvió a llegar mientras no se leía
  if (pl.length) msgs = pendUnion(msgs, pl, false);
  if (d.live === null && !d.blocks.length && !pl.length) { _cacheSet(cid, []); return []; }
  // Migración: historiales antiguos con fotos dentro del JSON
  var migrated = false;
  msgs.forEach(function(m) { if (_externalizeAttachment(m, null)) migrated = true; });
  if (migrated) md.S.forceAll = true;
  _sortMsgs(msgs);
  _cacheSet(cid, msgs.slice());
  // historial del formato viejo (todo en un archivo) o recién migrado: se pasa a vivo + bloques ya (una vez); también lo pendiente
  if (migrated || md.S.legacy || d.rawKept || pl.length) _persistMessages(cid, msgs, pl.length > 0);
  return msgs;
}
export function vaultChatUnreadable(contactNexoId) { return pendIsBad(_normId(contactNexoId)); }

// v2.3.4: la caché se actualiza al momento y el archivo se escribe agrupado (300 ms tras el último
// cambio de ese contacto). Antes cada mensaje y cada cambio de estado (enviado/entregado/leído)
// serializaba y escribía el historial entero. Se escribe ya si la app pasa a segundo plano o se cierra.
export var _persistTimers = new Map();
// 3173 (dueño 17-11, diagnóstico S24 19:52–19:57: «algunos mensajes se tardaban en salir»): la caché de historiales es un LRU de
// 20 chats (vault_shared). Con más de 20, recorrerlos todos (vaultUpdateMessageStatus buscando un id que ya no está: la copia
// oculta de la foto de perfil, borrada al entregarse) la vaciaba en menos de los 300 ms de espera del guardado; _writeMessagesFile
// ya no encontraba la lista y NO escribía: el borrado o el ✓✓ se perdían, la siguiente lectura traía del disco la versión vieja
// («enviando») y la vuelta de reenvío la veía pendiente para siempre (y tras reiniciar la app se mandaba otra vez). Aquí vive cada
// lista hasta que llega al disco, aunque la caché la suelte; las lecturas la prefieren al archivo.
export var _unsaved = new Map(); // cid → lista aún sin escribir
// P7·S-4 a2 (CONF validador w3): al volver la clave del cifrado en reposo tras «DEK perdida» (Reintentar o Empezar de nuevo, app_lock
// avisa con 'nexo:atrest:back'), lo recibido mientras tanto (en memoria, sin escribir: los reintentos de abajo ya se habían rendido)
// se guarda ya, con la DEK que haya ahora
export function vaultRetryUnsaved() {
  var n = 0;
  _unsaved.forEach(function(list, cid) { var rt = _msgRetry.get(cid); if (rt) { clearTimeout(rt.timer); _msgRetry.delete(cid); } _writeMessagesFile(cid); n++; });
  if (n) console.log('[VaultManager] cifrado en reposo de vuelta: guardando lo pendiente de ' + n + ' chat(s)'); // i18n-ok: registro
  return n;
}
if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('nexo:atrest:back', function() { try { vaultRetryUnsaved(); } catch (e) {} });
export var _msgRetry = new Map();
 // R2 (auditoría 03-11): cid -> {timer,tries} para reintentar una escritura de mensajes que FALLÓ (sin tragarse el error)
export function _persistMessages(contactNexoId, messages, immediate) {
  var cid = _normId(contactNexoId);
  // A2: una lista sacada de un chat «no leído» va a sus pendientes, nunca sobre sus archivos; si entretanto ya se leyó, se UNE a lo
  // leído (no lo sustituye: le faltaría todo el historial)
  if (messages._nxPend) {
    var cur = pendIsBad(cid) ? null : (_msgCache.get(cid) || _unsaved.get(cid));
    var plugin = _nativePlugin();
    if (!cur) { if (plugin) pendSave(plugin, cid, messages.slice()); return; }
    messages = _sortMsgs(pendUnion(cur, messages, true));
  }
  var list = messages.slice(); // PLAN_CAPACIDAD §1: sin recorte (antes slice(-2000) borraba lo viejo)
  _cacheSet(cid, list);
  _unsaved.set(cid, list); // 3173
  // Un mensaje nuevo se escribe ya (durabilidad); los cambios de estado y duplicados, agrupados
  if (immediate) { _writeMessagesFile(cid); return; }
  if (_persistTimers.has(cid)) return;
  _persistTimers.set(cid, setTimeout(function() { _writeMessagesFile(cid); }, 300));
}
// Las escrituras de un chat van en fila (sellar un bloque y el índice desde dos escrituras a la vez los pisaría); una escritura que
// aún no empezó sirve para todos los que la piden (escribe lo último que haya en memoria al empezar).
export var _wChain = new Map(), _wQueued = new Map();
function _writeMessagesFile(cid) {
  var t = _persistTimers.get(cid);
  if (t) { clearTimeout(t); _persistTimers.delete(cid); }
  if (_wQueued.has(cid)) return _wQueued.get(cid);
  var prev = _wChain.get(cid) || Promise.resolve();
  var p = prev.then(function() { _wQueued.delete(cid); return _doWriteMessages(cid); });
  _wQueued.set(cid, p);
  var tail = p.catch(function() {});
  _wChain.set(cid, tail);
  tail.then(function() { if (_wChain.get(cid) === tail) _wChain.delete(cid); });
  return p;
}
async function _doWriteMessages(cid) {
  var plugin = _nativePlugin();
  var msgs = _msgCache.get(cid) || _unsaved.get(cid); // 3173: aunque la caché lo haya soltado
  if (!plugin || !msgs) return true;
  try {
    var S = _segs.get(cid);
    if (!S) {
      // A2: la lista en memoria NO salió de leer el disco: se UNE con lo que hay en él (antes se repartía solo lo de memoria y los
      // bloques que no tenían nada de ella se BORRABAN)
      var d0 = await _readDisk(plugin, cid);
      if (d0.liveRaw !== null) await _keepRawLive(plugin, cid, d0);
      var md0 = _mergeDisk(cid, d0), had = new Set(msgs.map(function(m) { return m.msgId; }));
      var extra = md0.msgs.filter(function(m) { return !had.has(m.msgId); });
      if (extra.length) { var wasUn = _unsaved.get(cid) === msgs; msgs = _sortMsgs(msgs.concat(extra)); _cacheSet(cid, msgs); if (wasUn) _unsaved.set(cid, msgs); }
      S = md0.S; S.forceAll = true; S.idxDirty = true; _segs.set(cid, S);
    }
    // 1) repartir lo que hay en memoria: cada mensaje a su bloque (o al vivo si es nuevo)
    var groups = new Map(), live = [];
    S.blocks.forEach(function(b) { groups.set(b, []); });
    for (var i = 0; i < msgs.length; i++) { var b = S.loc.get(msgs[i].msgId), g = b && groups.get(b); if (g) g.push(msgs[i]); else live.push(msgs[i]); }
    var writes = [], drop = [];
    var blocks = S.blocks.filter(function(x) {
      var gx = groups.get(x);
      if (x.opaque) return true;
      if (!gx.length) { drop.push(x); return false; }
      if (S.forceAll || gx.length !== x.n || gx.some(function(m) { return !x.ws.has(m); })) writes.push(x);
      return true;
    });
    // 2) sellar: los más viejos del vivo pasan a un bloque nuevo
    while (live.length >= SEG_KEEP + SEG_N) {
      var nb = { f: _blockFileName(cid, ++S.ctr), lv: 0, n: 0, ws: null, opaque: false };
      groups.set(nb, live.splice(0, SEG_N)); blocks.push(nb); writes.push(nb);
    }
    // 3) juntar SEG_MERGE bloques chicos seguidos en uno
    for (var k = 0; k + SEG_MERGE <= blocks.length; k++) {
      var run = blocks.slice(k, k + SEG_MERGE);
      if (!run.every(function(x) { return x.lv === 0 && !x.opaque; })) continue;
      var mb = { f: _blockFileName(cid, ++S.ctr), lv: 1, n: 0, ws: null, opaque: false };
      groups.set(mb, [].concat.apply([], run.map(function(x) { return groups.get(x); })));
      blocks.splice(k, SEG_MERGE, mb);
      writes = writes.filter(function(x) { return run.indexOf(x) < 0; }); writes.push(mb);
      run.forEach(function(x) { if (S.blocks.indexOf(x) >= 0) drop.push(x); });
    }
    var idxChanged = S.idxDirty || blocks.length !== S.blocks.length || blocks.some(function(x, j) { return x !== S.blocks[j]; });
    var now = Date.now();
    for (var w = 0; w < writes.length; w++) await _save(plugin, writes[w].f, JSON.stringify({ messages: groups.get(writes[w]), savedAt: now, block: true }));
    if (idxChanged) await _save(plugin, _idxFileName(cid), JSON.stringify({ v: 3, ctr: S.ctr, blocks: blocks.map(function(x) { return { f: x.f, lv: x.lv, n: x.opaque ? x.n : groups.get(x).length }; }), savedAt: now }));
    await _save(plugin, _msgFileName(cid), JSON.stringify({ messages: live, savedAt: now, v: 3 }));
    // 4) escrito: el estado en memoria pasa a ser lo del disco
    writes.forEach(function(x) { var gx = groups.get(x); x.n = gx.length; x.ws = new WeakSet(gx); });
    S.loc = new Map();
    blocks.forEach(function(x) { if (!x.opaque) groups.get(x).forEach(function(m) { S.loc.set(m.msgId, x); }); });
    S.blocks = blocks; S.idxDirty = false; S.forceAll = false;
    drop.forEach(function(x) { _safeNativeCall(plugin, 'deleteFile', { filename: x.f }).catch(function() {}); });
    if (S.legacy) { S.legacy = false; _safeNativeCall(plugin, 'deleteFile', { filename: _tailFileName(cid) }).catch(function() {}); }
    if (_unsaved.get(cid) === msgs) _unsaved.delete(cid); // 3173: ya está en el disco (si cambió entretanto, queda lo nuevo)
    if (_pendMerged.has(cid)) { pendDrop(plugin, cid, _pendMerged.get(cid)); _pendMerged.delete(cid); } // A2: lo pendiente ya está aquí
    var rt = _msgRetry.get(cid); if (rt) { clearTimeout(rt.timer); _msgRetry.delete(cid); } // guardó bien: olvida el reintento
    return true;
  } catch (e) {
    // R2 (auditoría 03-11): NO tragar el fallo de escritura de mensajes (p.ej. la clave del Keystore un instante no
    // disponible). Antes el `.catch` vacío lo ocultaba → el mensaje se perdía al reiniciar SIN aviso. Ahora AVISA y
    // reintenta con backoff; los mensajes siguen en memoria, así que el reintento los recupera (nada se pierde en silencio).
    var rt2 = _msgRetry.get(cid) || { tries: 0, timer: null };
    rt2.tries++; if (rt2.timer) clearTimeout(rt2.timer);
    if (rt2.tries <= 5) {
      console.warn('[VaultManager] fallo al guardar mensajes de ' + cid + ' (intento ' + rt2.tries + '): ' + ((e && e.message) || e) + ' → reintento');
      rt2.timer = setTimeout(function() { _writeMessagesFile(cid); }, Math.min(500 * rt2.tries, 4000));
      _msgRetry.set(cid, rt2);
    } else {
      console.error('[VaultManager] NO se pudieron guardar los mensajes de ' + cid + ' tras varios reintentos; quedan en memoria y se reintentará con el próximo mensaje');
      _msgRetry.delete(cid);
    }
    return false;
  }
}
// S-19 (diag. 3600 «PÉRDIDA» con ✓✓): ¿está en el DISCO lo guardado en este chat? (el ✓✓ de un recibido lo espera). Escribe ya; true/false
// msgId: además, su adjunto
export function vaultMessagesDurable(contactNexoId, msgId) {
  var cid = _normId(contactNexoId);
  if (!cid) return Promise.resolve(false);
  return _withMsgLock(cid, function() { return null; }).then(function() { // S-29: primero, lo que aún se está apuntando
    if (pendIsBad(cid)) return pendDurable(_nativePlugin(), cid); // S-29: no se puede leer el chat: lo nuevo va a sus pendientes (se daba por guardado sin mirar)
    return (!_unsaved.has(cid) && !_persistTimers.has(cid) && !_wChain.has(cid)) || _writeMessagesFile(cid);
  }).then(function(ok) { return ok !== false && msgDurable(_nativePlugin(), cid, _msgCache.get(cid) || _unsaved.get(cid), msgId, _attFileName, _pendingAttachments); }).catch(function() { return false; });
}
function _flushPendingWrites() {
  return Promise.all(Array.from(_persistTimers.keys()).map(_writeMessagesFile));
}

export async function vaultSaveMessages(contactNexoId, messages) {
  if (!contactNexoId) return false;
  var cid = _normId(contactNexoId);
  return _withMsgLock(cid, function() { return _saveMessagesNow(cid, messages); });
}
// Guarda la lista ENTERA (unir contactos, Fénix): es la verdad del chat; lo que no esté en ella sale también de los bloques.
export async function _saveMessagesNow(cid, messages) {
  var plugin = _nativePlugin();
  if (!plugin) return false;
  if (!_segs.has(cid)) await vaultLoadMessages(cid); // para saber qué bloques tiene ya en el disco
  // A2: un chat que no se pudo leer en esta sesión: la lista de quien llama (Fénix, unir contactos) pudo salir de esa carga fallida →
  // se UNE a lo que hay (no se quita nada; vaciarlo no borra). Si sigue sin leerse, va a sus pendientes.
  if (pendWasBad(cid)) {
    var cur = pendIsBad(cid) ? null : (_msgCache.get(cid) || _unsaved.get(cid));
    if (!cur && !pendIsBad(cid)) { cur = await vaultLoadMessages(cid); if (cur._nxPend) cur = null; }
    if (!cur) { await pendSave(plugin, cid, pendUnion(pendList(cid), messages, true)); return true; }
    messages = _sortMsgs(pendUnion(cur, messages, true));
  }
  var list = messages.slice();
  _cacheSet(cid, list);
  _unsaved.set(cid, list); // 3173: un guardado agrupado pendiente no escribe una lista anterior encima de esta
  var S = _segs.get(cid); if (S) S.forceAll = true; // quien llama pudo cambiar los objetos en el sitio: se reescribe todo
  var ok = await _writeMessagesFile(cid);
  if (!ok) console.warn('[VaultManager] no se pudieron guardar los mensajes (vaultSaveMessages) de ' + cid);
  return ok;
}

// FIX v2.2.2: Filtro defensivo anti-protocolo TURBO compacto + legacy
function _isProtocolPayload(txt) {
  if (typeof txt !== 'string') return false;
  var trimmed = txt.trim();
  if (trimmed.charAt(0) !== '{') return false;
  try {
    var p = JSON.parse(trimmed);
    if (p.type === 'chat_meta' || p.type === 'chat_chunk' || p.type === 'file_meta' ||
        p.type === 'file_chunk' || p.type === 'file_resume' || p.type === 'ack' ||
        p.type === 'read_receipt' || p.type === 'ping' || p.type === 'pong' || p.type === 'kx' || p.type === 'rt' || p.type === 'rk' || p.type === 'rq' || p.type === 'rp' || /^(w[qanfxsk]|l[qanx]|y[qankx])$/.test(p.type || '') || /^(f[poqdsvanerkcywz]|fq[crnp])$/.test(p.type || '') ||
        p.type === 'block_ack') return true;
    if (p.t === 'c' || p.t === 'f' || p.t === 'n' || p.t === 'a' || p.t === 'ss' || p.t === 'sr' || p.t === 'sd') return true;
  } catch(e) {}
  return false;
}
// 2989: gancho de uso (usage_stats.js): se avisa de un mensaje NUEVO y de los cambios de estado de uno propio. Solo contadores.
var _usageHook = null;
export function vaultSetUsageHook(fn) { _usageHook = (typeof fn === 'function') ? fn : null; }
function _usageNote(kind, cid, m, prev) { if (_usageHook) { try { _usageHook(kind, cid, m, prev); } catch (e) {} } }
export async function vaultAppendMessage(contactNexoId, message) {
  if (!contactNexoId || !message) return null;
  var txt = message.text || message.content || '';
  if (_isProtocolPayload(txt)) {
    console.warn('[VaultManager] Protocol JSON rejected from vault:', txt.substring(0, 60));
    return null;
  }
  _cleanLocMap(message); // 3201: la miniatura del mapa de una ubicación solo se guarda si es una imagen en base64 válida (vault_shared.js)
  var cid = _normId(contactNexoId);
  // F10: el reintento visible/automático del envío nace aquí (envio_estado.js), con o sin chat abierto
  if (message._own && !message.hidden && !message.recuperado) { try { var _eid = message.msgId || message.messageId || message.id; if (_eid && typeof window !== 'undefined' && typeof window.NEXO_envioNace === 'function') window.NEXO_envioNace(cid, _eid, message.timestamp); } catch (e) { /* */ } }
  if (!message._own && typeof window !== 'undefined' && window.bleInterface && window.bleInterface.localNexoId && cid === _normId(window.bleInterface.localNexoId)) return false; /* D-2: con mi propio ID, solo lo que escribo yo */ return _withMsgLock(cid, function() { return _appendMessageNow(cid, message); });
}
async function _appendMessageNow(cid, message) {
  var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
  var msgId = message.msgId || message.messageId || message.id || ('msg_' + Date.now() + '_' + rndId(6));
  message.msgId = msgId; message.messageId = msgId;
  _gone.delete(msgId); // 3173: vuelve a estar en un chat
  var normalized = {
    msgId: msgId, messageId: msgId,
    text: message.text || message.content || '',
    content: message.content || message.text || '',
    senderNexoId: message.senderNexoId || message.sender || '',
    senderName: message.senderName || '',
    timestamp: message.timestamp || message.ts || Date.now(),
    seq: (typeof message.seq === 'number') ? message.seq : 0,
    status: message.status || 'pending',
    _own: !!message._own,
    type: message.type || 'text',
    attachmentType: message.attachmentType || null,
    attachmentPayload: message.attachmentPayload || null,
    attachmentMeta: message.attachmentMeta || null,
    attachmentRef: message.attachmentRef || null
  };
  // Ronda 2758: copia oculta (acciones del chat, copias de los mensajes de grupo para cada miembro): se guarda para
  // reenviarse pero no se dibuja (antes se perdía la marca al guardar y al reabrir el chat salía como texto)
  if (message.hidden) normalized.hidden = true; histCampos(message, normalized); // SEG-F: de quién vino un mensaje del historial y la firma de su autor
  var existingIdx = messages.findIndex(function(m) { return m.msgId === normalized.msgId; });
  // 02-12 (diag. S23↔S24 3204: textos viejos que la sincronía reenviaba y que el S24 recibía pero no guardaba): un recibido de hace
  // más de un día se apunta al guardarse, para ver en el diagnóstico si llega aquí y con qué resultado
  try { var mTs = /^msg_?(\d{13})/.exec(msgId); if (!normalized._own && mTs && Date.now() - Number(mTs[1]) > 86400000) console.log('[SYNC] guardo un texto viejo de ' + cid + ' (' + msgId + '): ' + (existingIdx >= 0 ? 'ya estaba' : 'nuevo') + ', total ' + messages.length); } catch (eL) {} // i18n-ok: registro
  var existing = existingIdx >= 0 ? messages[existingIdx] : null, cambia = null, choque = histChoque(existing, normalized, message.directo === 1); if (choque === 'queda') return existing; if (choque === 'cambia') { cambia = existing; existing = null; } // SEG-F
  if (!existing && !normalized._own) { await _tombsLoad(); if (vaultBorradoPorMi(cid, msgId, normalized.senderNexoId)) { console.log('[CHAT] ' + msgId + ' vuelve a llegar y lo borré: se confirma y no vuelve al chat'); return null; } } // S-29 (i18n-ok: registro)
  var ajeno = idEnLista(messages, existing, normalized, cid); /* SEG-M5b: ese id ya es de otro en este chat: entra aparte, con su id de aquí */ if (ajeno) { msgId = message.msgId = message.messageId = ajeno; _gone.delete(ajeno); existingIdx = idxDe(messages, ajeno); existing = messages[existingIdx] || null; if (!existing && vaultBorradoPorMi(cid, ajeno)) return null; }
  // S1 (sincronía por tramos): un mensaje que la sincronía pidió porque faltaba entra con la hora de quien lo escribió (en su lugar)
  if (!existing && !normalized._own) {
    try { var sa = window.bleInterface && window.bleInterface.ackSystem, wantTs = sa && typeof sa.syncPlaceIncoming === 'function' ? sa.syncPlaceIncoming(msgId) : 0; if (wantTs) normalized.timestamp = wantTs; } catch (e) {}
    // F-11a (dueño 21-12, diag 3566: 5 audios del 25-11 entraron al final del chat): lo que el emisor tuvo en cola llega tarde. Entra por la
    // hora en que se ESCRIBIÓ (la del msgId: va en el AAD del cifrado E2E, el relé no la cambia), en su lugar y con la marca «llegó tarde»
    // (rxTs = cuándo llegó). Solo si es anterior a la llegada en más de LATE_MS; una hora futura (reloj adelantado) no adelanta nada.
    if (message.late && message.rxTs > 0) { normalized.late = 1; normalized.rxTs = message.rxTs; } // ya colocado por quien lo recibió (ble_receive)
    else { var lt = lateTs(msgId, normalized.timestamp); if (lt) { normalized.rxTs = normalized.timestamp; normalized.timestamp = lt; normalized.late = 1; } }
  }
  // 3175: acciones de quien lo escribió que llegaron ANTES que el mensaje (vault_early_acts.js): «eliminar para todos» lo deja en
  // blanco ya (ni su texto ni su adjunto llegan al disco); una edición o una reacción se aplican al guardarlo
  var early = null;
  if (!normalized._own) {
    if (!vaultEarlyLoaded()) await vaultEarlyReady();
    early = vaultEarlyApply(cid, normalized, existing); if (ajeno) normalized.msgId = normalized.messageId = ajeno;
  }
  if (existing && existing.attQuitado) quitadoFuera(normalized, existing); // D-13 (el de verdad que corrige a uno sin comprobar trae su archivo)
  var merged = null, ext = _externalizeAttachment(normalized, existing, cid, !!(existing && existing.attachmentRef && !existing._own && normalized.attachmentPayload) && await attFalta(_nativePlugin(), existing.attachmentRef, _pendingAttachments));
  if (existing) {
    merged = Object.assign({}, existing, normalized);
    // 3183 (dueño 17-11, el vivo arriba): la hora de un mensaje es la de su PRIMERA llegada. Un reenvío del mismo mensaje (el
    // otro no se enteró de la confirmación, un desatasco) no lo pasa al final del chat ni cuenta como mensaje nuevo en la lista.
    if (existing.timestamp > 0) merged.timestamp = existing.timestamp;
    // No perder datos del adjunto ni el texto si la nueva versión no los trae
    // 3177: salvo el contenido de una copia rota (p. ej. el puntero 'ptr' de un adjunto que no se bajó): si esta versión trae el adjunto
    // de verdad (se acaba de pasar a su archivo), el contenido viejo no se queda encima tapándolo (la foto buena se veía rota)
    ['attachmentType', 'attachmentMeta', 'attachmentRef', 'attachmentPayload'].forEach(function(k) {
      if (normalized[k] == null && existing[k] != null && !(ext && k === 'attachmentPayload')) merged[k] = existing[k];
    });
    if (!normalized.content && existing.content) { merged.content = existing.content; merged.text = existing.text; }
    // #94 «ver una vez»: si ya se abrió, nunca revive el medio (una retransmisión no debe restaurar el payload).
    // Auditoría 2800: faltaba borrar content/text aquí (sí se borran al consumir, l.730). Como por internet/relé
    // el payload viaja DENTRO de content como JSON, una retransmisión del mismo msgId tras abrirlo (p. ej. el
    // reenvío automático del emisor al reconectar: su registro saliente no se borra, #12) devolvía ese content y
    // al reabrir el chat `render.js` lo reconstruía y VOLVÍA A MOSTRAR la foto. Se iguala al borrado de consumir:
    // content/text y payload/ref/hd a cero, y attachmentMeta.once forzado para que la burbuja quede en «Abierta».
    if (existing.onceSeen) {
      merged.onceSeen = true;
      merged.content = ''; merged.text = '';
      merged.attachmentPayload = null; merged.attachmentRef = null; merged.hdRef = null; merged.hdStatus = null;
      merged.attachmentMeta = Object.assign({}, existing.attachmentMeta || merged.attachmentMeta || {}, { once: true, onceSeen: true });
    }
    // 3175: un mensaje eliminado para todos no revive con otra copia que llegue después (ni su texto ni su adjunto)
    if (existing.deleted || normalized.deleted) {
      if (!existing.deleted) _deleteMessageFiles(existing, msgId);
      merged.deleted = true; merged.content = ''; merged.text = '';
      merged.attachmentType = null; merged.attachmentPayload = null; merged.attachmentRef = null; merged.attachmentMeta = null; merged.hdRef = null; merged.hdStatus = null;
    } else if (existing.edited && typeof existing.content === 'string' && (!normalized.edited || (existing.editTs || 0) > (normalized.editTs || 0))) {
      // 3175: ni pierde su edición (otra copia del texto original). 3195: tampoco el propio (se volvía a guardar con el texto de
      // antes) ni frente a una edición más vieja que llegó con otra copia
      merged.content = existing.content; merged.text = existing.content; merged.edited = true;
      if (existing.editTs) merged.editTs = existing.editTs;
    }
    messages[existingIdx] = merged;
  } else if (cambia) histCoser(messages, normalized, cambia, function(m) { _deleteMessageFiles(m, msgId); }); // SEG-F
  else { messages.push(normalized); if (!message.recuperado) _usageNote('msg', cid, normalized); }
  sinFirmaSiEditado(merged || normalized); _persistMessages(cid, messages, !existing); // SEG-F
  if (early) {
    var ev = Object.assign({ cid: cid, msgId: msgId }, early);
    setTimeout(function() { try { window.dispatchEvent(new CustomEvent('nexo:vault:earlyActs', { detail: ev })); } catch (e) {} }, 0);
  }
  return normalized;
}
// v2.3.3: guarda un archivo suelto (p.ej. el vídeo original para el HD) y lo deja en memoria hasta escribirlo
export function vaultSaveFile(filename, content) {
  // F31e solo para adjuntos: los .json (marcas de borrado de la sincronía, TOMB_FILE) no son base64 (rojo CHATILEGIBLE C6, rev/b386449)
  if (!/\.json$/.test(filename) && !_b64Valido(content)) { // (inválido ≠ «sin plugin»: este avisa a la pantalla)
    console.warn('[VaultManager] Archivo ' + filename + ' no es base64 válido: no se guarda');
    try { window.dispatchEvent(new CustomEvent('nexo:vault:attInvalid', { detail: { ref: filename } })); } catch (e) {}
    return Promise.resolve(false);
  }
  _pendingAttachments[filename] = content;
  var plugin = _nativePlugin();
  if (!plugin) return Promise.resolve(false);
  return _safeNativeCall(plugin, 'saveToFile', { filename: filename, content: content })
    // Auditoría #6: no dar por guardado un {frozen:true} (migración en curso); se mantiene pendiente.
    .then(function(r) { if (r && r.frozen) return false; delete _pendingAttachments[filename]; return true; })
    .catch(function() { return false; });
}
export async function vaultLoadFile(filename) {
  if (_pendingAttachments[filename]) return _pendingAttachments[filename];
  var plugin = _nativePlugin();
  if (!plugin) return null;
  try {
    var r = await _safeNativeCall(plugin, 'loadFromFile', { filename: filename });
    return (r && r.exists && r.content) ? r.content : null;
  } catch (e) { return null; }
}
export function vaultHdFileName(msgId) { return _attFileName(msgId + '_hd'); }

// 2987 (pedido del dueño 10-11, diagnóstico: «cada chat con fotos tarda 1-8 s en abrir»: una lectura de ~430 ms POR FOTO, una tras otra):
// miniatura de cada foto (JPEG de lado máx. 480, unos 15-40 KB) guardada aparte. Al ABRIR un chat se leen solo las miniaturas
// (burbujas de 220 px); la foto original se carga al TOCARLA. Es una caché derivable: si falta, se lee la foto de siempre y se crea.
var THUMB_MAX_SIDE = 480, THUMB_QUALITY = 0.72, THUMB_CACHE_MAX = 200;
var _thumbCache = {}, _thumbKeys = [], _thumbBusy = {}, _thumbFailed = {};
export function vaultThumbFileName(msgId) { return 'nexo_thumb_' + String(msgId).replace(/[^A-Za-z0-9_-]/g, '_') + '.b64'; }
function _thumbRemember(name, b64) {
  if (!_thumbCache[name]) { _thumbKeys.push(name); if (_thumbKeys.length > THUMB_CACHE_MAX) { var old = _thumbKeys.shift(); delete _thumbCache[old]; } }
  _thumbCache[name] = b64;
}
async function _thumbLoad(name) {
  if (_thumbCache[name]) return _thumbCache[name];
  var plugin = _nativePlugin();
  if (!plugin) return null;
  try {
    var r = await _safeNativeCall(plugin, 'loadFromFile', { filename: name });
    if (r && r.exists && r.content) { _thumbRemember(name, r.content); return r.content; }
  } catch (e) {}
  return null;
}
// Crea la miniatura a partir de la foto ya leída (en segundo plano: no frena el chat). Sin canvas (simulador) no hace nada.
function _thumbCreate(msgId, b64, format) {
  var name = vaultThumbFileName(msgId);
  if (_thumbBusy[name] || _thumbFailed[name] || typeof document === 'undefined' || !b64 || typeof b64 !== 'string') return;
  if (String(format || '').toLowerCase() === 'gif') return; // 3035: un GIF (p. ej. del teclado) se ve animado: sin miniatura fija
  _thumbBusy[name] = true;
  try {
    var img = new Image();
    img.onload = function() {
      try {
        var w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
        if (!w || !h) throw new Error('sin tamaño');
        var k = Math.min(1, THUMB_MAX_SIDE / Math.max(w, h));
        // Una foto que ya es chica no gana nada con la miniatura: se deja como está (se leerá entera, que es rápido)
        if (k >= 1 && b64.length < 60000) { _thumbFailed[name] = true; delete _thumbBusy[name]; return; }
        var c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        var out = c.toDataURL('image/jpeg', THUMB_QUALITY).split(',')[1];
        if (!out || out.length >= b64.length) { _thumbFailed[name] = true; delete _thumbBusy[name]; return; }
        _thumbRemember(name, out);
        var plugin = _nativePlugin();
        if (plugin) _safeNativeCall(plugin, 'saveToFile', { filename: name, content: out }).catch(function() {});
        console.log('[THUMB] miniatura de ' + msgId + ': ' + Math.round(b64.length / 1024) + ' KB → ' + Math.round(out.length / 1024) + ' KB');
      } catch (e) { _thumbFailed[name] = true; }
      delete _thumbBusy[name];
    };
    img.onerror = function() { _thumbFailed[name] = true; delete _thumbBusy[name]; };
    img.src = 'data:image/' + (format || 'jpeg') + ';base64,' + b64;
  } catch (e) { _thumbFailed[name] = true; delete _thumbBusy[name]; }
}

// v2.3.3: cambia campos de un mensaje (sin tocar estado ni contenido)
export async function vaultSetMessageFields(contactNexoId, msgId, patch) {
  if (!msgId || !patch) return false;
  if (!contactNexoId) {
    // Sin contacto (p.ej. ack tras reabrir la app): buscar el mensaje en todos
    var contacts = Array.isArray(_vaultContacts) ? _vaultContacts : [];
    for (var i = 0; i < contacts.length; i++) {
      var id = _getContactIdentity(contacts[i]);
      if (id && await vaultSetMessageFields(id, msgId, patch)) return true;
    }
    return false;
  }
  var cid = _normId(contactNexoId);
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = messages.findIndex(function(m) { return m.msgId === msgId; });
    if (idx < 0) return false;
    var cur = messages[idx];
    var p = Object.assign({}, patch);
    // metaMerge: campos que se añaden a attachmentMeta sin reemplazarlo (p.ej. la miniatura)
    if (p.metaMerge) { p.attachmentMeta = Object.assign({}, cur.attachmentMeta || {}, p.metaMerge); delete p.metaMerge; }
    messages[idx] = Object.assign({}, cur, p);
    _persistMessages(cid, messages);
    return true;
  });
}
// v2.3.6: archivos de un mensaje (adjunto y HD)
export function _deleteMessageFiles(m, msgId) {
  vaultBigxBorra(msgId, !!(m && m._own)).catch(function() {}); // 3007 y F-82: lo que iba a medias, también su HD y las copias del grupo
  var plugin = _nativePlugin(), suyo = idArchivo(m, msgId); // SEG-M5b: sus archivos, no los de otro con ese id
  if (!plugin) return;
  var names = {}; [m && m.attachmentRef, m && m.hdRef, _attFileName(suyo), vaultHdFileName(suyo), vaultThumbFileName(suyo), vaultThumbFileName(msgId)].forEach(function(n) { if (n) names[n] = true; });
  Object.keys(names).forEach(function(n) { delete _pendingAttachments[n]; attOlvida(n); _safeNativeCall(plugin, 'deleteFile', { filename: n }).catch(function() {}); });
}
// Eliminar para mí: fuera del historial
export async function vaultDeleteMessage(contactNexoId, msgId) {
  if (!contactNexoId || !msgId) return false;
  var cid = _normId(contactNexoId);
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = messages.findIndex(function(m) { return (m.msgId || m.messageId) === msgId; });
    if (idx < 0) return false;
    var m = messages[idx];
    messages.splice(idx, 1);
    _persistMessages(cid, messages);
    _noteGone(msgId); if (m._own) miosQuita(cid, msgId); // 3173; F-24: lo mío borrado no vuelve
    if (!m.hidden) _tombAdd(cid, msgId, m); // S1: lo borrado por mí cuenta como «lo tengo» y la sincronía no lo trae de vuelta
    _deleteMessageFiles(m, msgId); if (m._own) sinEnvio(cid, msgId); // borrado antes de salir: su envío a medias también (seguía arrancando sin plazo, dueño 25-12)
    return true;
  });
}
// Eliminado para todos: el mensaje queda como aviso ("Se eliminó este mensaje"), sin contenido ni adjuntos
// 3175: fromPeer = lo pide el contacto (acción recibida): solo un mensaje SUYO y no borrado; si aún no llegó, queda la lápida
// (vault_early_acts.js) y devuelve 'queued'
// author (28-11, grupos): quien lo pide; en un GRUPO tiene que ser quien escribió el mensaje ('author' si no: suplantación)
export async function vaultBlankMessage(contactNexoId, msgId, fromPeer, author) {
  if (!contactNexoId || !msgId) return false;
  var cid = _normId(contactNexoId);
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = idxDe(messages, msgId, fromPeer ? author || cid : ''); // SEG-M5b: el de quien lo pide
    if (idx < 0) {
      if (!fromPeer) return false;
      await vaultEarlyReady();
      return vaultEarlyQueue(cid, msgId, 'del', null, author || '') ? 'queued' : false;
    }
    var m = messages[idx];
    if (fromPeer && (m._own || m.deleted)) return false;
    if (fromPeer && _GID_RE.test(cid) && (!author || _normId(m.senderNexoId) !== _normId(author))) { if (author) { await vaultEarlyReady(); vaultEarlyQueue(cid, msgId, 'del', null, author); } return 'author'; } msgId = m.msgId || msgId; // SEG-M5b: el suyo con ese id puede no haber llegado
    messages[idx] = Object.assign({}, m, { deleted: true, content: '', attachmentType: null, attachmentPayload: null,
      attachmentRef: null, attachmentMeta: null, hdRef: null, hdStatus: null });
    _persistMessages(cid, messages);
    _deleteMessageFiles(m, msgId); if (m._own) miosQuita(cid, msgId); // F-24
    return true;
  });
}

// #94 «ver una vez»: tras abrir un medio de una sola vista, se borra de verdad (blob del disco incluido) y queda
// marcado onceSeen para que la burbuja muestre «Abierta». No se puede volver a abrir. Se conserva el mensaje (no es
// "eliminado"): solo pierde el contenido del medio.
export async function vaultConsumeOnceMessage(contactNexoId, msgId) {
  if (!contactNexoId || !msgId) return false;
  var cid = _normId(contactNexoId);
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = messages.findIndex(function(m) { return (m.msgId || m.messageId) === msgId; });
    if (idx < 0) return false;
    var m = messages[idx];
    if (m.onceSeen) return true;
    var meta = Object.assign({}, m.attachmentMeta || {}, { once: true, onceSeen: true });
    // 3163: tampoco queda la miniatura (un fotograma del vídeo) ni el puntero del buzón de archivos (con su llave se podría volver a bajar)
    delete meta.thumb; delete meta.blobPtr;
    // Borrar también content/text: el content de un adjunto puede llevar el payload como JSON y lo resucitaría al
    // reabrir el chat. Se conservan attachmentType y attachmentMeta.once para que la burbuja muestre «Abierta».
    messages[idx] = Object.assign({}, m, { onceSeen: true, content: '', text: '', attachmentPayload: null, attachmentRef: null, hdRef: null, hdStatus: null, attachmentMeta: meta });
    _persistMessages(cid, messages);
    _deleteMessageFiles(m, msgId);
    return true;
  });
}

// Ronda 2782: editar un mensaje de texto ya enviado/recibido. Cambia el contenido y lo marca "editado".
// 3175: fromPeer = edición recibida del contacto: solo un texto SUYO; si aún no llegó, se guarda a la espera ('queued')
// 3195 (dueño 17-11: «al pulsar un mensaje enviado agrega la posibilidad de editarlo»): opts = { fromPeer, author, ts } (un true
// suelto sigue valiendo fromPeer). author = quien la manda: en un GRUPO tiene que ser quien escribió el mensaje ('author' si no: un
// intento de suplantación, no se aplica). ts = hora de la edición en el teléfono que la manda: gana la más nueva ('stale' = esta es
// igual o más vieja que la que ya tiene: repetida o desordenada). Una respuesta conserva su cita (_editedContent).
var _GID_RE = /^gr[0-9a-z]{8}$/;
export async function vaultEditMessage(contactNexoId, msgId, newText, opts) {
  if (!contactNexoId || !msgId || typeof newText !== 'string') return false;
  var o = (opts && typeof opts === 'object') ? opts : { fromPeer: !!opts };
  var ts = (typeof o.ts === 'number' && isFinite(o.ts) && o.ts > 0) ? o.ts : 0;
  var cid = _normId(contactNexoId), author = o.author ? _normId(o.author) : '';
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = idxDe(messages, msgId, o.fromPeer ? author || cid : ''); // SEG-M5b
    if (idx < 0) {
      if (!o.fromPeer) return false;
      await vaultEarlyReady();
      return vaultEarlyQueue(cid, msgId, 'edit', newText, author || cid, ts) ? 'queued' : false;
    }
    var m = messages[idx];
    if (o.fromPeer && m._own) return false; // solo los suyos
    if (o.fromPeer && author && _GID_RE.test(cid) && _normId(m.senderNexoId) !== author) return 'author'; // (en 1-a-1 el chat ya es el suyo)
    if (m.deleted || m.attachmentType || _editableText(m.content || m.text || '') == null) return false; // solo texto; ni borrados ni adjuntos
    if (m.editTs && (!ts || ts <= m.editTs)) return 'stale';
    var c = _editedContent(m.content || '', newText);
    var upd = { content: c, text: c, edited: true };
    if (ts) upd.editTs = ts;
    messages[idx] = sinFirmaSiEditado(Object.assign({}, m, upd)); // SEG-F
    _persistMessages(cid, messages);
    return true;
  });
}

// Ronda 2783: reaccionar a un mensaje con un emoji. reactions = { NEXO ID de quien reacciona: emoji }; emoji '' lo quita.
// 3175: fromPeer = reacción recibida del contacto: si el mensaje aún no llegó, se guarda a la espera ('queued'). F-23b: ts = hora en el teléfono de quien reacciona (reactTs, también al quitarla): una más vieja no cambia nada ('stale'); sin hora no pisa a una con hora
export async function vaultReactMessage(contactNexoId, msgId, reactorNexoId, emoji, fromPeer, ts) {
  if (!contactNexoId || !msgId || !reactorNexoId) return false;
  var cid = _normId(contactNexoId);
  var who = _normId(reactorNexoId);
  var e = (typeof emoji === 'string') ? emoji.slice(0, 8) : '';
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = messages.findIndex(function(m) { return (m.msgId || m.messageId) === msgId; });
    if (idx < 0) {
      if (!fromPeer) return false;
      await vaultEarlyReady();
      return vaultEarlyQueue(cid, msgId, 'react', e, who, ts) ? 'queued' : false;
    }
    var m = messages[idx];
    if (m.deleted) return false;
    var reactTs = Object.assign({}, m.reactTs), reactions = Object.assign({}, m.reactions || {});
    if (fromPeer && reactTs[who] && (!ts || ts <= reactTs[who])) return 'stale'; if (ts) reactTs[who] = ts; if (e) reactions[who] = e; else delete reactions[who];
    messages[idx] = Object.assign({}, m, { reactions: reactions, reactTs: reactTs });
    _persistMessages(cid, messages);
    return true;
  });
}

// v2.3.3: el vídeo HD sustituye al adjunto (previa) de un mensaje ya recibido. Devuelve true, false (no está) o 'onceSeen' (3163)
export async function vaultReplaceAttachment(contactNexoId, msgId, payload, metaPatch) {
  if (!contactNexoId || !msgId || !payload) return false;
  var cid = _normId(contactNexoId);
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = messages.findIndex(function(m) { return m.msgId === msgId; });
    if (idx < 0) return false;
    // 3163: un «ver una vez» ya abierto no revive: el HD que llega después se tira sin guardarlo
    if (messages[idx].onceSeen) return 'onceSeen'; if (messages[idx].attQuitado) return 'quitado'; // D-13
    // 3175: tampoco uno que el otro eliminó para todos (antes o después de llegar): el HD que llega tarde se tira
    if (messages[idx].deleted && !messages[idx]._own) return 'deleted';
    var m = Object.assign({}, messages[idx], { attVisto: null, attCambio: Date.now() }); // D-13: este archivo aún no lo vio nadie
    var ref = m.attachmentRef || _attFileName(idArchivo(m, msgId));
    attNota(cid, ref, vaultSaveFile(ref, payload));
    m.attachmentRef = ref;
    m.attachmentPayload = null;
    m.attachmentMeta = Object.assign({}, m.attachmentMeta || {}, metaPatch || {});
    messages[idx] = m;
    _persistMessages(cid, messages);
    return true;
  });
}

// 3173: ids borrados a propósito (copias ocultas que se borran al entregarse: foto de perfil, estados, perfil, copias de grupo). El
// «enviado»/«entregado» que llega después ya no los busca en TODOS los chats (cada búsqueda cargaba el historial de cada contacto
// del disco y, con más de 20, vaciaba la caché de historiales; ver _unsaved)
var _gone = new Set();
export function _noteGone(id) { _gone.add(id); if (_gone.size > 500) _gone.delete(_gone.values().next().value); }
var _STATUS_RANK = { failed: 0, pending: 1, queued: 2, sending: 3, sent: 4, delivered: 5, read: 6 };
function _statusRank(s) { return _STATUS_RANK[s] || 0; }
// opts.onlyFrom: lista de estados desde los que se permite el cambio (3247: el «enviado» de respaldo no pisa un fallido)
export async function vaultUpdateMessageStatus(contactNexoId, msgId, status, opts) {
  if (!msgId || !status) return false;
  var onlyFrom = opts && Array.isArray(opts.onlyFrom) ? opts.onlyFrom : null;
  var tried = Object.create(null);
  async function updateInContact(cid) {
    if (!cid) return false;
    cid = _normId(cid);
    if (!cid || tried[cid]) return false;
    tried[cid] = true;
    return _withMsgLock(cid, async function() {
      var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
      var idx = messages.findIndex(function(m) {
        return (m.msgId || m.messageId || m.id) === msgId;
      });
      if (idx < 0) return false;
      if (onlyFrom && onlyFrom.indexOf(messages[idx].status) < 0) return true;
      // FIX v2.2.3: no degradar (p.ej. 'sent' tardío pisando 'delivered'/'read')
      // (a) 15-12: opts.bajar = vuelta EXPLÍCITA a ⏳ desde 'sending'/'failed' (retroceso de un archivo grande; nunca desde ✓/✓✓)
      var _bajar = !!(opts && opts.bajar && status === 'pending' && (messages[idx].status === 'sending' || messages[idx].status === 'failed'));
      if (!_bajar && _statusRank(status) < _statusRank(messages[idx].status) && !(status === 'failed' && _statusRank(messages[idx].status) < 5)) return true;
      var _prevSt = messages[idx].status;
      messages[idx] = Object.assign({}, messages[idx], { status: status });
      _usageNote('status', cid, messages[idx], _prevSt);
      _persistMessages(cid, messages);
      return true;
    });
  }
  if (await updateInContact(contactNexoId)) return true;
  if (_gone.has(msgId)) return false; // 3173: se borró a propósito: no está en ningún chat
  var contacts = Array.isArray(_vaultContacts) ? _vaultContacts : [];
  for (var i = 0; i < contacts.length; i++) {
    var cid = _getContactIdentity(contacts[i]);
    if (await updateInContact(cid)) return true;
  }
  return false;
}
// 3038: cambiar campos de un mensaje (sin tocar su estado), p. ej. quitar la marca «adjunto ilegible» al reintentar a mano
export async function vaultPatchMessage(contactNexoId, msgId, patch) {
  var cid = _normId(contactNexoId);
  if (!cid || !msgId || !patch) return false;
  return _withMsgLock(cid, async function() {
    var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
    var idx = messages.findIndex(function(m) { return (m.msgId || m.messageId || m.id) === msgId; });
    if (idx < 0) return false;
    messages[idx] = Object.assign({}, messages[idx], typeof patch === 'function' ? patch(messages[idx]) : patch);
    _persistMessages(cid, messages);
    return true;
  });
}
export async function vaultGetPendingMessages(contactNexoId) {
  if (!contactNexoId) return [];
  var cid = _normId(contactNexoId);
  var messages = _msgCache.has(cid) ? _msgCache.get(cid).slice() : (await vaultLoadMessages(cid));
  var pending = messages.filter(function(m) {
    if (m._own !== true || !(m.status === 'pending' || m.status === 'failed')) return false;
    if (m.attMissing === true) return false; // 3038: adjunto que no se pudo leer del teléfono: solo se reintenta a mano
    if (vencido(m) || ocultoEspera(m, cid)) return false; // F-11c/F-80b: pasó su plazo (texto 3 días, archivo 24 h): solo con «Intentar ya»; F-22: oculto en espera
    // 3033: copia oculta vieja de un estado (ver estados.staleStatusCopy): no se reenvía
    return !(m.hidden === true && typeof window !== 'undefined' && typeof window.NEXO_staleStatusCopy === 'function' && window.NEXO_staleStatusCopy(m, cid));
  });
  pending.sort(function(a, b) {
    var tsA = a.timestamp || 0, tsB = b.timestamp || 0;
    if (tsA !== tsB) return tsA - tsB;
    var seqA = (typeof a.seq === 'number') ? a.seq : 0;
    var seqB = (typeof b.seq === 'number') ? b.seq : 0;
    return seqA - seqB;
  });
  return pending;
}

// S1 — SINCRONÍA DE CHATS POR TRAMOS (dueño 27-11/01-12, docs/PLAN_CAPACIDAD_27-11.md §0; ble_sync.js):
// (1) marcas de «eliminar para mí» (y de los temporales que caducan): un id borrado a propósito cuenta como «lo tengo» al comparar
//     los dos lados; si no, el otro lo vería faltar y lo volvería a mandar. Solo ids de mensajes de chat (msg…<13 cifras>), 1000 por chat.
// (2) lo que la sincronía pidió entra con la hora de quien lo escribió (ble_sync.syncPlaceIncoming): en su lugar, no al final.
export var TOMB_FILE = 'nexo_sync_tombs.json', TOMB_MAX = 1000, SYNC_ID_RE = /^(?:msg_?|gm)(\d{13})/; // S3 (07-12): también los de grupo (gm…)
// A2 (07-12, mismo patrón): ANTES, si el archivo de marcas no se podía LEER se empezaba de cero ({}) y la siguiente marca lo guardaba
// encima (las anteriores se perdían y la sincronía devolvía lo borrado). Ahora: lectura que falla = null; lo marcado entretanto queda
// aparte (_tombsTmp) y se une al poder leerlo. Un archivo que no es JSON sí se rehace (está perdido).
var _tombs = null, _tombsP = null, _tombsTmp = {};
export function _tombPut(t, cid, id) {
  var l = t[cid] || (t[cid] = []);
  if (l.indexOf(id) >= 0) return false;
  l.push(id); if (l.length > TOMB_MAX) l.splice(0, l.length - TOMB_MAX);
  return true;
}
export function _tombsLoad() {
  if (_tombs) return Promise.resolve(_tombs);
  if (!_tombsP) {
    var plugin = _nativePlugin();
    _tombsP = (plugin ? _safeNativeCall(plugin, 'loadFromFile', { filename: TOMB_FILE }) : Promise.resolve(null)).then(function(r) {
      var o = {}; try { o = (r && r.exists && r.content) ? JSON.parse(r.content) : {}; } catch (e) { o = {}; }
      _tombs = (o && typeof o === 'object') ? o : {};
      var tmp = _tombsTmp, n = 0; _tombsTmp = {};
      Object.keys(tmp).forEach(function(cid) { tmp[cid].forEach(function(id) { if (_tombPut(_tombs, cid, id)) n++; }); });
      if (n) vaultSaveFile(TOMB_FILE, JSON.stringify(_tombs));
      return _tombs;
    }, function(e) { _tombsP = null; console.warn('[VaultManager] marcas de sincronía sin leer (' + ((e && e.message) || e) + '): no se pisan'); return null; });
  }
  return _tombsP;
}
function _tombAdd(cid, id, m) {
  if (!SYNC_ID_RE.test(String(id || ''))) return;
  // S3 (seguridad, 07-12): en un grupo la marca lleva también el autor («~» = yo), porque solo se compara lo que escribió cada uno de
  // los dos que sincronizan (group_sync.groupItems); sin autor no se sabría en qué comparación cuenta.
  if (/^gr/.test(cid)) id = id + '|' + ((m && m._own) ? '~' : String((m && m.senderNexoId) || '').toLowerCase().trim());
  _tombsLoad().then(function(t) {
    if (!t) { _tombPut(_tombsTmp, cid, id); setTimeout(function() { _tombsLoad(); }, 1000); return; } // (solo en memoria hasta poder leerlo)
    if (_tombPut(t, cid, id)) vaultSaveFile(TOMB_FILE, JSON.stringify(t));
  });
}
export function vaultBorradoPorMi(cid, id, autor) { var de = _normId(autor || ''); cid = _normId(cid); return ((_tombs && _tombs[cid]) || []).concat(_tombsTmp[cid] || []).some(function(x) { return x === id || (x.indexOf(id + '|') === 0 && (!de || x === id + '|' + de || x === id + '|')); }); }
export function vaultSyncTombs(contactNexoId) {
  var cid = _normId(contactNexoId);
  return _tombsLoad().then(function(t) { return ((t && t[cid]) || []).concat(_tombsTmp[cid] || []); });
}
// Para las otras piezas de vault_manager.js
export { _flushPendingWrites, _pendingAttachments };
