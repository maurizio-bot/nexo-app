import { _netArchivo, _isLanDevice, _isNetDevice, _normMac, _normId, _isFenixTx, NET_SILENT_PROBE_MS, NET_TEXT_ONE, BLE_FILE_MAX_CHARS, BLE_HD_MAX_CHARS } from './ble_ack_shared.js';

// Métodos de ChatStream sobre el CAMINO del envío: enlace muerto, sondeo, camino mejor ya listo, quién es el otro extremo.
// 30-11: movidos TAL CUAL desde chat_stream.js (pasaba de 1.000 líneas); chat_stream.js los une a la clase (como métodos normales).
function _bleMax(meta) { return (meta && meta.hdFor) ? BLE_HD_MAX_CHARS : BLE_FILE_MAX_CHARS; }
var P = {};
// 3002: ¿el enlace de este flujo es un Bluetooth que el nativo ya marcó muerto/atascado (onWriteDropped → _markBleDead)?
P._textOnDeadBle = function() {
  var dev = this.deviceId;
  if (_isNetDevice(dev) || _isLanDevice(dev)) return false;
  try { return !!(this.ble && typeof this.ble._bleCongested === 'function' && this.ble._bleCongested(dev)); } catch (e) { return false; }
};
// 07-12 (resumeciego.js, regla 3083 también para lo que YA va en vuelo): ¿un TEXTO directo por Bluetooth a un contacto que ya no tiene
// NINGÚN enlace Bluetooth listo (se fue lejos: el nativo avisó la desconexión)? Seguir reenviando la ventana son escrituras a ciegas a su
// dirección (hasta 8 × 8 trozos en ~30 s; con otro envío avanzando por la radio la espera las alargaba hasta cuando la app volvía al
// frente). La reanudación ya no arranca nada así (_resumeRunOne, 3083): lo que va en vuelo tampoco debe seguir. Un puente (dst/fwd)
// va por el enlace de otro: sus propias reglas. No se cierra ningún camino: queda ⏳ y sale al quedar listo su enlace (el reenvío de sus
// pendientes lo reanuda con él) o por internet/Wi-Fi si aparece (el flujo de pendientes ya lo elige).
P._btPeerGone = function() {
  var dev = this.deviceId, bi = this.ble;
  if (!dev || _isNetDevice(dev) || _isLanDevice(dev)) return false;
  if (this.meta && (this.meta.dst || this.meta.fwd || this.meta.hp)) return false;
  if (!bi || typeof bi._bleReadyFor !== 'function') return false;
  var nx = _normId(this._dn || this._peerNexoId());
  if (!/^nx[0-9a-z]{8}$/.test(nx)) return false;
  try { return !bi._bleReadyFor(nx); } catch (e) { return false; }
};
// 3005: «sondeo» de un archivo grande por internet cuyo receptor no confirma: reenvía SOLO el primer trozo sin confirmar y
// revisa en NET_SILENT_PROBE_MS. Si el otro lo tiene a medias, lo confirma (→ ritmo normal); si lo perdió, pide lo que falta (NACK).
P._probe = function(everyMs) {
  var self = this;
  var gapMs = everyMs || NET_SILENT_PROBE_MS; // 3124: el sondeo de una app dormida por un enlace local va cada SLEEP_PROBE_MS
  var idx = self.windowStart;
  while (idx < self.total && self.ackedMask[idx]) idx++;
  self._retxGen = (self._retxGen || 0) + 1;   // corta una cadena de reenvío en curso
  if (idx < self.total) {
    console.log('[ChatStream] Sondeo: reenvío solo el trozo ' + idx + ' (reviso en ' + Math.round(gapMs / 1000) + ' s) msgId=' + self.msgId);
    self._sendChunk(idx).then(function() { self._nativeFails = 0; }, function() {});
  }
  self._startWindowTimer(gapMs);
};
// 3346: ¿hay ahora un camino mejor (internet/Wi-Fi) que el Bluetooth directo que no confirma? Si sí, el envío se rehace por él (trozos
// a su medida) y devuelve true. Un puente (dst/fwd) y un respaldo Fénix tienen sus propias reglas.
P._betterPathNow = function() {
  var self = this, bi = self.ble;
  if (_isNetDevice(self.deviceId) || _isLanDevice(self.deviceId)) return false;
  if (self.meta && (self.meta.dst || self.meta.fwd)) return false; // un puente tiene sus propias reglas (Fénix: abajo, 3448)
  if (!bi || typeof bi._resolveDeviceIdForNexoId !== 'function') return false;
  var nx = _normId(self._dn || self._peerNexoId());
  if (!/^nx[0-9a-z]{8}$/.test(nx)) return false;
  var best = null;
  // (a)(1): con el tipo del envío; antes, sin tipo, elegir() usaba el orden de archivo también para textos
  try { best = bi._resolveDeviceIdForNexoId(nx, self.type === 'file' && self.content && self.content.length > _bleMax(self.meta), self.type === 'file' ? 'archivo' : 'text'); } catch (e) { return false; }
  if (!best || !(_isNetDevice(best) || _isLanDevice(best))) return false;
  // un archivo por internet solo si ese contacto admite archivos por ahí (como al reanudar: ble_ack_resume._resumeRunOne)
  if (self.type === 'file' && _isNetDevice(best) && !_netArchivo(bi.net, nx)) return false; // 07-12 (C1): «¿lleva internet este archivo?» lo decide elegir.js
  // 3448 (diag 17:55): un respaldo Fénix por Bluetooth que no confirma, con otro carril de archivo listo, SUELTA el envío (pendiente,
  // sin reanudar: _noResumeTx) y Fénix lo vuelve a elegir con el tipo 'archivo' (fenix._readyDevice); no se rehace aquí para que su
  // `inflight` (uno a la vez por custodio) siga mandando. Antes quedaba excluido («sus propias reglas», 3346) y martillaba el BT.
  if (_isFenixTx(self.meta)) {
    console.log('[ChatStream] Respaldo Fénix ' + self.msgId + ': el Bluetooth no confirma ni un trozo en ' + self.windowRetryCount + ' ventanas y ' + (_isLanDevice(best) ? 'el Wi-Fi' : 'internet') + ' está listo: lo suelto para que Fénix lo mande por ahí');
    self._giveUpPending();
    return true;
  }
  console.log('[ChatStream] ' + self.msgId + ': el Bluetooth no confirma ni un trozo en ' + self.windowRetryCount + ' ventanas y ' + (_isLanDevice(best) ? 'el Wi-Fi' : 'internet') + ' está listo con ' + nx + ': sigue por ' + (_isLanDevice(best) ? 'el Wi-Fi' : 'internet')); // i18n-ok: registro para el diagnóstico
  self.ackSystem._restartStream(self, self.msgId, best, false, 'bt_sin_ack'); // Grande 17 E1: causa para la línea CAMB
  return true;
};
// M10c (03-12; diag. vivo→S24 02-12 00:24: texto largo a una app DORMIDA, 153 trozos, «ventanas sin ACK ×8», pendiente hasta que abrió):
// cada trozo pide su acuse a la APP del otro; dormida o congelada solo contesta su NATIVO, que guarda y confirma mensajes ENTEROS. Un
// texto por Bluetooth directo sin ni un trozo confirmado en BT_WHOLE_RESCUE_RETRIES ventanas (y sin camino mejor listo: _betterPathNow va
// antes) se manda una vez ENTERO por el mismo enlace si cabe: el nativo dormido lo guarda y da la ✓✓. Solo en este atasco: lo normal sigue
// en trozos (en 9a3b00d iba entero SIEMPRE y rompió 6 escenarios del CI 3206). Sin acuse tampoco así: ⏳ pendiente (PEER_ABSENT), no ✗.
P._btWholeRescue = function() {
  var self = this, ack = self.ackSystem;
  if (self.type !== 'chat' || self._wholeTried || !ack || typeof ack._btWholeFits !== 'function') return false;
  if (!/^(msg|gm)[0-9a-z]+/i.test(String(self.msgId || ''))) return false;
  if (!ack._btWholeFits(self.deviceId, self.content, self.meta)) return false;
  self._wholeTried = true;
  var id = self.msgId, res = self.resolve, rej = self.reject, seq = self.meta && self.meta.seq;
  self.resolve = null; self.reject = null;
  self.abort();
  if (ack.outgoingStreams.get(id) === self) ack.outgoingStreams.delete(id);
  console.log('[ChatStream] ' + id + ': el otro no confirma ni un trozo en ' + self.windowRetryCount + ' ventanas (su app duerme): va ENTERO por el mismo Bluetooth, así su nativo lo guarda y confirma'); // i18n-ok: registro
  // P-28: un flujo reenviado por un puente (meta.fwd) lleva contenido ajeno que no se puede leer: explícito 'puente'; el propio va cifrado
  var p = ack._sendWithRetryRaw(self.deviceId, self.content, id, seq, undefined, undefined, (self.meta && self.meta.fwd) ? { claro: 'puente' } : undefined);
  var e0 = ack.pendingAcks.get(id); if (e0) e0.rescue = true;
  p.then(function(v) { if (res) res(v); }, function(e) { if (rej) rej(e); });
  return true;
};
// Toque a quien no confirma un archivo, y se apunta para repetirlo. F-169: sin decírselo antes a lan, por Wi-Fi no se le tocaba.
P._despierta = function(nx, why) {
  var bi = this.ble; if (!nx || !bi) return;
  try { if (_isLanDevice(this.deviceId) && bi.lan && typeof bi.lan.appCalla === 'function') bi.lan.appCalla(nx); } catch (e) {}
  try { if (typeof bi._wakeSleepingPeer === 'function') bi._wakeSleepingPeer(nx, why); } catch (e) {}
  try { if (typeof bi._noteWakePending === 'function') bi._noteWakePending(nx); } catch (e) {}
};
// F-169 (S23 3812): el Wi-Fi local puede avalarlo solo el teléfono del otro (reto F-69) o seguir vivo con su app dormida. Un texto en trozos
// (también una edición o una reacción larga) del que nadie confirma ni un trozo no sigue insistiendo por ahí: se le toca y, si hay internet,
// va a su buzón con el mismo sobre y el mismo id (llega una vez). Sin internet sigue por el Wi-Fi, como siempre. Quien guarda los trozos sin
// la app (F-37) confirma antes de la primera espera: no pasa por aquí.
P._lanDormida = function() { var l = this.ble && this.ble.lan; return _isLanDevice(this.deviceId) && !!(l && typeof l.sinApp === 'function' && l.sinApp(this._peerNexoId())); };
P._lanSinApp = function() {
  var self = this, bi = self.ble, ack = self.ackSystem;
  if (self.type !== 'chat' || !_isLanDevice(self.deviceId) || !bi || !ack || (self.meta && (self.meta.dst || self.meta.fwd || _isFenixTx(self.meta)))) return false;
  var nx = self._peerNexoId(), lan = bi.lan, net = bi.net;
  if (!/^nx[0-9a-z]{8}$/.test(nx) || !lan || typeof lan.appCalla !== 'function') return false;
  if (!self._sinAppAt) {
    self._sinAppAt = Date.now(); lan.appCalla(nx);
    try { if (typeof bi._wakeSleepingPeer === 'function') bi._wakeSleepingPeer(nx, 'texto sin confirmar por Wi-Fi'); } catch (e) {} // i18n-ok: registro
  }
  if (!net || typeof net.mailboxOk !== 'function' || !net.mailboxOk(nx)) return false;
  // Uno que no cabe en un solo paquete necesita que él conteste por internet: si no se le oye por ahí, sigue por el Wi-Fi hasta que despierte
  var largo = String(self.content || '').length > NET_TEXT_ONE;
  if (largo && !(typeof bi._netLlego === 'function' ? bi._netLlego(nx) : net.canReach(nx))) return false;
  console.log('[ChatStream] ' + self.msgId + ': su app no confirma por Wi-Fi ni un trozo en ' + self.windowRetryCount + ' ventanas: va por internet'); // i18n-ok: registro
  var dev = 'net:' + nx, id = self.msgId;
  if (largo) { ack._restartStream(self, id, dev, false, 'wl_sin_app'); return true; }
  var res = self.resolve, rej = self.reject, seq = self.meta && self.meta.seq;
  self.resolve = null; self.reject = null;
  self.abort();
  if (ack.outgoingStreams.get(id) === self) ack.outgoingStreams.delete(id);
  // sin ✓✓ a tiempo (el toque tarda, está en el buzón): es una espera (⏳), no un fallo
  ack._sendWithRetryRaw(dev, self.content, id, seq).then(function(v) { if (res) res(v); }, function(e) {
    if (e && !e.code) e.code = 'PEER_ABSENT';
    if (rej) rej(e);
  });
  return true;
};
// 3124: el NEXO ID del otro extremo de este flujo (para despertarlo): el destinatario del archivo o el dueño del enlace
P._peerNexoId = function() {
  var dev = this.deviceId;
  try { if (this.meta && this.meta.to) return _normId(this.meta.to); } catch (e) {}
  try { if (_isLanDevice(dev)) return _normId(String(dev).replace(/^lan:/i, '')); } catch (e) {}
  try { return _normId(this.ble && this.ble._macToNexoId && this.ble._macToNexoId.get(_normMac(dev))) || ''; } catch (e) { return ''; }
};
export { P as streamPath, _bleMax };
