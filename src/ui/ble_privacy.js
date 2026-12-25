// ID Bluetooth rotativo (ronda 2755, plan del dueño punto 4; cálculo en ble_rid.js). Métodos de BLEInterface.
import { t } from './i18n.js';
import { initE2E, e2eMyPublicKey, e2eIdentityDH } from '../vault/e2e_crypto.js';
import { e2eSealControl, e2eOpenControl, e2ePeerC1 } from '../vault/e2e_proto.js'; // S2: la llave v2 va en C1
import { RidBook, ridKey, ridIsToken, ridEpoch, ridEpochSeconds, RID_VISIBLE_MS, ridMyState, ridRotate, ridKey2, ridIsKey, ridNeedsV1 } from './ble_rid.js';
import { _netHeld, _getBLEContacts, _saveBLEContacts, _hasNativeMethod, _safeNativeCall, _normMac, _normId, _isGenericName } from './ble_helpers.js';
import { filaKx } from './ble_fila.js';
import { opApunta, opDesde } from './adj_opciones.js';
import { smApunta, smDesde } from './sello_marcas.js';
import { rtApunta, soApunta } from './sello_oculto.js';
import { pasoVisto, pasoEspera, pasoIntento, pasoPreguntado, pasoYa, pasoDijo } from './ble_borrado.js'; // F-78
import { agEtapa, agCorto } from './agregar_diag.js'; // chico 9

var CHECK_MS = 30000;
// 3012: un NEXO cercano no-contacto que ya dijo quién es se lista al abrir «Agregar» si sigue conectado, si el escaneo lo vio
// hace menos de KX_PEER_SEEN_MS o si lo dijo hace menos de KX_PEER_FRESH_MS
var KX_PEER_SEEN_MS = 60000, KX_PEER_FRESH_MS = 90000;
// 3012: filas «identificando…»: cuánto dura una sin volver a verla, desde cuándo se dice «no responde», y cuántas como mucho
var ANON_ROW_TTL_MS = 12000, ANON_ROW_SLOW_MS = 7000, ANON_ROWS_MAX = 12;
// 3012: tras identificarse uno, a los ANON_PUMP_MS les toca a los que siguen «identificando…» (algo más que ANON_KNOWN_HOLD_MS de ble_relay.js)
var ANON_PUMP_MS = 750;
// 11-12: con «Agregar» abierto se juntan las vistas de este rato y se conecta primero a los de mejor señal (el que está al lado)
var ID_BATCH_MS = 150;

