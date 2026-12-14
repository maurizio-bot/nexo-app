/**
 * fenix_rec.js — la RECUPERACIÓN de Fénix (antes dentro de fenix.js; aparte por el tope de 1000 líneas). Se mezcla en Fenix.prototype.
 *
 * Fase 3 (dueño 06-12, docs/FENIX.md puntos 4 y 5):
 *  - Guardián: una petición ('fq') puede llegar por Bluetooth (de cerca) o por INTERNET (buzón por NEXO ID de net_link: el teléfono
 *    nuevo aún no es contacto de nadie, así que no hay canal de pareja). En las dos sale el mismo aviso y se confirma con un toque.
 *    Lo que se entrega va cifrado de extremo a extremo para la clave del teléfono nuevo (e2eEncryptB64). K_bt SOLO si la petición
 *    llegó por un enlace Bluetooth directo (fxDirect): sin una confirmación en persona la copia no se abre.
 *  - Teléfono nuevo: primero un contacto en persona (Bluetooth); su respuesta trae la lista de guardianes (gs) y entonces se pide
 *    a los demás por internet, a la vez que se sigue buscando de cerca. Con t trozos + K_bt (+ PIN si la regla lo pide) → la cuenta.
 *  - Trozos de la regla vieja (sin K_bt) siguen sirviendo (fxKeyCandidates).
 * API para «Ya tengo cuenta» (primera pantalla): startRecovery(nombre), recoveryState(), recoveryPin(pin), cancelRecovery() y el
 * evento 'nexo:fenix:recovery' { state: searching|asking|progress|need_bt|need_pin|pin_bad|pin_locked|cancelled, got, need, bt, asked, net,
 * until }. Dueño 07-12: tras cada PIN equivocado se espera 15 min, 30, 1 h, 2 h… (pin_bad/pin_locked traen `until`; el contador va en
 * PINLOCK_FILE y sobrevive a reiniciar la app); el PIN de una copia nueva va con Argon2id (las de PBKDF2 se siguen abriendo).
 */
import { ShardCrypto } from './shard_crypto.js';
import { _nextCombo, _recWindowOk, fxSas, fxCommit, fxNonceOk } from './fenix_pure.js';
import { e2eEncryptB64, e2eMyPublicKey, e2eDecryptToB64 } from '../vault/e2e_crypto.js';
import { _nid, _isNx, _subtle, _rand, _hex, _unhex, _b64, _unb64, _jsonB64, _b64Json, _aad, _save } from './fenix_util.js';
import { fxDirect, fxKeyCandidates, fxKbGuardian, fxPinKey, fxAvisoMs, fxPinA2, fxPinEspera, fxPinFalta } from './fenix_regla.js';
import { fxLeerJson, fxGuardarJson } from './fenix_archivo.js';
import { cuentaEscribirLlaves, cuentaContactosRecuperados } from './cuenta_datos.js'; // 06-12: una sola fuente con la copia

var NET_BLOB_MAX = 20000;   // por el buzón de internet (eventos de ~60 KB) la copia solo va si es pequeña; la trae el de en persona
var NET_RETRY_MS = 30000;   // una petición por internet que no salió (sin red) se reintenta
var FQ_COMMIT_TRIES = 3, FQ_COMMIT_WAIT = 1000; // 14-12: el compromiso (fqc) que no sale se reintenta (1 s, 2 s) antes de olvidar la petición
var FQ_TTL = 600000;        // S7a: una petición sin contestar vale 10 min (comparar el código, o dictarlo por teléfono)
var PINLOCK_FILE = 'nexo_fenix_pinlock.json'; // 07-12: PIN equivocados seguidos y hasta cuándo esperar { n, until, seen }

