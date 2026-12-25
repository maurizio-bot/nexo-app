/**
 * F-70 (bloque «TRES ESTADOS»): lo que la bandeja de salida no sabía mandar SIN internet con la app dormida o cerrada: una foto, una nota de voz
 * o un archivo de hasta 1 MB, y un texto de más de 12 000 letras. Por Bluetooth y Wi-Fi local van en trozos con sus confirmaciones
 * (chat_stream.js) y eso solo lo hacía la app. Aquí se le deja al teléfono el contenido ya cifrado de punta a punta (una vez) y la cabecera de su
 * primer trozo, con su sello de pareja; él lo parte y lo manda (TrozosSalida.kt). No ve el contenido ni tiene las claves.
 */
import { e2eSealText } from '../vault/e2e_proto.js';
import { e2eAvailable } from '../vault/e2e_crypto.js';
import { ChatStream } from './chat_stream.js';
import { _hasNativeMethod, _safeNativeCall } from './ble_helpers.js';

var LARGO_MIN = 12000, LARGO_MAX = 300000; // letras: hasta 12 000 va en un solo paquete (OUT_TXT_MAX de ble_outbox.js)

// ¿Es un texto propio pendiente de más de 12 000 letras? (pura)
export function outboxLargo(m) {
  if (!m || m._own !== true || m.hidden === true || (m.status !== 'pending' && m.status !== 'sending')) return false;
  if (m.attachmentType || m.attachmentRef || m.attachmentPayload || m._bigx) return false;
  var txt = m.content || m.text || '';
  return typeof txt === 'string' && txt.length > LARGO_MIN && txt.length <= LARGO_MAX && txt.charAt(0) !== '{';
}

// Deja en el teléfono el contenido partible de este mensaje. data = el adjunto en base64 (null: es un texto). true = ya está en su disco.
export function outboxBtPut(self, nx, id, m, data, meta) {
  var ack = self.ackSystem, pl = self.nativePlugin, gen = self._outboxGen || 0;
  if (!ack || !e2eAvailable() || !_hasNativeMethod(pl, 'netOutboxBt')) return Promise.resolve(false);
  var dev = 'net:' + nx, sealed = data === null
    ? ack._ensurePeerKey(dev, null, nx).then(function(t) { return e2eSealText(t, m.content || m.text, ack._outAd(t, id)); }).then(function(c) {
      return [c, { f: self.localDeviceName || 'NEXO', fr: self.localNexoId, ts: Date.now(), to: nx, seq: typeof m.seq === 'number' ? m.seq : self.getNextSeq() }];
    })
    : ack._sealFile(dev, id, data, Object.assign({}, meta, { to: nx })).then(function(r) { return [r[0], ack._fileMeta(r[1], r[0].length)]; });
  return sealed.then(function(r) {
    return Promise.resolve().then(function() {
      var st = new ChatStream(ack, dev, id, r[0], r[1], data === null ? 'chat' : 'file'); // solo para su cabecera: la misma que mandaría la app
      st.chunks = ['']; st.total = 1;
      var h = JSON.parse(st._buildChunk(0));
      ['i', 'n', 'd', 'k', 'kc'].forEach(function(k) { delete h[k]; });
      return self._ponSellos(h, id, nx, r[0]);
    }).then(function(h) {
      if (h.sl && (!h.s2 || !h.s3)) return false;
      if (gen !== (self._outboxGen || 0)) return false; // SEG-K: su clave cambió mientras se cifraba
      return _safeNativeCall(pl, 'netOutboxBt', { id: id, h: JSON.stringify(h), d: r[0] });
    });
  }).then(function(r) { return !!(r && r.ok); }).catch(function() { return false; });
}
