/**
 * net_link.js v1.1 — Internet por relés públicos (Nostr): hablar con un contacto que está lejos (otra casa, otra
 * ciudad) cuando los dos tienen internet. Decisión del dueño (23-10-2026): relés públicos ahora; Tor después.
 *
 * - Relés: servidores públicos de Nostr (WebSocket, protocolo NIP-01). Guardan y reparten "eventos"; no son de NEXO
 *   y cualquiera puede usarlos. Se usan varios a la vez (lo que llega por uno o por otro vale igual).
 * - Para cada pareja de contactos A–B hay un secreto que solo ellos dos pueden calcular (ECDH de sus claves de
 *   identidad, las de siempre). Con él:
 *   · cada evento va cifrado (AES-256-GCM): el relé no ve nada del mensaje, ni el tipo, ni los NEXO IDs;
 *   · va dirigido a una "etiqueta" (p) que cambia cada día y solo A y B saben calcular: el relé no sabe quién es
 *     quién ni quién habla con quién; dos días distintos no se pueden enlazar;
 *   · cada evento lo firma una clave al azar distinta (no se puede saber que dos eventos son del mismo teléfono).
 *   Lo que sí ve el relé: la dirección IP de cada teléfono y cuándo se conecta (para ocultarla: Tor, siguiente fase).
 * - Buzón: los eventos se guardan en los relés (caducan: textos y confirmaciones 7 días, trozos de archivos 1 día).
 *   Si el otro está desconectado o con la app cerrada, lo recoge al volver (pide lo nuevo desde la última vez).
 * - En línea: al conectarse, cada teléfono saluda ('nh') a sus contactos; con saludos cada minuto mientras la app
 *   está abierta. Visto hace < 150 s = en línea: el enlace "net:<NEXO ID>" es un camino más para la app (textos,
 *   fotos, archivos, confirmaciones, con el mismo protocolo que por Bluetooth o Wi-Fi).
 * - Reglas del dueño: Wi-Fi primero. Si los dos están en Wi-Fi (aunque sean módems distintos) va por internet antes
 *   que por Bluetooth; con datos móviles en alguno, solo textos (los archivos esperan al Wi-Fi o a otro camino).
 * - Solo con contactos que lo anuncian (kx nt:1) y con clave aceptada.
 * Tor (fase 2, ronda 2735): con Wi-Fi, cada teléfono arranca Tor (Kotlin, tor-android) y tiene una dirección .onion
 *   fija. Se la pasa a sus contactos dentro del saludo cifrado ('o'); si los dos tienen Tor, se conectan directamente
 *   por Tor y lo que se mandan va por ahí: sin relés y sin que nadie vea la IP de ninguno. Los relés siguen para el
 *   buzón y para saber quién está en línea. Por Tor viaja el mismo sobre cifrado de la pareja: lo que no se descifra
 *   con la clave de ese contacto se descarta y la conexión se cierra (nadie puede hacerse pasar por él).
 *   Se puede apagar en Perfil (state.tor = false).
 * Segundo plano (v1.1, ronda 2750): el emisor marca dentro del sobre de la pareja 'n' = msgId cuando el paquete es un
 *   mensaje nuevo que se ve (texto, primer trozo de un texto largo, foto o archivo; no confirmaciones, saludos ni
 *   acciones como borrar). Con la app en segundo plano la parte nativa (NetBg.kt) escucha los relés con las mismas
 *   etiquetas (le damos el secreto de cada pareja con netBgConfig) y, al ver 'n', pone la notificación. El mensaje
 *   sigue cifrado de extremo a extremo hasta que la app lo recoge.
 * Relés de prueba: window.NEXO_NET_RELAYS. Relé PROPIO (3151): OWN_RELAYS / window.NEXO_OWN_RELAYS (net_own.js).
 */
import { usoPaquete } from '../core/diag/uso_datos.js'; import { oidoFresco, OIDO_NET_MS, FUTURO_MS } from './presence_clock.js';
import { GwLink, GW_FILE_MAX_B64 } from './gw_link.js';
import { helperList } from './gw_helpers.js';
import { isBlocked, blockedIds } from '../ui/bloqueo.js'; import { avisaPendientes } from '../ui/sin_mi.js'; import { nombreO, ES_ID } from '../ui/i18n.js'; // F-90; F-222
import { fxRevHas } from '../fenix/fenix_rev.js'; // Fénix fase 3: «No fue él»
import { _diasEscucho, noNetStep, DEFAULT_RELAYS, SPARE_RELAYS, OWN_PUBLIC_BACKUP, OWN_BLOB_PAR, _relaySafe, _nid, _plugin, STATE_FILE, RELAY_BG_PROBE_MS, TICK_MS, _cat, _utf8, _scalar, _day, _reqScalar, _reqTagPub, UP_MS, RELAY_IDLE_PROBE_MS, netEventValid, _unb64, _reqAesKey, TTL_CHUNK, TTL_MSG, TTL_RT, _rnd, _b64, MAX_CONTENT, TTL_HELLO, _event, KIND, HELLO_MS, RELAY_PROBE_ID } from './net_link_shared.js';
import { e2eIdentityDH, e2eMyPublicKey, e2eSealAnon } from '../vault/e2e_crypto.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { aSuBuzon } from './gw_paso.js'; // F-124
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';
var BACK_GRACE_MS = 15000; // 30-11: al volver a la app, margen para que contesten al saludo antes de dar a nadie por caído
var OFFLINE_RETRY_MS = 120000; // 02-12: sin red en el teléfono, un relé cerrado se reintenta cada 2 min (red de seguridad)
import { netRelays } from './net_relays.js'; import { netUna } from './net_una.js'; import { netCallado } from './net_callado.js'; import { netVuelta } from './net_vuelta.js'; import { netRelevo } from './net_relevo.js'; import { netAtraso } from './net_atraso.js'; import { netOida } from './net_oida.js'; import { netLento } from './net_lento.js';
import { costoDeRed } from '../core/ruta/elegir.js'; // M11c (06-12): el único decisor de caminos
import { netTor } from './net_tor.js';
import { netWake } from './net_wake.js';
import { Republicar, huella } from '../core/ruta/republicar.js'; // fase 1 (contrato B.4.2): reintentar = el MISMO evento
import { netPublish } from './net_publish.js';
import { netSonda } from './net_sonda.js'; // F-162
import { netOwn } from './net_own.js';
import { netCal } from './net_cal.js';
import { netGrp } from './net_grp.js'; // 06-12: un sobre por mensaje de grupo (docs/PRESENCIA_RELES.md condición 7)
import { netPresBg } from './net_presbg.js'; // F1 E3
import { netPres, PRES_KIND, PRES_FRESH_MS } from './net_pres.js'; // 06-12: un aviso de presencia por persona (docs/PRESENCIA_RELES.md) // fase 1b: el calendario manda en lo que sale por internet

var REFRESH_QUIET_MS = 30000, REFRESH_GAP_MS = 60000; // 3130: deslizar no vuelve a pedir a un relé que entrega en vivo, y 1 vez/min
var HELLO_SAME_MS = 5000, HELLO_DORMANT_MS = 1800000; // 01-12: saludo repetido / contacto dormido
var ARRIVALS_MAX_MS = 6000, ARR_RELAY_RECENT_MS = 600000; // puerta de llegadas (dueño 09-12): la sincronía espera lo recibido como mucho esto (src/ui/llegadas.js)
var ENTRY_MS = 600000;        // 06-12: volver tras ≥ 10 min fuera = entrada nueva (un saludo al abrir el chat por contacto y entrada)
var PROBE_MS = 20000;         // 3147: saludo al abrir el chat / al escribir, como mucho uno cada 20 s por contacto
// Fase 1b (29-11): juntar paquetes ligeros en un sobre (contrato B.4.3). El sobre juntado queda por debajo de lo «pesado» (4000 car. cifrados).
var JOIN_WAIT_MS = 40, JOIN_ITEM_MAX = 1500, JOIN_MAX_CHARS = 2600, JOIN_MAX_ITEMS = 12, JOIN_RX_MAX = 40;
import { netReq, netFicha, _FX_OPEN } from './net_req.js'; // 3247: el buzón de solicitudes (sendRequest, _onReq) va en net_req.js
import { nexoIdMatchesPk, _netHeldNx } from '../ui/ble_helpers.js'; // S8: llave oída/de la bandeja solo si el ID sale de ella
import { ponSat, cabeSat } from './satelite.js'; import { tandasEnOrden } from './net_join_orden.js'; import { tandaIni, tandaVa, tandaFin, avisoPrimero } from './net_bgtanda.js'; // F-11b, F-73
// F1 E1/#20: ¿oído hace poco, por reloj real? De módulo (no método): canReach/enGracia no dependen de `this.oidoAhora`.
function _oidoAhora(self, nexoId) { var p = self.peers && self.peers.get(_nid(nexoId)), now = Date.now(), rx = p && p.lastRx || 0;
  return oidoFresco(rx, now, rx && typeof self._deafMs === 'function' ? self._deafMs(rx, now) : 0, OIDO_NET_MS); }

export class NetLink {
  constructor(ble) {
    this.ble = ble;
    this.relays = new Map();   // url → { ws, open, backoff, retryAt, sub, waits: Map(id → fn) }
    this.peers = new Map();    // nx → { lastRx, wifi, up, helloAt }
    this.pairs = new Map();    // nx → { pub, kraw, aes }
    this.inTags = new Map();   // etiqueta (p) → nx (para mí, hoy y ayer)
    this.reqTags = new Map();  // alta por ID: etiqueta (p) de MI buzón de solicitudes → sk (hoy y ayer)
    this.tagKeys = [];         // claves de mis etiquetas (AUTH, NIP-42)
    this.seen = new Map();     // id de evento → cuándo (no procesar dos veces lo que llega por varios relés)
    this.state = { lastSeen: 0 };
    this.wifi = false;
    this.fcmToken = ''; // token FCM de ESTE teléfono (lo da el nativo); se comparte con los contactos en el saludo
    this.tor = { ready: false, onion: '', port: 0, starting: false, triedAt: 0, error: '' };
    this._tagSig = '';
    this._timer = null;
    this.gw = new GwLink(this); // dueño 13-11: puente a internet por un NEXO cercano (gw_link.js)
  }

  // 3114: los relés de siempre + los de reserva que estén en uso
  relayUrls() { var base = this._baseRelayUrls(), on = (this._spareOn || []).filter(function(u) { return base.indexOf(u) < 0; }); return on.length ? base.concat(on) : base; }
  _sparePool() {
    var cfg = (typeof window !== 'undefined') ? window.NEXO_NET_RELAYS : undefined, sp = (typeof window !== 'undefined') ? window.NEXO_SPARE_RELAYS : undefined;
    var pool = ((cfg === undefined ? (sp || SPARE_RELAYS) : (sp || [])) || []).filter(_relaySafe);
    if (!this._ownList().length) return pool;
    // 3151: con relé propio, los públicos de siempre que no quedaron junto a él van primero en la reserva
    var base = this._baseRelayUrls(), rest = this._pubRelayUrls().filter(function(u) { return base.indexOf(u) < 0; });
    return rest.concat(pool.filter(function(u) { return rest.indexOf(u) < 0 && base.indexOf(u) < 0; }));
  }
  // 3151: con relé propio, él primero y OWN_PUBLIC_BACKUP públicos de respaldo; sin él, los públicos de siempre
  _baseRelayUrls() {
    var pub = this._pubRelayUrls(), own = this._ownList();
    if (!own.length) return pub;
    return own.concat(pub.filter(function(u) { return own.indexOf(u) < 0; }).slice(0, OWN_PUBLIC_BACKUP));
  }
  _pubRelayUrls() {
    // NEXO_NET_RELAYS puede estar SIN definir (producción normal → relés por defecto) o ser una lista EXPLÍCITA,
    // incluida la lista vacía (el simulador la usa para decir "sin internet").
    var cfg = (typeof window !== 'undefined') ? window.NEXO_NET_RELAYS : undefined;
    var safe = (cfg || DEFAULT_RELAYS).filter(_relaySafe);
    if (safe.length) return safe;
    // Sin relés seguros. Ronda 2789: distinguir dos casos (antes ambos caían a DEFAULT_RELAYS, y eso convertía una
    // lista vacía explícita en los relés PÚBLICOS reales → en CI algunas pruebas "se conectaban a internet" y su
    // resultado quedaba al azar; así fallaron las APK 2788 y 2789):
    //  - lista EXPLÍCITAMENTE vacía ([]) → respetar "sin relés" (no inventar internet).
    //  - configuraron relés pero TODOS eran en claro (ws:// remoto) → caer a los wss:// por defecto (F9: no dejar sin internet).
    return (cfg && cfg.length === 0) ? [] : DEFAULT_RELAYS;
  }
  me() { return _nid(this.ble && this.ble.localNexoId); }

