import { BLOB_KIND, CELL_READ_RELAYS, CELL_BLOB_COPIES, CELL_SETTLE_MS, TTL_MSG, _relayHost, OWN_RETRY_MAX_MS, OWN_FLAP_PENALTY_MS, RELAY_TARGET_OPEN, RELAY_DEAD_FAILS, RELAY_STABLE_MS, RELAY_FLAP_WINDOW_MS, RELAY_FLAP_MAX, RELAY_MIN_OTHERS, RELAY_FLAP_PENALTY_MS, RELAY_FLAP_PENALTY_MAX_MS, RELAY_OFFLINE_RETRY_MS, _rnd, RELAY_PROBE_ID, RELAY_PROBE_MS, SEND_SILENT_MS, SEND_PROBE_MS, NET_CHANGE_SETTLE_MS, KIND, MAX_RELAY_FRAME, _event, UP_MS } from './net_link_shared.js';
import { redRele, redRepe } from '../core/diag/uso_red.js'; import { medAbre, medCierra, medAuth, medLimite, medRed, medLatido } from './net_medida.js'; // F-85 paso 1: solo cuenta
import { bytesToHex } from '@noble/hashes/utils.js';
import { PRES_KIND } from './net_pres.js';
import { NO_NET_AFTER_MS } from './net_link_shared.js';
import { costoDeRed } from '../core/ruta/elegir.js'; // Grande 14 E2: el costo de la red, de NOT_METERED del sistema
import { AUTH_UNA } from './net_una.js'; // F-170
import { anotarLimite, LIMITES } from '../core/ruta/politica_reles.js'; // F-33: la misma pausa creciente, para la identificación
import { ponSat } from './satelite.js'; import { limitesNip11, GRANDE } from '../core/ruta/grandes_reles.js'; // 13-12: lo que anuncia cada relé (NIP-11) para el umbral de lo grande
// Métodos de NetLink: RELÉS: conectar, caídas y relés inestables, cambios de red, comprobar los callados, suscribirse y lo que llega de ellos.
// Reestructuración 15-11: movidos TAL CUAL desde net_link.js, que los une a la clase (como métodos normales).
// 3212: margen del `since` al (re)suscribir un relé: entre 2 y 10 min según el desfase visto en lo que llega en vivo (se recuerda 12 h)
var SINCE_MARGIN_MIN_S = 120, SINCE_MARGIN_MAX_S = 600, LAG_KEEP_MS = 12 * 3600000;
// 17: freno de resync (volver a pedir a los relés lo reciente cuando un envío no recibe confirmación)
var RESYNC_MIN_GAP_MS = 15000, RESYNC_MAX_BACK_MS = 120000;
// F-25: a un relé sin marca propia (nunca escuchado) se le pide la ventana que dura un mensaje (7 días), como mucho estos sobres (los más recientes)
var SEEN_NEW_LIMIT = 300, SEEN_MAX_URLS = 40;
// 06-12: margen ante la caída de TODOS los relés (ver _peersDownSoon). Relés listos tras un cambio de red en los diagnósticos reales del
// 03–05-12: 0,2–1,0 s y una vez 4,7 s. Perilla de prueba: window.NEXO_PEERS_DOWN_GRACE_MS.
var PEERS_DOWN_GRACE_DEF_MS = 5000;
// F-17 S5 (diagnóstico real: nostr.bg y wellorder «no abrió (intento N seguido)» sin fin): tantos intentos SEGUIDOS sin llegar a abrir
// = relé que no abre: se aparta como el inestable (5 → 30 min) si quedan RELAY_MIN_OTHERS abiertos. 3, como RELAY_FLAP_MAX.
var RELAY_NEVER_FAILS = 3;
// F-33: cambios de reparto → una reconexión por relé: la primera al segundo (junta los seguidos) y luego 30, 60, 120 s entre una y otra (≤ el
// margen mínimo del `since`); sin ninguna en 10 min vuelve a empezar. AUTH_LIM: el aviso de demasiadas identificaciones.
var REP_JUNTA_MS = 1000, REP_MIN_MS = 30000, REP_MAX_MS = 120000, REP_CALMA_MS = 600000, REP_VUELVE_MS = 10000, AUTH_LIM = /too many auth/i, LOTE_MS = 8000, AUTH_TARDA_MS = 8000; // LOTE_MS: _authLote
var AUTH_MAX = 40, AYER_CADA_MS = 3600000, AYER_CAMBIO_MS = 600000; // F-152
function _peersGrace() { var v = typeof window !== 'undefined' && window && window.NEXO_PEERS_DOWN_GRACE_MS; return typeof v === 'number' && v >= 0 ? v : PEERS_DOWN_GRACE_DEF_MS; }
// 3249 (diagnósticos 19-11: Vivo 05:12 «Un sobre llegó 17565 s después de su hora: margen al reconectar 600 s», S24 05:23 «429 s»): lo que se
// quedó parado en la conexión mientras ESTA app estaba congelada (pantalla apagada, el sistema la detuvo) se procesaba al volver como si
// llegara «en vivo» y tarde: el margen subía al máximo (10 min) y se recordaba 12 h, así que cada vuelta a la app y cada «deslizar»
// volvía a bajar 10 min de todo de cada relé (S24: 12,2 MB repetidos en 18 min). Como las medidas de velocidad (3241): un retraso cuyo
// rato abarca la app en segundo plano (o su vuelta) no es el del relé ni el del reloj del otro: no cuenta.
// 03-12 (AREAS 2, diagnóstico S24 3108 19-11 09:57: al ABRIR la app en frío bajó 5,3 MB en el primer minuto, 4,4 MB repetidos): lo
// mismo al ARRANCAR: un sobre de antes de que esta app existiera (lo que el relé guardó mientras estaba cerrada) llega «tarde» por la
// app, no por el relé; contaba como desfase, subía el margen a 10 min y se recordaba 12 h. `_appStart` (prueba: se puede cambiar).
var _PG_START = Date.now();
var _pgHiddenAt = 0, _pgVisibleAt = 0;
if (typeof document !== 'undefined' && document && typeof document.addEventListener === 'function') {
  try { document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') _pgHiddenAt = Date.now(); else _pgVisibleAt = Date.now(); }); } catch (e) {}
}
export function _pageAwakeSince(t0) {
  if (typeof document !== 'undefined' && document && document.visibilityState === 'hidden') return false;
  return _pgHiddenAt < t0 && _pgVisibleAt < t0;
}
/** F-287: acaba de volver a la vista y ese sobre (t0) se escribió con ella detrás: esperó en la conexión, no llegó tarde. */
export function _esperoDetras(t0) { var n = Date.now(); return _pgVisibleAt > 0 && n - _pgVisibleAt >= 0 && n - _pgVisibleAt < 10000 && _pgHiddenAt > 0 && t0 >= _pgHiddenAt - 1000 && t0 < _pgVisibleAt; }
var SALIDA_TOR_MS = 60000; // F-BTSINRED-b
// F-88: relevo de conexiones al pasar de datos a Wi-Fi (_relevo): cuánto se espera a que abra la nueva y cuánto sigue escuchando la de antes
// después. Juntos, menos de lo que el nativo sigue sujetando los datos (NetDatos.SOLAPA_MS, 15 s).
var RELEVO_ABRE_MS = 9000, RELEVO_COLA_MS = 3000;
function _suelta(ws) { ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null; try { ws.close(); } catch (e) {} }
function _sinRelevo(r) { if (r.nueva) { var n = r.nueva; r.nueva = null; n.fin(); } if (r.vieja) { var v = r.vieja; r.vieja = null; v.fin(); } }
export const netRelays = {

  // ---------- relés ----------
  // 02-12: el teléfono dice que no tiene red (aviso «sin red» del sistema o navigator.onLine falso)
  _medLatido() { medLatido(); },
  _offlineNow() { return !!this._noNet || (typeof navigator !== 'undefined' && navigator.onLine === false); },
  // F-BTSINRED-b (dueño 21-12): ¿sin internet PROPIO? Sin red, o Wi-Fi conectado SIN SALIDA: hay relés configurados y ninguno abre durante
  // NO_NET_AFTER_MS con la app a la vista (los puentes no cuentan). Solo decide la búsqueda por Bluetooth; los relés se siguen
  // reintentando a su ritmo (no usa _offlineNow, que los frenaría). Con «Usar Tor siempre» el margen es SALIDA_TOR_MS: Tor tarda en arrancar.
  sinInternet() { return this._offlineNow() || this._sinSalida(Date.now()); },
  _salidaMargen() { return typeof this.torAlways === 'function' && this.torAlways() ? SALIDA_TOR_MS : NO_NET_AFTER_MS; },
  _sinSalida(now) {
    if (this.wifi !== true || this._oida || this._realOpenCount() || !this.relayUrls().length) { this._sinSalidaAt = 0; return false; }
    if (!this._sinSalidaAt) this._sinSalidaAt = now;
    return now - Math.max(this._sinSalidaAt, _pgVisibleAt) >= this._salidaMargen(); // congelada en segundo plano no cuenta como rato sin salida
  },
  // En cada latido, al abrir y al cerrarse un relé: avisa a la búsqueda por Bluetooth y se vuelve a mirar al cumplirse el margen
  _salidaTick() {
    var self = this, sin = self._sinSalida(Date.now());
    clearTimeout(self._salidaT); self._salidaT = null;
    if (self._sinSalidaAt && !sin) self._salidaT = setTimeout(function() { self._salidaTick(); }, self._salidaMargen() + 50);
    if (sin === !!self._salidaDicho) return;
    self._salidaDicho = sin;
    console.log('[NET] ' + (sin ? 'Wi-Fi conectado sin salida a internet: cuenta como sin red para buscar por Bluetooth' : 'Ya no cuenta como Wi-Fi sin salida')); // i18n-ok: registro
    try { if (self.ble && typeof self.ble._calNoNet === 'function') self.ble._calNoNet('wifi_sin_salida'); } catch (e) {}
  },
  // 13-12 (archivos grandes por relés, APROBACIONES 10:43 (2)): el documento NIP-11 del relé (GET https con Accept application/nostr+json,
  // el estándar de Nostr para sus topes: max_message_length, restricted_writes…) → r.nip11, que usa el umbral de lo grande (ble_ack_shared
  // _umbralGrandeNet). Solo en el teléfono (no en las pruebas), nunca con «Usar Tor siempre» (sería salir directo) ni en puentes o relés de
  // solo leer; a lo sumo una vez al día por relé y con 8 s de tope. Sin respuesta, el relé cuenta como sin anuncio (no se castiga).
  _nip11(r) {
    try {
      var now = Date.now();
      if (!r || r.gw || r.lo || r.fetchOnly || !r.url || (r.nip11At && now - r.nip11At < GRANDE.NIP11_VIGENCIA_MS)) return;
      if (typeof this.torAlways === 'function' && this.torAlways()) return;
      var cap = typeof window !== 'undefined' && window && window.Capacitor;
      if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform() || typeof fetch !== 'function') return;
      r.nip11At = now;
      var ctl = typeof AbortController === 'function' ? new AbortController() : null, tm = setTimeout(function() { try { if (ctl) ctl.abort(); } catch (e) {} }, 8000);
      fetch(String(r.url).replace(/^ws/i, 'http'), { headers: { Accept: 'application/nostr+json' }, credentials: 'omit', signal: ctl ? ctl.signal : undefined })
        .then(function(res) { return res && res.ok ? res.json() : null; })
        .then(function(doc) { var l = limitesNip11(doc); if (l) { r.nip11 = l; if (l.noEscribe || l.maxMsg) console.log('[NET] ' + r.url + ' anuncia (NIP-11): ' + (l.noEscribe ? 'no deja escribir a cualquiera' : 'mensaje máx. ' + l.maxMsg)); } }) // i18n-ok: registro
        .catch(function() {}).then(function() { clearTimeout(tm); });
    } catch (e) {}
  },
  // ya (F-88): conexión ya abierta que ocupa el sitio de la de antes (_relevo)
  _connect(url, ya) {
    var self = this, r = self.relays.get(url) || { backoff: 2000, waits: new Map() };
    self.relays.set(url, r); if (self._oida && !ya && !self._oida.queda.has(url)) return; // F-212: escucha el teléfono; F-226: menos los que él no oye
    r.url = url; // 3151: para saber qué suscripción le toca (net_own.js)
    // F-33: limitó la identificación: no se reabre hasta que pase, salvo que sea el único camino (se vuelve a mirar en cada latido)
    if (!ya && !r.gw && self._authNoHasta(r) && (self._realOpenCount() || self._oida)) { r.retryAt = Math.min(self._authNoHasta(r), Date.now() + 15000); return; }
    var ws;
    // 3081: desde cuándo se intenta tener internet. 3185 (AREAS «medición engañosa»: Yaelito 15-11, «internet listo» de media 90 s y
    // hasta 452 s): sin red en el teléfono (aviso «sin red» del sistema o navigator.onLine falso) no corre el reloj: no es lentitud de NEXO.
    var offline = self._noNet || (typeof navigator !== 'undefined' && navigator.onLine === false);
    if (!self._openCount() && !offline && !self._oida) self._netTryAt = self._netTryAt || Date.now();
    var lado = ya ? null : self._ladoToma(r); if (lado) ya = lado; r._sube = null; // F-102
    r.connAt = Date.now(); // 3193: desde cuándo intenta abrir (con datos móviles, un preferido que conecta se espera un poco)
    // 13A: con «Usar Tor siempre» el relé se abre por Tor (_newSocket); si Tor aún no está, null: se espera (nunca directo)
    try { ws = ya || (r.factory ? r.factory() : (typeof self._newSocket === 'function' ? self._telSocket(r) || self._newSocket(url) : new WebSocket(url))); } catch (e) { r.retryAt = Date.now() + r.backoff; return; }
    if (!ws) { r.ws = null; r.open = false; r.torWait = true; r.retryAt = Date.now() + 3000; return; }
    r.ws = ws; r.open = false; r.challenge = null; // F-33: el reto es de cada conexión (firmar el de la anterior era un AUTH fallido por clave)
    ws.onopen = function() {
      r.open = true; r.backoff = 2000; r.openedAt = Date.now(); r.rxAt = r.openedAt; r.fails = 0; r.colgado = false; r.eoseOnce = false; self._ladoFin(r); self._relUpAt = r.openedAt; // _relUpAt: puerta de llegadas
      medAbre(r); if (!r.gw) self._salidaTick(); // F-BTSINRED-b
      self._peersDownCancel(); // 06-12: volvió uno dentro del margen de la caída
      self._spareCheck(); // 3114: volvió uno de los de siempre → quizá sobra el de reserva
      self._subscribe(r);
      self._nip11(r); // 13-12 (archivos grandes por relés): sus topes anunciados, una vez al día
      self._ownSync(); // 3151: con relé propio, cada suscripción donde toca (sin él no hace nada)
      if (!r.gw && self.gw && typeof self.gw.realBack === 'function') self.gw.realBack(); // 3052: soltar los puentes a tiempo
      // 3050: a los vecinos a los que dije «no tengo internet», se lo ofrezco ya
      if (!r.gw && self.gw && self.gw.askedBy && self.gw.askedBy.size) setTimeout(function() { try { self.gw._offerAskers(Date.now()); } catch (e) {} }, 500);
      var noted = false; // 3185: una sola medida por vuelta (antes el cambio de red y el arranque podían anotar dos, una con el tiempo sin red)
      if (self._netChangeAt && !r.gw) {
        noted = true;
        console.log('[NET] Relés listos tras el cambio de red en ' + ((Date.now() - self._netChangeAt) / 1000).toFixed(1).replace('.', ',') + ' s'); // i18n-ok: registro (3085)
        try { if (typeof window.NEXO_noteConnect === 'function') window.NEXO_noteConnect('internet', Date.now() - self._netChangeAt); } catch (e) {}
        self._netChangeAt = 0;
      }
      self._sinRedFin(); // F-191
      if (self._oidaVuelta(r) || self._openCount() === 1) {
        self._deafEnd(Date.now()); // a0 (diag. S24 3239 16:49): fin del rato sin relés (no cuenta como silencio de nadie)
        console.log('[NET] Conectado a internet por ' + (self._isOwn(url) ? 'el relé propio ' + _relayHost(url) : 'relés públicos')); // i18n-ok: registro
        try { if (self._netTryAt && !noted && typeof window.NEXO_noteConnect === 'function') window.NEXO_noteConnect('internet', Date.now() - self._netTryAt); } catch (e) {} // 3081
        self._netTryAt = 0;
        setTimeout(function() { self._helloAll(!self._greeted); }, 300); // avisar a los contactos de que estoy
        // Ronda 2780 (pedido del dueño): volvió el internet → reenviar fotos/archivos/textos que quedaron en espera
        if (self.ble && typeof self.ble._netOnline === 'function') setTimeout(function() { self.ble._netOnline(); }, 800);
      } else if (!r.gw && self._realOpenCount() === 1) {
        // 3179 (ciudad 17-11, «Faltan N de N trozos» y la siguiente bajada a los 8 min): de «solo por un puente» a internet PROPIO, lo
        // que esperaba (bajadas del buzón de archivos que por el puente no salían, archivos que por el puente no pasan) se reintenta
        // YA. Antes solo se avisaba al abrir la PRIMERA conexión, y la del puente ya contaba.
        console.log('[NET] Internet propio otra vez (había solo puente): reintento ya lo que esperaba'); // i18n-ok: registro
        if (self.ble && typeof self.ble._netOnline === 'function') setTimeout(function() { self.ble._netOnline(); }, 800);
      }
    };
    ws.onmessage = function(ev) { r.rxAt = Date.now(); if (!r.gw) { var nB = String(ev.data).length; r._rxB = (r._rxB || 0) + nB; self._rxB = (self._rxB || 0) + nB; } redRele(r, ev.data, false); self._onRelayMsg(url, r, ev.data); };
    ws.onclose = function() {
      var was = r.open; self._ayerOido(r); // F-152
      if (was) medCierra(r, 'rele'); else r.fails = (r.fails || 0) + 1; // 3114: intentos seguidos que no llegaron a abrir
      var stableFor = r.openedAt ? (Date.now() - r.openedAt) : 0; r.openedAt = 0;
      r.open = false; r.ws = null; r.sub = null; r.subP = null; r.subPs = null; r.eoseOnce = false;
      // P5: decide el retraso (reintento normal con backoff, o apartar el relé si flapea y quedan otros)
      var delay = self._noteRelayClose(r, url, stableFor); if (!r.gw && !r._sidelined && self._cerroDormido(stableFor)) { delay = 0; r.retryAt = 0; setTimeout(function() { if (!r.ws && self.relays.get(url) === r) self._connect(url); }, 0); } r.reintentoMs = delay; // F-197
      if (r._sidelined) { if (!r._sidelinedLog) { console.log('[NET] Relé inestable ' + _relayHost(url) + ': lo aparto ~' + Math.round(delay / 60000) + ' min (' + (self._neverOpens(r) ? 'no abre: ' + r.fails + ' intentos seguidos' : 'se cae sin parar') + ')'); r._sidelinedLog = true; } }
      else { r._sidelinedLog = false; }
      // 01-12 (dueño 28-11 «el diagnóstico debe salir completo»; diag. S24 3190 30-11 21:44: 6 de 9 relés cerrados con buen Wi-Fi y ninguna
      // línea que dijera por qué): cuándo se cerró o no llegó a abrir y cuándo se reintenta (una línea por relé cada minuto como mucho)
      if (!r.gw) {
        self._salidaTick(); if (!was) self._noAbreNinguno(); // F-BTSINRED-b, F-277
        r.closedAt = Date.now();
        if (!r._sidelined && r.closedAt - (r._closeSaid || 0) > 60000) {
          r._closeSaid = r.closedAt;
          console.log('[NET] Relé ' + _relayHost(url) + (was ? ' se cerró tras ' + Math.round(stableFor / 1000) + ' s abierto' : ' no abrió (intento ' + r.fails + ' seguido)') + '; reintento en ~' + Math.round(delay / 1000) + ' s'); // i18n-ok: registro
        }
      }
      self._sueltaWaits(r); if (r.lado && r.lado.abierta) { self._connect(url); return; } // F-102: la de al lado sigue
      self._ownSync(); // 3151: se cayó el propio → a leer de todos los públicos ya; se cayó el lector → el siguiente
      // 3151: el propio caído se reintenta a su hora (≤ OWN_RETRY_MAX_MS) aunque haya otros abiertos: se vuelve a él en segundos
      if (self._isOwn(url) && !r._sidelined) setTimeout(function() { if (!r.ws && self.relays.get(url) === r) self._connect(url); }, delay + 50);
      if (was && !self._oida && !self.online()) { console.log('[NET] Sin relés: internet no disponible'); self._ownNetAt = Date.now(); self._deafStart(self._ownNetAt); self._peersDownSoon(); }
      if (was && !r.gw && !self._oida && !self._realOpenCount() && self.gw && typeof self.gw.realLost === 'function') self.gw.realLost();
      if (!was && r.fails >= RELAY_DEAD_FAILS) self._spareCheck(); // 3114: no conecta → reserva al momento (sin esperar al latido)
      // 3114: un relé que se cae (o cuyo primer reintento falla) vuelve a probarse a su hora (unos segundos) aunque haya otros abiertos:
      // así uno caído de verdad se nota en segundos y entra el de reserva (antes esperaba al latido de 15 s y tardaba ~30 s)
      else if (!r.gw && self._realOpenCount() && self._sparePool().length && !r._sidelined) setTimeout(function() {
        if (!r.ws && self.relays.get(url) === r && (r.fails || 0) < RELAY_DEAD_FAILS) self._connect(url);
      }, delay + 50);
      // 3050: sin internet propio, el reintento va a su hora (no al siguiente latido de 15 s): al volver la señal se nota en ≤ 15 s
      // 02-12: sin red en el teléfono no (lo hace el latido cada 2 min; el aviso de que volvió la red reconecta ya)
      if (!r.gw && !self._realOpenCount() && !self._offlineNow()) setTimeout(function() {
        if (!r.ws && self.relays.get(url) === r && Date.now() >= (r.retryAt || 0) && (self.inTags.size || self.reqTags.size) && !self._offlineNow()) self._connect(url);
      }, delay + 50);
    };
    ws.onerror = function() {}; if (!ya && !r.factory) self._abreTope(url, r, ws);
    if (ya) ws.onopen(); if (lado && r._ladoReto) { var reto = r._ladoReto; r._ladoReto = null; ws.onmessage({ data: reto }); }
  },
  // Medición de caminos (3050): sin NINGÚN relé (ni propio ni por puente) los contactos dejan de estar «en línea por internet» YA
  // (antes seguían así hasta que caducaba su último saludo, ~2 min): sus envíos y el puente de Jump por internet pasan al
  // Bluetooth al momento (se vio un texto reintentado 5 veces por «internet» y en cola casi 2 min). Tor directo no depende de esto.
  // 06-12 (diag. automático S24 3218 14:02, y el manual S24 3226 18:44: cambio Wi-Fi → sin red → datos con «Relés listos tras el
  // cambio de red en 0,6–0,7 s»): las conexiones de la red vieja se cierran ANTES de que llegue el aviso del cambio (y este las tira
  // a propósito para reabrirlas por la nueva) → «Sin relés» → todos fuera de internet al instante (_netDown: lo que iba por internet
  // se movía, calidad «net b→m (caído)» de TODOS con aviso «net=m» a cada uno, que por eso evitaba internet conmigo 2 min) y volvían
  // solo al oírles de nuevo (hasta ~50 s). Ahora una caída de TODOS los relés espera PEERS_DOWN_GRACE_MS: si alguno reabre antes
  // (lo normal en un cambio de red) nadie se da por caído; si no, se hace lo de 3050. Mientras tanto ningún envío nuevo elige
  // internet (canReach exige relés abiertos): solo se aplaza mover lo que ya iba por ahí. _peersDown() sigue siendo inmediato.
  _peersDownSoon() {
    var self = this;
    if (self._downT) return;
    self._downAt = Date.now();
    self._downT = setTimeout(function() {
      self._downT = null;
      if (self.online()) return;
      console.log('[NET] Sin relés hace ' + Math.round(_peersGrace() / 1000) + ' s: los contactos quedan fuera de internet'); // i18n-ok: registro
      self._peersDown();
    }, _peersGrace());
    if (self._downT && self._downT.unref) self._downT.unref();
  },
  // Volvió algún relé dentro del margen: la caída no llegó a contar (ver _peersDownSoon)
  _peersDownCancel() {
    if (!this._downT) return;
    clearTimeout(this._downT); this._downT = null;
    console.log('[NET] Relés de vuelta en ' + ((Date.now() - (this._downAt || Date.now())) / 1000).toFixed(1).replace('.', ',') + ' s: nadie se dio por caído'); // i18n-ok: registro
  },
  // a0 (diag. S24 3239 07-12 16:49: sin relés 16:48:03–16:48:53; 10 s después de volver dio por caída a una contacta «por silencio» y la oyó
  // 1 s después: abortó y reinició 3 envíos troceados): el «silencio» de un contacto (UP_MS sin oírle) no puede contar el rato en que YO no
  // tenía relés: no oír nada entonces es mío. Se apuntan esos ratos (los últimos, de hasta 2×UP_MS atrás) y `_deafMs` los descuenta.
  _deafStart(now) { if (!this._deafAt) this._deafAt = now || Date.now(); },
  _deafEnd(now) {
    if (!this._deafAt) return;
    now = now || Date.now();
    var keep = now - 2 * UP_MS;
    this._deaf = (this._deaf || []).filter(function(x) { return x.b > keep; });
    if (now > this._deafAt) this._deaf.push({ a: this._deafAt, b: now });
    if (this._deaf.length > 16) this._deaf.splice(0, this._deaf.length - 16);
    this._deafAt = 0;
  },
  /** Cuánto del rato (since, now] estuve SIN relés (sordo a internet): no cuenta como silencio del otro */
  _deafMs(since, now) {
    var tot = 0, cut = function(a, b) { var x = Math.max(a, since), y = Math.min(b, now); if (y > x) tot += y - x; };
    (this._deaf || []).forEach(function(d) { cut(d.a, d.b); });
    if (this._deafAt) cut(this._deafAt, now);
    return tot;
  },
  /** ¿Se está esperando a que vuelvan los relés tras perderlos todos? (calidad_live no da a nadie por caído mientras tanto) */
  reconnecting() { return !!this._downT || this._oidaAun(); }, // F-212: sueltas no es caídas: escucha el teléfono
  _peersDown() {
    var self = this;
    self.peers.forEach(function(p, nx) {
      if (!p.up || p.torUp) return;
      p.up = false;
      if (self.ble && typeof self.ble._netDown === 'function') { try { self.ble._netDown(nx); } catch (e) {} }
    });
  },
  // P5 (dueño 01-11): relés abiertos distintos de `url` (para decidir si se puede apartar uno que flapea sin quedarse sin red)
  _openRelaysExcept(url) { var n = 0; this.relays.forEach(function(r, u) { if (u !== url && r.open) n++; }); return n; },
  // P5: al cerrarse un relé, actualiza su contador de flaps y elige el retraso del próximo intento. Un relé que abrió y se
  // cayó enseguida (vida < RELAY_STABLE_MS) suma un flap; con RELAY_FLAP_MAX flaps en la ventana y ≥RELAY_MIN_OTHERS relés
  // abiertos, se aparta RELAY_FLAP_PENALTY_MS (en vez del backoff normal). Una conexión estable olvida los flaps viejos.
  _noteRelayClose(r, url, stableFor, now) {
    now = now || Date.now();
    if (stableFor > 0 && stableFor < RELAY_STABLE_MS) {
      r.flapTimes = (r.flapTimes || []).filter(function(t) { return now - t < RELAY_FLAP_WINDOW_MS; });
      r.flapTimes.push(now);
    } else if (stableFor >= RELAY_STABLE_MS) {
      r.flapTimes = []; r.sideN = 0; // estuvo estable: no arrastrar flaps antiguos
    }
    var own = this._isOwn(url); // 3151: el relé propio se aparta menos y se reintenta más seguido (es el camino rápido)
    // F-17 S5: el que NO LLEGA A ABRIR (RELAY_NEVER_FAILS intentos seguidos) nunca sumaba flaps y se reintentaba sin fin: se aparta igual
    // que el inestable (misma espera creciente y misma condición: que queden otros abiertos). El propio y los puentes, como siempre.
    var never = !own && !r.gw && !stableFor && (r.fails || 0) >= RELAY_NEVER_FAILS;
    // Revisión F-17 S5: para el que no abre, «quedan otros» son relés REALES abiertos (los puentes Bluetooth no: sin internet propio y
    // con 2 puentes, cada relé real quedaba apartado 5 → 30 min y al volver internet se seguía solo por puentes)
    if (((r.flapTimes || []).length >= RELAY_FLAP_MAX && (this._oida || this._openRelaysExcept(url) >= RELAY_MIN_OTHERS)) || (never && (this._oida || this._realOpenCount() >= RELAY_MIN_OTHERS))) { // F-226: él oye en 2 o más
      var pen = own ? OWN_FLAP_PENALTY_MS : RELAY_FLAP_PENALTY_MS;
      // 01-12 (diag. S24 3190 30-11: nostr.oxtr.dev «lo aparto ~5 min» una y otra vez; DECISIONES_30-11 §6.4, como NetBg.kt): cada
      // vez que se vuelve a apartar sin haber estado estable, la espera se dobla (5, 10, 20 min) hasta 30 min; un rato estable o un
      // cambio de red la devuelve a 5 min
      if (!own) { r.sideN = (r.sideN || 0) + 1; pen = Math.min(pen * Math.pow(2, r.sideN - 1), RELAY_FLAP_PENALTY_MAX_MS); }
      r._sidelined = true;
      r.retryAt = now + pen;
      return pen;
    }
    r._sidelined = false;
    var delay = r.backoff;
    // Medición de caminos (dueño 13-11, 3050): sin internet propio la pausa crecía hasta 2 min; al volver la señal (datos
    // móviles o Wi-Fi) la app tardaba ~75 s en darse cuenta y seguía por el puente. Sin ningún relé propio abierto, como mucho
    // RELAY_OFFLINE_RETRY_MS (sin red, el intento falla al instante y no gasta). Con otros relés abiertos, la pausa de siempre.
    if (!this._oida && !this._realOpenCount()) delay = Math.min(delay, RELAY_OFFLINE_RETRY_MS);
    if (own) delay = Math.min(delay, OWN_RETRY_MAX_MS);
    // 30-11: no se ACORTA una espera más larga puesta a propósito antes del cierre (el cierre de un socket llega después de pedirlo:
    // pisaba la espera con la de siempre, ~2 s, y el relé volvía a abrirse solo; en las pruebas, 41 lo sufrían al cortar internet)
    r.retryAt = Math.max(now + delay, r.retryAt > now ? r.retryAt : 0);
    r.backoff = Math.min(r.backoff * 2, own ? OWN_RETRY_MAX_MS : 120000);
    return delay;
  },
  // F-17 S5: apartado por no abrir (y no por caerse sin parar: ese abrió, fails = 0)
  _neverOpens(r) { return !!(r && r._sidelined && !r.open && (r.fails || 0) >= RELAY_NEVER_FAILS); },
  // F-17 S5: la vuelta a primer plano reintenta ya todos los relés (como siempre) MENOS el apartado por no abrir, que sigue su espera
  // (antes se le ponía a cero en cada vuelta: un intento por vuelta, sin fin). Con pocos abiertos, también él.
  _retryNow() {
    var self = this, few = self._realOpenCount() < RELAY_MIN_OTHERS; // reales: los puentes no cuentan
    self.relays.forEach(function(r) { if (!few && self._neverOpens(r)) return; r.retryAt = 0; r.backoff = 2000; });
  },
  // F-17 S5: el camino no se recorta: con menos de RELAY_MIN_OTHERS abiertos (en cada latido), al apartado por no abrir le toca pronto
  // (≤ RELAY_OFFLINE_RETRY_MS, no al instante: tras un cambio de red los demás reabren en ~1 s y no hace falta); si falla con pocos
  // abiertos, sigue con el reintento de siempre
  _neverSoon() {
    var self = this, now = Date.now(); if (self._realOpenCount() >= RELAY_MIN_OTHERS) return; // reales: los puentes no cuentan
    self.relays.forEach(function(r) { if (self._neverOpens(r) && !r.ws) r.retryAt = Math.min(r.retryAt || 0, now + RELAY_OFFLINE_RETRY_MS); });
  },
  // 3114 (dueño 15-11): con menos de RELAY_TARGET_OPEN relés sanos entre los de siempre y los de reserva en uso, entra el siguiente de
  // reserva (en orden fijo). Solo si hay internet: algún relé abierto o, si caen TODOS los de siempre, la red dice que hay conexión
  // (sin red fallan todos y no tiene sentido probar más). Cuando los de siempre vuelven a bastar, se sueltan los de reserva.
  _spareCheck() {
    var self = this, pool = self._sparePool(); if (!pool.length || self._oida) return;
    var base = self._baseRelayUrls(); self._spareOn = self._spareOn || [];
    var nowS = Date.now(), cool = function(r) { return typeof self.relayCooling === 'function' && self.relayCooling(r, nowS, true); }; // 3348: en pausa para publicar = caído para esto; 29-11: también si solo está en pausa para lo PESADO (que entre una reserva para los archivos)
    var isDown = function(u) { var r = self.relays.get(u); return !!(r && ((!r.open && ((r.fails || 0) >= RELAY_DEAD_FAILS || r.colgado || r._sidelined)) || cool(r))); };
    var want = Math.min(RELAY_TARGET_OPEN, base.length);
    var healthy = base.concat(self._spareOn).filter(function(u) { return !isDown(u); }).length;
    var allBaseDown = base.length > 0 && base.every(isDown);
    var online = self._realOpenCount() > 0 || (allBaseDown && !(typeof navigator !== 'undefined' && navigator.onLine === false));
    if (healthy < want && online) {
      var next = pool.filter(function(u) { return base.indexOf(u) < 0 && self._spareOn.indexOf(u) < 0 && !isDown(u); })[0];
      if (!next) return;
      self._spareOn.push(next);
      console.log('[NET] Relé de reserva ' + _relayHost(next) + ': no conecta ' + base.concat(self._spareOn).filter(isDown).map(_relayHost).join(', ')); // i18n-ok: registro
      var rn = self.relays.get(next);
      if (rn && rn.ws && rn.lo) rn.lo = false; // 3355: ya lo escuchaba: ahora también publica
      else self._connect(next);
      try { self._bgConfig(); } catch (e) {}
      return;
    }
    var baseOpen = base.filter(function(u) { var r = self.relays.get(u); return !!(r && r.open && !cool(r)); }).length;
    if (self._spareOn.length && baseOpen >= want) {
      var drop = self._spareOn.splice(0);
      // 3355: se dejan de usar para publicar, pero se siguen ESCUCHANDO (otro contacto puede estar publicando ahí)
      drop.forEach(function(u) { var r = self.relays.get(u); if (r && self._listenSpares()) { r.lo = true; return; } if (r) self._ladoFin(r, true); if (r && r.ws) { medCierra(r, 'fuera'); r.ws.onclose = null; r.ws.onopen = null; try { r.ws.close(); } catch (e) {} } self.relays.delete(u); });
      console.log('[NET] Los relés de siempre vuelven a estar bien: suelto los de reserva (' + drop.map(_relayHost).join(', ') + ')'); // i18n-ok: registro
      try { self._bgConfig(); } catch (e) {}
      self._ownSync(); // 3151: si el lector era uno de reserva, otro
    }
  },
  // 3355 (dueño 27-11, diag. S24 21:53: audios al S23 en ✓ sin ✓✓): con sus relés limitando, el que manda publica en los de RESERVA; el
  // otro, con la app a la vista y sus relés de siempre bien, no escuchaba ahí (su nativo en segundo plano sí) y no le llegaba. Ahora la app
  // también escucha TODOS los de reserva, solo para leer (r.lo: no se publica en ellos salvo que entren de reserva para publicar).
  // Solo con los relés por defecto (pool de reserva) y con internet propio (no por un puente).
  _listenSpares() { return this._sparePool().length > 0 && !this.gwOnly() && !this._ownList().length && !(typeof window !== 'undefined' && window.NEXO_NO_LISTEN_SPARES); }, // con relé propio no (se lee del propio y de uno público, 3151)
  _listenSpareUrls() {
    if (!this._listenSpares() || !this._realOpenCount()) return [];
    var on = this.relayUrls();
    return this._sparePool().filter(function(u) { return on.indexOf(u) < 0; });
  },
  _closeAll() { var self = this; self.relays.forEach(function(r) { _sinRelevo(r); self._ladoFin(r, true); try { if (r.ws) r.ws.close(); } catch (e) {} }); },
  _send(r, arr) { try { if (r.ws && r.open) { if (r.lado && this._ladoLleva(r, arr)) return true; var s = JSON.stringify(arr); r.ws.send(s); redRele(r, s, true); if (arr[0] === 'EVENT') r._evAt = Date.now(); this._apuntaSalida(r, arr, s.length); return true; } } catch (e) {} return false; }, // _evAt: para puntuar el tiempo hasta el OK
  // T-RELEMUDO (25-12): cuándo salió cada sobre y cada pregunta mínima, para saber de QUÉ es la respuesta que llega
  _apuntaSalida(r, arr, b) {
    var id = arr[0] === 'EVENT' ? arr[1] && arr[1].id : (arr[0] === 'REQ' && String(arr[1]).indexOf('pb') === 0 ? arr[1] : null);
    if (!id) return;
    var m = r._salioT || (r._salioT = new Map()); m.delete(id); m.set(id, Date.now());
    if (m.size > 400) m.delete(m.keys().next().value);
    if (arr[0] === 'EVENT' && arr[1].kind !== BLOB_KIND) this._colaPon(r, id, b, r.ws);
  },
  _respondio(r, id) { this._colaSale(r, id); var t = r._salioT && r._salioT.get(id); if (t) { r._salioT.delete(id); if (t > (r.sacaAt || 0)) r.sacaAt = t; } },
  // 3011: pregunta mínima (una búsqueda por un id que no existe: todo relé contesta EOSE) a los relés abiertos; el que no dice
  // NADA en RELAY_PROBE_MS se da por muerto y se reconecta. minIdle: solo los que llevan callados al menos eso.
  _probeRelays(why, minIdle) {
    var self = this, t0 = Date.now();
    self.relays.forEach(function(r, u) {
      if (!r.open || !r.ws || r.probing) return;
      if (minIdle && t0 - (r.rxAt || r.openedAt || t0) <= minIdle) return;
      var ws = r.ws, sub = 'pb' + bytesToHex(_rnd(4));
      r.probing = true; var ocupada = self._linea(t0, [r]);
      self._send(r, ['REQ', sub, { ids: [RELAY_PROBE_ID], limit: 1 }]);
      setTimeout(function mira() {
        r.probing = false;
        if (r.ws !== ws || !r.open) return;            // ya se cerró o se reconectó entretanto
        var que = (r.rxAt || 0) < t0 ? self._ladoMira(r, ocupada()) : ''; if (que === 'espera') { r.probing = true; setTimeout(mira, RELAY_PROBE_MS); } if (que) return; // F-102
        if ((r.rxAt || 0) < t0) self._dropDead(u, r, why);
        else self._send(r, ['CLOSE', sub]);
      }, RELAY_PROBE_MS);
    });
  },
  // 3174: un envío sin respuesta de ningún relé en SEND_SILENT_MS: la pregunta mínima a esos relés (una por relé aunque haya
  // varios envíos a la vez: la respuesta sirve a todos). cb(true) si alguno dijo algo desde `since` en SEND_PROBE_MS más.
  _sendProbe(list, since, cb) {
    var self = this, t0 = Date.now();
    list.forEach(function(r) {
      if (!r.open || !r.ws || (r.sendProbeAt && t0 - r.sendProbeAt < SEND_PROBE_MS)) return;
      var ws = r.ws, sub = 'pb' + bytesToHex(_rnd(4));
      r.sendProbeAt = t0;
      self._send(r, ['REQ', sub, { ids: [RELAY_PROBE_ID], limit: 1 }]);
      setTimeout(function() { if (r.ws === ws && r.open && (r.rxAt || 0) >= t0) self._send(r, ['CLOSE', sub]); }, SEND_PROBE_MS);
    });
    // (b)9: vivo = contestó la pregunta o un OK desde `since` (lo que MANDO le llega). Antes bastaba que llegara cualquier cosa (rxAt): una
    // conexión que recibe pero no saca lo que escribo (medio cerrada tras un cambio de red, o un relé mudo) pasaba por viva
    setTimeout(function() { cb(list.some(function(r) { return r.open && self._saca(r, since); })); }, SEND_PROBE_MS);
  },
  // T-RELEMUDO: lo que prueba que la conexión SACA lo que mando es la respuesta a algo que salió desde `since`. El OK de un envío anterior,
  // llegado tarde, no: tras un cambio de red tapaba el corte de los ~5 s y el mensaje esperaba 12 s sin reconectar
  // Línea lenta (subiendo un archivo, lo nuevo hace cola detrás): una respuesta a algo anterior que llega pasados SEND_SILENT_MS sí cuenta: aún saca
  _saca(r, since) { return (r.sacaAt || 0) >= since || Math.max(r.okAt || 0, r.probeOkAt || 0) >= since + SEND_SILENT_MS; },
  _contesta(r, since) { return (r.probeOkAt || 0) >= since || (r.okAt || 0) >= since; },
  // 3085 (dueño 14-11: «el S24 cambia de Wi-Fi a datos en automático y muy rápido, ¿por qué nosotros somos lentos?»): la app solo
  // escuchaba «entré a un Wi-Fi»; al pasar de Wi-Fi a datos (o al revés) sus conexiones a los relés quedaban colgadas de la red vieja
  // —abiertas para la app, muertas de verdad— hasta que fallaban o hasta la comprobación de relés callados (redcambio.js: lo que le
  // mandaban tardaba 28 s en entrar). Ahora, al cambiar la red, se cierran y se abren por la nueva al momento, y se mide cuánto tardan.
  // 3109 (diagnóstico S23 3057 15-11 19:46:10: al volver la app llegaron 4 avisos en 3 ms —Wi-Fi → sin red → datos → Wi-Fi → datos— y
  // cada uno cerró y reabrió TODOS los relés: 3 vueltas de conexiones a medias; luego más de un minuto sin relés por datos): los avisos
  // seguidos se juntan (NET_CHANGE_SETTLE_MS) y se actúa una sola vez, con la red en la que quedó.
  _onNetChange(ev) {
    var self = this, t = String((ev && ev.type) || ''), prev = String((ev && ev.prev) || '');
    if (!self._netBurst) self._netBurst = { from: prev, seq: [] };
    self._netBurst.seq.push(t);
    clearTimeout(self._netBurstT);
    self._netBurstT = setTimeout(function() { var b = self._netBurst; self._netBurst = null; if (b) self._applyNetChange(b.from, b.seq); }, NET_CHANGE_SETTLE_MS);
  },
  _applyNetChange(prev, seq) {
    var self = this, t = seq[seq.length - 1];
    var NAMES = { wifi: 'Wi-Fi', cell: 'datos móviles', sat: 'satélite', eth: 'cable', vpn: 'VPN', none: 'sin red', other: 'otra red' }; // i18n-ok: registro
    var nm = function(x) { return NAMES[x] || x || '?'; };
    var burst = seq.length > 1 ? ' (' + seq.length + ' avisos seguidos: ' + [prev].concat(seq).map(nm).join(' → ') + '; una sola vez)' : ''; // i18n-ok: registro
    console.log('[NET] Cambio de red: ' + nm(prev) + ' → ' + nm(t) + burst + (t === 'none' ? ': espero a que vuelva' : ': reconecto los relés ya')); // i18n-ok: registro para el diagnóstico
    medRed(); self._subeRitmo = self._ladoBps = 0; self._lastNetChangeAt = Date.now(); // escalón 3: «primer mensaje tras un cambio de red» y reinicio del calendario Bluetooth
    try { if (typeof window !== 'undefined' && window.dispatchEvent) window.dispatchEvent(new CustomEvent('nexo:net:change', { detail: { type: t } })); } catch (e) {}
    if (t === 'none') { self._netChangeAt = 0; self._netTryAt = 0; self._noNet = true; self._sinRed(); return; } // 3185: el reloj se para sin red
    self._noNet = false; self._sinSalidaAt = 0; // F-BTSINRED-b: la red nueva tiene su margen
    // 3193: el tipo de red manda ya en las suscripciones que se rehacen ahora (sin esperar a la consulta del latido)
    // Grande 14 E2, CAMBIOS (2) a38bf0a: el COSTO no se adivina por el tipo (el hotspot de otro teléfono es Wi-Fi de pago; unos datos
    // ilimitados no): se pregunta YA al sistema (NOT_METERED, costoDeRed) y no se espera al latido. Sin la parte nativa, como antes.
    if (t === 'wifi' || t === 'eth') self.wifi = true; else if (t === 'cell' || t === 'sat') self.wifi = false; ponSat(self, t === 'sat', !!(self.gw && self.gw.roaming) && !self._sat); // F-39
    var plC = typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
    if (plC && typeof plC.lanStatus === 'function') {
      Promise.resolve(plC.lanStatus()).then(function(st) {
        if (!st || typeof st.wifi !== 'boolean') return;
        var antes = self._metered; self._metered = costoDeRed(st).net === 1;
        // CAMBIOS (2) 88b604c: la respuesta llega después de rehacer las conexiones: si el costo cambió, el reparto (_cellMode: cuántos
        // relés escucho y cuántas copias subo) se rehace otra vez con el costo bueno
        if (antes !== self._metered) { console.log('[NET] Costo de la red: ' + (self._metered ? 'de pago' : 'gratis') + ': rehago el reparto de relés'); self._reRepartoCosto(); } // i18n-ok: registro
      }).catch(function() {});
    } else if (t === 'wifi' || t === 'eth') self._metered = false; else if (t === 'cell' || t === 'sat') self._metered = true;
    self._netChangeAt = Date.now(); self._ownNetAt = self._netChangeAt; // 03-12: la caída es MÍA (calidad_live no la cuenta como cambio de camino del otro)
    var solapa = (t === 'wifi' || t === 'eth') && Date.now() < (self._solapaHasta || 0); // F-88: los datos de antes aún valen unos segundos
    self.relays.forEach(function(r, u) {
      if (r.gw) return;   // los puentes Bluetooth no dependen de la red del teléfono
      self._ladoFin(r, true); r.sideN = 0; // 01-12: el apartado creciente vuelve a empezar con la red nueva
      // F-17 S5: al que no abría, la red nueva le da UN intento (lo adelanta _neverSoon en el latido), no otra ráfaga: sus fallos siguen contando
      if (self._neverOpens(r)) { if (r.ws) self._dropDead(u, r, 'cambio de red'); return; }
      r.fails = 0; r.colgado = false; // 3114: los fallos de la red vieja no cuentan para la reserva
      if (solapa && r.open && r.ws) { self._relevo(u, r); return; } // F-88
      if (r.ws) self._dropDead(u, r, 'cambio de red');
      else { r.retryAt = 0; r.backoff = 2000; }
    });
    self.tick();
  },
  // Grande 14 E2 (CAMBIOS (2) 88b604c): el costo cambió tras el cambio de red: se rehacen las conexiones y suscripciones con él
  _reRepartoCosto() {
    var self = this;
    // F-88: con las de antes aún puestas no se corta nada: la nueva se suscribe al abrir, ya con el costo bueno, y las demás se ajustan aquí
    if (Date.now() < (self._solapaHasta || 0)) { self._ownSync(); self.tick(); return; }
    self.relays.forEach(function(r, u) {
      if (r.gw || (r.ws && !r.open)) return; // la que aún abre (el cambio de red ya la rehízo) se suscribe al abrir, con el costo bueno
      if (r.ws) self._dropDead(u, r, 'cambio de costo');
      else if (!self._neverOpens(r)) { r.retryAt = 0; r.backoff = 2000; } // F-17 S5: el apartado por no abrir sigue su espera
    });
    self.tick();
  },
  // 3011: los relés que no dijeron nada desde `since` (a un envío sin respuesta de ninguno) se dan por muertos
  // only (3151): el envío iba solo a esos (el relé propio): los demás no tenían por qué contestar
  // porOk ((b)9): tras una pregunta sin respuesta, muerto = no contestó ni la pregunta ni a nada de lo mandado desde `since` (aunque siga recibiendo cosas).
  // La que se abrió después de `since` (relevo por cambio de red) no: el sobre salió por la de antes
  _dropSilent(since, why, only, porOk) {
    var self = this;
    self.relays.forEach(function(r, u) { if (r.open && r.ws && (porOk ? !self._saca(r, since) && !((r.openedAt || 0) > since) : (r.rxAt || 0) < since) && (!only || only.indexOf(u) >= 0)) self._dropDead(u, r, why); });
    if (!self._realOpenCount() && typeof self._sospechaWifi === 'function') self._sospechaWifi('mensaje'); // F-86
  },
  // F-88 (dueño 24-12): de datos a un Wi-Fi ya estable, con los datos aún puestos (NetDatos.SOLAPA_MS): la conexión nueva se abre al lado y la
  // de antes sigue mandando y recibiendo hasta que abre; luego escucha un poco más (la respuesta a lo último que salió por ella). Si la nueva
  // no abre a tiempo, como siempre: se corta y se reintenta.
  _relevo(url, r) {
    var self = this, old = r.ws, w = null, t = null;
    _sinRelevo(r); self._ladoFin(r);
    try { w = r.factory ? null : (typeof self._newSocket === 'function' ? self._newSocket(url) : new WebSocket(url)); } catch (e) {}
    if (!w) { self._dropDead(url, r, 'cambio de red'); return; }
    var no = function() { if (!r.nueva || r.nueva.ws !== w) return; _sinRelevo(r); if (r.ws === old) self._dropDead(url, r, 'cambio de red'); };
    r.nueva = { ws: w, fin: function() { clearTimeout(t); _suelta(w); } };
    t = setTimeout(no, RELEVO_ABRE_MS);
    w.onclose = no; w.onerror = function() {};
    w.onopen = function() {
      clearTimeout(t); r.nueva = null;
      if (self.relays.get(url) !== r || (r.ws && r.ws !== old)) { _suelta(w); return; } // ya no hace falta
      if (r.ws) {
        self._ayerOido(r); medCierra(r, 'cambio de red'); // F-152: hasta aquí oyó la de antes
        old.onopen = old.onclose = old.onerror = null;
        old.onmessage = function(ev) { if (!/^\s*\[\s*"(AUTH|NOTICE)"/.test(String(ev.data).slice(0, 40))) self._onRelayMsg(url, r, ev.data); }; // su reto no es el de la nueva
        var tv = setTimeout(function() { r.vieja = null; _suelta(old); }, RELEVO_COLA_MS);
        r.vieja = { fin: function() { clearTimeout(tv); _suelta(old); } };
        r.sub = null; r.subP = null; r.subPs = null; r.probing = false;
      }
      self._connect(url, w);
    };
  },
  // 3011: cierra una conexión muerta SIN esperar su cierre (en una conexión muerta puede tardar minutos) y reconecta ya
  _dropDead(url, r, why) {
    var ws = r.ws, was = r.open; _sinRelevo(r);
    if (why === 'reparto') console.log('[NET] Relé ' + _relayHost(url) + ': conexión nueva para identificarme solo con las etiquetas que le tocan (reparto)'); // i18n-ok: registro
    else console.warn('[NET] Relé ' + _relayHost(url) + (why === 'cambio de red' ? ': la red cambió, reconecto por la nueva' : ' no contesta (' + why + '): conexión muerta, reconecto')); // i18n-ok: registro
    this._ayerOido(r);
    if (ws) { ws.onopen = null; ws.onmessage = null; ws.onclose = null; ws.onerror = null; try { ws.close(); } catch (e) {} }
    if (was) medCierra(r, why);
    r.open = false; r.ws = null; r.sub = null; r.subP = null; r.subPs = null; r.openedAt = 0; r.probing = false; r.eoseOnce = false;
    if (/^cambio de/.test(why)) this._ladoFin(r, true); this._sueltaWaits(r, 'conexión muerta');
    if (was && !this._oida && !this.online()) { console.log('[NET] Sin relés: internet no disponible'); this._ownNetAt = Date.now(); this._deafStart(this._ownNetAt); this._peersDownSoon(); }
    r.retryAt = 0; r.backoff = 2000;
    this._connect(url);
    // 3151: el propio muerto → leer de todos los públicos mientras se reconecta. 3193: después de volver a conectar (no antes): con datos
    // móviles, el que se está reabriendo sigue siendo de los 2 que se escuchan (si no, al reconectar todos por un cambio de red, se
    // pasaba un momento a escuchar en los siguientes para soltarlos enseguida)
    this._ownSync();
  },

  // 17 (diagnósticos 19-11 21:34/21:48): un envío por internet sin confirmación aunque los relés contestan. Lo que un relé reparte
  // EN VIVO se puede perder (S23 con datos y ahorro de batería: no oía al S24 en ~17 min con los relés «vivos»); lo guardado no. Se
  // le vuelve a pedir a cada relé que se escucha lo de los últimos minutos (desde fromMs): la confirmación perdida entra así. Con freno.
  resync(why, fromMs) {
    var self = this, now = Date.now();
    if (now - (self._resyncAt || 0) < RESYNC_MIN_GAP_MS) return 0;
    self._resyncAt = now;
    var n = 0;
    self.relays.forEach(function(r) { if (r.open && r.ws && r.sub) { self._subscribe(r, fromMs); n++; } });
    if (n) console.log('[NET] Sin confirmación de ' + (why || '?') + ': vuelvo a pedir a ' + n + ' relé(s) lo reciente (desde la vuelta anterior, 2 min como mucho' + (typeof fromMs === 'number' && fromMs > 0 ? '; el envío salió hace ' + Math.round((now - fromMs) / 1000) + ' s' : '') + ')'); // i18n-ok: registro (P7c, diag. 3278: sin hora de envío —«deslizar abajo»— decía «hace NaN s»)
    return n;
  },
  _subscribe(r, fromMs, tagsOnly) {
    if (this._oidoEspera(r, fromMs, tagsOnly)) return; // F-215
    // Seguridad 07-12 (revisión previa, releprop M4): al cambiar mis etiquetas (llave de presencia nueva, reparto…), solo lo que cambió
    if (tagsOnly && this._subDelta(r)) return;
    if (r.sub) this._send(r, ['CLOSE', r.sub]);
    if (r.subP) { this._send(r, ['CLOSE', r.subP]); r.subP = null; }
    // 3151: con el relé propio sano, este público solo publica (net_own.js). 3193: con datos móviles, tampoco escucha si no es de los 2
    if (!this._subWanted(r)) { r.sub = null; this._cellUnread(r); return; }
    var prevLive = !!r.sub && r.liveSub === r.sub;
    this._ayerOido(r); var subia = prevLive ? this._ayerValen(r) : null;
    r.sub = 'nx' + bytesToHex(_rnd(6));
    var full0 = this._seenFrom(r), from = full0.from; // F-25: desde la marca de ESTE relé (antes, una marca común a todos)
    // 3193: un relé que no se escuchó con datos móviles, al volver a escucharlo con Wi-Fi, desde que se dejó de escuchar (lo que un
    // contacto dejó solo en él mientras tanto, p. ej. si a él no le abrían los 2 que yo escuchaba). Con datos, lo de siempre.
    var gap = (this._unread && r.url && !(fromMs > 0)) ? this._unread.get(r.url) : undefined;   // 17: un resync no gasta el hueco pendiente
    if (gap !== undefined && !this._cellMode()) { from = Math.max(Math.min(from, gap), Date.now() - TTL_MSG * 1000); this._unread.delete(r.url); }
    var since = Math.max(0, Math.floor(from / 1000) - this._oidaMargen(r)); // F-212
    // 17: resync: solo lo de desde que salió el envío (30 s de margen), no el margen largo de siempre (serían datos repetidos)
    if (typeof fromMs === 'number' && fromMs > 0) {
      since = Math.max(Math.floor((Date.now() - RESYNC_MAX_BACK_MS) / 1000), Math.floor(fromMs / 1000) - 30);   // como mucho 2 min (lección 3130)
      // 06-12 (diag. S24 3229: 9090 de 9616 eventos bajados ya vistos): lo que trajo la vuelta anterior a ESTE relé ya está; solo pudo
      // perderse lo repartido en vivo después: desde esa vuelta (10 s de margen). Antes cada vuelta volvía a bajar los mismos 2,5 min.
      if (r.resyncAtS) since = Math.max(since, r.resyncAtS - 10);
      r.resyncAtS = Math.floor(Date.now() / 1000);
    }
    // F-33: tras una espera, desde que empezó (hasta su EOSE)
    if (r.repFrom && !this._enEspera(r)) { since = Math.min(since, Math.max(0, Math.floor(Math.max(r.repFrom, Date.now() - TTL_MSG * 1000) / 1000) - this._sinceMarginS())); r.repSub = r.sub; }
    // SEG-3 (07-12): en este relé, solo las etiquetas que le tocan (src/core/ruta/reparto.js); antes, TODAS en cada relé
    var on = this._tagsConn(r);
    // 06-12 (docs/PRESENCIA_RELES.md): y los avisos de presencia de mis contactos (por firmante; reemplazables: el relé da el último)
    var pf = this.presAuth && this.presAuth.size ? { kinds: [PRES_KIND], authors: Array.from(this.presAuth.keys()), since: Math.floor(Date.now() / 1000) - 1200 } : null;
    if (!on.p.length && !pf) { r.sub = null; return; }
    var ay = this._ayerFiltro(r, on.p, subia), vj = this._viejasFiltro(r, on.p); // F-152, F-176
    var isResync = typeof fromMs === 'number' && fromMs > 0, f0 = { kinds: [KIND], '#p': on.p, since: since };
    if (full0.lim && !isResync) f0.limit = full0.lim;
    // F-25: ¿el fin de lo guardado (EOSE) de ESTA petición deja al relé al día? La completa, sí; un resync (solo lo reciente), si la anterior ya iba en vivo
    r.markOk = on.p.length > 0 && (isResync ? !!r.markOk && prevLive : true); r.pendAt = 0;
    var req = on.p.length ? ['REQ', r.sub, f0] : ['REQ', r.sub]; // 06-12: y las de mis grupos
    var hm = this._histDe(r, on.p); // F-84 (por un puente solo pasa un filtro: esa vez, todo desde entonces)
    if (hm.length && r.gw) f0.since = Math.min(f0.since, Math.floor(Date.now() / 1000) - TTL_MSG); else if (hm.length) req.push({ kinds: [KIND], '#p': hm, since: Math.floor(Date.now() / 1000) - TTL_MSG });
    if (vj && r.gw) f0.since = Math.min(f0.since, vj.since); else if (vj) req.push(vj);
    // 06-12 (puente2 en rojo: «vuelta sin S» no llegaba nunca): un PUENTE solo deja subir REQ de UN filtro (gw_link.gwAllowUp) y tiraba
    // entera la de dos: en cuanto sabía la presencia de un contacto, quien sale por un puente no recibía NADA. Por un puente, la presencia
    // va en su propia suscripción (un puente anterior la rechaza sola y los mensajes siguen llegando)
    if (pf && r.gw && on.p.length) { this._send(r, req); r.subP = r.sub + 'p'; this._send(r, ['REQ', r.subP, pf]); return; }
    if (ay) req.push(ay);
    this._atrMas(r, req, on.p, since); // F-215: quien tiene el reloj atrasado
    if (pf) req.push(pf);
    this._send(r, req);
    r.subPs = on.p.slice(); r.subOk = new Set(r.authWs === r.ws ? r.authOk : []); r.subAs = pf ? pf.authors.join(',') : ''; r.subAtS = Math.floor(Date.now() / 1000);
  },
  // Cambiaron mis etiquetas (tick → _refreshTags): antes se volvía a pedir TODO a cada relé desde lastSeen − margen y bajaba otra vez
  // lo ya visto (con la llave de presencia y el reparto de SEG-2/3, eso pasaba tras cada saludo). Ahora: si en ESTE relé nada cambió, no
  // se toca; si cambió, lo que ya escuchaba se pide solo desde la suscripción anterior (10 s de margen) y lo NUEVO, con su historial
  // de siempre. true = hecho; false = suscripción completa (sin una anterior, o por un puente, que solo deja un filtro).
  // F-84: acaba de llegar la clave de un miembro que no es contacto: sus etiquetas de las que a ESTE relé aún no le pedí lo de los últimos
  // 7 días (lo que me dejó mientras no lo escuchaba). Queda hecho con el EOSE de esa petición, no al pedirlo; se olvida al día
  _histDe(r, ps, mira) {
    var h = this._histM, self = this, nxs = [];
    if (!h || !h.size || !r.url) return [];
    h.forEach(function(x, nx) { if (Date.now() - x.at > 86400000) h.delete(nx); });
    var out = ps.filter(function(t) { var nx = self.inTags.get(t), x = nx && h.get(nx); if (!x || x.ya.has(r.url)) return false; if (nxs.indexOf(nx) < 0) nxs.push(nx); return true; });
    if (!mira) r.histS = out.length ? { sub: r.sub, nxs: nxs } : null;
    return out;
  },
  // F-152: LO DE AYER, UNA VEZ POR HORA. La etiqueta de ayer de cada contacto solo trae ya lo de quien tiene el reloj atrasado: firmarla en cada
  // reconexión era la mitad de las identificaciones. En cada relé se apunta hasta cuándo se oyó DE VERDAD cada etiqueta (en vivo, y aceptada si
  // el relé pide identificarse). La de ayer se pide si en ese relé no consta (al abrir la app, relé o reparto nuevo), si no se oyó pasado el
  // cambio de día (faltaría lo del final del día) o si hace 1 h; y desde entonces, con otra hora de margen. Una vez pedida, se sigue oyendo
  // mientras dure esa conexión. Solo la de los contactos; la de hoy, los grupos y las solicitudes, como siempre.
  _porReciente(cs) { // los chats más recientes, los primeros en identificarse
    var at = function(c) { return Number(c && c.lastMessageAt) || 0; };
    return cs.map(function(c, i) { return [c, i]; }).sort(function(a, b) { return at(b[0]) - at(a[0]) || a[1] - b[1]; }).map(function(x) { return x[0]; });
  },
  _ayerPon(ayer) {
    var self = this, vale = this.inTags; this.tagAyer = ayer;
    this.relays.forEach(function(r) { self._ayerOido(r); if (r.oido) r.oido.forEach(function(at, t) { if (!vale.has(t)) r.oido.delete(t); }); });
  },
  _ayerOido(r) { // hasta aquí me dio todo lo de estas etiquetas (rxAt: lo último que se le oyó; una conexión muerta no cuenta)
    if (!r || r.gw || !r.open || !r.sub || !r.subPs || r.liveSub !== r.sub || !r.markOk || r.repFrom || !(r.rxAt > 0) || this._enEspera(r)) return;
    var m = r.oido || (r.oido = new Map()), at = Math.min(r.rxAt, Date.now());
    this._ayerValen(r).forEach(function(t) { if (at > (m.get(t) || 0)) m.set(t, at); });
  },
  // Las pedidas que el relé atendió de verdad: si pide identificarse, solo las que ya estaban aceptadas AL PEDIRLAS (hay relés que a las demás
  // contestan «no hay más» sin decir que falta identificarse)
  _ayerValen(r) {
    var pide = r.authWs === r.ws && r.authCh;
    return new Set((r.subPs || []).filter(function(t) { return !pide || (r.subOk && r.subOk.has(t)); }));
  },
  _ayerVence(r, t) {
    var at = (r.oido && r.oido.get(t)) || 0, now = Date.now();
    return !at || at > now || now - at >= AYER_CADA_MS || at < Math.floor(now / 86400000) * 86400000 + AYER_CAMBIO_MS;
  },
  // ¿Esta etiqueta es de ayer y a este relé no le toca aún? (la que ya se le pidió o se le firmó en esta conexión se queda)
  _ayerSobra(r, t) {
    if (!r || r.gw || !this.tagAyer || !this.tagAyer.has(t)) return false;
    if ((r.ws && r.authWs === r.ws && r.authP && r.authP.has(t)) || (r.sub && r.subPs && r.subPs.indexOf(t) >= 0)) return false;
    return !this._ayerVence(r, t);
  },
  // En una conexión que sigue abierta: ¿hay alguna de ayer que ya toca pedir?
  _ayerToca(r) {
    this._ayerOido(r); var ya = this.tagAyer && r && r.open && !r.gw && r.sub && r.subPs, self = this;
    return !!ya && this._tagsOn(r).p.some(function(t) { return self.tagAyer.has(t) && ya.indexOf(t) < 0; });
  },
  // De las que se le piden ahora, las de ayer que ya oyó antes: su filtro, desde entonces (la marca del relé subió con lo de hoy). null = ninguna
  _ayerFiltro(r, ps, ya) {
    var self = this, desde = Infinity, l = r.gw || !this.tagAyer || !r.oido ? [] : ps.filter(function(t) { return self.tagAyer.has(t) && r.oido.has(t) && !(ya && ya.has(t)); });
    l.forEach(function(t) { desde = Math.min(desde, r.oido.get(t)); });
    return l.length ? { kinds: [KIND], '#p': l, since: Math.max(0, Math.floor((Math.max(desde, Date.now() - TTL_MSG * 1000) - AYER_CADA_MS) / 1000)) } : null;
  },
  _subDelta(r) {
    if (!r.sub || !r.subPs || r.gw || r.subP || !r.open || !r.ws || !this._subWanted(r) || (r.repFrom && !this._enEspera(r))) return false;
    var on = this._tagsConn(r), old = new Set(r.subPs);
    var pf = this.presAuth && this.presAuth.size ? { kinds: [PRES_KIND], authors: Array.from(this.presAuth.keys()), since: Math.floor(Date.now() / 1000) - 1200 } : null;
    var as = pf ? pf.authors.join(',') : '', added = on.p.filter(function(t) { return !old.has(t); }), kept = on.p.filter(function(t) { return old.has(t); });
    if (!added.length && kept.length === old.size && as === r.subAs && !this._histDe(r, on.p, true).length) return true; // nada cambió en este relé
    if (!on.p.length) return false;
    var full0 = this._seenFrom(r), full = Math.max(0, Math.floor(full0.from / 1000) - this._sinceMarginS()); // F-25: la marca de este relé
    var recent = Math.max(full, (r.subAtS || 0) - 10);
    r.markOk = !!r.markOk && r.liveSub === r.sub; r.pendAt = 0; // F-25: lo que ya escuchaba se pide solo desde hace poco: al día solo si iba en vivo
    this._ayerOido(r); var ay = this._ayerFiltro(r, on.p, r.liveSub === r.sub ? this._ayerValen(r) : null); // F-152
    this._send(r, ['CLOSE', r.sub]);
    r.sub = 'nx' + bytesToHex(_rnd(6));
    var req = ['REQ', r.sub], vj = this._viejasFiltro(r, on.p); // F-176
    if (kept.length) req.push({ kinds: [KIND], '#p': kept, since: recent });
    var hm = this._histDe(r, on.p); // F-84
    if (hm.length) { added = added.filter(function(t) { return hm.indexOf(t) < 0; }); req.push({ kinds: [KIND], '#p': hm, since: Math.floor(Date.now() / 1000) - TTL_MSG }); }
    if (ay) { added = added.filter(function(t) { return ay['#p'].indexOf(t) < 0; }); req.push(ay); }
    if (vj) { added = added.filter(function(t) { return vj['#p'].indexOf(t) < 0; }); req.push(vj); }
    if (added.length) req.push(full0.lim ? { kinds: [KIND], '#p': added, since: full, limit: full0.lim } : { kinds: [KIND], '#p': added, since: full });
    this._atrMas(r, req, on.p, recent);
    if (pf) req.push(as === r.subAs ? Object.assign({}, pf, { since: Math.max(pf.since, (r.subAtS || 0) - 10) }) : pf);
    this._send(r, req);
    r.subPs = on.p.slice(); r.subOk = new Set(r.authWs === r.ws ? r.authOk : []); r.subAs = as; r.subAtS = Math.floor(Date.now() / 1000);
    return true;
  },

  // ---------- 3193: DATOS MÓVILES (dueño 17-11: «Ok» a 2 conexiones y 2 copias) ----------
  // ¿Con datos móviles? Lo dice la red (aviso de cambio de red o la consulta del latido: ni Wi-Fi ni cable). Sin saberlo (sin la parte
  // nativa), como siempre. Grande 14 E2 (CAMBIOS (3) a38bf0a): `_metered` sale ahora de NOT_METERED (costoDeRed), no del tipo: un
  // hotspot de otro teléfono (Wi-Fi de pago) también escucha en CELL_READ_RELAYS relés y sube CELL_BLOB_COPIES copias, como con datos. Por un puente (sin internet propio) no aplica: lo de los puentes va aparte.
  _cellMode() { return (this._metered === true || this._sat === true) && !this.gwOnly(); },
  // Los relés que se escuchan con datos: los CELL_READ_RELAYS primeros de la lista (orden fijo: los de siempre y luego los de reserva
  // en uso; el mismo en los dos teléfonos) que están abiertos, saltando los caídos. Uno de ellos que está conectando (aún no abre, sin
  // fallos) cuenta durante CELL_SETTLE_MS: así no se escucha un rato en el siguiente para soltarlo enseguida. wait: cuánto falta.
  _cellReaders() {
    var self = this, now = Date.now(), urls = [], open = [], wait = 0;
    this.relayUrls().some(function(u) {
      var r = self.relays.get(u);
      if (!r || r.gw) return false;
      if (r.open && r.ws) { urls.push(u); open.push(u); }
      else if (r.ws && !r.open && !r._sidelined && (r.fails || 0) === 0 && now - (r.connAt || 0) < CELL_SETTLE_MS) { urls.push(u); wait = Math.max(wait, (r.connAt || 0) + CELL_SETTLE_MS - now); }
      return urls.length >= CELL_READ_RELAYS;
    });
    return { urls: urls, open: open, wait: wait };
  },
  // Un relé que no se escucha por estar con datos: desde cuándo (lo último visto entonces) hay que pedirle lo suyo al volver al Wi-Fi
  _cellUnread(r) {
    if (!r || r.gw || !r.url || !this._cellMode() || (this._ownList().length && this._ownHealthy())) return;
    if (!this._unread) this._unread = new Map();
    if (!this._unread.has(r.url)) this._unread.set(r.url, this.state.lastSeen || (Date.now() - 2 * 86400000));
  },
  // 3205: los relés que la parte nativa (NetBg, app en segundo plano o cerrada) dejó de escuchar con datos móviles y aún no les pidió lo
  // suyo (gaps: url → desde cuándo, ms; llega con netBgDrain al volver la app). Se suman a los de la app (lo más antiguo) y, con Wi-Fi, a
  // uno ya suscrito se le vuelve a pedir desde ahí; los demás se piden así al abrir. Con datos queda para cuando vuelva el Wi-Fi.
  _bgGaps(gaps) {
    if (!gaps || typeof gaps !== 'object') return 0;
    var self = this, now = Date.now(), urls = this.relayUrls(), n = 0;
    Object.keys(gaps).forEach(function(u) {
      var at = Number(gaps[u]);
      if (urls.indexOf(u) < 0 || !isFinite(at) || at <= 0 || at > now) return;
      if (!self._unread) self._unread = new Map();
      var prev = self._unread.get(u);
      self._unread.set(u, prev === undefined ? at : Math.min(prev, at));
      n++;
      var r = self.relays.get(u);
      if (r && !r.gw && r.open && r.ws && r.sub && !self._cellMode()) self._subscribe(r);
    });
    if (n) console.log('[NET] ' + n + ' relé(s) que el teléfono dejó de escuchar con datos móviles en segundo plano: se les pide desde entonces'); // i18n-ok: registro
    return n;
  },
  // Una línea para el diagnóstico al cambiar de modo o de relés escuchados; y, si se espera a un preferido, volver a mirar a su hora
  _cellNote(cell) {
    var self = this;
    clearTimeout(this._cellT);
    if (cell) {
      var rd = this._cellReaders();
      if (rd.wait > 0) this._cellT = setTimeout(function() { self._ownSync(); }, rd.wait + 50);
      var key = rd.open.join(',');
      if (rd.wait === 0 && rd.open.length && key !== this._cellKey) {
        this._cellKey = key;
        console.log('[NET] Datos móviles: escucho ' + rd.open.length + ' relé' + (rd.open.length > 1 ? 's' : '') + ' (' + rd.open.map(_relayHost).join(', ') + ') y subo ' + CELL_BLOB_COPIES + ' copias de cada trozo de archivo; publico en todos los abiertos'); // i18n-ok: registro
      }
    } else if (this._cellOn) {
      this._cellKey = '';
      if (this._metered !== true) console.log('[NET] Wi-Fi: escucho todos los relés y subo cada trozo de archivo a todos'); // i18n-ok: registro (solo por un puente: nada que decir)
    }
    this._cellOn = cell;
  },
  // Buzón de archivos: copias de cada trozo (0 = a todos los abiertos, como siempre) y a qué relés: los primeros abiertos de la lista
  // (los que escucho, y quizá el otro también), sin los ya probados
  blobCopies() { return this._cellMode() ? CELL_BLOB_COPIES : 0; },
  blobCellUrls(n, skip) {
    var self = this;
    return this.relayUrls().filter(function(u) { var r = self.relays.get(u); return !!(r && r.open && r.ws && !r.gw) && (!skip || skip.indexOf(u) < 0); }).slice(0, n);
  },

  // ---------- F-25 (dueño 22-12; auditoría P-10): «visto hasta» POR RELÉ ----------
  // HECHO: un texto que un contacto dejó con el otro sin conexión no llegó nunca, aunque los nuevos sí. CAUSA: a cada relé se le pedía
  // desde UNA marca común (state.lastSeen − margen), que sube con lo que entrega CUALQUIER relé: el relé que abría después de que otro
  // ya había entregado algo más nuevo recibía un `since` posterior a lo que solo él guardaba. Ahora state.seenBy[url] = hasta qué fecha
  // ESTE relé me dio todo lo suyo, y sube solo con (a) un sobre que ÉL entregó y abrió bien (o repetido de uno ya abierto), ya en vivo;
  // (b) su fin de lo guardado (EOSE) de una petición que lo deja al día: entonces vale la marca común (me dio todo lo que tenía desde su
  // marca). A medias de lo guardado NO sube (pendAt): si la conexión cae ahí, se vuelve a pedir desde donde estaba. state.lastSeen sigue
  // siendo la marca común (la escucha nativa, _bgConfig). Un puente (gw) no lleva marca propia: como siempre.
  _seenFrom(r) {
    var st = this.state || (this.state = {}), glob = st.lastSeen || 0;
    if (!r || !r.url || r.gw) return { from: glob || (Date.now() - 2 * 86400000), lim: 0 };
    // Primera vez con esta versión: los relés de hoy heredan la marca común (lo de siempre, sin volver a bajar nada)
    if (!st.seenBy) { var m0 = st.seenBy = {}; if (glob) { this.relayUrls().forEach(function(u) { m0[u] = glob; }); this.relays.forEach(function(x, u) { if (!x.gw) m0[u] = glob; }); } this._saveState(); }
    var mk = Number(st.seenBy[r.url]) || 0;
    if (mk > 0) return { from: glob ? Math.min(mk, glob) : mk, lim: 0 };
    // nunca escuchado: lo que pueda guardar para mí (7 días), acotado; con el reloj adelantado, nunca después de lo último visto (sería pedir «desde el futuro»)
    var sem = Date.now() - TTL_MSG * 1000;
    return { from: glob ? Math.min(glob, sem) : sem, lim: SEEN_NEW_LIMIT };
  },
  _seenUp(r, at) {
    if (!r || !r.url || r.gw || !(at > 0) || this._enEspera(r) || (r.repFrom && r.sub !== r.repSub)) return; // F-33: en espera (o recién acabada) no se le pidió todo lo que le toca: la marca no sube
    var st = this.state || (this.state = {}), m = st.seenBy || (st.seenBy = {}), self = this;
    at = Math.min(at, Date.now());
    if (at <= (Number(m[r.url]) || 0)) return;
    m[r.url] = at;
    if (Object.keys(m).length > SEEN_MAX_URLS) Object.keys(m).forEach(function(u) { if (!self.relays.has(u)) delete m[u]; });
    this._saveState();
  },
  // Lo entregó este relé: en vivo y al día sube ya; a medias de lo guardado espera a su EOSE
  _seenRel(r, at) {
    if (!r || !r.url || r.gw || !r.sub || !r.markOk) return;
    if (r.liveSub === r.sub) this._seenUp(r, at); else if (at > (r.pendAt || 0)) r.pendAt = at;
  },
  _seenEose(r) { if (r && r.markOk) this._seenUp(r, Math.max(r.pendAt || 0, (this.state && this.state.lastSeen) || 0)); if (r) r.pendAt = 0; },
  // Un sobre que se abrió bien (1 a 1 o de grupo): su fecha, nunca más allá de «ahora» (SEC-1), sube la marca común y la del relé (src)
  _seenEv(src, ev) {
    var at = Math.min((Number(ev && ev.created_at) || 0) * 1000, Date.now());
    if (!(at > 0)) return;
    if (at > (this.state.lastSeen || 0)) { this.state.lastSeen = at; this._saveState(); }
    var ok = this._okAt || (this._okAt = new Map());
    if (typeof ev.id === 'string') { ok.set(ev.id, at); if (ok.size > 4000) { var n = 0; ok.forEach(function(v, k) { if (n++ < 1000) ok.delete(k); }); } }
    this._seenRel(src, at);
  },

  // 3212 (diagnóstico de Marcos 17-11 16:13: 2,6 MB en el primer minuto tras abrir, 528 de 546 eventos repetidos): al (re)suscribir un
  // relé se pedía desde «lo último visto − 10 min» (margen fijo para relojes desfasados): cada vez que se abre la app (la escucha
  // nativa ya entregó eso) o cambia la red, cada relé volvía a mandar 10 min de todo. Ahora el margen es el desfase que de verdad se
  // ve en lo que llega EN VIVO (cuánto más viejo que «ahora» viene un sobre recién publicado: reloj atrasado del otro, un puente que
  // lo publicó tarde) + 30 s, entre 2 y 10 min; se recuerda 12 h (sobrevive a reabrir la app). La escucha nativa ya usa margen 0.
  _sinceMarginS() {
    var st = this.state || {}, lag = (Number(st.lagS) > 0 && Date.now() - (Number(st.lagAt) || 0) < LAG_KEEP_MS) ? Number(st.lagS) : 0;
    return Math.min(SINCE_MARGIN_MAX_S, Math.max(SINCE_MARGIN_MIN_S, Math.ceil(lag) + 30));
  },
  _noteLag(ev) {
    var ca = Number(ev && ev.created_at);
    if (!isFinite(ca) || ca <= 0) return;
    var lag = Date.now() / 1000 - ca;
    if (!(lag > 0) || lag > 86400) return;                    // reloj adelantado (no hace falta margen) o algo de otro día
    if (!_pageAwakeSince(ca * 1000)) return;                  // 3249: esperó a que esta app despertara (no es retraso del relé)
    if (ca * 1000 < (typeof this._appStart === 'number' ? this._appStart : _PG_START)) return; // 03-12: de antes de abrir la app (arranque en frío)
    var st = this.state || (this.state = {}), now = Date.now();
    var cur = (Number(st.lagS) > 0 && now - (Number(st.lagAt) || 0) < LAG_KEEP_MS) ? Number(st.lagS) : 0;
    if (lag <= cur) return;
    st.lagS = Math.round(lag); st.lagAt = now;
    if (lag > SINCE_MARGIN_MIN_S - 30) console.log('[NET] Un sobre llegó ' + Math.round(lag) + ' s después de su hora: margen al reconectar ' + this._sinceMarginS() + ' s'); // i18n-ok: registro
    if (typeof this._saveState === 'function') this._saveState();
  },

  // 3128: cuenta de lo bajado de los relés desde que arrancó la app (todo y por relé)
  _rxStat(url) {
    var st = this._rx || (this._rx = { since: Date.now(), all: { bytes: 0, ev: 0, dup: 0, dupBytes: 0 }, by: new Map() });
    var h = _relayHost(url), one = st.by.get(h);
    if (!one) { one = { bytes: 0, dupBytes: 0 }; st.by.set(h, one); }
    return { all: st.all, one: one };
  },
  rxLine() {
    var st = this._rx;
    if (!st || !st.all.bytes) return '';
    var mb = function(b) { return b >= 1048576 ? (Math.round(b / 104857.6) / 10).toString().replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB'; };
    var by = Array.from(st.by.entries()).filter(function(e) { return e[1].bytes > 0; }).sort(function(a, b) { return b[1].bytes - a[1].bytes; }).slice(0, 6)
      .map(function(e) { return e[0] + ' ' + mb(e[1].bytes) + (e[1].dupBytes ? ' (repetido ' + mb(e[1].dupBytes) + ')' : ''); }); // i18n-ok: texto para el desarrollador
    return 'bajado de los relés desde que se abrió la app (hace ' + Math.max(1, Math.round((Date.now() - st.since) / 60000)) + ' min): ' + mb(st.all.bytes) + ', ' + // i18n-ok
      st.all.ev + ' eventos, ' + st.all.dup + ' ya vistos (' + mb(st.all.dupBytes) + ')' + (by.length ? ' · ' + by.join(' · ') : '') + // i18n-ok
      (this._ownList().length ? ' · relé propio: ' + (this._ownHealthy() ? 'en uso' : 'caído, leo de los públicos') : ''); // i18n-ok: 3151
  },

  _onRelayMsg(url, r, data) {
    var m;
    // SEC-4 (auditoría 28-10): un relé malicioso podría mandar un frame enorme → pico de memoria del WebView. Igual que
    // el nativo (SafeJson), se descarta lo que exceda con holgura un evento legítimo antes de analizarlo.
    if (typeof data === 'string' && data.length > MAX_RELAY_FRAME) { console.warn('[NET] Frame de relé demasiado grande (' + data.length + '): descartado'); return; }
    var len = typeof data === 'string' ? data.length : 0, rx = this._rxStat(url);
    rx.all.bytes += len; rx.one.bytes += len;
    try { m = JSON.parse(data); } catch (e) { return; }
    if (!Array.isArray(m)) return;
    // 3128 (diagnóstico S24 3067: 66 MB en 17 min sin saber de dónde): lo que llega de cada relé y cuánto era REPETIDO (ya visto)
    if (m[0] === 'EVENT' && m[2] && typeof m[2].id === 'string') { rx.all.ev++; if (this.seen && this.seen.has(m[2].id)) { rx.all.dup++; rx.all.dupBytes += len; rx.one.dupBytes += len; redRepe(r, r.liveSub === r.sub, len); } }
    // Fase B (2969): respuestas a una bajada por id (fetchEvents) — van a su recolector, no al buzón
    if (r.fetches && typeof m[1] === 'string' && r.fetches.has(m[1])) {
      var fj = r.fetches.get(m[1]);
      if (m[0] === 'EVENT' && m[2]) fj.onEvent(m[2]);
      else if (m[0] === 'EOSE' || m[0] === 'CLOSED') fj.done();
      return;
    }
    // (b)9: la respuesta a la pregunta mínima de un envío (sub «pb…») prueba que lo que YO mando llega; rxAt solo prueba que recibo
    if ((m[0] === 'EOSE' || m[0] === 'CLOSED') && typeof m[1] === 'string' && m[1].indexOf('pb') === 0) { r.probeOkAt = Date.now(); this._respondio(r, m[1]); return; }
    if (this._atrMsg(r, m)) return; // F-215
    if (m[0] === 'EOSE' && r.repSub && m[1] === r.repSub) { r.repFrom = 0; r.repSub = null; } // F-33: lo de la espera ya entró
    if (m[0] === 'EOSE') { r.eoseAt = Date.now(); if (typeof m[1] === 'string' && m[1].indexOf('pa') === 0) { this._send(r, ['CLOSE', m[1]]); return; } } // puerta de llegadas (net_link.arrivalsSettled)
    if (m[0] === 'EVENT' && m[2] && r.subP && m[1] === r.subP) { if (m[2].kind === PRES_KIND) this._onEvent(m[2]); } // 06-12: la de presencia (puente)
    else if (m[0] === 'EVENT' && m[1] === r.sub && m[2]) { if (r.liveSub === r.sub) this._noteLag(m[2]); this._atrLlega(r, m[2]); var okAt = this._okAt && this._okAt.get(m[2].id); if (okAt) this._seenRel(r, okAt); this._onEvent(m[2], r); } // F-25: un repetido ya abierto también cuenta para la marca de ESTE relé
    else if (m[0] === 'EOSE' && m[1] === r.sub) { if (r.histS && r.histS.sub === r.sub && this._histM) { r.histS.nxs.forEach(function(nx) { var x = this._histM.get(nx); if (x) x.ya.add(r.url); }, this); r.histS = null; } r.liveSub = r.sub; this._seenEose(r); this._viejasEose(r); if (!r.eoseOnce) { r.eoseOnce = true; this._ownSync(); } } // 3151: suscripción confirmada; 3212: desde aquí, en vivo
    else if (m[0] === 'OK') {
      r.okAt = Date.now(); // (b)9: contestó a algo que publiqué (sí o no): lo que mando le llega
      this._respondio(r, m[1]);
      // 3348: un «no» por límite o castigo pone al relé en pausa para publicar, aunque nadie espere ya esa respuesta (otro relé dijo OK
      // antes): si no, se le seguía mandando todo y cada sobre era otra infracción. No por la respuesta a una identificación (NIP-42).
      var limA = m[2] === false && AUTH_LIM.test(String(m[3] || '')); // F-33: por identificarse de más, no por publicar
      if (limA && !(r.authIds && r.authIds.has(m[1]) && this._unaId(r))) this._authLimite(url, r, m[3]); // F-170: a un AUTH del de una clave por conexión, no es una pausa
      else if (m[2] === false && !(r.authIds && r.authIds.has(m[1])) && typeof this._relayLimitNote === 'function') this._relayLimitNote(url, r, m[3], m[1]);
      // Fase 1 (republicar el mismo evento): «duplicate: ya lo tengo» = guardado, aunque algún relé lo diga con OK false (NIP-01)
      var okD = !!m[2] || /^duplicate:/i.test(String(m[3] || ''));
      if (okD) r._sinOkN = 0; // (b)9: confirma: se acaba la racha «sin OK»
      // F-76: el que dice que no a todo, en pausa; un OK (también el de identificarse) quita la racha
      if (typeof this._relayNoSeguido === 'function') { if (okD) { this._relayNoFin(r); this._sondaOk(r, m[1]); } else if (!limA && !(r.authIds && r.authIds.has(m[1]))) this._relayNoSeguido(url, r, m[3], m[1]); }
      var tardio = !!(r._sinOkIds && r._sinOkIds.delete(m[1])); // (b)9: ya contado como «sin OK» (no se cuenta dos veces)
      if (!tardio && !limA && !(r.authIds && r.authIds.has(m[1])) && typeof this._relayScore === 'function') this._relayScore(url, r, okD, m[3]); // fase 1 B.5.3: puntuar
      if (typeof this._relayResult === 'function') this._relayResult(r.realUrl || url, m[1], okD, m[3]); // dueño 06-12: conteo real para el diagnóstico
      if (r.gw && !okD && /tope de archivos del puente/.test(String(m[3] || '')) && this.gw) this.gw.mb.noCabe(this.gw.bridges.get(r.gw)); // F-182
      var fn = r.waits.get(m[1]); if (fn) { r.waits.delete(m[1]); fn(okD, m[3]); }
    }
    else if (m[0] === 'AUTH' && typeof m[1] === 'string') { r.challenge = m[1]; this._auth(url, r, m[1]); }
    else if (m[0] === 'NOTICE') { if (AUTH_LIM.test(String(m[1] || ''))) this._authLimite(url, r, m[1]); }
    else if (m[0] === 'CLOSED' && m[1] === r.sub) {
      // Algunos relés piden identificarse (NIP-42) para leer mensajes privados: tras hacerlo, se vuelve a pedir
      var noA = AUTH_LIM.test(String(m[2] || '')), si = r.authed && r.authWs === r.ws, esp; if (noA) this._authLimite(url, r, m[2]);
      if (!noA && si && (this._unaId(r) || /^auth-required/.test(String(m[2] || '')))) { noA = true; this._authLimite(url, r, 'rate-limited: auth'); } // F-170: aceptó alguna y la quiere de todas: sin insistir en cada vuelta (si = identificado en ESTA conexión); lo que escriba no alarga la pausa
      if (noA || /^auth-required/.test(String(m[2] || ''))) {
        r.sub = null; esp = this._enEspera(r) ? r.hold : null; if (esp) esp.p = [];
        if (si && !(esp && esp.cerrada)) { if (esp) esp.cerrada = true; this._subscribe(r); } else r.needSub = true; // en espera, una vez y solo con las aceptadas
      }
    }
  },

  // NIP-42: el relé pide demostrar quién lee: se firma su reto con las claves de mis etiquetas
  // F-33 (diagnóstico de un S24: nos.lol y nostr.mom «rate-limited: too many auth attempts» y 20–40 s sin publicar). CAUSA: cada cambio de
  // reparto que quitaba una etiqueta cerraba y abría la conexión al momento, y cada cambio, además, volvía a firmar con TODAS las claves
  // (≤ 40). Ahora: (1) en una conexión cada clave se firma una vez; (2) si sobra alguna (SEG-3: conexión nueva, el relé no suma las de
  // antes), los cambios seguidos se juntan en UNA reconexión: a REP_JUNTA_MS la primera y luego con espera creciente por relé; (3) el aviso
  // del relé es un límite de IDENTIFICACIÓN: ni AUTH ni conexión nueva en él hasta que pase. Mientras espera (r.hold) esa conexión sigue
  // oyendo lo que ya oía y no se le enseña NINGUNA etiqueta nueva (ni firma ni REQ: las ligaría a las de antes); al soltarla se le pide lo
  // nuevo desde que empezó la espera (r.repFrom): no se pierde nada.
  _enEspera(r) { return !!(r && r.hold && r.ws && r.hold.ws === r.ws); },
  _authNoHasta(r) { var h = (r && r.authLim && r.authLim.hasta) || 0; return h > Date.now() ? h : 0; },
  // Reabriéndose por el reparto: vuelve en ~1 s, sigue contando como «dónde leo» (si no, los demás relés cambiaban de etiquetas y reconectaban también)
  _vuelveYa(r) { return !!(r && r.ws && r.repAt && Date.now() - r.repAt < REP_VUELVE_MS); },
  // Las etiquetas que se le piden a ESTA conexión: las que le tocan o, en espera, las que ya oía y las que ya firmó
  _tagsConn(r) {
    var on = this._tagsOn(r); if (!this._enEspera(r)) return on;
    var p = new Set(r.hold.p); (r.authOk || []).forEach(function(t) { p.add(t); });
    return { p: Array.from(p), keys: on.keys };
  },
  _authEspera(r) {
    if (!this._enEspera(r)) {
      r.hold = { ws: r.ws, at: Date.now(), p: r.sub ? (r.subPs || Array.from(r.authP || [])).slice() : [] };
      r.repSub = null; if (!r.repFrom) r.repFrom = this._seenFrom(r).from; // desde la marca de ESTE relé (F-25)
    }
    return r.hold;
  },
  _authSuelta(r) { r.hold = null; clearTimeout(r.holdT); r.holdT = null; },
  _authReloj(url, r, at) {
    var self = this; if (r.holdT) return; // ya hay uno: al sonar se vuelve a mirar
    r.holdT = setTimeout(function() {
      r.holdT = null;
      if (self.relays.get(url) !== r || !r.open || !self._enEspera(r)) return;
      if (!r.challenge) { self._authSuelta(r); r.needSub = false; self._subscribe(r); return; } // sin reto no hay nada que firmar: se le vuelve a pedir (antes, sordo)
      var s = r.sub; self._auth(url, r, r.challenge);
      if (r.open && !self._enEspera(r) && r.sub === s && !r.needSub) self._subscribe(r, 0, true);
    }, Math.max(50, at - Date.now()));
    if (r.holdT && r.holdT.unref) r.holdT.unref();
  },
  // El relé dijo «too many auth attempts» (a un AUTH, a un EVENT, en un NOTICE o al cerrar la suscripción)
  _authLimite(url, r, msg) {
    if (!this._authNoHasta(r)) { // si no, el mismo límite (quizá en otra conexión, que también espera)
      var st = anotarLimite(r.authLim || null, msg, Date.now()); if (!st) return;
      r.authLim = st; medLimite(r);
      console.log('[NET] Relé ' + _relayHost(r.realUrl || url) + ' limita la identificación («' + String(msg || '').substring(0, 90) + '»): ni me identifico ni lo reabro en ' + Math.round((st.hasta - Date.now()) / 1000) + ' s (' + st.n + '.ª vez); los demás siguen'); // i18n-ok: registro
    }
    if (r.ws) { this._authEspera(r); this._authReloj(url, r, r.authLim.hasta + 500); }
  },
  // F-85: tras un límite, identificarse poco a poco: tantas por vez y una vez cada LOTE_MS (0 = sin freno). PORQUÉ: todas de golpe volvían a
  // toparlo y la pausa se doblaba, sin salir nunca. Con cada límite seguido, menos por vez; media hora desde que pasó. Igual que NetBgRele.lote
  _authLote(r, now) { var l = r.authLim; return !l || now - l.hasta > LIMITES.LIMIT_FORGET_MS ? 0 : Math.max(2, 16 >> Math.min(4, Math.max(1, l.n || 1))); },
  _authFin(r) {
    r.authed = r.authOk.size > 0; if (!r.authed) return; this._caroNota(r); // F-240
    if (r.needSub) { r.needSub = false; this._subscribe(r); } else if (this._enEspera(r) && r.sub && !this._authNoHasta(r)) this._subscribe(r, 0, true); // por lotes: lo recién aceptado
  }, // sin ninguna aceptada no se vuelve a pedir (era un bucle REQ → CLOSED)
  _auth(url, r, challenge) {
    var self = this, ws = r.ws; if (!ws) return;
    var on = self._tagsOn(r), now = Date.now(), lim = self._authNoHasta(r); // SEG-3: solo las claves de las etiquetas que escucho en ESTE relé
    if (r.authWs !== ws) { r.authWs = ws; r.authP = new Set(); r.authCh = null; self._authSuelta(r); if (r.loteMas) { r.loteMas = false; r.loteAt = 0; } }
    if (r.authCh !== challenge) { r.authCh = challenge; r.authIn = new Set(); r.authOk = new Set(); r.authNo = new Set(); r.subOk = null; r.unaN = 0; r.authed = false; } // authP: firmadas aquí (el relé ya las vio); authIn: sin un «no»; authOk: aceptadas
    // SEG-3: si en ESTA conexión ya firmé con claves que ahora no le tocan (antes del reparto), conexión nueva: el relé no suma las de antes
    var sobran = Array.from(r.authP).some(function(p) { return on.p.indexOf(p) < 0 && !(self._reqMias && self._reqMias.has(p)); }); // F-85: mi buzón de solicitudes no sobra
    if (sobran || lim) {
      var h = self._authEspera(r), toca = lim ? lim + 500 : 0;
      if (sobran) {
        if (r.repAt && now - r.repAt >= REP_CALMA_MS) r.repN = 0;
        toca = Math.max(toca, h.at + REP_JUNTA_MS, r.repN ? r.repAt + Math.min(REP_MIN_MS * Math.pow(2, r.repN - 1), REP_MAX_MS) : 0);
      }
      if (now < toca) { self._authReloj(url, r, toca); return; }
      self._authSuelta(r); r.repN = (r.repN || 0) + 1; r.repAt = now;
      self._dropDead(url, r, 'reparto'); return;
    }
    var firmar = on.p.filter(function(p) { return self.tagSk && self.tagSk.get(p); }).filter(function(p) { return !r.authIn.has(p) && !r.authNo.has(p); }); var todas = firmar; firmar = self._unaRecorta(r, todas); // F-170
    var gr = self._authLote(r, now), lote = gr || AUTH_MAX, tandas = gr > 0 || !!r.loteMas; // F-152: AUTH_MAX por vez, las primeras (chats recientes) delante; antes, de la 41 en adelante no se firmaba ninguna
    // por lotes (F-85): la conexión sigue «en espera» (r.hold): se le piden solo las aceptadas y, al acabar, todo lo de desde que empezó
    var luego = firmar.length && now >= (r.loteAt || 0) && now - (r.loteAt || 0) < LOTE_MS ? r.loteAt + LOTE_MS : 0;
    if (luego || firmar.length > lote) {
      self._authEspera(r); r.loteMas = !gr;
      if (luego) { self._authReloj(url, r, luego); return; } // sin gastar aún las firmas del relé de una sola identificación
      if (!r.sub) r.needSub = true;
      firmar = firmar.slice(0, lote); self._authReloj(url, r, now + LOTE_MS);
    } else { if ((gr || r.loteMas) && self._enEspera(r) && firmar.length) r.needSub = true; self._authSuelta(r); if (!gr) { r.loteMas = false; r.loteAt = 0; } }
    self._unaCuenta(r, todas, firmar.length);
    if ((gr || r.loteMas) && firmar.length) r.loteAt = now;
    var pending = firmar.length;
    if (!pending) { self._authFin(r); return; }
    r.authed = false; medAuth(r, pending, tandas);
    // Un relé que no contesta a alguna no deja sin pedir las demás (como NetBgRele.authTarda); si contesta tarde, se vuelve a pedir
    var tarde = null, masT = false, cerrado = false, mira = setTimeout(function() { if (cerrado || r.ws !== ws || r.authCh !== challenge) return; cerrado = true; if (r.authOk.size) { r.needSub = true; self._authFin(r); } }, AUTH_TARDA_MS);
    if (mira && mira.unref) mira.unref();
    firmar.forEach(function(p) {
      var ev = _event(self.tagSk.get(p), 22242, [['relay', r.realUrl || url], ['challenge', challenge]], ''); // por un puente: el relé de verdad
      if (!r.authIds) r.authIds = new Set();
      if (r.authIds.size > 200) r.authIds.clear();
      r.authIds.add(ev.id); // 3348: su «no» no es un límite
      r.authP.add(p); r.authIn.add(p);
      r.waits.set(ev.id, function(ok, por) {
        if (r.ws !== ws || r.authCh !== challenge) return;
        if (!ok && AUTH_UNA.test(String(por || '')) && r.authOk.size) self._unaAprende(url, r);
        if (ok && r.authOk.size && !r.authOk.has(p) && self._unaId(r)) masT = true; // ya acepta varias: las demás, como siempre
        if (ok) r.authOk.add(p); else { r.authIn.delete(p); if (!AUTH_LIM.test(String(por || '')) && r.ws) r.authNo.add(p); } // la rechazada por límite se firma otra vez cuando toque; la que no quiere (F-152), no en esta conexión: con más de AUTH_MAX, cada tanda repetía las mismas
        --pending; if (cerrado) { if (masT) { masT = false; self._unaOlvida(url, r); } else if (ok && !tarde) tarde = setTimeout(function() { tarde = null; if (r.ws === ws && r.authCh === challenge) { r.needSub = true; self._authFin(r); } }, 500); return; } // las tardías, juntas
        if (pending === 0) { cerrado = true; clearTimeout(mira); if (masT) { masT = false; self._unaOlvida(url, r); } else self._authFin(r); }
      });
      self._send(r, ['AUTH', ev]);
    });
  },
};
