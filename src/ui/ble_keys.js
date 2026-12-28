/**
 * NEXO — Claves y seguridad (métodos de BLEInterface sacados de ble_interface.js en la ronda 2752, sin cambios):
 * intercambio de claves (kx), clave de cada contacto y cambio de clave (retener/aceptar/rechazar), remitente sellado
 * para Jump, poscuántico, Fénix y verificación.
 */
import { idxDe, rxClave } from '../core/id_autor.js';
import { avifMd } from './avif.js'; // M2 (paquete multimedia): md en el kx
import { copiaResetMark } from '../fenix/copia_cuenta.js';
import { nfPone } from './sello_nombre.js';
import { spSello } from './sello_oculto.js'; // F-251
import { e2eMyPublicKey, e2eOpenAnon, e2eSealAnon, initE2E, e2eSign } from '../vault/e2e_crypto.js';
import { e2eAllowsE1 } from '../vault/e2e_proto.js';
import { ratchetForget, ratchetMyBundle, ratchetMyPqId, ratchetNotePeerBundle, ratchetPeerPqId, ratchetResetPeer } from '../vault/e2e_ratchet.js';
import { feNoteOldKey } from '../fenix/fenix_entorno.js';
import { esperaKx } from '../core/ruta/calendario.js';
import { bandaDe } from '../core/ruta/diag_v2.js'; // F-252
import { nexoIdMatchesPk } from './ble_helpers.js'; // seguridad 07-12: ¿su NEXO ID sale de su clave?
import { BLE_STATES, _getBLEContacts, _normId, _normMac, _safeDispatchEvent, _saveBLEContacts, _vNx, _vaultLoadMessages } from './ble_helpers.js'; import { hayNet } from '../net/net_oida.js';
import { rxTandaPunto, rxTandaEspera, rxTandaListo } from './rx_disco.js'; import { retCallado, retGuarda, retSueltos, retSuelto, retYaEsta } from './rx_retenidos.js'; // F-73, F-73b
import { diagNotePeerBuild } from './diag_state.js'; // 02-12: su build también por el saludo de internet // bloquear contacto (24-11)
// P6c: espera del pedido de clave (kx) por contacto: 5 s → 5 min (APROBACIONES 13-12 10:38)


var KX_SKEW_MS = 10 * 60 * 1000; // seguridad 07-12: un kx firmado vale como «reciente» ±10 min
// Prueba destructiva 3247 (zona 3): los nonces de kx ya vistos vivían solo en memoria: tras reiniciar la app, un kx firmado grabado hace
// < 10 min se podía repetir como «reciente» (y proponer de nuevo su clave). Ahora se guardan (con caducidad 2 × KX_SKEW_MS).
var KX_NONCE_KEY = 'nexo_kx_nonces';
function _kxNonceLoad() {
  var m = new Map();
  try { var o = JSON.parse(localStorage.getItem(KX_NONCE_KEY) || '{}'), cut = Date.now() - 2 * KX_SKEW_MS; Object.keys(o).forEach(function(k) { if (Number(o[k]) > cut) m.set(k, Number(o[k])); }); } catch (e) {}
  return m;
}
function _kxNonceSave(m) {
  try { var o = {}, cut = Date.now() - 2 * KX_SKEW_MS; m.forEach(function(t, k) { if (t > cut) o[k] = t; else m.delete(k); }); localStorage.setItem(KX_NONCE_KEY, JSON.stringify(o)); } catch (e) {}
}
function _kxSigText(p) { return 'nexo-kx-2|' + _normId(p.from) + '|' + p.pk + '|' + Number(p.ts) + '|' + p.nn; }
// S2 (seguridad 3341, condición 2 de la revisora): la firma de arriba NO cubre las banderas (se quitan de un kx firmado sin romperlo).
// 'c1' (hablo el sobre de control C1, e2e_ctl.js) va con su PROPIA firma 'kf' sobre este texto; una build vieja sigue comprobando 'ks'.
function _kxFlagText(p) { return 'nexo-kx-3|' + _normId(p.from) + '|' + p.pk + '|' + Number(p.ts) + '|' + p.nn + '|c1=' + (p.c1 === 1 ? 1 : 0); }
// SEG-M2: que entiende la pregunta personal (pg), también con firma propia ('kp'): si no, cualquiera cerca lo diría por otro
function _kxPgText(p) { return 'nexo-kx-4|' + _normId(p.from) + '|' + p.pk + '|' + Number(p.ts) + '|' + p.nn + '|pg=1'; }
function _u8b64(u) { var bs = ''; for (var i = 0; i < u.length; i++) bs += String.fromCharCode(u[i]); return btoa(bs); }
function _b64u8(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }

