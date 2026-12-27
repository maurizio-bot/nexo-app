/**
 * NEXO — 3207 (dueño 17-11: «quiero que implementes el mismo protocolo de aceptar un contacto como en dispositivos lejanos a
 * dispositivos cercanos»). Antes, el «+» de un teléfono cercano lo agregaba al momento y el otro lo agregaba solo con el primer
 * mensaje, sin que nadie le preguntara. Ahora es como por NEXO ID: el «+» manda una SOLICITUD por el enlace directo (Bluetooth o
 * Wi-Fi; si no sale, por internet) y el otro la ve en «Solicitudes para ti» con Aceptar / Eliminar (y su aviso). Al aceptar,
 * él me agrega y me contesta; de mi lado (decisión del dueño, 17-11: «Quedan agregados») se agrega SOLO si la respuesta trae la
 * MISMA llave que ese teléfono me dijo de cerca (su kx) al pedirla; si no coincide, va a la bandeja para confirmarla a mano
 * (como SEC-2 por internet). Si los dos se piden a la vez, quedan agregados sin más. A un contacto que ya me tiene se le contesta
 * solo. Paquete: { v:1, type:'nq', k:'req'|'acc', from, pk, nm, ph?, em? } (claro, como el kx: lleva la llave pública y el
 * nombre; el teléfono y el correo van ENMASCARADOS, como por internet).
 */
import { nombreO } from './i18n.js'; // F-222
import { t } from './i18n.js';
import { _netHeld, _addBLEContact, _getBLEContacts, _saveBLEContacts, _isBLEContact, _normId, _normMac, _safeDispatchEvent, _showToast, _vaultGetOrCreateContact } from './ble_helpers.js';
import { myProfile, maskPhone, maskEmail } from './profile_data.js';
import { e2eMyPublicKey, initE2E, e2eSign } from '../vault/e2e_crypto.js';
import { nexoIdMatchesPk } from './ble_helpers.js'; // S9: ¿su NEXO ID sale de su llave?
// S9 (seguridad, P-14/P-15): la solicitud/aceptación de cerca (nq) va FIRMADA con mi identidad sobre lo que enseña (tipo, quién, para quién,
// llave, nombre, tel./correo enmascarados) + hora + nonce: prueba que tengo la privada de esa llave (SIGMA / Noise XX), no se puede
// redirigir a otro (va «para quién») ni repetir (nonce visto una vez, guardado; hora ±10 min)
var NQ_SKEW_MS = 10 * 60 * 1000;
function _nqSigText(p, conRn) { return (conRn ? 'nexo-nq-2|' : 'nexo-nq-1|') + p.k + '|' + _normId(p.from) + '|' + _normId(p.to) + '|' + p.pk + '|' + Number(p.ts) + '|' + p.nn + '|' + (p.nm || '') + '|' + (p.ph || '') + '|' + (p.em || '') + (conRn && p.rn ? '|rn=' + p.rn : ''); }
function _b64e(u) { var s = ''; for (var i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); }
function _b64d(b) { var s = atob(b), u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; }
import { agEtapa } from './agregar_diag.js'; // chico 9
import { llegaFuera, meTiene } from './sin_mi.js'; // F-90
import { cancelada, cancelaOlvida, cancelaPendientes, llegaCancela } from './req_cancela.js';
import { isBlocked } from './bloqueo.js'; import { ponExtra, leeExtra } from '../core/senal/vale.js'; import { valeFalta, valePende, valeSale } from './senal_vale.js'; // F-104

var NX_RE = /^nx[0-9a-z]{8}$/;
var RETRY_MS = [900, 3000, 8000];   // la solicitud se repite si aún no contestan (el enlace puede tardar en quedar listo)
var ACC_KX_MAX_MS = 12000, ACC_KX_ASK_MS = 1500; // F24: sin la prueba atada a MI solicitud, la aceptación espera su kx POR EL HECHO (`_nearKxArrived`); 12 s = red de seguridad (a la bandeja), 1,5 s = respaldo para volver a pedirlo
var NET_FALLBACK_MS = 9000;         // sin respuesta por el enlace directo: también por internet (si hay)

