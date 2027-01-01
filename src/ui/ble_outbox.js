/**
 * 3268 (PRIORIDAD 1 del dueño, «Bluetooth entero en el servicio nativo», FASE 3; COLA 29): BANDEJA DE SALIDA nativa — lado de la app.
 *
 * Lo que fallaba (diagnósticos «pendiente_viejo» del 20 y 21-11): un texto que se quedó ⏳ porque en ese momento no había camino no
 * salía hasta que el usuario volvía a ABRIR NEXO: reenviar era cosa de esta página, y Android la duerme a los pocos segundos de
 * bloquear el teléfono, o la cierra. El servicio nativo sigue vivo y con internet (NetBg.kt), pero no sabía qué había pendiente.
 *
 * Ahora, cada vez que la app se oculta (y cuando un texto se queda sin camino), se le entrega al nativo la lista ENTERA de los textos
 * que aún no salieron, ya cifrados de punta a punta y en el MISMO sobre que el envío normal (_chatEnv): él los sube al buzón de los
 * relés en cuanto hay uno abierto e insiste hasta la ✓✓ (NetOutbox.kt). El nativo no ve el contenido ni tiene las claves del mensaje.
 * Al volver, la app sigue como siempre (un repetido no hace daño: el que recibe descarta por msgId y vuelve a confirmar).
 *
 * Entra: texto propio visible (y la copia por miembro de un texto de grupo, F-66), ⏳ pendiente o a medio enviar, de un contacto con el que hay internet (clave de pareja). No entra (lo
 * sigue mandando la app): llamadas, acciones ocultas y textos de más de OUT_TXT_MAX caracteres.
 *
 * 3281 (dueño 21-11: una foto de 201 KB estuvo 4,5 h ⏳ con internet en el servicio y llegó en 44 s al reabrir NEXO): también las FOTOS,
 * notas de voz y archivos PEQUEÑOS (hasta 1 MB). Se preparan como para el buzón de archivos (blob_mailbox.js): el archivo cifrado UNA
 * vez, partido en trozos de 40 KB y cada trozo ya firmado como evento del relé; más el aviso para el contacto (el puntero, cifrado de
 * punta a punta como un texto). El nativo sube los trozos tal cual y, con TODOS guardados, deja salir el aviso. El puntero no dice
 * qué relé tiene cada trozo (aún no se sabe): el que recibe los pide a los relés del puntero y a los que tenga abiertos (fetchBlob).
 * Lo más grande, los vídeos HD y lo que va por Jump lo sigue mandando la app.
 */
import { e2eAnyEncrypted, e2eSealText } from '../vault/e2e_proto.js';
import { e2eAvailable } from '../vault/e2e_crypto.js';
import { _netHeld, BLE_STATES, _hasNativeMethod, _normId, _safeNativeCall } from './ble_helpers.js';
import { ridKey, ridEpochSeconds } from './ble_rid.js';
import { _hydrateAttachments } from './ble_helpers.js';
import { _showToast } from './ble_helpers.js';
import { t } from './i18n.js';
import { isBlocked, puedeSalir } from './bloqueo.js';
import { vencido } from '../core/late_ts.js'; // F-GRANDE
import { outboxLargo, outboxBtPut } from './ble_outbox_bt.js'; // F-70
import { PTR_ONE_MAX } from './ble_ack_shared.js';
import { esperaOutbox } from '../core/ruta/calendario.js';
import { MAILBOX_MAX_BYTES, stagePrepare, stageDone, enPuntero, stageAbsorb, stageForget, encryptBlob, splitChunks, _sha256Hex, _b64ToBytes, _bytesToB64, _b64Bytes, blobMailboxEligible, saveBlobOut, CHUNK_RAW_BYTES, BLOB_TTL_SEC } from '../net/blob_mailbox.js';

var OUT_MAX = 100;          // como NetOutbox.MAX_ITEMS
var OUT_TXT_MAX = 12000;    // caracteres del texto: ya cifrado y en su sobre entra de sobra en un evento de relé (NetOutbox.MAX_P)
var OUT_P_MAX = 40000;      // NetOutbox.MAX_P
var OUT_SOON_MS = 400;
var OUT_T0 = Date.now(); // F-GRANDE: arranque de esta sesión: el aviso «Es grande» solo sale por lo escrito después (al mandarlo), nunca al abrir la app
var OUT_FILE_MAX_BYTES = MAILBOX_MAX_BYTES; // F-36: archivo que el nativo puede terminar de subir (5 MB, el tope del buzón por relés: NetOutbox.MAX_CHUNKS_BIG)
var OUT_SMALL_MAX_BYTES = 1024 * 1024; // 3281: hasta aquí los trozos van juntos con la lista (NetOutbox.MAX_CHUNKS); por encima, por tandas (_outboxStageBig)
var OUT_BIG_MAX = 2, OUT_BIG_BATCH = 8;   // F-36: grandes a la vez (BigSpool.MAX_BIG) y trozos por tanda (~450 KB por el puente)
var OUT_PTR_BIG = 16000;                  // el aviso de un archivo de 5 MB (129 trozos): cifrado y en su sobre cabe en un evento (NetOutbox.MAX_P)
var OUT_FILES_MAX = 4;                // a la vez en la bandeja (NetOutbox.MAX_FILE_ITEMS)
var OUT_NEAR_MAX = 200;              // F-BTSINRED-c: contactos que el teléfono busca por Bluetooth sin internet (NetOutbox.MAX_NEAR)
var OUT_SEEK_MS = 24 * 3600000;       // esperas eternas: a quién pedir al nativo que busque (seek): algo suyo sin ✓✓ de hace menos de un día
var OUT_PTR_RELAYS = 5;               // relés que nombra el puntero (el que recibe los abre a demanda: pocos y los más probables)

// F-66 (22-12): la copia para UN miembro de un mensaje de grupo va oculta en su chat (groups.sendText) y no salía hasta volver a abrir la app.
// Devuelve el id del grupo si es la copia de un MENSAJE; '' si es otra cosa oculta: lo interno del grupo (gs, q), una acción o una llamada
// (eso lo sigue mandando la app: el nativo del otro avisaría «mensaje nuevo» de algo que no lo es).
export function outboxGrpOf(m) {
  if (!m || !/^gm[0-9a-z]+_[0-9a-z]{8}$/.test(String(m.msgId || m.messageId || m.id || ''))) return '';
  try {
    var o = JSON.parse(m.content || ''), w = null;
    if (o.type !== 'nexo_grp' || typeof o.g !== 'string' || typeof o.c !== 'string' || !o.c || o.q) return '';
    if (o.c.charAt(0) === '{') { try { w = JSON.parse(o.c); } catch (e2) {} }
    return w && (/^nexo_(act|call|gcall)$/.test(w.type) || (w.gs === 1 && !w.t) || w.gj === 1) ? '' : o.g;
  } catch (e) { return ''; }
}