export const BLE_KEY_METHODS = {
  // 3012: lo común de todo kx (quién soy y qué entiendo), sin el paquete de claves del protocolo 2. Lo usan el kx completo,
  // el «ligero» (preguntar/decir quién es al escanear) y la tarjeta que contesta el nativo con la app dormida (_syncKxCard).
  // Requiere el cifrado ya iniciado (initE2E); null si aún no hay clave o NEXO ID.
  _kxPacketBase() {
    var self = this, pk = e2eMyPublicKey();
    if (!pk || !self.localNexoId) return null;
    // j:1 = entiende Jump (rutas): solo a quien lo diga se le mandan 'rt' (una build anterior los
    // mostraría como mensajes de texto)
    var pkt = { v: 1, type: 'kx', from: self.localNexoId, pk: pk, j: 1 };
    pkt.fx = 3; // Fénix: 1 = la cuenta; 2 = también los mensajes (segmentos); 3 = también fotos y archivos (2757)
    pkt.fo = (self.fenix && typeof self.fenix.oprfNivel === 'function') ? self.fenix.oprfNivel() : 1; // seguridad 07-12: 1 = entiende 'fe'/'fr'/'fk' y 'fd' con hasta; 2 = PIN con su Keystore (OPRF)
    pkt.pg = 1; // SEG-M2: entiende la pregunta personal al recuperar una cuenta (fenix_pregunta.js)
    pkt.pv = 1; // D-10: entiende «escribiendo», en línea y última vez (presencia_viva.js)
    pkt.ss = 1; // entiende el remitente sellado (sobres 'sx' por Jump)
    pkt.c1 = 1; // S2: los paquetes de control van en C1 (e2e_ctl.js); firmado aparte en 'kf' (_kxSign)
    pkt.nt = 1; // v6.13.0: internet por relés públicos
    // 3020: la build instalada (solo para el diagnóstico del otro: ver qué versión tiene cada contacto)
    var bd = (typeof window !== 'undefined' && window.NEXO_BUILD) || ''; pkt.bd = /^\d{1,6}$/.test(String(bd)) ? String(bd) : 'dev';
    pkt.bf = 1; // ronda 2753: entiende trozos binarios de archivos por Bluetooth
    pkt.md = avifMd(); // M2 (paquete multimedia): 1 = esta app muestra fotos AVIF (probado en su WebView); sin md o 0 → JPEG
    pkt.ab = 1; // esperas eternas, punto 4: entiende varios acuses en un paquete «acks» (ble_ack _ackBatchFlush)
    if (!(typeof window !== 'undefined' && window.NEXO_RID_V1_ONLY)) pkt.r2 = 1; // seguridad 07-12: código rotativo v2 (ble_rid.js) y metadatos sellados por Jump
    if (self.localDeviceName) pkt.nm = String(self.localDeviceName).substring(0, 40); // ronda 2764: nombre del teléfono (el anuncio no lo trae)
    pkt.bg = 1; // ronda 2756: archivos grandes por Wi-Fi / Wi-Fi Direct (big_file.js)
    if (self.bigFiles && self.bigFiles.l2Ok) pkt.l2 = 1; // ronda 2758: y por Bluetooth L2CAP (Android 10+)
    if (self.bigFiles && self.bigFiles.pipeOk()) pkt.bp = 1; // F13a-2: entiende archivos grandes por tubería (oferta sellada + h al final)
    if (self.l2Fast && self.l2Fast.supported()) pkt.l2p = 1; // 3288: también los archivos medianos por ese canal (l2_fast.js)
    if (self.wifiDirect && self.wifiDirect.supported()) pkt.wd = 1;
    if (pkt.wd && self.wifiDirect.status && self.wifiDirect.status.wifiOn === false) pkt.wo = 1; // 01-12: mi Wi-Fi está apagado (no me ofrezcas Wi-Fi Direct)
    if (self.wifiDirect && self.wifiDirect.status) { var gz = bandaDe(self.wifiDirect.status.apMhz); if (gz) pkt.wb = gz; } // F-252: en qué banda está mi Wi-Fi (2, 5 o 6 GHz), para el diagnóstico
    if (pkt.wd) pkt.wp = 1; // F-140: entiende que le pidan encender el Wi-Fi (wifi_tarjeta.js)
    if (self.caminos) self.caminos.kx(pkt); // B.2.10 (07-12): aw / hs / rf = Wi-Fi Aware, punto de acceso local, Bluetooth clásico (caminos_nuevos.js)
    return pkt;
  },

  // lite (3012): kx «ligero» (~300 letras en vez de ~2300) para preguntar o decir quién es al escanear: sin el paquete de
  // claves del protocolo 2 ni lo poscuántico (eso va en el kx completo, al agregar o al escribirse). lt:1 lo marca; con
  // request lleva además id:1 («solo dime quién eres»: el otro contesta también ligero).
  // 3263 (fase 2: al abrir la app se heredan los enlaces entrantes; fotorenueva.js): un enlace heredado cuya dirección no es la guardada
  // del contacto queda sin identificar. Se le pregunta «quién eres» (kx con rq) y se insiste hasta saberlo: la primera pregunta puede
  // salir antes de que esta app haya cargado su propia identidad (se pierde) o con el otro dormido. Pregunta cada 3 s, hasta ~25 s.
  _askWhoIs(deviceId, n) {
    var self = this, nd = _normMac(deviceId), st = self._getDeviceState(deviceId) || {};
    n = n || 0;
    if (!n) { this._whoIsAt = this._whoIsAt || new Map(); this._whoIsAt.set(nd, Date.now()); if (this._whoIsAt.size > 200) this._whoIsAt.delete(this._whoIsAt.keys().next().value); } // F-120
    if (st.state !== BLE_STATES.READY_TO_CHAT && st.state !== BLE_STATES.NOTIFICATIONS_READY) return;
    var nx = _normId(self._macToNexoId.get(nd) || '');
    if (nx) { // ya contestó: desde aquí es un enlace listo como cualquier otro (aviso a la app, sesión al día y lo pendiente)
      self._notifyPeerReady(deviceId, nx);
      self._linkGreetSync(deviceId, nx);
      self._avisar(nx, 'enlace_listo');
      return;
    }
    if (n % 2 === 0) self._sendKx(deviceId, true, true);
    if (n < 16) setTimeout(function() { self._askWhoIs(deviceId, n + 1); }, 1500);
  },

  // reply (03-12): es la RESPUESTA a un kx suyo (va con rp:1 y el otro no la contesta). PORQUÉ (btcopias.js, MTU 23): cada kx completo se
  // contestaba con el propio si pasaron 15 s desde el último; con el Bluetooth más lento el kx (~2,3 KB) tarda más que eso en ir y volver,
  // así que los dos se lo mandaban en bucle sin fin (~10 s de radio cada uno) y los textos del usuario esperaban detrás ~30 s.
  _sendKx(deviceId, request, force, lite, reply) {
    var self = this;
    if (!deviceId) return;
    var key = _normMac(deviceId) + (request ? ':rq' : '');
    var now = Date.now();
    if (!force && now - ((self._kxSentAt && self._kxSentAt[key]) || 0) < 15000) return;
    self._kxSentAt = self._kxSentAt || {};
    self._kxSentAt[key] = now;
    var peerNx = _normId(self._macToNexoId.get(_normMac(deviceId)) || _vNx(deviceId) || '');
    var rid = {};
    initE2E().then(function() { return typeof self._ridKxFields === 'function' ? self._ridKxFields(peerNx).then(function(o) { rid = o || {}; }) : null; }).then(function() { return lite ? null : ratchetMyBundle(self._pqNeeded(peerNx)).catch(function() { return null; }); }).then(function(b2) {
      var pkt = self._kxPacketBase();
      if (!pkt) return;
      Object.assign(pkt, rid); // seguridad 07-12: mi llave del código rotativo, cifrada, solo a un contacto aceptado (ble_privacy `_ridKxFields`)
      if (typeof self._syncKxCard === 'function') self._syncKxCard(); // 3012: la tarjeta del nativo, al día
      if (lite) { pkt.lt = 1; if (request) pkt.id = 1; }
      else {
        if (b2) pkt.b2 = b2; // paquete de claves del protocolo 2
        if (peerNx) pkt.ph = ratchetPeerPqId(peerNx); // v6.12.0: qué clave poscuántica suya tengo (no hace falta repetirla)
        var rs = Math.max(self.fenix ? self.fenix.resetMark() : 0, copiaResetMark()); // Fénix fase 3 (06-12): también tras recuperar con una copia
        if (rs) pkt.rs = rs;
        var rd = self.fenix && self.fenix.aviso ? self.fenix.aviso.myRd() : ''; // Fénix fase 3: id de este teléfono tras recuperar (para el «No fue él»)
        if (rd) pkt.rd = rd;
      }
      if (request) pkt.rq = 1;
      else if (reply) pkt.rp = 1;
      // Auditoría 23-11 (N-A): «recuperé mi cuenta: sesiones nuevas» (rs) va FIRMADO con mi identidad; sin firma, cualquiera cerca que
      // supiera mi clave pública hacía que mis contactos tiraran sus sesiones conmigo
      // Seguridad 07-12 (punto 1): todo kx va FIRMADO con la identidad (marca de tiempo + nonce): _kxSign
      var rsP = !pkt.rs ? Promise.resolve() : e2eSign(new TextEncoder().encode('NEXO-RS-v1|' + _normId(pkt.from) + '|' + pkt.rs)).then(function(sg) {
        if (sg) pkt.rsg = _u8b64(sg); else delete pkt.rs;
      });
      return rsP.then(function() { return self._kxSign(pkt); }).then(function() {
        return self._sendMessageNative(deviceId, JSON.stringify(pkt), null);
      });
    }).catch(function() {});
  },

  // Seguridad 07-12 (punto 1, aprobado por el dueño): el kx va firmado con la clave de identidad (ECDSA P-256, la misma de las firmas de
  // los grupos) sobre «nexo-kx-2|from|pk|ts|nonce». ts = ahora (se acepta ±10 min), nn = nonce de 12 bytes, ks = la firma. Sin firma, un
  // teléfono cercano mandaba un kx con el NEXO ID de otro y SU clave: se proponía un «cambio de clave». Ahora proponer un cambio exige un
  // kx firmado, reciente y no repetido; uno sin firma (build anterior) solo vale como primera clave (TOFU) y deja el contacto «sin firma»
  // (pkNoSig) hasta que llegue uno firmado. Modifica pkt; resuelve pkt (sin firma si aún no hay identidad).
  _kxSign(pkt) {
    if (!pkt || !pkt.from || !pkt.pk) return Promise.resolve(pkt);
    var nn = new Uint8Array(12);
    try { crypto.getRandomValues(nn); } catch (e) { return Promise.resolve(pkt); }
    pkt.ts = Date.now();
    pkt.nn = _u8b64(nn);
    return e2eSign(new TextEncoder().encode(_kxSigText(pkt))).then(function(sg) {
      if (sg) pkt.ks = _u8b64(sg); else { delete pkt.ts; delete pkt.nn; return pkt; }
      return pkt.pg !== 1 ? null : e2eSign(new TextEncoder().encode(_kxPgText(pkt))).then(function(kp) { if (kp) pkt.kp = _u8b64(kp); }, function() {});
    }).then(function() {
      if (pkt.c1 !== 1 || !pkt.ks) return pkt;
      return e2eSign(new TextEncoder().encode(_kxFlagText(pkt))).then(function(kf) { if (kf) pkt.kf = _u8b64(kf); return pkt; }, function() { return pkt; });
    }, function() { delete pkt.ts; delete pkt.nn; return pkt; });
  },

  // S9 (validador n3): ¿este nonce (de un kx o de un nq) es nuevo? Se guarda (sobrevive a reiniciar) hasta que su ts caduca.
  _nonceNew(key) {
    this._kxNonces = this._kxNonces || _kxNonceLoad();
    if (this._kxNonces.has(key)) return false;
    this._kxNonces.set(key, Date.now());
    _kxNonceSave(this._kxNonces);
    return true;
  },

  // ¿Cómo viene firmado este kx? 'fresh' = firma válida, reciente (±10 min) y su nonce no se había visto (puede proponer un cambio de clave);
  // 'valid' = firma válida pero vieja o repetida (confirma la clave, no cambia nada); 'none' = sin firma (build anterior); 'bad' = firma falsa.
  _kxCheck(p) {
    var self = this;
    if (!p || p.ks == null) return Promise.resolve('none');
    if (typeof p.ks !== 'string' || p.ks.length > 200 || typeof p.nn !== 'string' || p.nn.length > 40 || !(Number(p.ts) > 0) || typeof p.pk !== 'string' || typeof crypto === 'undefined' || !crypto.subtle) return Promise.resolve('bad');
    var sg, pkb;
    try { sg = _b64u8(p.ks); pkb = _b64u8(p.pk); } catch (e) { return Promise.resolve('bad'); }
    return crypto.subtle.importKey('raw', pkb, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function(k) {
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, sg, new TextEncoder().encode(_kxSigText(p)));
    }).then(function(ok) {
      if (!ok) return 'bad';
      var now = Date.now(), ts = Number(p.ts);
      if (Math.abs(now - ts) > KX_SKEW_MS) return 'valid';
      self._kxNonces = self._kxNonces || _kxNonceLoad();
      var nk = _normId(p.from) + '|' + p.nn;
      if (self._kxNonces.has(nk)) return 'valid';
      self._kxNonces.set(nk, now);
      _kxNonceSave(self._kxNonces); // 3247: sobrevive a un reinicio (poda lo caducado al guardar)
      return 'fresh';
    }).catch(function() { return 'bad'; });
  },

  // La clave que trae un kx (directo o, con viaRelay, pedido por otro teléfono): comprueba su firma y decide. Resuelve el estado de la firma.
  _kxKeyStep(p, viaRelay) {
    var self = this;
    if (!p || !p.from || !p.pk) return Promise.resolve('none');
    var nx = _normId(p.from);
    return self._kxCheck(p).then(function(st) {
      if (st === 'bad') { console.warn('[E2E] kx de ' + nx + ' con firma NO válida: ignorado'); return st; }
      var known = self._contactKey(nx);
      // Prueba destructiva 3247 (zona 3): por un PUENTE (otro teléfono lo trae) la primera clave ya no se fija a ciegas: cualquiera en la
      // malla podía plantarle su clave a un contacto que aún no tenía ninguna. Solo si viene firmada y el NEXO ID sale de esa clave
      // (cuenta nueva: un impostor no puede tener ese ID con otra clave); si no, se espera a un kx directo o a la solicitud.
      if (!known && viaRelay) {
        if (st === 'none') { console.warn('[E2E] kx de ' + nx + ' por un puente y sin firma: no fija la primera clave'); return st; }
        return nexoIdMatchesPk(nx, p.pk).then(function(m) {
          if (!m) { console.warn('[E2E] kx de ' + nx + ' por un puente con una clave de la que no sale su ID: no fija la primera clave'); return st; }
          if (!self._contactKey(nx)) { self._noteSenderKey(nx, p.pk); self._kxSigMark(nx, p.pk, true); }
          return st;
        }, function() { return st; });
      }
      // S9 (seguridad, E-11): de cerca, el MISMO listón que por un puente para darla por buena: firmada y el ID sale de esa clave. Si no
      // (sin firma o cuenta vieja con ID al azar) se guarda igual —los mensajes siguen— pero «sin verificar» (pkNoSig: aviso en el chat
      // hasta comparar el número de seguridad o el QR)
      if (!known) {
        return nexoIdMatchesPk(nx, p.pk).then(function(m) { return m; }, function() { return false; }).then(function(m) {
          if (!self._contactKey(nx)) { self._noteSenderKey(nx, p.pk); self._kxSigMark(nx, p.pk, st !== 'none' && m); }
          return st;
        });
      }
      // S9: una firma con su MISMA llave solo la da por verificada si el ID sale de ella (una cuenta vieja sigue «sin verificar» hasta el
      // número de seguridad/QR); una ya verificada nunca se degrada (_kxSigMark no quita kxSig)
      if (known === p.pk) {
        return nexoIdMatchesPk(nx, p.pk).then(function(m) { return m; }, function() { return false; }).then(function(m) {
          if (!viaRelay) self._noteSenderKey(nx, p.pk);
          if (!viaRelay || st !== 'none') self._kxSigMark(nx, p.pk, st !== 'none' && m);
          return st;
        });
      }
      if (viaRelay) return st; // un puente no cambia una clave ya conocida
      // S9 (validador n2): si su ID sale de la clave que ya tengo, otra clave de la que no sale es un impostor seguro: sin «clave cambiada»
      // (solo registro). Para un ID viejo (al azar) sigue el aviso retenido de siempre (pendingKey, nunca se acepta sola)
      if (st === 'fresh') {
        return Promise.all([nexoIdMatchesPk(nx, known), nexoIdMatchesPk(nx, p.pk)]).then(function(mm) { return mm; }, function() { return [false, false]; }).then(function(mm) {
          if (mm[0] && !mm[1]) { console.warn('[E2E] kx de ' + nx + ' con una clave de la que NO sale su ID (su ID sale de la que tengo): impostor, ignorado'); return st; }
          self._noteSenderKey(nx, p.pk); return st;
        });
      }
      console.warn('[E2E] kx de ' + nx + ' con OTRA clave y sin firma reciente: no se propone el cambio (' + st + ')');
      return st;
    }).then(function(st) {
      return self._kxC1Note(p, st).then(function() { return st; }, function() { return st; });
    });
  },

  // S2 (condición 2): 'c1' solo cuenta con su firma 'kf' válida de la clave GUARDADA del contacto, y queda fija una vez vista (como el
  // protocolo 2): un kx sin firma, uno firmado sin 'c1' o uno viejo no la quitan. Con 'c1' ya no se acepta de él el E1 de control.
  _kxC1Note(p, st) {
    var self = this, sig = function() { return self._kxC1Nota(p, st); };
    return self._kxPgNota(p, st).then(sig, sig);
  },
  // Lo mismo con 'pg' y su firma 'kp'. Un kx sin ella no dice nada (ni que no: se la pudieron quitar por el camino)
  _kxPgNota(p, st) {
    if (st === 'bad' || !p || p.pg !== 1 || typeof p.kp !== 'string' || p.kp.length > 200 || !(Number(p.ts) > 0) || typeof p.nn !== 'string') return Promise.resolve(false);
    var self = this, nx = _normId(p.from), mio = function() { return _getBLEContacts().some(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx && x.publicKey === p.pk && x.pg !== 1; }); }, sg, pkb;
    if (!mio() || typeof crypto === 'undefined' || !crypto.subtle) return Promise.resolve(false);
    try { sg = _b64u8(p.kp); pkb = _b64u8(p.pk); } catch (e) { return Promise.resolve(false); }
    return crypto.subtle.importKey('raw', pkb, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function(k) {
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, sg, new TextEncoder().encode(_kxPgText(p)));
    }).then(function(ok) { if (!ok || !mio()) return false; self._notePgPeer(nx, 1); return true; }).catch(function() { return false; });
  },
  _kxC1Nota(p, st) {
    if (st === 'bad' || !p || p.c1 !== 1 || typeof p.kf !== 'string' || p.kf.length > 200 || !(Number(p.ts) > 0) || typeof p.nn !== 'string') return Promise.resolve(false);
    var nx = _normId(p.from);
    var c0 = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c0 || c0.c1 === 1 || c0.publicKey !== p.pk || typeof crypto === 'undefined' || !crypto.subtle) return Promise.resolve(false);
    var sg, pkb;
    try { sg = _b64u8(p.kf); pkb = _b64u8(p.pk); } catch (e) { return Promise.resolve(false); }
    return crypto.subtle.importKey('raw', pkb, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function(k) {
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, sg, new TextEncoder().encode(_kxFlagText(p)));
    }).then(function(ok) {
      if (!ok) return false;
      var cs = _getBLEContacts(), c = cs.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
      if (!c || c.publicKey !== p.pk || c.c1 === 1) return false;
      c.c1 = 1; _saveBLEContacts(cs);
      console.log('[E2E] ' + nx + ' habla el sobre de control C1: ya no se le acepta el E1 de control');
      return true;
    }).catch(function() { return false; });
  },

  // El contacto quedó con la clave de un kx firmado (kxSig = esa clave) o sin firmar (pkNoSig: «sin firma» hasta que llegue uno firmado)
  _kxSigMark(nexoId, pk, signed) {
    var nx = _normId(nexoId);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || c.publicKey !== pk) return;
    if (signed) { if (c.kxSig !== pk || c.pkNoSig) { c.kxSig = pk; delete c.pkNoSig; _saveBLEContacts(contacts); } }
    else if (c.kxSig !== pk && !c.pkNoSig) { c.pkNoSig = 1; _saveBLEContacts(contacts); }
  },

  _contactKey(nexoId) {
    var nx = _normId(nexoId);
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    return (c && c.publicKey) || null;
  },

  // Ronda 2768: ¿es un contacto? Lo suyo siempre llega cifrado (sin su clave, el otro no manda nada: queda pendiente),
  // así que algo sin cifrar que dice ser suyo lo escribió otro
  _isKnownSender(nexoId) {
    var nx = _normId(nexoId);
    return /^nx[0-9a-z]{8}$/.test(nx) && _getBLEContacts().some(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
  },

  // D1 (diseño D1 r2 + dueño opción b + revisora 12:46 + validador k1/k2): clave que llegó por el buzón de internet (net_req._onKeyMsg,
  // firma y NEXO ID ya comprobados). Sin clave → entra «sin verificar» (pkHearsay + kv:'net': aviso en el chat, cobro, Fénix y grupos ya
  // lo tratan como de oídas) y lo pendiente sale ya (_kxGot). La misma → nada. Distinta → nunca la pisa en silencio: queda pendiente de
  // aceptar con el aviso «cambió la clave» (como Signal) y, si el usuario la acepta, sigue «sin verificar». Devuelve true si quedó puesta.
  _noteNetKey(nexoId, pk) {
    var nx = _normId(nexoId);
    if (!/^nx[0-9a-z]{8}$/.test(nx) || !pk) return false;
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) return false;
    if (c.publicKey === pk) return true;
    // CAMBIOS 13:20: una clave ya rechazada por el usuario no vuelve a avisar (hostigamiento) y una pendiente llegada DIRECTA (BLE/Jump) no
    // se pisa con la de internet (la directa vale más)
    if (c.rejectedKey === pk || (c.pendingKey && !c.pendingKv)) return false;
    if (!c.publicKey) {
      // S-7 (21-12, dueño: «decide el código»): queda EN ESPERA (netHold): lo pendiente no sale cifrado para una clave sin verificar
      // hasta que la persona la acepta en el chat («Aceptar y enviar», acceptNetKey) o verifica el número (setContactVerified)
      c.publicKey = pk; c.pkHearsay = 1; c.kv = 'net'; c.netHold = 1;
      this._noteIdKey(nx, pk);
      console.log('[E2E] Clave de ' + nx + ' guardada por internet (sin verificar, en espera de aceptar)');
      _saveBLEContacts(contacts);
      _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, net: true });
      return true;
    }
    if (c.pendingKey !== pk) {
      c.pendingKey = pk; c.pendingKv = 'net'; c.keyChangedAt = Date.now();
      console.warn('[E2E] La clave de ' + nx + ' cambió (por internet): pendiente de aceptar');
      _saveBLEContacts(contacts);
      _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: true, net: true });
    }
    return false;
  },

  // D1 (emisor): pido su clave por el buzón de internet (kq con la mía) a un contacto sin clave. Una vez cada 10 min por contacto (solo
  // cuenta si salió) y solo con internet; se añade a Jump/BLE/kx nativo, no los reemplaza (Nexbeat).
  _netKeyAsk(nexoId) {
    var nx = _normId(nexoId), net = this.net, now = Date.now();
    if (!/^nx[0-9a-z]{8}$/.test(nx) || !net || typeof net.sendKeyMsg !== 'function' || !hayNet(net)) return false;
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || c.publicKey) return false;
    var m = this._netKeyAt || (this._netKeyAt = new Map());
    if (now - (m.get(nx) || 0) < 10 * 60 * 1000) return false;
    m.set(nx, now);
    net.sendKeyMsg(nx, 'kq').then(function(ok) { if (!ok) m.delete(nx); }, function() { m.delete(nx); });
    return true;
  },
  // D1: «NET listo» (cambio de red con red): se vuelve a pedir a los contactos sin clave (cada uno con su tope de 10 min)
  _netKeyAskAll() {
    var self = this;
    _getBLEContacts().forEach(function(c) { if (!c.publicKey) self._netKeyAsk(c.nexoId || c.deviceUUID); });
  },

  _noteSenderKey(nexoId, pk) {
    var nx = _normId(nexoId);
    if (!nx || !pk || !/^nx[0-9a-z]{8}$/.test(nx)) return true;
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) { var mb = this.miembroDe(nx); return !mb || mb.publicKey === pk; } // F-84: la clave de un miembro sale de su NEXO ID: otra no es suya
    if (c.publicKey === pk) {
      // H3 (07-11): la MISMA clave llega AHORA directa del propio contacto (kx directo o un mensaje suyo que descifra) → la
      // clave «de oídas» (que llegó en una tarjeta/grupo) queda CONFIRMADA: se quita el aviso «sin verificar». Un puente no
      // llega aquí (por relé solo se fija la PRIMERA clave si no hay ninguna), así que no puede falsear la confirmación.
      // Decisión del dueño 23-11 (8A, auditoría C-N3): eso ya NO quita «sin verificar»: un kx «directo» no prueba nada (cualquiera cerca
      // lo manda con ese NEXO ID) y quien plantó la clave en la tarjeta tiene su privada. Solo se quita al comparar el número de
      // seguridad (setContactVerified) o al agregarse de cerca (alta con la solicitud cercana).
      // Seguridad 07-12: una vez por sesión y clave, ¿su NEXO ID sale de esta clave? (contactos agregados por tarjeta, grupo o solicitud)
      this._idkChecked = this._idkChecked || new Set();
      if (!this._idkChecked.has(nx + '|' + pk)) { this._idkChecked.add(nx + '|' + pk); this._noteIdKey(nx, pk); }
      return true;
    }
    if (!c.publicKey) {
      if (c.rejectedKey === pk) return false; // S-7: la persona la rechazó (rejectNetKey)
      c.publicKey = pk;
      this._noteIdKey(nx, pk);
      console.log('[E2E] Clave de ' + nx + ' guardada');
      _saveBLEContacts(contacts);
      _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false });
      this._kxGot(nx);
      return true;
    }
    // 3148 (Fénix Entorno): la llave ANTERIOR vuelve a hablar tras una sucesión aceptada → conflicto en rojo (y queda retenida, como siempre)
    if (feNoteOldKey(c, pk, Date.now())) { _saveBLEContacts(contacts); _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, conflict: true }); }
    if (c.pendingKey !== pk) {
      c.pendingKey = pk; delete c.pendingKv; // D1: llegó directa, ya no es la de internet
      c.keyChangedAt = Date.now();
      console.warn('[E2E] La clave de ' + nx + ' cambió: pendiente de aceptar (lo que llega con la nueva se retiene; se le sigue enviando con la aceptada)');
      _saveBLEContacts(contacts);
      _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: true });
    }
    return false;
  },

  // Seguridad 07-12 (punto 3): las cuentas nuevas tienen el NEXO ID sacado de su clave pública. Si el de este contacto sale de su clave,
  // queda idk = esa clave (señal de verificación: un impostor con otra clave no puede tener ese ID). Un ID viejo (al azar) NO se rechaza.
  _noteIdKey(nexoId, pk) {
    var nx = _normId(nexoId);
    if (!nx || !pk) return Promise.resolve(false);
    return nexoIdMatchesPk(nx, pk).then(function(m) {
      var contacts = _getBLEContacts();
      var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
      if (!c || c.publicKey !== pk) return m;
      if (m && c.idk !== pk) { c.idk = pk; _saveBLEContacts(contacts); }
      else if (!m && c.idk) { delete c.idk; _saveBLEContacts(contacts); }
      return m;
    }).catch(function() { return false; });
  },

  _checkSender(nexoId, key, proto) {
    var nx = _normId(nexoId);
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    var mb = c ? null : this.miembroDe(nx); // F-84
    if (mb && mb.publicKey !== key) { console.warn('[E2E] Mensaje de ' + nx + ' (miembro de un grupo) con una clave que no es la suya: descartado'); return 'drop'; } // i18n-ok: registro
    if (mb) { if (proto !== 2) return 'drop'; this._markProto2(nx, key); return 'ok'; }
    if (proto !== 2 && !e2eAllowsE1(c)) { console.warn('[E2E] Mensaje de ' + nx + ' con protocolo 1 descartado (ya usa el 2)'); return 'drop'; }
    if (this._noteSenderKey(nx, key) === false) return 'hold';
    if (proto === 2) this._markProto2(nx, key);
    return 'ok';
  },

  _noteSealPeer(nexoId) {
    var nx = _normId(nexoId);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (c && !c.ss) { c.ss = 1; _saveBLEContacts(contacts); }
  },

  _pqNeeded(nexoId) {
    var nx = _normId(nexoId);
    return !nx || !this._pqHave.has(nx) || this._pqHave.get(nx) !== ratchetMyPqId();
  },

  hopSeals(deviceId) {
    var nx = _vNx(deviceId) || this._macToNexoId.get(_normMac(deviceId));
    if (this.relay && this.relay.esPaso && this.relay.esPaso(deviceId)) return true; // F-120
    return !!nx && this._sxHops.has(_normId(nx));
  },

  _sealKeyFor(nexoId) {
    var nx = _normId(nexoId);
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }) || this.miembroDe(nx);
    return (c && c.ss && c.publicKey) ? c.publicKey : null; // 5A
  },

  // Seguridad 07-12 (hueco 4): el id que ven los puentes en un sobre es un alias AL AZAR (sin la hora que lleva el msgId de dentro:
  // un puente sabía cuándo se escribió cada mensaje). Mismo alias para los reintentos del mismo mensaje (el puente los reconoce como
  // repetidos); la custodia ('rk') que vuelve con el alias se traduce al de dentro (sxInnerId, ble_relay `intercept`).
  _sxAlias(msgId) {
    var a = new Uint8Array(9); crypto.getRandomValues(a);
    var rnd = 'sx' + Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    if (!msgId) return rnd;
    this._sxA = this._sxA || new Map(); this._sxI = this._sxI || new Map();
    var al = this._sxA.get(msgId);
    if (al) return al;
    this._sxA.set(msgId, rnd); this._sxI.set(rnd, msgId);
    if (this._sxA.size > 2000) { var k0 = this._sxA.keys().next().value; this._sxI.delete(this._sxA.get(k0)); this._sxA.delete(k0); }
    return rnd;
  },
  sxInnerId(alias) { return (this._sxI && this._sxI.get(alias)) || null; },

  _sealString(nexoId, json, msgId) {
    var nx = _normId(nexoId), key = this._sealKeyFor(nx);
    if (!key) return Promise.resolve(json);
    var id = this._sxAlias(msgId);
    // 3012 (dueño 11-11: avisos sin mensaje): q:1 = lo de dentro NO es un mensaje visible (confirmación, clave, acción oculta):
    // el teléfono que lo recibe con la app en segundo plano o cerrada no avisa (BgInbox.kt)
    // (una llamada, igual: por aquí no suena, y como «mensaje nuevo» engañaría)
    var quiet = !msgId || !!(this._quietOut && this._quietOut.has(msgId)) || !!(this._callOut && this._callOut.has(msgId)), me = this.localNexoId;
    return e2eSealAnon(key, json).then(function(c) {
      var env = { v: 1, type: 'sx', to: nx, msgId: id, c: c }; if (quiet) env.q = 1;
      return spSello('sx', id, me, nx, env.q, c, key).catch(function() { return ''; }).then(function(sh) { if (sh) env.sh = sh; return JSON.stringify(env); }); // F-251
    });
  },

  _sealObj(nexoId, obj) {
    var hop = this.relay && typeof this.relay.nextHop === 'function' ? this.relay.nextHop(nexoId) : null;
    if (!hop || hop.direct || !this.hopSeals(hop.deviceId)) return Promise.resolve(obj);
    return this._sealString(nexoId, JSON.stringify(obj), null).then(function(s) { return JSON.parse(s); });
  },

  sealedFrom(nexoId, f, fr, id) {
    var key = this._sealKeyFor(nexoId);
    if (!key) return Promise.resolve(null);
    return nfPone(id, fr, nexoId, f).then(function(nf) { return e2eSealAnon(key, JSON.stringify(Object.assign({ f: f || '', fr: fr || '' }, nf ? { nf: nf } : {}))); }).then(function(c) { return 'sx:' + c; });
  },

  openSealedFrom(sealed) {
    return e2eOpenAnon(String(sealed).substring(3)).then(function(t) { var o = JSON.parse(t); return { f: String(o.f || ''), fr: _normId(o.fr), nf: o.nf }; });
  },

  // 02-12: lo que entiende su app, dicho en el saludo de internet (sin enlace Bluetooth: no toca Fénix)
  _noteNetCaps(nexoId, fx, bd, md, pg) {
    if (fx > 0) { this._noteFenixPeer(nexoId, null, fx, true); this._notePgPeer(nexoId, pg); }
    if (typeof md === 'number') this._noteMediaCaps(nexoId, md);
    if (/^\d{1,6}$/.test(String(bd || ''))) { try { diagNotePeerBuild(nexoId, String(bd)); } catch (e) {} }
  },

  // SEG-M2: ¿su app entiende la pregunta personal? Queda en el contacto (al abrir la app ya se sabe, sin esperar a verlo) y nunca baja
  _notePgPeer(nexoId, pg) {
    if (pg === undefined) return; // un saludo guardado de hace rato no dice que no
    var nx = _normId(nexoId), contacts = _getBLEContacts(), c = pg ? contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }) : null;
    if (c && c.pg !== 1) { c.pg = 1; _saveBLEContacts(contacts); }
    if (this.fenix && typeof this.fenix.notaPg === 'function') this.fenix.notaPg(nx, pg ? 1 : 0);
  },

  // M2 (paquete multimedia): qué medios muestra su app (md: 1 = AVIF). Se guarda en el contacto; si aún no lo es, se recuerda y se le
  // pone al crearlo (como fx, 3176). Una build vieja no lo dice → 0 → le van fotos JPEG.
  _noteMediaCaps(nexoId, md) {
    var nx = _normId(nexoId), v = (Number(md) || 0) & 255;
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (c) { if ((c.md || 0) !== v) { c.md = v; _saveBLEContacts(contacts); } return; }
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    this._mdKnown = this._mdKnown || new Map();
    this._mdKnown.delete(nx); this._mdKnown.set(nx, v);
    if (this._mdKnown.size > 200) this._mdKnown.delete(this._mdKnown.keys().next().value);
  },

  _noteFenixPeer(nexoId, deviceId, level, noLink) {
    var nx = _normId(nexoId), lvl = Math.max(1, Math.min(9, Number(level) || 1));
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (c && (c.fx || 0) !== lvl) { c.fx = lvl; _saveBLEContacts(contacts); }
    // 3176 (prueba de ciudad 17-11): aún NO es contacto. Al agregar, el que agrega manda su kx antes de que el agregado lo tenga
    // (lo tendrá con el «hola»): fx se perdía y quedaba en 0 para siempre en ese lado (11 de 12 pares en 6 teléfonos): sus
    // reacciones no salían, ni «editar» ni «eliminar para todos». Se recuerda aquí y se pone al crear el contacto (_applyFxKnown).
    if (!c && /^nx[0-9a-z]{8}$/.test(nx)) {
      this._fxKnown = this._fxKnown || new Map();
      this._fxKnown.delete(nx); this._fxKnown.set(nx, lvl);
      if (this._fxKnown.size > 200) this._fxKnown.delete(this._fxKnown.keys().next().value);
    }
    if (this.fenix && !noLink) this.fenix.markPeer(nx, deviceId, lvl);
    // S-15c: por el saludo de internet (sellado para la pareja) también se sabe que tiene Fénix: sin esto, con la app reabierta y sin Bluetooth no
    // se le probaba ni entregaba nada y a los 7 días se le mandaba todo otra vez
    else if (this.fenix && c && this.fenix.peers) { this.fenix.peers.add(nx); this.fenix.levels.set(nx, lvl); }
  },

  // 3176: el contacto se acaba de crear (agregarlo, su primer mensaje, la tarjeta de un grupo) y su kx con fx ya había llegado:
  // se le pone ahora. Quien de verdad no lo anuncia (una build que no lo entiende) sigue sin fx.
  _applyFxKnown(nexoId) {
    var nx = _normId(nexoId);
    if (typeof this._ridContactAdded === 'function') { try { this._ridContactAdded(nx); } catch (eR) {} } // seguridad 07-12: llave del código rotativo
    if (nx && this._mdKnown && this._mdKnown.has(nx)) { var mdK = this._mdKnown.get(nx); this._mdKnown.delete(nx); this._noteMediaCaps(nx, mdK); } // M2
    if (!nx || !this._fxKnown || !this._fxKnown.has(nx)) return;
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) return;
    var lvl = this._fxKnown.get(nx);
    this._fxKnown.delete(nx);
    if ((c.fx || 0) === lvl) return;
    c.fx = lvl;
    _saveBLEContacts(contacts);
    console.log('[FENIX] ' + nx + ' entiende fx=' + lvl + ' (lo dijo en su kx antes de ser contacto)');
  },

  _noteRestored(nexoId, pk, rs, rsg) {
    var nx = _normId(nexoId);
    var c0 = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c0 || !pk || c0.publicKey !== pk || !(rs > (c0.rsSeen || 0)) || rs > Date.now() + 60000) return;
    // N-A (23-11): solo con la firma de su identidad
    if (typeof rsg !== 'string' || rsg.length > 200 || typeof crypto === 'undefined' || !crypto.subtle) { console.warn('[E2E] «Recuperé mi cuenta» de ' + nx + ' sin firma: ignorado'); return; }
    var u8 = function(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
    crypto.subtle.importKey('raw', u8(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function(k) {
      return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, u8(rsg), new TextEncoder().encode('NEXO-RS-v1|' + nx + '|' + rs));
    }).then(function(ok) {
      if (!ok) { console.warn('[E2E] «Recuperé mi cuenta» de ' + nx + ' con firma no válida: ignorado'); return; }
      var contacts = _getBLEContacts();
      var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
      if (!c || c.publicKey !== pk || !(rs > (c.rsSeen || 0))) return;
      c.rsSeen = rs;
      _saveBLEContacts(contacts);
      console.log('[FENIX] ' + nx + ' recuperó su cuenta: sesiones de cifrado nuevas');
      // SEG-0: solo las sesiones de ANTES de recuperarla. Una que su teléfono nuevo abrió antes de que llegara este aviso (ahora habla antes, por
      // internet) se borraba, y todo lo que mandaba por ella se tiraba en silencio como repetido. Con llave nueva (Entorno) no hay de antes
      var fe = c.fe;
      if (fe && fe.st === 'ok' && fe.prevIk && fe.prevIk !== pk && Math.abs((fe.rts || 0) - rs) < 600000) return;
      ratchetResetPeer(nx, pk, rs).catch(function() {});
    }).catch(function() {});
  },

  // SEG-4: un contacto que sigue en el protocolo 1 (p. ej. agregado y hablado solo por internet, sin kx completo) apareció: se le pide su
  // paquete del 2 (kx completo con rq, por el camino que haya: internet o Bluetooth). Su app nueva contesta con el suyo → protocolo 2.
  // Como mucho una vez cada 6 h por contacto. Si su app es vieja no contesta con paquete: su chat avisa «actualiza Nexbeat».
  _p2Upgrade(nexoId, deviceId) {
    var nx = _normId(nexoId);
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.publicKey || c.pendingKey || c.proto === 2 || !deviceId) return false;
    var m = this._p2At || (this._p2At = new Map()), now = Date.now();
    if (now - (m.get(nx) || 0) < 6 * 3600000) return false;
    m.set(nx, now);
    console.log('[E2E] ' + nx + ' sigue en el protocolo 1: le pido su paquete del 2'); // i18n-ok: registro
    this._sendKx(deviceId, true, true);
    return true;
  },

  _markProto2(nexoId, key) {
    var nx = _normId(nexoId);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    var mb = c ? null : this.miembroDe(nx); if (mb) c = mb; // F-84
    if (!c || !key || c.publicKey !== key || c.proto === 2) return;
    c.proto = 2;
    c.proto2At = Date.now();
    if (mb) this.groups._save(); else _saveBLEContacts(contacts);
    console.log('[E2E] ' + nx + ': protocolo 2');
    _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, proto2: true }); // F-97: el chat abierto quita «usa una versión vieja»
    // P6: lo que esperaba su paquete sale ahora, una vez (el hecho, no un reloj)
    var ea = this._e1Ask && this._e1Ask.get(nx); if (ea) { if (ea.timer) clearTimeout(ea.timer); this._e1Ask.delete(nx); } // (a) 15-12
    if (this._e1Wait && this._e1Wait.delete(nx)) this._avisar(nx, 'paquete_e2e', 0);
  },

  // P6c: la espera vigente del pedido de clave de nx, o null. Un contacto borrado y vuelto a agregar (addedAt después del primer pedido)
  // empieza de cero: su alta es un hecho nuevo y el kx sale ya.
  _kxWaitOf(nexoId) {
    var nx = _normId(nexoId), w = nx && this._kxWait && this._kxWait.get(nx);
    if (!w) return null;
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }) || this.miembroDe(nx);
    if (!c || (c.addedAt && c.addedAt > w.at)) { if (w.timer) clearTimeout(w.timer); this._kxWait.delete(nx); return null; }
    return Date.now() < w.until ? w : null;
  },
  // P6c: el kx no tuvo respuesta: la próxima espera es el doble (5 s → 5 min; como el reintento de TCP, RFC 6298). 14 E7b: del
  // calendario común (esperaKx, azar solo hacia abajo). Devuelve la hora hasta la que no se vuelve a pedir.
  _kxWaitBump(nx) {
    this._kxWait = this._kxWait || new Map();
    var w0 = this._kxWait.get(nx) || { n: 0 }, esp = esperaKx(w0.n, Math.random());
    w0.n++; w0.at = w0.at || Date.now(); w0.until = Date.now() + esp;
    this._kxWait.set(nx, w0); return w0.until;
  },
  // P6c: llegó su clave o su paquete (el hecho): fuera la espera del pedido de clave y lo pendiente sale ya, una vez (no por un reloj)
  // S-7: la persona acepta en el chat la clave que llegó por internet: se envía lo pendiente (sigue «sin verificar» hasta comparar el número)
  acceptNetKey(nexoId) {
    var nx = _normId(nexoId), contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) return false;
    if (c.netRej && c.rejectedKey && !c.publicKey) { // la había rechazado y se arrepintió: vuelve, sin verificar
      c.publicKey = c.rejectedKey; c.pkHearsay = 1; c.kv = 'net';
      delete c.rejectedKey;
      this._noteIdKey(nx, c.publicKey);
    } else if (!c.netHold) return false;
    delete c.netHold; delete c.netRej;
    _saveBLEContacts(contacts);
    _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, net: true });
    this._netHoldOff(nx);
    return true;
  },
  // S-7: se acabó la espera (aceptada, verificada o agregada de cerca): lo pendiente sale ya, una vez
  _netHoldOff(nx) {
    // lo que llegó con esa clave mientras estuvo rechazada; con OTRA clave aún sin aceptar no se suelta nada (podría ser de un impostor)
    var otra = _getBLEContacts().some(function(c) { return c.pendingKey && _normId(c.nexoId || c.deviceUUID) === nx; });
    var held = otra ? [] : (this._held || []).filter(function(h) { return h.nx === nx; });
    if (held.length) { this._held = this._held.filter(function(h) { return h.nx !== nx; }); held.forEach(function(h) { try { h.release(); } catch (e) {} }); retSueltos(this, nx); }
    if (this._kxWait && this._kxWait.get(nx)) this._kxGot(nx); else if (typeof this._avisar === 'function') this._avisar(nx, 'kx_listo', 0);
  },
  // S-7: la persona rechaza la clave que llegó por internet: se quita y no vuelve por internet ni por un kx cualquiera (sí al agregarlo de cerca)
  rejectNetKey(nexoId) {
    var nx = _normId(nexoId), contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.netHold || !c.publicKey) return false;
    var pk = c.publicKey;
    c.rejectedKey = pk; c.netRej = 1;
    delete c.publicKey; delete c.netHold; delete c.pkHearsay; delete c.pkConflict; delete c.kv; delete c.idk; delete c.proto; delete c.proto2At; delete c.verified;
    _saveBLEContacts(contacts);
    ratchetForget(nx, pk).catch(function() {});
    console.warn('[E2E] Clave de ' + nx + ' llegada por internet: rechazada por el usuario');
    _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, rejected: true });
    return true;
  },
  _kxGot(nexoId) {
    var nx = _normId(nexoId), w = nx && this._kxWait && this._kxWait.get(nx);
    if (!w) return;
    if (w.timer) clearTimeout(w.timer);
    this._kxWait.delete(nx);
    this._avisar(nx, 'kx_listo', 0);
  },

  // P6 (diag. 3266/3283): el contacto sigue en el protocolo 1 y lo pendiente espera su paquete del 2. Se apunta una vez: el reenvío deja de
  // intentarlo (_resendPendingMessages) y entra al toque por pendientes (su app dormida no contesta el kx por internet; despierta, contesta).
  _e1Note(nexoId) {
    var nx = _normId(nexoId);
    if (!nx) return;
    if (!this._e1Wait) this._e1Wait = new Set();
    if (this._e1Wait.has(nx)) return;
    this._e1Wait.add(nx);
    this._e1WaitAt = this._e1WaitAt || new Map(); this._e1WaitAt.set(nx, Date.now());
    console.log('[E2E] ' + nx + ': lo pendiente espera su paquete del protocolo 2 (sin reintentos; sale al llegar)'); // i18n-ok: registro
    if (typeof this._noteWakePending === 'function') this._noteWakePending(nx);
  },

  _notePeerBundle(nexoId, b) {
    var self = this, nx = _normId(nexoId);
    if (!b || typeof b !== 'object' || !/^nx[0-9a-z]{8}$/.test(nx)) return Promise.resolve(false);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) c = this.miembroDe(nx); // F-84
    if (!c || !c.publicKey) return Promise.resolve(false);
    if (b.ik !== c.publicKey) {
      if (!c.miembro && c.pendingKey && b.ik === c.pendingKey) { c.pendingBundle = b; _saveBLEContacts(contacts); }
      return Promise.resolve(false);
    }
    return ratchetNotePeerBundle(nx, b).then(function(ok) {
      if (ok) { self._markProto2(nx, b.ik); self._kxGot(nx); if (self._outboxNx && self._outboxNx.has(nx) && typeof self._outboxSoon === 'function') self._outboxSoon('ya se le puede cifrar'); } // i18n-ok: registro (F-118)
      return ok;
    }).catch(function() { return false; });
  },

  _ackIfStored(deviceId, nexoId, msgId, routeTo) {
    var self = this;
    if (!msgId || !self.ackSystem) return;
    _vaultLoadMessages(_normId(nexoId)).then(function(msgs) {
      var kd = idxDe(msgs || [], msgId, nexoId), known = kd >= 0 && !msgs[kd]._own, kid = known ? msgs[kd].msgId || msgId : msgId; // SEG-M5b: el SUYO, no uno mío con ese id
      if (known) { // S-29: lo tengo en memoria: ¿y en el disco?
        Promise.resolve(typeof window.vaultMessagesDurable === 'function' ? window.vaultMessagesDurable(_normId(nexoId), kid) : true).then(function(ok) { if (ok) self.ackSystem.sendAck(deviceId, msgId, routeTo); }).catch(function() {});
      }
    }).catch(function() {});
  },

  // rec: lo mismo que hace release, para guardarlo en disco (F-73b, rx_retenidos.js)
  _quarantine(nexoId, release, id, rec) {
    var nx = _normId(nexoId);
    this._held = this._held || []; rxTandaPunto(this, id); // F-73: solo en memoria, hasta que quede en disco
    // Un reintento del mismo mensaje no cuenta dos veces
    if (id && this._held.some(function(h) { return h.id === id && h.nx === nx; })) return;
    var self = this;
    var h = { nx: nx, release: function() { retSuelto(self, nx, id); release(); }, id: id || null, ts: Date.now(), callado: retCallado(rec), mira: true };
    this._held.push(h);
    rxTandaEspera(this, retGuarda(this, nx, id, rec).then(function(ok) { if (ok) rxTandaListo(self, id, true); return true; })); // sin sitio: como antes (rxTandaPunto)
    if (this._held.length > 50) { // S-29: sin ✓✓. Sale antes una acción oculta que un mensaje (T-MEDIO)
      var sale = this._held.splice(Math.max(0, this._held.findIndex(function(h) { return h.callado; })), 1)[0];
      (this._heldFuera || (this._heldFuera = new Set())).add(rxClave(sale.nx, sale.id));
    }
    console.warn('[E2E] Mensaje de ' + nx + ' retenido: clave cambiada sin aceptar');
    // T-MEDIO 2: uno repetido que ya está en el chat no cuenta; hasta saberlo (leer el chat) no se avisa
    retYaEsta(this, nx, id).then(function(ya) {
      h.mira = false; if (ya) h.callado = true;
      if ((self._held || []).indexOf(h) < 0) return; // ya se soltó (aceptada mientras tanto)
      _safeDispatchEvent('nexo:e2e:held', { nexoId: nx, count: self.heldCount(nx), callado: h.callado });
    });
  },

  setContactVerified(nexoId, on) {
    var nx = _normId(nexoId);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.publicKey || c.pendingKey) return false;
    if (on) { var hold = !!c.netHold; delete c.netHold; c.verified = c.publicKey; delete c.kv; delete c.pkHearsay; delete c.pkConflict; delete c.mergeUnverified; delete c.feConflict; delete c.feWarn; } else delete c.verified; // 3148: y los avisos de Fénix Entorno // 3135: y la de «unido por el nombre» // H3: verificar el número de seguridad confirma la clave «de oídas»
    _saveBLEContacts(contacts);
    _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, verified: !!on });
    if (on && hold) this._netHoldOff(nx); // S-7: verificada = se suelta lo pendiente
    return true;
  },

  // Mensajes retenidos de este contacto: lo que se puede leer (las acciones ocultas se retienen, pero no cuentan)
  heldCount(nexoId) {
    var nx = _normId(nexoId);
    return (this._held || []).filter(function(h) { return h.nx === nx && !h.callado && !h.mira; }).length;
  },

  acceptContactKey(nexoId) {
    var self = this, nx = _normId(nexoId);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.pendingKey) return false;
    c.publicKey = c.pendingKey;
    delete c.pendingKey;
    c.keyAcceptedAt = Date.now();
    // Identidad nueva: protocolo, verificación y paquete de claves empiezan de cero
    var pb = c.pendingBundle;
    delete c.pendingBundle; delete c.proto; delete c.proto2At; delete c.verified; delete c.pkHearsay; delete c.pkConflict; delete c.netHold; delete c.kv; // H3: la clave nueva aceptada llegó directa del contacto (ya no es «de oídas»)
    // Ya anunció el protocolo 2 con esta clave: desde ya (lo pendiente no debe salir con el 1)
    if (pb && pb.ik === c.publicKey) { c.proto = 2; c.proto2At = Date.now(); }
    delete c.idk;
    if (c.pendingKv === 'net') { c.pkHearsay = 1; c.kv = 'net'; } // D1: aceptada pero llegó por internet → sigue «sin verificar»
    delete c.pendingKv;
    _saveBLEContacts(contacts);
    self._noteIdKey(nx, c.publicKey);
    var noted = pb ? self._notePeerBundle(nx, pb) : Promise.resolve(false);
    console.log('[E2E] Clave nueva de ' + nx + ' aceptada por el usuario');
    var held = (self._held || []).filter(function(h) { return h.nx === nx; });
    self._held = (self._held || []).filter(function(h) { return h.nx !== nx; });
    held.forEach(function(h) { try { h.release(); } catch (e) {} });
    _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, accepted: true });
    noted.then(function() { self._avisar(nx, 'clave_aceptada'); });
    return true;
  },

  rejectContactKey(nexoId) {
    var nx = _normId(nexoId);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.pendingKey) return false;
    c.rejectedKey = c.pendingKey;
    delete c.pendingKey; delete c.pendingKv;
    delete c.pendingBundle;
    _saveBLEContacts(contacts);
    ratchetForget(nx, c.rejectedKey).catch(function() {});
    this._held = (this._held || []).filter(function(h) { return h.nx !== nx; });
    console.warn('[E2E] Clave nueva de ' + nx + ' rechazada por el usuario');
    _safeDispatchEvent('nexo:e2e:key', { nexoId: nx, changed: false, rejected: true });
    // Lo que esperaba sale cifrado con la clave de siempre
    this._avisar(nx, 'clave_rechazada');
    return true;
  }
};