export const BLE_NEARREQ_METHODS = {
  // Simulador: la batería de pruebas (cientos de pruebas que agregan con «+») acepta sola, como antes; la prueba de esto lo apaga.
  // En el teléfono el nativo no tiene simNearAutoAccept (la llamada falla): nunca se acepta solo.
  _nearAuto() {
    var self = this;
    if (!self._nearAutoP) {
      var pl = self.nativePlugin;
      self._nearAutoP = new Promise(function(resolve) {
        try { Promise.resolve(pl && typeof pl.simNearAutoAccept === 'function' ? pl.simNearAutoAccept() : null).then(function(r) { resolve(!!(r && r.on === true)); }, function() { resolve(false); }); } catch (e) { resolve(false); }
      });
    }
    return self._nearAutoP;
  },

  _saveContactsNear(cs) { try { _saveBLEContacts(cs); _safeDispatchEvent('nexo:e2e:key', { changed: false, confirmed: true }); } catch (e) {} },

  _addCut(nx) { var tr = this._addTrace && this._addTrace[nx]; if (tr) tr.cuts++; },

  _nearOut(nx) { return this._reqStore('nexo_req_out').find(function(x) { return x.id === nx; }) || null; },

  // El «+» de un teléfono cercano que no es contacto
  // previa (F-79, cuenta_vieja.js) = la solicitud por internet que no pudo llegarle: se conserva su enlace (código y clave) y desde cuándo.
  // pkPrevia = la clave de la que sale su ID (o la de su enlace); '' = la que dijo de cerca no lo prueba: no se apunta
  _nearRequest(nexoId, name, device, previa, pkPrevia) {
    var self = this, nx = _normId(nexoId);
    if (!NX_RE.test(nx)) return;
    if (isBlocked(nx)) { if (!previa) _safeDispatchEvent('nexo:desbloquear', { nexoId: nx, name: name || '' }); return; } // F-104
    var kxp = self._kxPeers && self._kxPeers.get(nx);
    var out = self._reqStore('nexo_req_out').filter(function(x) { return x.id !== nx; });
    var ent = { id: nx, at: Date.now(), near: 1, pk: (kxp && kxp.pk) || '', name: name || '' };
    if (previa) { ent.pk = pkPrevia || ''; ent.at0 = previa.at0 || previa.at || ent.at; if (previa.sal) ent.sal = previa.sal; if (previa.ic) ent.ic = previa.ic; if (previa.k) ent.k = previa.k; }
    out.unshift(ent); cancelaOlvida(nx); self._nearReadyHook();
    self._reqSave('nexo_req_out', out);
    _safeDispatchEvent('nexo:ble:reqSent', { id: nx, near: true });
    if (typeof self._pushAddKeysIfChanged === 'function') self._pushAddKeysIfChanged(); // diag. 3232: la prueba de vida del enlace, ya firmada con él
    console.log('[ADD] Solicitud a ' + nx + ' (cerca): espera a que la acepte'); // S6 (E-6): sin el nombre de quien aún no es contacto // i18n-ok: registro
    // 02-12: emparejado paso a paso (en el simulador, con Bluetooth lento, el enlace se cortaba en medio y a veces no terminaba;
    // en un teléfono real no se veía). A los 30 y 90 s sin aceptar: cómo está el enlace y cuántos cortes hubo.
    self._addTrace = self._addTrace || {}; self._addTrace[nx] = { t0: Date.now(), cuts: 0 };
    [30000, 90000].forEach(function(ms) { setTimeout(function() {
      var tr = self._addTrace && self._addTrace[nx];
      if (!tr || _isBLEContact(nx)) return;
      var bt = false, net = false; try { bt = !!self._bleReadyFor(nx); } catch (e) {} try { net = !!(self.net && (typeof self._netLlego === 'function' ? self._netLlego(nx) : self.net.canReach(nx))); } catch (e) {}
      console.warn('[ADD] ' + nx + ': a los ' + (ms / 1000) + ' s la solicitud sigue sin aceptarse · cortes del enlace en medio ' + tr.cuts + ' · Bluetooth ' + (bt ? 'listo' : 'sin enlace') + ' · internet ' + (net ? 'sí' : 'no')); // i18n-ok: registro
      if (ms >= 90000) delete self._addTrace[nx];
    }, ms); });
    if (!previa) _showToast(t('near_req_sent', 'Solicitud enviada a {name}. Aparecerá en tus contactos cuando la acepte.').replace(/\{name\}/g, function() { return nombreO(name); }), 'info');
    var devId = device && device.id;
    RETRY_MS.forEach(function(ms) { setTimeout(function() { if (self._nearOut(nx) && !_isBLEContact(nx)) self._sendNear(nx, 'req', devId); }, ms); });
    if (!previa) setTimeout(function() {
      if (!self._nearOut(nx) || _isBLEContact(nx) || !self.net || typeof self.net.sendRequest !== 'function') return;
      var mp = myProfile();
      self.net.sendRequest(nx, 'req', self.localDeviceName || '', { ph: maskPhone(mp.phone), em: maskEmail(mp.email) }).then(function() {
        console.log('[ADD] Solicitud a ' + nx + ' también por internet (sin respuesta por el enlace directo)'); // i18n-ok: registro
      }, function() {});
    }, NET_FALLBACK_MS);
  },

  // 02-12 (btcopias.js, Bluetooth más lento, MTU 23: ~3 de 4 emparejados no terminaban): la solicitud se repetía solo a los 0,9/3/8 s
  // y la aceptación del otro sale UNA vez. Si el enlace se corta en ese rato (con MTU 23 un mensaje tarda segundos), él me agrega y yo
  // no me entero nunca: quedábamos a medias (él con mi llave, yo sin la suya; su prueba de vida me daba por «no probó ser él»).
  // Ahora, mientras mi solicitud de cerca siga sin contestar (≤ 10 min), cada vez que el enlace con él vuelve a quedar LISTO se la
  // repito; si ya me aceptó, su app me contesta 'acc' sola (ya soy su contacto). Sin reloj ni reintentos extra: solo al rehacerse.
  _nearReadyHook() {
    var self = this;
    if (self._nearReadyOn || typeof window === 'undefined') return;
    self._nearReadyOn = true;
    self._nearReadyAt = {};
    window.addEventListener('nexo:ble:peerReady', function(e) {
      var d = (e && e.detail) || {}, nx = _normId(d.nexoId || '');
      if (!NX_RE.test(nx) || _isBLEContact(nx)) return;
      if (cancelada(nx)) { cancelaPendientes(self, nx); return; }
      var out = self._nearOut(nx);
      if (!out || !out.near || Date.now() - (out.at || 0) > 600000) return;
      if (Date.now() - (self._nearReadyAt[nx] || 0) < 3000) return;
      self._nearReadyAt[nx] = Date.now();
      console.log('[ADD] Enlace con ' + nx + ' listo otra vez y la solicitud sigue sin contestar: se repite'); // i18n-ok: registro
      self._sendNear(nx, 'req', d.deviceId || null);
    });
  },

  // Manda la solicitud o la respuesta por el enlace directo con ese teléfono (la dirección que dio, o la de su NEXO ID)
  _sendNear(nx, kind, devId, ts) {
    var self = this;
    if (isBlocked(nx)) return Promise.resolve(false); // F-104: a un bloqueado no le sale nada
    // F24 c1: la aceptación repite el nonce de la solicitud que contesta (`rn`, dentro de la firma): prueba que se contesta a ESTA solicitud, no una repetición
    var rnEcho = kind === 'acc' && self._nearReqNn ? self._nearReqNn[_normId(nx)] : '';
    var dev = devId || (typeof self._resolveDeviceIdForNexoId === 'function' ? self._resolveDeviceIdForNexoId(nx) : null);
    // chico 9: cada envío de la solicitud (sol1, sol2… = reintentos) y de la aceptación, con su resultado
    var ag = kind === 'req' ? 'sol' : 'acc_sale';
    if (!dev || /^net:/i.test(String(dev))) { agEtapa(nx, ag, 'sin_enlace_bt'); return Promise.resolve(false); }
    return initE2E().then(function() {
      var pk = e2eMyPublicKey();
      if (!pk || !self.localNexoId) { agEtapa(nx, ag, !pk ? 'sin_mi_llave' : 'sin_mi_nexo_id'); return false; } // revisora 19:12 (2)
      var mp = myProfile();
      var pkt = { v: 1, type: 'nq', k: kind, from: _normId(self.localNexoId), pk: pk, nm: String(self.localDeviceName || '').substring(0, 40) };
      var ph = maskPhone(mp.phone), em = maskEmail(mp.email);
      if (ph) pkt.ph = ph;
      if (em) pkt.em = em;
      pkt.to = _normId(nx); pkt.ts = (kind === 'off' && ts) || Date.now();
      var nn = new Uint8Array(12); try { crypto.getRandomValues(nn); } catch (e) { /* */ }
      pkt.nn = _b64e(nn);
      var kx = self._kxPeers && self._kxPeers.get(pkt.to), kxPk = kx && !kx.cf ? kx.pk : ''; // F-104: la clave que dijo de cerca
      if (kind === 'gone' || kind === 'off') { delete pkt.nm; delete pkt.ph; delete pkt.em; }
      if (kind === 'req') { self._nearNn = self._nearNn || {}; var l = self._nearNn[_normId(nx)] = (self._nearNn[_normId(nx)] || []).slice(-9); l.push(pkt.nn); }
      else if (rnEcho && typeof rnEcho === 'string' && rnEcho.length <= 40) pkt.rn = rnEcho;
      return Promise.resolve(kind === 'req' ? ponExtra(pkt, pkt.to, kxPk ? { clave: kxPk, sella: true, mc: self.net && self.net.comunMarcas ? self.net.comunMarcas(pkt.to, pkt.ts) : '' } : null) : null).then(function() { return e2eSign(new TextEncoder().encode(_nqSigText(pkt))); }).then(function(sg) { if (sg) pkt.qs = _b64e(sg); }, function() {}).then(function() { return pkt.rn ? Promise.resolve(e2eSign(new TextEncoder().encode(_nqSigText(pkt, true)))).then(function(sg2) { if (sg2) pkt.qs2 = _b64e(sg2); }, function() {}) : null; }).then(function() {
        if (kind === 'req' && cancelada(nx, pkt.ts)) throw Object.assign(new Error('cancelada'), { code: 'CANCELADA' }); // dueño 27-12: se canceló mientras se armaba
        var txt = JSON.stringify(pkt);
        return self._sendMessageNative(dev, txt, null).catch(function(e) {
          // 25-12 (fotorenueva): la fila de «cerca» puede apuntar a una dirección ya sin enlace mientras hay otra conexión lista con ese MISMO
          // teléfono (recién borrado y vuelto a agregar). _sendMessageNative solo la busca si es contacto, y aquí aún no lo es: la solicitud se
          // quedaba en NOT_CONNECTED en todos sus reintentos. Se sigue por la conexión lista; el paquete va firmado y dice para quién es.
          var otra = e && e.code === 'NOT_CONNECTED' && typeof self._bleReadyFor === 'function' ? self._bleReadyFor(nx) : null;
          if (!otra || String(otra).toLowerCase() === String(dev).toLowerCase()) throw e;
          console.log('[ADD] Sin enlace con la dirección de la fila de ' + nx + ': la solicitud sigue por su conexión lista'); // i18n-ok: registro
          return self._sendMessageNative(otra, txt, null);
        });
      }).then(function() { agEtapa(nx, ag, 'enviado'); if (kxPk && pkt.x4) valeSale(self, nx, true); if (kind === 'req' && typeof self._cercaSalio === 'function') self._cercaSalio(_normId(nx)); return true; }, function(e) { agEtapa(nx, ag, 'error=' + String((e && e.code) || 'sin_codigo').slice(0, 24)); return false; });
    }).catch(function(e) { agEtapa(nx, ag, 'fallo_e2e=' + String((e && (e.code || e.name)) || 'sin_codigo').slice(0, 24)); return false; });
  },

  // Agregar de verdad a un teléfono cercano (lo que antes hacía el «+» al momento): contacto, su llave y su paquete del kx
  // 9A (23-11): aviso (una vez por NEXO ID y sesión) de que dos teléfonos dicen ser la misma persona
  _nearClash(nx) {
    this._clashSaid = this._clashSaid || new Set();
    if (this._clashSaid.has(nx)) return;
    this._clashSaid.add(nx);
    _showToast(t('near_clash', '⚠️ Dos teléfonos cercanos dicen ser {id}: no se agrega a ninguno. Comparad el número de seguridad en persona.').replace(/\{id\}/g, function() { return nx.toUpperCase(); }), 'warn');
  },

  // S-6 (R-3): deCerca === true solo si quien llama tiene la prueba de cerca de pk (firma para mí con ID de su llave, o la llave dicha
  // por kx directo); aceptar a mano una solicitud sin prueba agrega el contacto pero no apaga el aviso «Agregado sin prueba de cerca»
  _nearAddContact(nx, name, pk, devId, deCerca) {
    var self = this, NX = String(nx).toUpperCase();
    var kxp = self._kxPeers && self._kxPeers.get(nx);
    if (kxp && kxp.cf && !_isBLEContact(NX)) { console.warn('[ADD] ' + nx + ': dos teléfonos dicen ser él: no se agrega'); self._nearClash(nx); return; } // i18n-ok: registro
    if (!_isBLEContact(NX)) {
      _addBLEContact({ deviceUUID: NX, name: name || (kxp && kxp.name) || NX, deviceId: (devId && !/^net:/i.test(String(devId))) ? devId : ((kxp && kxp.deviceId) || null) });
      _vaultGetOrCreateContact(NX, name || NX, name || '');
      if (name || (kxp && kxp.name)) self._notePeerName(NX, name || kxp.name); // F-221: el que dijo él
      if (typeof self._applyNtNow === 'function') self._applyNtNow(NX);
      if (typeof self._offerReinstallMerge === 'function') self._offerReinstallMerge(NX);
    }
    try {
      // S-7: agregarlo de cerca con la clave que se rechazó por internet es aceptarla a sabiendas
      if (pk && deCerca === true) { var csR = _getBLEContacts(), cRj = csR.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }); if (cRj && !cRj.publicKey && cRj.rejectedKey === pk) { delete cRj.rejectedKey; delete cRj.netRej; _saveBLEContacts(csR); if (typeof self._noteSenderKey === 'function') self._noteSenderKey(NX, pk); if (typeof self._netHoldOff === 'function') self._netHoldOff(nx); } }
      if (pk && typeof self._noteSenderKey === 'function') self._noteSenderKey(NX, pk);
      // 8A (23-11): agregarse de cerca, con la misma llave que dijo de cerca, sí confirma una clave que llegó «de oídas»
      // SEG-M4 (22-12): solo con la prueba (deCerca); aceptar a mano sin ella deja la clave «sin verificar» y, si estaba en espera, en espera
      if (pk && deCerca === true) { var csN = _getBLEContacts(), cN = csN.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }); if (cN && cN.pkHearsay && cN.publicKey === pk && kxp && kxp.pk === pk) { var hN = !!cN.netHold; delete cN.pkHearsay; delete cN.pkConflict; delete cN.netHold; delete cN.kv; self._saveContactsNear(csN); if (hN && typeof self._netHoldOff === 'function') self._netHoldOff(nx); } }
      if (kxp && kxp.b2 && kxp.pk === pk && typeof self._notePeerBundle === 'function') self._notePeerBundle(NX, kxp.b2);
      // S9 (dueño 16-12): se guarda la prueba de cerca (la llave que dijo de cerca); sin ella o con otra llave después, el chat avisa
      if (pk && deCerca === true) { var csP = _getBLEContacts(), cP = csP.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }); if (cP && cP.publicKey === pk && cP.nearPk !== pk) { cP.nearPk = pk; cP.nearAt = Date.now(); _saveBLEContacts(csP); } }
    } catch (e) {}
    if (valeFalta(self, nx)) valePende(self, nx); // F-104
    self._reqSave('nexo_req_out', self._reqStore('nexo_req_out').filter(function(x) { return x.id !== nx; }));
    self._reqSave('nexo_req_in', self._reqStore('nexo_req_in').filter(function(x) { return x.id !== nx; }));
    if (typeof self.renderContactsList === 'function') self.renderContactsList();
    // el kx completo (paquete del protocolo 2) para que el cifrado quede listo ya
    var dev = devId || (kxp && kxp.deviceId);
    // 14-12 (diag. 3323): la promesa se cumple cuando el nativo ya tiene su llave de pareja: quien acepta contesta DESPUÉS (guardar →
    // nativo → aceptar). PORQUÉ: si la aceptación salía antes, el otro preguntaba la prueba de vida firmada y la mía iba sin firma.
    // Hermano (revisora 14-12): el kx también sale después de la llave, en los dos lados (el que recibe la aceptación lo manda aquí):
    // al llegarle el kx el otro pregunta firmado, y mi nativo ya tiene con qué firmar. Tope 1,5 s (KEYS_NOW_MAX_MS): nunca se queda sin kx.
    var keysP = self._keysNow();
    if (dev && !/^(lan|net)/i.test(String(dev)) && typeof self._sendKx === 'function') keysP.then(function() { self._sendKx(dev, true, true); }).catch(function() {});
    return keysP;
  },
  _keysNow() { return typeof this._pushKeysNow === 'function' ? this._pushKeysNow() : Promise.resolve(); },

  // Llega un paquete 'nq' por un enlace directo
  // S9: ¿el nq prueba que quien lo manda tiene la privada de su llave y su ID sale de ella? (firma para MÍ, reciente, nonce nuevo)
  _nqProof(p) {
    var self = this;
    if (p) delete p.rnSig; // lo pone SOLO la verificación de qs2, nunca el paquete
    try {
      if (!p || typeof p.qs !== 'string' || p.qs.length > 200 || typeof p.nn !== 'string' || p.nn.length > 40 || !(Number(p.ts) > 0)) return Promise.resolve(false);
      if (_normId(p.to) !== _normId(self.localNexoId) || Math.abs(Date.now() - Number(p.ts)) > NQ_SKEW_MS || typeof crypto === 'undefined' || !crypto.subtle) return Promise.resolve(false);
      return crypto.subtle.importKey('raw', _b64d(p.pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function(k) {
        return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _b64d(p.qs), new TextEncoder().encode(_nqSigText(p)));
      }).then(function(ok) { return ok ? nexoIdMatchesPk(_normId(p.from), p.pk) : false; }).then(function(ok) {
        return !!ok && (typeof self._nonceNew !== 'function' || self._nonceNew('nq|' + _normId(p.from) + '|' + p.nn));
      }).then(function(ok) {
        // F24 c1: segunda firma (qs2) que cubre `rn`, el nonce de la solicitud contestada; los peers viejos verifican solo `qs` (texto de siempre)
        if (!ok || !p.rn || typeof p.qs2 !== 'string' || p.qs2.length > 200) return ok;
        return crypto.subtle.importKey('raw', _b64d(p.pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']).then(function(k) {
          return crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _b64d(p.qs2), new TextEncoder().encode(_nqSigText(p, true)));
        }).then(function(v) { if (v) p.rnSig = true; return ok; }, function() { return ok; });
      }).catch(function() { return false; });
    } catch (e) { return Promise.resolve(false); }
  },

  _onNearReq(deviceId, p, late, proof) {
    var self = this;
    // S9: la prueba se mira UNA vez por paquete (su nonce queda gastado); la vuelta «tarde» (late) trae la ya mirada
    if (proof === undefined) {
      return self._nqProof(p).then(function(ok) {
        return (ok && p.k === 'req' ? leeExtra(p, self.localNexoId) : Promise.resolve(null)).then(function(x) {
          if (x === false) { console.warn('[REQ] ' + _normId(p.from) + ': su vale de cerca no es el que firmó: descartada'); return; } // i18n-ok: registro
          p.x = x; self._onNearReq(deviceId, p, late, !!ok); // F-104: su vale, ya comprobado
        });
      });
    }
    var nx = _normId(p && p.from), pk = p && p.pk;
    if (!NX_RE.test(nx) || typeof pk !== 'string' || !pk || nx === _normId(self.localNexoId)) return;
    if (p.k === 'gone') { if (proof) llegaFuera(nx, pk, p.ts); return; } // F-90
    if (p.k === 'off') { if (proof) llegaCancela(self, nx, pk, p.ts); return; } // dueño 27-12: retira la solicitud que me mandó
    if (p.k !== 'req' && p.k !== 'acc') return;
    // la llave tiene que ser la que ese teléfono dijo de cerca (su kx), y la conexión la suya: si no, es otro hablando por él
    var kxp = self._kxPeers && self._kxPeers.get(nx);
    if (kxp && kxp.pk && kxp.pk !== pk) { console.warn('[ADD] Solicitud de cerca de ' + nx + ' con otra llave: descartada'); return; } // i18n-ok: registro
    if (kxp && kxp.cf) { self._nearClash(nx); return; } // 9A (23-11): dos teléfonos dicen ser él
    var mapped = self._macToNexoId && self._macToNexoId.get(_normMac(deviceId));
    if (mapped && _normId(mapped) !== nx) { console.warn('[ADD] Solicitud de cerca que dice ser de ' + nx + ' por la conexión de ' + _normId(mapped) + ': descartada'); return; } // i18n-ok: registro
    if (p.k === 'req' && proof && typeof p.nn === 'string' && p.nn.length <= 40) { self._nearReqNn = self._nearReqNn || {}; self._nearReqNn[nx] = p.nn; }
    if (proof) meTiene(self, nx, pk, p.ts, p.k === 'req'); // F-90
    if (isBlocked(nx)) { console.log('[BLOQUEO] Solicitud de cerca de ' + nx + ' (bloqueado): descartada'); return; } // F-104: ni se agrega ni se le contesta, aunque yo también se la hubiera mandado
    var name = typeof p.nm === 'string' ? p.nm.trim().substring(0, 40) : '';
    var known = _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; });
    // 08-12 (APK 3246 en rojo, ridsecreto.js): un contacto que quedó SIN clave (ver ble_receive.js, «sin id») no la recibía nunca por aquí
    // —«ya es mi contacto»— y los dos se quedaban sin poder escribirse. Con la MISMA regla que para uno nuevo (la llave que ese teléfono
    // dijo de cerca en su kx, o la de mi solicitud), su solicitud o su aceptación le ponen la clave. Una clave ya guardada no se toca.
    var keyless = !!(known && (!known.publicKey || (_netHeld(known) && known.publicKey === pk))), saidNear = !!(kxp && kxp.pk === pk);
    var agGr = 0; try { agGr = self.groups && typeof self.groups.all === 'function' ? self.groups.all().filter(function(g) { return (g.members || []).indexOf(nx) >= 0; }).length : 0; } catch (x) { /* */ }
    agEtapa(nx, p.k === 'req' ? 'req_llega' : 'acc_llega', 'contacto=' + (known ? (keyless ? 'sin_clave' : 'si') : 'no') + ' grupos_comun=' + agGr + (late ? ' tarde' : '')); // chico 9
    if (p.k === 'req') {
      // ya es mi contacto (me borró, o se repite): le contesto solo
      if (known) {
        if (p.x && p.x.va && typeof self._guardaVale === 'function') self._guardaVale(nx, p.x.va); // F-104
        var sendAcc = !known.publicKey || known.publicKey === pk;
        Promise.resolve(keyless && saidNear && proof ? self._nearAddContact(nx, known.name || name, pk, deviceId, true) : null).then(function() { if (sendAcc) self._sendNear(nx, 'acc', deviceId); }).catch(function() {});
        return;
      }
      var mine = self._nearOut(nx);
      self._nearAuto().then(function(auto) {
        if (_isBLEContact(nx) || isBlocked(nx)) return;
        // los dos se pidieron a la vez (o el simulador): quedan agregados
        // S9 (validador n1): agregar solo (a la vez o el simulador) pide la prueba de posesión; sin ella, a la bandeja (a mano)
        if (proof && (auto || (mine && (!mine.pk || mine.pk === pk)))) {
          Promise.resolve().then(function() { return self._nearAddContact(nx, name, pk, deviceId, true); }).then(function() { if (p.x && p.x.va && typeof self._guardaVale === 'function') self._guardaVale(nx, p.x.va); self._sendNear(nx, 'acc', deviceId); }).catch(function() {});
          if (mine) _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: name });
          return;
        }
        // S-6 (frío): pf = llegó con prueba de posesión y la llave no choca con su kx: aceptarla a mano sí es «de cerca»
        self._onNetRequest({ id: nx, pk: pk, name: name, ph: p.ph || '', em: p.em || '', kind: 'req', rt: proof ? Number(p.ts) : 0, n4: !!p.x, va: (p.x && p.x.va) || null, mc: (p.x && p.x.mc) || null, sd: (p.x && p.x.sd) || null, near: 1, dev: deviceId, pf: proof && (!kxp || !kxp.pk || kxp.pk === pk) ? 1 : 0 });
      });
      return;
    }
    // 'acc': aceptó MI solicitud. Con la misma llave que me dijo de cerca al pedirla → agregado; si no, a la bandeja (confirmar)
    var out = self._nearOut(nx);
    if (known) {
      if (proof && keyless && (saidNear || (out && out.near && out.pk === pk))) self._nearAddContact(nx, known.name || name || (out && out.name) || '', pk, deviceId, true);
      return;
    }
    // F24 (16-12): la aceptación trae SU llave, la prueba de que es suya (`_nqProof`: firma para mí, ID = hash de la llave, nonce nuevo) y el nonce
    // de ESTA solicitud mía (`rn`, firmado). Con eso, si no hay llave «dicha de cerca» con la que comparar, esa llave probada es la de quien
    // aceptó (una ida, sin esperar un kx aparte, que con MTU 23 tardaba hasta ~12 s). Si SÍ hay (mi solicitud o su kx), tiene que ser la misma (S9).
    // Sin `rn` mío (peer viejo, o prueba sin atar a mi solicitud) sigue el camino de antes: se espera su kx, ahora POR EL HECHO.
    var rnOk = !!(proof && p.rn && p.rnSig && self._nearNn && (self._nearNn[nx] || []).indexOf(p.rn) >= 0);
    if (!late && out && out.near && !out.pk && !(kxp && kxp.pk) && !rnOk) {
      self._nearAccT = self._nearAccT || {};
      if (self._nearAccT[nx]) return; // ya se está esperando su kx
      var ask = function() { if (typeof self._sendKx === 'function' && !/^(lan|net)/i.test(String(deviceId))) self._sendKx(deviceId, true, true, true); };
      var w = self._nearAccT[nx] = { t0: Date.now() };
      w.fin = function() {
        if (self._nearAccT[nx] !== w) return;
        clearTimeout(w.cap); clearInterval(w.ask); delete self._nearAccT[nx];
        agEtapa(nx, 'kx_espera', 'ms=' + (Date.now() - w.t0));
        try { self._onNearReq(deviceId, p, true, proof); } catch (e) {}
      };
      w.cap = setTimeout(w.fin, ACC_KX_MAX_MS);
      w.ask = setInterval(function() { if (_isBLEContact(nx)) w.fin(); else ask(); }, ACC_KX_ASK_MS);
      ask();
      return;
    }
    if (proof && out && out.near && (out.pk ? out.pk === pk : (kxp && kxp.pk ? kxp.pk === pk : rnOk))) {
      var trA = self._addTrace && self._addTrace[nx];
      console.log('[ADD] ' + nx + ' aceptó la solicitud de cerca: agregado' + (trA ? ' en ' + Math.round((Date.now() - trA.t0) / 100) / 10 + ' s, cortes del enlace en medio ' + trA.cuts : '')); // i18n-ok: registro
      if (trA) delete self._addTrace[nx];
      self._nearAddContact(nx, name || out.name || '', pk, deviceId, true);
      _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: name || out.name || '' });
      _showToast(t('near_req_accepted', '✅ {name} aceptó tu solicitud: ya es tu contacto').replace(/\{name\}/g, function() { return nombreO(name, out.name); }), 'info');
      return;
    }
    // 02-12 (btcopias.js, MTU 23: su kx tardó ~40 s en llegar, detrás de su foto): la aceptación llegó y su kx no en los ~12 s de
    // espera. Va a la bandeja como antes (se puede confirmar a mano), pero mi solicitud NO se da por contestada: si después llega su kx
    // con ESA MISMA llave, queda agregado solo (`_nearKxArrived`). PORQUÉ: antes se borraba mi solicitud y, al llegar su kx, ya no había
    // con qué compararla: quedábamos a medias para siempre (él con mi llave, yo sin la suya) aunque todo era correcto.
    var waitKx = !!(out && out.near && !out.pk && !(kxp && kxp.pk));
    if (waitKx) {
      self._reqSave('nexo_req_out', self._reqStore('nexo_req_out').map(function(x) { return x.id === nx ? Object.assign({}, x, { accPk: pk, accName: name || x.accName || '', accOk: proof ? 1 : 0 }) : x; }));
      console.log('[ADD] ' + nx + ' aceptó, pero su llave «de cerca» (kx) aún no llega: a la bandeja, y se agrega solo si llega con la misma'); // i18n-ok: registro
    }
    self._onNetRequest({ id: nx, pk: pk, name: name, ph: p.ph || '', em: p.em || '', kind: 'acc', near: 1, dev: deviceId, keepOut: waitKx, pf: proof && (!kxp || !kxp.pk || kxp.pk === pk) ? 1 : 0 });
  },

  // Llega el kx de un teléfono cercano: si me había aceptado antes de que llegara (ver arriba) y la llave es la misma, agregado
  _nearKxArrived(nx) {
    var self = this, out = self._nearOut(nx), kxp = self._kxPeers && self._kxPeers.get(nx);
    var wA = self._nearAccT && self._nearAccT[nx];
    if (wA && kxp && kxp.pk) wA.fin(); // F24: su aceptación esperaba este kx: se decide ya (misma regla S9)
    if (!out || !out.near || !out.accPk || !out.accOk || !kxp || !kxp.pk || kxp.cf || _isBLEContact(nx) || isBlocked(nx)) return; // S9: solo con su prueba de posesión
    if (kxp.pk !== out.accPk) { console.warn('[ADD] ' + nx + ': su kx trae otra llave que su aceptación: sigue en la bandeja'); return; } // i18n-ok: registro
    var trA = self._addTrace && self._addTrace[nx];
    console.log('[ADD] ' + nx + ' aceptó la solicitud de cerca (su kx llegó después, misma llave): agregado' + (trA ? ' en ' + Math.round((Date.now() - trA.t0) / 100) / 10 + ' s, cortes del enlace en medio ' + trA.cuts : '')); // i18n-ok: registro
    if (trA) delete self._addTrace[nx];
    var nm = out.accName || out.name || kxp.name || '';
    self._nearAddContact(nx, nm, out.accPk, kxp.deviceId, true);
    _safeDispatchEvent('nexo:ble:reqAccepted', { id: nx, name: nm });
    _showToast(t('near_req_accepted', '✅ {name} aceptó tu solicitud: ya es tu contacto').replace(/\{name\}/g, function() { return nombreO(nm); }), 'info');
  },
};