// ¿Este mensaje guardado es un texto que puede ir a la bandeja? (pura: bandeja.js, bandejagrupo.js)
export function outboxFits(m) {
  if (!m || m._own !== true || (m.hidden === true && !outboxGrpOf(m))) return false;
  if (m.status !== 'pending' && m.status !== 'sending') return false;
  if (m.attachmentType || m.attachmentRef || m.attachmentPayload || m._bigx) return false;
  var txt = m.content || m.text || '';
  if (typeof txt !== 'string' || !txt || txt.length > OUT_TXT_MAX) return false;
  if (txt.charAt(0) === '{') { try { var o = JSON.parse(txt); if (o && (o.type === 'attachment' || o.type === 'nexo_call' || o.type === 'nexo_gcall')) return false; } catch (e) {} }
  return true;
}

// F11 m1: un solo predicado de «no cabe»: bytes ya decodificados (o el tamaño declarado) por encima del tope del nativo (el 4/3 de outboxFileFits es solo filtro previo)
export function outboxFileOver(bytes) { return Number(bytes) > OUT_FILE_MAX_BYTES; }

// F11 (dueño 16-12 «OK»): ¿este mensaje propio pendiente es demasiado grande para la bandeja (texto > OUT_TXT_MAX o adjunto > OUT_FILE_MAX_BYTES)?
// Entonces NO saldrá con la app cerrada: saldrá cuando abra NEXO (pura, para la prueba).
export function outboxTooBig(m) {
  if (!m || m._own !== true || m.hidden === true) return false;
  if (m.status !== 'pending' && m.status !== 'sending') return false;
  var t0 = m.attachmentType, mm = m.attachmentMeta || {};
  if (t0 === 'image' || t0 === 'audio' || t0 === 'file' || t0 === 'video') {
    var size = (typeof m.attachmentPayload === 'string' && m.attachmentPayload.length) ? _b64Bytes(m.attachmentPayload) : (Number(mm.size) || 0);
    return outboxFileOver(size);
  }
  if (m.attachmentRef || m.attachmentPayload || m._bigx) return false;
  var txt = m.content || m.text || '';
  if (typeof txt !== 'string' || txt.charAt(0) === '{') return false;
  return txt.length > OUT_TXT_MAX;
}

// 3281: ¿este mensaje guardado es un adjunto pequeño que puede ir a la bandeja? (pura: bandejafoto.js). El tamaño de verdad se mira
// al cargarlo del disco; aquí se descarta lo que seguro no entra sin leer nada.
export function outboxFileFits(m) {
  if (!m || m._own !== true || m.hidden === true || m._bigx) return false;
  if (m.status !== 'pending' && m.status !== 'sending') return false;
  var t = m.attachmentType, mm = m.attachmentMeta || {};
  if (t !== 'image' && t !== 'audio' && t !== 'file' && t !== 'video') return false;
  if (!(m.attachmentPayload || m.attachmentRef) || mm.big || mm.dst || mm.fwd) return false;
  var size = (typeof m.attachmentPayload === 'string' && m.attachmentPayload.length) ? _b64Bytes(m.attachmentPayload) : (Number(mm.size) || 0);
  return size <= OUT_FILE_MAX_BYTES * 4 / 3 + 8; // sin tamaño declarado (0) se mira al cargar
}

function _outSize(m) { return (typeof m.attachmentPayload === 'string' && m.attachmentPayload.length) ? _b64Bytes(m.attachmentPayload) : (Number((m.attachmentMeta || {}).size) || 0); }

