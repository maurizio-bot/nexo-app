/**
 * lan.js v1.2 — Wi-Fi normal: hablar con un contacto que está en la misma red Wi-Fi (casa, oficina, un local),
 * aunque no esté a alcance de Bluetooth. Mucho más rápido que Bluetooth y sin montar grupo como Wi-Fi Direct.
 * v1.1 (reglas del dueño, docs/PENDIENTES.md): el Wi-Fi del mismo router manda. El latido y el corte los hace la
 *   parte nativa (LanHub), que sigue aunque la app esté en segundo plano: antes el latido era de la app y, al elegir
 *   una foto en la galería o con la pantalla bloqueada >25 s, el otro daba el Wi-Fi por caído y pasaba a Bluetooth.
 *   Un corte no cambia de camino enseguida: se reconecta y hay un margen (GRACE_MS). Mala señal (ida y vuelta muy
 *   lenta, medida por el latido nativo): lo nuevo va por Bluetooth hasta que mejora, y vuelve solo al Wi-Fi.
 * v1.2 (idea del dueño): además del anuncio mDNS, escaneo activo de la red (Kotlin LanBeacon): al entrar en una red
 *   Wi-Fi, al volver a la app y cada minuto pregunta a toda la red "¿hay algún NEXO?" (difusión y, al entrar o cada
 *   5 min, dirección por dirección). Sirve con routers, repetidores y redes en malla que no dejan pasar el mDNS.
 * v1.3 (ronda 2760, regla del dueño: el Wi-Fi se mantiene, sin brincar): mala señal solo tras ~12 s seguidos y se vuelve
 *   tras ~30 s buenos; con mala señal lo nuevo va por internet (los dos en Wi-Fi) y, si no hay, por Bluetooth; tras un
 *   corte se espera 15 s a que vuelva.
 * v1.4 (3022/3023, dueño 12-11): durante el margen lo nuevo va por otro camino listo; el margen es el promedio medido de
 *   reconexión con ese contacto + 2 s, entre 2 y 5 s (sin Wi-Fi propio: se cambia al momento).
 *
 * - (Seguridad 07-12) Con la llave v2 del código rotativo (ble_rid.js, solo la tienen mis contactos) la marca es
 *   HMAC(llave, "nexo-lan3|"+época) y cambia cada 15 min (el nativo la recalcula solo); la del día sigue mientras algún contacto
 *   pueda tener build vieja.
 * - Cada teléfono se anuncia en la red (NSD/mDNS, lo mismo que Bonjour en iPhone) con una marca del día:
 *   SHA-256("nexo-lan2|<CLAVE PÚBLICA>|<fecha UTC>") recortado (23-11, 12A; antes con el NEXO ID). Solo quien tiene su clave (un contacto) la
 *   reconoce; un desconocido en la misma red no ve quién eres. Cambia cada día.
 * - Al ver la marca de un contacto se conecta (TCP, Kotlin LanHub). Antes de usar la conexión se comprueba con el
 *   cifrado de extremo a extremo: 'lv' lleva un número al azar cifrado para el contacto y solo el de verdad puede
 *   devolverlo ('lw'). Hasta entonces no se acepta nada más por ella.
 * - Comprobada, la conexión es un enlace más para la app (dispositivo "lan:<NEXO ID>"): textos, fotos, vídeos y
 *   archivos van por ella con el mismo protocolo (cifrado, confirmaciones, reenvíos) que por Bluetooth.
 */
import { e2eSealText, e2eOpenText, e2eOuterAd, e1Retired } from '../vault/e2e_proto.js';
import { e2eMyPublicKey, e2eAckTag } from '../vault/e2e_crypto.js';
import { lanToken3, ridEpoch, ridEpochSeconds } from './ble_rid.js';

var TICK_MS = 4000;
var REDISCOVER_MS = 60000;
var GRACE_MS = 15000;         // (hasta la 3022) margen fijo tras un corte; desde la 3023 el margen es _graceMs (abajo)
// 3023 (dueño 12-11: «15 s son muchos… toma el tiempo promedio de reconexión de cada tipo, agrégale 2 s, y ese es el máximo»,
// y «5 s máximo»): margen tras un corte = promedio de las últimas reconexiones REALES con ese contacto + 2 s, entre 2 y 5 s; sin
// medidas, 5 s. Si ESTE teléfono no tiene Wi-Fi (apagado/sin red), no hay nada que esperar: se cambia al momento.
var GRACE_MIN_MS = 2000, GRACE_MAX_MS = 5000, GRACE_EXTRA_MS = 2000, GRACE_DEFAULT_MS = 5000, RECOV_KEEP = 5, RECOV_MAX_MS = 60000;
var MUDO_MS = 5000; // sin oír nada por el Wi-Fi: como LAN_CAIDO_HOLD_MS (calidad_live.js), lo que ya cuenta como caída donde sí se ve caer
var VERIFY_LIMIT_MS = 30000;  // una conexión sin comprobar se cierra (impostor)
// 2978 (diagnósticos del dueño 09-11 13:42 y 15:57: «Conexión con la tablet/el vivo sin comprobar: se cierra» SIEMPRE a los 30 s, y el
// APK esperando Wi-Fi): la comprobación la contesta el JS del otro; si su app está dormida (pantalla apagada, WebView congelado)
// no hay quién conteste aunque su nativo tenga la conexión viva (latido con ida y vuelta). Mientras el latido diga que el otro
// está vivo se espera más (sin usar el enlace: sigue sin ser camino) y a los 8 s se le manda un «toque» FCM para que su app
// despierte y conteste. Sin latido (impostor o nativo caído), los 30 s de siempre.
var VERIFY_ALIVE_LIMIT_MS = 180000, VERIFY_WAKE_MS = 2500; // 3235: antes 8 s (el toque tarda en llegar: cuanto antes se pide, antes está su app)
var SIN_APP_MS = 30000, SIN_APP_MAX_MS = 900000; // F-169: cada cuánto se le vuelve a preguntar a una app que no contesta (30 s, 1, 2, 4… hasta 15 min: cada pregunta gasta un número del cifrado)
var BAD_RTT_MS = 1500, GOOD_RTT_MS = 800, BAD_IDLE_MS = 12000, SILENT_MS = 31000; // mala señal (latido nativo cada 4 s)
// Ronda 2760 (regla del dueño: que no brinque): mala 3 latidos seguidos (~12 s) para dejarlo; buena 8 (~30 s) para volver
var BAD_TICKS = 3, GOOD_TICKS = 8;

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _day(offset) { var d = new Date(Date.now() + (offset || 0) * 86400000); return d.toISOString().substring(0, 10); }
function _rand() { var a = new Uint8Array(12); crypto.getRandomValues(a); return Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }

