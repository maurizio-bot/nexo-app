import { _normId, _isLanDevice, _isNetDevice } from './ble_ack_shared.js'; import { puedeSalir } from './bloqueo.js'; import { readReceiptsOn } from './chat_state.js'; import { notaCallado } from './leidos_repite.js';
// Reestructuración 07-12 (tamano.js): acuses juntos por Bluetooth (paquete «acks») y acuses que no salieron (3178), sacados de
// ble_ack.js sin cambios; se unen a BleAckSystem como sus métodos (_mixAck).
// 3178: acuses que no salieron (ver _rcptNote): por contacto como mucho, intentos de cada uno, vida, pausa entre vueltas por eventos
// de enlace, y espera tras una vuelta que no salió (sin evento de enlace)
var RCPT_MAX = 300, RCPT_TRIES = 8, RCPT_TTL_MS = 6 * 3600000, RCPT_GAP_MS = 4000;
var RCPT_WAIT_MS = [3000, 15000, 45000, 120000, 300000, 600000];
// Diag. S24 04-12 (esperas eternas, punto 4): ~30 acuses al S23 en 1 ms, cada uno un paquete con su cabecera (~200 letras): con MTU 23
// son cientos de escrituras seguidas y el enlace se atascaba. Los acuses de un mismo enlace que salen juntos (en ACK_BATCH_MS) van en UN
// paquete «acks» (cada uno con su firma, como antes), a quien dice entenderlo (kx ab:1); a los demás, uno por uno como siempre.
var ACK_BATCH_MS = 25, ACK_BATCH_CHARS = 1300;
export const ackRcpt = {
  // ===== Esperas eternas, punto 4: acuses juntos por Bluetooth (ver ACK_BATCH_MS) =====
  // ab:1 en su kx = entiende el paquete «acks» (ble_receive). Se guarda (al arrancar, lo atrasado sale en ráfaga antes de otro kx).
  markAckBatch(nexoId, on) {
    var nx = _normId(nexoId);
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    var set = this._abSet();
    if (!!on === set.has(nx)) return;
    if (on) set.add(nx); else set.delete(nx);
    try { localStorage.setItem('nexo_ack_batch', JSON.stringify(Array.from(set).slice(-500))); } catch (e) {}
  },
  _abSet() {
    if (!this._abPeers) {
      this._abPeers = new Set();
      try { var a = JSON.parse(localStorage.getItem('nexo_ack_batch') || '[]'); if (Array.isArray(a)) a.forEach((x) => { if (/^nx[0-9a-z]{8}$/.test(x)) this._abPeers.add(x); }); } catch (e) {}
    }
    return this._abPeers;
  },
  _ackBatchOk(deviceId, nx) {
    return !_isLanDevice(deviceId) && !_isNetDevice(deviceId) && !!nx && this._abSet().has(nx) && (typeof window === 'undefined' || !window.NEXO_ACK_SUELTOS); // NEXO_ACK_SUELTOS: contraprueba
  },
  _ackBatchAdd(deviceId, obj) {
    var self = this;
    if (!this._abQ) this._abQ = new Map();
    var q = this._abQ.get(deviceId);
    if (!q) { q = { items: [], timer: null }; this._abQ.set(deviceId, q); }
    return new Promise(function(resolve) {
      q.items.push({ obj: obj, resolve: resolve });
      if (!q.timer) q.timer = setTimeout(function() { q.timer = null; self._abQ.delete(deviceId); self._ackBatchFlush(deviceId, q.items); }, ACK_BATCH_MS);
    });
  },
  _ackBatchFlush(deviceId, items) {
    var self = this, ble = this.ble, groups = [], cur = null, len = 0;
    var itemOf = function(o) { var it = { t: o.type === 'read_receipt' ? 'r' : 'a', m: o.msgId }; if (o.a) it.a = o.a; if (o.got === 1) it.g = 1; if (o.p) it.p = o.p; return it; };
    items.forEach(function(e) {
      var n = JSON.stringify(itemOf(e.obj)).length + 1;
      if (!cur || len + n > ACK_BATCH_CHARS) { cur = []; groups.push(cur); len = 80; }
      cur.push(e); len += n;
    });
    groups.forEach(function(g) {
      var json = g.length === 1 ? JSON.stringify(g[0].obj)
        : JSON.stringify({ v: 1, type: 'acks', from: g[0].obj.from, ts: Date.now(), l: g.map(function(e) { return itemOf(e.obj); }) });
      if (g.length > 1) console.log('[ACUSE] ' + g.length + ' confirmaciones juntas en un paquete a ' + deviceId + ' (' + json.length + ' car.)');
      var p = (ble && ble._sendMessageNative) ? ble._sendMessageNative(deviceId, json, null) : Promise.resolve({ sent: false });
      p.then(function(r) { g.forEach(function(e) { e.resolve(r); }); }, function() { g.forEach(function(e) { e.resolve({ sent: false }); }); });
    });
  },
  // Llegó un paquete «acks»: cada confirmación se comprueba y se aplica como si hubiera llegado sola (misma firma, mismas reglas)
  processAckBatch(msg, deviceId) {
    if (!msg || !Array.isArray(msg.l) || typeof msg.from !== 'string') return false;
    var self = this;
    msg.l.slice(0, 60).forEach(function(it) {
      if (!it || typeof it.m !== 'string' || !it.m || it.m.length > 100) return;
      var o = { v: 1, type: it.t === 'r' ? 'read_receipt' : 'ack', msgId: it.m, from: msg.from, ts: msg.ts };
      if (typeof it.a === 'string') o.a = it.a;
      if (it.g === 1) o.got = 1;
      if (it.p > 0) o.p = it.p; // F-223
      self.processIncomingAck(JSON.stringify(o), deviceId);
    });
    return true;
  },
  // ===== 3178 (ciudad 17-11: 41 «leído» que no volvían y grupos en ✓ con todos los miembros servidos) =====
  // Un acuse (entregado/leído) es un paquete de UN intento y el emisor no reintenta lo que ya dejó en un relé (✓) ni lo ya entregado
  // (✓✓ gris): si el acuse no salía (sin internet justo al leer, relés que no contestan o lo rechazan, el puente en su tope, enlace
  // caído) se perdía para siempre. Ahora el que no sale queda apuntado y vuelve a salir por el camino que haya (Wi-Fi, internet en
  // línea, Bluetooth listo, su buzón de internet o Jump): a los 3 s, 15 s, 45 s, 2, 5 y 10 min, y antes si aparece un camino NUEVO
  // con ese contacto (cada evento de enlace llama a _resendPendingMessages; por el mismo camino espera su turno, sin inundar). Con
  // tope: RCPT_TRIES intentos, RCPT_MAX por contacto, RCPT_TTL_MS de vida. Un acuse repetido no hace daño (el emisor deduplica por
  // tipo+id). Formato y firma (C1) iguales.
  _rcptLinkReady(deviceId) {
    var st = (deviceId && this.ble && typeof this.ble._getDeviceState === 'function') ? this.ble._getDeviceState(deviceId) : null;
    return !!st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready'); // BLE_STATES.READY_TO_CHAT / NOTIFICATIONS_READY
  },
  _rcptState(nx) {
    if (!this._rcptSt) this._rcptSt = new Map();
    var s = this._rcptSt.get(nx);
    if (!s) { s = { timer: null, n: 0, at: 0, next: 0, via: null }; this._rcptSt.set(nx, s); }
    return s;
  },
  _rcptNote(nx, type, msgId, extra, ok) {
    if (!/^nx[0-9a-z]{8}$/.test(nx || '') || !msgId) return;
    var key = type + ':' + msgId, m = this._rcpt && this._rcpt.get(nx);
    if (ok) {
      if (m && m.delete(key) && !m.size) { this._rcpt.delete(nx); this._rcptReset(nx); }
      return;
    }
    if (!this._rcpt) this._rcpt = new Map();
    if (!m) { m = new Map(); this._rcpt.set(nx, m); }
    if (!m.has(key)) {
      m.set(key, { type: type, msgId: msgId, extra: extra && extra.got === 1 ? { got: 1 } : null, tries: 0, at: Date.now() });
      while (m.size > RCPT_MAX) m.delete(m.keys().next().value);
    }
    this._rcptArm(nx);
  },
  _rcptArm(nx) {
    var self = this, s = this._rcptState(nx);
    if (s.timer) return;
    var wait = RCPT_WAIT_MS[Math.min(s.n, RCPT_WAIT_MS.length - 1)];
    s.n++; s.next = Date.now() + wait;
    s.timer = setTimeout(function() { s.timer = null; self.flushReceipts(nx, 'reintento', true); }, wait);
  },
  _rcptReset(nx) { var s = this._rcptState(nx); clearTimeout(s.timer); s.timer = null; s.n = 0; s.next = 0; s.via = null; },
  // El camino de AHORA para un acuse: el más rápido directo; si no, su buzón de internet (queda guardado en el relé); si no, Jump
  _rcptPath(nx) {
    var b = this.ble;
    if (!b) return null;
    if (b.lan && typeof b.lan.canReach === 'function' && (typeof b._caminoListo === 'function' ? b._caminoListo(nx, 'lan') : b.lan.canReach(nx))) return { dev: 'lan:' + nx, via: 'Wi-Fi' };
    var net = b.net;
    if (net && typeof net.canReach === 'function' && (typeof b._caminoListo === 'function' ? b._caminoListo(nx, 'net') : net.canReach(nx))) return { dev: 'net:' + nx, via: 'internet' };
    var bt = typeof b._bleReadyFor === 'function' ? b._bleReadyFor(nx) : null;
    if (bt) return { dev: bt, via: 'Bluetooth' };
    if (net && typeof net.mailboxOk === 'function' && net.mailboxOk(nx)) return { dev: 'net:' + nx, via: 'su buzón de internet' }; // i18n-ok: registro
    if (b.relay && typeof b.relay.relayHop === 'function' && b.relay.relayHop(nx)) return { dev: null, route: true, via: 'Jump' };
    return null;
  },
  // Un acuse sin enlace listo al momento (p. ej. el «leído» al abrir el chat): sale ya por el camino que haya o queda apuntado
  queueReceipt(type, nexoId, msgId, extra) {
    var nx = _normId(nexoId);
    if (!/^nx[0-9a-z]{8}$/.test(nx) || !msgId) return;
    var path = this._rcptPath(nx);
    if (!path) { if (type === 'read_receipt') this._lrNota(nx, msgId, ''); this._rcptNote(nx, type, msgId, extra, false); return; }
    return type === 'read_receipt' ? this.sendReadReceipt(path.dev, msgId, path.route ? nx : undefined) : this.sendAck(path.dev, msgId, path.route ? nx : undefined, extra);
  },
  // Volver a mandar los acuses de ese contacto que no salieron (lo pide cada evento de enlace; force: el temporizador)
  flushReceipts(nexoId, why, force) {
    this._lrCarga(); // F-113: los «leído» que quedaron sin salir al cerrar la app
    var self = this, nx = _normId(nexoId), m = this._rcpt && this._rcpt.get(nx);
    if (!m || !m.size) return 0;
    var now = Date.now(), s = this._rcptState(nx);
    if (!force && now - s.at < RCPT_GAP_MS) return 0;
    var path = this._rcptPath(nx);
    if (!path) return 0; // sin camino: espera al próximo evento de enlace
    if (!force && path.via === s.via && now < s.next) return 0; // por el mismo camino que ya falló: espera su turno
    s.at = now; s.via = path.via;
    if (!readReceiptsOn()) { // F-153: se apagaron las confirmaciones con «leído» aún sin salir: ya no salen, ni si se vuelven a encender
      m.forEach(function(e, k) { if (e.type === 'read_receipt') { m.delete(k); self._lrQuita(nx, e.msgId); notaCallado(nx, e.msgId); } });
    }
    var list = [], dropped = 0;
    m.forEach(function(e, k) { if (!puedeSalir(nx, e.msgId)) return; if (++e.tries > RCPT_TRIES || now - e.at > RCPT_TTL_MS) { m.delete(k); dropped++; } else list.push(e); });
    if (dropped) console.warn('[ACUSE] ' + dropped + ' confirmación(es) para ' + nx + ' no salieron tras ' + RCPT_TRIES + ' intentos: se dejan');
    if (!m.size) { this._rcpt.delete(nx); this._rcptReset(nx); }
    if (!list.length) return 0;
    console.log('[ACUSE] ' + list.length + ' confirmación(es) para ' + nx + ' que no salieron: van ahora por ' + path.via + ' (' + why + ')');
    list.forEach(function(e) {
      if (e.type === 'read_receipt') self.sendReadReceipt(path.dev, e.msgId, path.route ? nx : undefined);
      else self.sendAck(path.dev, e.msgId, path.route ? nx : undefined, e.extra);
    });
    return list.length;
  }
};