export var fenixRecMixin = {
  // ---------- recuperación: lado del contacto (guardián) ----------
  // S7a (seguridad 3341, fq/H4): antes ganaba la PRIMERA petición («una a la vez»), su pk no se ataba a nadie y el trozo iba cifrado a
  // esa pk: un atacante cerca que pedía 1 s antes que la víctima se lo llevaba. Ahora cada petición se ata a quien está delante con un
  // código de 6 cifras que el guardián compara con el del teléfono nuevo, en el orden de Bluetooth SSP «Numeric Comparison» / ZRTP:
  // (1) fq {rid, pk} → la pk queda FIJA; (2) fqc {rid, c}: solo el compromiso de Ng (16 bytes al azar POR petición); (3) el teléfono
  // nuevo manda su azar fqr {rid, nn}; (4) fqn {rid, ng} revela Ng; (5) SAS = fxSas(Ng, Nn, rid, pk, guardián) en las dos puntas.
  // Nadie elige su azar después de ver el del otro: quien se pone en medio solo acierta el código por azar (1 en 10^6, tope 5/hora).
  // Varias peticiones a la vez se ven todas, cada una con su código; el trozo solo sale con «El código coincide» y a ESA pk.
  _onRecoveryRequest(p, from, deviceId, info) {
    var owners = this.store.owners, list = Object.keys(owners);
    var net = !!(info && info.net), rid0 = String(p.rid || '');
    if (!list.length || !/^[0-9a-z]{1,32}$/i.test(rid0)) return;
    if (typeof p.pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(p.pk)) return;
    var only = net ? _nid(p.o) : '';
    if (net && !owners[only]) return; // por internet solo se pregunta por una cuenta concreta que yo guarde
    var now = Date.now();
    this._fqPrune(now);
    // La misma petición puede llegarme por internet y luego de cerca (para dar K_bt): cada camino es una petición aparte. Mismo rid con
    // la misma pk = repetida (nada); con OTRA pk = otra petición con su propio código, nunca reemplazo de la guardada
    var same = this._fqFind(rid0, net), rid = rid0 + (net ? ':n' : '');
    if (same.some(function(q) { return q.pk === p.pk; }) || same.length >= 3) return;
    if (same.length) rid += '.' + (same.length + 1);
    // Anti-abuso / anti-IA (07-11): tope por ventana (cada aviso engañado filtraba un fragmento — H4; ahora además hace falta el código)
    this._recWin = this._recWin || [];
    if (!_recWindowOk(this._recWin, now, this.cfg.recMax || 5, this.cfg.recWinMs || 3600000)) { console.warn('[FENIX] Demasiadas peticiones de recuperación en poco tiempo: ignoro (anti-spam)'); return; }
    var contacts = this._contacts();
    var choices = (only ? [only] : list).map(function(nx) {
      var c = contacts.find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
      return { nx: nx, name: (c && c.name) || owners[nx].name || nx.toUpperCase() };
    });
    var direct = fxDirect(deviceId, info);
    var req = { key: rid, rid0: rid0, from: from, deviceId: deviceId, pk: p.pk, ts: now, answered: false, net: net, direct: direct, nm: String(p.nm || '').substring(0, 40),
      choices: choices, fe: this.ent ? this.ent.reqExtra(p) : null };
    this.requests.set(rid, req);
    console.log('[FENIX] Un teléfono nuevo (' + from + ') pide recuperar una cuenta ' + (net ? 'por internet' : direct ? 'en persona (Bluetooth directo)' : 'de cerca, sin enlace directo') + ': le mando el compromiso del código');
    this._fqEvent(req); // la tarjeta sale ya, «esperando su código» (un teléfono sin esta versión no lo manda nunca: debe actualizar)
    req.cP = this._fqCommitSeguro(req);
  },

  // 14-12 (CAMBIOS de la revisora): antes la promesa del compromiso podía rechazarse suelta y la petición quedaba atascada (el mismo 'fq' se
  // ignora por repetido) hasta caducar. Ahora nunca se rechaza: se reintenta y, si no sale, la petición se olvida (la tarjeta se cierra)
  // para que el mismo 'fq' vuelva a entrar con un compromiso nuevo
  async _fqCommitSeguro(req) {
    for (var i = 0; i < FQ_COMMIT_TRIES; i++) {
      try { await this._fqCommit(req); return; } catch (e) {
        console.warn('[FENIX] El compromiso de la petición ' + req.key + ' no salió (' + (e && e.message) + ')' + (i + 1 < FQ_COMMIT_TRIES ? ': reintento' : ''));
      }
      if (i + 1 < FQ_COMMIT_TRIES) await new Promise(function(r) { setTimeout(r, FQ_COMMIT_WAIT * (i + 1)); });
      if (req.answered || this.requests.get(req.key) !== req) return; // contestada u olvidada mientras tanto
    }
    req.c = null; req.answered = true;
    if (this.requests.get(req.key) === req) this.requests.delete(req.key);
    this._fqEvent(req);
  },

  // (2) Ng nuevo para ESTA petición (nunca reusado) y solo su compromiso, atado a su rid, su pk y a mí
  async _fqCommit(req) {
    // (si ya estaba comprometido y solo falló el envío, se reenvía el MISMO: el teléfono nuevo se queda con el primer compromiso)
    if (!req.c) { req.ng = _b64(_rand(16)); req.c = await fxCommit(req.ng, req.rid0, req.pk, this.me()); }
    await this._fqSend(req, { type: 'fqc', rid: req.rid0, c: req.c });
  },

  // Por el mismo camino por el que llegó la petición: Bluetooth (control) o el buzón sellado con su pk (nunca la clave del ID)
  _fqSend(req, o) {
    if (!req.net) return this._ctl(req.deviceId, o);
    var net = this.ble && this.ble.net, body = Object.assign({ k: o.type }, o);
    delete body.type;
    if (!net || typeof net.sendFenix !== 'function') return Promise.resolve();
    return net.sendFenix(req.from, body, req.pk).catch(function(e) { console.warn('[FENIX] «' + o.type + '» por internet no salió: ' + (e && e.message)); });
  },

  // (3)→(4) fqr del teléfono nuevo: me quedo con el PRIMER azar de cada petición; solo entonces revelo Ng y calculo el código
  async _onRecoveryCommitReply(p, from, deviceId, info) {
    var net = !!(info && info.net), f = _nid(from);
    if (!fxNonceOk(p && p.nn)) return;
    var cands = this._fqFind(String(p.rid || ''), net).filter(function(q) {
      return _nid(q.from) === f && (net ? (!p.pk || q.pk === p.pk) : q.deviceId === deviceId);
    });
    if (cands.length !== 1) return; // (ninguna, o dos del mismo enlace: no sé de cuál es → nada)
    var q = cands[0];
    if (q.answered || q.nn) return;
    q.nn = p.nn; // fijado ANTES de esperar nada: un segundo fqr ya no cambia el código
    await q.cP;
    if (!q.c) return;
    q.sas = await this._sasFor(q.ng, q.nn, q.rid0, q.pk);
    await this._fqSend(q, { type: 'fqn', rid: q.rid0, ng: q.ng });
    console.log('[FENIX] Código de la petición ' + q.key + ' listo: el usuario lo compara con el del teléfono nuevo');
    this._fqDup();
    this._fqEvent(q);
  },

  // Gancho del código (la prueba lo fuerza para el caso «dos peticiones con el mismo código»)
  _sasFor(ng, nn, rid, pk) { return fxSas(ng, nn, rid, pk, this.me()); },

  // Dos peticiones pendientes con el MISMO código: el usuario no puede saber cuál tiene delante → se anulan las dos (no sale nada)
  _fqDup() {
    var now = Date.now(), by = {}, self = this;
    this.requests.forEach(function(q) { if (q.sas && !q.answered && now - q.ts < FQ_TTL) (by[q.sas] = by[q.sas] || []).push(q); });
    Object.keys(by).forEach(function(s) {
      if (by[s].length < 2) return;
      by[s].forEach(function(q) {
        if (q.void) return;
        q.void = true;
        console.warn('[FENIX] Dos peticiones con el mismo código (' + q.key + '): por seguridad no se envía nada');
        self._fqEvent(q);
      });
    });
  },

  _fqFind(rid0, net) {
    var out = [];
    this.requests.forEach(function(q) { if (q.rid0 === rid0 && !!q.net === !!net) out.push(q); });
    return out;
  },
  // Las de hace más de 1 h se olvidan (el tope ya las contó); las respondidas se quedan ese rato para el PIN con el guardián ('fe')
  _fqPrune(now) {
    var self = this;
    Array.from(this.requests.keys()).forEach(function(k) { var q = self.requests.get(k); if (q && now - q.ts > 3600000) self.requests.delete(k); });
  },
  _fqEvent(q) {
    try {
      window.dispatchEvent(new CustomEvent('nexo:fenix:request', { detail: { rid: q.key, from: q.from, name: q.nm, nmUnverified: true, choices: q.choices, net: q.net, direct: q.direct,
        sas: q.sas || null, void: !!q.void, done: !!q.answered } }));
    } catch (e) {}
  },

  // El usuario tocó «El código coincide» (coincide === true) en la cuenta ownerNx, o lo rechazó (null / sin coincidir)
  async answerRecovery(rid, ownerNx, coincide) {
    var req = this.requests.get(rid);
    if (!req || req.answered) return false;
    var o = _nid(ownerNx), rec = o && this.store.owners[o];
    if (!rec || coincide !== true) {
      req.answered = true; req.o = '';
      console.log('[FENIX] Petición de recuperación rechazada por el usuario' + (rec ? ' (el código no coincide)' : ''));
      this._fqEvent(req);
      return false;
    }
    // Sin código comparado no sale nada; tampoco si caducó o si otra pendiente tiene el mismo código
    this._fqDup();
    if (!req.sas || req.void || Date.now() - req.ts > FQ_TTL) { console.warn('[FENIX] Petición ' + rid + ' sin código válido: no se envía nada'); return false; }
    req.answered = true;
    req.o = o; // seguridad 07-12: solo para esta cuenta se evalúa luego el PIN con mi Keystore ('fe', fenix_oprf.js)
    rid = this._fqMain(req);
    var payload = { v: 1, k: 'rec', o: o, ep: rec.ep, n: rec.n, t: rec.t, idx: rec.idx, share: rec.share, bh: rec.bh, by: this.me() };
    if (rec.r) payload.r = rec.r;
    if (rec.gs) payload.gs = rec.gs;
    if (rec.pz) payload.pz = rec.pz;
    // Fase 3: la parte «en persona» de la llave, SOLO por un enlace Bluetooth directo (la decisión es de este teléfono, no del que pide)
    if (rec.kb && req.direct && !req.net) payload.kb = rec.kb;
    if (!req.net || (rec.blob && rec.blob.length <= NET_BLOB_MAX)) payload.blob = rec.blob;
    if (req.fe && this.ent) {
      var fa = await this.ent.attest(o, req); // 3148: atestación firmada
      if (fa) { payload.fa = fa; this.ent.ask(o, req, fa).catch(function() {}); } // fase 2 (07-12): «¿eres tú?» al teléfono de siempre (ya con código)
    }
    var data = await e2eEncryptB64(req.pk, _jsonB64(payload)); // solo lo abre ese teléfono (la pk que el código ató)
    if (req.net) {
      try {
        await this.ble.net.sendFenix(req.from, { k: 'rec', d: data }, req.pk); // 3247: sellado con la clave del teléfono nuevo
        console.log('[FENIX] Fragmento ' + rec.idx + ' de ' + o + ' enviado al teléfono nuevo por internet (sin la parte en persona)');
        return true;
      } catch (e) { req.answered = false; console.warn('[FENIX] Envío por internet al teléfono nuevo fallido: ' + (e && e.message)); return false; }
    }
    var dev = await this._ensureLink(req.from, req.deviceId);
    if (!dev) { console.warn('[FENIX] No llego al teléfono nuevo para enviarle el fragmento'); req.answered = false; return false; }
    try {
      await this.ble.ackSystem.sendFile(dev, 'fxr_' + rid.replace(/[^0-9a-z]/gi, '') + '_' + this.me(), data, { type: 'fenix', fx: 'rec' });
      console.log('[FENIX] Fragmento ' + rec.idx + ' de ' + o + ' enviado al teléfono nuevo' + (payload.kb ? ' (con la parte en persona)' : ''));
      return true;
    } catch (e) { req.answered = false; console.warn('[FENIX] Envío al teléfono nuevo fallido: ' + (e && e.message)); return false; }
  },

  // La confirmada pasa a la clave de su rid (el PIN con el guardián, 'fe' en fenix_oprf.js, la busca por rid); las otras con su mismo
  // rid quedan rechazadas: el usuario ya dijo cuál tiene delante
  _fqMain(req) {
    var base = req.rid0 + (req.net ? ':n' : ''), self = this;
    this._fqFind(req.rid0, req.net).forEach(function(q) { if (q !== req && !q.answered) { q.answered = true; self._fqEvent(q); } });
    if (req.key === base) return base;
    var other = this.requests.get(base);
    this.requests.set(base, req);
    if (other) { other.key = req.key; this.requests.set(req.key, other); } else this.requests.delete(req.key);
    req.key = base;
    return base;
  },

  // Conexión directa (de paso si no es contacto), esperando hasta 20 s
  async _ensureLink(nx, deviceId) {
    var ble = this.ble, relay = ble.relay;
    var ready = function() { var st = deviceId && ble._getDeviceState(deviceId); return st && (st.state === 'ready_to_chat' || st.state === 'notifications_ready'); };
    if (ready()) return deviceId;
    if (relay && typeof relay._connect === 'function') relay._connect(nx, deviceId);
    for (var i = 0; i < 40; i++) {
      await new Promise(function(r) { setTimeout(r, 500); });
      if (ready()) return deviceId;
    }
    return null;
  },

  // Lo que llega por el buzón de internet (net_link._onReq, t:'fx'): peticiones, fragmentos, avisos y «No fue él»
  onNet(o) {
    var self = this, from = _nid(o && o.from);
    if (!o || !_isNx(from) || (from === self.me() && o.k !== 'fa' && o.k !== 'fn')) return; // (el aviso y el «No fue él» de mi otro teléfono llegan con mi mismo NEXO ID)
    self.init().then(function() {
      if (o.k === 'fq') return self._onRecoveryRequest(o, from, 'net:' + from, { net: true });
      // S7a: el código de la petición por internet, en el mismo orden que de cerca (llegan sellados: net_req descarta lo demás)
      if (o.k === 'fqc') return self._onRecoveryCommit(o, from, 'net:' + from, { net: true });
      if (o.k === 'fqr') return self._onRecoveryCommitReply(o, from, 'net:' + from, { net: true });
      if (o.k === 'fqn') return self._onRecoveryNonce(o, from, { net: true });
      if (o.k === 'rec' && typeof o.d === 'string' && o.d.length < 120000 && self.recovery) {
        return e2eDecryptToB64(o.d).then(function(r) { return self._onRecoveryPiece(_b64Json(r.b64), from, { net: true }); });
      }
      // Fénix Entorno fase 2 (07-12): pregunta al teléfono de siempre, su «sí»/veto y el anuncio de su llave del veto
      if (/^f[cyvw]$/.test(o.k || '') && self.ent && o.p && typeof o.p === 'object') return self.ent.handle({ type: o.k, r: o.p }, 'net:' + from);
      if ((o.k === 'fa' || o.k === 'fn') && self.aviso && o.p && typeof o.p === 'object') return self.aviso.handle(Object.assign({}, o.p, { type: o.k }), 'net:' + from, { net: true, mailbox: true });
    }).catch(function(e) { console.warn('[FENIX] Buzón: ' + (e && e.message)); });
  },

  // ---------- recuperación: teléfono nuevo ----------
  startRecovery(name) {
    var self = this;
    if (self.recovery) return;
    self.recovery = { rid: _hex(_rand(8)), name: String(name || '').substring(0, 40), asked: {}, askedNet: {}, pieces: {}, kbs: {}, gs: {}, pz: {}, pin: null,
      startedAt: Date.now(), done: false };
    console.log('[FENIX] Recuperación iniciada: busco contactos cerca');
    self._recoveryEvent('searching');
    var relay = self.ble.relay;
    var loop = function() {
      if (!self.recovery || self.recovery.done) return;
      if (relay && typeof relay._scan === 'function') relay._scan();
      // Conectar de paso con los NEXO vistos (de 3 en 3; la relay cierra los que no se usan)
      if (relay && relay.nearby) relay.nearby.forEach(function(n, nx) {
        if (self.recovery.asked[nx] || Date.now() - n.ts > 120000) return;
        if (self._readyDevice(nx) || (relay._isReady && relay._isReady(n.deviceId))) {
          if (self.peers.has(nx)) self._askForRecovery(nx, n.deviceId);
        } else relay._connect(nx, n.deviceId);
      });
      // Ronda 2755: los contactos ya no anuncian su NEXO ID (código rotativo): se conecta de paso con los NEXO anónimos
      // 06-12: conectar SOLO no basta: sin «quién eres» (kx) el anónimo nunca se identificaba y no se le pedía nada (la conexión
      // se cerraba «sin uso» a los 30 s). _identifyNearby conecta y, al quedar lista, pregunta (ble_privacy.js, como «Agregar»).
      if (relay && relay.anon && typeof relay._connectAnon === 'function') relay.anon.forEach(function(a) {
        if (Date.now() - a.ts > 120000) return;
        if (typeof self.ble._identifyNearby === 'function') self.ble._identifyNearby(a.deviceId, a.tok);
        else relay._connectAnon(a.deviceId);
      });
      // Mantener abiertas las conexiones con quien ya preguntamos (le toca confirmar a una persona)
      Object.keys(self.recovery.asked).forEach(function(nx) { var t = relay && relay.transient && relay.transient.get(nx); if (t) t.lastUse = Date.now(); });
      self._askNetPending(); // fase 3: los guardianes que ya conozco (lista del primero en persona), por internet
      self.recovery.timer = setTimeout(loop, 4000);
    };
    loop();
  },

  cancelRecovery() {
    if (!this.recovery) return;
    clearTimeout(this.recovery.timer);
    clearTimeout(this._plT);
    this.recovery = null;
    this._recoveryEvent('cancelled');
  },

  // Foto de la recuperación en curso (para la primera pantalla «Ya tengo cuenta» y Ajustes)
  recoveryState() {
    var r = this._recNorm();
    if (!r) return { active: false };
    var o = this._recBest();
    var pcs = o ? r.pieces[o] : {};
    var t = o ? pcs[Object.keys(pcs)[0]].t : 0;
    return { active: true, done: !!r.done, owner: o || '', got: o ? Object.keys(pcs).length : 0, need: t || 0, bt: !!(o && r.kbs[o] && Object.keys(r.kbs[o]).length),
      needPin: !!(o && r.pz[o] && !r.pin), asked: Object.keys(r.asked).length, net: Object.keys(r.askedNet).filter(function(k) { return r.askedNet[k] > 0; }).length };
  },

  // El PIN de Fénix (regla de 1 contacto): se prueba al momento, salvo que toque esperar por los equivocados de antes
  async recoveryPin(pin) {
    var r = this.recovery;
    if (!r || r.done) return false;
    if (await this._pinEsperando()) return false;
    r.pin = String(pin == null ? '' : pin);
    var o = this._recBest();
    if (o) await this._tryRestore(o);
    return !!(this.recovery && this.recovery.done);
  },

  // (una recuperación hecha a mano —pruebas, versiones anteriores— puede no traer los campos nuevos)
  _recNorm() {
    var r = this.recovery;
    if (r) ['asked', 'askedNet', 'pieces', 'kbs', 'gs', 'pz', 'fq', 'sas'].forEach(function(k) { if (!r[k]) r[k] = {}; });
    return r;
  },

  _recBest() {
    var r = this.recovery;
    if (!r) return '';
    return Object.keys(r.pieces).sort(function(a, b) { return Object.keys(r.pieces[b]).length - Object.keys(r.pieces[a]).length; })[0] || '';
  },

  _askForRecovery(nx, deviceId) {
    var r = this.recovery;
    if (!r || r.done || r.asked[nx] || !deviceId) return;
    var pk = e2eMyPublicKey();
    if (!pk) return;
    r.asked[nx] = Date.now();
    r.pk = pk; // S7a: la pk que va en la petición es la que entra en el código
    (r.askedDev = r.askedDev || {})[nx] = deviceId; // seguridad 07-12: a ese enlace se le pide luego evaluar el PIN ('fe')
    this._ctl(deviceId, Object.assign({ type: 'fq', rid: r.rid, pk: pk, nm: r.name }, this.ent ? this.ent.askExtra(r) : null)); // 3148
    console.log('[FENIX] Pido ayuda para recuperar a ' + nx);
    this._recoveryEvent('asking');
  },

  // Fase 3: a cada guardián de la lista (que no haya dado ya su trozo) se le pide por internet; si no salió, se reintenta
  _askNetPending() {
    var r = this.recovery, self = this, net = self.ble && self.ble.net, pk = e2eMyPublicKey(), now = Date.now();
    if (!r || r.done || !net || typeof net.sendFenix !== 'function' || !pk) return;
    Object.keys(r.gs).forEach(function(o) {
      var given = {};
      Object.keys(r.pieces[o] || {}).forEach(function(i) { given[r.pieces[o][i].by] = 1; });
      Object.keys(r.gs[o]).forEach(function(g) {
        var a = r.askedNet[g];
        if (given[g] || g === self.me() || a > 0 || (a < 0 && now + a < NET_RETRY_MS)) return;
        r.askedNet[g] = now;
        r.pk = pk;
        net.sendFenix(g, { k: 'fq', rid: r.rid, pk: pk, nm: r.name, o: o }).then(function() {
          console.log('[FENIX] Pido por internet a ' + g + ' que confirme la cuenta ' + o);
          self._recoveryEvent('asking');
        }, function(e) { if (r.askedNet[g] === now) r.askedNet[g] = -now; console.warn('[FENIX] Petición por internet a ' + g + ' no salió: ' + (e && e.message) + ' (reintento)'); });
      });
    });
  },

  // ---------- S7a: el código, lado del teléfono nuevo ----------
  // (2) fqc del guardián: me quedo con su PRIMER compromiso (otro después no se acepta) y solo entonces mando mi azar Nn: lo elijo sin
  // saber su Ng, y él ya no puede cambiar Ng porque lo comprometió. Cada camino (de cerca / por internet) es una petición aparte.
  async _onRecoveryCommit(p, from, deviceId, info) {
    var r = this._recNorm(), g = _nid(from), net = !!(info && info.net), key = g + (net ? ':n' : '');
    if (!r || r.done || !p || String(p.rid || '') !== r.rid || !_isNx(g) || typeof p.c !== 'string' || !/^[A-Za-z0-9+/]{43}=$/.test(p.c)) return;
    if (!(r.asked[g] || (r.askedDev && r.askedDev[g]) || r.askedNet[g])) return; // solo de a quien le pedí
    if (r.fq[key]) return;
    var pk = r.pk || e2eMyPublicKey();
    if (!pk) return;
    var st = r.fq[key] = { c: p.c, nn: _b64(_rand(16)), pk: pk, net: net };
    if (!net) return this._ctl(deviceId, { type: 'fqr', rid: r.rid, nn: st.nn });
    // por internet, sellado con la clave con que vino su compromiso (si alguien en medio la cambia, el código no coincide)
    var nt = this.ble && this.ble.net;
    if (!nt || typeof nt.sendFenix !== 'function' || typeof p.pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(p.pk)) return;
    return nt.sendFenix(g, { k: 'fqr', rid: r.rid, nn: st.nn }, p.pk).catch(function(e) { console.warn('[FENIX] Mi azar por internet a ' + g + ' no salió: ' + (e && e.message)); });
  },

  // (4) fqn: el Ng revelado tiene que casar con SU compromiso (con mi rid y mi pk); si no, sin código (el bueno, si llega, aún vale)
  async _onRecoveryNonce(p, from, info) {
    var r = this._recNorm(), g = _nid(from), net = !!(info && info.net), key = g + (net ? ':n' : '');
    var st = r && r.fq && r.fq[key];
    if (!st || st.sas || r.done || String(p.rid || '') !== r.rid || !fxNonceOk(p.ng)) return;
    if ((await fxCommit(p.ng, r.rid, st.pk, g)) !== st.c) { console.warn('[FENIX] El azar de ' + g + ' no casa con su compromiso: sin código'); return; }
    st.sas = await fxSas(p.ng, st.nn, r.rid, st.pk, g);
    r.sas[key] = st.sas;
    console.log('[FENIX] Código para ' + g + ' listo: enséñaselo' + (net ? ' (o díctaselo, va por internet)' : ''));
    this._recoveryEvent('code', { sas: st.sas, g: g, gnet: net });
  },

  _recoveryEvent(state, extra) {
    var s = this.recoveryState();
    try { window.dispatchEvent(new CustomEvent('nexo:fenix:recovery', { detail: Object.assign({ state: state, asked: s.asked || 0, net: s.net || 0,
      got: s.got || 0, need: s.need || this.cfg.t, bt: !!s.bt }, extra || {}) })); } catch (e) {}
  },

  async _onRecoveryPiece(p, from, info) {
    var r = this._recNorm();
    if (!r || r.done || !p || !_isNx(_nid(p.o)) || !/^[0-9a-f]{64}$/.test(p.share || '') || !(p.idx >= 1 && p.idx <= 255)) return;
    var o = _nid(p.o);
    r.pieces[o] = r.pieces[o] || {};
    r.pieces[o][p.idx] = { idx: p.idx, share: p.share, blob: p.blob || null, ep: p.ep, n: p.n, t: p.t, by: from, fa: p.fa || null, r: p.r || 1, net: !!(info && info.net), kb: /^[0-9a-f]{64}$/.test(p.kb || '') };
    if (/^[0-9a-f]{64}$/.test(p.kb || '')) {
      // S7b · P-25: desde ahora cada guardián tiene su kb (fxKbGuardian, atada a su trozo); un guardián con copia de antes, la común
      var kbG = await fxKbGuardian(p.kb, o, p.idx, p.share);
      if (kbG) (r.kbs[o] = r.kbs[o] || {})[kbG] = 1;
      (r.kbs[o] = r.kbs[o] || {})[p.kb] = 1;
    }
    if (Array.isArray(p.gs)) p.gs.slice(0, 20).forEach(function(g) { g = _nid(g); if (_isNx(g)) (r.gs[o] = r.gs[o] || {})[g] = 1; });
    if (p.pz && /^[0-9a-f]{32}$/.test(p.pz.s || '') && p.pz.i > 0) r.pz[o] = { s: p.pz.s, i: Number(p.pz.i), op: /^[0-9a-f]{16}$/.test(p.pz.op || '') ? p.pz.op : undefined };
    var got = Object.keys(r.pieces[o]).length;
    console.log('[FENIX] Recibido el fragmento ' + p.idx + ' de la cuenta ' + o + ' (' + got + ' de ' + p.t + (info && info.net ? ', por internet' : '') + (p.kb ? ', con la parte en persona' : '') + ')');
    this._recoveryEvent('progress');
    this._askNetPending();
    if (got >= p.t) await this._tryRestore(o);
  },

  // 03-12: se prueban combinaciones de t trozos (de la copia más nueva primero) hasta que una descifra (AES-GCM comprueba trozos y
  // copia), con un tope. Fase 3: cada combinación con cada llave posible (⊕ K_bt recibida, ⊕ K_pin; y la regla vieja sin K_bt).
  // 07-12: de UNO en uno (un trozo que llega mientras se prueba un PIN, o dos toques en «Aceptar», no prueban dos a la vez: la espera
  // por PIN equivocado cuenta cada intento) y nada si ya se recuperó
  _tryRestore(o) {
    var self = this, run = function() { var r = self.recovery; return (r && !r.done) ? self._tryRestore1(o) : null; };
    self._trq = (self._trq || Promise.resolve()).then(run, run);
    return self._trq;
  },
  async _tryRestore1(o) {
    var r = this.recovery, pieces = r.pieces[o], list = Object.keys(pieces).map(function(k) { return pieces[k]; });
    list.sort(function(a, b) { return (b.ep - a.ep) || (a.idx - b.idx); });
    var t = list[0].t, sc = new ShardCrypto();
    if (!(t >= 1) || list.length < t) return;
    var kbsH = Object.keys(r.kbs[o] || {}), pz = r.pz[o], kp = null, a2 = null, opEv = null;
    // S7b · P-25: cada kb es la de UN guardián (atada a su trozo): se prueba quitándola con cada trozo recibido (y tal cual: copias de antes)
    for (var q = 0, nk = kbsH.length; q < nk; q++) {
      for (var w = 0; w < list.length; w++) { var kq = await fxKbGuardian(kbsH[q], o, list[w].idx, list[w].share); if (kq && kbsH.indexOf(kq) < 0) kbsH.push(kq); }
    }
    var kbs = kbsH.map(_unhex);
    var v2 = list.some(function(p) { return p.r >= 2; });
    if (!kbs.length) { console.log('[FENIX] Hay ' + list.length + ' fragmentos pero falta la confirmación EN PERSONA (Bluetooth): sin ella la cuenta no se abre' + (v2 ? '' : ' (copia de la regla vieja: desde la 3247 tampoco sin ella)')); this._recoveryEvent('need_bt'); return; } // 3247 (D)
    if (pz) {
      if (await this._pinEsperando()) return;
      if (!r.pin) { console.log('[FENIX] Esta cuenta pide además su PIN de Fénix'); this._recoveryEvent('need_pin'); return; }
      kp = await fxPinKey(r.pin, pz.s, pz.i, { oprf: !!pz.op }); // Argon2id si pz.i es su perfil; PBKDF2 (copias de antes del 07-12) si no
      if (!kp) { r.pin = null; this._recoveryEvent('pin_bad'); return; }
      a2 = kp;
      if (pz.op) {
        // Seguridad 07-12: el PIN pasa por el Keystore del guardián, que cuenta el intento (fenix_oprf.js)
        opEv = await this._opRecuperar(o, a2);
        if (!opEv.kp) {
          r.pin = null;
          console.warn('[FENIX] PIN con el guardián: no evaluó (' + opEv.err + ')');
          this._recoveryEvent(opEv.err === 'bloq' ? 'pin_blocked' : opEv.err === 'espera' ? 'pin_locked' : 'need_bt', opEv.until ? { until: opEv.until } : null);
          return;
        }
        kp = opEv.kp;
      }
    }
    var seen = {}, blobs = list.filter(function(p) { if (!p.blob || seen[p.blob]) return false; seen[p.blob] = 1; return true; });
    if (!blobs.length) { console.log('[FENIX] Aún no tengo la copia cifrada (la trae un contacto en persona)'); return; }
    var open = async function(K) {
      var key = await _subtle().importKey('raw', K, 'AES-GCM', false, ['decrypt']);
      for (var i = 0; i < blobs.length; i++) {
        try {
          var raw = _unb64(blobs[i].blob);
          var pt = await _subtle().decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12), additionalData: _aad(o, blobs[i].ep) }, key, raw.subarray(12));
          var acc = JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
          if (acc && _nid(acc.nexoId) === o) return { acc: acc, ep: blobs[i].ep };
        } catch (e) {}
      }
      return null;
    };
    var pick = [], tries = 0, MAX_TRIES = 300, got = null, pts = null, K = null, cand = null;
    for (var a = 0; a < t; a++) pick.push(a);
    while (pick && tries < MAX_TRIES && !got) {
      tries++;
      pts = pick.map(function(k) { return { x: list[k].idx, y: _unhex(list[k].share) }; });
      var cs = fxKeyCandidates(sc.interpAt(pts, 0), kbs, kp);
      for (var c = 0; c < cs.length && !got; c++) { got = await open(cs[c].k); if (got) { K = cs[c].k; cand = cs[c]; } }
      if (got) break;
      pick = _nextCombo(pick, list.length); // siguiente combinación (orden lexicográfico)
    }
    if (!got) {
      if (pz) {
        r.pin = null;
        var until = Math.max(await this._pinFallo(), (opEv && opEv.until) || 0); // (con el guardián manda la espera más larga)
        console.warn('[FENIX] La cuenta no se abre: PIN equivocado (o faltan fragmentos); el siguiente intento, en ' + Math.round((until - Date.now()) / 60000) + ' min');
        this._recoveryEvent('pin_bad', { until: until });
        return;
      }
      console.warn('[FENIX] Con estos ' + list.length + ' fragmentos la cuenta no se descifra (' + tries + ' combinaciones); espero más');
      return;
    }
    if (tries > 1) console.warn('[FENIX] Recuperada con otra combinación de fragmentos (' + tries + ' intentos): alguno venía dañado o era de una copia anterior');
    if (pz) await this._pinBien();
    if (opEv) this._opExito(o, K, opEv); // el guardián pone sus intentos a cero
    r.done = true;
    clearTimeout(r.timer);
    // Todos los trozos del mismo polinomio (para seguir cuidando la cuenta)
    var shares = [];
    for (var x = 1; x <= got.acc.n; x++) shares.push(_hex(sc.interpAt(pts, x)));
    var pzN = pz ? { s: pz.s, i: pz.i, kp: _hex(a2 || kp) } : null; // (kp = Argon2id del PIN; lo del guardián se vuelve a dar de alta)
    if (pzN && fxPinA2(pz.i)) { pzN.kdf = 'argon2id'; pzN.v = 2; }
    await this._restore(got.acc, K, shares, got.ep, list, { kb: cand.kb ? _hex(cand.kb) : null, pz: pzN });
  },

  // ---------- 07-12: espera tras PIN equivocados (sobrevive a reiniciar la app) ----------
  async _pinCandado() {
    if (!this._pl) {
      var x = await fxLeerJson(PINLOCK_FILE), v = x.v && typeof x.v === 'object' ? x.v : { n: 0, until: 0 };
      if (x.st === 'fallo') return v; // (no se pudo leer: se vuelve a leer la próxima vez)
      this._pl = v;
    }
    return this._pl;
  },
  // true (y avisa con la hora) si todavía toca esperar
  async _pinEsperando() {
    var lk = await this._pinCandado(), falta = fxPinFalta(lk, Date.now());
    if (!(falta > 0)) return false;
    if (this.recovery) this.recovery.pin = null;
    console.log('[FENIX] PIN de Fénix: espera ' + Math.ceil(falta / 60000) + ' min antes de probar otro');
    this._recoveryEvent('pin_locked', { until: Date.now() + falta });
    this._pinLuego(Date.now() + falta);
    return true;
  },
  async _pinFallo() {
    var lk = await this._pinCandado(), now = Math.max(Date.now(), Number(lk.seen) || 0);
    lk.n = (Number(lk.n) || 0) + 1; lk.seen = now; lk.until = now + fxPinEspera(lk.n);
    this._pl = lk;
    await fxGuardarJson(PINLOCK_FILE, lk, String(lk.n));
    this._pinLuego(lk.until);
    return lk.until - now + Date.now();
  },
  async _pinBien() {
    var lk = await this._pinCandado();
    if (!lk.n && !lk.until) return;
    this._pl = { n: 0, until: 0, seen: Math.max(Date.now(), Number(lk.seen) || 0) };
    await fxGuardarJson(PINLOCK_FILE, this._pl, '0');
  },
  // Al terminar la espera se vuelve a pedir el PIN (si la recuperación sigue)
  _pinLuego(until) {
    var self = this, ms = until - Date.now();
    clearTimeout(this._plT);
    if (ms > 0 && ms < 0x7fffffff) this._plT = setTimeout(function() { if (self.recovery && !self.recovery.done && self._recBest()) self._recoveryEvent('need_pin'); }, ms + 1000);
  },

  async _restore(acc, K, shares, ep, pieces, keys) {
    var now = Date.now();
    keys = keys || {};
    console.log('[FENIX] Cuenta ' + acc.nexoId + ' recuperada (' + acc.contacts.length + ' contactos): escribiendo y reiniciando');
    var keepNew = this.ent ? await this.ent.onRestore(acc, pieces, this.recovery) : false; // 3148: principio A (llave nueva)
    // 3149 (revisión): una copia hecha con Fénix Entorno no trae llaves privadas: sin él, el teléfono nuevo se queda con las suyas
    if (!keepNew && acc.feOnly) console.warn('[FENIX] La copia no trae llaves privadas (Fénix Entorno): me quedo con mi llave nueva');
    // 06-12: NEXO ID y llaves con el mismo código que la copia del teléfono (cuenta_datos.js; el NEXO ID en MAYÚSCULAS, como lo lee
    // ble_helpers). Antes el NEXO ID iba al archivo antes de onRestore; el orden no importa: nada lo lee hasta reiniciar.
    await cuentaEscribirLlaves(acc, _save, { sinLlaves: keepNew || acc.feOnly });
    var contacts = cuentaContactosRecuperados(acc, now, { sinLlaves: keepNew || acc.feOnly });
    if (typeof window.vaultNoteRemoveWhy === 'function') window.vaultNoteRemoveWhy('cuenta recuperada con Fénix (lista de la copia)');
    if (typeof window.vaultSaveContacts === 'function') window.vaultSaveContacts(contacts);
    var nodes = {};
    Object.keys(acc.nodes || {}).forEach(function(nx) { nodes[nx] = { idx: acc.nodes[nx], assignedAt: now, ep: ep, lastPing: 0, lastProof: 0 }; });
    pieces.forEach(function(p) { if (nodes[p.by]) nodes[p.by].lastProof = now; });
    // Fase 3: con K_bt se sigue con la regla nueva; recuperada con trozos de la regla vieja, la próxima vuelta del dueño la migra
    this.state = { v: 1, k: _hex(K), n: acc.n, t: acc.t, shares: shares, ep: ep, nodes: nodes, startedAt: now, restoredAt: now };
    if (keys.kb) { this.state.r = 2; this.state.kb = keys.kb; this.state.pin = !!keys.pz; }
    if (Array.isArray(acc.ks)) this.state.oldKs = acc.ks.filter(function(k) { return /^[0-9a-f]{64}$/.test(k || ''); }).slice(0, 8);
    // S7b · P-18: los segmentos que devuelvan los guardianes pueden venir con la llave anterior: se re-cifran (_segRecifrar) y, mientras
    // dura la marca de recuperada, ninguna llave anterior se suelta
    if (this.state.oldKs && this.state.oldKs.length) { this.state.segPend = true; this.state.oldAt = now; }
    if (this.roto) { delete this.roto.state; delete this.roto.pz; } // 07-12: la cuenta recuperada sustituye a lo que no se podía leer
    if (keys.pz) { this.pz = keys.pz; await this._savePin(); }
    await this._saveState();
    // Fase 3 punto 5: la cuenta se usa YA; durante 24 h (3+ trozos) o 48 h (1–2) los contactos ven el aviso con «No fue él»
    if (this.aviso) await this.aviso.onRestored(acc, now, fxAvisoMs(acc.n));
    try { window.dispatchEvent(new CustomEvent('nexo:fenix:restored', { detail: { nexoId: acc.nexoId, contacts: contacts.length } })); } catch (e) {}
  },
};