// Decisión del dueño 23-11 (12A, auditoría T-W1): la marca que se anuncia en la red sale de la CLAVE PÚBLICA (la tienen mis contactos), no
// del NEXO ID: antes quien supiera (o adivinara: ~41 bits) un NEXO ID reconocía a esa persona en cualquier Wi-Fi.
export async function lanToken(pubKey, day) {
  var data = new TextEncoder().encode('nexo-lan2|' + String(pubKey || '') + '|' + day);
  var h = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(h.slice(0, 8)).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
}

export class LanLink {
  constructor(ble) {
    this.ble = ble;
    // nx → { up, verified (la conexión actual), routable (se usa como camino), graceUntil, degraded, bad, good,
    //        nonce, upAt, verifyAt }
    this.links = new Map();
    this.addr = new Map();    // nx → { host, port } (última dirección conocida: reconectar sin esperar a la búsqueda)
    this.tokens = new Map();  // marca → nx de un contacto (hoy y ayer)
    this.status = null;
    this._myDay = null;
    this._lastStart = 0;
    this._timer = null;
    this._listeners = false;
  }

  init() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.lanStatus !== 'function') return Promise.resolve(null);
    if (!self._listeners && typeof pl.addListener === 'function') {
      self._listeners = true;
      pl.addListener('onLanPeer', function(ev) { self._onPeer(ev); });
      pl.addListener('onLanUp', function(ev) { self._onUp(ev); });
      pl.addListener('onLanDown', function(ev) { self._onDown(ev); });
      pl.addListener('onLanMessage', function(ev) { self._onMessage(ev); });
      // Al entrar en una red Wi-Fi (el nativo ya escaneó): anunciarse y buscar ya
      pl.addListener('onLanNet', function() { self.start(); });
      // Al volver a la app: buscar ya (no esperar al minuto); dirección por dirección solo si esa red no se miró hace < 5 min (F-191, LanBeacon.kt)
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function() {
        if (document.visibilityState !== 'visible') return;
        // 3237 (diagnóstico del dueño 18-11 10:27: «Wi-Fi local 382,9 s», y a las 08:59 «su app no contestó en 180 s: se cierra» justo al volver):
        // con la pantalla apagada esta app queda CONGELADA minutos (sin registro ni temporizadores); lo que tardó en confirmarse el Wi-Fi era
        // el congelado de ESTA app, no del otro. Al volver, la comprobación pendiente cuenta desde ahora (ni se cierra el enlace por un tiempo
        // que esta app no estuvo viva ni sale una medida falsa) y se repite.
        self.links.forEach(function(l) { if (l.up && !l.verified) { l.upAt = Date.now(); l.verifyAt = 0; l.woke = false; l.hid = true; } });
        self.start(true);
      });
    }
    if (!self._timer) self._timer = setInterval(function() { self._tick(); }, TICK_MS);
    return pl.lanStatus().then(function(st) {
      self.status = st || null;
      if (st && st.supported) self.start();
      return st;
    }).catch(function() { return null; });
  }

  // Anunciarse y buscar (también sirve para volver a buscar y para cambiar la marca al cambiar el día)
  async start(sweep) {
    var pl = _plugin(), me = _nid(this.ble && this.ble.localNexoId);
    if (!pl || typeof pl.lanStart !== 'function' || !me) return;
    this._lastStart = Date.now();
    try {
      var day = _day(0);
      var myPk = e2eMyPublicKey();
      if (!myPk) return;
      // Seguridad 07-12 (hueco 3): con la llave v2 (ble_privacy `_ridLanKey`) la marca cambia cada época y solo la reconocen mis contactos;
      // el nativo la recalcula solo (key + epochS) aunque la app duerma. Sin ella (algún contacto con build vieja), la del día como antes.
      var k3 = (this.ble && typeof this.ble._ridLanKey === 'function') ? await this.ble._ridLanKey() : null, ep = ridEpoch();
      if (k3) { if (this._myKey3 !== k3 || this._myEp !== ep || !this._myToken) { this._myToken = await lanToken3(k3, ep); this._myEp = ep; this._myKey3 = k3; this._myDay = day; } }
      else if (this._myDay !== day || !this._myToken || this._myKey3) { this._myToken = await lanToken(myPk, day); this._myDay = day; this._myKey3 = null; this._myEp = null; }
      await this.refreshTokens();
      var args = { nexoId: me, token: this._myToken, sweep: !!sweep, pk: myPk }; // pk (F-69): la marca del día la sigue calculando el nativo con la app cerrada
      if (k3) { args.key = k3; args.epochS = ridEpochSeconds(); }
      // F-210: en llamada no se pregunta una a una a las 254 direcciones (la difusión sale igual); si la llamada se quedó sin camino, sí
      var bf = this.ble; if (bf && typeof bf._frenoEspera === 'function' && !bf._llamadaSinCamino() && bf._frenoEspera('wifi')) args.espera = true;
      var r = await pl.lanStart(args);
      if (r && r.wifi && !this._announced) { this._announced = true; console.log('[WIFI] Buscando contactos en la misma red Wi-Fi'); }
      if (r && !r.wifi) this._announced = false;
    } catch (e) { console.warn('[WIFI] No disponible: ' + (e && e.message)); }
  }

  // Marcas de los contactos (hoy y ayer: la medianoche no cae a la vez en todos los relojes)
  async refreshTokens() {
    var cs = (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : [];
    var me = _nid(this.ble && this.ble.localNexoId), map = new Map();
    for (var i = 0; i < cs.length; i++) {
      var nx = _nid(cs[i].nexoId || cs[i].deviceUUID);
      if (!/^nx[0-9a-z]{8}$/.test(nx) || nx === me || !cs[i].publicKey) continue;
      map.set(await lanToken(cs[i].publicKey, _day(0)), nx);
      map.set(await lanToken(cs[i].publicKey, _day(-1)), nx);
      // seguridad 07-12: su marca v2 (cambia cada época; la anterior, la de ahora y la siguiente)
      if (/^[0-9a-f]{64}$/.test(cs[i].rk2 || '')) for (var d = -1; d <= 1; d++) map.set(await lanToken3(cs[i].rk2, ridEpoch() + d), nx);
    }
    this.tokens = map;
  }

  // Grande 14 E6a1 (un decisor; diseño ac28173 + fc3dad4): el Wi-Fi solo da HECHOS. «Llego» = Wi-Fi local COMPROBADO del contacto
  // (`routable`; cond. 9 del validador: `up` sin comprobar es «no llego»), también en recheck o en el margen de un corte.
  llego(nexoId) { var l = this.links.get(_nid(nexoId)); return !!(l && l.routable && !l.callado); } // F-26: dormido y mudo, no llego
  // F-169: ¿este Wi-Fi lo avala solo su teléfono (reto F-69), o su app dejó de contestar? Sigue siendo camino (lo guarda y confirma su
  // teléfono), pero no quiere decir que su app esté despierta. Se quita en cuanto su app contesta la comprobación o manda la suya.
  sinApp(nexoId) { var l = this.links.get(_nid(nexoId)); return !!(l && l.up && l.verified && l.sinApp); }
  _corre(nx, l) { // F-217: y lo que esperaba a que despertara sale ya
    var dormia = l.sinApp, b = this.ble, bo = b && b._resendBackoff && b._resendBackoff.get(nx); l.sinApp = false; l.correAt = Date.now();
    if (b && typeof b._appDespierta === 'function') b._appDespierta(nx); // F-210
    if ((dormia || (bo && bo.espera)) && b && typeof b._suAppVuelve === 'function') b._suAppVuelve(nx, 'su app contesta por Wi-Fi', true); // (bo.espera: el enlace se pudo rehacer entretanto)
  }
  appCalla(nexoId) {
    var nx = _nid(nexoId), l = this.links.get(nx);
    if (!l || !l.up || !l.verified || l.sinApp) return;
    l.sinApp = true; l.sinAppMs = SIN_APP_MS; l.telSi = false; this._verify(nx); // si está despierta, contesta y se quita
    this._reto(nx, l); // F-252: ¿y su teléfono? Sin preguntarlo se daba por hecho que sí (28-12: tampoco le llegaba nada a él)
  }
  /** Para el diagnóstico: si no contesta su app, ¿contesta al menos su teléfono? */
  sinAppTexto(nexoId) { return !this.sinApp(nexoId) ? '' : this.links.get(_nid(nexoId)).telSi ? 'su app no contesta por Wi-Fi, su teléfono sí' : 'por Wi-Fi no contesta ni su app ni su teléfono: lo mío puede no estar llegándole'; } // i18n-ok: diagnóstico
  // Su estado para elegir(): recheck (3069) y gracia (3022) → h.prueba.lan; degradado (2760) → h.malo.lan (ble_startup._rutaHechos)
  estado(nexoId) {
    var l = this.links.get(_nid(nexoId)); if (!l) return null;
    return { recheck: !!(l.rechecking && Date.now() < l.rechecking), gracia: !!((!l.up && l.graceUntil) || (l.up && l.verified === false)), degradado: !!l.degraded };
  }
  // ¿Es el Wi-Fi el camino para este contacto? (también durante el margen tras un corte: se espera a que vuelva)
  // Con mala señal se deja el Wi-Fi solo si hay otro camino (2760, regla del dueño: internet; si no, Bluetooth); si no,
  // un Wi-Fi lento es mejor que nada. E6a1 (CAMBIOS c166ab7): conducta vieja EXACTA para los llamadores, vía ble._lanLlego;
  // el decisor nuevo (_caminoListo) entra en los llamadores en E6a2…, medido.
  canReach(nexoId) {
    var nx = _nid(nexoId), l = this.links.get(nx);
    if (!l || !l.routable) return false;
    if (l.callado) return false; // F-26: dormido y mudo: como si no hubiera Wi-Fi con él, hasta que conteste
    // 3069: comprobándose otra vez tras un desfase de cifrado (recheck): lo nuevo va por otro camino si lo hay (el otro, recién
    // arrancado, aún no da por bueno este Wi-Fi y descarta lo que le llegue por él)
    if (l.rechecking && Date.now() < l.rechecking && this._otherPath(nx)) return false;
    // 3022 (prueba del dueño 12-11, los dos apagan el Wi-Fi con el Bluetooth listo): en el margen de un corte (regla del dueño
    // 23-10: se espera a que vuelva) lo NUEVO no va al Wi-Fi caído si hay otro camino listo; antes el nativo fallaba 5 veces por
    // texto y llegaban a los ~40 s. Un archivo a medias sigue esperando el margen (no se re-resuelve: va con su enlace).
    // F-217: y ya de vuelta pero sin comprobar, igual: lo que llega por él se descarta (también las ✓✓), y lo mandado se repetía sin necesidad
    if ((l.up ? l.verified === false : l.graceUntil) && this._otherPath(nx)) return false;
    // CAMINOS §6 (apuntado 1, 07-12; lanmalo.js): el Wi-Fi degradado (rango MALO) cede SOLO a otro camino listo que no esté también MALO,
    // como elegir() (regla E3: «todos malos → el de siempre»). Antes cedía a cualquiera: con todo MALO, el Wi-Fi quedaba escondido para
    // lo nuevo y para big_file.route aunque elegir() lo habría dejado primero.
    if (l.degraded && this.ble) {
      var cal = this.ble.calidad, malo = function(c) { try { return !!(cal && typeof cal.malo === 'function' && cal.malo(nx, c)); } catch (e) { return false; } };
      if (this.ble.net && this.ble.net.canReach(nx) && !malo('net')) return false;
      if (typeof this.ble._bleReadyFor === 'function' && this.ble._bleReadyFor(nx) && !malo('ble')) return false;
    }
    return true;
  }
  // 3069 (desatasco, resync.js): desfase de cifrado con este contacto → el Wi-Fi se vuelve a comprobar YA (con la sesión nueva) en vez
  // de esperar a la vuelta de 10 s; mientras, lo nuevo sale por Bluetooth/internet si hay (canReach). Lo que llegue por Wi-Fi se sigue
  // aceptando (la conexión ya estaba comprobada).
  recheck(nexoId) {
    var nx = _nid(nexoId), l = this.links.get(nx);
    if (!l || !l.up) return false;
    l.rechecking = Date.now() + 15000;
    this._verify(nx);
    return true;
  }
  // 3023: margen tras un corte con este contacto (ver GRACE_*): promedio de sus últimas reconexiones + 2 s, entre 2 y 5 s
  _graceMs(nx) {
    var a = this._recovFor(nx);
    if (!a.length) return GRACE_DEFAULT_MS;
    var avg = a.reduce(function(x, y) { return x + y; }, 0) / a.length;
    return Math.round(Math.min(GRACE_MAX_MS, Math.max(GRACE_MIN_MS, avg + GRACE_EXTRA_MS)));
  }
  _recovFor(nx) {
    if (!this._recov) { this._recov = {}; try { this._recov = JSON.parse(localStorage.getItem('nexo_lan_recov') || '{}') || {}; } catch (e) { this._recov = {}; } }
    var a = this._recov[nx]; return Array.isArray(a) ? a.filter(function(v) { return typeof v === 'number' && v >= 0; }) : [];
  }
  // Volvió el Wi-Fi con este contacto tras un corte (dentro o después del margen): se anota cuánto tardó (hasta 1 min)
  _noteRecovery(nx) {
    var t = this._cutAt && this._cutAt.get(nx); if (!t) return 0;
    this._cutAt.delete(nx);
    var d = Date.now() - t; if (d > RECOV_MAX_MS) return 0;
    var a = this._recovFor(nx); a.push(d); if (a.length > RECOV_KEEP) a = a.slice(-RECOV_KEEP);
    this._recov[nx] = a;
    try { localStorage.setItem('nexo_lan_recov', JSON.stringify(this._recov)); } catch (e) {}
    return d;
  }
  // 3022: ¿el Wi-Fi con este contacto está caído y en su margen de recuperación?
  inGrace(nexoId) { var l = this.links.get(_nid(nexoId)); return !!(l && l.routable && !l.up && l.graceUntil && Date.now() < l.graceUntil); }
  _otherPath(nx) {
    var b = this.ble; if (!b) return false;
    try { if (typeof b._bleReadyFor === 'function' && b._bleReadyFor(nx)) return true; } catch (e) {}
    try { if (b.net && b.net.canReach(nx)) return true; } catch (e) {}
    return false;
  }
  // ¿Hay un archivo/texto largo yendo o viniendo por ESTE enlace Wi-Fi? (2975: el latido viaja por el mismo canal y se infla por la carga)
  // P7 (10-12, diag. 3278: 2 archivos de 26 MB a la tablet → «Señal Wi-Fi mala» con el Vivo a −50 dBm): cuenta también lo que va por
  // OTRO enlace local de este teléfono (lan:/wd:), no solo el de este contacto: la Wi-Fi es la misma y la cola sube para todos.
  _carga(nx) {
    var ack = this.ble && this.ble.ackSystem;
    try { if (ack && typeof ack.hasActiveTransferOn === 'function' && ack.hasActiveTransferOn('lan:' + nx)) return true; } catch (e) {}
    try { return !!(ack && typeof ack.hasActiveLocalTransfer === 'function' && ack.hasActiveLocalTransfer()); } catch (e) { return false; }
  }
  // 06-12 (hallazgo 2): la señal del Wi-Fi local que cuenta para la calidad: con carga la ida y vuelta no vale (rtt −1 = sin dato); solo
  // «sin recibir». Única fuente para lan.js y calidad_live.js.
  senal(nexoId) {
    var nx = _nid(nexoId), l = this.links.get(nx);
    if (!l || !l.up || typeof l.idle !== 'number') return null;
    var carga = this._carga(nx);
    return { rtt: carga ? -1 : (typeof l.rtt === 'number' ? l.rtt : -1), idle: l.idle, carga: carga };
  }
  quality(nexoId) { var l = this.links.get(_nid(nexoId)); return l ? { rtt: l.rtt, idle: l.idle, degraded: !!l.degraded, up: !!l.up } : null; }

  _enlace() { var c = this.ble && this.ble.caminos; return (c && c.enlace) || null; } // F-38: el enlace por Wi-Fi Aware (apagado: nunca hay)
  send(nexoId, content) {
    var nx = _nid(nexoId), pl = _plugin(), l = this.links.get(nx), ae = this._enlace();
    if (!pl || !l || !l.up) return Promise.reject(Object.assign(new Error('Sin Wi-Fi con ' + nx), { code: 'LAN_DOWN' }));
    if (ae) ae.uso(nx, content);
    return pl.lanSend({ nx: nx, content: content });
  }

  _raw(nx, obj) { return this.send(nx, JSON.stringify(obj)).catch(function() {}); }

  async _onPeer(ev) {
    if (!ev || !ev.token) return;
    var nx = this.tokens.get(ev.token);
    if (!nx) { await this.refreshTokens(); nx = this.tokens.get(ev.token); } // contacto añadido hace poco
    if (!nx) return;
    var prev = this.addr.get(nx);
    if (!prev || prev.host !== ev.host || prev.port !== ev.port) console.log('[WIFI] ' + nx + ' está en la misma red (' + (ev.src === 'scan' ? 'escaneo de la red' : 'anuncio mDNS') + ')');
    this.addr.set(nx, { host: ev.host, port: ev.port });
    var l = this.links.get(nx);
    if (l && l.up && !l.callado) { var ae = l.aw && this._enlace(); if (ae && !this._wdAddr(nx)) ae.hayWifi(nx); return; } // (la del propio grupo de Wi-Fi Direct no es el Wi-Fi local) // F-38: al cerrarse el enlace, _onDown conecta por el Wi-Fi
    this._connect(nx);
  }

  // F-263: en una llamada, el Wi-Fi local que va mal se deja un rato para que el enlace directo (aware_enlace.js) ocupe su sitio; lo pendiente sigue por
  // otro camino, como al perder el Wi-Fi. libera: el enlace acabó o no se montó, y vuelve
  aparta(nexoId, ms) { var nx = _nid(nexoId); this._aparte = this._aparte || new Map(); this._aparte.set(nx, Date.now() + ms); this._giveUp(nx, 'va mal: la llamada pasa a un enlace directo'); } // i18n-ok: registro
  libera(nexoId) { var nx = _nid(nexoId), l = this.links.get(nx); if (this._aparte) this._aparte.delete(nx); if (!(l && l.up)) this._connect(nx); }
  _apartado(nx) { return !!this._aparte && (this._aparte.get(nx) || 0) > Date.now(); }

  _connect(nx) {
    if (this._apartado(nx)) return;
    var a = this.addr.get(nx), pl = _plugin();
    if (a && pl && typeof pl.lanConnect === 'function') pl.lanConnect({ host: a.host, port: a.port }).catch(function() {});
  }

  _onUp(ev) {
    var nx = _nid(ev && ev.nx);
    if (!nx) return;
    if (ev.aw !== true && this._apartado(nx)) { var pla = _plugin(); if (pla && typeof pla.lanDrop === 'function') pla.lanDrop({ nx: nx }).catch(function() {}); return; } // F-263
    var l = this.links.get(nx);
    // F8 (CAMBIOS 2): con la gracia abierta el motivo del PRIMER corte se conserva a través de las reconexiones; se borra al quedar routable
    if (this._motivos && !(l && l.graceUntil)) this._motivos.delete(nx);
    if (!l) { l = { routable: false }; this.links.set(nx, l); }
    l.aw = ev.aw === true; // F-38: por la red de Wi-Fi Aware
    l.renace = !!l.renace || this._apartado(nx) || (l.up && l.idle >= MUDO_MS); l.idle = undefined; // conexión nueva en lugar de una que llevaba rato callada, sin que nadie avisara de que se cayó
    if (l.callado) l.routable = false; // F-252: ya se había dado por perdido (_lanDown): al comprobarse avisa como nuevo
    l.up = true; l.callado = false; l.sinApp = false; l.correAt = 0; l.verified = false; l.nonce = null; l.retoN = null; l.retoAt = 0; l.upAt = Date.now(); l.verifyAt = 0;
    this._verify(nx);
  }

  // F-87: ¿por este Wi-Fi se le oye AHORA? Al volver a la app se repite la comprobación cifrada con quien ya la pasó (contesta su app) y se
  // mira cuándo se le oyó por última vez (el latido nativo: contesta también dormida). Apunta l.vistoAt; no cambia de camino a nadie.
  confirma() {
    var self = this;
    this.links.forEach(function(l, nx) { if (l.up && l.verified && !l.callado) self._verify(nx); });
    return this.mira();
  }
  async mira() {
    var self = this, pl = _plugin(), st = null;
    if (pl && typeof pl.lanStatus === 'function') { try { st = await pl.lanStatus(); } catch (e) {} }
    if (st && st.dormida) this.dormida = st.dormida; // F-217 (diagnóstico): lo que hizo mi parte nativa con lo de cada uno mientras la app dormía
    (st && st.peers || []).forEach(function(p) { var l = self.links.get(_nid(p.nx)); if (l) self._oido(l, p.oido >= 0 ? p.oido : p.idle); });
    return st;
  }
  _oido(l, idle) { if (l.up && l.verified && idle >= 0) l.vistoAt = Math.max(l.vistoAt || 0, Date.now() - idle); }
  motivoCorte(nx) { var m = this._motivos && this._motivos.get(_nid(nx)); return m || ''; }
  _onDown(ev) {
    var nx = _nid(ev && ev.nx), l = this.links.get(nx), ae = this._enlace(), eraAe = !!(l && l.aw);
    if (eraAe && ae) ae.caido(nx);
    // F8 (diag 3513): el MOTIVO del cierre (nativo: silencio N s | escritura | lectura | cierre propio…) llega al diagnóstico ENL-
    if (ev && ev.motivo && !(l && l.graceUntil)) { this._motivos = this._motivos || new Map(); this._motivos.set(nx, String(ev.motivo).slice(0, 80)); if (this._motivos.size > 100) this._motivos.delete(this._motivos.keys().next().value); }
    if (!l) return;
    l.up = false; l.verified = false;
    // F-26: ya no era camino (lo suyo se movió al callar): sin margen de espera; al volver entra como uno nuevo y avisa (_lanUp)
    if (l.callado) { this.links.delete(nx); this._reintentoSilencio(nx, this.addr.get(nx)); return; }
    if (eraAe && l.routable) { this._giveUp(nx, 'enlace Wi-Fi Aware cerrado'); this._connect(nx); return; } // F-38: no vuelve solo; si hay Wi-Fi local, por él // i18n-ok: registro
    if (!l.routable) {
      this.links.delete(nx);
      // F8 (CAMBIOS 1): el TCP subió pero el saludo no se verificó (par dormido) y cayó: si había un reintento en curso se re-arma (sigue el backoff)
      var rr = this._reint && this._reint.get(nx); if (rr && !rr.t) this._reintentoSilencio(nx, rr.a);
      return;
    }
    // Corte: no se cambia de camino todavía; se intenta recuperar el Wi-Fi durante el margen (3023: medido, 2–5 s)
    if (!l.graceUntil) {
      var self = this, g = this._graceMs(nx);
      l.graceMs = g; l.graceUntil = Date.now() + g;
      this._cutAt = this._cutAt || new Map(); if (!this._cutAt.has(nx)) this._cutAt.set(nx, Date.now());
      console.log('[WIFI] Corte con ' + nx + ': reconectando… (espero hasta ' + (g / 1000).toFixed(1) + ' s)');
      // al vencer el margen, cambiar en ese momento (no al siguiente latido de 4 s)
      setTimeout(function() { var l2 = self.links.get(nx); if (l2 && !l2.up && l2.graceUntil && Date.now() >= l2.graceUntil) self._giveUp(nx, 'no volvió en ' + (g / 1000).toFixed(1) + ' s'); }, g + 30);
      // ¿este teléfono sigue con Wi-Fi? Sin Wi-Fi propio no vuelve: se cambia ya
      var pl0 = _plugin();
      if (pl0 && typeof pl0.lanStatus === 'function') pl0.lanStatus().then(function(st) { var l3 = self.links.get(nx); if (st && st.wifi === false && l3 && !l3.up && l3.graceUntil) self._giveUp(nx, self._wdWhy(nx)); }).catch(function() {});
      this._connect(nx);
      this.start();
      // 3022: los textos que esperaban confirmación por el Wi-Fi pasan ya al otro camino listo (los archivos esperan el margen)
      if (this._otherPath(nx) && this.ble && typeof this.ble._lanSoftDown === 'function') this.ble._lanSoftDown(nx);
    }
  }

  // Sin Wi-Fi con este contacto: lo pendiente sigue por Bluetooth / Jump
  // 3272 (COLA 3): ¿la dirección recordada de ese contacto es la del grupo de Wi-Fi Direct (192.168.49.x)?
  _wdAddr(nx) { var a = this.addr.get(nx); return !!(a && /^192\.168\.49\./.test(String(a.host || ''))); }
  _wdWhy(nx) { return this._wdAddr(nx) ? 'se cerró el grupo de Wi-Fi Direct' : 'este teléfono no tiene Wi-Fi'; } // i18n-ok: registro
  _giveUp(nx, why) {
    var l = this.links.get(nx), prevAddr = this.addr.get(nx);
    this._motivos = this._motivos || new Map(); if (!this._motivos.has(nx)) this._motivos.set(nx, 'abandono: ' + String(why || '').slice(0, 60)); // F8: sin motivo nativo, el del abandono
    this.links.delete(nx);
    // 3272 (COLA 3, vivo 20-11: reintentaba la dirección del grupo de Wi-Fi Direct ya caído, ENETUNREACH): esa dirección murió con el
    // grupo; se olvida y la próxima conexión espera a que la búsqueda dé la buena. (Antes el aviso decía «este teléfono no tiene Wi-Fi».)
    if (this._wdAddr(nx)) this.addr.delete(nx);
    var pl = _plugin();
    if (l && l.up && pl && typeof pl.lanDrop === 'function') pl.lanDrop({ nx: nx }).catch(function() {});
    if (l && l.routable) {
      console.log('[WIFI] Sin Wi-Fi con ' + nx + (why ? ' (' + why + ')' : '') + ': sigue por Bluetooth');
      if (this.ble && typeof this.ble._lanDown === 'function') this.ble._lanDown(nx);
      this._reintentoSilencio(nx, prevAddr);
    }
  }

  // F8 etapa B (diseño r2, CONF validador v1/v2): tras un cierre por SILENCIO (el par existe, calló) el Wi-Fi local reintenta solo, con
  // backoff 5→10→30→60 s ±20 % (AWS «Exponential Backoff And Jitter»), un solo reintento en vuelo por par y solo a la dirección de la
  // última sesión autenticada (no a un anuncio mDNS nuevo): el reintento repite el saludo completo con firma (_onUp→_verify) y, si el
  // que contesta no lo supera, no queda routable. Sin Wi-Fi propio no reintenta (espera el evento de red); con la app cerrada no hay
  // timers JS (lo mueve NetBg). Vuelve a 5 s al quedar routable. Sin otros motivos (EOF, escritura, adopt, grupo WD) no cambia nada.
  _reintentoSilencio(nx, a) {
    var m = this._motivos && this._motivos.get(nx);
    var R = this._reint || (this._reint = new Map()), r = R.get(nx);
    if (!a || /^192\.168\.49\./.test(String(a.host || ''))) return;
    if (!r && (!m || m.indexOf('silencio') !== 0 || /no tiene Wi-Fi|grupo de Wi-Fi Direct/.test(m))) return; // un reintento en curso (r) se re-arma sin el motivo
    if (r && r.t) return; // uno solo en vuelo por par
    if (!r) { r = { n: 0, t: 0, a: { host: a.host, port: a.port } }; R.set(nx, r); if (R.size > 100) R.delete(R.keys().next().value); }
    var self = this, base = [5000, 10000, 30000, 60000][Math.min(r.n, 3)], ms = Math.round(base * (0.8 + Math.random() * 0.4));
    if (r.n === 0) console.log('[WIFI] ' + nx + ': cierre por silencio; reintento en ' + (ms / 1000).toFixed(0) + ' s'); // i18n-ok: registro
    r.t = setTimeout(function() {
      r.t = 0; r.n++;
      var l2 = self.links.get(nx), pl = _plugin();
      if (R.get(nx) !== r || (l2 && (l2.up || l2.routable))) { if (R.get(nx) === r) R.delete(nx); return; }
      if (!pl || typeof pl.lanConnect !== 'function') return;
      var seguir = function() { var l3 = self.links.get(nx); if (R.get(nx) === r && !(l3 && (l3.up || l3.routable))) self._reintentoSilencio(nx, r.a); };
      var intenta = function() { pl.lanConnect({ host: r.a.host, port: r.a.port }).catch(function() {}); setTimeout(seguir, 3000); };
      // sin Wi-Fi propio no se reintenta (se espera el evento de red: la búsqueda normal lo retoma)
      if (typeof pl.lanStatus === 'function') pl.lanStatus().then(function(st) { if (st && st.wifi === false) { R.forEach(function(x) { if (x.t) clearTimeout(x.t); }); R.clear(); return; } intenta(); }).catch(function() { if (self._timer) intenta(); else R.delete(nx); }); // sin Wi-Fi propio se limpian TODOS los reintentos
      else intenta();
    }, ms);
  }

  // 'lv': un número al azar cifrado para el contacto (solo el de verdad lo lee y lo puede devolver)
  async _verify(nx) {
    var l = this.links.get(nx), ack = this.ble && this.ble.ackSystem, me = _nid(this.ble && this.ble.localNexoId);
    if (!l || !l.up || !ack || typeof ack._target !== 'function') return;
    var t = ack._target(null, nx);
    if (!t) { console.log('[WIFI] ' + nx + ' en la misma red, pero aún sin su clave: por Bluetooth'); return; }
    l.nonce = _rand();
    l.verifyAt = Date.now();
    var id = 'lv' + _rand();
    try {
      var c = await e2eSealText(t, l.nonce, e2eOuterAd(me, nx, id));
      this._raw(nx, { v: 1, type: 'lv', from: me, to: nx, id: id, c: c });
    } catch (e) { console.warn('[WIFI] Comprobación con ' + nx + ' no enviada: ' + (e && e.message)); }
  }

  async _onMessage(ev) {
    var nx = _nid(ev && ev.nx), l = this.links.get(nx), content = (ev && ev.content) || '';
    if (!l) return;
    var o = null;
    if (content.charAt(0) === '{' && /"type":"(l[pvw]|or)"/.test(content)) { try { o = JSON.parse(content); } catch (e) { o = null; } }
    if (o && o.type === 'lp') return; // latido de builds anteriores (ahora es nativo)
    var me = _nid(this.ble && this.ble.localNexoId), ack = this.ble && this.ble.ackSystem;
    if (o && o.type === 'lv') {
      try {
        var r = await e2eOpenText(nx, o.c, e2eOuterAd(nx, me, o.id));
        if (r.proto !== 2 && e1Retired()) throw Object.assign(new Error('protocolo 1 retirado'), { code: 'E1' }); // SEG-4
        this._corre(nx, l); // F-169: su app corre
        var t = ack && ack._target(null, nx);
        if (!t) return;
        var id2 = 'lw' + _rand();
        var c2 = await e2eSealText(t, r.text, e2eOuterAd(me, nx, id2));
        this._raw(nx, { v: 1, type: 'lw', from: me, to: nx, id: id2, re: o.id, c: c2 });
        // el otro también tiene que demostrar quién es. 3069: si mi comprobación anterior quedó sin respuesta (p. ej. cifrada con una
        // sesión que ya no le sirve), se repite ya: su comprobación me acaba de traer la sesión buena
        if (!l.verified && (!l.nonce || Date.now() - (l.reLvAt || 0) > 1000)) { if (l.nonce) l.reLvAt = Date.now(); this._verify(nx); }
      } catch (e) {
        console.warn('[WIFI] Comprobación de ' + nx + ' ilegible: ' + (e && e.message));
        if (typeof window.NEXO_resyncNote === 'function' && e && (e.code === 'BAD' || e.code === 'DESYNC')) window.NEXO_resyncNote(nx, null, e.code); // 3069
      }
      return;
    }
    if (o && o.type === 'or') { await this._retoOk(nx, l, o); return; }
    if (o && o.type === 'lw') {
      try {
        var r2 = await e2eOpenText(nx, o.c, e2eOuterAd(nx, me, o.id));
        if (r2.proto !== 2 && e1Retired()) throw Object.assign(new Error('protocolo 1 retirado'), { code: 'E1' }); // SEG-4
        if (l.nonce && r2.text === l.nonce) { l.vistoAt = Date.now(); this._corre(nx, l); } // F-87, F-169
        if (l.nonce && r2.text === l.nonce && l.verified && l.rechecking) { l.rechecking = 0; console.log('[WIFI] Wi-Fi con ' + nx + ' comprobado otra vez tras el desfase de cifrado'); }
        else if (l.nonce && r2.text === l.nonce && !l.verified) {
          this._comprobado(nx, l);
        }
      } catch (e) { console.warn('[WIFI] Respuesta de ' + nx + ' ilegible: ' + (e && e.message)); }
      return;
    }
    if (!l.verified) return; // nada más hasta comprobar quién es
    var ae = this._enlace(); if (ae) ae.uso(nx, content, true);
    if (this.ble && typeof this.ble._onLanPayload === 'function') this.ble._onLanPayload(nx, content);
  }

  // La conexión es del contacto: ya es un camino
  _comprobado(nx, l) {
    l.rechecking = 0;
    l.verified = true; l.vistoAt = Date.now();
    try { var plv = _plugin(); if (plv && typeof plv.lanVerified === 'function') plv.lanVerified({ nx: nx }).catch(function() {}); } catch (e) {} // auditoría 23-11 (T-D2)
    var again = l.routable;
    if (l.renace) { l.renace = false; if (this.ble && this.ble.calidad && typeof this.ble.calidad.renace === 'function') this.ble.calidad.renace(nx, 'lan'); }
    l.routable = true; l.graceUntil = 0; if (this._motivos) this._motivos.delete(nx); if (this._reint && this._reint.get(nx)) { clearTimeout(this._reint.get(nx).t); this._reint.delete(nx); } // F8 B: vuelve a 5 s
    var recMs = this._noteRecovery(nx), ae = this._enlace();
    if (ae) ae.listo(nx, l.aw === true);
    if (again) {
      console.log('[WIFI] Wi-Fi con ' + nx + ' recuperado' + (recMs ? ' en ' + (recMs / 1000).toFixed(1) + ' s' : ''));
    } else {
      // 3235 (dueño 18-11: Wi-Fi local «de 0,2 a 88,5 s»): si la comprobación tardó, queda dicho por qué (su app dormida, toque a los
      // cuántos s, cuántos intentos), para que el diagnóstico diga quién se retrasó
      var vMs = l.upAt ? Date.now() - l.upAt : 0;
      console.log('[WIFI] Conectado con ' + nx + ' por Wi-Fi (comprobado)' + (vMs > 8000 ? ' tras ' + (vMs / 1000).toFixed(1) + ' s' + (l.hid ? ' desde que esta app volvió a la vista' : '') + ': ' + (l.woke ? 'su app dormida (toque a los ' + ((l.wokeAt - l.upAt) / 1000).toFixed(1) + ' s)' : 'su app tardó en contestar') : ''));
      try { if (l.upAt && typeof window.NEXO_noteConnect === 'function') window.NEXO_noteConnect('wifi', Date.now() - l.upAt); } catch (e) {} // 3081
      if (this.ble && typeof this.ble._lanUp === 'function') this.ble._lanUp(nx);
    }
  }

  // F-69 (22-12): su nativo contesta el latido pero su app no la comprobación (cerrada, o dormida): se le pregunta al nativo con el reto 3A (el
  // de la bandeja de salida, OutboxChallenge): devuelve un número al azar firmado con la clave de la pareja, que solo tiene el contacto. Lo que
  // se mande sigue cifrado de extremo a extremo; con la app cerrada lo guarda, avisa y confirma el nativo.
  // Solo vale si además firma («s») que allí recibe el nativo: con la app a la vista y sin comprobar, ella tiraría lo que llegue por aquí.
  _reto(nx, l) {
    l.retoN = _rand(); l.retoAt = Date.now();
    this._raw(nx, { v: 1, type: 'oc', n: l.retoN, from: _nid(this.ble && this.ble.localNexoId) });
  }
  async _retoOk(nx, l, o) {
    var n = l.retoN, me = _nid(this.ble && this.ble.localNexoId), cs = (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : [];
    if (!n || o.n !== n || _nid(o.from) !== nx || typeof o.s !== 'string' || !o.s || (l.verified && !l.sinApp)) return;
    var c = cs.find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.publicKey) return;
    var a = await e2eAckTag(c.publicKey, 'ors|' + n + '|' + nx + '|' + me);
    if (!a || a !== o.s || l.retoN !== n || !l.up || this.links.get(nx) !== l) return;
    l.retoN = null; l.telSi = true; if (l.verified) return; // F-252: ya comprobado: solo dice que su teléfono contesta
    console.log('[WIFI] ' + nx + ': su app no contesta, pero su teléfono demostró quién es'); // i18n-ok: registro
    this._comprobado(nx, l); l.sinApp = !(Date.now() - (l.correAt || 0) < 15000); l.sinAppMs = SIN_APP_MS;
  }

  async _tick() {
    var self = this, now = Date.now(), pl = _plugin();
    // Calidad medida por el latido nativo: ida y vuelta y tiempo sin recibir
    var q = {};
    if (pl && typeof pl.lanStatus === 'function' && self.links.size) {
      try { var st = await pl.lanStatus(); (st && st.peers || []).forEach(function(p) { q[_nid(p.nx)] = p; }); } catch (e) {}
    }
    self.links.forEach(function(l, nx) {
      if (!l.up) {
        if (l.graceUntil && now > l.graceUntil) self._giveUp(nx, 'no volvió en ' + ((l.graceMs || GRACE_DEFAULT_MS) / 1000).toFixed(1) + ' s');
        else self._connect(nx);
        return;
      }
      if (!l.verified) {
        var pq = q[nx], alive = !!(pq && pq.rtt >= 0 && pq.idle < BAD_IDLE_MS); // 2978: su nativo contesta el latido
        if (now - l.upAt > (alive ? VERIFY_ALIVE_LIMIT_MS : VERIFY_LIMIT_MS)) { console.warn('[WIFI] Conexión con "' + nx + '" sin comprobar' + (alive ? ' (su app no contestó en ' + Math.round(VERIFY_ALIVE_LIMIT_MS / 1000) + ' s)' : '') + ': se cierra'); self._giveUp(nx, 'sin comprobar'); return; }
        if (alive && now - l.upAt > VERIFY_WAKE_MS && now - (l.retoAt || 0) > 10000) self._reto(nx, l); // F-69
        if (now - (l.verifyAt || 0) > 10000) self._verify(nx); // sin respuesta (p. ej. el otro aún no tenía nuestra clave)
        // 2978: conectado por Wi-Fi pero su app no contesta → está dormida: un toque FCM (frenado por par en net_link) la despierta.
        // F-161: solo si en la vuelta anterior el reto tampoco lo resolvió: con el reto basta su teléfono, y un toque sin mensaje detrás sobra
        if (!l.woke && alive && l.retoAt && now - l.retoAt > TICK_MS / 2 && self.ble && self.ble.net && typeof self.ble.net.wakeFor === 'function') {
          l.woke = true; l.wokeAt = now;
          try { if (self.ble.net.wakeFor(nx)) console.log('[WIFI] ' + nx + ' conectado por Wi-Fi pero su app no contesta la comprobación: toque para despertarla'); } catch (e) {}
        }
        return;
      }
      if (l.sinApp && now - (l.verifyAt || 0) > l.sinAppMs) { l.sinAppMs = Math.min(l.sinAppMs * 2, SIN_APP_MAX_MS); self._verify(nx); } // F-169: ¿despertó su app?
      var p = q[nx];
      if (!p) return;
      l.rtt = p.rtt; l.idle = p.idle; self._oido(l, p.oido >= 0 ? p.oido : p.idle);
      // F-26 (#28/#36): quien avisó que se duerme conserva la conexión hasta 10 min (LanHub), pero callado > 31 s no es camino: lo suyo se
      // mueve y se le busca por Bluetooth, como cuando se cortaba. Al contestar vuelve al momento, sin reconectar ni comprobarse otra vez
      // (solo si él avisó, y a la segunda vuelta: al despertar ESTE teléfono todos parecen callados un instante)
      l.mudo = p.doze === true && p.idle > SILENT_MS ? (l.mudo || 0) + 1 : 0;
      if (!l.callado && l.mudo >= 2) {
        l.callado = true; l.degraded = false; l.bad = 0; l.good = 0;
        console.log('[WIFI] ' + nx + ' dormido: ' + Math.round(p.idle / 1000) + ' s sin contestar por Wi-Fi; la conexión sigue abierta y lo nuevo va por otro camino'); // i18n-ok: registro
        if (self.ble && typeof self.ble._lanDown === 'function') self.ble._lanDown(nx);
      } else if (l.callado && p.idle < BAD_IDLE_MS) {
        l.callado = false;
        console.log('[WIFI] ' + nx + ' vuelve a contestar por Wi-Fi (sin reconectar)'); // i18n-ok: registro
        if (self.ble && typeof self.ble._lanUp === 'function') self.ble._lanUp(nx);
      }
      if (l.callado) return;
      // 2975 (diagnóstico del dueño 13:35, APK de 25 MB a la tablet por Wi-Fi): el latido viaja por el MISMO canal que los trozos
      // de 24 KB en vuelo, así que con una transferencia la ida y vuelta se infla por la CARGA (5509 ms con «0 s sin recibir»)
      // y el enlace se daba por malo justo cuando mejor andaba (y el archivo caía a Bluetooth, donde no cabe → ⏳ y de cero).
      // Ahora, mientras haya un archivo/texto largo yendo o viniendo por ESTE enlace Wi-Fi (con confirmaciones recientes), la ida
      // y vuelta alta no cuenta: solo «sin recibir» > 12 s. Sin transferencia, la regla de siempre (mala señal = ida y vuelta alta).
      // 06-12 (auditoría, hallazgo 2): UNA sola medida del Wi-Fi local. La señal filtrada (senal(): sin la ida y vuelta mientras hay carga)
      // es la que alimenta calidad_live, y «degradado» sale del rango de calidad (el mismo «malo» que salta el resolvedor de caminos).
      // Antes calidad recibía la ida y vuelta CRUDA: con un archivo en vuelo daba «malo», el resolvedor saltaba el Wi-Fi y calidad.cambiar
      // movía lo que iba por él aunque lan.js (2975) dijera que estaba bien: dos medidores que se contradecían.
      var sg = self.senal(nx) || { rtt: -1, idle: p.idle };
      var cal = self.ble && self.ble.calidad, bad, good;
      if (cal && typeof cal.malo === 'function') {
        var malo = false;
        try { malo = !!cal.malo(nx, 'lan'); } catch (eC) { console.warn('[RUTA-ERR] lan calidad.malo: ' + (eC && eC.message)); } // i18n-ok: registro
        bad = malo; good = !malo;
        l.bad = bad ? BAD_TICKS : 0; l.good = good ? GOOD_TICKS : 0;
      } else { // sin calidad_live (pruebas aisladas): la misma señal filtrada con el anti-brincos propio
        bad = (sg.idle > BAD_IDLE_MS) || (sg.rtt > BAD_RTT_MS);
        good = sg.rtt >= 0 ? (sg.rtt < GOOD_RTT_MS && sg.idle < BAD_IDLE_MS) : sg.idle < BAD_IDLE_MS;
        l.bad = bad ? (l.bad || 0) + 1 : 0;
        l.good = good ? (l.good || 0) + 1 : 0;
      }
      if (!l.degraded && l.bad >= BAD_TICKS) {
        l.degraded = true;
        console.log('[WIFI] Señal Wi-Fi mala con ' + nx + ' (ida y vuelta ' + p.rtt + ' ms, ' + Math.round(p.idle / 1000) + ' s sin recibir): lo nuevo por otro camino');
        if (self.ble && typeof self.ble._lanDegraded === 'function') self.ble._lanDegraded(nx, true);
      } else if (l.degraded && l.good >= GOOD_TICKS) {
        l.degraded = false;
        console.log('[WIFI] Señal Wi-Fi buena otra vez con ' + nx + ': vuelve al Wi-Fi');
        if (self.ble && typeof self.ble._lanDegraded === 'function') self.ble._lanDegraded(nx, false);
      }
    });
    if (now - self._lastStart > REDISCOVER_MS || self._myDay !== _day(0) || (self._myEp != null && self._myEp !== ridEpoch())) self.start();
  }
}

export function createLan(ble) { return new LanLink(ble); }
