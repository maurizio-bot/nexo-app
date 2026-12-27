/*
 * Fase 2 de Bluetooth, paso 1 (docs/PLAN_BLUETOOTH_28-11.md §5.6): la VISTA del estado del Bluetooth por contacto.
 *
 * PORQUÉ: hasta aquí la app decidía por su cuenta cuándo un enlace estaba «listo» —al entrar alguien a nuestro servidor (antes de
 * que se suscribiera: no se le podía contestar), 3 s después de ver sus servicios aunque la suscripción no llegara, o «recuperándolo»
 * al volver a la app con una limpieza a los 10 s— y el nativo llevaba otra cuenta. Dos cuentas = enlaces «listos» por los que no
 * salía nada. Ahora la cuenta es UNA y vive en el nativo (LinkHost/LinkFsm, que no se duerme con la app): la app la recibe
 * (`onContactLink`, y la foto entera con `getLinkSnapshot` al arrancar y al volver) y esta vista es la ÚNICA que marca un enlace
 * Bluetooth como listo o deja de darlo por listo.
 *
 * «Listo» (en el nativo) = conectado + suscripción confirmada en el sentido que toca, con su MTU apuntado y, desde el paso 2,
 * VERIFICADO: una pregunta (`lp`) fue y volvió por ese enlace, firmada si hay clave de pareja. Mientras tanto el enlace está
 * «VERIFICANDO» y aquí no es listo. Paso 2: la app ya NO vigila los enlaces (se quitó el ping/pong de la app, el «zombi» y el «sin
 * comprobar» al volver): el nativo pregunta cuando un enlace lleva 15 s callado, dice si la app del otro está despierta (`awake`) y, si
 * el otro deja de contestar, corta los dos papeles y avisa aquí con el motivo (`lostWhy`). La app solo late (`linkBeat`, cada 5 s a la
 * vista) para que el nativo pueda decir a los demás que está despierta.
 *
 * Paso 3: la app tampoco CONECTA ni CORTA. Antes lo hacía desde nueve sitios (al ver a alguien, al abrir un chat, al mandar, el puente,
 * la cámara, su propio reintento…) y cortaba desde ocho, cada uno con su espera y sin saber de los demás. Ahora hay UNA entrada, y
 * está aquí: la app dice a quién QUIERE enlazado y con cuánta prisa (`setLinkWants`, la lista entera cada vez que cambia), suelta
 * (`dropLink`) y dice a quién reconoció en el escaneo (`linkSeen`); quién llama, cuándo, las esperas tras un fallo, el contacto
 * «congelado» y el tope de enlaces los decide el nativo (LinkDial), que no se duerme con la app, y la app lo lee en la foto
 * (`state` EN_PAUSA / CONGELADO, `frozenUntil`, `want`).
 *
 * Lo que la vista hace con cada aviso:
 *  - un enlace pasa a listo → estado listo de esa dirección, su MTU, y UNA vez por vida del enlace («época» = enlace + desde cuándo):
 *    saludo, claves, lo pendiente (lo que antes hacía `onNotificationsEnabled`);
 *  - un enlace deja de estar listo o desaparece → se repasa poco después con la foto de TODOS los contactos (una dirección puede
 *    cambiar de contacto al identificarse: nunca se da por caída a mitad de ese cambio).
 */
import { BLE_STATES, _getContactByDeviceId, _hasNativeMethod, _isBLEContact, _normId, _normMac, _safeDispatchEvent, _safeNativeCall } from './ble_helpers.js';
import { baseCut } from './ble_base.js';
import { t } from './i18n.js';
import { diagPeerBuild } from './diag_state.js'; // 02-12: versión del otro en los cortes
import { btFalla } from './bt_fallos.js';
import { esperaReenvio } from '../core/ruta/calendario.js'; // Z dormido: la espera de la prueba (15 s → 2 min)
import { estTxt } from './calidad_live.js'; // P1: estado del otro en los cortes
import { reglaP3 } from '../core/ruta/elegir.js'; // P3: la regla común (07-12, C1: en el módulo del mando único)
import { passListo, passVolvio, passAbre } from './ble_relay_pass.js'; // F-164

var RECONCILE_MS = 150;   // margen para juntar los avisos de un mismo cambio (el anónimo que pasa a contacto son dos avisos seguidos)
var OWN_CUT_MS = 5000;    // un enlace que la app acaba de mandar cortar no se vuelve a dar por listo mientras el corte llega
var BEAT_MS = 5000;       // latido al nativo mientras la app está a la vista (él da por dormida una app que lleva 15 s sin latir)
var LOST_NOTE_MS = 5000;  // cuánto vale el motivo de una pérdida para el repaso que la aplica
var WANT_GROUP_MS = 300;       // los cambios de deseos se juntan este rato antes de cruzar al nativo
var WANT_REFRESH_MS = 120000;  // sin cambios se repite la lista cada 2 min (el nativo olvida los deseos de una app que lleva 10 min callada)
var WANT_EXTRA_MS = 120000;    // un deseo suelto (solicitud a quien aún no es contacto) vale este rato
var PASS_SIN_VER_MS = 8000;    // sin verse desde este rato antes que otra pedida: va detrás
var PASS_WANT_MS = 10000;      // una conexión de paso se pide este rato (menos que lo que tarda un intento en darse por fallido): UN intento por petición
var SEEN_TELL_MS = 1000;       // «lo vi» al nativo, como mucho una vez por segundo y dirección
var ALIVE_TELL_MS = 30000;     // «se le oyó por otro camino», como mucho cada 30 s por contacto
var LINK_PEND_MAX_MS = 30 * 60000; // 3284: lo mandado en esta sesión cuenta como «esperando» hasta 30 min sin confirmar
/** Prioridades de un deseo (las mismas del nativo, LinkCap): ocupado > pendientes > chat abierto > cerca > de paso. */
export var LINK_PRIO = { OCUPADO: 4, PENDIENTE: 3, CHAT: 2, CERCA: 1, PASO: 0 };
// Lo que el nativo dice de una pérdida que decidió él, para el registro (lo lee el desarrollador en el diagnóstico)
var LOST_TXT = { medio_muerto: 'medio muerto (no contesta la prueba de vida): el nativo lo cortó para rehacerlo', sin_respuesta: 'no contestó la primera prueba de vida: el nativo lo cortó', identidad: 'no probó ser de ese contacto: el enlace sigue, sin dueño' }; // i18n-ok: registro

function _isReady(st) { return !!st && (st.state === BLE_STATES.READY_TO_CHAT || st.state === BLE_STATES.NOTIFICATIONS_READY); }
function _isBtKey(key) { return !/^(lan|net)nx/.test(String(key)); }

/** «c:<mac>|LISTO|247|<desde>» → { link, role, mac, state, mtu, since } */
export function parseLinks(all) {
  return (Array.isArray(all) ? all : []).map(function(t) {
    var p = String(t).split('|'), link = p[0] || '';
    // S4: proven = esa dirección PROBÓ ser del contacto (lpa con firma de pareja; LinkFsm.allOf, 5.º campo)
    return { link: link, role: link.charAt(0) === 's' ? 'server' : 'client', mac: link.slice(2), state: p[1] || '', mtu: Number(p[2]) || 0, since: Number(p[3]) || 0, proven: p[4] === '1' };
  }).filter(function(e) { return /^[0-9a-f]{12}$/.test(e.mac); });
}