export const BLE_PRIVACY_METHODS = {
  // Arranca con el NEXO ID ya conocido: anuncio y códigos de los contactos; se revisa cada 30 s (contactos nuevos,
  // fin de la visibilidad). El cambio de código de cada época lo hace la parte nativa sola.
  _startPrivacy() {
    var self = this;
    if (!self._ridBook) self._ridBook = new RidBook();
    if (self._privacyTimer) return;
    self._advertise();
    self._privacyTimer = setInterval(function() { self._advertise(); }, CHECK_MS);
  },

  // Sin contactos todavía no hay nada que proteger y hay que poder ser agregado: visible
  _isVisible() {
    return Date.now() < (this._visibleUntil || 0) || _getBLEContacts().length === 0;
  },

  // Pantalla "Agregar" abierta: el NEXO ID se anuncia (como antes) durante RID_VISIBLE_MS o hasta cerrarla
  setVisible(on) {
    this._visibleUntil = on ? Date.now() + RID_VISIBLE_MS : 0;
    this._advertise();
    this._renderVisibleNote();
    if (on) { pasoYa(this); try { this._listKnownNearby(); } catch (e) {} try { this._seedAnonOnOpen(); } catch (e) {} }
  },

  // b (12-12, «Agregar» bimodal 0,5/1,5 s): los NEXO sin reconocer que el escaneo de fondo vio hace < 3 s (relay.anon) salen YA como
  // «identificando…» y se les pregunta quiénes son; antes, con el panel cerrado se tiraban y la fila esperaba al siguiente aviso (1 s).
  _seedAnonOnOpen() {
    var self = this, rel = self.relay, now = Date.now(), added = false;
    if (!rel || !rel.anon || typeof rel.anon.forEach !== 'function') return;
    rel.anon.forEach(function(a) {
      if (!a || !a.tok || !a.deviceId || now - (a.ts || 0) > 3000 || self._anonIsContact(a.deviceId)) return;
      if (self._kxTok && self._kxTok.get(a.tok)) return; // ya dijo quién es: lo pone _listKnownNearby
      self._anonSeen = self._anonSeen || new Map();
      if (!self._anonSeen.has(a.tok)) { self._anonSeen.set(a.tok, { deviceId: a.deviceId, rssi: typeof a.rssi === 'number' ? a.rssi : -100, ts: a.ts, first: now }); added = true; }
      self._identifyNearby(a.deviceId, a.tok);
    });
    if (added && typeof self.renderNewDeviceBar === 'function') self.renderNewDeviceBar();
  },

  // 3012 (registro del teléfono de Marcos, 11-11: Austin se identificó justo con «Agregar» cerrado y al reabrir no salía).
  // Quién dijo ser cada NEXO cercano que NO es contacto (su kx directo): se recuerda un rato aunque «Agregar» esté cerrado.
  _noteKxPeer(deviceId, p) {
    var nx = _normId(p && p.from);
    if (!/^nx[0-9a-z]{8}$/.test(nx) || !deviceId || /^(lan|net)/i.test(String(deviceId))) return;
    pasoDijo(this, deviceId, nx); // F-78
    this._kxPeers = this._kxPeers || new Map();
    var old = this._kxPeers.get(nx) || {};
    var nm = typeof p.nm === 'string' ? p.nm.replace(/[\u0000-\u001f<>]/g, '').trim().substring(0, 40) : '';
    // Decisión del dueño 23-11 (9A, auditoría C-N7): si en la última media hora otro teléfono dijo ser este NEXO ID con OTRA llave, no se
    // pisa la primera (antes ganaba la última: un impostor cerca que dijera ser X antes del «+» quedaba agregado con su llave): se marca
    // el conflicto y no se agrega a ninguno hasta comparar el número de seguridad.
    var npk = (typeof p.pk === 'string' && p.pk) || '';
    var clash = !!(old.pk && npk && old.pk !== npk && Date.now() - (old.ts || 0) < 30 * 60 * 1000);
    if (clash && !old.cf) console.warn('[ADD] Dos teléfonos dicen ser ' + nx + ' con llaves distintas: no se agrega a ninguno'); // i18n-ok: registro
    this._kxPeers.delete(nx);
    this._kxPeers.set(nx, { deviceId: clash ? old.deviceId : deviceId, name: nm || old.name || '', pk: clash ? old.pk : (npk || old.pk || ''), b2: clash ? old.b2 : (p.b2 || old.b2 || null), ts: Date.now(), cf: (clash || old.cf) ? 1 : 0 });
    if (this._kxPeers.size > 60) this._kxPeers.delete(this._kxPeers.keys().next().value);
    if (npk && typeof this._nearKxArrived === 'function') { try { this._nearKxArrived(nx); } catch (e) {} }
    if (npk && typeof this._pushAddKeysIfChanged === 'function') { try { this._pushAddKeysIfChanged(); } catch (e) {} } // diag. 3232: firmar ya la prueba de vida con quien me estoy agregando
    // 3012: sus códigos rotativos (de su clave): la próxima vez que el escaneo lo vea se reconoce sin conectar
    var self = this;
    // la fila «identificando…» de ESTA dirección ya sobra (si dijo quién es por otra dirección, la quita _anonResolved por código)
    if (self._anonSeen) self._anonSeen.forEach(function(a, tok) { if (_normMac(a.deviceId) === _normMac(deviceId)) { if (self._addPending && self._addPending.tok === tok) self._addPending.nx = nx; self._anonSeen.delete(tok); } });
    if (old.pk !== self._kxPeers.get(nx).pk || !self._kxTok) self._kxTokRefresh(true);
    if (self._addPending && self._addPending.nx === nx && Date.now() - self._addPending.ts < 30000) { self._addPending = null; setTimeout(function() { try { self._addNewDevice(nx); } catch (e) {} }, 50); }
    // 09-12 (fila, addlento): si alguien espera hueco, este suelta YA el suyo y se lo da (ble_fila.js); si no, el bombeo de siempre
    if (filaKx(self, deviceId, nx)) return;
    // con muchos cerca no caben todas las conexiones a la vez: en un momento este suelta la suya y les toca a los que esperan
    if (!self._anonPumpT && self._anonSeen && self._anonSeen.size) self._anonPumpT = setTimeout(function() { self._anonPumpT = null; try { self._anonPump(); } catch (e) {} }, ANON_PUMP_MS);
  },

  // 3012: turno de los que siguen «identificando…» (los más cercanos primero), sin esperar a que el escaneo vuelva a verlos
  _anonPump() {
    var self = this;
    if (!(Date.now() < (self._visibleUntil || 0))) return;
    self._anonRows().forEach(function(a) { self._identifyNearby(a.deviceId, a.tok); });
  },

  // Al abrir «Agregar»: (1) salen YA los NEXO cercanos no-contacto de los que ya se sabe quiénes son (siguen conectados o se
  // vieron hace poco); (2) a los conectados que aún no dijeron quiénes son, se les pregunta ahora.
  _listKnownNearby() {
    var self = this, now = Date.now();
    var readyDev = function(dev) { var st = dev && self._getDeviceState ? self._getDeviceState(dev) : null; return !!(st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready')); };
    (self._kxPeers || new Map()).forEach(function(k, nx) {
      if (_getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; })) return;
      var near = self.relay && self.relay.nearby && self.relay.nearby.get(nx);
      var alive = readyDev(k.deviceId) || (near && now - near.ts < KX_PEER_SEEN_MS) || (k.seen && now - k.seen < KX_PEER_SEEN_MS) || now - k.ts < KX_PEER_FRESH_MS;
      if (!alive) return;
      self.onDeviceFound({ id: (readyDev(k.deviceId) || !near) ? k.deviceId : near.deviceId, name: k.name || '', rssi: -60, nexoId: nx.toUpperCase() });
    });
    if (self._deviceStates && typeof self._deviceStates.forEach === 'function') self._deviceStates.forEach(function(v, dev) {
      if (/^(lan|net)/i.test(String(dev)) || !(v && (v.state === 'ready_to_chat' || v.state === 'notifications_ready'))) return;
      var nx = _normId(self._macToNexoId.get(_normMac(dev)) || '');
      if (nx && (_getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }) || (self._kxPeers && self._kxPeers.has(nx)))) return;
      self._askWho(dev, 'al abrir Agregar');
    });
  },

  // 3012 (regla del dueño 11-11: «cualquiera que tiene NEXO debe aparecer al instante en un escaneo»): la app le deja al nativo
  // su «tarjeta» (el kx sin el paquete de claves) para que conteste «quién soy» aunque la app duerma o esté cerrada (nativeKx)
  _syncKxCard() {
    var self = this, pl = self.nativePlugin;
    if (!pl || !_hasNativeMethod(pl, 'setKxCard') || typeof self._kxPacketBase !== 'function') return;
    var pkt = self._kxPacketBase();
    if (!pkt) return;
    pkt.nk = 1;
    // Seguridad 07-12: la tarjeta lleva la firma (ble_keys._kxSign) ya hecha aquí; se rehace si cambia o cada 5 min (su marca de tiempo)
    var base = JSON.stringify(pkt), now = Date.now();
    if (base === self._kxCardBase && now - (self._kxCardAt || 0) < 300000) return;
    self._kxCardBase = base; self._kxCardAt = now;
    var signP = typeof self._kxSign === 'function' ? self._kxSign(pkt) : Promise.resolve(pkt);
    signP.then(function() {
      var card = JSON.stringify(pkt);
      self._kxCardSent = card;
      return _safeNativeCall(pl, 'setKxCard', { card: card });
    }).catch(function() { self._kxCardSent = null; self._kxCardBase = null; });
  },

  // 3012: códigos rotativos de los NEXO cercanos NO-contacto que ya dijeron quiénes son (su kx trae la clave pública, y de ella
  // salen sus códigos): al volver a verlos en el escaneo se reconocen SIN conectar (aunque cambien de dirección).
  _kxTokRefresh(force) {
    var self = this, e = ridEpoch();
    if (!self._kxPeers || !self._kxPeers.size || !self._ridBook) return Promise.resolve();
    if (!force && self._kxTokEpoch === e) return Promise.resolve();
    if (self._kxTokBusy) return self._kxTokBusy;
    var list = []; self._kxPeers.forEach(function(k, nx) { if (k.pk) list.push([nx, k.pk]); });
    self._kxTokBusy = (async function() {
      var m = new Map();
      for (var i = 0; i < list.length; i++) {
        var toks = await self._ridBook.tokensFor(list[i][1]).catch(function() { return []; });
        toks.forEach(function(tk) { m.set(tk, list[i][0]); });
      }
      self._kxTok = m; self._kxTokEpoch = e;
    })().then(function() { self._kxTokBusy = null; self._anonResolved(); }, function() { self._kxTokBusy = null; });
    return self._kxTokBusy;
  },

  // Un anónimo visto en el escaneo resultó ser alguien que ya dijo quién es: fuera su fila «identificando…»; y si el usuario
  // había tocado «+» en esa fila, se agrega ahora
  _anonResolved() {
    var self = this, changed = false, addNx = null;
    if (!self._anonSeen || !self._kxTok) return;
    self._anonSeen.forEach(function(a, tok) {
      var nx = self._kxTok.get(tok);
      if (!nx) return;
      self._anonSeen.delete(tok); changed = true;
      if (self._addPending && self._addPending.tok === tok && Date.now() - self._addPending.ts < 30000) addNx = nx;
      var kp = self._kxPeers && self._kxPeers.get(nx);
      if (kp && Date.now() < (self._visibleUntil || 0) && !_getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; }))
        self.onDeviceFound({ id: a.deviceId, name: kp.name || '', rssi: a.rssi, nexoId: nx.toUpperCase() });
    });
    if (changed && typeof self._newBarSoon === 'function') self._newBarSoon(); // 3184: agrupado
    if (addNx) { self._addPending = null; try { self._addNewDevice(addNx); } catch (e) {} }
  },

  // ¿Esta dirección es de un CONTACTO (ya dijo quién es por esta conexión)? Pasa con un contacto del que aún no se tiene la clave
  // o que la cambió (su código rotativo no se reconoce): no es «alguien por agregar», no lleva fila «identificando…»
  _anonIsContact(deviceId) {
    var nx = _normId(this._macToNexoId.get(_normMac(deviceId)) || '');
    return !!nx && _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; });
  },

  // Filas «NEXO cercano · identificando…» para la lista de «Agregar» (ble_ui.renderNewDeviceBar): las más cercanas primero
  _anonRows() {
    var self = this, now = Date.now(), out = [];
    if (!self._anonSeen || !(now < (self._visibleUntil || 0))) return out;
    self._anonSeen.forEach(function(a, tok) {
      if (now - a.ts > ANON_ROW_TTL_MS || self._anonIsContact(a.deviceId)) { self._anonSeen.delete(tok); return; }
      out.push({ tok: tok, deviceId: a.deviceId, rssi: a.rssi, waiting: now - a.first > ANON_ROW_SLOW_MS, pending: !!(self._addPending && self._addPending.tok === tok) });
    });
    out.sort(function(x, y) { return (y.rssi || -100) - (x.rssi || -100); });
    return out.slice(0, ANON_ROWS_MAX);
  },

  // El usuario tocó «+» en una fila que aún no dijo quién es: se le pregunta ya y se agrega en cuanto conteste
  _addAnon(tok) {
    var self = this, a = self._anonSeen && self._anonSeen.get(tok);
    if (!a) return;
    self._addPending = { tok: tok, ts: Date.now() };
    if (self._idAsked) self._idAsked.delete(a.deviceId);
    if (self._whoAsked) self._whoAsked.delete(_normMac(a.deviceId)); // lo pide el usuario: se le pregunta ya, sin freno
    pasoYa(self, a.deviceId); // F-78: sin esperar
    self._identifyNearby(a.deviceId, tok);
    if (typeof self.renderNewDeviceBar === 'function') self.renderNewDeviceBar();
  },

  // Pregunta «quién eres» (kx con petición) por una conexión lista; como mucho una vez cada 3 s por conexión
  _askWho(deviceId, why) {
    var self = this, now = Date.now(), nd = _normMac(deviceId);
    if (!deviceId || /^(lan|net)/i.test(String(deviceId)) || typeof self._sendKx !== 'function') return;
    self._whoAsked = self._whoAsked || new Map();
    // cada 3 s las primeras veces; si no contesta (su app duerme), cada 15 s: no se le martilla
    var wa = self._whoAsked.get(nd) || { ts: 0, n: 0 };
    if (now - wa.ts < (wa.n < 3 ? 3000 : 15000)) return;
    self._whoAsked.set(nd, { ts: now, n: wa.n + 1 }); if (self._whoAsked.size > 200) self._whoAsked.delete(self._whoAsked.keys().next().value);
    if (self.relay && typeof self.relay.noteAsked === 'function') self.relay.noteAsked(deviceId);
    pasoPreguntado(self, deviceId); // F-78
    console.log('[ADD] NEXO cercano sin reconocer (' + deviceId + '): se le pregunta quién es' + (why ? ' (' + why + ')' : ''));
    self._sendKx(deviceId, true, true, true); // 3012: ligero (solo «quién eres»)
  },

  // Una conexión quedó lista y no se sabe de quién es: si «Agregar» está abierto (o se conectó justo para saber quién es),
  // se le pregunta YA. Antes solo se preguntaba al volver a verlo en el escaneo, ≥ 10 s después (registro de Marcos: 11 s por teléfono).
  _linkReadyUnknown(deviceId) {
    var self = this, nd = _normMac(deviceId), now = Date.now();
    if (!deviceId || /^(lan|net)/i.test(String(deviceId)) || self._knownHere(deviceId)) return;
    var wanted = self._idWant && now - (self._idWant.get(nd) || 0) < 30000;
    if (!wanted && !(now < (self._visibleUntil || 0))) return;
    self._askWho(deviceId, 'recién conectado');
    // el kx puede perderse (enlace recién hecho): una segunda vez si sigue sin saberse
    setTimeout(function() { if (!self._macToNexoId.get(nd) && Date.now() < (self._visibleUntil || 0)) self._askWho(deviceId, 'otra vez'); }, 3200);
  },

  // Falla real del dueño (12-12 00:05, APK 3318: la tablet y el S24 se borraron los dos y en «Agregar» no se veían): la dirección
  // seguía apuntada como del contacto BORRADO (_macToNexoId no se limpia al borrar) y esto la daba por «ya se sabe quién es»: la
  // conexión hecha «para saber quién es» no preguntaba y caía a los ~10 s sin kx. Solo cuenta como sabido un contacto o quien ya
  // dijo quién es (_kxPeers, con su nombre); un NEXO ID suelto (de un borrado, o de un anuncio «visible para agregar») no.
  _knownHere(deviceId) {
    var nx = _normId(this._macToNexoId.get(_normMac(deviceId)) || '');
    if (!nx) return false;
    if (this._kxPeers && this._kxPeers.has(nx)) return true;
    return _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; });
  },

  // Con «Agregar» abierto, un NEXO que no es contacto y aún no dijo quién es (sin nombre): se le pregunta (conectado) o se conecta
  // para preguntarle. Antes, el que anunciaba su NEXO ID salía como «NEXO XXXX» sin nombre hasta que otro motivo abría un enlace.
  _strangerSeen(deviceId, nx) {
    var self = this;
    if (!deviceId || !nx || /^(lan|net)/i.test(String(deviceId)) || !(Date.now() < (self._visibleUntil || 0))) return;
    if (self._knownHere(deviceId)) return;
    // CI rojo #3321 (reconecta.js S17): el NEXO ID del anuncio ya es de un contacto (o ya dijo quién es) aunque su dirección no conste
    // (p. ej. la que falló la firma de pareja): no se le conecta «para saber quién es» en cada avistamiento (25 llamadas por minuto)
    var n = _normId(nx);
    if ((self._kxPeers && self._kxPeers.has(n)) || _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === n; })) return;
    // y no a la primera: si en 1,5 s ya se enlazó (el usuario tocó «+», o él nos llamó) o ya salió su nombre, no se abre otra
    // conexión «de paso» (la que se abría al verlo competía con la de agregar y su caída hacía llamar una vez de más: S17)
    self._strangerT = self._strangerT || new Map();
    var nd = _normMac(deviceId);
    if (self._strangerT.has(nd)) return;
    self._strangerT.set(nd, setTimeout(function() {
      self._strangerT.delete(nd);
      if (!(Date.now() < (self._visibleUntil || 0)) || self._knownHere(deviceId)) return;
      if (self.connectedDevices && self.connectedDevices.has(deviceId)) return;
      var f = self.foundDevices && self.foundDevices.get(n);
      if (f && !_isGenericName(f.name)) return;
      if ((self._kxPeers && self._kxPeers.has(n)) || _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === n; })) return;
      self._identifyNearby(deviceId, null);
    }, 1500));
  },

  _renderVisibleNote() {
    var el = typeof document !== 'undefined' && document.getElementById('ble-visible-note');
    if (!el) return;
    el.textContent = Date.now() < (this._visibleUntil || 0) ? t('ble_visible_note', 'Visible para agregar mientras esta pantalla esté abierta') : '';
  },

  // ===== RID v2 (seguridad 07-12; ble_rid.js «RID v2») =====
  // Mi llave v2 de ahora (hex 64) o null (sin identidad aún). Se cachea por (clave, sal, g).
  _ridMyKey2() {
    var self = this, pk = e2eMyPublicKey(), st = ridMyState(), sig = pk + '|' + st.s + '|' + st.g;
    if (!pk) return Promise.resolve(null);
    if (self._rk2 && self._rk2.sig === sig) return self._rk2.p;
    var p = e2eIdentityDH(pk).then(function(dh) { return ridKey2(dh, st.s, st.g); }).catch(function() { return null; });
    self._rk2 = { sig: sig, p: p, g: st.g };
    return p;
  },
  // La llave que se anuncia ahora: v2, salvo que algún contacto aún pueda tener una build sin ella (ridNeedsV1: entonces v1, como antes)
  _ridAdvKey() {
    var self = this;
    return initE2E().then(function() {
      var v1 = (typeof window !== 'undefined' && window.NEXO_RID_V1_ONLY) || ridNeedsV1(_getBLEContacts(), ridMyState());
      return v1 ? ridKey(e2eMyPublicKey()) : self._ridMyKey2();
    }).catch(function() { return null; });
  },
  // Seguridad 07-12 (hueco 4): ¿el destino abre los metadatos de un archivo sellados en xs (tipo, medidas, páginas…)? Lo dice su llave
  // v2 (r2: misma build que lo entiende); a una build anterior le van en claro como antes
  _metaSealOk(nexoId) {
    var nx = _normId(nexoId);
    return _getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx && c.r2 === 1; });
  },
  // Llave para la marca del Wi-Fi local (lan.js): la v2, o null si aún hay que seguir con la marca v1 (algún contacto con build vieja)
  _ridLanKey() {
    var self = this;
    return initE2E().then(function() {
      if ((typeof window !== 'undefined' && window.NEXO_RID_V1_ONLY) || ridNeedsV1(_getBLEContacts(), ridMyState())) return null;
      return self._ridMyKey2();
    }).catch(function() { return null; });
  },
  // Para el kx a un contacto ACEPTADO: mi llave v2 cifrada para él (E1: solo él la abre y sabe que es mía) y qué generación de la suya
  // tengo. {} si no es contacto aceptado (a un desconocido no se le da nada).
  _ridKxFields(peerNx) {
    var self = this, nx = _normId(peerNx);
    if ((typeof window !== 'undefined' && window.NEXO_RID_V1_ONLY) || !nx) return Promise.resolve({});
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.publicKey || c.pendingKey || _netHeld(c)) return Promise.resolve({}); // S-7
    var g = ridMyState().g;
    return self._ridMyKey2().then(function(k) {
      if (!k) return {};
      // S2 (seguridad 3341, condición 4): en C1 (atada a mí, a él y a la hora; antes en el protocolo 1: se podía devolver o repetir)
      return e2eSealControl('k2', _normId(self.localNexoId), nx, c.publicKey, { k: k, g: g, xa: opDesde(), sm: smDesde(), so: 1, rt: 1 }).then(function(enc) {
        var o = { k2: enc };
        if (typeof c.rk2g === 'number') o.rg = c.rk2g;
        return o;
      });
    }).catch(function() { return {}; });
  },
  // kx directo de un contacto: su llave v2 (si la trae y se abre con SU clave aceptada), si entiende la v2 y qué llave mía tiene.
  // Devuelve una promesa con true si hay que mandarle mi kx (no tiene mi llave de ahora).
  _ridNoteKx(p) {
    var self = this, nx = _normId(p && p.from);
    if (!/^nx[0-9a-z]{8}$/.test(nx) || !p.pk) return Promise.resolve(false);
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c && p.r2) { // aún no es contacto (al agregarse, el kx llega antes): se recuerda y se aplica al crearlo (_ridContactAdded)
      self._rk2Known = self._rk2Known || new Map();
      self._rk2Known.delete(nx); self._rk2Known.set(nx, p);
      if (self._rk2Known.size > 100) self._rk2Known.delete(self._rk2Known.keys().next().value);
    }
    if (!c || !c.publicKey || c.pendingKey || c.publicKey !== p.pk) return Promise.resolve(false);
    // S2 (condición 4): C1 de SU clave guardada, para mí, no repetida y más nueva que la que ya tengo (una vieja repetida no hace volver
    // atrás); el E1 solo de quien aún no habla C1 y nunca con MI propia llave dentro (un E1 mío devuelto «de él»)
    var mine = null;
    var open = (typeof p.k2 === 'string' && p.k2.length < 1000 && !(typeof window !== 'undefined' && window.NEXO_RID_V1_ONLY))
      ? Promise.resolve(self._ridMyKey2()).catch(function() { return null; }).then(function(m) {
        mine = m;
        return e2eOpenControl('k2', nx, _normId(self.localNexoId), p.k2, { fromPub: c.publicKey, c1: e2ePeerC1(nx) });
      }).then(function(r) { return r && r.obj ? Object.assign({}, r.obj, { _ts: r.ts }) : null; }).catch(function() { return null; })
      : Promise.resolve(null);
    return open.then(function(o) {
      var cs = _getBLEContacts(), cc = cs.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
      if (!cc || cc.publicKey !== p.pk) return false;
      var changed = false;
      if (o && mine && o.k === mine) { console.warn('[RID] Llave v2 de ' + nx + ' que es la MÍA (paquete devuelto): descartada'); o = null; }
      if (o && o._ts > 0 && cc.rk2ts > 0 && o._ts <= cc.rk2ts) o = null; // vieja (repetida): no vuelve atrás
      if (o && ridIsKey(o.k) && o.g >= 0) {
        if (o._ts > 0 && cc.rk2ts !== o._ts) { cc.rk2ts = o._ts; changed = true; }
        if (cc.rk2 !== o.k || cc.rk2g !== Number(o.g)) { cc.rk2 = o.k; cc.rk2g = Number(o.g); changed = true; }
        if (cc.r2 !== 1) { cc.r2 = 1; changed = true; }
        if (o._ts > 0 && opApunta(cc, p.pk, o.xa, o._ts)) changed = true; // ¿sella siempre las opciones de sus adjuntos?
        if (o._ts > 0 && smApunta(cc, p.pk, o.sm, o._ts)) changed = true; // ¿desde cuándo pone el segundo sello?
        if (o._ts > 0 && rtApunta(cc, p.pk, o.rt)) changed = true; // ¿entiende el reto que no dice quién pregunta?
        if (o._ts > 0 && soApunta(cc, p.pk, o.so)) changed = true; // ¿dice quién es también cuando va por otro teléfono?
      } else if (!p.r2 && !p.nk && cc.r2 !== 1 && (!cc.r1 || Date.now() - cc.r1 > 3600000)) { cc.r1 = Date.now(); changed = true; } // build vieja (sin r2)
      if (typeof p.rg === 'number' && cc.myg !== p.rg) { cc.myg = p.rg; changed = true; }
      if (changed) {
        _saveBLEContacts(cs);
        if (self._ridBook) self._ridBook.refresh(_getBLEContacts(), true).catch(function() {});
        self._advertise();
        if (self.lan && typeof self.lan.refreshTokens === 'function') self.lan.refreshTokens(true).catch(function() {});
      }
      // Entiende la v2 (p.r2) y no tiene mi llave de ahora: se le manda (la respuesta normal al kx ya la lleva si sale)
      return !!(p.r2 && !(typeof window !== 'undefined' && window.NEXO_RID_V1_ONLY) && cc.myg !== ridMyState().g);
    });
  },
  // Contacto recién creado (agregarlo, su primer mensaje, una tarjeta; lo llama ble_keys `_applyFxKnown`): su kx de antes, si lo hubo, y
  // mi llave por su enlace listo (al agregarse los dos kx salen ANTES de ser contactos: sin esto nadie la mandaba hasta otra conexión)
  _ridContactAdded(nexoId) {
    var self = this, nx = _normId(nexoId);
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
    var p = self._rk2Known && self._rk2Known.get(nx);
    if (p) { self._rk2Known.delete(nx); self._ridNoteKx(p).catch(function() {}); }
    // S2 (btcopias rojo #3375, 14-12): main_chats llama esto con CADA mensaje recibido (no solo al crear el contacto) y cada vez salía
    // un kx ligero (~850 letras, ~40 trozos con MTU 23) justo detrás del acuse: los acuses tardaban 3–4 s y A mandaba copias de más.
    // Solo si aún no tiene mi llave de ahora (su kx dice qué generación tiene: myg) y, si no se sabe, como mucho una vez cada 30 s.
    var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (c && c.myg === ridMyState().g) return;
    var at = self._ridAddedAt || (self._ridAddedAt = new Map()), now = Date.now();
    if (now - (at.get(nx) || 0) < 30000) return;
    at.set(nx, now);
    if (at.size > 200) at.delete(at.keys().next().value);
    setTimeout(function() { self._ridKxLinked(function(n) { return n === nx; }); }, 300);
  },
  // kx ligero (con mi llave) a los enlaces listos de los contactos que cumplan `want`
  _ridKxLinked(want) {
    var self = this, sent = {};
    if (!self._macToNexoId || typeof self._macToNexoId.forEach !== 'function' || typeof self._sendKx !== 'function') return;
    self._macToNexoId.forEach(function(nx, mac) {
      var n = _normId(nx), st = self._getDeviceState ? self._getDeviceState(mac) : null;
      if (sent[n] || !want(n) || !(st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready'))) return;
      if (!_getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === n && c.publicKey && !c.pendingKey && !_netHeld(c); })) return;
      sent[n] = 1; self._sendKx(mac, false, true, true);
    });
  },
  // Borré un contacto: llave v2 nueva (él tenía la vieja); a los demás les llega en su siguiente kx
  _ridRotate(why) {
    if (/^unido/.test(String(why || ''))) return; // el mismo contacto con NEXO ID nuevo (reinstalado): no es borrar a nadie
    var g = ridRotate();
    console.log('[BLEInterface] Código rotativo: llave nueva (contacto borrado, generación ' + g + ')');
    this._advertise();
    // a los contactos enlazados ahora, la llave nueva ya (kx ligero): no tienen que esperar a otra conexión para reconocerme
    this._ridKxLinked(function() { return true; });
  },

  _advertise() {
    var self = this;
    if (!self.localNexoId) return Promise.resolve();
    if (self._ridBook) self._ridBook.refresh(_getBLEContacts()).catch(function() {});
    return self._ridAdvKey().then(function(key) {
      try { self._syncKxCard(); } catch (eC) {} // 3012: «quién soy» para que el nativo conteste con la app dormida
      var visible = self._isVisible();
      // Sin contactos: visible "para siempre" hasta que haya alguno (se revisa cada 30 s)
      var until = visible ? Math.max(self._visibleUntil || 0, Date.now() + CHECK_MS * 3) : 0;
      var sig = [self.localNexoId, key, visible].join('|');
      if (sig === self._advSig && (!visible || until - (self._advUntil || 0) < CHECK_MS * 2)) return;
      self._advSig = sig; self._advUntil = until;
      if (!self.nativePlugin || !_hasNativeMethod(self.nativePlugin, 'setAdvertisingData')) return;
      if (self._advVisibleLog !== visible) { self._advVisibleLog = visible; console.log('[BLEInterface] Anuncio: ' + (!key ? 'NEXO ID (sin clave aún)' : visible ? 'NEXO ID (visible para agregar)' : 'código rotativo')); }
      var args = { nexoId: self.localNexoId };
      if (key) { args.ridKey = key; args.visibleUntil = until; args.epochS = ridEpochSeconds(); }
      return _safeNativeCall(self.nativePlugin, 'setAdvertisingData', args).catch(function() {});
    });
  },

  // Lo que llega del escaneo: NEXO ID (visible o build anterior) tal cual; un código rotativo se traduce si es de
  // un contacto; si no, es un NEXO anónimo (Jump y Fénix pueden conectar con él y saber quién es al conectar).
  // Devuelve el NEXO ID a usar o null si no hay que seguir.
  _identifyNearby(deviceId, tok) {
    var self = this, now = Date.now();
    self._idAsked = self._idAsked || new Map();
    if (!deviceId) return;
    var st = self._getDeviceState ? self._getDeviceState(deviceId) : null;
    var ready = st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready');
    // 3012: ya conectado → si ya dijo quién es, a la lista (sin volver a preguntar); si no, se le pregunta (con su propio
    // freno), sin esperar los 10 s del intento de conexión
    if (ready) {
      var nxK = _normId(self._macToNexoId.get(_normMac(deviceId)) || '');
      var kp = nxK && self._kxPeers ? self._kxPeers.get(nxK) : null;
      if (kp) {
        if (!_getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === nxK; })) self.onDeviceFound({ id: deviceId, name: kp.name || '', rssi: -60, nexoId: nxK.toUpperCase() });
        return;
      }
      self._askWho(deviceId);
      return;
    }
    if (now - (self._idAsked.get(deviceId) || 0) < 10000) return;
    // F-78: con «Agregar» abierto, ya se le preguntó hace poco (por esta dirección o por la que tenía antes): sigue en la lista, sin conectar
    if (now < (self._visibleUntil || 0) && pasoEspera(self, deviceId)) return;
    // 3012: el mismo código por otra dirección (el teléfono cambió de dirección): una sola conexión por código a la vez
    if (tok) {
      self._idTok = self._idTok || new Map();
      var it = self._idTok.get(tok);
      if (it && it.mac !== _normMac(deviceId) && now - it.ts < 12000) return;
      self._idTok.set(tok, { mac: _normMac(deviceId), ts: now }); if (self._idTok.size > 200) self._idTok.delete(self._idTok.keys().next().value);
    }
    self._idAsked.set(deviceId, now); if (self._idAsked.size > 300) self._idAsked.delete(self._idAsked.keys().next().value);
    self._idWant = self._idWant || new Map();
    self._idWant.set(_normMac(deviceId), now); if (self._idWant.size > 200) self._idWant.delete(self._idWant.keys().next().value);
    // 11-12 (addlento rojo en CI #3262 y #3291: Austin, junto a Marcos, salía el ÚLTIMO de 9): con «Agregar» abierto, los huecos de
    // la primera tanda se los llevaban los que el escaneo veía primero, no los más cercanos. Se juntan las vistas de un momento
    // (ID_BATCH_MS) y se conecta primero a los de mejor señal: el que está al lado (el que se quiere agregar) sale en la primera tanda.
    if (now < (self._visibleUntil || 0)) {
      self._idBatch = self._idBatch || new Map();
      self._idBatch.set(_normMac(deviceId), deviceId);
      if (!self._idBatchT) self._idBatchT = setTimeout(function() { self._idBatchT = null; try { self._idBatchRun(); } catch (e) {} }, ID_BATCH_MS);
      return;
    }
    self._idConnect(deviceId);
  },

  _idBatchRun() {
    var self = this, rel = self.relay, b = self._idBatch;
    self._idBatch = null;
    if (!b || !b.size) return;
    var rssi = function(d) { var a = rel && rel.anon && rel.anon.get(_normMac(d)); return a && typeof a.rssi === 'number' ? a.rssi : -100; };
    Array.from(b.values()).sort(function(x, y) { return rssi(y) - rssi(x); }).forEach(function(d) { self._idConnect(d); });
  },

  _idConnect(deviceId) {
    var self = this;
    var ok = !!(self.relay && typeof self.relay._connectAnon === 'function' && self.relay._connectAnon(deviceId));
    if (ok) pasoIntento(self, deviceId);
    if (ok) console.log('[ADD] NEXO cercano sin reconocer (' + deviceId + '): conectando para saber quién es');
    else if (self._idAsked) self._idAsked.delete(deviceId); // sin hueco ahora: se reintenta en la próxima vista o en el turno (fila)
    var agNx = self._macToNexoId && self._macToNexoId.get(_normMac(deviceId)); // revisora 19:12 (1): con el nx si ya se sabe
    agEtapa(deviceId, ok ? 'identificando' : 'identificar_sin_hueco', agNx ? 'nx=' + agCorto(agNx) : ''); // chico 9 (por enlace)
  },

  _ridFound(data, retry) {
    var self = this, tok = data.nexoId || '';
    if (!ridIsToken(tok)) return tok;
    if (!self._ridBook) self._ridBook = new RidBook();
    var nx = self._ridBook.lookup(tok);
    if (nx) return String(nx).toUpperCase();
    if (!retry) {
      // La lista puede estar desfasada (época nueva, contacto recién agregado): se rehace y se mira otra vez
      self._ridBook.refresh(_getBLEContacts()).then(function() { return self._kxTokRefresh(); }).then(function() {
        if (self._ridBook.lookup(tok)) self._onScanFound(data, true);
        else {
          // 3012: ¿es un NEXO no-contacto que ya dijo quién es (su código sale de la clave que dijo)? Se reconoce sin conectar
          var knx = self._kxTok ? self._kxTok.get(tok) : null, kp = knx && self._kxPeers ? self._kxPeers.get(knx) : null;
          if (kp) {
            kp.seen = Date.now(); kp.deviceId = data.deviceId;
            if (self.relay && typeof self.relay.noteSeen === 'function') self.relay.noteSeen(knx, data.deviceId, data.rssi);
            if (self._anonSeen) self._anonSeen.delete(tok);
            if (Date.now() < (self._visibleUntil || 0) && !_getBLEContacts().some(function(c) { return _normId(c.nexoId || c.deviceUUID) === knx; }))
              self.onDeviceFound({ id: data.deviceId, name: kp.name || '', rssi: data.rssi, nexoId: knx.toUpperCase() });
            return;
          }
          // 3012 (regla del dueño): con «Agregar» abierto, TODO NEXO cercano sale al instante: primero como «identificando…»
          // (el anuncio no dice quién es) y en cuanto contesta, con su nombre
          if (Date.now() < (self._visibleUntil || 0) && !self._anonIsContact(data.deviceId)) {
            self._anonSeen = self._anonSeen || new Map();
            var prevA = self._anonSeen.get(tok);
            self._anonSeen.set(tok, { deviceId: data.deviceId, rssi: typeof data.rssi === 'number' ? data.rssi : -100, ts: Date.now(), first: prevA ? prevA.first : Date.now() });
            if (!prevA && typeof self._newBarSoon === 'function') self._newBarSoon(); // 3184: agrupado (en una multitud, cientos)
          }
          pasoVisto(self, data.deviceId, data.rssi); // F-78
          if (self.relay && typeof self.relay.noteAnon === 'function') self.relay.noteAnon(data.deviceId, tok, data.rssi);
          // Ronda 2764 (informe del dueño: tras borrar contactos "no los ve"): con "Agregar" abierto, saber quién es este
          // NEXO que no reconozco (sigue teniéndome como contacto y no anuncia su NEXO ID): su kx lo dice y sale en la lista
          if (Date.now() < (self._visibleUntil || 0)) self._identifyNearby(data.deviceId, tok);
        }
      }).catch(function() {});
      return null;
    }
    return null;
  },
};
