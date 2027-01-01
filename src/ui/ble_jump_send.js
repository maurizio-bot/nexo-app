/**
 * NEXO — Envíos por Jump (métodos de BLEInterface sacados de ble_interface.js en la ronda 2752, sin cambios): pendientes
 * por otro teléfono, reenvío directo cuando vuelve el contacto y claves por la ruta.
 */
import { e2eMyPublicKey, initE2E } from '../vault/e2e_crypto.js';
import { e2eAnyEncrypted } from '../vault/e2e_proto.js';
import { ratchetMyBundle, ratchetPeerPqId } from '../vault/e2e_ratchet.js';
import { _failStatus, _hydrateAttachments, _tooBigForBt, _normId, _normMac, _vaultLoadMessages, _vaultUpdateMessageStatus } from './ble_helpers.js';
import { contactoBorrado } from './ble_borrado.js';

// 07-12: lo que salió por un puente sin ✓✓ todavía, en disco (como mucho RO_MAX y RO_TTL_MS: el puente lo guarda 24 h; el rescate dura más)
var RO_FILE = 'nexo_relayed_out.json', RO_MAX = 500, RO_TTL_MS = 7 * 86400000;
var COPIA_MAX = 20000, COPIA_MAX_BT = 4096, COPIA_CADA_MS = 250, COPIA_VECES = 40; // F-195: letras (ya cifrado) por internet o Wi-Fi (como NET_TEXT_ONE) y por Bluetooth; espera a que acabe de cifrarse
// Prueba destructiva 3248 (F2-V1, grave): plazo del ✓✓ del destino tras la custodia de un puente (90 s, 3 min, 6 min… hasta 30 min;
// BR_MAX vueltas). Sin él, ese puente queda castigado y el mensaje sale otra vez por otra ruta (o en cuanto haya una).
// F-122: a un puente que no contesta, UN reintento a los 3 s (como ble_relay._trySend) y ya: cuándo otra vez lo dice el castigo de la ruta
// (routeFailed: 15 s, 30 s, 60 s…). Con los 5 seguidos del envío directo salía 6 veces en 11 s por vuelta, gastando la radio de otros
var PUENTE_CORTO = { maxRetries: 1, ackMinMs: 3000 };
var BUZON_OTRA_MS = 6 * 3600000; // lo que ya subió a su buzón de archivos no se sube otra vez antes de esto
var BR_E2E_MS = 90000, BR_TOPE_MS = 30 * 60000, BR_MAX = 10;
function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

