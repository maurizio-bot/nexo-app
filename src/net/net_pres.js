import { _nid, _utf8, _b64, _unb64, _cat, _rnd, _scalar, _event } from './net_link_shared.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { hmac } from '@noble/hashes/hmac.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { p256 } from '@noble/curves/nist.js';
import { e2eSign } from '../vault/e2e_crypto.js';
import { e1Retired } from '../vault/e2e_proto.js'; // P5·S5 (#13): tras el corte del protocolo 1, presencia solo firmada
import { isBlocked } from '../ui/bloqueo.js';
import { _netHeldNx, _getBLEContacts } from '../ui/ble_helpers.js';
import { COMUN_MS, cuentaComunes, marcas } from '../core/senal/comun.js'; // F-104
// Métodos de NetLink: AVISO DE PRESENCIA (docs/PRESENCIA_RELES.md, aprobado por el dueño 06-12; diag. S24 3229: 465 saludos/h de un
// teléfono, relés «too many gift wraps», textos 173 s «en espera»). Antes «estoy en línea» era UN saludo por contacto (a todos al
// volver, cada minuto a los en línea y contestando cada saludo): los sobres crecían con la lista. Ahora es UN aviso por persona:
//  - sobre REEMPLAZABLE (NIP-33, kind 30078, d = «nx»): el relé guarda solo el último;
//  - firmado con una clave que sale de mi LLAVE DE PRESENCIA y de la ventana de 6 h (rota: el relé no sabe quién es ni puede unir
//    ventanas); cifrado (AES-GCM) con la misma llave. Solo mis contactos la tienen: va en mis saludos y, una vez, en el primer mensaje
//    a cada contacto (pk; hp = «la tuya que tengo», para pedirla de nuevo si cambió);
//  - lleva lo mismo que el saludo (dónde leo, token, onion, build…) y v = 1 a la vista / 0 al irme;
//  - sale al volver a la app (si el último tiene > 2 min o decía «fuera»), cada 100 s a la vista y al irme: ∝ entradas, nunca ∝ contactos.
// Con builds viejas (sin pv) sigue el saludo de siempre, solo con ellas (condición 9).
export var PRES_KIND = 30078;
var PRES_WIN_MS = 6 * 3600000;    // la clave de firma rota cada 6 h
var PRES_TTL_S = 20 * 60;         // caduca en el relé
export var PRES_FRESH_MS = 120000; // «reciente»: no se republica al volver ni se saluda al abrir el chat
// F1 #27/#32/#35 (diag. 3536: caídas NET en bloque a 150–200 s con la app al frente): el aviso solo cuenta con el OK de un relé y uno que
// no sale se reintenta (PRES_RETRY_MS, ≤ 15 s → ~115 s, dentro de los 150 s de «en línea»). CI rev/3ed7a61 (traficoreles T4): el ritmo
// sigue en 100 s; bajarlo a 70 s sumaba ~45 % de avisos a los relés sin hacer falta tras el reintento
var PRES_EVERY_MS = 100000;       // a la vista: cuenta como «oído» y «en línea» = oído < 150 s (UP_MS, la regla de siempre)
var PRES_RETRY_MS = [15000, 30000, 60000]; // F1 #27 (CONF c3): espera tras un aviso que ningún relé aceptó (sin ráfaga: tope 60 s)
var PRES_RATE_MS = 60000;         // F1 #27 (CONF c5): un relé que limitó no recibe otro aviso antes de 60 s
var PRES_JUNTA_MS = 30000;        // F-87 (dueño 23-12): abrir y cerrar varias veces en 30 s = un solo aviso
var PRES_AAD = 'NEXO-PRES|';
// SEG-2 (07-12): la llave de presencia es UNA para todos mis contactos (así sale un solo sobre para todos): cualquiera de ellos podía
// firmar y cifrar un aviso «como si fuera yo» ante los demás (y colarles otro token del toque, otra dirección de Tor, otro «dónde leo»).
// Ahora el aviso lleva DENTRO (cifrado: el relé no ve nada nuevo ni puede unir ventanas) la firma de mi clave de IDENTIDAD (ECDSA P-256,
// la que mis contactos ya tienen de la tarjeta) sobre la ventana, el firmante del evento y el cuerpo exacto. Un contacto puede leer mi
// aviso, pero no hacerlo. Coste: una firma por aviso (cada 100 s) y una comprobación por aviso recibido; ningún sobre más por relé.
// (Una llave por contacto obligaría a un sobre por contacto: lo que el aviso de presencia vino a quitar.) Bajada: quien ya me firmó (o
// me dijo pi:1 en un sobre de pareja, que nadie más puede hacer) ya no acepta avisos míos sin firma; una build vieja, sin pi, sigue igual.
var PRES_SIG_TAG = 'NEXO-PRES-ID-v1|';
var PRES_SIG_RE = /,"is":"([A-Za-z0-9+/]{80,90}={0,2})"\}$/;