/** dirección → contacto, que además se lo dice al nativo (un solo punto: los ~10 sitios que lo apuntan no pueden olvidarlo). */
export class LinkIdMap extends Map {
  constructor(owner) { super(); this._owner = owner; }
  set(k, v) {
    // paso 2: una dirección que NO probó ser de ese contacto (firma de pareja) no se le vuelve a apuntar mientras el nativo lo diga
    var failed = this._owner && this._owner._linkIdFail && this._owner._linkIdFail.get(_normMac(k));
    if (failed && v && _normId(v) === failed) return this;
    var prev = super.get(k);
    super.set(k, v);
    if (v && prev !== v && this._owner) { try { this._owner._linkTellId(k, v); } catch (e) {} }
    return this;
  }
}

export var BLE_LINK_VIEW_METHODS = {
  _setupLinkView() {
    var self = this;
    if (!this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'addListener')) return;
    this._nativeContactLinkListener = this.nativePlugin.addListener('onContactLink', function(data) { try { self._onContactLink(data, false); } catch (e) {} });
    clearInterval(this._linkBeatT);
    this._linkBeatT = setInterval(function() { self._linkBeat(); }, BEAT_MS);
    this._linkBeat();
    this._linkWantsSoon(); // paso 3: a quién quiero enlazado (el nativo llama; la app ya no)
  },

  /** Latido: «mi app está a la vista y su JS corre». Con la app oculta no se late: el nativo contesta a los demás `aw: 0`. */
  _linkBeat() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (!this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'linkBeat')) return;
    _safeNativeCall(this.nativePlugin, 'linkBeat', {}).catch(function() {});
  },

  _linkTellId(mac, nx) {
    if (!this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'setLinkIdentity')) return;
    var id = _normId(nx), nd = _normMac(mac);
    if (!/^nx[0-9a-z]{8}$/.test(id) || !/^[0-9a-f]{12}$/.test(nd)) return;
    _safeNativeCall(this.nativePlugin, 'setLinkIdentity', { deviceId: nd, nx: id }).catch(function() {});
  },

  /** La dirección tal como la usa el resto de la app (la que dio el nativo al conectar); si no la hay, en la forma de Android. */
  _linkRawId(mac) {
    var found = null;
    this.connectedDevices.forEach(function(d, deviceId) { if (!found && _normMac(deviceId) === mac) found = deviceId; });
    return found || mac.replace(/(..)(?=.)/g, '$1:').toUpperCase();
  },

  /** Un contacto cambió (o, con `seeded`, la foto pedida al arrancar o al volver). */
  _onContactLink(s, seeded) {
    if (!s || !s.nx) return;
    var self = this, nx = String(s.nx), links = parseLinks(s.all);
    if (!seeded) (self._linkVivo || (self._linkVivo = new Map())).set(nx, Date.now()); // F-87: aviso en vivo del nativo
    // paso 2: un enlace que decía ser de un contacto y no lo probó: deja de ser SUYO en la app (nada de lo de ese contacto sale por él)
    if (/^a:/.test(nx)) {
      var macA = nx.slice(2), failed = _normId(s.idFail || '');
      if (/^nx[0-9a-z]{8}$/.test(failed) && links.length) {
        self._linkIdFail.set(macA, failed);
        if (self._linkOwner.has(macA)) self._linkOwner.set(macA, ''); // ya no es de nadie: si luego lo prueba, se le saluda
        if (_normId(self._macToNexoId.get(macA) || '') === failed) self._macToNexoId.delete(macA);
        if (self._nexoIdToMac.get(failed) === macA) self._nexoIdToMac.delete(failed);
      } else self._linkIdFail.delete(macA);
    } else links.forEach(function(e) { self._linkIdFail.delete(e.mac); });
    // el nativo no sabe de quién es y la app sí (lo recordaba de antes): se lo dice, y él vuelve a avisar ya con el contacto
    if (/^a:/.test(nx)) links.forEach(function(e) { var known = self._macToNexoId.get(e.mac); if (known) self._linkTellId(e.mac, known); });
    // paso 2: una pérdida que decidió el nativo (medio muerto, sin respuesta, identidad), una vez por pérdida
    var lostAt = Number(s.lostAt) || 0;
    if (lostAt && s.lostWhy && self._linkLostSeen.get(nx) !== lostAt) {
      var first = !self._linkLostSeen.has(nx) && !!seeded; // lo que ya venía en la foto al arrancar es historia, no una pérdida de ahora
      self._linkLostSeen.set(nx, lostAt);
      if (self._linkLostSeen.size > 300) self._linkLostSeen.delete(self._linkLostSeen.keys().next().value);
      if (!first) self._linkLost(nx, String(s.lostWhy));
    }
    // la ida y vuelta que midió el nativo, para las medidas de rendimiento (pasivo)
    if (s.rttMs >= 0 && s.awakeAt && self._linkRttAt.get(nx) !== s.awakeAt) {
      self._linkRttAt.set(nx, s.awakeAt);
      try { if (typeof window !== 'undefined' && window.nexoPerf) window.nexoPerf.record('rtt', s.rttMs); } catch (eP) {}
    }
    if (self._linkPass.size) links.forEach(function(e) { if (self._linkPass.has(e.mac)) self._linkPassAt.set(e.mac, Date.now()); }); // F-31: el nativo la marcó de verdad
    // paso 3: sin enlaces también se guarda la foto si el contacto está en espera o congelado: la leen `btPaused`, `btFrozen` y el chat
    var waiting = s.state === 'EN_PAUSA' || s.state === 'CONGELADO';
    if (!links.length && !waiting) { this._linkView.delete(nx); this._linkRttAt.delete(nx); } else this._linkView.set(nx, s);
    if (s.awake && s.awakeAt && typeof this._appDespierta === 'function') this._appDespierta(nx); // F-210
    if (!seeded || s.state === 'CONGELADO') this._linkFrozen(nx, s.state === 'CONGELADO' ? s : {}, seeded);
    // S4 (seguridad 3341, N10): la ÚNICA forma de que una dirección pase a ser de un contacto con clave: que la pruebe (lp firmado)
    if (/^nx[0-9a-z]{8}$/.test(nx)) links.forEach(function(e) { if (e.proven && e.state === 'LISTO') self._linkProof(self._linkRawId(e.mac), nx, 'probado'); });
    links.forEach(function(e) { if (e.state === 'LISTO') self._linkGain(e, nx, !!seeded); });
    _safeDispatchEvent('nexo:camino', { nexoId: nx }); // F-3b: el aro de su foto (aro_camino.js)
    if (!seeded) { clearTimeout(this._linkRecT); this._linkRecT = setTimeout(function() { self._linkReconcile(false); }, RECONCILE_MS); }
  },

  /** Lo que la foto dice de cada dirección (de todos los contactos): la mejor entrada de sus dos papeles. */
  _linkMacs() {
    var out = new Map();
    this._linkView.forEach(function(s) {
      parseLinks(s.all).forEach(function(e) {
        var cur = out.get(e.mac);
        if (!cur || (e.state === 'LISTO' && (cur.state !== 'LISTO' || e.mtu > cur.mtu))) out.set(e.mac, e);
      });
    });
    return out;
  },

  /** Z dormido (B33 20-12, CONF d1–d5): el BLE a nx se para (ackSystem.pauseBleDormido) y la próxima vuelta de pendientes es UNA prueba a
   *  15 s → 2 min como mucho (esperaReenvio); la espera es del Bluetooth (cam 'ble'): otro camino listo sale ya (A3, camNuevo). */
  _dormidoPausa(nx) {
    var self = this, ack = self.ackSystem;
    try { if (ack && typeof ack.pauseBleDormido === 'function') ack.pauseBleDormido(nx); } catch (e) {}
    if (!self._resendBackoff) return;
    var bo = self._resendBackoff.get(nx) || { n: 0, until: 0, timer: null }, now = Date.now();
    bo.n = Math.max(1, bo.n); bo.until = Math.max(bo.until, now + esperaReenvio(bo.n, Math.random())); bo.dormido = true;
    var cam = typeof self._resendCamino === 'function' ? self._resendCamino(nx) : 'sin'; bo.cam = /^ble/.test(cam) ? cam : 'ble'; // CAMBIOS 1: mismo formato que la vuelta
    bo.advAt = now; // d5: el anuncio continuo del dormido (su nativo anuncia) no es señal de vida; sí que REAPAREZCA tras > 30 s sin verlo
    self._resendBackoff.set(nx, bo);
    if (!bo.timer && typeof self._avisar === 'function') bo.timer = setTimeout(function() { bo.timer = null; self._avisar(nx, 'dormido_prueba'); }, bo.until - now + 50);
  },

  /** ¿El Bluetooth a nx está en pausa por «dormido»? (la espera de la prueba sigue vigente) */
  _dormidoActivo(nx) {
    var bo = this._resendBackoff && this._resendBackoff.get(nx);
    return !!(bo && bo.dormido && bo.until > Date.now());
  },

  /** Z dormido d5 (CONF): señal de vida del par → fuera la espera y vuelta de pendientes al momento. Señales: 'peer_ready' (su app
   *  completó el saludo), 'adv' (su anuncio REAPARECE tras > 30 s sin verlo), 'bt' (nuestro Bluetooth se encendió: nx '*' = todos).
   *  El ACK firmado (ble_ack _applyAck) y el desatasco (resync.js) ya borran la espera. Devuelve cuántas esperas quitó. */
  _dormidoVida(nx, senal) {
    var self = this, map = self._resendBackoff, n = 0, now = Date.now();
    if (!map) return 0;
    var quita = function(bo, k) {
      if (!bo || !bo.dormido) return;
      if (senal === 'adv') { var gap = now - (bo.advAt || 0); bo.advAt = now; if (gap < 30000) return; }
      if (bo.timer) clearTimeout(bo.timer);
      n++;
      // CAMBIOS 3: el anuncio que reaparece y el BT encendido no prueban que su APP conteste → sin espera pero la vuelta es UNA prueba
      // (n = 1); su app saludando (Peer ready) sí: fuera la espera entera
      // (CAMBIOS deb6ecb a: sigue «dormido» hasta su ✓, así la prueba que falle se rearma sola; advAt para no repetir por anuncio)
      if (senal === 'peer_ready') map.delete(k); else map.set(k, { n: 1, until: 0, timer: null, cam: bo.cam, dormido: true, advAt: now });
      console.log('[BLEInterface] ' + k + ' da señal de vida (' + senal + '): fuera la pausa del Bluetooth, reintento lo pendiente'); // i18n-ok: registro
      if (typeof self._avisar === 'function') { try { self._avisar(k, 'dormido_vida:' + senal); } catch (e) {} }
    };
    if (nx === '*') map.forEach(quita); else if (nx) quita(map.get(nx), nx);
    return n;
  },

  /** F-217: ¿consta que su app duerme y solo contesta su teléfono? */
  _duermeSuApp(nx) {
    var bo = this._resendBackoff && this._resendBackoff.get(nx);
    try { return !!((bo && bo.dormido) || (this.lan && this.lan.sinApp(nx))); } catch (e) { return false; }
  },
  /** F-217: lo suyo ya se probó y espera a que su app despierte (_resendPendingMessages, bo.espera). Señales: contesta la comprobación del Wi-Fi,
   *  aparece por internet, o hay enlace nuevo con él. app = es su app (sale todo ya); si no, otra prueba. */
  _suAppVuelve(nx, senal, app) {
    var map = this._resendBackoff, bo = map && map.get(nx);
    if (app && this._relayedOut) this._relayedOut.forEach(function(v) { if (v.nx === nx) { v.d = 0; v.dn = 0; } });
    var dev = app && this._relayedOut && this._relayedOut.size && this._resolveDeviceIdForNexoId(nx, false, 'text');
    if (dev) this._resendRelayedDirect(nx, dev);
    if (!bo || !bo.espera) return;
    if (bo.timer) clearTimeout(bo.timer);
    if (app) map.delete(nx); else { bo.timer = null; bo.until = 0; }
    console.log('[BLEInterface] ' + nx + ': ' + senal + ': sale lo que esperaba'); // i18n-ok: registro
    this._avisar(nx, 'app_vuelve', 0);
  },

  /** El nativo dio por perdido un enlace de ese contacto y dice por qué. El estado lo pone el repaso (`_linkReconcile`) con este motivo. */
  _linkLost(nx, why) {
    var isNx = /^nx[0-9a-z]{8}$/.test(nx);
    this._linkLostNote.set(nx, { why: why, t: Date.now() });
    if (this._linkLostNote.size > 100) this._linkLostNote.delete(this._linkLostNote.keys().next().value);
    console.warn('[BLEInterface] Enlace ' + nx + ' ' + (LOST_TXT[why] || why) + (isNx ? ' · ' + this._linkCtx(nx) : ''));
    try { if (isNx && typeof this._addCut === 'function') this._addCut(nx); } catch (e) {}
    try { if (isNx) btFalla(this, nx, why); } catch (e) {} // M9b: tipificado (APP_CALLA, SIN_RUTA…)
    if (isNx && (why === 'medio_muerto' || why === 'sin_respuesta')) this._dormidoPausa(nx); // Z dormido (CONF d1: solo veredicto nativo)
    // Paso 3: un medio muerto suelto ya no es un síntoma (el nativo lo corta, espera y reintenta él). Lo que se cuenta al
    // desarrollador es el CONGELADO (tres en 10 min: `_linkFrozen`), y es informativo: la máquina hizo lo que debía.
    void isNx;
  },

  /** 02-12 (dueño: carta blanca con diagnósticos): con qué se cortó. Versión del otro (o desconocida), si se le oye por internet
   *  ahora mismo, y MTU/papel del enlace. PORQUÉ: el «congelado ×21» del Motorola no decía si el otro tenía versión vieja. */
  _linkCtx(nx) {
    var p = [], bd = '';
    try { bd = diagPeerBuild(nx); } catch (e) {}
    p.push('su versión ' + (bd || 'desconocida')); // i18n-ok: registro
    try { var np = this.net && this.net.peers && this.net.peers.get(nx); p.push(np && np.up ? 'por internet se le oye' + (np.lastRx ? ' (hace ' + Math.round((Date.now() - np.lastRx) / 1000) + ' s)' : '') : 'por internet no se le oye'); } catch (e) {} // i18n-ok: registro
    try { var v = this._linkView && this._linkView.get(nx); if (v) { if (v.mtu) p.push('MTU ' + v.mtu); if (v.role) p.push('papel ' + v.role); if (typeof v.rssi === 'number' && v.rssi) p.push('señal ' + v.rssi + ' dBm'); } } catch (e) {}
    try { var es = this.calidad && typeof this.calidad.estDe === 'function' ? this.calidad.estDe(nx) : null; if (es) p.push('él: ' + estTxt(es)); } catch (e) {} // P1 // i18n-ok: registro
    return p.join(', ');
  },

  /** El nativo dejó a ese contacto CONGELADO (su radio acepta y su proceso no contesta, repetido): una vez por racha, una línea
   *  discreta en su chat (P3 = A: sin marca ni ajuste) y el síntoma informativo «congelado» para el diagnóstico. */
  _linkFrozen(nx, s, alAbrir) {
    var until = Number(s.frozenUntil) || 0;
    if (!until) { if (this._linkFrozenSeen.delete(nx)) _safeDispatchEvent('nexo:ble:frozen', { nexoId: nx, until: 0, text: '' }); return; } // salió del congelado: fuera la línea
    if (this._linkFrozenSeen.has(nx)) { this._linkFrozenSeen.set(nx, until); return; } // la misma racha (aunque se alargue): ya se dijo
    this._linkFrozenSeen.set(nx, until);
    if (this._linkFrozenSeen.size > 300) this._linkFrozenSeen.delete(this._linkFrozenSeen.keys().next().value);
    if (!/^nx[0-9a-z]{8}$/.test(nx) || !_isBLEContact(nx)) return;
    console.warn('[BLEInterface] Bluetooth de ' + nx + ' congelado (' + (s.why || '?') + ', ' + (s.fails || 0) + ' fallos seguidos): no se le llama hasta ' + new Date(until).toLocaleTimeString() + ' salvo que dé señales de vida o se le abra a mano'); // i18n-ok: registro
    // 02-12: si no se sabe su versión, casi siempre es una vieja que no contesta la prueba de vida (Zhelowsky, 21 avisos en un día):
    // se apunta aparte y NO manda diagnóstico; con versión conocida sí (si es más vieja que la mía, autodiag ya lo frena).
    var bdF = ''; try { bdF = diagPeerBuild(nx); } catch (e) {}
    console.warn('[BLEInterface] Congelado de ' + nx + ': ' + this._linkCtx(nx) + (bdF ? '' : ' → sin versión conocida: se apunta, no se manda diagnóstico')); // i18n-ok: registro
    // F-193: con quién y por qué, para el resumen del día. «medio_muerto» junta dos causas: no contestó la prueba de vida (el nativo lo acaba de dejar
    // escrito) o conectó y no terminó (de eso no deja motivo). Lo que ya venía congelado al abrir la app se dice aparte: puede ser la misma racha
    var np = this.net && this.net.peers && this.net.peers.get(nx), prueba = /^(medio_muerto|sin_respuesta)$/.test(s.lostWhy || '') && Math.abs(Date.now() - (Number(s.lostAt) || 0)) < 15000;
    _safeDispatchEvent('nexo:diag:congelado', { nexoId: nx, why: alAbrir ? 'antes' : s.why === 'medio_muerto' ? (prueba ? 'prueba' : 'a_medias') : String(s.why || ''), build: bdF, oido: !!(np && np.up) });
    if (bdF) _safeDispatchEvent('nexo:diag:symptom', { kind: 'congelado', info: String(nx) + ' ' + (s.why || '') });
    _safeDispatchEvent('nexo:ble:frozen', { nexoId: nx, until: until, text: t('bt_frozen_note', 'Su Bluetooth no responde ahora. Se vuelve a intentar más tarde; tus mensajes siguen por otro camino o esperan.') });
  },

  _linkGain(e, nx, seeded) {
    var self = this, mac = e.mac, now = Date.now();
    if (self._cameraBlePaused) return;
    // «vida» de ESTE enlace (papel + dirección + desde cuándo está listo): lo de «una vez por enlace» se hace una vez por vida
    var fresh = self._linkEpoch.get(e.link) !== e.since;
    var st = self._deviceStates.get(mac);
    var deviceId = self._linkRawId(mac);
    var contact = _getContactByDeviceId(deviceId);
    // S4: el nombre que da el nativo vale solo si esa dirección lo probó o si no hay clave con qué probarlo (primer contacto)
    var peer = self._macToNexoId.get(mac) || (contact ? _normId(contact.nexoId || contact.deviceUUID) : null) || (/^nx/.test(nx) && (e.proven || !self._contactKey(nx)) ? nx : null);
    // paso 2: no probó ser ese contacto → para la app es un enlace sin dueño (aunque la libreta guarde esa dirección como suya)
    var idFail = self._linkIdFail.get(mac);
    if (idFail && peer && _normId(peer) === idFail) { peer = null; contact = null; }
    // velocidad V6 (14-12, rev/74bf799): la entrada de connectedDevices se crea al conectar (ble_native_events.js:140) con el dueño de ESE
    // momento (null si aún no era contacto: «Agregar» de cerca) y nadie la ponía al día cuando el enlace pasaba a ser de alguien sin dejar
    // de estar listo (el return de abajo). Un solo sitio: el dueño de la entrada = el de este enlace (null si no probó ser suyo).
    var cd0 = self.connectedDevices.get(deviceId);
    if (cd0 && (peer || idFail) && _normId(cd0.deviceUUID || '') !== _normId(peer || '')) {
      cd0.deviceUUID = peer || null; if (!cd0.name && contact && contact.name) cd0.name = contact.name;
    }
    // la dirección ya está lista (por este enlace o por el del otro papel): solo se apunta la vida y el MTU…
    if (_isReady(st)) {
      self._linkEpoch.set(e.link, e.since); self._linkMtuSet(mac, e.mtu);
      // …salvo que el enlace haya cambiado de DUEÑO sin que la app llegara a verlo «no listo» (paso 2: un enlace sin identificar que
      // pasa a ser de un contacto y se verifica en menos de lo que tarda el repaso): a ese contacto aún no se le saludó ni se le
      // mandó lo pendiente
      var owner = self._linkOwner.get(mac);
      if (!(fresh && peer && owner !== undefined && owner !== _normId(peer))) return;
    }
    // el mismo enlace de antes, que la app acaba de mandar cortar: el corte está en camino, no se resucita
    if (!fresh && now - (self._linkCutAt.get(mac) || 0) < OWN_CUT_MS) return;
    self._linkCutAt.delete(mac);
    self._linkOwner.set(mac, peer ? _normId(peer) : '');
    if (self._linkOwner.size > 300) self._linkOwner.delete(self._linkOwner.keys().next().value);
    if (peer && !self._macToNexoId.get(mac)) self._pairSet(mac, peer, true); // S4: par + tope 300
    if (!self.connectedDevices.has(deviceId)) self.connectedDevices.set(deviceId, { id: deviceId, name: (contact && contact.name) || '', direction: e.role === 'server' ? 'incoming' : 'outgoing', role: e.role, servicesReady: true, deviceUUID: peer });
    self._linkMtuSet(mac, e.mtu);
    self._setDeviceState(deviceId, BLE_STATES.READY_TO_CHAT, { role: e.role, notificationsEnabled: true, deviceUUID: peer, seeded: seeded || undefined });
    if (!fresh) return; // la misma vida del enlace (p. ej. cayó el otro papel de esa dirección): ya se saludó
    self._linkEpoch.set(e.link, e.since);
    if (self.relay && self.relay.transient) passListo(self.relay, deviceId); // F-164
    // (3330: un enlace heredado ya no queda «sin comprobar»: el nativo lo ha seguido vigilando mientras la app no miraba)
    if (seeded) console.log('[BLEInterface] Conexión existente recuperada al arrancar:', deviceId, peer || '(sin id)', '(' + e.role + ')');
    try { self._resolveReadyToChat(deviceId); } catch (e1) {}
    try { self._processPendingMessages(deviceId); } catch (e2) {}
    if (peer) {
      self._notifyPeerReady(deviceId, peer);
      if (typeof self._knownHere === 'function' && !self._knownHere(deviceId)) self._linkReadyUnknown(deviceId); // 12-12: un ex-contacto
      setTimeout(function() { try { self._linkGreetSync(deviceId, peer); } catch (e3) {} }, seeded ? 0 : 300);
      setTimeout(function() { try { self._avisar(peer, 'vista_enlace'); } catch (e4) {} }, seeded ? 0 : 500);
    } else if (seeded && typeof self._askWhoIs === 'function') self._askWhoIs(deviceId); // 3263: heredado sin saber de quién es
    else if (typeof self._linkReadyUnknown === 'function') self._linkReadyUnknown(deviceId); // 3012: «Agregar»: preguntar quién es YA
  },

  _linkMtuSet(mac, mtu) {
    if (!(mtu >= 23)) return;
    if (typeof this._noteMtu === 'function') this._noteMtu(mac, mtu); else this._mtuByDevice.set(mac, mtu);
  },

  /** Repaso contra la foto: lo que la app da por listo y la foto ya no. `full` (tras pedir la foto entera): también lo que la app
   *  tenía a medias y el nativo ya no tiene. */
  _linkReconcile(full) {
    var self = this, macs = self._linkMacs(), gone = [];
    self._deviceStates.forEach(function(st, key) {
      if (!_isBtKey(key) || !st || st.state === BLE_STATES.DISCONNECTED) return;
      var e = macs.get(key);
      if (_isReady(st)) { if (!e || e.state !== 'LISTO') gone.push([key, e, true]); }
      else if (full && !e && st.state !== BLE_STATES.ERROR) gone.push([key, null, false]);
    });
    gone.forEach(function(g) {
      var mac = g[0], e = g[1], wasReady = g[2], deviceId = self._linkRawId(mac);
      if (e) { self._setDeviceState(deviceId, BLE_STATES.CONNECTING, { role: e.role }); return; } // sigue conectado pero ya no listo (apagó su suscripción, o vuelve a verificarse)
      if (wasReady) {
        // paso 2: si lo cortó el nativo por medio muerto, es un corte nuestro (baseCut) y se reintenta como antes el «zombi»
        var nxG = _normId(self._macToNexoId.get(mac) || '') || ('a:' + mac), note = self._linkLostNote.get(nxG);
        var why = note && Date.now() - note.t < LOST_NOTE_MS ? note.why : '';
        console.log('[BLEInterface] Enlace ' + mac.slice(-4) + ': el nativo ya no lo tiene' + (why ? ' (' + why + ')' : ''));
        if (why === 'medio_muerto') baseCut(self, deviceId);
        self._onNativeDisconnected({ deviceId: deviceId, reason: why || 'vista' });
        // (paso 3: aquí la app reintentaba la conexión; ahora reconecta el nativo, con su memoria de fallos)
        // 3239: si a ese contacto le queda OTRO enlace listo (el nativo cortó el repetido), lo que iba por el cortado sigue por él
        var kp = /^nx[0-9a-z]{8}$/.test(nxG) ? self._bleReadyFor(nxG) : null;
        if (kp && _normMac(kp) !== mac) self._linkMoveOutgoing(mac, kp);
        // escalón 3 (reconecta S4): el enlace se perdió SIN que esta app lo viera (dormía o estaba congelada) y no queda otro: el
        // otro puede tenernos por «congelado» con algo pendiente y sin llamar hasta ver señales de vida, y nosotros sin pendientes no
        // buscaríamos nunca. UNA vuelta de escaneo (no un calendario): si está cerca se le llama y sale del congelado; si no, nada más.
        else if (!kp && !why && /^nx[0-9a-z]{8}$/.test(nxG) && typeof self._calStart === 'function') self._calStart(nxG, 'dormido');
      }
      else { self.connectedDevices.delete(deviceId); self._setDeviceState(deviceId, BLE_STATES.DISCONNECTED); }
    });
    // vidas de enlaces que ya no existen o ya no están listos: fuera (el siguiente a esa dirección es una vida nueva)
    var live = {};
    self._linkView.forEach(function(s) { parseLinks(s.all).forEach(function(e) { if (e.state === 'LISTO') live[e.link] = 1; }); });
    self._linkEpoch.forEach(function(v, link) { if (!live[link]) self._linkEpoch.delete(link); });
  },

  // 3239 (diagnóstico del dueño 18-11 11:43: tras cerrarse un enlace repetido, el texto largo siguió escribiéndole 9 s al cerrado):
  // los envíos en curso (flujos por trozos y textos esperando su confirmación) de un enlace que ya no está pasan al que queda.
  _linkMoveOutgoing(fromKey, toKey) {
    var ack = this.ackSystem;
    if (!ack || !toKey || _normMac(toKey) === _normMac(fromKey)) return 0;
    var from = _normMac(fromKey), n = 0;
    try {
      if (ack.outgoingStreams) ack.outgoingStreams.forEach(function(st) {
        if (st && !st.aborted && st.deviceId && _normMac(st.deviceId) === from && typeof st.useLink === 'function') { st.useLink(toKey, 'enlace_cerrado'); n++; }
      });
      if (ack.pendingAcks) ack.pendingAcks.forEach(function(en) {
        if (en && en.deviceId && !en.raw && _normMac(en.deviceId) === from) { en.deviceId = toKey; n++; }
      });
    } catch (e) {}
    if (n) console.log('[BLEInterface] ' + n + ' envío(s) en curso pasan del enlace cerrado ' + fromKey + ' al que se queda ' + toKey);
    return n;
  },

  /** La foto entera (al arrancar y al volver a la app): sustituye a «recuperar conexiones» y a la limpieza de estados viejos. */
  _linkSnapshotLoad(otra) {
    var self = this;
    if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'getLinkSnapshot')) return Promise.resolve(false);
    return _safeNativeCall(self.nativePlugin, 'getLinkSnapshot', { my: _normId(self.localNexoId || '') || '' }).then(function(res) {
      var list = (res && res.contacts) || [];
      self._linkView.clear(); self._fotoAt = Date.now(); // F-87: desde aquí lo que se sabe del Bluetooth es de ahora (aro_camino.js)
      list.forEach(function(s) { self._onContactLink(s, true); });
      passAbre(self.relay);
      self._linkWantsSend(true); // paso 3: al arrancar y al volver, la lista entera otra vez (el proceso nativo puede ser nuevo)
      self._linkReconcile(true);
      // (3330: ya no hay enlaces «sin comprobar» al volver: el nativo no dejó de vigilarlos, y al pedir la foto repasa ya los callados)
      // 3332 (diagnóstico S24 24-11 17:23): con la foto ya entera, las conexiones de paso que resultan ser de un contacto con otro
      // enlace listo se cierran (nunca la última). Se repasan TODOS los listos, también los que la app ya tenía por listos.
      if (self.relay && typeof self.relay.identify === 'function') self._linkMacs().forEach(function(e, mac) {
        var nx = self._macToNexoId.get(mac);
        if (e.state === 'LISTO' && nx) { try { self.relay.identify(self._linkRawId(mac), nx); } catch (e6) {} }
      });
      return true;
    }).catch(function() { if (!otra) setTimeout(function() { self._linkSnapshotLoad(true); }, 1000); return false; }); // F-87: sin foto no se sabe el Bluetooth de ahora: una vez más
  },

  // ── paso 3: la entrada ÚNICA para pedir enlaces (declarativa) ──────────────────────────────────────────────────────────────

  // ¿Ese contacto tiene algo esperando salir? (lo que ya se sabe sin leer historiales)
  // 3284 (multitud.js --b-dormido): cuenta la bandeja, el calendario de toques y lo que se mandó en esta sesión y sigue sin confirmar
  // (_msgDest + ackSystem.isDone: en memoria, sin leer historiales; se rehace como mucho cada 2 s).
  _linkPendNow() {
    var self = this, now = Date.now();
    if (self._lpSet && now - (self._lpAt || 0) < 2000) return self._lpSet;
    var set = new Set(), ack = self.ackSystem, first = self._lpFirst || (self._lpFirst = new Map());
    try {
      if (self._msgDest && ack && typeof ack.isDone === 'function') {
        self._msgDest.forEach(function(nx, id) {
          if (ack.isDone(id)) { first.delete(id); return; }
          var t0 = first.get(id);
          if (!t0) { t0 = now; first.set(id, t0); }
          if (now - t0 < LINK_PEND_MAX_MS) set.add(_normId(nx));
        });
        if (first.size > 2500) Array.from(first.keys()).forEach(function(k) { if (!self._msgDest.has(k)) first.delete(k); });
      }
    } catch (e) {}
    self._lpSet = set; self._lpAt = now;
    return set;
  },
  _linkPending(nx) {
    if (!nx) return false;
    if (this._outboxNx && this._outboxNx.has(nx)) return true;
    if (this._pendingWake && this._pendingWake.has(nx)) return true;
    return this._linkPendNow().has(nx);
  },

  /** Un deseo tal como cruza al nativo: a quién, con cuánta prisa y por qué; `manual` = cuándo lo pidió el usuario a mano (Agregar,
   *  abrir su chat): el nativo se salta su espera UNA vez por gesto; `alive` = cuándo se le oyó por otro camino (saca del congelado). */
  _linkWantOf(nx, prio, why) {
    return { nx: nx, prio: prio, why: why, manual: this._linkManualAt.get(nx) || 0, alive: this._linkAliveAt.get(nx) || 0 };
  },
  /** Una conexión de paso: `carga` = hay algo esperando que ese equipo podría llevar (con la app detrás, sin eso el nativo no le llama);
   *  `eq` = quién es, para que su espera por fallos siga aunque cambie de dirección (su NEXO ID si se sabe; si no, su código); `alive` = cuándo volvió a oírse, si se había ido (acorta su espera una vez). */
  _linkPassOf(mac, carga) {
    var a = this.relay && this.relay.anon && this.relay.anon.get(mac), w = this._linkWantOf('a:' + mac, LINK_PRIO.PASO, this._linkPassYa && this._linkPassYa.has(mac) ? 'agregar' : 'paso');
    w.alive = passVolvio(this.relay, mac, a && a.tok); w.carga = carga; w.eq = String((this._macToNexoId && this._macToNexoId.get(mac)) || (a && a.tok) || '');
    return w;
  },
  /** ¿Hay algo que un puente podría llevar o traer? Lo mío o lo de otros esperando, sin internet propio, o Fénix preguntando. */
  _pasoCarga() {
    var rel = this.relay, gw = this.net && this.net.gw, fx = this.fenix && this.fenix.recovery;
    if ((rel && rel.queue && rel.queue.length) || (this._outboxNx && this._outboxNx.size) || (this._pendingWake && this._pendingWake.size) || this._linkPendNow().size) return true;
    if (fx && !fx.done) return true;
    try { return !!gw && typeof gw._realOpen === 'function' && !gw._realOpen(); } catch (e) { return true; }
  },

  /** La lista ENTERA de a quién quiere la app enlazado por Bluetooth ahora. */
  _linkWants() {
    var self = this, out = [], seen = {}, now = Date.now();
    if (self._cameraBlePaused || self.isDummyMode) return out; // con la cámara abierta no se quiere a nadie por Bluetooth (ble_camera_pause.js)
    var active = _normId(self._activeChatDeviceId || '');
    var callNx = (self.calls && self.calls.call) ? _normId(self.calls.call.peer || self.calls.call.nx || '') : '';
    var contacts = [];
    try { contacts = self.getBLEContacts() || []; } catch (e) {}
    contacts.forEach(function(c) {
      var nx = _normId(c && (c.nexoId || c.deviceUUID));
      if (!/^nx[0-9a-z]{8}$/.test(nx) || seen[nx]) return;
      seen[nx] = 1;
      var dev = null, busy = nx === callNx;
      if (!busy) { try { dev = self._bleReadyFor(nx); busy = !!dev && !!self._hasActiveFileTransfer(dev); } catch (e1) {} }
      var pending = !busy && self._linkPending(nx);
      // P3 (03-12): él está lleno (6 enlaces) y no tiene uno conmigo: con internet entre los dos no se le pide otro (lo haría soltar a
      // alguien); sin internet, sí. Lo pedido a mano o lo ocupado no se toca.
      if (!busy && !dev && !self._linkManualAt.get(nx)) {
        try {
          var cal = self.calidad, su = cal && typeof cal.estDe === 'function' ? cal.estDe(nx) : null;
          var pres = !!(self.net && typeof self.net.elPrestado === 'function' && self.net.elPrestado(nx)); // 🔴 3: su internet es doble salto
          if (su && !reglaP3(null, su, { netOk: !!(self.net && (typeof self._netLlego === 'function' ? self._netLlego(nx) : self.net.canReach(nx))), enlace: false, elPrestado: pres }).pedirBt) {
            if (!self._p3Lleno || !self._p3Lleno[nx]) { (self._p3Lleno = self._p3Lleno || {})[nx] = 1; console.log('[CALIDAD] ' + nx + ' está lleno (' + su.l + ' enlaces BT) y hay internet: no le pido enlace Bluetooth nuevo'); }
            return;
          }
          if (self._p3Lleno) delete self._p3Lleno[nx];
        } catch (eP3) {}
      }
      if (busy) out.push(self._linkWantOf(nx, LINK_PRIO.OCUPADO, 'ocupado'));
      else if (pending) out.push(self._linkWantOf(nx, LINK_PRIO.PENDIENTE, 'pendientes'));
      else if (self._linkPrepUntil && (self._linkPrepUntil.get(nx) || 0) > now) out.push(self._linkWantOf(nx, LINK_PRIO.PENDIENTE, 'preparar'));
      else if (nx === active) out.push(self._linkWantOf(nx, LINK_PRIO.CHAT, 'chat'));
      else out.push(self._linkWantOf(nx, LINK_PRIO.CERCA, 'cerca'));
    });
    // deseos sueltos con plazo: a quien aún no es contacto (una solicitud de «Agregar»)
    self._linkExtra.forEach(function(e, nx) {
      if (e.until <= now) { self._linkExtra.delete(nx); return; }
      if (!seen[nx]) { seen[nx] = 1; out.push(self._linkWantOf(nx, e.prio, e.why)); }
    });
    // conexiones de paso que pide el puente (Jump, «quién es»): por dirección
    // (3024: el puente decide cada cuánto reintenta un NEXO que no conecta —1, 2, 4… min—; cada petición suya vale UN intento del
    // nativo: pasado el rato sin enlace, el deseo se retira y no hay reintentos por la memoria del nativo)
    var macs = self._linkMacs();
    // 24-12 (borradocerca.js, inestable desde antes): el nativo llama de una en una (12 s) y primero a quien más lleva esperando, y la petición dura
    // 10 s: con un teléfono que cambia de dirección, las que ya no se ven dejaban caducar la suya de ahora (y a esa, 30 s de espera). Mientras
    // haya pedida una que se sigue viendo, la que lleva rato sin verse no va delante; se le vuelve a probar en otra ronda.
    var vista = function(mac) { var a = self.relay && self.relay.anon && self.relay.anon.get(mac); return a ? a.ts || 0 : 0; }, ult = 0;
    self._linkPass.forEach(function(since, mac) { if (!macs.has(mac) && now - since <= PASS_WANT_MS) ult = Math.max(ult, vista(mac)); });
    var carga = self._linkPass.size > 0 && self._pasoCarga();
    self._linkPass.forEach(function(since, mac) {
      // 30-11 (passfar.js en la batería del paso 3): un intento que sigue CONECTANDO no es un enlace: antes contaba, el deseo no se
      // retiraba nunca y el nativo volvía a llamar al instante tras cada intento fallido (3 llamadas seguidas a quien no conecta)
      var e = macs.get(mac);
      if (now - since > PASS_WANT_MS && (!e || e.state === 'CONECTANDO')) { self._linkPass.delete(mac); return; }
      if (!e && vista(mac) && ult - vista(mac) > PASS_SIN_VER_MS) return;
      out.push(self._linkPassOf(mac, carga));
    });
    return out;
  },

  /** Algo cambió (un chat abierto, un mensaje esperando, una transferencia…): la lista sale poco después, una sola vez. */
  _linkWantsSoon(ms) {
    var self = this;
    if (self._linkWantsT) { if (ms !== 0) return; clearTimeout(self._linkWantsT); }
    self._linkWantsT = setTimeout(function() { self._linkWantsT = null; self._linkWantsSend(false); }, ms === 0 ? 0 : (ms || WANT_GROUP_MS));
  },
  _linkWantsSend(force) {
    var self = this;
    if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'setLinkWants')) return;
    var list = self._linkWants(), until = Number(self._visibleUntil) || 0, now = Date.now();
    var sig = JSON.stringify(list) + '|' + (until > now ? until : 0);
    if (!force && sig === self._linkWantsSig && now - (self._linkWantsAt || 0) < WANT_REFRESH_MS) return;
    self._linkWantsSig = sig; self._linkWantsAt = now;
    _safeNativeCall(self.nativePlugin, 'setLinkWants', { wants: list, addOpenUntil: until }).catch(function() {});
  },
  /** Repaso (vigilante de la app): si algo cambió sin que nadie avisara, o toca repetirla. */
  _linkWantsTick() { if (!this._linkWantsT) this._linkWantsSend(false); },

  /**
   * Quiero enlace con ese contacto. Es lo que queda de «conectar»: NO llama a nadie; apunta el deseo (y el gesto, si fue a mano) y
   * el nativo llama si está cerca, respetando sus esperas y su tope. opts: { manual, why }.
   */
  _wantLink(nexoId, opts) {
    var nx = _normId(nexoId || ''), o = opts || {};
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    if (o.manual) { this._linkManualAt.set(nx, Date.now()); if (this._linkManualAt.size > 300) this._linkManualAt.delete(this._linkManualAt.keys().next().value); }
    if (!_isBLEContact(nx)) this._linkExtra.set(nx, { prio: LINK_PRIO.PENDIENTE, why: o.why || 'solicitud', until: Date.now() + WANT_EXTRA_MS });
    this._linkWantsSoon(o.manual ? 0 : WANT_GROUP_MS);
  },
  /** E3 del cambio de caminos (calidad_live.js `preparar`): otro camino con él va flojo → el Bluetooth se prepara con la prisa de
   *  «pendientes» durante `ms` (el nativo llama si está cerca, con sus esperas y su tope), para que el cambio en malo sea inmediato. */
  _linkPrepare(nexoId, ms) {
    var nx = _normId(nexoId || '');
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    this._linkPrepUntil = this._linkPrepUntil || new Map();
    this._linkPrepUntil.set(nx, Date.now() + (ms || 60000));
    if (this._linkPrepUntil.size > 100) this._linkPrepUntil.delete(this._linkPrepUntil.keys().next().value);
    this._linkWantsSoon(0);
  },
  /** El puente pide (o deja de pedir) una conexión de paso con esa dirección. `ya`: la pide «Agregar» (a la vista, sin esperas). */
  _linkPassWant(deviceId, ya) {
    var mac = _normMac(deviceId);
    if (!/^[0-9a-f]{12}$/.test(mac)) return;
    var self = this, nuevo = !this._linkPass.has(mac) || !this._linkMacs().has(mac), yas = this._linkPassYa = this._linkPassYa || new Set();
    if (ya) { if (yas.size > 100) yas.clear(); yas.add(mac); } else if (!this._linkPass.has(mac)) yas.delete(mac);
    if (!nuevo) return;
    this._linkPass.set(mac, Date.now());
    this._linkPassAt.delete(mac); if (this._linkPassAt.size > 100) this._linkPassAt.delete(this._linkPassAt.keys().next().value);
    this._linkWantsSoon(0);
    setTimeout(function() { try { self._linkWantsSoon(0); } catch (e) {} }, PASS_WANT_MS + 100); // si no enlazó, el deseo se retira a su hora
  },
  /** F-31: ¿llegó el nativo a marcar esa dirección desde `desde`? (pedirla no es intentarlo: puede no haber hueco u otro con más prisa) */
  linkPassMarcado(deviceId, desde) {
    var at = this._linkPassAt.get(_normMac(deviceId));
    return !!at && at >= desde;
  },
  /** F-31: ¿sigue el nativo con esa dirección (marcando o enlazada)? */
  linkPassVivo(deviceId) { return this._linkMacs().has(_normMac(deviceId)); },
  _linkPassDrop(deviceId, why) {
    var mac = _normMac(deviceId);
    if (!/^[0-9a-f]{12}$/.test(mac)) return;
    var had = this._linkPass.delete(mac);
    // se suelta solo si para el nativo sigue siendo una conexión sin dueño: si resultó ser de un contacto, es SU enlace y lo
    // llevan las reglas de siempre (un enlace por contacto, tope)
    this.dropLink('a:' + mac, why || 'sin_uso');
    if (had) this._linkWantsSoon();
  },
  /** Soltar a un contacto («nx…») o una conexión sin dueño («a:<dirección>»): el nativo corta sus dos papeles; no es un fallo. */
  dropLink(nx, why) {
    if (!nx || !this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'dropLink')) return;
    _safeNativeCall(this.nativePlugin, 'dropLink', { nx: String(nx), why: String(why || '') }).catch(function() {});
  },
  /** Soltar lo que haya por esa DIRECCIÓN: de su contacto si la app sabe de quién es; si no, la conexión sin dueño. */
  _dropLinkMac(deviceId, why) {
    var mac = _normMac(deviceId), nx = _normId(this._macToNexoId.get(mac) || '');
    this.dropLink(/^nx[0-9a-z]{8}$/.test(nx) ? nx : 'a:' + mac, why);
    if (/^nx[0-9a-z]{8}$/.test(nx)) this.dropLink('a:' + mac, why); // por si el nativo aún no sabe de quién es
  },
  /** El escaneo reconoció a ese contacto en esa dirección: el nativo lo apunta como visto (cerca) y, si se le quiere, lo llama. */
  _linkSeenTell(deviceId, nx, rssi, coded) {
    if (!this.nativePlugin || !_hasNativeMethod(this.nativePlugin, 'linkSeen')) return;
    var mac = _normMac(deviceId), id = _normId(nx), now = Date.now();
    if (!/^[0-9a-f]{12}$/.test(mac) || !/^nx[0-9a-z]{8}$/.test(id)) return;
    if (now - (this._linkSeenAt.get(mac) || 0) < SEEN_TELL_MS) return;
    this._linkSeenAt.set(mac, now);
    if (this._linkSeenAt.size > 400) this._linkSeenAt.delete(this._linkSeenAt.keys().next().value);
    _safeNativeCall(this.nativePlugin, 'linkSeen', { deviceId: mac, nx: id, rssi: Number(rssi) || 0, coded: !!coded }).catch(function() {});
  },
  /** Se oyó a ese contacto por OTRO camino (internet, Wi-Fi): evidencia de vida. Si su Bluetooth estaba congelado, sale. */
  _linkAlive(nexoId) {
    var nx = _normId(nexoId || ''), s = this._linkView.get(nx), now = Date.now();
    if (!s || s.state !== 'CONGELADO') return;
    if (now - (this._linkAliveAt.get(nx) || 0) < ALIVE_TELL_MS) return;
    this._linkAliveAt.set(nx, now);
    if (this._linkAliveAt.size > 300) this._linkAliveAt.delete(this._linkAliveAt.keys().next().value);
    this._linkWantsSoon();
  },

  // ── lectura (§5.6): lo que el enrutado y el diagnóstico pueden preguntar por contacto ──
  linkSnap(nx) { return this._linkView.get(_normId(nx)) || null; },
  /** De qué contacto es esa dirección según la foto del nativo ('' si para él no es de nadie). */
  _linkMacOwner(deviceId) {
    var mac = _normMac(deviceId), out = '';
    if (!/^[0-9a-f]{12}$/.test(mac)) return '';
    this._linkView.forEach(function(s, nx) { if (!out && /^nx[0-9a-z]{8}$/.test(nx) && parseLinks(s.all).some(function(e) { return e.mac === mac; })) out = nx; });
    return out;
  },
  /** ¿Está cerca por Bluetooth? Con enlace (o intento) en marcha, o visto al escanear hace < 2 min (3084). */
  btNear(nx) {
    var s = this.linkSnap(nx);
    if (s && s.state !== 'SIN_ENLACE' && s.state !== 'EN_PAUSA' && s.state !== 'CONGELADO') return true;
    return !!(this.relay && typeof this.relay._seenRecently === 'function' && this.relay._seenRecently(_normId(nx), 120000));
  },
  /** ¿Bluetooth en espera con ese contacto? ms que faltan (0 = no): el nativo no le llama por un fallo reciente o por estar congelado. */
  btPaused(nx) { var s = this.linkSnap(nx), u = s ? Math.max(Number(s.pausedUntil) || 0, Number(s.frozenUntil) || 0) : 0; return u > Date.now() ? u - Date.now() : 0; },
  btFrozen(nx) { var s = this.linkSnap(nx); return !!(s && s.state === 'CONGELADO' && (Number(s.frozenUntil) || 0) > Date.now()); },
  /** ¿El nativo sabe que la app quiere a ese contacto? (−1 = no) */
  btWant(nx) { var s = this.linkSnap(nx); return s && typeof s.want === 'number' ? s.want : -1; },
  /** ¿La app del otro está despierta? true / false con enlace listo (lo dijo su última respuesta a la prueba de vida); null si no hay
   *  enlace listo. Un enlace listo con la app dormida NO se corta: lo que llega lo guarda y confirma su nativo. */
  btAwake(nx) { var s = this.linkSnap(nx); return s && s.state === 'LISTO' && s.awakeAt ? !!s.awake : null; },
  /** Ida y vuelta (ms) que midió el nativo en cada enlace listo: para las medidas de rendimiento. */
  linkRtts() { var out = []; this._linkView.forEach(function(s) { if (s && s.state === 'LISTO' && typeof s.rttMs === 'number' && s.rttMs >= 0) out.push(s.rttMs); }); return out; },
};