export const BLE_JUMP_METHODS = {
  _flushPendingViaRelay(nexoId) {
    var self = this;
    var nx = _normId(nexoId);
    var hop = self.relay && self.relay.relayHop(nx);
    if (!hop) return;
    // 01-12 (radiollamada.js L con carga, CI 3191): en llamada por Bluetooth, lo pendiente para otro por un puente Bluetooth espera a
    // colgar (la radio es de la llamada); _afterCallRadio lo saca. Antes este vaciado de la cola no lo miraba y salía en plena llamada
    if (typeof self._callRadioHold === 'function' && self._callRadioHold(nx, 'lo pendiente por un puente')) return;
    var keys = ['nx:' + nx];
    var mac = self._nexoIdToMac.get(nx);
    if (mac) keys.push(_normMac(mac));
    var queue = [];
    keys.forEach(function(k) {
      var q = self._pendingMessageQueue.get(k);
      if (q && q.length) { queue = queue.concat(q); self._pendingMessageQueue.delete(k); }
    });
    if (queue.length) console.log('[JUMP] ' + queue.length + ' en cola para ' + nx + ' salen por ' + hop.via);
    queue.forEach(function(item) {
      self._sendViaRelay(nx, item.content, item.messageId, item.seq)
        .then(function() { _vaultUpdateMessageStatus(nx, item.messageId, 'sent'); if (item.resolve) item.resolve(); })
        .catch(function(err) {
          var q = self._pendingMessageQueue.get('nx:' + nx) || [];
          q.push(item);
          self._pendingMessageQueue.set('nx:' + nx, q);
          _vaultUpdateMessageStatus(nx, item.messageId, _failStatus(err));
        });
    });
    self._bridgeHayRuta(nx);
    self._avisar(nx, 'salto_listo');
  },

  _sendViaRelay(nexoId, content, msgId, seq, vuelta) {
    var self = this;
    var nx = _normId(nexoId);
    var hop = self.relay && self.relay.relayHop(nx);
    if (!hop || !self.ackSystem) return Promise.reject(Object.assign(new Error('Sin ruta'), { code: 'PEER_ABSENT' }));
    console.log('[JUMP] Enviando ' + msgId + ' a ' + nx + ' por ' + hop.via + ' (' + hop.hops + ' saltos)');
    self._noteRelayedOut(msgId, nx); if (hop.net && self.net && self.net.gw && self.net.gw.rec) self.net.gw.rec.salto(msgId, content.length); // F-150
    var pr = content.length > 180 ? self.ackSystem.sendChunkedMessage(hop.deviceId, content, { dst: nx }, msgId, seq) : self.ackSystem.sendWithRetry(hop.deviceId, content, msgId, seq, Object.assign({ dst: nx }, /^net/i.test(String(hop.deviceId)) ? null : PUENTE_CORTO));
    // Seguridad 07-12 (hueco 5): sin custodia de ese puente, la ruta queda castigada (otra ruta o difusión); con ella, limpia
    var rel = self.relay;
    // 07-12 (btcerca K4): si mientras iba por el puente quedó listo el enlace directo, el reenvío directo de «listo» lo saltó (seguía en
    // vuelo): al terminar o fallar el envío por el puente se mira otra vez (después de que el envío deje de contar como en vuelo)
    var after = function() {
      setTimeout(function() {
        var dev = typeof self._bleReadyFor === 'function' ? self._bleReadyFor(nx) : null;
        if (dev && _normMac(dev) !== _normMac(hop.deviceId)) self._resendRelayedDirect(nx, dev);
      }, 0);
    };
    return Promise.resolve(pr).then(function(v) { if (rel && typeof rel.routeOk === 'function') rel.routeOk(nx, hop.via); self._bridgeWatch(msgId, nx, hop.via, vuelta || 1); after(); return v; }, function(e) {
      if (rel && typeof rel.routeFailed === 'function' && !(e && /bloquead|BLOCKED|FENIX/i.test(String(e.code || e.message)))) rel.routeFailed(nx, hop.via);
      after();
      throw e;
    });
  },

  // 07-12 (verificación): lo que salió por un puente se recuerda EN DISCO hasta su ✓✓ (antes solo en memoria). Con la custodia del
  // puente queda en ✓ y la vuelta de pendientes ya no lo manda: si la app se reiniciaba, este rescate (reenvío directo al volver a
  // ver al contacto) se perdía y el mensaje se quedaba en ✓ para siempre si el puente no llegaba a entregarlo.
  _noteRelayedOut(msgId, nexoId) {
    if (!msgId) return;
    var m = this._relayedOutMap();
    m.delete(msgId);
    m.set(msgId, { nx: _normId(nexoId), ts: Date.now() });
    while (m.size > RO_MAX) m.delete(m.keys().next().value);
    this._relayedOutSave();
  },
  _relayedOutMap() {
    var self = this;
    if (!self._relayedOut) self._relayedOut = new Map();
    if (!self._roLoadP) {
      var pl = _pl();
      self._roLoadP = Promise.resolve(pl && typeof pl.loadFromFile === 'function' ? pl.loadFromFile({ filename: RO_FILE }) : null).then(function(r) {
        var l = r && r.exists && r.content ? JSON.parse(r.content) : null, now = Date.now();
        (l && Array.isArray(l.l) ? l.l : []).forEach(function(e) {
          if (e && typeof e.id === 'string' && typeof e.nx === 'string' && now - (Number(e.ts) || 0) < RO_TTL_MS && !self._relayedOut.has(e.id)) self._relayedOut.set(e.id, { nx: _normId(e.nx), ts: Number(e.ts) });
        });
      }).catch(function() {}).then(function() { self._roLoaded = true; self._bridgeRearm(); });
    }
    return self._relayedOut;
  },
  // Una escritura por vuelta, siempre después de cargar lo de disco (si no, lo pisaría)
  _relayedOutSave() {
    var self = this, pl = _pl();
    if (!pl || typeof pl.saveToFile !== 'function' || self._roSaveP) return;
    self._relayedOutMap();
    self._roSaveP = self._roLoadP.then(function() {
      self._roSaveP = null;
      var l = []; self._relayedOut.forEach(function(v, id) { l.push({ id: id, nx: v.nx, ts: v.ts }); });
      return pl.saveToFile({ filename: RO_FILE, content: JSON.stringify({ v: 1, l: l }) }).catch(function() {});
    });
  },
  // ✓✓ o leído (ble_ack_resume._dispatchStatus): ya no hace falta rescatarlo
  _relayedOutDone(msgId) {
    if (this._brSinRuta) this._brSinRuta.delete(msgId);
    if (this._brTimers && this._brTimers.has(msgId)) { clearTimeout(this._brTimers.get(msgId)); this._brTimers.delete(msgId); }
    if (this._relayedOut && this._relayedOut.delete(msgId)) this._relayedOutSave();
  },

  // Prueba destructiva 3248 (F2-V1, grave: «un puente que confirma la custodia y tira el mensaje»): la custodia («lo guardo yo») dejaba el
  // mensaje en ✓ y ya nadie lo volvía a mandar salvo DIRECTO al volver a ver al contacto; sin internet (concierto), con el contacto solo
  // a varios saltos, se perdía en silencio. Ahora, tras la custodia se espera su ✓✓: si no llega en su plazo, ese puente queda castigado
  // (routeFailed: otra ruta o se busca camino) y el mensaje sale otra vez, mismo id (el destino lo cuenta una vez), por la ruta que haya
  // —o directo, o más tarde si ahora no hay ninguna—. El ✓ que ya se ve no cambia. Nunca se cierra un camino: el castigo es un rato.
  _bridgeWatch(msgId, nx, via, n) {
    var self = this;
    if (!msgId || !(n <= BR_MAX)) return;
    self._brTimers = self._brTimers || new Map();
    if (self._brTimers.has(msgId)) clearTimeout(self._brTimers.get(msgId));
    var base = (typeof window !== 'undefined' && Number(window.NEXO_BRIDGE_E2E_MS)) || BR_E2E_MS;
    self._brTimers.set(msgId, setTimeout(function() { self._brTimers.delete(msgId); self._bridgeCheck(msgId, nx, via, n); }, Math.min(base * Math.pow(2, n - 1), BR_TOPE_MS)));
    if (self._brTimers.size > RO_MAX) { var k = self._brTimers.keys().next().value; clearTimeout(self._brTimers.get(k)); self._brTimers.delete(k); }
  },
  // S10 (P-1, prueba 3341): la vigilancia era un setTimeout que no sobrevivía a reiniciar: lo que un puente custodió y tiró se quedaba
  // en ✓ para siempre. Al cargar la lista de disco (arranque; es el único sitio que la llama: S10 CAMBIOS revisora 05:08) se vuelve a armar,
  // una sola por id (c4: idempotente); si cambia la ruta, _bridgeCheck ya mira otra vez con la vigilancia en curso
  _bridgeRearm() {
    var self = this;
    if (!self._relayedOut || !self._roLoaded) return;
    self._brTimers = self._brTimers || new Map();
    self._relayedOut.forEach(function(v, id) { if (!self._brTimers.has(id)) self._bridgeWatch(id, v.nx, null, 1); });
  },
  // F-122: lo que un puente dijo guardar y no llegó, y al vencer su plazo no tenía otra ruta, sale en cuanto HAY una (antes esperaba al
  // plazo siguiente, el doble: 3, 6… 30 min con el camino ya abierto). Una vez por plazo vencido: rutas que van y vienen no lo repiten
  _bridgeHayRuta(nx) {
    var self = this, l = [];
    if (self._brSinRuta) self._brSinRuta.forEach(function(v, id) { if (v.nx === nx) l.push([id, v.n]); });
    l.forEach(function(x) { self._brSinRuta.delete(x[0]); self._bridgeCheck(x[0], nx, null, x[1]); });
  },
  // F-139: a quién hay que seguir buscándole camino por eso mismo (su ✓ no lo deja contar como pendiente). La búsqueda del plazo es UNA y puede
  // no salir (freno de 45 s) o perderse; se repite en el reloj de ble_relay (_periodic), con la espera creciente de discover (45 s a 10 min)
  _brPorBuscar() {
    var self = this, s = new Set();
    if (self._brSinRuta) self._brSinRuta.forEach(function(v) { if (!contactoBorrado(self, v.nx)) s.add(v.nx); });
    return Array.from(s);
  },
  _bridgeCheck(msgId, nx, via, n) {
    var self = this, ack = self.ackSystem, rel = self.relay;
    if (self._brSinRuta) self._brSinRuta.delete(msgId);
    if (!ack || (typeof ack.isDone === 'function' && ack.isDone(msgId))) return;
    if (contactoBorrado(self, nx)) { self._bridgeWatch(msgId, nx, via, n); return; } // F-78: no sale, pero se sigue mirando por si se vuelve a agregar
    if (!self._relayedOut || !self._relayedOut.has(msgId)) return; // ya con su ✓✓ (o caducó)
    // F-210: en llamada, repetirle lo viejo a quien no contesta (app dormida: su teléfono solo puede avisar) espera a que despierte o a colgar
    if (n >= 2 && typeof self._frenoEspera === 'function' && !self._frenoEsNuevo(msgId) && (self._appDuerme(nx) || !self._appOidaDesde(nx, Date.now() - 90000)) &&
      self._frenoEspera('rescate', nx, { id: msgId, nx: nx, via: via, n: n })) { self._bridgeWatch(msgId, nx, via, n); return; }
    if (via && rel && typeof rel.routeFailed === 'function') rel.routeFailed(nx, via);
    var otraVez = function() { self._bridgeWatch(msgId, nx, null, n + 1); };
    if (typeof self._isMsgInFlight === 'function' && self._isMsgInFlight(msgId)) { otraVez(); return; }
    // S10 (p1 validador 22:25): UN solo dueño de la espera por msgId: la misma entrada (nx|id) de _syncResent que usa la reoferta de
    // palomitas (_syncReofrecer/_syncApply). Si la sincronía lo acaba de reofrecer, aquí no sale; lo que sale aquí la apunta y la
    // sincronía no lo repite (antes los dos podían mandar el mismo id a la vez).
    var rs = ack._syncResent || (ack._syncResent = new Map()), rk = _normId(nx) + '|' + msgId, r0 = rs.get(rk), t0 = Date.now();
    if (r0 && t0 - r0.at < r0.wait) { otraVez(); return; }
    // S10 CAMBIOS (revisora 05:08, punto 5): solo se anota si algo SALE (antes se anotaba aunque no hubiera ruta y retrasaba la reoferta 60-120 s)
    var marca = function() { rs.set(rk, { at: t0, wait: Math.min(Math.max((r0 && r0.wait) || 60000, 60000) * 2, 30 * 60000) }); };
    var dev = typeof self._bleReadyFor === 'function' ? self._bleReadyFor(nx) : null;
    if (dev) { marca(); self._resendRelayedDirect(nx, dev); otraVez(); return; }
    var hop = rel && rel.relayHop(nx);
    if (!hop) { console.warn('[JUMP] ' + msgId + ' sin ✓✓ de ' + nx + (via ? ' tras la custodia de ' + via : '') + ': sin otra ruta ahora; se vuelve a mirar'); otraVez(); (self._brSinRuta = self._brSinRuta || new Map()).set(msgId, { nx: nx, n: n }); return; }
    _vaultLoadMessages(nx).then(function(msgs) {
      var m = (msgs || []).find(function(x) { return (x.msgId || x.messageId || x.id) === msgId; });
      if (!m || m.status === 'delivered' || m.status === 'read') { self._relayedOutDone(msgId); return null; }
      return _hydrateAttachments([m]).then(function(l) { return (l && l[0]) || m; });
    }).then(function(m) {
      if (!m) return;
      if (m.attachmentType && !m.attachmentPayload) { otraVez(); return; }
      var big = m.attachmentMeta && m.attachmentMeta.big;
      if (m.attachmentPayload && !big && /^(image|video|file)$/.test(m.attachmentType || '')) { otraVez(); return; } // (archivo: su propio camino)
      var txt = big ? JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: m.attachmentMeta })
        : (m.attachmentType ? JSON.stringify({ type: 'attachment', attachmentType: m.attachmentType, payload: m.attachmentPayload, meta: m.attachmentMeta || {} }) : (m.content || ''));
      if (!txt) return;
      console.warn('[JUMP] ' + msgId + ' sin ✓✓ de ' + nx + (via ? ' tras la custodia de ' + via : '') + ': sale otra vez por ' + hop.via);
      marca();
      return self._sendViaRelay(nx, txt, msgId, m.seq, n + 1).catch(function() { otraVez(); });
    }).catch(function() { otraVez(); });
  },

  // F-195: quedó listo un camino directo con nx. Lo que aún va por un puente (que puede haberse quedado sin internet: ~2,5 min hasta vencer) sale YA
  // también por el directo: UNA copia del mismo sobre, con el mismo id (el otro lo cuenta una vez). El envío por el puente sigue como estaba, y el
  // ✓✓ lo cierra, venga por donde venga. Una copia por envío y clase de camino. Solo textos y sobres: un archivo no se manda dos veces
  _copiaDirecta(nexoId, deviceId) {
    var self = this, nx = _normId(nexoId), ack = self.ackSystem, cl = (/^(lan|net)/i.exec(String(deviceId)) || ['bt'])[0].toLowerCase();
    if (!ack || !deviceId || !self._relayedOut || !self._relayedOut.size || contactoBorrado(self, nx)) return;
    var mira = function(id, ro, veces) {
      if (self._relayedOut.get(id) !== ro || (ack.isDone && ack.isDone(id))) return; // otro envío, o ya entregado
      var st = ack.outgoingStreams.get(id), pe = ack.pendingAcks.get(id), txt = null, por = null, seq;
      if (st && !st.aborted && st.type === 'chat' && st.meta && _normId(st.meta.dst) === nx) { txt = st.content; por = st.deviceId; seq = st.meta.seq; }
      else if (pe && !pe.raw && _normId(pe.dst) === nx) { txt = pe.content; por = pe.deviceId; seq = pe.seq; }
      if (typeof txt !== 'string') { // aún cifrándose para el puente: en cuanto acabe
        if (veces < COPIA_VECES && self._isMsgInFlight(id)) setTimeout(function() { mira(id, ro, veces + 1); }, COPIA_CADA_MS);
        else ro.dc[cl] = 0;
        return;
      }
      if (_normMac(por) === _normMac(deviceId) || !e2eAnyEncrypted(txt) || txt.length > (cl === 'bt' ? COPIA_MAX_BT : COPIA_MAX) || ack._bloqueado(deviceId, nx, id)) return;
      if (cl === 'net' ? !(self.net && (typeof self._netLlego === 'function' ? self._netLlego(nx) : self.net.canReach(nx))) : (cl === 'lan' ? !(self.lan && self.lan.canReach(nx)) : !self._bleReadyFor(nx))) { ro.dc[cl] = 0; return; }
      ro.d = Date.now();
      console.log('[JUMP] ' + id + ' espera a un puente: sale también directo a ' + nx); // i18n-ok: registro
      Promise.resolve(self._sendMessageNative(deviceId, txt, id, seq)).catch(function() { ro.dc[cl] = 0; });
    };
    self._relayedOut.forEach(function(ro, id) {
      if (ro.nx !== nx || !self._isMsgInFlight(id)) return;
      ro.dc = ro.dc || {}; if (ro.dc[cl]) return;
      ro.dc[cl] = 1; mira(id, ro, 0);
    });
  },

  _resendRelayedDirect(nexoId, deviceId) {
    var self = this, nx = _normId(nexoId);
    if (!self.ackSystem) return;
    self._relayedOutMap();
    if (contactoBorrado(self, nx)) return; // F-78
    if (!self._roLoaded) { self._roLoadP.then(function() { self._resendRelayedDirect(nexoId, deviceId); }); return; }
    if (!self._relayedOut.size) return;
    // 07-12 (btcerca K4, CI a306796): los 3 s son para no REPETIR un reenvío directo (varios «listo» seguidos), no para el envío por el
    // puente: antes se medían desde ese envío y lo que acababa de salir por el puente cuando el enlace directo quedaba listo (0,2 s
    // después) se saltaba y nadie lo volvía a mirar: si el puente no lo entregaba, el contacto no lo recibía
    var ids = [], gone = false, now = Date.now(), porNet = /^(net|gw):/i.test(String(deviceId || ''));
    self._relayedOut.forEach(function(v, id) {
      if (now - v.ts > RO_TTL_MS) { self._relayedOut.delete(id); gone = true; }
      else if (porNet && v.b && now - v.b < BUZON_OTRA_MS) return; // ya está entero en su buzón de archivos: falta que lo baje
      // F-217: a quien duerme, lo que ya se le reenvió directo no se repite en cada aviso de enlace: 1, 2, 4… 30 min, o ya al despertar (_suAppVuelve)
      else if (v.nx === nx && !(v.d && now - v.d < (v.dn && self._duermeSuApp && self._duermeSuApp(nx) ? Math.min(1800000, 60000 * Math.pow(2, v.dn - 1)) : 3000))) ids.push(id);
    });
    if (gone) self._relayedOutSave();
    if (!ids.length) return;
    // 01-12 (radiollamada.js L): en llamada por Bluetooth, el reenvío directo de lo que salió por un puente espera a colgar (al colgar lo
    // saca la vuelta de pendientes de _afterCallRadio: siguen sin ✓✓ en el almacén)
    if (deviceId && !/^(lan|net)/i.test(String(deviceId)) && typeof self._callRadioHold === 'function' && self._callRadioHold(nx, 'el reenvío directo de lo que salió por un puente')) return;
    // 2974 (diagnóstico del dueño 13:21: «salió por un puente sin ✓✓: se reenvía directo» ×3 en 1,5 s, cada vez leyendo 35 MB): si el
    // camino directo es Bluetooth y no hay Wi-Fi/internet con el contacto, un archivo que no cabe por Bluetooth no se lee del disco
    var btDev = !!(deviceId && !/^(lan|net)/i.test(String(deviceId)));
    // Z dormido d2/d3: con el Bluetooth a nx en pausa, el rescate directo por Bluetooth espera a la prueba (o a su señal de vida)
    if (btDev && typeof self._dormidoActivo === 'function' && self._dormidoActivo(nx)) { console.log('[JUMP] ' + nx + ' dormido: el reenvío directo por Bluetooth espera a la prueba'); return; }
    self._copiaDirecta(nx, deviceId); // F-195
    var better = !!((self.net && typeof self.net.canReach === 'function' && (typeof self._netLlego === 'function' ? self._netLlego(nx) : self.net.canReach(nx))) || (self.lan && typeof self.lan.canReach === 'function' && self.lan.canReach(nx)));
    _vaultLoadMessages(nx).then(function(msgs) {
      return _hydrateAttachments((msgs || []).filter(function(m) {
        var id = m.msgId || m.messageId || m.id;
        if (ids.indexOf(id) < 0) return false;
        if (m.status === 'delivered' || m.status === 'read') { self._relayedOutDone(id); return false; }
        if (btDev && !better && _tooBigForBt(m)) { console.log('[JUMP] ' + id + ' no cabe por Bluetooth: espera Wi-Fi/internet (sin leer del disco)'); return false; }
        // (lo que aún va por el puente lo vuelve a mirar _sendViaRelay al terminar o fallar ese envío)
        return !self._isMsgInFlight(id);
      }));
    }).then(function(list) {
      (list || []).forEach(function(m) {
        var id = m.msgId || m.messageId || m.id;
        // Ronda 2767: un adjunto sin sus datos (no se pudo leer) no sale como el texto "[adjunto]"
        if (m.attachmentType && !m.attachmentPayload) return;
        // 07-12: sigue apuntado hasta el ✓✓ (si la app se cierra a medio reenvío, al volver se rescata otra vez); la marca del reenvío
        // (d, solo en memoria) evita repetirlo en los próximos 3 s (varios «listo» seguidos del mismo enlace)
        var ro = self._relayedOut.get(id); if (ro) { ro.d = Date.now(); ro.dn = Math.min((ro.dn || 0) + 1, 6); }
        console.log('[JUMP] ' + id + ' salió por un puente sin ✓✓: se reenvía directo a ' + nx);
        // Como al enviarlo: fotos, vídeos y archivos como archivo; nota de voz, ubicación… como texto con el adjunto
        // dentro (antes la nota de voz salía como archivo); y a quién va (ronda 2766)
        var big = m.attachmentMeta && m.attachmentMeta.big;
        // F-278 (diag. S24 26-12 a 1-01: tres notas de voz, seis días sin llegar): por internet va al buzón de archivos, como al enviarla y al reenviarla
        // (ble_messages.js, 3224). Por trozos que se confirman solo avanzaba con las dos apps despiertas a la vez, y cada vez empezaba de cero
        var bz = porNet && !big && m.attachmentPayload && /^(image|video|file|audio)$/.test(m.attachmentType || '') && typeof self._fileToBlobMailbox === 'function'
          ? self._fileToBlobMailbox(nx, id, m.attachmentPayload, Object.assign({ type: m.attachmentType }, m.attachmentMeta || {}, { to: nx }), true) : null;
        if (bz) { if (ro) ro.b = Date.now(); Promise.resolve(bz).catch(function() { if (ro) ro.b = 0; }); return; }
        var asFile = m.attachmentPayload && !big && /^(image|video|file)$/.test(m.attachmentType || '');
        var txt = big ? JSON.stringify({ type: 'attachment', attachmentType: 'file', payload: 'big', meta: m.attachmentMeta })
          : (m.attachmentType ? JSON.stringify({ type: 'attachment', attachmentType: m.attachmentType, payload: m.attachmentPayload, meta: m.attachmentMeta || {} }) : (m.content || ''));
        var p = asFile
          ? self.ackSystem.sendFile(deviceId, id, m.attachmentPayload, Object.assign({ type: m.attachmentType }, m.attachmentMeta || {}, { to: nx }))
          : (txt.length > 180
            ? self.ackSystem.sendChunkedMessage(deviceId, txt, { to: nx }, id, m.seq)
            : self.ackSystem.sendWithRetry(deviceId, txt, id, m.seq, { to: nx }));
        p.catch(function() {});
      });
    }).catch(function() {});
  },

  _sendKxRouted(dst, request) {
    var self = this;
    var nx = _normId(dst);
    if (!nx || !self.relay) return;
    var key = 'r:' + nx + (request ? ':rq' : '');
    var now = Date.now();
    self._kxSentAt = self._kxSentAt || {};
    if (now - (self._kxSentAt[key] || 0) < 15000) return;
    self._kxSentAt[key] = now;
    initE2E().then(function() { return ratchetMyBundle(self._pqNeeded(nx)).catch(function() { return null; }); }).then(function(b2) {
      var pk = e2eMyPublicKey();
      if (!pk || !self.localNexoId) return;
      var pkt = { v: 1, type: 'kx', from: _normId(self.localNexoId), to: nx, pk: pk, msgId: 'kx_' + now, ss: 1, nt: 1, pv: 1, ph: ratchetPeerPqId(nx) }; // pv: D-10
      if (b2) pkt.b2 = b2;
      if (request) pkt.rq = 1;
      var bd = (typeof window !== 'undefined' && window.NEXO_BUILD) || ''; pkt.bd = /^\d{1,6}$/.test(String(bd)) ? String(bd) : 'dev'; // 3020
      // Seguridad 07-12: firmado como el kx directo (ble_keys._kxSign)
      return (typeof self._kxSign === 'function' ? self._kxSign(pkt) : Promise.resolve(pkt)).then(function() { return self._sealObj(nx, pkt); }).then(function(o) { self.relay.sendRouted(o); });
    }).catch(function() {});
  }
};