function _kid(raw) { return bytesToHex(sha256(_cat(_utf8('kid|'), raw))).slice(0, 8); }
function _win(now, o) { return Math.floor(now / PRES_WIN_MS) + (o || 0); }
function _signer(raw, w) { var sk = _scalar(hmac(sha256, raw, _utf8('pres|' + w))); return { sk: sk, pub: bytesToHex(schnorr.getPublicKey(sk)) }; }

export const netPres = {
  // Mi llave (32 bytes, una vez; se guarda en el estado de internet)
  _presKey() {
    var st = this.state || (this.state = {});
    if (!st.presK || !/^[A-Za-z0-9+/]{43}=$/.test(st.presK)) { st.presK = _b64(_rnd(32)); st.presSent = {}; this._saveState(); }
    var raw = _unb64(st.presK);
    return { b64: st.presK, raw: raw, kid: _kid(raw) };
  },
  _presAes(raw, b64) {
    var c = this._presAesC || (this._presAesC = new Map());
    if (!c.has(b64)) c.set(b64, crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']));
    return c.get(b64);
  },
  // ¿Su build sabe de presencia? (lo dijo en cualquier sobre: pv = 1)
  _isPv(nx) { return !!(this.state && this.state.peerPv && this.state.peerPv[nx]); },
  // Lo de presencia que viaja en mis sobres de a uno: siempre en el saludo; en lo demás, solo hasta que el contacto tenga mi llave
  _presFields(nx, body, hello) {
    try {
      var k = this._presKey(), st = this.state, sent = st.presSent || (st.presSent = {});
      body.pv = 1; body.pi = 1; // SEG-2: «mis avisos de presencia van firmados» (solo en sobres de pareja: no se puede falsificar)
      var theirs = st.peerPres && st.peerPres[nx];
      if (theirs) body.hp = _kid(_unb64(theirs));
      if ((hello || sent[nx] !== k.kid) && !_netHeldNx(nx) && !isBlocked(nx)) { body.pk = k.b64; if (sent[nx] !== k.kid) { sent[nx] = k.kid; this._saveState(); } }
    } catch (e) {}
  },
  // Lo de presencia que llega en un sobre de a uno (de _deliver)
  _presRx(nx, o) {
    var st = this.state, ch = false;
    if (o.pv === 1) { var pv = st.peerPv || (st.peerPv = {}); if (!pv[nx]) { pv[nx] = 1; ch = true; } }
    if (o.pi === 1 && !o.ps) { var pi = st.peerPi || (st.peerPi = {}); if (!pi[nx]) { pi[nx] = 1; ch = true; } } // SEG-2
    // SEG-2: su llave de presencia solo por sobres de pareja (o.ps = llegó en un aviso de presencia: nunca la cambia)
    if (!o.ps && typeof o.pk === 'string' && /^[A-Za-z0-9+/]{43}=$/.test(o.pk)) {
      var pp = st.peerPres || (st.peerPres = {});
      var pc = st.peerPresC || (st.peerPresC = {}), ya = Date.now(); // F-104: cuándo supe que esta es su llave de ahora (al guardar, como mucho una vez por hora)
      if (pp[nx] !== o.pk || !(ya - pc[nx] < 3600000 && ya >= pc[nx])) { pc[nx] = ya; ch = true; }
      if (pp[nx] !== o.pk) { pp[nx] = o.pk; ch = true; this._tagSig = ''; console.log('[NET] ' + nx + ': tengo su llave de presencia'); } // i18n-ok: registro
    }
    // su copia de MI llave falta o no es la de ahora (saludonuevo.js: si mi saludo le llegaba antes que el suyo a mí, me tenía por «pv»,
    // no me saludaba ni contestaba y yo nunca tenía su llave): se la doy YA en un saludo-respuesta (rp: no se contesta), uno por cambio
    var falta = o.pv === 1 && o.hp !== this._presKey().kid;
    if (falta && st.presSent && st.presSent[nx]) { delete st.presSent[nx]; ch = true; }
    if (ch) this._saveState();
    return falta;
  },
  // F-104: las llaves de mis contactos (menos `fuera` y los bloqueados). ahora = solo las comprobadas hace poco: su llave misma, o un aviso suyo que se abrió con ella
  _comunLlaves(fuera, ahora) {
    var st = this.state || {}, pp = st.peerPres || {}, pc = st.peerPresC || {}, pt = st.peerPresT || {}, no = _nid(fuera);
    return _getBLEContacts().map(function(c) { return _nid(c.nexoId || c.deviceUUID); }).filter(function(nx) {
      return pp[nx] && nx !== no && !isBlocked(nx) && (!ahora || ahora - Math.max(pc[nx] || 0, pt[nx] || 0) < COMUN_MS);
    }).map(function(nx) { return pp[nx]; });
  },
  // Las que van en mi solicitud a `para`
  comunMarcas(para, ts) { try { return marcas(this._comunLlaves(para, 0), this.me(), _nid(para), ts); } catch (e) { return ''; } },
  // Contactos en común con quien mandó la solicitud `e` de la bandeja (se rehace cada vez: una llave nueva deja de contar en cuanto llega).
  // null = no se dice: no trae marcas, o tengo menos de 3 contactos y el número señalaría a uno
  comunDe(e) {
    if (!e || !e.mc || !this.state) return null;
    var mios = _getBLEContacts().filter(function(c) { var nx = _nid(c.nexoId || c.deviceUUID); return nx !== _nid(e.id) && !isBlocked(nx); });
    return mios.length < 3 ? null : cuentaComunes(e.mc.d, this._comunLlaves(e.id, Date.now()), _nid(e.id), this.me(), e.mc.ts);
  },
  // Firmantes de los avisos de mis contactos (ventana actual, anterior y siguiente: relojes algo distintos) → nx
  _presAuthors(cs) {
    var m = new Map(), pp = (this.state && this.state.peerPres) || {}, now = Date.now();
    (cs || []).forEach(function(c) {
      var nx = _nid(c.nexoId || c.deviceUUID), b = pp[nx];
      if (!b) return;
      try { var raw = _unb64(b); [-1, 0, 1].forEach(function(o) { m.set(_signer(raw, _win(now, o)).pub, nx); }); } catch (e) {}
    });
    this.presAuth = m;
    return m;
  },
  // Publica mi aviso. vis: 1 a la vista / 0 me voy. force: publicar aunque el último sea reciente (cambió dónde leo, actualizar)
  // F1 #27/#32/#35 (CONF c1–c6, APROBACIONES 21-12 01:22): el aviso cuenta como dado SOLO si un relé dijo OK (NIP-20; _publish resuelve con
  // el primer OK true). Antes presAt se fijaba antes de cifrar y el rechazo se tragaba: un sobre que no salía dejaba ~100 s sin aviso y
  // todos mis contactos me daban por caído en el mismo ms. Ahora: fallo → presAt/presV/presLr/presSig vuelven a lo ANTERIOR y el siguiente
  // tick reintenta tras 15→30→60 s (_presNoAntes); el freno anti-doble es _presBusy (dos llamadas a la vez = UN sobre)
  _presPublish(vis, why, force) {
    var self = this, v = vis ? 1 : 0;
    if (this._presBusy) { if (this._presBusy.v !== v) this._presPend = [vis, why, force]; return Promise.resolve(false); } // c1; otro v sale después
    var busy = this._presBusy = { v: v };
    return this._presPublish0(vis, why, force).finally(function() {
      if (self._presBusy === busy) self._presBusy = null;
      var p = self._presPend; self._presPend = null;
      if (p) self._presPublish(p[0], p[1], p[2]).catch(function() {});
    });
  },
  async _presPublish0(vis, why, force) {
    var st = this.state || {}, now = Date.now(), v = vis ? 1 : 0;
    if (!this.online()) return false; // c3: sin red no se reintenta (al volver la red, _helloAll lo publica)
    var lr = ''; try { lr = this.myReads().join(','); } catch (e) {}
    if (v && this._presDebe) force = true; // F-87
    if (!force && st.presV === v && st.presLr === lr && now - (st.presAt || 0) < (v ? PRES_FRESH_MS : PRES_EVERY_MS)) return false;
    if (!v && st.presV === 0) return false; // ya dije que me fui
    var antes = { presAt: st.presAt, presV: st.presV, presLr: st.presLr, presSig: st.presSig };
    // c5: los relés que limitaron hace < 60 s no reciben este aviso; si son todos, no se manda nada y se espera a que pase el minuto
    var solo = null, frenados = 0, libreEn = 0;
    try {
      var ok = [];
      this.relays.forEach(function(r, u) {
        if (!r.open || r.lo || r.fetchOnly) return;
        var fr = r.limitKind === 'rate' && now - (r.limitAt || 0) < PRES_RATE_MS;
        if (fr) { frenados++; libreEn = libreEn ? Math.min(libreEn, r.limitAt + PRES_RATE_MS) : r.limitAt + PRES_RATE_MS; } else ok.push(u);
      });
      if (frenados) { if (!ok.length) { this._presNoAntes = libreEn; this._presNoAntesV = v; if (!v) this._presByeLuego(libreEn - now + 500); return false; } solo = ok; } // revisión en frío: oculta no hay tick
    } catch (eF) { solo = null; }
    if (v) this._presDebe = false;
    st.presAt = now; st.presV = v; st.presLr = lr; st.presSig = this._presSig(); this._saveState();
    var k = this._presKey(), w = _win(now, 0), sg = _signer(k.raw, w);
    var body = { t: now, v: v, pv: 1, w: this.wifi ? 1 : 0 };
    if (this.gwOnly()) body.g = 1;
    this._helloFields(body);
    var iv = _rnd(12), aes = await this._presAes(k.raw, k.b64);
    var txt = JSON.stringify(body);
    try { var sig = await e2eSign(_utf8(PRES_SIG_TAG + w + '|' + sg.pub + '|' + txt)); if (sig && sig.length === 64) txt = txt.slice(0, -1) + ',"is":"' + _b64(sig) + '"}'; } catch (eS) {} // SEG-2
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv, additionalData: _utf8(PRES_AAD + w) }, aes, _utf8(txt)));
    var ev = _event(sg.sk, PRES_KIND, [['d', 'nx'], ['expiration', String(Math.floor(now / 1000) + PRES_TTL_S)]], _b64(_cat(iv, ct)));
    this._marcar(ev, 'presencia');
    console.log('[NET] Aviso de presencia (' + (v ? 'a la vista' : 'me voy') + (why ? ', ' + why : '') + '): un sobre para todos mis contactos'); // i18n-ok: registro
    var self = this;
    // c5: con relés frenados, solo a los demás (_publish directo: _publishOwn con lista culparía al relé propio)
    return (solo ? this._publish(ev, solo, null) : this._publishOwn(ev, null, null)).then(function(r) { self._presFallos = 0; self._presNoAntes = 0; return r; }, function(e) {
      // ningún relé lo aceptó: lo dicho no cuenta como dicho (c1: vuelve lo ANTERIOR, no 0) y se reintenta sin ráfaga
      if (st.presAt === now) { st.presAt = antes.presAt; st.presV = antes.presV; st.presLr = antes.presLr; st.presSig = antes.presSig; self._saveState(); }
      var n = self._presFallos = (self._presFallos || 0) + 1, espera = PRES_RETRY_MS[Math.min(n, PRES_RETRY_MS.length) - 1];
      self._presNoAntes = Date.now() + espera; self._presNoAntesV = v;
      console.log('[NET] Aviso de presencia no salió (' + String((e && e.message) || e).substring(0, 80) + '): reintento en ' + Math.round(espera / 1000) + ' s'); // i18n-ok: registro
      // c4: «me voy» con la app oculta no tiene tick: su reintento va en un temporizador (si el sistema congela la app, no sale: nada se bloquea)
      if (!v) self._presByeLuego(espera);
      throw e;
    });
  },
  // Al BORRAR un contacto: llave nueva (el borrado no debe seguir viendo cuándo estoy). Los demás la reciben en mi próximo saludo o
  // sobre (presSent se vacía); hasta entonces me ven por los saludos de abrir el chat, como antes.
  _presInit() {
    var self = this;
    if (self._presEv || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    self._presEv = true;
    var llaveNueva = function() {
      if (!self.state) return;
      self.state.presK = ''; self._presKey(); // presSent queda vacío
      // CAMBIOS r1: con la app oculta el nativo publicaría hasta 30 min con la llave VIEJA (que el borrado tiene): la nueva, ya
      self._presBgAt = 0; if (typeof self._presBgSync === 'function') self._presBgSync().catch(function() {});
    }, dilo = function() {
      console.log('[NET] Llave de presencia nueva'); // i18n-ok: registro
      if (self.state && self.state.presV === 1) self._presPublish(1, 'llave nueva', true).catch(function() {});
      self._presReparte();
    };
    window.addEventListener('nexo:ble:contactRemoved', function(e) {
      var nx = _nid(e && e.detail && e.detail.nexoId), st = self.state || {};
      if (!/^nx[0-9a-z]{8}$/.test(nx)) return;
      if (st.peerPres) delete st.peerPres[nx];
      if (st.peerPv) delete st.peerPv[nx];
      if (st.peerPi) delete st.peerPi[nx];
      if (st.peerPresT) delete st.peerPresT[nx]; // 3248 (F2-V7)
      if (st.peerPresC) delete st.peerPresC[nx];
      llaveNueva();
      try { if (typeof self.wakeRevoke === 'function') self.wakeRevoke(nx); } catch (eR) {} // SEG-1: su boleto del toque deja de valer
      dilo();
    });
    // S-10: al bloquear, su boleto del toque se retira igual que al borrar (seguía pudiendo despertar este teléfono); al desbloquear recibe otro
    window.addEventListener('nexo:block', function(e) {
      var d = (e && e.detail) || {};
      if (!d.blocked) return;
      llaveNueva(); dilo(); // F-90: como al borrar
      if (typeof self.wakeRevoke !== 'function') return;
      try { self.wakeRevoke(d.id); } catch (eB) {}
      var pk = self.ble && self.ble._outboxPk; // lo ya preparado para él llevaba el boleto retirado: se prepara de nuevo si se desbloquea
      if (pk && typeof pk.forEach === 'function') pk.forEach(function(it, id) { if (it && _nid(it.nx) === _nid(d.id)) pk.delete(id); });
    });
  },
  // F-104: la llave nueva, a los contactos que están en línea: a quien sabe de presencia ya no se le saluda uno a uno y no la tenía hasta
  // escribirnos (me perdía de vista, y me seguía contando en común con quien acabo de quitar). Uno cada 1,5 s: los relés frenan las ráfagas
  _presReparte() {
    var self = this, l = [];
    this.peers.forEach(function(p, nx) { if (p.up && !isBlocked(nx)) l.push(nx); });
    if (this._reparteT) clearTimeout(this._reparteT);
    (function sig() {
      self._reparteT = null;
      while (l.length && self.state && (self.state.presSent || {})[l[0]] === self._presKey().kid) l.shift(); // ya la tiene: le salió algo entretanto
      if (!l.length) return;
      self._hello(l.shift());
      if (l.length) self._reparteT = setTimeout(sig, 1500);
    })();
  },
  // Del latido: a la vista, uno cada 100 s
  // y en cuanto cambia algo de lo que dice (net.js --tor: mi onion iba en el saludo de cada minuto; sin él, el contacto no la sabía y
  // Tor no conectaba): dirección de Tor, token, dónde leo, relé propio, ahorro de batería…
  // F-87: ¿se VOLVIÓ a la app hace < 30 s (abierta de cero no cuenta: irse entonces lo dice al momento, presenciae2e E2) y ya dije «a la vista»? Entonces volver a abrir no manda nada
  _presReciente() { var d = Date.now() - (this._abrioAt || 0); return !!this.state && this.state.presV === 1 && d >= 0 && d < PRES_JUNTA_MS; },
  // Al irme de una visita de menos de 30 s, el «me voy» espera a que se cumplan (si vuelvo antes no sale ninguno de los dos; si Android
  // congela la app, lo dice el nativo, NetBgPres). Tras una visita más larga sale al momento, como siempre
  _presMeVoy() {
    if (this._presReciente()) { this._presByeLuego(PRES_JUNTA_MS - (Date.now() - this._abrioAt) + 50); return; }
    this._presPublish(0, 'me voy').catch(function() {});
  },
  // Al volver: true = vale lo último que dije. Si no, es otra apertura y el «a la vista» sale aunque el último parezca reciente: puede que el
  // «me voy» que esperaba no saliera (app congelada) y lo dijera el nativo
  _presVuelve() { var re = this._presReciente(); if (!re) { this._abrioAt = Date.now(); this._presDebe = true; } return re; },
  // F-87: ¿algún relé mío contestó desde entonces? (a la comprobación de volver, a un aviso o con su fin de lo guardado): mi internet va AHORA
  contestaDesde(t) { var si = false, self = this; this.relays.forEach(function(r) { if (r.open && !r.fetchOnly && (self._contesta(r, t) || (r.eoseAt || 0) >= t)) si = true; }); return si; },
  _presByeLuego(espera) {
    var self = this; clearTimeout(self._presRetryT);
    self._presRetryT = setTimeout(function() { if (self.state && self.state.presV !== 0 && !self._presBusy && typeof document !== 'undefined' && document.visibilityState === 'hidden') self._presPublish(0, 'reintento').catch(function() {}); }, Math.max(0, espera));
  },
  _presTick() {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return; // c3: oculta, el reintento a la vista se cancela
    var st = this.state || {}, now = Date.now();
    if (this._presNoAntes && now < this._presNoAntes && this._presNoAntesV !== 0) return; // F1 #27: tras un aviso que no salió, espera 15→30→60 s (sin ráfaga)
    clearTimeout(this._presRetryT); // c3: a la vista sale el aviso nuevo, no el «me voy» pendiente
    // F1 #27: solo el reintento de un aviso que no salió se salta el freno de «reciente»; el latido normal sigue con él (tráfico de siempre)
    if (st.presV !== 1 || now - (st.presAt || 0) >= PRES_EVERY_MS) this._presPublish(1, this._presFallos ? 'reintento' : 'latido', !!this._presFallos).catch(function() {});
    else if (st.presSig !== this._presSig()) this._presPublish(1, 'cambió lo que digo', true).catch(function() {});
  },
  _presSig() { var b = this._helloFields({}); b.w = this.wifi ? 1 : 0; if (this.gwOnly()) b.g = 1; return JSON.stringify(b); },
  // SEG-2: ¿el aviso lo firmó de verdad su identidad? Sin firma: solo si nunca me dijo que firma (build vieja).
  _presSigOk(nx, w, signerPub, txt) {
    var st = this.state || {}, m = PRES_SIG_RE.exec(txt);
    var c = (this._netContacts() || []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
    var pub = c && c.publicKey;
    if (!m) {
      // F1 E3 (diseño APR 9a8e719 + CONF n1–n8, 20-12): con su app OCULTA el aviso lo publica su nativo (NetBg) firmado con una SUBLLAVE de
      // presencia (Keystore) que su identidad certificó: cert = identidad sobre 'nexo-pres-sub|v1|nx|sub|desde|hasta' (≤ 7 días, atado a su nx y a
      // su llave ACTUAL: tras Fénix no vale), is2 = subllave sobre el MISMO texto que «is». Solo avisos bg (v:0, bg:1). Anti-rollback: nunca un
      // cert con «desde» menor que el último aceptado. ÚNICO consumidor de cert/is2 (presoculta.js P11).
      var m2 = /,"is2":"([A-Za-z0-9+/]{80,90}={0,2})"\}$/.exec(txt);
      // P5·S5 (#13, CONF p1/p3): sin firma solo antes del corte (builds viejas); se decide al recibir. Solo es presencia: nada se pierde
      if (!m2) return !e1Retired() && !(st.peerPi && st.peerPi[nx]);
      if (!pub) return false;
      var ok2 = false, o = null, now = Date.now(), pre = txt.slice(0, m2.index) + '}';
      try { o = JSON.parse(pre); } catch (e) { return false; }
      var sub = o && o.sub, desde = Number(o && o.desde), hasta = Number(o && o.hasta), dd = st.peerSubD || {};
      if (!o || o.v !== 0 || o.bg !== 1 || typeof sub !== 'string' || typeof o.cert !== 'string') return false;
      if (!(hasta > now) || !(desde > 0) || hasta - desde > 7 * 86400000 || desde > now + 600000 || desde < (Number(dd[nx]) || 0)) return false;
      try {
        ok2 = p256.verify(_unb64(o.cert), _utf8('nexo-pres-sub|v1|' + nx + '|' + sub + '|' + desde + '|' + hasta), _unb64(pub), { lowS: false }) === true &&
          p256.verify(_unb64(m2[1]), _utf8(PRES_SIG_TAG + w + '|' + signerPub + '|' + pre), _unb64(sub), { lowS: false }) === true;
      } catch (e) { ok2 = false; }
      if (!ok2) return false;
      (st.peerSubD || (st.peerSubD = {}))[nx] = desde;
      if (!(st.peerPi && st.peerPi[nx])) (st.peerPi || (st.peerPi = {}))[nx] = 1;
      this._saveState();
      return true;
    }
    if (!pub) return !e1Retired() && !(st.peerPi && st.peerPi[nx]); // P5·S5: sin clave del contacto tras el corte → descartado
    var ok = false;
    try { ok = p256.verify(_unb64(m[1]), _utf8(PRES_SIG_TAG + w + '|' + signerPub + '|' + txt.slice(0, m.index) + '}'), _unb64(pub), { lowS: false }) === true; } catch (e) { ok = false; }
    if (ok && !(st.peerPi && st.peerPi[nx])) { (st.peerPi || (st.peerPi = {}))[nx] = 1; this._saveState(); }
    return ok;
  },
  // P4·F4 (15-12): «¿le sigue llegando lo mío?». canReach/up dicen «sesión viva» (tiempo real, p2p, llamadas) y su aviso «me voy» (v:0) los
  // baja al instante; pero mientras tenga token del toque (FCM) o buzón de relés, los mensajes le siguen llegando, y al volver (v:1, segundos)
  // el ícono de internet volvía: vaivén. alcanza = canReach, o: ido por un «me voy» FIRMADO (presSig) y MÁS NUEVO que lo último que oí,
  // sin silencio > 150 s antes del aviso (si ya estaba mudo, no se sabe que se fue por «me voy»), con token o buzón, y < 24 h desde su
  // último contacto real. Un fallo/sin acuse del buzón (alcFalla) lo apaga hasta que llegue algo real suyo; bloquear lo limpia (alcLimpia).
  alcanza(nexoId) {
    var nx = _nid(nexoId), p = this.peers.get(nx), now = Date.now();
    if (this.canReach(nx)) return true;
    if (!p || !this.pairs.has(nx) || !this.online() || isBlocked(nx)) return false;
    var rx = p.lastRx || 0, pt = p.presT || 0;
    // F1 E3 n4: un aviso bg (su nativo, app oculta) reciente es prueba de vida: no se apaga por el silencio de su app
    var bgVivo = p.presBgT && now - p.presBgT < 300000;
    if (!rx || !pt || p.presV || !p.presSig || pt < rx || (pt - rx > 150000 && !bgVivo)) return false; // «me voy» firmado, más nuevo que lo oído y sin silencio antes
    if (now - Math.max(rx, pt) >= 24 * 3600000) return false;
    if (p.alcFallaAt && Math.max(rx, p.presV ? pt : 0) <= p.alcFallaAt) return false; // el buzón falló y no llegó nada real suyo después
    return !!(p.fcmToken || this.mailboxOk(nx));
  },
  /** ¿Dijo que se iba y no se le ha oído después? Cuenta cuándo se FUE, no la última vez que su parte nativa lo repitió (F-236) */
  seFue(p) { return !!(p && p.presT && !p.presV && (p.presSe || p.presT) >= (p.lastRx || 0)); },
  alcFalla(nexoId) { var p = this.peers.get(_nid(nexoId)); if (p) p.alcFallaAt = Date.now(); },
  alcLimpia(nexoId) { var p = this.peers.get(_nid(nexoId)); if (p) { p.presSig = false; p.alcFallaAt = 0; } },
  // Un aviso que llega de un relé (de _onEvent): quién es lo dice el firmante; se abre con su llave
  async _onPres(ev) {
    var nx = this.presAuth && this.presAuth.get(ev.pubkey);
    if (!nx) return;
    var b = this.state.peerPres && this.state.peerPres[nx];
    if (!b) return;
    var raw = _unb64(b), o = null, now = Date.now();
    var d = _unb64(String(ev.content || ''));
    if (d.length < 29) return;
    for (var oo = 0; oo >= -1 && !o; oo--) { // la ventana en que lo firmó (la actual o la anterior)
      try {
        var w = _win(Math.min((Number(ev.created_at) || 0) * 1000, now), oo);
        if (_signer(raw, w).pub !== ev.pubkey) continue;
        var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.slice(0, 12), additionalData: _utf8(PRES_AAD + w) }, await this._presAes(raw, b), d.slice(12));
        var txt = new TextDecoder().decode(pt);
        if (!this._presSigOk(nx, w, ev.pubkey, txt)) { console.warn('[NET] Aviso de presencia de ' + nx + ' sin su firma: descartado (otro contacto con su llave)'); return; } // i18n-ok: registro
        o = JSON.parse(txt);
      } catch (e) { o = null; }
    }
    if (!o || typeof o !== 'object') return;
    var t = Math.min(Number(o.t) || 0, now), p = this._peer(nx);
    // Prueba destructiva 3248 (F2-V7): el último aviso aceptado se GUARDA por contacto (antes solo en memoria: tras reiniciar la app, uno
    // viejo de su ventana —p. ej. su «me voy»— repetido por quien lo guardó se aceptaba como nuevo)
    var st = this.state || {}, ptG = st.peerPresT || (st.peerPresT = {});
    if (!(t > Math.max(p.presT || 0, Number(ptG[nx]) || 0))) return; // uno viejo (el relé puede mandar el anterior, o repetido)
    p.presFue = o.v === 1 ? 0 : now; // con MI reloj: presencia_viva.js
    // F-236 (diagnóstico de un S23, 3968): su parte nativa repite «con la app detrás» cada 100 s y cada vez se leía como si se acabara de ir;
    // lo siguiente que mandaba lo volvía a poner: vaivén sin fin. Se fue UNA vez (presSe); repetirlo no lo da por ido si después se le oyó
    p.presSe = o.bg === 1 && o.v === 0 && p.presT && !p.presV && (p.appAt || 0) <= (p.presSe || p.presT) ? (p.presSe || p.presT) : 0;
    // F-248 (S24 ↔ Vivo 28-12: 9 caídas en 14 min): si su app saludó una vez más desde detrás, lo de arriba lo tomaba por vuelto y el aviso del
    // nativo, 30 s después, por otra ida. El nativo dice desde cuándo está detrás (ido): lo oído después de eso cuenta
    if (!p.presSe && o.bg === 1 && o.v === 0 && Number(o.ido) > 0 && Number(o.ido) <= t) p.presSe = Number(o.ido);
    p.presT = t; p.presV = o.v === 1; p.presBgT = o.bg === 1 && o.v === 0 ? t : 0; // F1 E3 n4: bg = su nativo con la app oculta
    p.presSig = !!(st.peerPi && st.peerPi[nx]); // P4·F4: ¿su aviso viene FIRMADO por su identidad? (con peerPi, uno sin firma ya se descartó arriba)
    ptG[nx] = t; this._saveState();
    // CAMBIOS r2 (validador 20-12): el aviso bg lo arma su NATIVO sin los campos del saludo (gw, pk, lr…): entregarlo como saludo los
    // daría por perdidos. Solo renueva presT/presBgT (arriba); el de su app sí se lee como un saludo, sin contestarlo
    if (!p.presBgT) { o.h = 1; o.ps = 1; this._deliver(nx, o); }
    if (!p.presV && p.up) this.tick(); // «me voy»: que se note ya (el repaso lo da por ido)
  },
};
