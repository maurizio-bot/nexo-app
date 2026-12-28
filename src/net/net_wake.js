import { wakePost, toqueSalio, toqueRepite } from './wake_post.js';
import { _netHeldNx } from '../ui/ble_helpers.js';
import { isBlocked } from '../ui/bloqueo.js';
import { DEFAULT_SENDER, _nid, CALL_WAKE_MIN_MS, WAKE_MIN_MS, WAKE_DEG_MIN_MS, XFER_WAKE_MIN_MS, _plugin } from './net_link_shared.js';
// Métodos de NetLink: DESPERTAR: el toque (FCM) a un teléfono dormido y mantenerlo despierto en una transferencia.
// Reestructuración 15-11: movidos TAL CUAL desde net_link.js, que los une a la clase (como métodos normales).
var SEAL_ASK_MS = 6 * 3600000, SEAL_RETRY_MS = [60000, 120000, 300000], SEAL_RETRY_MAX_MS = 30 * 60000, SEAL_TOPE_MS = 20000, SEAL_LOOK_MS = [20000, 120000];
// SEG-1 (07-12): boleto del toque por contacto (push-sender/cloudflare/worker.js). Periodo de 30 días; el boleto caduca 4–5 periodos
// después (120–150 días; el enviador no acepta más de 160): uno nuevo viaja en cada saludo y mensaje nuevo, así que un contacto activo
// nunca se queda con uno caducado, y uno filtrado deja de valer solo.
var TK_PERIOD_S = 30 * 86400, TK_AHEAD = 5, TK_RE = /^[A-Za-z0-9_-]{40,64}$/;
function _b64u(bytes) { var b = ''; for (var i = 0; i < bytes.length; i++) b += String.fromCharCode(bytes[i]); return btoa(b).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
function _unb64u(s) { var raw = atob(String(s).replace(/-/g, '+').replace(/_/g, '/')); var b = new Uint8Array(raw.length); for (var i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i); return b; }
async function _hmac16(kB64u, msg) {
  var key = await crypto.subtle.importKey('raw', _unb64u(kB64u), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return _b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(msg))).subarray(0, 16));
}
async function _cid(me, nx) { var h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('nexo-wake-cid1|' + me + '|' + nx))); var o = ''; for (var i = 0; i < 8; i++) o += (h[i] < 16 ? '0' : '') + h[i].toString(16); return o; }
export const netWake = {

  // F-161: con la app a la vista escucha ella, no el nativo: si un rato después del toque ya oyó a un relé, se lo dice, y el toque guardado (a los
  // 200 s) no despierta otra vez. Con los relés callados, o sin número (el guardado, un servicio de antes), nada: el guardado despierta
  _toqueOido(pl, n) {
    var self = this, t0 = Date.now(), k = Number(n) || 0;
    if (!(k > 0) || !pl || typeof pl.toqueOido !== 'function') return;
    setTimeout(function() {
      var oyo = false; self.relays.forEach(function(r) { if (!r.gw && r.open && r.ws && (r.rxAt || 0) > t0) oyo = true; });
      if (oyo) try { Promise.resolve(pl.toqueOido({ n: k })).catch(function() {}); } catch (e) {}
    }, (typeof window !== 'undefined' && window.NEXO_TOQUE_OIDO_MS) || 15000);
  },
  // 14A (decisión del dueño 23-11, auditoría T-P1): el «toque» sellado. Lo que se comparte con los contactos para despertar este
  // teléfono es su SELLO (s1.…, el token cifrado por el enviador), no el token: el enviador manda el sello SOLO al propio teléfono (por
  // FCM, lo guarda el nativo) y, cuando exija toques sellados, nadie que no sea contacto podrá gastarle batería. Sin sello aún (enviador
  // viejo, sin red), se sigue con el token como siempre y se pide el sello como mucho cada 6 h: nunca se deja de poder despertar.
  _wakeSeal(ft) {
    var self = this;
    if (ft && typeof ft.deg === 'boolean') self._setFcmDeg(ft.deg);
    if (!ft || !ft.token) return;
    if (ft.sealed) {
      if (self.fcmToken !== ft.sealed) { self.fcmToken = ft.sealed; self._wkTk = null; console.log('[NET] Toque sellado: a los contactos va el sello, no el token'); } // i18n-ok: registro
      // SEG-1: con la llave de boletos, cada contacto recibe SU boleto (el sello general queda solo de respaldo para los que aún no lo tienen)
      var sk = TK_RE.test(String(ft.sk || '')) ? ft.sk : '';
      if (sk !== (self._wakeK || '')) { self._wakeK = sk; self._wkTk = null; if (sk) console.log('[NET] Toque por contacto: cada contacto recibe su boleto'); } // i18n-ok: registro
      if (sk) self._wakeRevokeFlush();
      return;
    }
    // S11 (14A, diseño 16 E3): sin sello, el token crudo ya NO se comparte (cualquiera con él podía gastarle batería al teléfono sin
    // pasar por el enviador); sin sello no hay toque: lo cubre el buzón. Se guarda aparte solo para pedir el sello.
    self._rawTok = ft.token;
    if (self.fcmToken && self.fcmToken.indexOf('s1.') !== 0) self.fcmToken = '';
    var url = self.senderUrl(), now = Date.now(), st = self.state || {};
    // S11 (revisora 05:31, a): un token NUEVO no espera las 6 h del anterior; si llega mientras se pide otro, se pide al terminar
    if (!url || now - (Number(st.sealAskAt) || 0) < SEAL_ASK_MS && (self._sealOkTok == null || self._sealOkTok === ft.token)) return;
    if (self._sealBusy) return;
    var f = (typeof self.wakeFetch === 'function' && self.wakeFetch()) || (typeof fetch === 'function' ? fetch : null);
    if (!f) return;
    // S11 CAMBIOS (revisora 05:05): `sealAskAt` solo con respuesta 2xx; si el enviador no contesta (caído, sin red) se reintenta con
    // retroceso 1 → 2 → 5 min y luego cada 30 min mientras siga sin sello, sin esperar a reiniciar la app (antes: 6 h sin poder despertar).
    self._sealBusy = true;
    var tok = ft.token, otro = function() { if (self._rawTok && self._rawTok !== tok && !self.fcmToken) self._wakeSeal({ token: self._rawTok }); };
    var retry = function(why) {
      self._sealBusy = false; if (self._rawTok !== tok) return otro(); var n = self._sealFails = (self._sealFails || 0) + 1, d = (self._sealRetryMs || SEAL_RETRY_MS)[n - 1] || SEAL_RETRY_MAX_MS;
      console.log('[NET] Sello del toque: el enviador no lo dio (' + why + '); reintento en ' + Math.round(d / 1000) + ' s'); // i18n-ok: registro
      clearTimeout(self._sealRetryT);
      self._sealRetryT = setTimeout(function() { if (!self.fcmToken && self._rawTok === tok) self._wakeSeal({ token: tok }); }, d);
    };
    // S11 (revisora 05:31, b): tope de 20 s al pedido; sin respuesta en ese tiempo cuenta como fallo y entra al reintento
    Promise.race([Promise.resolve().then(function() { return f(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ seal: tok }) }); }),
      new Promise(function(_, no) { setTimeout(function() { no(new Error('tope')); }, self._sealTopeMs || SEAL_TOPE_MS); })])
      .then(function(res) {
        var code = (res && res.status) || 0;
        if (code < 200 || code >= 300) return retry(code || '?');
        self._sealBusy = false; self._sealFails = 0; clearTimeout(self._sealRetryT);
        st.sealAskAt = Date.now(); self._sealOkTok = tok; if (typeof self._saveState === 'function') self._saveState();
        console.log('[NET] Sello del toque pedido al enviador (' + code + '): llega por FCM al nativo'); // i18n-ok: registro
        otro();
      }, function() { retry('sin respuesta'); });
    SEAL_LOOK_MS.forEach(function(ms) {
      setTimeout(function() {
        var pl = _plugin();
        if (!pl || typeof pl.getFcmToken !== 'function' || self._rawTok !== ft.token || self.fcmToken) return; // (ya sellado)
        Promise.resolve(pl.getFcmToken()).then(function(x) { if (x && x.token === ft.token && x.sealed) self._wakeSeal(x); }, function() {});
      }, ms);
    });
  },

  // SEG-1: MI boleto del toque para el contacto nx (síncrono: lo que hay calculado). Si aún no está calculado (o no hay llave de boletos:
  // enviador viejo), el sello general como antes: nunca se deja de poder despertar. Lo calcula _wakeTicketWarm (los envíos lo esperan).
  _myWakeFor(nx) {
    nx = _nid(nx);
    if (_netHeldNx(nx)) return ''; // S-7: su clave llegó por internet y no se ha aceptado: aún no recibe con qué despertarme
    if (isBlocked(nx)) return ''; // S-10: a un bloqueado, ninguno
    var c = this._wkTk && this._wkTk.get(nx), p = Math.floor(Date.now() / 1000 / TK_PERIOD_S), ep = this._wakeEp(nx);
    if (c && c.p === p && c.ep === ep) return c.t;
    if (this._wakeK) this._wakeTicketWarm(nx).catch(function() {});
    return this.fcmToken;
  },
  // En cualquier sobre a nx: su boleto si aún no le di el de este periodo (los avisos de presencia ya no llevan el sello general)
  _wakeFields(nx, body) {
    try {
      if (!this._wakeK || body.f) return;
      var t = this._myWakeFor(nx), st = this.state, s = st.wkSent || (st.wkSent = {});
      if (typeof t !== 'string' || t.indexOf('s2.') !== 0 || s[_nid(nx)] === t) return;
      body.f = t; s[_nid(nx)] = t; this._saveState();
    } catch (e) {}
  },
  _wakeEp(nx) { var e = this.state && this.state.wakeEp; return (e && Number(e[_nid(nx)])) || 0; },
  async _wakeTicketWarm(nx) {
    nx = _nid(nx);
    var k = this._wakeK, sealed = this.fcmToken, me = this.me && this.me();
    if (!k || !me || !nx || typeof sealed !== 'string' || sealed.indexOf('s1.') !== 0 || !(crypto && crypto.subtle)) return '';
    var p = Math.floor(Date.now() / 1000 / TK_PERIOD_S), ep = this._wakeEp(nx);
    var c = this._wkTk && this._wkTk.get(nx);
    if (c && c.p === p && c.ep === ep) return c.t;
    var cid = await _cid(_nid(me), nx), exp = (p + TK_AHEAD) * TK_PERIOD_S;
    var t = 's2.' + sealed.slice(3) + '.' + cid + '.' + ep + '.' + exp + '.' + await _hmac16(k, 'nexo-wake-t2|' + cid + '|' + ep + '|' + exp);
    if (this._wakeK !== k || this.fcmToken !== sealed) return '';
    (this._wkTk || (this._wkTk = new Map())).set(nx, { p: p, ep: ep, t: t });
    return t;
  },
  // SEG-1: al BORRAR un contacto su boleto deja de valer: época nueva para él (si vuelve, recibe uno nuevo) y se pide al enviador que
  // retire los de antes. Sin red o sin llave aún, queda apuntado y se manda en cuanto se pueda (_wakeRevokeFlush).
  wakeRevoke(nx) {
    nx = _nid(nx); if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    var st = this.state || (this.state = {}), e = st.wakeEp || (st.wakeEp = {});
    e[nx] = (Number(e[nx]) || 0) + 1;
    var q = st.wakeRvQ || (st.wakeRvQ = {}); q[nx] = e[nx];
    if (this._wkTk) this._wkTk.delete(nx);
    if (typeof this._saveState === 'function') this._saveState();
    console.log('[NET] Contacto borrado o bloqueado: su boleto del toque se retira'); // i18n-ok: registro
    this._wakeRevokeFlush();
  },
  _wakeRevokeFlush() {
    var self = this, st = this.state || {}, q = st.wakeRvQ, k = this._wakeK, sealed = this.fcmToken, url = this.senderUrl(), me = this.me && this.me();
    if (!q || !k || !url || !me || typeof sealed !== 'string' || sealed.indexOf('s1.') !== 0 || self._rvBusy) return;
    var f = (typeof self.wakeFetch === 'function' && self.wakeFetch()) || (typeof fetch === 'function' ? fetch : null);
    if (!f) return;
    var nxs = Object.keys(q); if (!nxs.length) return;
    self._rvBusy = true;
    Promise.all(nxs.map(function(nx) {
      var ep = q[nx];
      return _cid(_nid(me), nx).then(function(cid) {
        return _hmac16(k, 'nexo-wake-r2|' + cid + '|' + ep).then(function(m) {
          return f(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ revoke: sealed, cid: cid, ep: ep, m: m }) });
        });
      }).then(function(res) {
        // 200 = retirado; 400/403 = el enviador no lo acepta (otro sello): no se reintenta para siempre. Opaco/red: se reintenta
        var stc = res && res.status;
        if ((stc >= 200 && stc < 300) || stc === 400 || stc === 403) { if (q[nx] === ep) delete q[nx]; }
      }, function() {});
    })).then(function() { self._rvBusy = false; if (typeof self._saveState === 'function') self._saveState(); }, function() { self._rvBusy = false; });
  },

  // «Borrar mis datos de internet» (dueño 27-12): el enviador borra el toque que tenga guardado para este teléfono. → 'borrado' | 'nada' (este
  // teléfono no usa el servicio) | 'fallo' (sin red, o un enviador que no conoce la petición: nunca se da por hecho)
  async avisosBorrar() {
    var k = this._wakeK, sealed = this.fcmToken, url = this.senderUrl(), dif = 0;
    if (!sealed && !this._rawTok) return 'nada';
    var f = (typeof this.wakeFetch === 'function' && this.wakeFetch()) || (typeof fetch === 'function' ? fetch : null);
    if (!k || !url || !f || typeof sealed !== 'string' || sealed.indexOf('s1.') !== 0) return 'fallo';
    try {
      for (var i = 0; i < 2; i++) {
        var ts = Math.floor(Date.now() / 1000) + dif, m = await _hmac16(k, 'nexo-wake-b1|' + ts);
        var res = await Promise.race([f(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ borra: sealed, ts: ts, m: m }) }),
          new Promise(function(_, no) { setTimeout(function() { no(new Error('tope')); }, SEAL_TOPE_MS); })]);
        var d = await res.json().catch(function() { return {}; });
        if (res.status === 403 && Number.isInteger(d.ahora)) { dif = d.ahora - Math.floor(Date.now() / 1000); continue; } // reloj del teléfono mal
        return res.status === 200 && d.borrado === true ? 'borrado' : 'fallo';
      }
    } catch (e) { console.log('[NET] Borrar el toque guardado: el enviador no contestó (' + (e && e.message) + ')'); } // i18n-ok: registro
    return 'fallo';
  },

  // F-76b: credenciales de 1 h del servidor de paso (contrato: push-sender/cloudflare/worker.js). Prueba que es un teléfono de la app con la
  // llave de boletos. Resuelve { u, exp, iceServers } o null (sin sello, sin red, tope, servicio sin configurar, «Usar Tor siempre»).
  async turnPide() {
    var k = this._wakeK, sealed = this.fcmToken, url = this.senderUrl(), dif = 0;
    if (!k || !url || typeof sealed !== 'string' || sealed.indexOf('s1.') !== 0 || typeof fetch !== 'function') return null;
    try {
      for (var i = 0; i < 2; i++) {
        if (this.torAlways()) return null;
        var ts = Math.floor(Date.now() / 1000) + dif + i, m = await _hmac16(k, 'nexo-turn-t1|' + ts);
        var res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ turn: sealed, ts: ts, m: m }) });
        var d = await res.json().catch(function() { return {}; });
        if (res.status === 403 && Number.isInteger(d.ahora)) { dif = d.ahora - Math.floor(Date.now() / 1000); continue; } // reloj del teléfono mal, o dos en el mismo segundo
        if (res.status !== 200 || !Array.isArray(d.iceServers)) return null;
        var ice = d.iceServers.slice(0, 6).filter(function(s) { return s && [].concat(s.urls || []).length && [].concat(s.urls).every(function(x) { return /^(stun|turns?):/.test(x); }); });
        var c = ice.find(function(s) { return s.username && s.credential; });
        return c ? { u: String(c.username), exp: Date.now() + (Number(d.ttl) || 0) * 1000, iceServers: ice } : null;
      }
    } catch (e) { console.log('[NET] Servidor de paso: no contestó (' + (e && e.message) + ')'); } // i18n-ok: registro
    return null;
  },
  // Al colgar: la credencial u se anula y el tiempo no usado vuelve al tope (si no sale, caduca sola en 1 h)
  async turnFin(u) {
    var k = this._wakeK, sealed = this.fcmToken, url = this.senderUrl();
    var f = (typeof this.wakeFetch === 'function' && this.wakeFetch()) || (typeof fetch === 'function' ? fetch : null);
    if (!k || !url || !f || typeof sealed !== 'string' || sealed.indexOf('s1.') !== 0) return;
    try {
      var ts = Math.floor(Date.now() / 1000), m = await _hmac16(k, 'nexo-turn-e1|' + ts + '|' + u);
      await f(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=UTF-8' }, body: JSON.stringify({ turnEnd: sealed, ts: ts, u: u, m: m }) });
    } catch (e) {}
  },

  // FCM «despertador» (#87, Fase 2): URL del enviador (Cloud Function del dueño). Por defecto la estándar del proyecto;
  // se puede cambiar (setSender) si el despliegue da otra. Vacía = despertador apagado (no se piden toques).
  // Fase 1 (contrato B.5.6): ¿los toques de ESTE teléfono llegan degradados? (lo mide el nativo al recibirlos). Se anuncia en el saludo (td).
  _setFcmDeg(deg) {
    deg = !!deg; if (deg === !!this.fcmDeg) return;
    this.fcmDeg = deg;
    console.log('[WAKE] Mis toques FCM ' + (deg ? 'llegan DEGRADADOS (Android los bajó a prioridad normal): se lo digo a mis contactos' : 'vuelven a llegar con prioridad alta')); // i18n-ok: registro
  },
  senderUrl() { return (this.state.senderUrl != null) ? this.state.senderUrl : DEFAULT_SENDER; },
  setSender(url) { this.state.senderUrl = String(url == null ? '' : url); this._saveState(); },
  // Pide al enviador que dispare el «toque» de Google al token del contacto. SOLO viaja el token (nunca el contenido);
  // el mensaje ya va cifrado por el camino normal. Defensivo: si no hay token/enviador o falla la red, no pasa nada.
  _wake(nx, isCall, why) {
    try {
      var peer = this.peers.get(_nid(nx)); if (!peer || !peer.fcmToken) return;
      var url = this.senderUrl(); if (!url) return;
      if (typeof fetch !== 'function') return;
      var viaGw = this.gwOnly(); // sin internet propio: el «toque» lo pide el puente (gw_link.js)
      // M1 (auditoría 28-10): throttle por par — como mucho un toque cada WAKE_MIN_MS (una ráfaga de textos despierta
      // una sola vez; NetBg ya baja el resto en esa sesión). #130 (dueño 30-10): una llamada tiene su propio throttle
      // (CALL_WAKE_MIN_MS), más corto y aparte, para que SIEMPRE despierte aunque un texto reciente haya gastado el de
      // textos (el informe «al llamar no siempre despierta»); dos ofertas pegadas siguen pidiendo un solo toque.
      var now = Date.now();
      if (isCall) {
        if (peer._callWakeAt && (now - peer._callWakeAt) < CALL_WAKE_MIN_MS) return;
        peer._callWakeAt = now;
      } else {
        if (peer._wakeAt && (now - peer._wakeAt) < (peer.fcmDeg ? WAKE_DEG_MIN_MS : WAKE_MIN_MS)) return;
        // F11 (dueño 16-12): sus toques llegan degradados → como mucho 1 por minuto (WAKE_DEG_MIN_MS arriba), pero NUNCA callar 30 min:
        // cada pendiente nuevo vuelve a tocar pasado el minuto (el cupo de FCM se cuida con el ritmo, no con el silencio).
        peer._wakeAt = now;
      }
      var self = this;
      if (why) console.log('[WAKE] toque a ' + _nid(nx) + ' (' + why + '): que su app esté despierta antes de que salga algo pesado'); // i18n-ok
      if (viaGw) { this.gw.wake(peer.fcmToken); return; }
      wakePost(url, peer.fcmToken, typeof this.wakeFetch === 'function' ? this.wakeFetch() : undefined)
        .then(function(res) {
          // 3245 (dueño 18-11): que el diagnóstico diga si el toque salió de verdad (antes no quedaba rastro)
          if (why) console.log('[WAKE] toque a ' + _nid(nx) + (res.opaque ? ': salió (el enviador no deja leer su respuesta)' : ': el enviador contestó ' + res.status)); // i18n-ok
          // 404 = token caducado/desregistrado: lo olvidamos para pedir uno nuevo en el próximo saludo
          if (res && res.status === 404) { peer.fcmToken = ''; if (self.state.peerFcm) { delete self.state.peerFcm[_nid(nx)]; self._saveState(); } }
          peer._toqueFallo = toqueRepite(peer._toqueFallo, toqueSalio(res), Date.now());
        })
        .catch(function(e) { peer._toqueFallo = toqueRepite(peer._toqueFallo, 'mal', Date.now()); if (why) console.warn('[WAKE] toque a ' + _nid(nx) + ': no salió (' + ((e && e.message) || 'red') + ')'); }); // i18n-ok
    } catch (e) {}
  },

  // F-100: el último toque a este contacto no salió (servicio caído, sin cupo o sin alcance) y ya toca repetirlo. Lo pregunta el repaso de
  // pendientes (_tickWakePending), que antes mira si sigue habiendo algo sin entregar.
  toqueRepetir(nexoId) {
    var peer = this.peers.get(_nid(nexoId)), f = peer && peer._toqueFallo;
    return !!(f && Date.now() >= f.en);
  },

  // #dueño 06-11 — LATIDO de despertador para un archivo grande por internet. Mientras una transferencia por internet
  // está EN CURSO pero NO avanza (típico: el que recibe tiene la app dormida y por eso no confirma los trozos), se le
  // re-dispara el «toque» para que su app vuelva, siga recibiendo y confirme. Tiene su PROPIO throttle (XFER_WAKE_MIN_MS,
  // bucket _xferWakeAt), aparte del de textos y del de llamadas: como mucho un toque cada 15 s, así que es barato (no
  // gasta la cuota de FCM) y, en cuanto el envío vuelve a fluir, deja de haber timeouts → deja de haber toques. SOLO el
  // token viaja (como _wake), nunca el contenido. Lo llama ble_ack.js en cada window-timeout de un archivo por net:.
  wakeKeepAlive(nexoId) {
    try {
      var nx = _nid(nexoId);
      var peer = this.peers.get(nx); if (!peer || !peer.fcmToken) return false;
      var url = this.senderUrl(); if (!url) return false;
      if (typeof fetch !== 'function') return false;
      var minMs = (typeof window !== 'undefined' && Number(window.NEXO_XFER_WAKE_MS)) || XFER_WAKE_MIN_MS;
      var now = Date.now();
      if (peer._xferWakeAt && (now - peer._xferWakeAt) < minMs) return false;
      peer._xferWakeAt = now;
      var self = this;
      wakePost(url, peer.fcmToken, typeof this.wakeFetch === 'function' ? this.wakeFetch() : undefined)
        .then(function(res) {
          if (res && res.status === 404) { peer.fcmToken = ''; if (self.state.peerFcm) { delete self.state.peerFcm[nx]; self._saveState(); } }
        })
        .catch(function() {});
      return true;
    } catch (e) { return false; }
  },

  // #dueño 06-11 (paso 2b del envío de 25 MB): mientras RECIBO un archivo GRANDE por internet, le pido al nativo que me
  // mantenga despierto de CORRIDO (wakelock + Wi-Fi) para no dormirme a mitad del envío largo con la pantalla apagada;
  // y lo suelto al completarlo. Guardado: si no hay plugin nativo (simulador/navegador) o no tiene el método, es un
  // no-op silencioso. El nativo tiene un tope DURO de seguridad (XferAwake.MAX_HOLD_MS) por si no llega el «soltar».
  xferKeepAwake(on) {
    try {
      var pl = _plugin();
      if (pl && typeof pl.xferKeepAwake === 'function') pl.xferKeepAwake({ on: !!on });
    } catch (e) {}
  },

  // P2 (dueño 01-11): «toque» FCM A PETICIÓN (p.ej. al ABRIR el chat), para despertar a un contacto dormido por internet
  // ANTES de que el usuario escriba — así el 1er mensaje no espera ni se pierde, el enlace se forma antes y aparece el tipo
  // de conexión. Solo si tenemos su token FCM y hay internet (relés abiertos). Reusa el throttle de _wake (una ráfaga de
  // aperturas no spamea). Devuelve true si hay a quién/por dónde despertar, para que la interfaz muestre «Conectando…».
  wakeFor(nexoId, why) {
    try {
      var nx = _nid(nexoId);
      var peer = this.peers.get(nx);
      if (!peer || !peer.fcmToken) return false;
      if (!this.senderUrl() || !this.online()) return false;
      this._wake(nx, false, why);
      return true;
    } catch (e) { return false; }
  },
};