  async init() {
    var self = this, pl = _plugin();
    if (self._inited) return;
    self._inited = true;
    try { var r = pl && await pl.loadFromFile({ filename: STATE_FILE }); if (r && r.exists && r.content) self.state = JSON.parse(r.content) || self.state; } catch (e) {}
    self._migrateState();
    // FCM «despertador» (#87, Fase 2): el token de este teléfono (para que los contactos puedan despertarlo) y los
    // tokens que ya conocíamos de ellos (sobreviven al reinicio, así se puede despertar aunque no haya saludo reciente).
    try { if (pl && typeof pl.getFcmToken === 'function') { var ft = await pl.getFcmToken(); if (ft && ft.token) self._wakeSeal(ft); } } catch (e) {} // 14A: el sello si lo hay
    try { if (self.state.peerFcm) Object.keys(self.state.peerFcm).forEach(function(nx) { self._peer(nx).fcmToken = self.state.peerFcm[nx]; }); } catch (e) {}
    self._drainPending = true; // 3033: al arrancar, lo que la parte nativa recibió con la app cerrada entra ya (ver _drainBg)
    self._arrBegin(); // puerta de llegadas: la sincronía espera a que entre lo recibido
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', function() {
      // A segundo plano: la parte nativa sigue desde lo último que vio la app
      // 3099 (S24 3054 14-11 17:48: «Relés listos tras el cambio de red en 3173,6 s»): lo que tarde con la app en segundo plano no es
      // lo que tarda en conectar: la medida del cambio de red se abandona al irse (no entra en la velocidad del diagnóstico)
      if (document.visibilityState === 'hidden') { self._bgSinceDirty = true; self._hiddenAt = Date.now(); self._netChangeAt = 0; self._vueltaFin(); self._bgConfig(); try { self._presMeVoy(); } catch (e) {} }
      if (document.visibilityState === 'visible') { self._oidaFin(); self._oidaLarga(); // F-212
        // Tras un rato en segundo plano las conexiones pueden haberse caído: reconectar ya (sin esperar la pausa)
        self._retryNow(); // F-17 S5: menos el apartado por no abrir (net_relays.js)
        // 3011: y las que siguen «abiertas» pueden estar muertas sin saberlo (S24 3010: 12 min fuera → todo ✗): comprobarlas
        var re = self._presVuelve(); // F-87: abierta hace < 30 s: vale lo último, ni aviso ni saludos nuevos
        if (self._hiddenAt && Date.now() - self._hiddenAt >= RELAY_BG_PROBE_MS) self._probeRelays('al volver a la app');
        if (!self._hiddenAt || Date.now() - self._hiddenAt >= ENTRY_MS) self._entry = (self._entry || 0) + 1; // 06-12: entrada nueva (≥ 10 min fuera)
        var fuera = self._hiddenAt ? Date.now() - self._hiddenAt : 0; self._hiddenAt = 0;
        self._drainPending = true; self._arrBegin(); // 3033: lo que llegó en segundo plano entra al chat ya, sin esperar a los relés; puerta de llegadas (dueño 09-12)
        self._backAt = Date.now(); try { self.ble._blobPrisa(); } catch (e) {} // F-208 · 30-11: margen al volver (ver «En línea / desconectado»)
        self.tick().then(function() { self._helloAll(!re); }); self._vueltaIni(fuera); // F-197
      }
    });
    if (pl && typeof pl.addListener === 'function') {
      // Entró a una red Wi-Fi: si no tengo internet propio, reconectar YA (antes se esperaba la pausa de reintento, hasta 2 min)
      // 13-12 (colacruzada, cond. 7): el nativo soltó la cola de una dirección sin enlace: las sesiones del puente por ella se reabren
      self._oidaIni(pl); pl.addListener('onNetBgNuevo', function() { self._oidaNuevo(); }); pl.addListener('onAppStateChange', function(st) { if (st && st.isActive) self._vueltaIni(); }); pl.addListener('onLinkQueueLost', function(ev) { try { self.gw.onLinkQueueLost(ev); } catch (e) {} });
      pl.addListener('onLanNet', function() { if (!self._realOpenCount()) self.relays.forEach(function(r) { if (!r.gw && !r.ws) { r.retryAt = 0; r.backoff = 2000; } }); self.tick(); });
      // 3085: cambió la red por defecto del teléfono (Wi-Fi ↔ datos móviles; Kotlin watchDefaultNetwork)
      pl.addListener('onNetChange', function(ev) { try { self._onNetChange(ev); } catch (e) {} });
      // 3334: un toque FCM con la app viva (oculta: sus relés no se comprueban en segundo plano y un archivo se quedaba a medias)
      pl.addListener('onWakeTouch', function(x) { try { if (x && typeof x.deg === 'boolean') self._setFcmDeg(x.deg); self.refresh('toque FCM'); self.tick(); self.ble._blobPrisa(); self._toqueOido(pl, x && x.n); } catch (e) {} });
      if (typeof pl.torStart === 'function') {
        pl.addListener('onTorReady', function(ev) { self._onTorReady(ev); });
        pl.addListener('onTorUp', function(ev) { var p = self._peer(_nid(ev && ev.nx)); p.torUp = true; p.torOk = false; self._hello(_nid(ev.nx)); });
        pl.addListener('onTorDown', function(ev) { var p = self._peer(_nid(ev && ev.nx)); if (p.torOk) console.log('[NET] ' + _nid(ev.nx) + ': conexión Tor cerrada'); p.torUp = false; p.torOk = false; });
        pl.addListener('onTorMessage', function(ev) { self._onTorMessage(ev); });
        pl.addListener('onTorWs', function(ev) { self._onTorWs(ev); }); pl.addListener('onNetDatos', function(ev) { self._onNetDatos(!!(ev && ev.on), ev && ev.type, !!(ev && ev.sigue), !!(ev && ev.solapa)); }); // 13A: relés por Tor; F-86
      }
    }
    self._timer = setInterval(function() { self.tick(); }, TICK_MS);
    try { self._presInit(); } catch (e) {} // 06-12: llave de presencia nueva al borrar un contacto
    // Fase 1b (calendario): la ✓✓ o el «leído» de un mensaje cierra su calendario (llegue por el camino que llegue)
    try { if (typeof window !== 'undefined' && typeof window.addEventListener === 'function' && !self._calEv) { self._calEv = true; window.addEventListener('nexo:ble:ackStatus', function(e) { var d = e && e.detail; if (d && d.msgId && (d.status === 'delivered' || d.status === 'read')) { try { self.calAcuse(d.msgId, d.status === 'read'); } catch (e2) {} } }); } } catch (e) {}
    self._vueltaIni(); for (var esp = 0; !self.me() && esp < 75; esp++) await new Promise(function(f) { setTimeout(f, 200); }); // F-269: en una cuenta nueva aún no se sabía mi NEXO ID y la siguiente vuelta era a los 15 s
    await self.tick();
  }

  // Contactos con los que se puede ir por internet: lo anunciaron (nt) y su clave está aceptada
  _netContacts(conMiembros) { // F-84: conMiembros = también los miembros de mis grupos que no son contactos (solo escucharles y escribirles lo del grupo: ni saludo ni presencia)
    if (this.ble && typeof this.ble._applyNtKnown === 'function') this.ble._applyNtKnown();
    var cs = (this.ble && typeof this.ble.getBLEContacts === 'function') ? this.ble.getBLEContacts() : [];
    var me = this.me(), gs = conMiembros && this.ble && this.ble.groups; if (gs && typeof gs.miembros === 'function') cs = cs.concat(gs.miembros());
    return cs.filter(function(c) { var nx = _nid(c.nexoId || c.deviceUUID); return c && c.nt && c.publicKey && /^nx[0-9a-z]{8}$/.test(nx) && nx !== me; /* 5A: una clave pendiente no corta internet */ });
  }

  async _pair(nx, pub) {
    var p = this.pairs.get(nx);
    if (p && p.pub === pub) return p;
    var bits = await e2eIdentityDH(pub);
    var kraw = sha256(_cat(_utf8('NEXO-NET-v1|'), bits));
    var aes = await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']);
    p = { pub: pub, kraw: kraw, aes: aes };
    this.pairs.set(nx, p);
    return p;
  }
  // Etiqueta (clave secp256k1 y su clave pública = p del evento) de lo que va para `to` en el día `day`
  _tag(pair, to, day) {
    var sk = _scalar(hmac(sha256, pair.kraw, _utf8('tag|' + to + '|' + day)));
    return { sk: sk, pub: bytesToHex(schnorr.getPublicKey(sk)) };
  }

  async _refreshTags() {
    var me = this.me(), cs = this._porReciente(this._netContacts(true)), inTags = new Map(), keys = [], tagSk = new Map(), ayer = new Set(); // SEG-3: etiqueta → su clave (NIP-42 por relé). F-152: ayer = las de ayer
    for (var i = 0; i < cs.length; i++) {
      var nx = _nid(cs[i].nexoId || cs[i].deviceUUID);
      try {
        var pair = await this._pair(nx, cs[i].publicKey);
        _diasEscucho().forEach(function(o) { var t = this._tag(pair, me, _day(o)); inTags.set(t.pub, nx); keys.push(t.sk); tagSk.set(t.pub, t.sk); if (o < 0) ayer.add(t.pub); }, this);
      } catch (e) {}
    }
    // Alta por ID (ronda 2779): mi propio buzón de solicitudes (hoy y ayer), para recibir solicitudes de contacto de
    // quien conozca mi NEXO ID. Va en la misma suscripción y en las claves de identificación (NIP-42). Solo con la app
    // abierta: en segundo plano no se escuchan solicitudes (quedan en el buzón del relé hasta que se abre la app).
    var reqTags = new Map();
    if (me && (typeof document === 'undefined' || document.visibilityState !== 'hidden') && this._wantReq !== false) {
      _diasEscucho().forEach(function(o) { var sk = _reqScalar(me, _day(o)), pb = _reqTagPub(me, _day(o)); reqTags.set(pb, sk); keys.push(sk); tagSk.set(pb, sk); });
    }
    this._viejasPon(reqTags.size ? me : '', tagSk); this.inTags = inTags; this._ayerPon(ayer); this.reqTags = reqTags; this.tagKeys = keys; if (reqTags.size) this._reqMias = new Set(Array.from(reqTags.keys()).concat(Array.from(this.reqViejas.keys()))); // F-85: con la app oculta no se escuchan, pero siguen siendo de todos los relés
    var pa = this._presAuthors(cs.filter(function(c) { return !c.miembro; })); // 06-12: los avisos de presencia de mis contactos (por firmante)
    var gt = { map: new Map(), keys: [] }; try { gt = this._grpTagsCalc(); } catch (e) {} // 06-12: las etiquetas de mis grupos (un sobre por mensaje)
    if (gt.keys.length) this.tagKeys = keys.concat(gt.keys);
    Array.from(gt.map.keys()).forEach(function(pb, i) { if (gt.keys[i]) tagSk.set(pb, gt.keys[i]); });
    this.tagSk = tagSk;
    // SEG-3: el reparto depende de dónde leo, de lo que anuncié y de quién publica repartido: si cambia, se vuelve a suscribir
    var rsig = ''; try { var self1 = this; rsig = this._leoAbiertos().join(',') + '|' + this._repHist().map(function(l) { return l.join(','); }).join(';') + '|' + cs.map(function(c) { var n = _nid(c.nexoId || c.deviceUUID); return self1._repFromV(n) ? n : ''; }).join(',') + '|' + this._noAbren().join(','); } catch (eR) {}
    var sig = rsig + '#' + Array.from(inTags.keys()).concat(Array.from(reqTags.keys())).concat(Array.from(pa.keys())).concat(Array.from(gt.map.keys())).sort().join(',');
    var changed = sig !== this._tagSig;
    this._tagSig = sig;
    return changed;
  }

  async tick() {
    var self = this, now = Date.now(), pl = _plugin();
    if (!self.me() || (self._oida && await self._oidaTick())) return; // F-212
    try { self.gw.tick(); } catch (e) { console.warn('[GW] ' + (e && e.message)); }
    // 3193: ni Wi-Fi ni cable = datos móviles (escuchar en 2 relés y subir 2 copias); sin la consulta (sin la parte nativa) no se sabe: como siempre
    try { var st = pl && typeof pl.lanStatus === 'function' ? await pl.lanStatus() : null; self.wifi = !!(st && st.wifi); if (st) ponSat(self, st.sat === true, st.roaming === true); if (st) self._onNetDatos(st.datos, st.wifi ? 'wifi' : '', st.sigue === true, st.solapa === true); if (st && typeof st.wifi === 'boolean') self._metered = costoDeRed(st).net === 1; } catch (e) {} // Grande 14 E2 (cond. 4): el costo, de NOT_METERED del sistema
    var changed = await self._refreshTags();
    if (changed) self._bgConfig(); if (self.online()) { avisaPendientes(self.ble); self._fichaContesta(); self.senalPide(); } self._salidaTick(); self._medLatido(); self._teTick(); // F-BTSINRED-b, F-85
    if (!self.inTags.size && !self.reqTags.size) { self._closeAll(); return; }
    // 3266 (COLA 27): Wi-Fi sin internet (ningún relé abre) → que Android lo compruebe ya y pase a datos móviles
    if (noNetStep(self._noNetSt || (self._noNetSt = {}), self.online(), self.wifi === true && !self._datos, now)) self._sospechaWifi('reles');
    // 3190: también sin contactos por internet (alguien nuevo): lo recibido en segundo plano puede ser una solicitud a mi buzón
    if (self._drainPending && (self.inTags.size || self.reqTags.size)) { self._drainPending = false; self._drainBg(); }
    self._neverSoon(); self._spareCheck(); // 3114: ¿falta algún relé sano? → uno de reserva (F-17 S5: con pocos abiertos, el apartado por no abrir pronto)
    self._ownSync(); // 3151: suscripciones según el relé propio (sin propio no hace nada)
    var urls = self.relayUrls();
    // 02-12 (diag. vivo 3205 00:07–00:28: sin red en el teléfono, cada relé se reintentó 70 veces en 20 min, uno cada 15 s, con la app
    // en segundo plano: batería para nada): sin red (aviso del sistema o navigator.onLine falso) el relé cerrado se reintenta cada
    // 2 min como red de seguridad; al volver la red, el aviso de cambio de red (_applyNetChange) reconecta todo YA.
    var offline = typeof self._offlineNow === 'function' && self._offlineNow();
    urls.forEach(function(u) {
      var r = self.relays.get(u);
      if (r && r.lo) r.lo = false; // 3355: está en la lista de uso: publica también
      if (offline && r && !r.gw && !r.ws && now - (r.closedAt || 0) < OFFLINE_RETRY_MS) return;
      if (!r || (!r.ws && now >= (r.retryAt || 0))) self._connect(u);
      else if ((changed || self._ayerToca(r)) && r.open) { if (r.challenge) self._auth(u, r, r.challenge); self._subscribe(r, 0, true); }
    });
    // 3355: los de reserva que no se usan para publicar, se escuchan igual (solo lectura)
    if (typeof self._listenSpareUrls === 'function') self._listenSpareUrls().forEach(function(u) {
      var r = self.relays.get(u);
      if (!r || (!r.ws && now >= (r.retryAt || 0))) { self._connect(u); r = self.relays.get(u); if (r) r.lo = true; }
      else { r.lo = true; if ((changed || self._ayerToca(r)) && r.open) { if (r.challenge) self._auth(u, r, r.challenge); self._subscribe(r, 0, true); } }
    }); if (changed) self.relays.forEach(function(r) { if (r.gw && r.open && r.ws && r.sub) self._subscribe(r, 0, true); }); // y los prestados: con internet de otro teléfono, lo de un contacto recién agregado (o el día nuevo) no se oía hasta cambiar de puente
    // En línea / desconectado
    self.peers.forEach(function(p, nx) {
      // 3050: sin relés no está «en línea por internet». 06-12 (net_pres.js): su aviso «a la vista» cuenta como oírlo (sale cada 100 s: la
      // misma regla de 150 s de siempre); su aviso «me voy», posterior a lo último que oí, lo da por ido ya (como P3 de volverlinea: oculta
      // = la red no lo da en línea; si después contesta su nativo, vuelve)
      var ido = self.seFue(p);
      var rx0 = p.lastRx || 0, sil = now - rx0 - (rx0 && typeof self._deafMs === 'function' ? self._deafMs(rx0, now) : 0); // a0: sin mis ratos sin relés
      var up = sil < UP_MS && !ido && (self.online() || !!p.torUp), oidoR = self.oidoAhora(nx); // #64/F1 (#42): las gracias solo para quien se OYÓ por reloj real
      // 30-11 (diag. S24 29-11 noche: al volver a la app todos «fuera de internet» y 1 s después «en línea»): con la app oculta el JS no
      // oye a nadie y su último saludo queda viejo; al volver se les saluda y contestan en segundos. Durante BACK_GRACE_MS no se da por
      // caído a quien estaba en línea si hay relés (sin relés sí: eso es real)
      if (!up && p.up && oidoR && self.online() && now - (self._backAt || 0) < BACK_GRACE_MS) up = true;
      // 06-12: se perdieron TODOS los relés hace menos del margen (cambio de red: vuelven en ~1 s): nadie se da por caído aún (_peersDownSoon)
      if (!up && p.up && oidoR && !p.torUp && typeof self.reconnecting === 'function' && self.reconnecting()) up = true;
      // Pasó a Wi-Fi estando en línea: lo que esperaba (archivos) puede salir ya
      if (up && p.up && p.wifi && !p.wifiWas && self.wifi && self.ble && typeof self.ble._netUp === 'function') self.ble._netUp(nx);
      p.wifiWas = !!p.wifi; self._preguntaCallado(nx, p, sil, up); // F-191
      if (up !== !!p.up) {
        p.up = up;
        console.log('[NET] ' + nx + (up ? ' en línea por internet' + (p.wifi ? ' (Wi-Fi)' : ' (datos móviles)') : ' ya no está en línea por internet'));
        if (up && p.probeT0 && now - p.probeT0 < 60000) { // 3147: contestó al saludo de abrir el chat
          console.log('[RUTA] ' + nx + ' contesta: listo por internet ' + (now - p.probeT0) + ' ms después de abrir el chat'); // i18n-ok
          try { if (typeof window.NEXO_noteConnect === 'function') window.NEXO_noteConnect('ruta', now - p.probeT0); } catch (e) {}
        }
        if (up) p.probeT0 = 0;
        if (self.ble) { if (up && typeof self.ble._netUp === 'function') self.ble._netUp(nx); else if (!up && typeof self.ble._netDown === 'function') self.ble._netDown(nx); }
      }
    });
    self._theirsTick(); // 06-12 (auditoría, hallazgo 18): antes, efecto de canReach
    if (typeof document === 'undefined' || document.visibilityState !== 'hidden') {
      // 3011: un relé que lleva rato sin decir nada puede estar muerto sin saberlo (cambio de red): se comprueba
      var idle = false; self.relays.forEach(function(r) { if (r.open && !r.probing && now - (r.rxAt || r.openedAt || now) > RELAY_IDLE_PROBE_MS) idle = true; });
      if (idle) self._probeRelays('callado más de 2 min', RELAY_IDLE_PROBE_MS);
      if (!self._readsChanged()) self._helloAll(false); // 29-11: si cambió dónde leo, a todos (ya saluda dentro)
      try { self._presTick(); } catch (e) {} // 06-12: mi aviso de presencia, uno cada 100 s a la vista
      try { self.calCheck(now); self.calReparto(now); } catch (e) {} // fase 1b: lo guardado sin ✓✓ se pide por id (10 min, 1 h, 6 h); SEG-3: último recurso
    }
    try { self.calRespaldoTick(now); } catch (e) {} // 14 E3: también arranca los respaldos cargados tras un reinicio (el temporizador único sigue)
    self._torTick();
  }

  _openCount() { var n = 0; if (this._oida || this._oidaVuelve) return 0; this.relays.forEach(function(r) { if (r.open) n++; }); return n; }
  online() { return this._openCount() > 0; }
  // Dueño 13-11: en línea SOLO por un puente (otro NEXO cercano presta su internet, gw_link.js). Por ahí van textos;
  // archivos y fotos no (filesOk/mailboxFilesOk): quedan ⏳ hasta tener internet propio o un camino directo.
  _realOpenCount() { var n = 0; if (this._oida || this._oidaVuelve) return 0; this.relays.forEach(function(r) { if (r.open && !r.gw) n++; }); return n; }
  gwOnly() { return this._openCount() > 0 && this._realOpenCount() === 0; }
  // F1 E1: ¿lo oí hace poco, por reloj real? (no por el timer del tick, que el SO congela). Solo lo usa el ORDEN del ruteo (_rutaHechos).
  oidoAhora(nexoId) { return _oidoAhora(this, nexoId); }
  canReach(nexoId) {
    var nx = _nid(nexoId), p = this.peers.get(nx);
    // 14 E6b: canReach solo dice «llego» (up + pair + relé suyo abierto). La política «este internet es el mismo Bluetooth»
    // (internetCuenta) es un HECHO que reúne ble_startup._rutaHechos para elegir(); quien decida un camino pregunta a `_netLlego`.
    if (!(p && p.up && (this.online() || p.torOk) && this.pairs.has(nx) && _oidoAhora(this, nx))) return false; // F1 #20: p.up viejo (tick congelado en fondo) no basta: oído por reloj real
    // 04-12 (CALIDAD_CAMINOS M3, contrato §A fase 1 «Estado»): con su anuncio de «dónde leo», listo SOLO si tengo abierto y sin pausa
    // alguno de SUS relés. Antes bastaba cualquier relé: el enrutador elegía internet, el sobre quedaba «en espera» (_publishNow no
    // publica donde él no lee) y no se probaba Bluetooth ni Wi-Fi. Ninguno suyo: no listo y se abre uno de los suyos (_openTheirs,
    // ≤ 2 y una vez por minuto cada uno). Sin relés (solo Tor) o por el puente, como antes.
    // CI 3217 (prueba `acuses` G): uno suyo ABIERTO pero EN PAUSA cuenta como listo. La pausa tras un rechazo es pasajera y solo se sabe
    // que acabó probando: si no contara, tras rechazos seguidos (pausa creciente) los acuses de un grupo no salían por internet hasta que
    // vencía y agotaban sus intentos (✓ para siempre). En pausa el sobre espera (E3, «espera», no fallo) y sale al terminar.
    if (this.online() && !this.gwOnly() && typeof this.peerReads === 'function') {
      var lee = this.peerReads(nx);
      if (lee && lee.length) {
        // 06-12 (auditoría, hallazgo 18): canReach solo PREGUNTA; abrir uno de sus relés lo hace el tick (_theirsTick) y quien lo necesita
        // ya (send) — antes lo abría esta consulta, que llaman el enrutador, el diagnóstico y la vista a cada rato
        if (!this._readsOpen(lee)) return false;
      }
    }
    return true;
  }
  // (a)(5) 15-12 (diag 3448: el cambio datos→Wi-Fi tiraba ENL- NET a todos aunque los relés volvían en 0,4 s): mientras corre la gracia de
  // «Sin relés» (_peersDownSoon, PEERS_DOWN_GRACE) un contacto que estaba en línea por internet SIGUE contando como camino para elegir()
  // (amortiguación de rutas, RFC 2439 / retención de NetworkCallback de Android). Solo RETRASA soltarlo y con tope (la gracia, segundos):
  // nunca sube un camino nuevo (exige p.up y par de antes). Solo lo usa _rutaHechos; send y _readsOpen siguen con los relés reales.
  enGracia(nexoId) {
    if (!(this._downT || this._oidaAun()) || this.online()) return false;
    var nx = _nid(nexoId), p = this.peers.get(nx);
    return !!(p && p.up && this.pairs.has(nx) && _oidoAhora(this, nx)); // F1 #20: la gracia tampoco sostiene un p.up viejo sin oír
  }
  _readsOpen(lee) { var self = this; return lee.some(function(u) { var r = self.relays.get(u); return !!(r && r.open && r.ws && !r.gw && !r.fetchOnly); }); }
  // 06-12 (auditoría, hallazgo 18): a quien está en línea y anunció dónde lee, si no tengo abierto ninguno de SUS relés, abrir uno
  // (_openTheirs: ≤ 2 y una vez por minuto cada uno). Lo hacía canReach como efecto de una consulta; ahora en el tick, para todos a la vez
  _theirsTick() {
    if (!this.online() || this.gwOnly() || typeof this.peerReads !== 'function') return;
    var self = this;
    this.peers.forEach(function(p, nx) {
      if (!p.up || !self.pairs.has(nx)) return;
      var lee = self.peerReads(nx);
      if (lee && lee.length && !self._readsOpen(lee)) { try { self._openTheirs(nx, lee); } catch (e) { console.warn('[RUTA-ERR] abrir sus relés: ' + (e && e.message)); } }
    });
  }
  via(nexoId) { var p = this.peers.get(_nid(nexoId)); return p && p.torOk ? 'tor' : 'relés'; }
  bothWifi(nexoId) { var p = this.peers.get(_nid(nexoId)); return !!(this.wifi && p && p.wifi); }
  // Archivos por internet solo si los dos están en Wi-Fi (con datos móviles cuestan dinero)
  filesOk(nexoId) { return this.canReach(nexoId) && this.bothWifi(nexoId) && !this.gwOnly(); }
  // Buzón para ARCHIVOS/fotos (y el buzón de archivos): como mailboxOk; por un puente solo lo pequeño (parte 3 del puente,
  // dueño 13-11: fotos y notas de voz del chat hasta GW_FILE_MAX_B64 caracteres). Sin tamaño (b64len) no pasa por un puente.
  // Parte 4: con Wi-Fi Direct al puente y el puente en Wi-Fi, hasta lo que admite el buzón de archivos (gw.fileMaxB64).
  mailboxFilesOk(nexoId, b64len) {
    if (!this.mailboxOk(nexoId)) return false;
    if (!this.gwOnly()) return cabeSat(this, b64len); // F-39
    var max = this.gw && typeof this.gw.fileMaxB64 === 'function' ? this.gw.fileMaxB64() : GW_FILE_MAX_B64;
    return typeof b64len === 'number' && b64len > 0 && b64len <= max && this.gw.mb.cabe(b64len);
  }
  // Parte 4 del puente: una foto/archivo con este contacto por internet va al BUZÓN DE ARCHIVOS aunque esté en línea (yo sin
  // internet propio, o él está por un puente): sus trozos el puente los acota por bytes y los lleva en un paquete por Wi-Fi
  // Direct; como mensajes sueltos irían de uno en uno por Bluetooth
  viaBridge(nexoId) { var p = this.peers.get(_nid(nexoId)); return this.gwOnly() || !!(p && p.gw && p.up); }
  // AREAS 🔴 3 (07-12): ¿él está en línea SOLO por internet prestado (su g:1)? Internet con él es doble salto: un hecho para elegir()
  elPrestado(nexoId) { var p = this.peers.get(_nid(nexoId)); return !!(p && p.gw && p.up); }
  // Parte 4 del puente (blob_mailbox.js): sin internet propio, trozos a la vez y esperas según el camino al puente (Wi-Fi
  // Direct: tandas grandes en un paquete; Bluetooth: un trozo son ~3 s de radio). 0 = lo de siempre.
  // 3151: hacia el relé propio sano, OWN_BLOB_PAR trozos a la vez (no tiene los límites de ritmo de los públicos)
  blobPar() { if (this.gwOnly() && this.gw) return this.gw.blobPar(); return this.blobTargets() ? OWN_BLOB_PAR : 0; }
  blobPublishMs(t) { return this.gwOnly() && this.gw ? this.gw.publishMs(t) : t; }
  blobFetchBatch(url) { var r = this._relayFor(url); return r && r.gw && this.gw ? this.gw.fetchBatch(r) : 0; }
  blobFetchMs(url, t) { var r = this._relayFor(url); return r && r.gw && this.gw ? this.gw.fetchMs(r, t) : t; }
  // Buzón: dejarle un texto aunque no esté en línea
  mailboxOk(nexoId) {
    var nx = _nid(nexoId);
    return (this.online() || this._oidaAun()) && this._netContacts(true).some(function(c) { return _nid(c.nexoId || c.deviceUUID) === nx; });
  }

  async _onEvent(ev, src, tn) { // src (F-25): el relé que lo entregó, si vino de uno; tn (F-168): de qué tanda del nativo sale
    if (!ev || typeof ev.id !== 'string' || this.seen.has(ev.id)) return;
    if (!netEventValid(ev)) { this._badSig = (this._badSig || 0) + 1; if (this._badSig <= 3 || this._badSig % 50 === 0) console.warn('[NET] Evento con id o firma inválidos: descartado (' + this._badSig + ')'); return; }
    this.seen.set(ev.id, Date.now());
    if (ev.kind === PRES_KIND) { try { await this._onPres(ev); } catch (e) {} return; } // 06-12: aviso de presencia de un contacto
    if (this.seen.size > 3000) { var cut = Date.now() - 3600000; this.seen.forEach(function(t, k) { if (t < cut) this.seen.delete(k); }, this); }
    var self = this;
    var p = (ev.tags || []).filter(function(t) { return t && t[0] === 'p'; }).map(function(t) { return t[1]; });
    var nx = null;
    for (var i = 0; i < p.length && !nx; i++) nx = this.inTags.get(p[i]) || null;
    if (!nx && this.grpTags) { var gid0 = null; for (var gi = 0; gi < p.length && !gid0; gi++) gid0 = this.grpTags.get(p[gi]) || null; if (gid0) { await this._onGrpEv(gid0, ev, this.grpTagFrom ? this.grpTagFrom.get(p[gi - 1]) : '', src, tn); return; } } // 06-12: sobre de un grupo mío
    if (!nx) {
      // Alta por ID (ronda 2779): ¿va dirigido a mi buzón de solicitudes? (req = me quieren agregar; acc = aceptaron la mía)
      if (p.some(function(x) { return self._isReqTag(x); })) await this._onReq(ev.content);
      return;
    }
    var o = await this._open(nx, ev.content);
    if (!o) { console.warn('[NET] Evento ilegible para ' + nx + ': descartado'); return; }
    // SEC-1 (auditoría 28-10): created_at es externo y la firma del evento no se verifica; un contacto —o un relé que
    // reenvía un sobre cambiándole la fecha— podía ponerlo en el futuro y envenenar lastSeen → el filtro `since` saltaba
    // al futuro y el teléfono dejaba de recibir CUALQUIER mensaje por internet, para siempre. Se acota a «ahora» (igual
    // que el Estado con fecha futura, EST1).
    this._atrOye(nx, ev, src); this._seenEv(src, ev); // F-25: sube la marca común y la del relé que lo entregó (net_relays.js), siempre acotada a «ahora»
    this._deliver(nx, o, tn || { at: Number(ev.created_at) * 1000 || 0 });
  }

  // 3033 (dueño 12-11: «si me llega un mensaje ya debe de quedarse en el chat y no cargarse cuando yo abro el chat»): con la
  // app en segundo plano la parte nativa (NetBg) recibe y AVISA, pero el mensaje se volvía a pedir a los relés al volver (17 s
  // o más si un relé no contestaba). Ahora la parte nativa guarda los eventos que recibió y aquí entran en el acto, por el
  // mismo camino que los del relé (firma, pareja, repetidos: _onEvent). Lo que luego mande el relé ya está visto.
  // PUERTA DE LLEGADAS (dueño 09-12, src/ui/llegadas.js): desde el arranque o la vuelta a la app, ¿ya entró lo recibido? = drenado
  // nativo hecho y un relé respondió (EOSE) desde entonces (lo que el relé mandó antes por esa conexión ya llegó: va en orden). Los
  // relés abiertos sin EOSE nuevo reciben una pregunta mínima (REQ por un id que no existe: contestan EOSE). Sin red o sin relés, no
  // se espera a ellos. Tope ARRIVALS_MAX_MS.
  _arrBegin() { this._arrSince = Date.now(); this._arrDrained = false; this._arrProbed = false; this._arrTicked = false; this._oidoIni(); }
  arrivalsSettled() {
    var since = this._arrSince || 0, self = this;
    if (!since) return true;
    var tope = Date.now() - since >= ARRIVALS_MAX_MS;
    if (!self._arrDrained) {
      if (tope) { self._arrSince = 0; console.log('[NET] Puerta de llegadas: tope de ' + ARRIVALS_MAX_MS / 1000 + ' s sin la lectura de la parte nativa, la sincronía sigue'); return true; } // i18n-ok: registro
      // el drenado va dentro del tick (cada TICK_MS): si aún no corrió con identidad, que corra ya (no esperar 15 s)
      if (!self._arrTicked && self.me()) { self._arrTicked = true; setTimeout(function() { try { self.tick(); } catch (e) {} }, 0); }
      return false;
    }
    // sin red, sin relés o sin ningún relé abierto en los últimos ARR_RELAY_RECENT_MS (no hay de quién esperar nada: lo de la parte nativa ya
    // entró), no se espera a los relés (09-12, btcopias: sin relés alcanzables cada sincronía esperaba el tope entero)
    var offline = (typeof navigator !== 'undefined' && navigator.onLine === false) || !self.relayUrls().length || Date.now() - (self._relUpAt || 0) > ARR_RELAY_RECENT_MS;
    var ok = offline, open = [];
    self.relays.forEach(function(r) { if (r.open && r.ws) { open.push(r); if ((r.eoseAt || 0) >= since) ok = true; } });
    if (!ok && open.length && !self._arrProbed) {
      self._arrProbed = true;
      open.forEach(function(r) { self._send(r, ['REQ', 'pa' + bytesToHex(_rnd(4)), { ids: [RELAY_PROBE_ID], limit: 1 }]); });
    }
    if (!ok && tope) { console.log('[NET] Puerta de llegadas: tope de ' + ARRIVALS_MAX_MS / 1000 + ' s sin respuesta de los relés, la sincronía sigue'); ok = true; } // i18n-ok: registro
    if (ok) self._arrSince = 0;
    return ok;
  }
  async _drainBg0() {
    var pl = _plugin();
    if (!pl || typeof pl.netBgDrain !== 'function') return 0;
    var res = null;
    try { res = await pl.netBgDrain(); } catch (e) { this._oidoFin(); return 0; }
    try { this._oidaAcuses(res && res.acuses); this._atrDe(res && res.atr); this._bgOido(res && res.oido); this._bgGaps(res && res.gaps); } catch (e) {} this._oidoFin(); // 3205: y a qué relés que soltó con datos hay que pedirles desde cuándo
    try { if (res && res.cool && typeof res.cool === 'object') this.mergeRelayPauses(res.cool); } catch (e) {} // fase 1: las pausas que puso el nativo
    this._mergeBgRx(res && res.rx); // 06-12 (auditoría, hallazgo 8)
    try { this._mergeBgSent(res && res.sent, res && res.cupo); } catch (e) {} // 10-12 ((b)8): la cuenta y el tope de cada relé del nativo
    var evs = (res && Array.isArray(res.events)) ? res.events : [];
    // 3044 (diagnóstico S24 APK 3033: «500 sobre(s) … entran ya» tras una llamada en segundo plano con la app viva: eran
    // repetidos que la app ya había procesado; _onEvent los descarta, pero el registro los contaba como nuevos)
    var n = 0, dup = 0, tanda = tandaIni(this); evs = avisoPrimero(evs); // F-292
    for (var i = 0; i < evs.length; i++) { // F-65: todo (antes, 600: el nativo ya borró lo demás y podía tener su ✓✓ dada)
      var ev = null;
      try { ev = typeof evs[i] === 'string' ? JSON.parse(evs[i]) : evs[i]; } catch (e) { ev = null; }
      if (!ev || typeof ev !== 'object') continue;
      if (tandaVa(this, tanda, ev.id)) { dup++; continue; }
      try { await this._onEvent(ev, undefined, { t: tanda.rx, ev: ev.id, at: Number(ev.created_at) * 1000 || 0, rx: Number(ev._rx) || 0 }); n++; } catch (e) {}
    }
    tandaFin(this, tanda, pl, res); // F-73: el nativo lo borra cuando está guardado
    if (n) console.log('[NET] ' + n + ' sobre(s) que el teléfono recibió en segundo plano: entran ya (sin esperar a los relés)' + (dup ? '; ' + dup + ' repetido(s) ya vistos' : ''));
    else if (dup) console.log('[NET] Lo recibido en segundo plano ya lo tenía la app: ' + dup + ' repetido(s), nada nuevo');
    return n;
  }

  // Sobre de la pareja (relé o Tor): null si no se descifra con la clave de ese contacto
  async _open(nx, b64) {
    var pair = this.pairs.get(nx), me = this.me();
    if (!pair || typeof b64 !== 'string') return null;
    try {
      var raw = _unb64(b64);
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: _utf8('NEXO-NET|' + nx + '|' + me) }, pair.aes, raw.subarray(12));
      return JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
    } catch (e) { return null; }
  }
  // 06-12 (auditoría, hallazgo 8): con la app oculta los saludos los contesta la parte nativa y no llegan aquí; su «en línea» se calculaba
  // con un dato viejo (al volver, todos «fuera de internet» y 1 s después «en línea»: ver BACK_GRACE_MS). La parte nativa dice cuándo oyó a
  // cada contacto (nx → ms) y eso cuenta como su última recepción. Solo contactos con pareja, nada del futuro ni de antes de UP_MS.
  _mergeBgRx(rx) {
    if (!rx || typeof rx !== 'object') return 0;
    var now = Date.now(), n = 0, self = this;
    Object.keys(rx).forEach(function(k) {
      var nx = _nid(k), t = Number(rx[k]);
      if (!nx || !self.pairs.has(nx) || !(t > 0) || t > now + 5000 || now - t >= UP_MS) return;
      var p = self._peer(nx);
      if (t > (p.lastRx || 0)) { p.lastRx = Math.min(t, now); n++; }
    });
    if (n) { console.log('[NET] ' + n + ' contacto(s) oído(s) por la parte nativa con la app oculta: cuentan para «en línea»'); setTimeout(function() { self.tick(); }, 0); } // fuera de este tick (dentro de BACK_GRACE_MS)
    return n;
  }
  _peer(nx) { var p = this.peers.get(nx); if (!p) { p = {}; this.peers.set(nx, p); } return p; }

  // 3190 (dueño 17-11): ¿etiqueta de MI buzón de solicitudes (hoy o ayer)? También con la app oculta (reqTags vacío): lo que la parte
  // nativa recibió en segundo plano entra por _drainBg y, si no se reconociera aquí, quedaría «visto» sin pasar a la bandeja.
  _deliver(nx, o, tn) {
    var peer = this._peer(nx);
    // Concierto: la ubicación que manda el NATIVO del buscado (app dormida): solo la abre la app del que busca (concierto.ccNativeLoc)
    if (typeof o.ccl === 'string' && o.ccl.length < 400 && typeof window !== 'undefined' && typeof window.__nexoCCLoc === 'function') { try { window.__nexoCCLoc(nx, o.ccl); } catch (e) {} }
    var t = Number(o.t) || 0, now = Date.now();
    try { this.ble._blobPrisa(nx); } catch (eB) {} // F-208: llega algo suyo: hay red, lo que esperaba bajar, ya
    try { this._repRx(nx, o); } catch (eR) {} // SEG-3: reparto de etiquetas (ts / tk)
    try { this._nlRx(nx, o); } catch (eN) {} // (b)7: «a tu relé X no llego» (nl) y «lo tuyo lo escucho en todos» (te)
    var faltaLlave = false; try { faltaLlave = this._presRx(nx, o); } catch (e) {} // 06-12: su llave de presencia / ¿sabe de presencia? / ¿tiene la mía?
    // Su dirección de Tor (va en el saludo cifrado): si los dos tenemos Tor, conectar directamente
    if (typeof o.o === 'string' && /^[a-z2-7]{56}\.onion$/.test(o.o)) { peer.onion = o.o; peer.torPort = Number(o.op) || 0; this._torDial(nx); }
    // FCM «despertador» (#87, Fase 2): su token (va en el saludo cifrado de la pareja). Se guarda para poder pedir el
    // «toque» que lo despierta cuando le mandemos algo por el buzón. Longitud acotada (un token real ~140-200 chars).
    if (typeof o.f === 'string' && o.f.length >= 20 && o.f.length <= 4096 && o.f !== peer.fcmToken) {
      peer.fcmToken = o.f;
      if (!this.state.peerFcm) this.state.peerFcm = {};
      this.state.peerFcm[nx] = o.f; this._saveState();
    }
    // Solo lo reciente cuenta para "en línea" (lo guardado es del buzón). F1 #20 g1/g2: reloj suyo adelantado ≤ FUTURO_MS = oído ya, tope ahora
    if (now - t < UP_MS && t > (peer.lastRx || 0) && t <= now + FUTURO_MS && !(o.ps && o.v !== 1)) { peer.lastRx = Math.min(t, now); peer.wifi = !!o.w; peer.gw = !!o.g; }
    // 06-12 (condición 7): ¿su APP está a la vista? (su aviso «a la vista» o un saludo de su app; el de su parte nativa —r— no; «me voy», fuera)
    if (o.h && !o.r && now - t < UP_MS) { if (o.ps && o.v !== 1) { if (t >= (peer.appAt || 0)) peer.appAt = 0; } else if (t > (peer.appAt || 0)) { if (!peer.appAt) peer.abrioAt = now; peer.appAt = t; } } // F-81: abrioAt = la acaba de abrir
    // 02-12: lo último que oí de él (cualquier sobre suyo), guardado: el calendario no resube a quien no da señales hace > 24 h (net_cal)
    if (t > 0 && t <= now + 600000) { var pr = this.state.peerRx || (this.state.peerRx = {}); if (t - (pr[nx] || 0) > 600000) { pr[nx] = Math.min(t, now); this._saveState(); } }
    if (o.h && !o.r && now - t < UP_MS && t >= (peer.roT || 0)) { peer.ro = o.ro === 1; peer.roT = t; } // 3151: ¿lee del relé propio?
    if (o.h && !o.r && now - t < UP_MS) { var td = o.td === 1; if (td !== !!peer.fcmDeg) { peer.fcmDeg = td; console.log('[WAKE] ' + nx + (td ? ': sus toques llegan DEGRADADOS (Android): solo se le toca para llamadas y el primer pendiente' : ': sus toques vuelven a llegar bien')); } } // i18n-ok: registro
    if (o.h && Array.isArray(o.lr) && t > 0 && now - t < 86400000) this._notePeerReads(nx, o.lr, t, o.lv);
    // Fase 1b (29-11, calendario): apareció con su APP abierta: lo guardado sin ✓✓ hace ≥ 8 s sale una vez más
    if (o.h && !o.r && !(o.ps && o.v !== 1) && now - t < UP_MS) { try { this.calContactoApp(nx, now); if (this.ble && typeof this.ble._kickPeer === 'function') this.ble._kickPeer('net:' + nx, nx); } catch (e) {} } // 06-12: su aviso «me voy» no es «apareció»
    // Fase 1b (29-11): ¿su app sabe leer sobres juntados? (jv en el saludo de su APP; el de su parte nativa —r— no lo dice: no cambia nada)
    if (o.h && !o.r && now - t < 86400000) { var jv = o.jv === 1; if (!this.state.peerJv) this.state.peerJv = {}; if (!!this.state.peerJv[nx] !== jv) { if (jv) this.state.peerJv[nx] = 1; else delete this.state.peerJv[nx]; this._saveState(); } } // fase 1 (28-11): dónde lee (saludo de su app o de su nativo)
    // 02-12 (dueño: responder no salía a Patricio, contacto agregado y hablado SOLO por internet): qué entiende su app (fx: respuestas,
    // reacciones, editar, eliminar para todos) y su build solo llegaban en el kx por Bluetooth; sin él, fx quedaba en 0 y la respuesta
    // salía como texto suelto. Ahora también en el saludo de su APP (el del nativo —r— no lo trae).
    if (o.h && !o.r && now - t < 86400000 && this.ble) {
      if (typeof this.ble._noteNetCaps === 'function') this.ble._noteNetCaps(nx, Number(o.fx) || 0, typeof o.bd === 'string' ? o.bd : '', Number(o.md) || 0, o.pg === 1 ? 1 : now - t < UP_MS && t <= now + FUTURO_MS ? 0 : undefined); // M2: md = muestra AVIF
    }
    // 3247: ¿tiene NEXO limitado por el ahorro de batería? (solo lo dice el saludo de su app; el del nativo —r— no lo trae)
    if (o.h && !o.r && (o.lm === 0 || o.lm === 1) && now - t < UP_MS) {
      if (!this.state.peerLim) this.state.peerLim = {};
      var lim = o.lm === 1;
      if (!!this.state.peerLim[nx] !== lim) {
        if (lim) this.state.peerLim[nx] = 1; else delete this.state.peerLim[nx];
        this._saveState();
        try { window.dispatchEvent(new CustomEvent('nexo:peerlimit', { detail: { nx: nx, lim: lim } })); } catch (e) {}
      }
    }
    if (o.h) {
      // Saludo: contestar si hace rato que no le saludamos (así los dos se ven en línea enseguida). 3234: r = respuesta del nativo.
      // 06-12 (PRESENCIA_RELES.md condición 4): un saludo no se contesta con otro; solo la PREGUNTA de abrir el chat (q, ∝ acciones) y,
      // con builds viejas (sin pv), como siempre. El aviso de presencia (ps) y la respuesta de la app (rp) nunca.
      var pvH = this._isPv(nx);
      if (!o.r && !o.ps && !o.rp && (o.q || !pvH) && now - t < UP_MS && now - (peer.helloAt || 0) > 20000) this._hello(nx, false, pvH);
      else if (faltaLlave && !o.ps && now - (peer.helloAt || 0) > 20000) this._hello(nx, false, true); // le falta mi llave de presencia
      if (!peer.up && now - t < UP_MS) this.tick();
      return;
    }
    if (!peer.up && now - t < UP_MS) this.tick(); if (now - t < UP_MS) this._charlaPon(nx, Array.isArray(o.pp) ? o.pp : o.p); // F-191
    if (typeof o.p === 'string' && this.ble && typeof this.ble._onNetPayload === 'function') this.ble._onNetPayload(nx, o.p, false, tn);
    // Fase 1b (29-11, contrato B.4.3): un sobre con VARIOS paquetes juntos (pp): cada uno entra como si hubiera llegado solo, en su orden
    else if (Array.isArray(o.pp) && this.ble && typeof this.ble._onNetPayload === 'function') {
      for (var ji = 0; ji < o.pp.length && ji < JOIN_RX_MAX; ji++) { var jp = o.pp[ji]; if (jp && typeof jp.p === 'string' && jp.p) { try { this.ble._onNetPayload(nx, jp.p, false, tn); } catch (e) { console.warn('[NET] paquete ' + (ji + 1) + ' de un sobre juntado de ' + nx + ' no se pudo procesar (' + ((e && e.message) || e) + ')'); } } } // i18n-ok: registro
    }
  }

  // msgId si el paquete es un mensaje nuevo que se ve (para la notificación en segundo plano del otro)
  _newMsgId(p) {
    if (typeof p !== 'string' || p.charAt(0) !== '{') return null;
    var o; try { o = JSON.parse(p); } catch (e) { return null; }
    var id = null;
    if (o && o.type === 'chat' && typeof o.msgId === 'string') { if (o.q === 1) return null; id = o.msgId; } // F-289: callado aunque la app se haya reiniciado y ya no lo tenga en _quietOut
    // Build 2837 (pedido del dueño): una oferta de llamada/videollamada también despierta — tiene que SONAR aunque el
    // otro esté dormido en ahorro de batería (antes solo despertaban los mensajes de texto/archivos).
    else if (o && o.type === 'nexo_call' && o.op === 'offer' && typeof o.id === 'string') id = o.id;
    // #130b (dueño 31-10): una INVITACIÓN a una llamada de GRUPO (nexo_gcall/invite) también despierta y suena como
    // llamada. La invitación REAL va type:'chat' con cl:1 por fuera (sendChatMessage); se acepta también la cruda por si
    // algún camino la mandara sin sobre (p. ej. el buzón directo de group_call._signal).
    else if (o && o.type === 'nexo_gcall' && o.op === 'invite' && typeof o.gid === 'string') id = o.gid;
    // 3210: el primer trozo de un envío oculto (respaldo Fénix, medio de un estado: q:1) no es un mensaje nuevo (sin aviso nativo)
    else if (o && (o.t === 'c' || o.t === 'f') && o.i === 0 && !o.hf && o.q !== 1 && typeof o.m === 'string') id = o.m;
    if (!id) return null;
    var quiet = this.ble && this.ble._quietOut;
    return quiet && quiet.has(id) ? null : id;
  }
  // #130 (dueño 30-10): ¿es una OFERTA de llamada/videollamada? (para que el «toque» insista en despertar, con su
  // propio throttle, aunque un texto reciente ya haya gastado el de textos). El sobre REAL que arma la app para una
  // oferta es type:'chat' con la marca cl:1 por FUERA (ble_messages `_sendMessageNative`, la MISMA marca que lee el
  // nativo en BgInbox); la oferta va cifrada dentro, así que NO se puede mirar «nexo_call» en el texto. Se acepta
  // también la oferta cruda (type:'nexo_call') por si algún camino la mandara sin sobre. Barato: guarda antes de parsear.
  _isCallOffer(p) {
    if (typeof p !== 'string' || (p.indexOf('"cl":1') < 0 && p.indexOf('nexo_call') < 0 && p.indexOf('nexo_gcall') < 0)) return false;
    try { var o = JSON.parse(p); return !!(o && (o.cl === 1 || (o.type === 'nexo_call' && o.op === 'offer') || (o.type === 'nexo_gcall' && o.op === 'invite'))); } catch (e) { return false; }
  }

  // La parte nativa escucha los relés con la app en segundo plano (NetBg.kt): se le da lo justo para reconocer los
  // sobres de cada pareja (el secreto de la pareja, que no sale del teléfono)
  async _bgConfig() {
    var pl = _plugin();
    if (pl) this._presBgSync().catch(function() {}); // F1 E3 presencia oculta; antes del !me() (r3′): sin identidad la BORRA
    if (!pl || typeof pl.netBgConfig !== 'function' || !this.me()) return;
    var cs = this._porReciente(this._netContacts(true)), list = [], falta = false; // F-152: en ese orden se identifica también la parte nativa
    for (var i = 0; i < cs.length; i++) {
      var nx = _nid(cs[i].nexoId || cs[i].deviceUUID);
      var blq = isBlocked(nx), gs = this.ble && this.ble.groups; // F-135: de un bloqueado, solo lo del grupo que compartimos (gm, como un miembro que no es contacto); sin grupo, nada
      if (fxRevHas(nx) || (blq && !(gs && typeof gs._comparte === 'function' && gs._comparte(nx)))) continue; // bloqueo (24-11); Fénix fase 3: «No fue él» → internet en pausa con él: sin su clave la escucha nativa no abre sus sobres (ni aviso, ni llamada, ni ✓✓)
      try { var pair = await this._pair(nx, cs[i].publicKey); list.push({ nx: nx, name: gs && typeof gs.nombreFuera === 'function' ? gs.nombreFuera(nx) : nombreO(cs[i].name), kraw: bytesToHex(pair.kraw), lee: this.peerReads(nx) || [], rep: this._repToV(nx) ? 1 : 0, rf: this._repFromV(nx) ? 1 : 0, gm: cs[i].miembro || blq ? 1 : 0 }); } catch (e) { falta = true; } // SEG-3: rep (le publico repartido) y rf (me publica repartido); (b)7: salvo «no llego»
    }
    // 3190 (dueño 17-11: «hay que poner esa notificación: hay un contacto que te quiere agregar»): la parte nativa también escucha mi
    // buzón de solicitudes en segundo plano y avisa. Para eso: todos mis contactos (NEXO ID y nombre: «ya es contacto» y el aviso de
    // posible impostor con el nombre de uno de ellos), a quién mandé yo una solicitud (su «acc» es «aceptó tu solicitud») y desde cuándo
    // la app ya no escucha su buzón (lo de antes ya lo recibió ella a la vista: sin aviso doble). Nada secreto: el buzón sale de mi ID.
    var me = this.me(), known = [], seenNx = {};
    var all = (this.ble && typeof this.ble.getBLEContacts === 'function') ? (this.ble.getBLEContacts() || []) : [];
    all.forEach(function(c) { var nx = _nid(c && (c.nexoId || c.deviceUUID)); if (/^nx[0-9a-z]{8}$/.test(nx) && nx !== me && !seenNx[nx]) { seenNx[nx] = 1; known.push({ nx: nx, name: ES_ID.test(c.name) ? '' : String(c.name || '') }); } });
    blockedIds().forEach(function(nx) { if (!seenNx[nx] && nx !== me) { seenNx[nx] = 1; known.push({ nx: nx, name: '' }); } }); // bloqueo (24-11): sus solicitudes tampoco avisan
    var reqOut = ((this.ble && typeof this.ble._reqStore === 'function') ? this.ble._reqStore('nexo_req_out') : []).map(function(x) { return _nid(x && x.id); }).filter(function(nx) { return /^nx[0-9a-z]{8}$/.test(nx); });
    var reqSince = (this._hiddenAt && this.online()) ? this._hiddenAt - 120000 : 0;
    // Fase 1 (28-11, contrato B.5): la parte nativa escucha LO MISMO que la app (los de reserva que yo solo escucho, lo) y publica con la
    // misma política: dónde lee cada contacto (lee) y las pausas de los relés que limitan (cool), compartidas en los dos sentidos
    var lo = [], usa = this.relayUrls(), pool = this._listenSpares() ? this._sparePool() : []; // F-240: también los que aún no abrió; sin ellos, al abrir la app el teléfono cerraba los suyos
    this.relays.forEach(function(r, u) { if (r.lo && !r.gw) lo.push(u); }); lo = pool.concat(lo).filter(function(u, i, l) { return usa.indexOf(u) < 0 && l.indexOf(u) === i; });
    var cool = this.relayPauses(), nowS = Date.now(), una = this._unaBg();
    var gt = []; try { gt = this._bgGrpTags(); } catch (e) { falta = true; } // 07-12: etiquetas PÚBLICAS de los sobres de mis grupos → grupo y quién (aviso sin la app)
    this._repNote(this.relayUrls()); // SEG-3: lo que leerá mi parte nativa también es una lista que alguien puede tener
    var rh = []; try { rh = this._repHist(); } catch (e) {} // SEG-3 (07-12): la parte nativa escucha repartido como la app (escuchaEn)
    var sig = list.map(function(c) { return c.nx + c.kraw + (c.lee || []).join(';') + (c.rep ? 'r' : '') + (c.rf ? 'f' : '') + (c.gm ? 'g' : ''); }).sort().join(',') + '|' + this._repU().join(',') + '|' + this.relayUrls().join(',') + '|' + lo.join(',') + '|' + Object.keys(cool).filter(function(u) { return cool[u].hasta > nowS; }).map(function(u) { return u + cool[u].hasta; }).join(',') + '|' + known.map(function(k) { return k.nx + ':' + k.name; }).join(',') + '|' + reqOut.join(',') + '|' + helperList().join(',') + '|' + gt.map(function(x) { return x.p; }).join(',') + '|' + rh.map(function(l) { return l.join(','); }).join(';') + '|' + JSON.stringify(una); // 3323; 07-12 gt y rh
    // Desde justo después de lo último que recogió la app (lo ya visto no vuelve a avisar)
    var since = this.state.lastSeen ? this.state.lastSeen + 1000 : Date.now() - 600000;
    if (sig === this._bgSig && !this._bgSinceDirty) return;
    this._bgSig = sig; this._bgSinceDirty = false; var sb = this._seenLag(since); // F-25, F-215: hasta dónde oí cada relé
    try { await pl.netBgConfig(this._relevoCfg({ me: me, relays: this.relayUrls(), ru: this._repU(), rh: rh, lo: lo, cool: cool, una: una, since: since, contacts: list, known: known, reqOut: reqOut, reqSince: reqSince, gwHelp: helperList(), gt: gt, sb: sb, vis: this._seenIds(sb) }, falta)); } catch (e) {}
  }

  _saveState() {
    var self = this, pl = _plugin();
    if (self._saveT || !pl) return;
    self._saveT = setTimeout(function() { self._saveT = null; pl.saveToFile({ filename: STATE_FILE, content: JSON.stringify(self.state) }).catch(function() {}); }, 2000);
  }

  // ---------- enviar ----------
  _ttlFor(content) {
    if (/^\{"type":"vf"/.test(content)) return TTL_RT; // 3128: parte de llamada (1-a-1 o de grupo)
    if (/^\{"type":"cq"|^\{"v":1,"type":"pv"/.test(content)) return TTL_RT; // E2 cambio de caminos: aviso de calidad, solo vale al momento
    if (/^\{"v":1,"t":"[cf]"/.test(content)) return TTL_CHUNK;
    return TTL_MSG;
  }

  // ---------- Tor ----------
  // Dueño 10-11: «Tor siempre» debe venir DESAPAGADO por defecto y que lo active el usuario si quiere. Antes de 2867 el
  // defecto era «encendido», y teléfonos con ese estado viejo lo muestran palomeado sin que el usuario lo haya pedido.
  // Una sola vez (marca torMig): se quita el «true» heredado; si el usuario lo vuelve a encender, se respeta para siempre.
  _migrateState() {
    var st = this.state;
    if (!st || st.torMig) return false;
    st.torMig = 1;
    var changed = false;
    if (st.tor === true) { delete st.tor; changed = true; }
    this._saveState();
    return changed;
  }

  // Manda un paquete (texto JSON del protocolo) al contacto: por Tor si hay conexión comprobada con él; si no, a los
  // relés. Se resuelve cuando salió por Tor o al menos un relé lo guardó
  async send(nexoId, content, opts) { var tel = this._oidaChico(content, _nid(nexoId), opts); if (!tel && this._oidaAun()) await this._oidaLista(opts && opts.hello ? 'saludo' : this._claseDe(content)); // F-212: lo chico, por el teléfono
    var nx = _nid(nexoId), me = this.me();
    var c = this._netContacts(true).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
    var tp = this.peers.get(nx);
    if (!c || (c.miembro && !this.ble.groups.dejaSalir(content)) || !(this.online() || tel || (tp && tp.torUp))) throw Object.assign(new Error('Sin internet con ' + nx), { code: 'NET_DOWN' });
    usoPaquete(content); this._charlaPon(nx, content); var pair = await this._pair(nx, c.publicKey); // F-82: datos móviles por uso
    // Fase 1 (contrato B.4.2/D.2): el MISMO paquete al mismo contacto (un reintento: ventana que venció, vuelta de pendientes, buzón) se
    // republica con el evento YA firmado y cifrado (mismo id): el relé que lo tenía dice «duplicate» y no cuenta otro sobre para su
    // límite, y el otro lo cuenta una vez. No el saludo, ni las partes de llamada, ni por Tor; con otra clave del contacto u otro día, nuevo.
    var hello0 = !!(opts && opts.hello), rdia = _day(0) + '|' + huella(c.publicKey || '');
    if (!this._repub) this._repub = new Republicar();
    // Fase 1b (29-11, contrato B.4.3): la COMPUERTA del calendario. Un mensaje que un relé que él lee ya guardó no se vuelve a subir, lo
    // pida quien lo pida (acuse corto, vuelta de pendientes, red de seguridad…), salvo por una causa (net_cal.js). No por Tor directo.
    var calId = (!hello0 && typeof content === 'string' && !(this._preferTor(opts) || this._torPreferred(nx)) && this._ttlFor(content) === TTL_MSG) ? this._calId(content) : '';
    if (calId) {
      var per = this.calPermiso(nx, calId, Date.now(), content, !!(opts && opts.calCausa));
      if (!per.ok) {
        this._calFreno(nx, calId, per);
        // CAMBIOS (3) a2cf74b: frenado por «en vuelo», quien pidió recibe el resultado de ESE sobre (si falla, su catch reintenta)
        var vu = per.enVuelo && this._calVuelo && this._calVuelo.get(this._calKey(nx, calId));
        return vu || true;
      }
      var sinRepAll = !!(opts && opts.calCausa === 'REPARTO'); // net_cal.calReparto (último recurso): este sobre, a todos los suyos
      // 06-12 (condición 7): la copia de un mensaje de grupo para un miembro que el sobre del grupo ya dejó en un relé que él lee: no sube
      // otro sobre; queda GUARDADA en el calendario (si su app no confirma, el calendario la manda como siempre)
      var gEv = this._grpCov ? await this._grpCovered(nx, calId) : '';
      if (gEv) { var nowG = Date.now(); this.calSale(nx, calId, content.length, nowG); this.calGuardado(nx, calId, nowG, gEv, content); return true; }
    }
    var prio = this._prioPaquete(nx, content, opts, calId); // 06-12 (condición 5): la prioridad en el cupo de cada relé
    var selfC = this, calPre = function() { if (calId) selfC.calSale(nx, calId, content.length, Date.now(), content); }, calOut = function(pubP, evId) {
      if (!calId) return;
      selfC._calVueloPon(nx, calId, pubP);
      pubP.then(function() { selfC.calGuardado(nx, calId, Date.now(), evId, content); }, function() { selfC.calRechazo(nx, calId, Date.now(), content); });
    };
    var repOk = !hello0 && typeof content === 'string' && content.length > 0 && this._ttlFor(content) !== TTL_RT && !(this._preferTor(opts) || this._torPreferred(nx));
    var rep = repOk ? this._repub.buscar(nx, content, rdia, Date.now()) : null;
    if (rep) {
      console.log('[NET] reintento a ' + nx + ': republico el mismo evento (' + String(rep.ev.id || '').slice(0, 8) + ', vez ' + (rep.veces + 1) + ')');
      calPre();
      this._marcar(rep.ev, (opts && opts.calCausa ? 'reenvío ' + opts.calCausa : 'reintento ' + this._claseDe(content)), prio);
      if (sinRepAll) (this._sinRep || (this._sinRep = new WeakSet())).add(rep.ev); // un reintento normal sigue repartido (SEG-3)
      var pubR = this._publishOwn(rep.ev, rep.ttl === TTL_MSG ? null : this._ownOnlyFor(nx), nx);
      calOut(pubR, rep.ev.id);
      var nidR = this._newMsgId(content), selfR = this;
      pubR.then(function() { selfR._repub.guardado(nx, content, rdia); }, function() {});
      if (nidR && !(opts && opts.noWake)) pubR.then(function() { selfR._wake(nx, selfR._isCallOffer(content)); }, function() {}); // noWake: reenvío a quien acaba de saludar (está despierto; el toque gastaría su cupo)
      return pubR;
    }
    // Fase 1b (29-11, contrato B.4.3 «juntar»): textos y confirmaciones al mismo contacto que salen a la vez van en UN sobre
    if (!(opts && opts.solo) && this._joinable(nx, content, opts)) return this._joinSend(nx, content);
    var viaJoin = false;
    try { if (this._wakeK) await this._wakeTicketWarm(nx); } catch (eW) {} // SEG-1: mi boleto para él, ya calculado (en caché: no cuesta)
    var body = { t: Date.now(), w: this.wifi ? 1 : 0 };
    if (this.gwOnly()) body.g = 1; // puente parte 4: «estoy por un puente»: mándame fotos/archivos al buzón de archivos
    if (opts && opts.hello) { body.h = 1; this._helloFields(body, nx); if (opts.q) body.q = 1; if (opts.rp) body.rp = 1; }
    // #130b (dueño 31-10): una oferta de llamada/videollamada (1-a-1 o invitación de grupo) marca el sobre con cl:1, para
    // que la escucha nativa de internet en segundo plano (NetBg) la saque como LLAMADA a pantalla completa (enciende el
    // teléfono, Contestar/Rechazar), no como un aviso de mensaje. El síntoma del dueño era justo ese: con la pantalla
    // apagada sonaba y llegaba «un mensaje nuevo» en vez de la pantalla de llamada.
    else { body.p = String(content); var nid = this._newMsgId(body.p); if (nid) body.n = nid; var callOffer = nid ? this._isCallOffer(body.p) : false; if (callOffer) body.cl = 1; }
    this._repFields(nx, body); // SEG-3: «te publico repartido»
    if (!c.miembro) this._wakeFields(nx, body); // SEG-1: su boleto del toque, una vez por periodo aunque no haya mensaje nuevo
    if (!c.miembro) this._presFields(nx, body, !!(opts && opts.hello)); // 06-12: mi llave de presencia (en el saludo; en lo demás, hasta que la tenga)
    // 3087: «colgar» del que llama (env.ce = id de su oferta) también por fuera del sobre: la escucha nativa de internet (NetBg) deja
    // de sonar al momento con la app cerrada
    if (body.p) { var ceM = /"ce":"(cs[0-9a-f]{12})"/.exec(body.p); if (ceM) body.ce = ceM[1]; }
    // Concierto (nativo, propuesta A): la marca firmada de «te busco» también por fuera, para la escucha nativa (NetBg) del buscado
    if (body.p) { var csM = /"cs":"(gr[0-9a-z]{8}\.\d{1,15}\.[A-Za-z0-9+\/]{16})"/.exec(body.p); if (csM) body.cs = csM[1]; }
    // 3089: oferta de VIDEOllamada (env.cv o la señal cruda con v:1): la escucha nativa de internet dice «Videollamada entrante»
    if (body.cl && body.p && (/"cv":1/.test(body.p) || (/"nexo_call"/.test(body.p) && /"op":"offer"/.test(body.p) && /"v":1/.test(body.p)))) body.cv = 1;
    // Build 2967 (Fase A, docs/CONTRATOS_ENTREGA_OFFLINE_FASE_AB.md §6 «token en los dos sentidos»): la MARCA del buzón de un
    // mensaje NUEVO lleva también mi token FCM. Antes iba SOLO en el saludo, que caduca en el relé a los 10 min (TTL_HELLO):
    // un contacto dormido horas leía mi mensaje (TTL 7 días) pero no mi token → no podía tocarme a mí (mutuo) ni despertarme
    // después si mi token había rotado. Una vez por mensaje (nid), nunca por trozo/ack/control (peso ~160 B). El que recibe
    // ya guarda el token de cualquier sobre (_deliver).
    if (!(opts && opts.hello) && nid && this.fcmToken && !c.miembro) body.f = this._myWakeFor(nx); // SEG-1: mi boleto para ESTE contacto
    var seal = async function() { var iv = _rnd(12); var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: _utf8('NEXO-NET|' + me + '|' + nx) }, pair.aes, _utf8(JSON.stringify(body)))); return _b64(_cat(iv, ct)); };
    var b64 = await seal();
    var peer = this._peer(nx), pl = _plugin();
    // Tor es más lento: para lo NORMAL (texto, fotos) se prefieren los relés (rápido). Se usa Tor solo si el usuario lo
    // encendió a mano para privacidad (state.tor === true), si no hay relés (offline) o si el que llama lo pide
    // (opts.tor: vídeo/archivo grande por internet, que los relés no pueden). Si no, se cae a los relés más abajo (sin
    // pérdida: si los relés fallan, el mensaje queda pendiente y se reintenta / buzón). #dueño 01-11.
    var preferTor = this._preferTor(opts) || this._torPreferred(nx); // #dueño 06-11: un archivo grande marcó a este contacto para Tor
    if (preferTor && peer.torUp && (peer.torOk || (opts && opts.hello)) && pl && typeof pl.torSend === 'function') {
      try { await pl.torSend({ nx: nx, content: b64 }); return true; } catch (e) { peer.torUp = false; peer.torOk = false; }
    }
    // Lección 2964 (el tope del relé es sobre el evento YA codificado): si el token hace que el sobre se pase, va SIN token
    // antes que no ir (p. ej. el primer trozo de un archivo, que ya viene al límite).
    if (b64.length > MAX_CONTENT && body.f && !(opts && opts.hello)) { delete body.f; if (this.state.wkSent) delete this.state.wkSent[nx]; b64 = await seal(); }
    if (b64.length > MAX_CONTENT) throw Object.assign(new Error('Demasiado grande para internet'), { code: 'NET_TOO_BIG' });
    var ttl = (opts && opts.hello) ? TTL_HELLO : this._ttlFor(String(content || ''));
    var tag = this._tag(pair, nx, _day(0));
    var ev = _event(schnorr.utils.randomSecretKey(), KIND, [['p', tag.pub], ['expiration', String(Math.floor(Date.now() / 1000) + ttl)]], b64);
    // 3151: lo pesado (parte de llamada, trozo de un archivo en vivo) solo al relé propio si los dos leemos de él (net_own.js)
    if (repOk) this._repub.guardar(nx, content, rdia, ev, ttl, Date.now());
    if (!viaJoin) calPre(); this.gw.rec.marca(ev, [content]); // F-150
    this._marcar(ev, hello0 ? 'saludo' : (opts && opts.calCausa ? 'reenvío ' + opts.calCausa : this._claseDe(content)), prio);
    // fase 1: lo demás, a los relés que él lee. El saludo iba a TODOS (aún no sé dónde lee); 02-12 (damus «noting too much»): si ya sé dónde
    // lee (su anuncio vigente), el saludo va solo ahí: es donde lo va a leer, y a 27 contactos × todos los relés se pasaba el tope de damus
    var helloNx = hello0 && (tel || this.peerReads(nx)) ? nx : null;
    if (sinRepAll) (this._sinRep || (this._sinRep = new WeakSet())).add(ev);
    var pub = this._publishOwn(ev, hello0 || ttl === TTL_MSG ? null : this._ownOnlyFor(nx), hello0 ? helloNx : nx);
    if (repOk) { var selfG = this; pub.then(function() { selfG._repub.guardado(nx, content, rdia); }, function() {}); } // 3172: guardado → el reintento va nuevo
    if (!viaJoin) calOut(pub, ev.id);
    // FCM «despertador» (#87, Fase 2): salió por el buzón de los relés (si fuera por Tor directo ya habría vuelto
    // arriba). M1 (auditoría 28-10): pedir el «toque» SOLO por un mensaje nuevo de verdad (nid: texto nuevo o primer
    // trozo de un archivo) — NUNCA por cada trozo/ack/control; un archivo grande serían miles de toques = cuota de FCM
    // agotada (tumbaría el propio #87) y batería del par. El throttle por par (en _wake) cubre además las ráfagas.
    if (!(opts && opts.hello) && nid && !(opts && opts.noWake)) { var self = this; pub.then(function() { self._wake(nx, callOffer); }, function() {}); }
    return pub;
  }

  // ---------- Fase 1b (29-11, contrato B.4.3): JUNTAR ----------
  // PORQUÉ (caso 23:33 del 27-11: 2 textos pendientes y volver a la app 8 veces = ~70 sobres; relés «rate-limited: too many gift wraps»):
  // cada paquete era un sobre. Los paquetes LIGEROS (textos, confirmaciones ✓✓/leído, acciones cortas) al mismo contacto que salen en la
  // misma tanda (JOIN_WAIT_MS) van en un solo sobre ({ pp: [{p, n}…] }): el relé cuenta uno. Solo si su app dijo que sabe leerlos (jv en su
  // saludo), nunca una llamada, un trozo de archivo ni por Tor. Uno solo sale como siempre. Un reintento republica el mismo sobre.
  _joinable(nx, content, opts) {
    if ((opts && (opts.hello || opts.tor)) || typeof content !== 'string' || !content.length || content.length > JOIN_ITEM_MAX) return false;
    if (typeof window !== 'undefined' && window.NEXO_NO_JOIN) return false;
    if (!this.state || !this.state.peerJv || !this.state.peerJv[nx] || this.gw.rec.solo(content)) return false; // F-150: recortado, un texto mío va solo
    if (this._ttlFor(content) !== TTL_MSG || this._preferTor(opts) || this._torPreferred(nx)) return false;
    if (this._isCallOffer(content) || /"g?cs[0-9a-f]{12}"/.test(content.slice(0, 300)) || /"ce":"cs[0-9a-f]{12}"/.test(content) || /"cs":"gr[0-9a-z]{8}\./.test(content) || content.indexOf('nexo_call') >= 0 || content.indexOf('nexo_gcall') >= 0) return false;
    return true;
  }
  _joinSend(nx, content) {
    var self = this, q = this._joinQ || (this._joinQ = new Map()), g = q.get(nx);
    if (g && g.items.length >= JOIN_MAX_ITEMS * 4) { this._joinFlush(nx); g = null; } // F-11b: lo que no cabe en un sobre va al siguiente en el MISMO vaciado (en orden)
    if (!g) { g = { items: [], chars: 0, timer: setTimeout(function() { self._joinFlush(nx); }, JOIN_WAIT_MS) }; q.set(nx, g); }
    return new Promise(function(resolve, reject) { g.items.push({ content: content, resolve: resolve, reject: reject }); g.chars += content.length; });
  }
  _joinFlush(nx) {
    var q = this._joinQ, g = q && q.get(nx), self = this; // F-11b: por hora de escritura y en sobres que salen uno tras otro (net_join_orden.js)
    if (!g) return; q.delete(nx); clearTimeout(g.timer);
    tandasEnOrden(g.items, function(c) { return self._newMsgId(c); }, JOIN_MAX_CHARS, JOIN_MAX_ITEMS).reduce(function(prev, tn) { return prev.then(function() {
      var its = tn.items, p = its.length === 1 ? self.send(nx, its[0].content, { solo: true }) : self._sendJoined(nx, its.map(function(it) { return it.content; })); return p.then(function(v) { its.forEach(function(it) { it.resolve(v); }); }, function(e) { its.forEach(function(it) { it.reject(e); }); }); }); }, Promise.resolve());
  }
  async _sendJoined(nx, contents) { var yo = this, tel = contents.every(function(p) { return yo._oidaChico(p, nx); }); if (!tel && this._oidaAun()) await this._oidaLista();
    var self = this, me = this.me();
    var c = this._netContacts(true).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !(tel || this.online())) throw Object.assign(new Error('Sin internet con ' + nx), { code: 'NET_DOWN' });
    var pair = await this._pair(nx, c.publicKey), rdia = _day(0) + '|' + huella(c.publicKey || '');
    try { if (this._wakeK) await this._wakeTicketWarm(nx); } catch (eW) {} // SEG-1
    var body = { t: Date.now(), w: this.wifi ? 1 : 0 }, wake = false;
    if (this.gwOnly()) body.g = 1;
    body.pp = contents.map(function(p) { var x = { p: p }, nid = self._newMsgId(p); if (nid) { x.n = nid; wake = true; } return x; });
    if (wake && this.fcmToken && !c.miembro) body.f = this._myWakeFor(nx); // SEG-1
    var seal = async function() { var iv = _rnd(12); var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: _utf8('NEXO-NET|' + me + '|' + nx) }, pair.aes, _utf8(JSON.stringify(body)))); return _b64(_cat(iv, ct)); };
    var b64 = await seal();
    if (b64.length > MAX_CONTENT && body.f) { delete body.f; if (this.state.wkSent) delete this.state.wkSent[nx]; b64 = await seal(); }
    // no cabe junto (no debería: JOIN_MAX_CHARS): cada uno por su cuenta, como siempre
    if (b64.length > MAX_CONTENT) return Promise.all(contents.map(function(p) { return self.send(nx, p, { solo: true }); })).then(function() { return true; });
    var tag = this._tag(pair, nx, _day(0)), now = Date.now();
    var ev = _event(schnorr.utils.randomSecretKey(), KIND, [['p', tag.pub], ['expiration', String(Math.floor(now / 1000) + TTL_MSG)]], b64);
    if (!this._repub) this._repub = new Republicar();
    contents.forEach(function(p) { self._repub.guardar(nx, p, rdia, ev, TTL_MSG, now); });
    console.log('[NET] junto ' + contents.length + ' paquetes a ' + nx + ' en un sobre (' + String(ev.id || '').slice(0, 8) + ', ' + b64.length + ' car.)'); // i18n-ok: registro
    contents.forEach(function(p) { var cid0 = self._calId(p); if (cid0) self.calSale(nx, cid0, p.length, now); }); // el calendario: salen
    this.gw.rec.marca(ev, contents); this._marcar(ev, 'juntos (' + contents.map(function(p) { return self._claseDe(p); }).join('+').slice(0, 40) + ')');
    var pub = this._publishOwn(ev, null, nx);
    pub.then(function() { contents.forEach(function(p) { self._repub.guardado(nx, p, rdia); }); if (wake) self._wake(nx, false); }, function() {});
    // el calendario: cada mensaje juntado queda guardado con este mismo sobre
    contents.forEach(function(p) { var cid = self._calId(p); if (!cid) return; self._calVueloPon(nx, cid, pub); pub.then(function() { self.calGuardado(nx, cid, Date.now(), ev.id, p); }, function() { self.calRechazo(nx, cid, Date.now(), p); }); });
    return pub;
  }

  // Lo que dice un saludo de mi app (y el aviso de presencia, net_pres.js) // fase 1 B.5.6: td = «mis toques llegan degradados» // 3247: lm = «NEXO limitado por el ahorro de batería» // 3151: ro = «leo del relé propio»
  // SEG-1: con nx (saludo a UN contacto) va su boleto del toque; sin nx (aviso de presencia, uno para todos) va el sello general solo si
  // aún no hay boletos (enviador viejo): con boletos, cada contacto recibe el suyo en el saludo, en cada mensaje nuevo y en el primer
  // sobre de cada periodo (_presFields), nunca el general (no se podría retirar a uno solo).
  _helloFields(body, nx) {
    if (this.tor.ready && this.tor.onion && !(nx && _netHeldNx(nx))) { body.o = this.tor.onion; body.op = this.tor.port; }
    if (this.fcmToken) { if (nx) body.f = this._myWakeFor(nx); else if (!this._wakeK) body.f = this.fcmToken; }
    if (this._ownHealthy()) body.ro = 1;
    var tsH = this._repH(); if (tsH) body.ts = tsH; // SEG-3: escucho repartido con esta lista común (publícame en el par de relés de cada etiqueta)
    try { var nl = this._noAbren(); if (nl.length) body.nl = nl; if (nx && this._nlToca(nx)) body.te = 1; } catch (eN) {} // (b)7: qué relés no me abren; te, solo en el saludo a él
    body.lr = this.myReads();
    body.lv = this._readsVersion(body.lr);
    body.jv = 1;
    body.fx = 3; body.pg = 1; // SEG-M2: entiende la pregunta personal (como en el kx)
    if (typeof window !== 'undefined' && typeof window.NEXO_avifMd === 'function') body.md = window.NEXO_avifMd(); // M2 (src/ui/avif.js)
    var bdH = (typeof window !== 'undefined' && window.NEXO_BUILD) || '';
    if (/^\d{1,6}$/.test(String(bdH))) body.bd = String(bdH);
    if (typeof window !== 'undefined' && typeof window.NEXO_BG_LIMITED === 'boolean') body.lm = window.NEXO_BG_LIMITED ? 1 : 0;
    if (this.fcmDeg) body.td = 1;
    return body;
  }
  // Fénix fase 3 (06-12): el teléfono nuevo aún no es contacto de nadie (no hay canal de pareja). Peticiones de recuperación, trozos
  // (cifrados de extremo a extremo para su clave: S2: sobre de control C1), avisos y «No fue él» (firmados) van por el buzón por NEXO ID, el
  // mismo camino del alta por ID: llega aunque el otro no esté en línea (los relés lo guardan 7 días). Resuelve cuando un relé lo guardó.
  // 3247 (decisión B): SELLADO con la clave del destino si se conoce (sealTo, o la de ese contacto / su solicitud); sin ella va como antes,
  // con la clave del ID, solo lo que puede no tenerla (_FX_OPEN: el teléfono nuevo que aún no tiene a nadie pide 'fq' a un guardián; los
  // avisos firmados 'fa' / 'fn', que también van a mi propio buzón o a guardianes ajenos) y quien recibe solo acepta así esos.
  async sendFenix(toId, body, sealTo) { if (this._oidaAun()) await this._oidaLista();
    var to = _nid(toId), me = this.me(), pk = e2eMyPublicKey();
    if (!/^nx[0-9a-z]{8}$/.test(to) || !me || !pk) throw new Error('Fénix: destino o identidad no válidos');
    if (!this.online()) { await this.tick(); }
    if (!this.online()) throw Object.assign(new Error('Sin internet'), { code: 'NET_DOWN' });
    var payload = Object.assign({}, body || {}, { v: 1, t: 'fx', from: me, pk: pk, ts: Date.now(), to: to });
    var sk = (typeof sealTo === 'string' && /^[A-Za-z0-9+/=]{80,100}$/.test(sealTo)) ? sealTo : await this._sealKeyFor(to);
    var b64;
    if (sk) b64 = await e2eSealAnon(sk, JSON.stringify(payload));
    else if (!_FX_OPEN[payload.k]) throw new Error('Fénix: sin la clave de ' + to + ' para sellarlo');
    else {
      var key = await crypto.subtle.importKey('raw', _reqAesKey(to), 'AES-GCM', false, ['encrypt']);
      var iv = _rnd(12);
      b64 = _b64(_cat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, _utf8(JSON.stringify(payload))))));
    }
    if (b64.length > MAX_CONTENT - 2000) throw new Error('Fénix: demasiado grande para el buzón');
    return this._publish(aSuBuzon(_event(schnorr.utils.randomSecretKey(), KIND, [['p', _reqTagPub(to, _day(0))], ['expiration', String(Math.floor(Date.now() / 1000) + TTL_MSG)]], b64)));
  }
  // 3247 (decisión B): la clave pública que conozco de ese NEXO ID, para sellarle lo que va por su buzón. null si no hay ninguna.
  // S8 (seguridad, P-13): SOLO la de un contacto. Antes también la oída de cerca (kx) o la de una solicitud de la bandeja sin aceptar:
  // quien la plantaba (un saludo o una solicitud con su clave y ese ID) leía lo sellado y el dueño del ID no. La de un enlace o la de
  // la solicitud que acepto se pasan a mano (sealTo); al aceptar, el otro ya es contacto.
  // Validador (condición 1): la oída de cerca o la de la bandeja valen si el ID SALE de esa clave (nexoIdMatchesPk: no se puede plantar);
  // para un ID viejo (al azar) solo la de contacto. Async (lo usan sendRequest y sendFenix).
  async _sealKeyFor(to) {
    var b = this.ble, ok = function(k) { return typeof k === 'string' && /^[A-Za-z0-9+/=]{80,100}$/.test(k) ? k : null; };
    try {
      var k = b && typeof b._contactKey === 'function' ? ok(b._contactKey(to)) : null;
      if (k) return k;
      var cand = [];
      if (b && b._kxPeers && b._kxPeers.get) { var e = b._kxPeers.get(to); if (ok(e && e.pk)) cand.push(e.pk); }
      if (b && typeof b._reqStore === 'function') { var r = (b._reqStore('nexo_req_in') || []).find(function(x) { return x && x.id === to; }); if (ok(r && r.pk)) cand.push(r.pk); }
      for (var i = 0; i < cand.length; i++) { if (await nexoIdMatchesPk(to, cand[i])) return cand[i]; }
      return null;
    } catch (e2) { return null; }
  }
  _onFenix(o) {
    var from = _nid(o.from), fx = this.ble && this.ble.fenix;
    if (!/^nx[0-9a-z]{8}$/.test(from) || typeof o.pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(o.pk) || !fx || typeof fx.onNet !== 'function') return;
    if (isBlocked(from)) return;
    fx.onNet(o);
  }

  // q = pregunta (al abrir el chat / escribir: se contesta); rp = respuesta de la app a una pregunta (no se contesta)
  _hello(nx, q, rp) {
    if (isBlocked(nx) || fxRevHas(nx) || (this.ble && typeof this.ble.miembroDe === 'function' && this.ble.miembroDe(nx))) return; // F-84 // Fénix fase 3: con un «No fue él» de por medio, internet con ese contacto en pausa // bloqueo (dueño 24-11): no le digo que estoy en línea
    var p = this.peers.get(nx) || {};
    this.peers.set(nx, p);
    p.helloAt = Date.now();
    try { p.helloLee = this.myReads().join(','); } catch (e) {} // 01-12: con qué «dónde leo» se saludó (para no repetir el mismo)
    p.helloOwn = this._ownHealthy(); // 3151: este saludo dice «leo del propio» (ro)
    this.send(nx, '', { hello: true, q: !!q, rp: !!rp }).catch(function() {});
  }
  // 3147 (dueño 16-11: «preparar el mejor camino al ABRIR el chat, para que enviar sea instantáneo»): un saludo cifrado ya (el
  // otro contesta y se ve en línea por internet en ~1 s) si hace > 20 s que no le saludamos ni sabemos de él. Lo llaman abrir el
  // chat y empezar a escribir (ble_interface _prepRoute); como mucho uno cada 20 s por contacto. Sin relés abiertos no hace nada.
  probe(nexoId, why) {
    var nx = _nid(nexoId), now = Date.now();
    if (!/^nx[0-9a-z]{8}$/.test(nx) || !this.pairs.has(nx) || !this.online()) return false;
    var p = this._peer(nx);
    if (now - (p.helloAt || 0) < PROBE_MS || now - (p.lastRx || 0) < PROBE_MS) return false;
    // 06-12 (PRESENCIA_RELES.md condición 3): con quien sabe de presencia, primero su aviso (gratis): si es de hace < 2 min no hace falta
    // saludar; si no, como mucho UNA pregunta por contacto y entrada a la app (tiempo Y acciones)
    if (this._isPv(nx)) {
      if (p.presT && now - p.presT < PRES_FRESH_MS) return false;
      if (p.probeEntry === (this._entry || 0)) return false;
      p.probeEntry = this._entry || 0;
    }
    p.probeT0 = p.up ? 0 : now;
    console.log('[RUTA] ' + (why || 'Al abrir el chat') + ': saludo por internet a ' + nx + (p.up ? ' (ya en línea, se refresca)' : ' (sin noticias suyas hace ' + (p.lastRx ? Math.round((now - p.lastRx) / 1000) + ' s)' : 'esta sesión)'))); // i18n-ok
    this._hello(nx, true);
    return true;
  }
  // Alta por ID (ronda 2779): tras agregar un contacto nuevo (al aceptar una solicitud o al llegar la aceptación de la
  // mía), forzar el saludo para que los dos se vean en línea enseguida (el saludo normal del tick no saluda a un contacto
  // que aún no está "en línea"). Refresca etiquetas/suscripción y saluda.
  greet() { var self = this; return this.tick().then(function() { self._helloAll(true); }); }

  // Saludo a los contactos: al conectar (o al volver a la app) a todos; después, cada minuto a los que están en línea
  // 3095 (dueño 14-11, deslizar para actualizar en Contactos: «que haya una sincronización entre lo que veo yo y lo que hay en los
  // otros dispositivos»): comprobar los relés (el que no contesta se rehace), volver a pedir a cada relé abierto lo de los últimos
  // minutos (desde lo último visto − 10 min: lo ya recibido se descarta solo) y avisar a los contactos de que estoy en línea.
  // 3130 (diagnóstico S24 3069 15-11 13:51, línea nueva «bajado de los relés»: 10,1 MB en 34 min, 8,8 MB YA VISTOS; deslizó 4 veces
  // en 3 s y cada vez cada relé volvía a mandar los últimos 10 min): solo se vuelve a pedir a un relé que lleva un rato callado (el que
  // está entregando en vivo ya lo trae todo) y como mucho una vez por minuto; la comprobación de los relés sigue en cada deslizar.
  refresh(why) {
    var self = this, n = 0, now = Date.now();
    if (!self.online()) return { relays: 0 };
    self._probeRelays(why || 'actualizar', 0);
    self.relays.forEach(function(r) {
      if (!r.open || !r.ws) return;
      n++;
      if (now - (r.rxAt || 0) < REFRESH_QUIET_MS || now - (r.refreshAt || 0) < REFRESH_GAP_MS) return;
      r.refreshAt = now;
      self._subscribe(r);
    });
    self._helloAll(true);
    return { relays: n };
  }
  _helloAll(force) {
    var self = this, now = Date.now();
    if (!self.online()) return;
    var first = !self._greeted;
    self._greeted = true;
    var k = ''; try { k = self.myReads().join(','); } catch (e) {}
    if (force || first) { self._leeSaid = k; self._leeCand = null; } // 29-11: este saludo a todos ya lleva dónde leo ahora
    // 06-12 (PRESENCIA_RELES.md condiciones 1, 2 y 6): a quien sabe de presencia, UN aviso para todos en vez de un saludo a cada uno
    if (force || first) { try { self._presPublish(1, first ? 'al conectar' : 'al volver o actualizar', k !== self.state.presLr).catch(function() {}); } catch (e) {} }
    self._netContacts().forEach(function(c) {
      var nx = _nid(c.nexoId || c.deviceUUID), p = self.peers.get(nx) || {};
      if (self._isPv(nx)) return;
      // 3133 (saludonuevo.js; destapado por blobfan.js en la 3129): un contacto que pasa a tener internet con los relés YA abiertos
      // (se conocieron en persona después de abrir la app) no recibía saludo: solo se saludaba al abrir los relés y luego a los que
      // ya estaban en línea; si los dos tenían internet de antes, ninguno saludaba y no se veían en línea por internet hasta reabrir
      // la app. Ahora, al que aún no se saludó en esta sesión, un saludo (uno solo: helloAt queda puesto).
      if (!(force || first || !p.helloAt || (p.up && now - (p.helloAt || 0) > HELLO_MS))) return;
      // 01-12 (diag. S24 y S23 3190 30-11 21:11 y 21:36, y S24 19:27: «Cambió dónde leo: se lo digo a todos» y a los 100–200 ms
      // relay.damus.io «rate-limited» + «banned» 10 min): al volver a la app se saludaba DOS veces a todos (el latido ve el cambio de
      // dónde leo y saluda a todos; luego el saludo de volver, otra vez a todos) y de golpe: 2 × 27 sobres en el mismo instante. (a) el
      // mismo saludo (mismo «dónde leo») a quien ya se saludó hace < 5 s no se repite; (b) al contacto DORMIDO (no en línea y sin verlo
      // ni oírlo hace > 30 min) el saludo solo va a su buzón: se reparte, uno cada 1,5 s, en vez de salir todos en el mismo instante.
      if (p.helloAt && now - p.helloAt < HELLO_SAME_MS && p.helloLee === k) return;
      var seen = Math.max(c.lastSeen || 0, p.lastRx || 0);
      // 06-12: al dormido (build vieja o que aún no dijo nada) ya no se le saluda: su app, al volver, me saluda a mí y le contesto
      // (con lo mismo: dónde leo, token…); la fila de saludos a dormidos crecía con la lista (465 saludos/h, diag. S24 3229)
      if (!p.up && seen && now - seen > HELLO_DORMANT_MS) return;
      self._hello(nx);
    });
  }

}
// Reestructuración 15-11: métodos de NetLink repartidos en net_relays.js, net_tor.js, net_wake.js, net_publish.js (y net_own.js, 3151; net_req.js, 3247); se unen a la clase como sus métodos normales.
function _mixNetLink(o) { Object.getOwnPropertyNames(o).forEach(function(k) { Object.defineProperty(NetLink.prototype, k, { value: o[k], writable: true, configurable: true, enumerable: false }); }); }
_mixNetLink(netRelays); _mixNetLink(netUna); _mixNetLink(netCallado); _mixNetLink(netVuelta); _mixNetLink(netRelevo); _mixNetLink(netAtraso); _mixNetLink(netOida); _mixNetLink(netLento); _mixNetLink(netTor); _mixNetLink(netWake); _mixNetLink(netPublish); _mixNetLink(netSonda); _mixNetLink(netOwn); _mixNetLink(netCal); _mixNetLink(netPres); _mixNetLink(netPresBg); _mixNetLink(netGrp); _mixNetLink(netReq); _mixNetLink(netFicha);
export function createNet(ble) { return new NetLink(ble); }

// Lo que otros archivos importan de aquí (ahora en net_link_shared.js)
export { netEventValid, netMakeEvent } from './net_link_shared.js';