export const BLE_OUTBOX_METHODS = {
  // Se engancha una vez (ble_startup): al ocultarse la app, la bandeja al día; cuando un mensaje sale o se confirma, fuera de ella
  _outboxInit() {
    var self = this;
    if (self._outboxOn) return;
    self._outboxOn = true;
    try {
      if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', function() {
        if (document.visibilityState === 'hidden') self._outboxSync('la app se oculta');
        else self._outboxUnir(); // fase 1b: lo que el nativo subió con la app oculta entra en el calendario (no se vuelve a subir)
      });
      // Al arrancar: lo que el nativo guardó de la sesión anterior (la app pudo morir con mensajes en la bandeja). Se miran esos chats y
      // la lista se rehace con lo que SIGUE pendiente (lo entregado, borrado o fallido sale de la bandeja).
      setTimeout(function() { self._outboxAdopt(); }, 8000);
      // SEG-K (22-12, #79): su clave cambió (la acepté, o por una recuperación): lo que el teléfono tenía ya cifrado para la de antes no lo
      // podía abrir. Fuera esas copias y se preparan otra vez con la clave de ahora
      window.addEventListener('nexo:e2e:key', function(e) {
        var d = e && e.detail;
        if (d && d.nexoId && (d.accepted || d.vetoed)) self._outboxRekey(d.nexoId);
      });
      window.addEventListener('nexo:ble:ackStatus', function(e) {
        var d = e && e.detail;
        if (d && d.msgId && (d.status === 'sent' || d.status === 'delivered' || d.status === 'read')) self._outboxDrop(d.msgId);
        if (d && (d.status === 'delivered' || d.status === 'read') && self._outboxSeekSig) self._outboxSoon('entregado: ¿sigue habiendo a quién buscar?'); // esperas eternas
        else if (d && d.msgId && d.status === 'pending') self._outboxSoon('un mensaje quedó pendiente'); // también con la app ya oculta
      });
    } catch (e) {}
  },

  // Fase 1b (29-11, contrato A.7.3): al volver la app, lo que la bandeja nativa ya dejó en un relé (con su hora) se une al calendario de
  // internet como GUARDADO: la app no lo sube otra vez (antes: «un repetido no hace daño», pero era otro sobre para el límite del relé)
  _outboxUnir() {
    var self = this, pl = self.nativePlugin;
    if (!pl || !_hasNativeMethod(pl, 'netOutboxList') || !self.net || typeof self.net.calNativo !== 'function') return Promise.resolve(0);
    return _safeNativeCall(pl, 'netOutboxList', {}).then(function(r) {
      // F-36: lo que el teléfono avanzó de un archivo grande: la app sigue con lo que falta
      ((r && r.items) || []).forEach(function(x) { var l = x && x.ui && self.ackSystem && self.ackSystem._blobRecord(x.id); if (l && l.natPtr) stageAbsorb(x.id, l.natPtr, x.ui); });
      var list = (r && Array.isArray(r.items)) ? r.items.filter(function(x) { return x && x.ok && x.okAt > 0; }) : [];
      return list.length ? self.net.calNativo(list) : 0;
    }).catch(function() { return 0; });
  },

  _outboxRekey(nexoId) {
    var self = this, pl = self.nativePlugin, nx = _normId(nexoId), ids = [];
    self._outboxGen = (self._outboxGen || 0) + 1; // lo que se esté armando o entregando ahora con la clave de antes ya no vale
    if (self._outboxPk) self._outboxPk.forEach(function(v, k) { if (v && v.nx === nx) ids.push(k); });
    if (self._outboxBtOk) self._outboxBtOk.forEach(function(v, k) { if (v === nx && ids.indexOf(k) < 0) ids.push(k); }); // F-70: entregado y aún sin estar en la lista
    // (tras reabrir la app no hay copias en memoria, pero el teléfono puede tener las suyas)
    var lista = pl && _hasNativeMethod(pl, 'netOutboxList') ? _safeNativeCall(pl, 'netOutboxList', {}).then(function(r) {
      ((r && r.items) || []).forEach(function(x) { if (x && _normId(x.nx) === nx && ids.indexOf(x.id) < 0) ids.push(x.id); });
    }).catch(function() {}) : Promise.resolve();
    ids.forEach(function(id) { if (self._outboxPk) self._outboxPk.delete(id); });
    return lista.then(function() {
      if (!ids.length) return 0;
      ids.forEach(function(id) { self._outboxDrop(id, true); });
      console.log('[NET] Bandeja de salida: ' + ids.length + ' mensaje(s) para ' + nx + ' se cifran otra vez con su clave de ahora'); // i18n-ok: registro
      self._outboxNote(nx);
      return ids.length;
    });
  },

  _outboxAdopt() {
    var self = this, pl = self.nativePlugin;
    if (!pl || !_hasNativeMethod(pl, 'netOutboxList')) return Promise.resolve(0);
    return _safeNativeCall(pl, 'netOutboxList', {}).then(function(r) {
      var list = (r && Array.isArray(r.items)) ? r.items : [];
      if (!list.length) return 0;
      try { if (self.net && typeof self.net.calNativo === 'function') self.net.calNativo(list.filter(function(x) { return x && x.ok && x.okAt > 0; })); } catch (e) {} // fase 1b
      var nxs = self._outboxNx || (self._outboxNx = new Set());
      list.forEach(function(x) { if (x && x.nx) nxs.add(_normId(x.nx)); });
      if (!self._outboxSig) self._outboxSig = list.map(function(x) { return x.id; }).join(',');
      console.log('[NET] Bandeja de salida: el teléfono tenía ' + list.length + ' mensaje(s) a su cargo de antes: se revisa cuáles siguen pendientes'); // i18n-ok: registro
      return self._outboxSync('al arrancar');
    }).catch(function() { return 0; });
  },

  // Ese contacto tiene textos pendientes sin camino (ble_messages: «sin enlace ni ruta»): que la bandeja los tome
  _outboxNote(nexoId) {
    var nx = _normId(nexoId);
    if (!nx) return;
    (this._outboxNx || (this._outboxNx = new Set())).add(nx);
    this._outboxSoon('pendientes sin camino');
  },

  // F-36: se manda un archivo a ese contacto: su chat cuenta para la bandeja aunque sea lo primero de esta sesión (recién abierta y sin
  // internet no se miraba y se quedaba ⏳); si pasa de 1 MB, sus trozos van ya al teléfono (al ocultarse no daría tiempo)
  _outboxFile(nexoId, dataB64) {
    var nx = _normId(nexoId);
    if (!nx) return;
    if (_b64Bytes(dataB64) > OUT_SMALL_MAX_BYTES) this._outboxNote(nx);
    else (this._outboxNx || (this._outboxNx = new Set())).add(nx);
  },

  // Varias peticiones seguidas = una puesta al día
  _outboxSoon(why) {
    var self = this;
    if (self._outboxT) return;
    self._outboxT = setTimeout(function() { self._outboxT = null; self._outboxSync(why); }, OUT_SOON_MS);
  },

  // El paquete de un texto para la bandeja: cifrado de punta a punta y en el sobre de siempre. Cada mensaje se cifra UNA vez (se guarda
  // en memoria mientras siga pendiente). enc = ya viene cifrado (un envío en curso); si no, se cifra aquí.
  _outboxItem(nx, id, txt, seq, ts, enc) {
    var self = this, ack = self.ackSystem, gen = self._outboxGen || 0;
    var cache = self._outboxPk || (self._outboxPk = new Map());
    if (cache.has(id)) return Promise.resolve(cache.get(id));
    if (!ack || !e2eAvailable()) return Promise.resolve(null);
    var sealed = enc ? Promise.resolve(enc)
      : e2eAnyEncrypted(txt) ? Promise.resolve(txt)
        : ack._ensurePeerKey('net:' + nx, null, nx).then(function(t) { return e2eSealText(t, txt, ack._outAd(t, id)); });
    return sealed.then(function(c) {
      var env = self._chatEnv(c, id, (typeof seq === 'number') ? seq : self.getNextSeq(), null);
      env.dn = nx; // a quién va (como _sendMessageNative: el que lo recibe lo ignora si no es él)
      return self._ponSellos(env, id, nx).then(function(e) { return e.sl && !e.s2 ? null : e; }); // 2A: sello de pareja; a medias no se guarda: otra vuelta
    }).then(function(env) {
      if (!env) return null;
      var p = JSON.stringify(env);
      if (p.length > OUT_P_MAX) return { skip: true }; // no cabe: lo manda la app
      var peer = self.net && self.net.peers && self.net.peers.get(nx);
      var mf = ''; try { mf = (!self.miembroDe(nx) && self.net && typeof self.net._myWakeFor === 'function' && self.net._myWakeFor(nx)) || ''; } catch (eM) {}
      var it = { id: id, nx: nx, p: p, at: Number(ts) || Date.now(), wk: (peer && peer.fcmToken) || '', mf: mf.indexOf('s2.') === 0 ? mf : '' }; // SEG-1: mi boleto para él
      if (gen !== (self._outboxGen || 0)) return null; // SEG-K: su clave cambió mientras se cifraba: otra vuelta
      cache.set(id, it);
      return it;
    }).catch(function() { return null; });
  },

  // 3281: el archivo cifrado y partido en trozos ya firmados (sin subir nada) y su puntero. Es stageBlob (blob_mailbox.js) hasta justo
  // antes de publicar: mismo cifrado (una clave y un nonce al azar por archivo, cifrar TODO y después partir) y mismos eventos.
  _outboxStage(dataB64) {
    var self = this, net = self.net, bytes = _b64ToBytes(dataB64);
    return encryptBlob(bytes).then(function(enc) {
      return _sha256Hex(enc.ct).then(function(hash) {
        var pieces = splitChunks(enc.ct, CHUNK_RAW_BYTES), sk = net.randomKey();
        var exp = Math.floor(Date.now() / 1000) + BLOB_TTL_SEC, evs = [], chunks = [];
        pieces.forEach(function(pc, i) { var ev = net.blobEvent(sk, _bytesToB64(pc), exp); evs.push(JSON.stringify(ev)); chunks.push({ i: i, n: pc.length, id: ev.id }); });
        var relays = self._outboxRelays();
        if (!relays.length) throw new Error('sin relés');
        var ptr = { v: 1, kind: 'file-pointer', alg: 'AES-256-GCM', k: _bytesToB64(enc.k), nonce: _bytesToB64(enc.nonce), hash: hash,
          size: enc.ct.length, raw: bytes.length, chunk: CHUNK_RAW_BYTES, chunks: chunks, relays: relays, expires: exp };
        return { ptr: ptr, evs: evs, rec: { sk: _bytesToB64(sk), ids: chunks.map(function(c) { return c.id; }), relays: relays, expires: exp } };
      });
    });
  },

  // F-36: un archivo de más de 1 MB: los MISMOS trozos que sube la app (stagePrepare, un solo cifrado) pasan al disco del teléfono por tandas,
  // ya al empezar el envío: al ocultarse no daría tiempo (Android congela la página a los pocos segundos).
  _outboxStageBig(id, dataB64, vivo) {
    var self = this, net = self.net, pl = self.nativePlugin;
    if (!_hasNativeMethod(pl, 'netOutboxPut') || (self._outboxNoBig && self._outboxNoBig.has(id))) return Promise.reject(new Error('sin archivos grandes'));
    return stagePrepare(net, dataB64, id).then(function(h) {
      var st = h.st, chunks = [];
      var tanda = function(i) {
        if (!vivo()) throw new Error('retirado');
        if (i >= h.n) return Promise.resolve();
        var evs = [], w = Promise.resolve();
        for (var j = i; j < Math.min(i + OUT_BIG_BATCH, h.n); j++) (function(k) {
          w = w.then(function() { return h.event(k); }).then(function(ev) { evs.push(JSON.stringify(ev)); chunks.push({ i: k, n: st.pieces[k].length, id: ev.id }); });
        })(j);
        return w.then(function() { return _safeNativeCall(pl, 'netOutboxPut', { id: id, i: i, n: h.n, ev: evs }); }).then(function(r) {
          if (!r || !r.ok) throw new Error('el teléfono no lo guardó');
          return tanda(i + OUT_BIG_BATCH);
        });
      };
      return tanda(0).then(function() {
        var relays = self._outboxRelays(), ids = chunks.map(function(c) { return c.id; });
        if (!relays.length) throw new Error('sin relés');
        var ptr = { v: 1, kind: 'file-pointer', alg: 'AES-256-GCM', k: _bytesToB64(st.enc.k), nonce: _bytesToB64(st.enc.nonce), hash: st.hash,
          size: st.size, raw: _b64Bytes(dataB64), chunk: CHUNK_RAW_BYTES, chunks: chunks, relays: relays, expires: st.exp };
        console.log('[NET] Bandeja de salida: ' + id + ': sus ' + h.n + ' trozos ya están en el teléfono: sale aunque NEXO se cierre'); // i18n-ok: registro
        return { ptr: ptr, ids: ids, rec: { sk: _bytesToB64(st.sk), ids: ids, relays: relays, expires: st.exp } };
      });
    });
  },
  // F-36: la entrega va por su cuenta (tarda: un texto no puede esperar detrás) y al terminar se rehace la lista, ya con él. Si entre tanto
  // el mensaje salió, se borró o cambió, se corta y el teléfono suelta lo guardado.
  _outboxBigJob(id, dataB64) {
    var self = this, jobs = self._outboxBigJobs || (self._outboxBigJobs = new Map()), ready = self._outboxBigReady || (self._outboxBigReady = new Map());
    if (jobs.has(id)) return;
    var job = {}, vivo = function() { return jobs.get(id) === job; };
    jobs.set(id, job);
    self._outboxStageBig(id, dataB64, vivo).then(function(st) {
      if (!vivo()) throw new Error('retirado');
      jobs.delete(id); ready.set(id, st);
      return self._outboxSync('archivo grande listo');
    }).catch(function() {
      if (vivo()) jobs.delete(id);
      if (!jobs.has(id)) self._outboxBigFree(id);
    });
  },
  // el teléfono suelta los trozos de un archivo que ya no hace falta que tenga
  _outboxBigFree(id) {
    var pl = this.nativePlugin;
    if (this._outboxBigReady) this._outboxBigReady.delete(id);
    if (pl && _hasNativeMethod(pl, 'netOutboxDrop')) _safeNativeCall(pl, 'netOutboxDrop', { id: id }).catch(function() {});
  },
  // F-36: la app subió el trozo i (evId) de un archivo que también tiene el teléfono: él ya no lo sube.
  // F-75: solo si quedó en un relé que nombra el puntero que mandará él (urls: donde quedó); si no, lo sube también él (el mismo trozo)
  _outboxBigUp(id, i, evId, urls) {
    var it = this._outboxPk && this._outboxPk.get(id), pl = this.nativePlugin;
    if (it && it.ids && it.ids[i] === evId && enPuntero(urls, it.rl) && _hasNativeMethod(pl, 'netOutboxUp')) _safeNativeCall(pl, 'netOutboxUp', { id: id, i: i, ev: evId }).catch(function() {});
  },
  // relés del puntero: los que la app tiene abiertos ahora (vivos) y luego el resto de la lista (los mismos que usa el nativo)
  _outboxRelays() {
    var net = this.net, open = (typeof net.openRelayUrls === 'function' && net.openRelayUrls()) || [], all = (typeof net.relayUrls === 'function' && net.relayUrls()) || [];
    return open.concat(all.filter(function(u) { return open.indexOf(u) < 0; })).filter(function(u) { return typeof u === 'string' && /^wss?:\/\//.test(u) && u.length < 200; }).slice(0, OUT_PTR_RELAYS);
  },

  // F-70: un texto de más de 12 000 letras: solo por Bluetooth o Wi-Fi local, en trozos (p vacío; por internet lo manda la app)
  _outboxLargoItem(nx, id, m) {
    var self = this;
    return self._outboxBt(nx, id, m, null).then(function(ok) { return ok ? self._outboxSoloBt(nx, id, m) : { skip: true }; });
  },
  // una vez por mensaje: después el teléfono ya lo tiene (true)
  _outboxBt(nx, id, m, data, meta) {
    var ya = this._outboxBtOk || (this._outboxBtOk = new Map()); // id → de quién
    if (ya.has(id)) return Promise.resolve(true);
    return outboxBtPut(this, nx, id, m, data, meta).then(function(ok) { if (ok) ya.set(id, nx); return ok; });
  },
  // sin la parte de internet (no se guarda en memoria: en la próxima vuelta se intenta otra vez, por si ya hay relés)
  _outboxSoloBt(nx, id, m) {
    return { id: id, nx: nx, p: '', at: Number(m.timestamp) || Date.now(), wk: '', mf: '', bt: 1 };
  },

  // 3281: el elemento de la bandeja de un adjunto pequeño pendiente: su aviso (puntero cifrado para el contacto) + sus trozos (ev).
  // { skip: true } = este no va a la bandeja (lo manda la app). Se prepara UNA vez por mensaje (queda en memoria mientras siga pendiente).
  _outboxFileItem(nx, id, m) {
    var self = this, ack = self.ackSystem, net = self.net, skip = { skip: true };
    var cache = self._outboxPk || (self._outboxPk = new Map());
    if (!ack || !net || !e2eAvailable() || typeof ack._blobBusyFor !== 'function') return Promise.resolve(skip);
    // Solo a un contacto con buzón por internet (secreto de pareja): el aviso sale por ahí. NO se mira si hay internet AHORA
    // (mailboxFilesOk lo exige): el caso es justo que ahora no lo hay, o que la página se duerme, y el teléfono sí lo tendrá.
    var byNet = false; // F-70: sin buzón, o sin relés, queda el Bluetooth y el Wi-Fi local
    try { byNet = typeof net.blobEvent === 'function' && net._netContacts().some(function(c) { return _normId(c && (c.nexoId || c.deviceUUID)) === nx; }); } catch (e) {}
    // Ya está en su buzón: nada que hacer. Si la app lo está SUBIENDO ahora mismo (lo normal: mandar la foto y bloquear el teléfono),
    // se entrega igual: si la app sigue despierta lo termina ella y lo retira; si Android la duerme, a los 20 s sigue el nativo
    // (NetOutbox.FILE_GRACE_MS). El que recibe se queda con uno (mismo id de mensaje).
    if (ack._blobBusyFor(id, nx) === 'en su buzón') { cache.delete(id); return Promise.resolve(skip); }
    if (cache.has(id)) return Promise.resolve(cache.get(id));
    var bt = false, sinRed = self._outboxSinRed || (self._outboxSinRed = new Set()), conBt = function(it) {
      if (!bt || !it) return it;
      if (it.skip) { sinRed.add(id); return self._outboxSoloBt(nx, id, m); }
      if (sinRed.delete(id)) self._outboxSig = ''; // el teléfono lo tenía sin la parte de internet: que la reciba
      it.bt = 1; return it;
    };
    return _hydrateAttachments([m]).then(function(l) {
      var h = (l && l[0]) || m, data = h.attachmentPayload;
      var meta = Object.assign({ type: h.attachmentType }, h.attachmentMeta || {});
      if (typeof data !== 'string' || !data || outboxFileOver(_b64Bytes(data))) return skip;
      var red = byNet && blobMailboxEligible(data, meta);
      if (_b64Bytes(data) > OUT_SMALL_MAX_BYTES) return red ? porRed(h, data, meta) : skip;
      return self._outboxBt(nx, id, h, data, meta).then(function(ok) { bt = ok; return red ? porRed(h, data, meta) : skip; });
    }).catch(function() { return skip; }).then(conBt);
    function porRed(h, data, meta) {
      var live = ack._blobRecord(id), staged, grande = _b64Bytes(data) > OUT_SMALL_MAX_BYTES;
      if (live && live.ptr) staged = Promise.resolve({ ptr: live.ptr, evs: [] });            // ya está en los relés (lo subió la app): solo falta el aviso
      else if (live && live.natPtr && live.rec) staged = Promise.resolve({ ptr: live.natPtr, n: live.rec.ids.length, ids: grande ? live.rec.ids : null }); // el nativo lo tenía de antes (la app se cerró)
      else if (grande) {
        var listo = self._outboxBigReady && self._outboxBigReady.get(id);
        if (!listo) { self._outboxBigJob(id, data); return skip; }
        staged = Promise.resolve(listo);
      } else staged = self._outboxStage(data);
      return staged.then(function(st) {
        var metaWire = Object.assign({}, meta); delete metaWire.to; delete metaWire.dst; delete metaWire.fwd; delete metaWire.blobPtr;
        var att = { type: 'attachment', attachmentType: meta.type || 'file', payload: 'ptr', meta: Object.assign({}, metaWire, { ptr: 1, size: st.ptr.raw }), ptr: st.ptr };
        if (JSON.stringify(att).length > PTR_ONE_MAX && att.meta.thumb) delete att.meta.thumb; // como _sendBlobPointer (3031): el aviso cabe en UN paquete
        if (JSON.stringify(att).length > (grande ? OUT_PTR_BIG : PTR_ONE_MAX)) return skip;
        if (grande && self._outboxBigReady) self._outboxBigReady.delete(id);
        if (grande && st.rec && (ack._blobRecord(id) || {}).ptr) { self._outboxBigFree(id); return skip; } // la app terminó de subirlo mientras tanto
        return self._outboxItem(nx, id, JSON.stringify(att), h.seq, h.timestamp, null).then(function(it) {
          if (!it || it.skip) return it || skip;
          if (st.ids) { it.ck = st.ids.length; it.ids = st.ids; } else if (st.evs && st.evs.length) it.ev = st.evs; else if (st.n) it.ck = st.n;
          if (it.ck || it.ev) it.rl = st.ptr.relays; // F-75b: el nativo da un trozo por subido solo si quedó en un relé del puntero
          // Apuntado como «a cargo del teléfono» (natPtr, no ptr: aún no está en los relés). Al volver, la app pregunta al nativo antes
          // de subirlo ella (ble_ack_files._blobNatTake); con la ✓✓ se limpia como cualquier otro (_blobCleanup).
          if (st.rec) { ack._blobOut.set(id, { expires: st.ptr.expires * 1000, rec: st.rec, natPtr: st.ptr, nat: nx, to: {} }); saveBlobOut(ack._blobOut); }
          return it;
        });
      });
    }
  },

  // Deja en el nativo la lista entera de lo que aún no salió (reemplaza a la anterior). Devuelve cuántos.
  // 14 E7a: la espera para volver a pasar la bandeja tras n fallos seguidos sale del calendario común (esperaOutbox: 2 s, 4 s… 1 min,
  // azar solo hacia abajo), como mucho 8 veces; la próxima vez que la app se oculte se vuelve a intentar igual
  _outboxRetry() {
    var self = this;
    self._outboxBroke = (self._outboxBroke || 0) + 1;
    if (self._outboxBroke <= 8) setTimeout(function() { self._outboxSync('reintento'); }, esperaOutbox(self._outboxBroke, Math.random()));
  },
  _outboxSync(why) {
    var self = this, pl = self.nativePlugin;
    if (!pl || !_hasNativeMethod(pl, 'netOutboxSet') || !self.net) return Promise.resolve(0);
    if (self._outboxBusy) { self._outboxAgain = why || 'otra vez'; return Promise.resolve(0); }
    self._outboxBusy = true;
    var gen = self._outboxGen || 0, viejo = function() { if (gen === (self._outboxGen || 0)) return false; self._outboxSig = ''; self._outboxAgain = 'cambió la clave de un contacto'; return true; }; // SEG-K
    var items = [], seen = {}, broke = false, faltan = [], files = 0, bigs = 0, seq0 = self._outboxGoneN || 0;
    var fuera = function(id) { return !!self._outboxGone && self._outboxGone.get(id) > seq0; }; // F-36: retirado (salió, se borró) mientras se armaba la lista
    // No se pudo armar (su clave o su paquete aún no llega): ese espera otra vuelta. F-118: antes un contacto sin su paquete frenaba lo de todos.
    // Solo si el teléfono ya lo tenía de antes no se toca la lista: dársela sin él se lo quitaría
    var estaba = {}; String(self._outboxSig || '').split(',').forEach(function(x) { if (x) estaba[x] = 1; });
    var add = function(it, id) {
      if (!it) { faltan.push(id); if (!id || estaba[id]) broke = true; return; }
      if (!it.skip && grp[it.id]) { if (deGrupo.length < OUT_MAX) deGrupo.push(it); return; }
      if (!it.skip && !seen[it.id] && items.length < OUT_MAX) { seen[it.id] = 1; items.push(it); }
    };
    var work = Promise.resolve(), grp = {}, deGrupo = []; // F-66: las copias de grupo, al final: un grupo grande no deja fuera los textos 1 a 1 (tope OUT_MAX)
    var netNx = {}, cand = {}, pubs = {}, seek = {}, tNow = Date.now();
    // 3269: cualquier contacto con clave (no solo los de internet): por Bluetooth el nativo no necesita nada más; por internet solo
    // sube lo de quienes tienen secreto de pareja (los demás esperan en la bandeja)
    var rk2s = {}; // seguridad 07-12: su llave v2 del código rotativo (si me la dio)
    try { (self.getBLEContacts() || []).forEach(function(c) { var nx = _normId(c && (c.nexoId || c.deviceUUID)); if (c && c.publicKey && !c.pendingKey && !_netHeld(c) && /^nx[0-9a-z]{8}$/.test(nx)) { netNx[nx] = 1; pubs[nx] = c.publicKey; if (/^[0-9a-f]{64}$/.test(c.rk2 || '')) rk2s[nx] = c.rk2; } }); } catch (e) {}
    // F-84b: los miembros de mis grupos que no son contactos también cuentan (antes su copia no salía hasta abrir la app), pero solo para lo del
    // grupo: lo 1 a 1 de un contacto borrado no entra (F-78) y no se les busca de cerca como a un contacto (nearL). Solo si ya se
    // les puede cifrar: uno sin su paquete de claves dejaba la lista a medias y no salía lo de nadie
    var mb = {}, gs = self.groups;
    try { if (gs && typeof gs.miembros === 'function') gs.miembros().forEach(function(c) { var nx = _normId(c.nexoId); if (!netNx[nx] && gs._sirve(nx)) { netNx[nx] = mb[nx] = 1; pubs[nx] = c.publicKey; } }); } catch (e) {}
    // De qué chats mirar: a quién se le mandó algo en esta sesión (_msgDest) y los que tienen pendientes sin camino (_outboxNote). No
    // se lee el historial de todos los contactos cada vez que la app se oculta.
    try { if (self._msgDest) self._msgDest.forEach(function(nx) { if (netNx[nx]) cand[nx] = 1; }); } catch (e) {}
    try { if (self._outboxNx) self._outboxNx.forEach(function(nx) { if (netNx[nx]) cand[nx] = 1; }); } catch (e) {}
    // lo guardado como pendiente (⏳) o a medio enviar de cada uno
    Object.keys(cand).forEach(function(nx) {
      work = work.then(function() {
        if (items.length >= OUT_MAX || typeof window.vaultLoadMessages !== 'function') return null;
        return window.vaultLoadMessages(nx).then(function(list) {
          var chain = Promise.resolve(), any = false;
          (list || []).forEach(function(m) {
            var id = m && (m.msgId || m.messageId || m.id);
            if (mb[nx] && !gs.vaA(outboxGrpOf(m), nx)) return; // F-84b
            if (!puedeSalir(nx, id)) return; // F-90
            // esperas eternas, puntos 1 y 2 (diag. 04-12: 3 archivos al S23 en su buzón, ✓ sin ✓✓, 3 h; el Bluetooth solo lo encontró al
            // abrir la app): algo mío aún sin ✓✓ de hace menos de un día (en su buzón, o que no cabe en la bandeja) → que el nativo lo busque
            if (m && m._own === true && m.hidden !== true && (m.status === 'sent' || m.status === 'pending' || m.status === 'sending') && tNow - (Number(m.timestamp) || 0) < OUT_SEEK_MS) seek[nx] = 1;
            if (vencido(m)) return; // F-GRANDE: lo de más de 24 h (✕ «No entregado», F-11c) no va a la bandeja ni avisa: lo decide el usuario
            // 3281: un adjunto pequeño pendiente: el nativo termina de subirlo
            if (id && files < OUT_FILES_MAX && outboxFileFits(m)) {
              if (_outSize(m) > OUT_SMALL_MAX_BYTES && ++bigs > OUT_BIG_MAX) return; // F-36: dos grandes a la vez; el siguiente entra cuando sale uno
              files++; any = true;
              chain = chain.then(function() { return self._outboxFileItem(nx, id, m); }).then(function(it) { add(it, id); });
              return;
            }
            if (id && outboxTooBig(m) && (Number(m.timestamp) || 0) >= OUT_T0) { // aviso único por mensaje y sesión (el dueño: este aviso no se calla, pero no se repite por vuelta)
              var nt = self._outboxBigNoted || (self._outboxBigNoted = new Set());
              if (!nt.has(id)) { nt.add(id); try { _showToast(t('outbox_saldra_abrir', 'Es grande: saldrá cuando abras Nexbeat, no con la app cerrada'), 'info'); } catch (e) {} }
            }
            if (id && outboxLargo(m)) { any = true; chain = chain.then(function() { return self._outboxLargoItem(nx, id, m); }).then(function(it) { add(it, id); }); return; } // F-70
            if (!id || !outboxFits(m)) return;
            if (self._callOut && self._callOut.has(id)) return; // una llamada vieja no debe sonar tarde
            if (self._quietOut && self._quietOut.has(id)) return;
            any = true;
            var gid = m.hidden === true ? outboxGrpOf(m) : ''; // F-66: el grupo va por fuera del sobre (_chatEnv), también tras reabrir la app
            if (gid) { self._groupOut = self._groupOut || new Map(); if (!self._groupOut.has(id)) self._groupOut.set(id, gid); if (self._groupOut.size > 500) self._groupOut.delete(self._groupOut.keys().next().value); grp[id] = 1; }
            chain = chain.then(function() { return self._outboxItem(nx, id, m.content || m.text || '', m.seq, m.timestamp, null); }).then(function(it) { add(it, id); });
          });
          if (!any && self._outboxNx) self._outboxNx.delete(nx);
          return chain;
        }).catch(function() {});
      });
    });
    return work.then(function() {
      items = items.filter(function(x) { return !fuera(x.id); });
      deGrupo.forEach(function(it) { if (items.length < OUT_MAX && !seen[it.id]) { seen[it.id] = 1; items.push(it); } });
      if (broke) { // se reintenta con calma (2 s, 4 s… hasta 1 min; 8 veces): la próxima vez que la app se oculte se vuelve a intentar igual
        self._outboxRetry();
        return items.length;
      }
      if (faltan.length) self._outboxRetry(); else self._outboxBroke = 0;
      var cache = self._outboxPk || (self._outboxPk = new Map());
      cache.forEach(function(v, k) { if (!seen[k]) cache.delete(k); });
      var sig = items.map(function(x) { return x.id; }).join(',');
      var seekL = Object.keys(seek).sort(), ssig = seekL.join(',');
      // F-BTSINRED-c (dueño 21-12): todos mis contactos con clave: sin internet el teléfono los busca también con la app oculta o cerrada,
      // aunque no haya nada pendiente (si hay internet o no, lo mira él). La firma lleva sus claves de código: si una cambia, se vuelve a dar.
      // Sin bloqueados. La primera vez de cada sesión se da aunque esté vacía: el teléfono guarda la de la sesión anterior
      var nearL = Object.keys(netNx).filter(function(nx) { return !mb[nx] && !isBlocked(nx); }).sort().slice(0, OUT_NEAR_MAX), nsig = nearL.map(function(nx) { return nx + ':' + pubs[nx] + ':' + (rk2s[nx] || ''); }).join(',');
      // 3269: los enlaces Bluetooth LISTOS de esos contactos (ya identificados por la app): por ellos también sale lo pendiente
      var links = [], want = {};
      items.forEach(function(x) { want[x.nx] = 1; });
      nearL.forEach(function(nx) { want[nx] = 1; });
      var wantLinks = Object.assign({}, want);
      try {
        if (self._macToNexoId) self._macToNexoId.forEach(function(nx, mac) {
          var st = self._getDeviceState(mac) || {};
          if (wantLinks[_normId(nx)] && (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY) && links.length < 64) links.push({ mac: mac, nx: _normId(nx) });
        });
      } catch (e) {}
      var lsig = links.map(function(l) { return l.mac; }).sort().join(',');
      if (sig === (self._outboxSig || '') && lsig === (self._outboxLinks || '') && ssig === (self._outboxSeekSig || '') && nsig === self._outboxNearSig) return items.length;
      seekL.forEach(function(nx) { want[nx] = 1; }); // sus claves de código también: el nativo lo reconoce en el aire
      // 3279: la clave de los códigos rotativos de cada contacto con algo pendiente. El nativo busca a ese contacto escaneando y lo que
      // ve en el aire es su código de los 15 min, no su NEXO ID: con esta clave (la misma con la que la app lo reconoce, sale de su clave
      // PÚBLICA) lo reconoce él también (OutboxRid.kt). Sin ella el nativo no abría nunca el enlace en teléfonos reales (3271).
      var rk = {}, rkWork = Promise.resolve(), rkc = self._outboxRk || (self._outboxRk = new Map());
      Object.keys(want).forEach(function(nx) {
        // seguridad 07-12: «v2,v1» (se anuncia con una o la otra según sus contactos: el nativo prueba las dos, OutboxRid.kt)
        var pub = pubs[nx], k2 = rk2s[nx] || '', k = nx + ':' + pub + ':' + k2;
        if (!pub) return;
        if (rkc.has(k)) { rk[nx] = rkc.get(k); return; }
        rkWork = rkWork.then(function() { return ridKey(pub); }).then(function(h) { if (h) { var v = k2 ? k2 + ',' + h : h; rkc.set(k, v); rk[nx] = v; } }).catch(function() {});
      });
      // 3281: los trozos de un archivo cruzan a lo nativo UNA vez; después va solo «ya tienes sus N trozos» (ck). Si el nativo no los
      // tenía (miss: su proceso murió), se le vuelven a dar enteros en otra vuelta
      var have = self._outboxHave || (self._outboxHave = new Set()), nFiles = 0;
      var wire = items.map(function(x) {
        if (x.ev || x.ck) nFiles++;
        var y = (x.ev && have.has(x.id)) ? { id: x.id, nx: x.nx, p: x.p, at: x.at, wk: x.wk, ck: x.ev.length, rl: x.rl, bt: x.bt } : x;
        if (x.ids) y = Object.assign({}, x, { up: stageDone(x.id, x.ids, x.rl) }); // F-36: por dónde va la app
        // Fase 1b (testigo, contrato A.7.3): un texto que la app está subiendo ahora lleva su margen: el nativo espera a que termine
        try { var h = (!x.ev && !x.ck && typeof self.net.calEnVuelo === 'function') ? self.net.calEnVuelo(x.nx, x.id) : 0; if (h > 0) y = Object.assign({}, y, { h: h }); } catch (e) {}
        return y;
      });
      return rkWork.then(function() {
        if (viejo()) return null;
        return _safeNativeCall(pl, 'netOutboxSet', { items: wire, links: links, rk: rk, ep: ridEpochSeconds(), f: self.net.fcmToken || '', url: (typeof self.net.senderUrl === 'function' && self.net.senderUrl()) || '', seek: (typeof window !== 'undefined' && window.NEXO_SIN_SEEK) ? [] : seekL, near: nearL }); // NEXO_SIN_SEEK: contraprueba
      }).then(function(r) {
        // la lista llegó con copias de la clave de antes: fuera del teléfono (él no cambia un paquete que ya tiene) y otra vuelta
        if (viejo()) { if (r) items.forEach(function(x) { self._outboxDrop(x.id, true); }); return 0; }
        items.forEach(function(x) { if (fuera(x.id)) { self._outboxBigFree(x.id); sig = sig.split(',').filter(function(y) { return y !== x.id; }).join(','); } });
        self._outboxSig = sig; self._outboxLinks = lsig; self._outboxSeekSig = ssig; self._outboxNearSig = nsig;
        if (seekL.length) console.log('[NET] Bandeja de salida: el teléfono busca por Bluetooth a ' + seekL.join(', ') + ' (algo suyo sin ✓✓) aunque NEXO se duerma'); // i18n-ok: registro
        wire.forEach(function(y) { if (y.ids) stageDone(y.id, y.ids, (items.find(function(x) { return x.id === y.id; }) || {}).rl).forEach(function(i) { if (y.up.indexOf(i) < 0) self._outboxBigUp(y.id, i, y.ids[i]); }); }); // F-36: lo que subió la app mientras se entregaba
        self._outboxHave = new Set((r && Array.isArray(r.have)) ? r.have : []);
        var miss = (r && Array.isArray(r.miss)) ? r.miss : [];
        // F-70: el teléfono ya no tiene el contenido para Bluetooth: se le da otra vez (dos veces como mucho)
        ((r && Array.isArray(r.btNo)) ? r.btNo : []).forEach(function(id) {
          var n = self._outboxBtNo || (self._outboxBtNo = new Map()), k = (n.get(id) || 0) + 1; n.set(id, k);
          if (self._outboxBtOk) self._outboxBtOk.delete(id);
          if (self._outboxPk) self._outboxPk.delete(id);
          if (k <= 2) { self._outboxSig = ''; self._outboxSoon('contenido que el teléfono no tenía'); }
        });
        if (miss.length) {
          var again = false;
          miss.forEach(function(id) {
            var it = self._outboxPk && self._outboxPk.get(id);
            if (it && it.ids) { var ms = self._outboxMiss || (self._outboxMiss = new Map()), nm = (ms.get(id) || 0) + 1; ms.set(id, nm); if (nm > 2) (self._outboxNoBig || (self._outboxNoBig = new Set())).add(id); } // F-36: no insistir sin fin
            if (it && it.ev) again = true;                                    // los tengo en memoria: se los doy enteros
            else { if (self._outboxPk) self._outboxPk.delete(id); self._outboxFileGone(id); again = true; } // se perdieron: se prepara de nuevo
          });
          if (again) { self._outboxSig = ''; self._outboxSoon('trozos que el teléfono no tenía'); }
        }
        console.log('[NET] Bandeja de salida: ' + items.length + ' mensaje(s) pendiente(s) a cargo del teléfono' + (nFiles ? ' (' + nFiles + ' con archivo)' : '') + ' (' + (why || 'puesta al día') + '): salen por internet aunque NEXO se duerma'); // i18n-ok: registro
        return items.length;
      });
    }).catch(function() { return 0; }).then(function(n) {
      self._outboxBusy = false;
      if (self._outboxAgain) { var w = self._outboxAgain; self._outboxAgain = null; self._outboxSoon(w); }
      return n;
    });
  },

  // 3281: lo que el nativo tenía a su cargo de ese archivo ya no vale (lo perdió, o lo sube la app): fuera el apunte «a cargo del teléfono»
  _outboxFileGone(id) {
    var ack = this.ackSystem;
    try { var r = ack && ack._blobOut && ack._blobOut.get(id); if (r && r.natPtr && !r.ptr) { ack._blobOut.delete(id); saveBlobOut(ack._blobOut); } } catch (e) {}
  },

  // F6 r2(a): dueño único del reenvío por relé/internet. Lo que la bandeja NATIVA ya tiene a su cargo (_outboxSig) no lo repite el JS por
  // esos caminos (duplicaba sobres y gastaba el límite de los relés); con enlace directo (BLE/Wi-Fi/LAN) NO se quita nada: nunca se cierra un
  // camino. Al llegar el ✓✓ o el drop el id sale de _outboxSig y vuelve a ser del JS (sin carrera: se mira en cada vuelta).
  // Cede POR PLAZO (revisora 15:52, que el mensaje llegue manda): app visible 20 s, oculta 120 s desde la primera cesión de ese id; pasado el
  // plazo el JS retoma (nativo atascado, CHUNK_MAX_TRIES, NetBg muerto, relés cerrados, _outboxSig vieja). El receptor ya descarta por msgId.
  _sinDuplicarBandeja(list, direct, ahora, oculta) {
    var sig = this._outboxSig;
    if (direct || !sig || !list || !list.length) return list;
    var pad = ',' + sig + ',', self = this, t = ahora || Date.now();
    var plazo = (oculta === undefined ? (typeof document !== 'undefined' && document.hidden) : oculta) ? 120000 : 20000;
    var ced = this._outboxCedido || (this._outboxCedido = new Map());
    return list.filter(function(m) {
      var id = m && (m.id || m.msgId);
      if (!id || pad.indexOf(',' + id + ',') < 0) { if (id) ced.delete(id); return true; }
      var t0 = ced.get(id); if (t0 === undefined) { ced.set(id, t); t0 = t; }
      if (t - t0 >= plazo) return true; // plazo vencido: el JS retoma
      try { if (typeof self._omitido === 'function') self._omitido(_normId(m.nexoId || m.to || ''), id, 'ya a cargo de la bandeja nativa (no se repite por relé/internet; retoma a los ' + plazo / 1000 + ' s)', 'bandeja_dueno'); } catch (e) {} // i18n-ok: registro
      return false;
    });
  },

  // Ese mensaje ya salió (✓) o se confirmó (✓✓): el nativo deja de encargarse. force = se borró (chat_actions): se le dice al nativo
  // aunque esta sesión de la app no se lo haya entregado (pudo quedar guardado de una sesión anterior).
  _outboxDrop(id, force) {
    var self = this, pl = self.nativePlugin;
    if (!id) return;
    var had = !!self._outboxSig && (',' + self._outboxSig + ',').indexOf(',' + id + ',') >= 0;
    var gone = self._outboxGone || (self._outboxGone = new Map()); gone.set(id, self._outboxGoneN = (self._outboxGoneN || 0) + 1);
    if (gone.size > 300) gone.delete(gone.keys().next().value);
    if (self._outboxBigJobs && self._outboxBigJobs.delete(id)) force = true; // F-36: corta la entrega en marcha
    if (self._outboxBigReady && self._outboxBigReady.delete(id)) force = true;
    if (self._outboxBtOk && self._outboxBtOk.delete(id)) force = true; // F-70: puede tener su contenido sin estar aún en la lista
    if (self._outboxSinRed) self._outboxSinRed.delete(id);
    if (self._outboxBtNo) self._outboxBtNo.delete(id);
    stageForget(id); // F-36: su cifrado ya no hace falta en memoria
    if (!had && !force) return;
    if (self._outboxMiss) self._outboxMiss.delete(id);
    if (self._outboxCedido) self._outboxCedido.delete(id);
    if (had) self._outboxSig = self._outboxSig.split(',').filter(function(x) { return x !== id; }).join(',');
    if (self._outboxPk) self._outboxPk.delete(id);
    if (pl && _hasNativeMethod(pl, 'netOutboxDrop')) _safeNativeCall(pl, 'netOutboxDrop', { id: id }).catch(function() {});
  }
};
