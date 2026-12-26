/**
 * fenix_aviso.js — Fénix fase 3, punto 5 (dueño 06-12, docs/FENIX.md): «la cuenta se usa YA; el aviso no frena».
 *
 * Teléfono nuevo (recién recuperado): crea un id de dispositivo propio (rd, no va en la copia) y avisa a TODOS sus contactos
 * «X recuperó su cuenta en otro teléfono» (paquete 'fa', firmado con la identidad de la cuenta): de cerca al conectar y por internet
 * por el buzón por NEXO ID (net_link.sendFenix: llega aunque no esté en línea; los relés lo guardan 7 días). También a su propio
 * buzón: si el teléfono anterior sigue vivo, lo ve.
 * Contactos: ven el aviso durante 24 h (3+ trozos) o 48 h (1–2) desde que les llega (30 días quien puede decir que no); los guardianes de X (y el teléfono anterior)
 * tienen el botón «No fue él». Al tocarlo sale un 'fn' firmado (el guardián con SU clave + la lista de guardianes firmada por X al
 * respaldar, para que lo compruebe quien no lo conoce; el teléfono anterior con la identidad de X y su desbloqueo) a todos los
 * contactos de X (lista firmada) y al buzón de X. Quien lo acepta deja de confiar en ese teléfono (fenix_rev.js): no le entrega ni
 * le acepta mensajes y muestra un aviso claro.
 */
import { e2eSign, e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { t } from '../ui/i18n.js';
import { fxAvisoBody, fxVetoBody, fxRosBody, FX_AVISO_LONG, FX_AVISO_SHORT } from './fenix_regla.js';
import { fxRevLoad, fxRevNoteLink } from './fenix_rev.js';
import { _nid, _isNx, _rand, _hex, _utf8, _b64, _unb64, _plugin, _save } from './fenix_util.js';
import { storeGuard } from '../vault/carga_segura.js';
import { isBlocked } from '../ui/bloqueo.js';

var FILE = 'nexo_fenix_aviso.json';
var RD_KEY = 'nexo_fenix_rd'; // copia inmediata del rd (el kx puede salir antes de leer el archivo)
function _lsGet() { try { return (typeof localStorage !== 'undefined' && localStorage.getItem(RD_KEY)) || ''; } catch (e) { return ''; } }
function _lsSet(v) { try { if (typeof localStorage !== 'undefined') localStorage.setItem(RD_KEY, v); } catch (e) {} }
// SEG-H: cuánto después de MI aviso vale el «No fue él» de un guardián, por mi reloj (la hora de dentro la pone él: con una de entonces lo podía decir
// meses después y devolver al contacto a la llave de un teléfono robado). El aviso dura 48 h; lo demás, para lo que tarde en llegar por el buzón
var NOFUE_MS = 30 * 86400000; // SEG-M2 (dueño 23-12): «No fue él» / «No fui yo» sigue vivo después de entrar (antes, 24-48 h)
var VETO_MAX_MS = 2 * NOFUE_MS, // cada uno cuenta desde que LE llegó el aviso, y a un guardián le pudo llegar hasta NOFUE_MS después que a mí
    OUT_MS = 30 * 86400000, REPITE_MS = 20 * 3600000;
var SLACK = 3600000, FUTURE = 600000, PUMP_MS = 30000;
var _HEX32 = /^[0-9a-f]{32}$/, _SIG = /^[A-Za-z0-9+/=]{40,200}$/, _PK = /^[A-Za-z0-9+/=]{80,100}$/;

async function _verify(pkB64, sigB64, text) {
  try {
    if (!_PK.test(pkB64 || '') || !_SIG.test(sigB64 || '')) return false;
    var s = crypto.subtle, k = await s.importKey('raw', _unb64(pkB64), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await s.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _unb64(sigB64), _utf8(text));
  } catch (e) { return false; }
}
async function _sign(text) { var s = await e2eSign(_utf8(text)); return s ? _b64(s) : null; }
function _ev(name, detail) { try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }
function _clampMs(ms) { return Math.max(FX_AVISO_SHORT, Math.min(FX_AVISO_LONG, Number(ms) || FX_AVISO_LONG)); }

export class FenixAviso {
  constructor(ble, fx) {
    this.ble = ble; this.fx = fx;
    this.d = { mine: null, seen: {}, claims: {}, rev: {}, out: [], vpend: {} };
    this.sent = {};      // (sesión) qué se mandó ya por cada enlace
    this.gate = null;    // pruebas: sustituye al desbloqueo (fx.ent.gate = appLockConfirm)
    this.ready = null;
    var self = this;
    this._g = storeGuard(FILE, function() { self._save(); }); // S-28: sin poder leerlo no se escribe encima
    this._timer = null;
  }
  me() { return _nid(this.ble && this.ble.localNexoId); }
  _contacts() { return (this.ble && typeof this.ble.getBLEContacts === 'function') ? (this.ble.getBLEContacts() || []) : []; }
  _contact(nx) { return this._contacts().find(function(c) { return _nid(c.nexoId || c.deviceUUID) === nx; }) || null; }
  init() {
    var self = this;
    if (self.ready) return self.ready;
    self.ready = self._g.load(_plugin(), function(d) { // (leído tarde: se une con lo apuntado entretanto)
      if (d && typeof d === 'object') {
        if (!self.d.mine && d.mine) self.d.mine = d.mine;
        ['seen', 'claims', 'rev'].forEach(function(k) {
          var de = d[k], ya = self.d[k];
          if (!de || typeof de !== 'object') return;
          self.d[k] = Object.assign({}, de, ya);
          Object.keys(ya).forEach(function(x) {
            var a = de[x], b = ya[x];
            if (!a || !b) return;
            // un teléfono ya rechazado lo sigue estando; un aviso que llegó dos veces no pierde su «No fue él» ni alarga su plazo
            if (k === 'rev') {
              b.de = Object.assign({}, b.de); Object.keys(a.de || {}).forEach(function(g) { b.de[g] = Math.max(a.de[g], b.de[g] || 0); });
              b.rd = (a.rd || []).filter(function(r) { return b.rd.indexOf(r) < 0; }).concat(b.rd).slice(-10);
              if (a.dr) b.dr = Object.assign({}, a.dr, b.dr);
              if (a.kr) b.kr = Object.assign({}, a.kr, b.kr);
              if (a.ik) b.ik = a.ik.filter(function(q) { return (b.ik || []).indexOf(q) < 0; }).concat(b.ik || []).slice(-10); // (y las llaves que estrenaron)
            }
            else if (a.rd === b.rd) self.d[k][x] = Object.assign({}, b, a);
          });
        });
        self.d.rosAntes = Object.assign({}, d.rosAntes, self.d.rosAntes);
        if (Array.isArray(d.out)) self.d.out = d.out.concat(self.d.out);
        Object.keys(d.vpend || {}).forEach(function(x) { self.d.vpend[x] = (d.vpend[x] || []).concat(self.d.vpend[x] || []).slice(-20); });
      }
      fxRevLoad(self.d.rev);
      if (self.d.mine && self.d.mine.rd) _lsSet(self.d.mine.rd);
    }).then(function() {
      if (!self._timer) self._timer = setInterval(function() { self._pump(); }, PUMP_MS);
      setTimeout(function() { self._pump(); }, 3000);
      // un «No fue él» que esperaba su aviso y la app se cerró entre medias
      Object.keys(self.d.vpend || {}).forEach(function(nx) { var sn = self.d.seen[nx]; if (sn) setTimeout(function() { self._vetosEnEspera(nx, sn.rd).catch(function() {}); }, 0); });
    });
    return self.ready;
  }
  _save() { return this._g.hold() ? Promise.resolve() : _save(FILE, JSON.stringify(this.d)); }

  // ---------- teléfono nuevo ----------
  myRd() { var rd = (this.d.mine && this.d.mine.rd) || _lsGet(); return /^[0-9a-f]{32}$/.test(rd) ? rd : ''; }
  // pkN (SEG-0): la llave con la que se queda este teléfono si estrenó una (Entorno); con la vieja, que ya no tiene, el aviso no se firmaba nunca
  async onRestored(acc, rs, ms, pkN) {
    var pk = null;
    if (pkN) pk = pkN; else try { pk = JSON.parse(acc.identity || 'null').pub || null; } catch (e) {}
    this.d.mine = { nx: _nid(acc.nexoId), rs: rs, rd: _hex(_rand(16)), ms: _clampMs(ms), pk: pk, done: {} };
    _lsSet(this.d.mine.rd);
    await this._save();
    console.log('[FENIX] Cuenta usable ya; aviso a los contactos durante ' + Math.round(this.d.mine.ms / 3600000) + ' h (pueden decir «No fue él»)');
  }
  // El aviso firmado (con la identidad de la cuenta: se firma tras el reinicio, cuando ya es la recuperada)
  async _aviso() {
    var m = this.d.mine;
    if (!m || (m.vetoed && !m.sigue) || Date.now() > m.rs + NOFUE_MS) return null; // (mientras se pueda decir que no: el guardián que estuvo días sin abrir también lo ve)
    if (m.sig) return { nx: m.nx, rs: m.rs, rd: m.rd, ms: m.ms, sig: m.sig };
    if (!m.pk || e2eMyPublicKey() !== m.pk || this.me() !== m.nx) return null;
    var a = { nx: m.nx, rs: m.rs, rd: m.rd, ms: m.ms };
    a.sig = await _sign(fxAvisoBody(a));
    if (!a.sig) return null;
    m.sig = a.sig;
    await this._save();
    return a;
  }

  // Un contacto conectado (kx): el aviso y los «No fue él» pendientes, una vez por sesión y enlace
  onPeer(nx, dev) {
    var self = this;
    if (!dev || !self.fx || typeof self.fx._ctl !== 'function') return;
    var s = self.sent[nx + '|' + dev] = self.sent[nx + '|' + dev] || {};
    self.init().then(function() { return self._aviso(); }).then(function(a) {
      if (a && !s.fa && !isBlocked(nx)) { // al bloqueado, nada (dueño 25-12): si se desbloquea, le llega
        s.fa = 1; self.fx._ctl(dev, Object.assign({ type: 'fa', a: a }, self._miRegistro())); }
      self.d.out.forEach(function(o) { if (o.to.indexOf(nx) >= 0 && !s['fn' + o.v.rd]) { s['fn' + o.v.rd] = 1; self.fx._ctl(dev, { type: 'fn', v: o.v }); } });
    }).catch(function() {});
  }
  // El kx de un enlace dice qué teléfono es (rd, solo el que recuperó una cuenta)
  noteKx(nx, dev, rd) { fxRevNoteLink(nx, dev, rd); }

  // Por el buzón de internet: avisos a todos mis contactos (y a mi propio buzón) y los «No fue él» pendientes. Reintenta lo que no salió
  async _pump() {
    try { for (var rx in this.d.rev) await this._finRev(rx); } catch (e) {}
    var net = this.ble && this.ble.net, self = this;
    if (!net || typeof net.sendFenix !== 'function' || this._pumping) return;
    this._pumping = true;
    try {
      if (this.fx && this.fx.ent && typeof this.fx.ent.pumpNet === 'function') await this.fx.ent.pumpNet(); // SEG-0: primero el registro (con él aceptan la llave que firma el aviso)
      var a = await this._aviso();
      if (a) {
        var m = this.d.mine, to = this._contacts().map(function(c) { return _nid(c.nexoId || c.deviceUUID); }).filter(_isNx).concat([m.nx]);
        for (var i = 0; i < to.length; i++) {
          if (m.done[to[i]] && Date.now() - m.done[to[i]] < REPITE_MS || isBlocked(to[i])) continue; // a diario: su buzón solo mira hoy y ayer (quien ya lo vio lo ignora)
          // con el registro solo si va sellado (lleva la lista de guardianes): al contacto con clave, o a mi teléfono anterior con la suya
          var reg = this._miRegistro(), ct = this._contact(to[i]), sella = to[i] === m.nx ? (reg && reg.r.old.ik) : (ct && ct.publicKey);
          try { await net.sendFenix(to[i], { k: 'fa', p: Object.assign({ a: a }, sella ? reg : null) }, sella || undefined); m.done[to[i]] = Date.now(); } catch (e) { break; } // sin red: la próxima vuelta
        }
        await this._save();
      }
      var now = Date.now();
      this.d.out = this.d.out.filter(function(o) { return now - o.v.ts < OUT_MS; });
      for (var j = 0; j < this.d.out.length; j++) {
        var o = this.d.out[j];
        for (var k = 0; k < o.to.length; k++) {
          if (o.done[o.to[k]] && now - o.done[o.to[k]] < REPITE_MS) continue; // a diario, como el registro que frena: el buzón solo mira hoy y ayer
          // el registro solo sellado; al teléfono rechazado, con SU llave (ya no es la del contacto)
          var v1 = o.v, cv = this._contact(o.to[k]), sv = o.to[k] === o.v.o && o.v.r ? o.v.r.nw.ik : (cv && cv.publicKey);
          if (!sv && v1.r) { v1 = Object.assign({}, v1); delete v1.r; }
          try { await net.sendFenix(o.to[k], { k: 'fn', p: { v: v1 } }, sv || undefined); o.done[o.to[k]] = Date.now(); } catch (e) { break; }
        }
      }
      if (this.d.out.length) await this._save();
    } catch (e) { console.warn('[FENIX] Avisos: ' + (e && e.message)); }
    self._pumping = false;
  }

  // ---------- lo que llega ('fa' / 'fn') ----------
  handle(p, dev, info) {
    var self = this;
    // SEG-0: el aviso lo firma la llave NUEVA: el registro que la hace buena viene dentro y se mira primero (con sus comprobaciones de
    // siempre), así no importa cuál llegue antes
    self.init().then(function() { return p.type === 'fa' ? self._registro(p.r, dev) : null; })
      .then(function() { return p.type === 'fa' ? self._onAviso(p.a, dev) : self._onVeto(p.v, dev); })
      .catch(function(e) { console.warn('[FENIX] ' + (e && e.message)); });
    return true;
  }

  _miRegistro() { var e = this.fx && this.fx.ent, r = e && e.on() && e.mine; return r ? { r: r } : null; }
  async _registro(r, dev) {
    var e = this.fx && this.fx.ent;
    if (r && typeof r === 'object' && e && typeof e.conRegistro === 'function') await e.conRegistro(r, dev);
  }
  // SEG-H: ¿la llave de ese registro es la de un teléfono ya rechazado?
  llaveFuera(nx, ik) { var r = this.d.rev[_nid(nx)]; return !!(r && r.ik && r.ik.indexOf(ik) >= 0); }
  // SEG-M2: tras el último «no», la cuenta volvió con OTRA llave y con la fe de sus guardianes dada DESPUÉS de él → fuera la pausa de internet
  // (fenix_rev.js, `fin`). Si luego el teléfono de siempre lo deshace, vuelve. Se repasa en cada vuelta: vale también para lo de antes
  async _finRev(nx) {
    var r = this.d.rev[nx], c = this._contact(nx), fe = c && c.fe, era = !!(r && r.fin), es = era;
    if (!r || !fe) return;
    if (era) es = fe.st !== 'vetoed';
    else if (fe.st === 'ok' && c.publicKey && (r.ik || []).indexOf(c.publicKey) < 0 && fe.rec && fe.rec.nw.ik === c.publicKey) {
      var no = Math.max.apply(null, Object.keys(r.de || {}).map(function(g) { return r.de[g]; }).concat(r.de ? [] : r.at || 0));
      es = (fe.rk === 1 && fe.ap && fe.ap.nik === c.publicKey && fe.ap.ts > this._noA(r, c.publicKey)) || Math.max(fe.rk === 1 && fe.ap ? fe.ap.ts : 0, fe.desde || Math.min.apply(null, (fe.rec.att || []).map(function(a) { return a.ts; }))) > no; // sin `desde` (aceptada con otra versión): todas
    }
    if (es === era) return;
    if (es) r.fin = Date.now(); else delete r.fin;
    fxRevLoad(this.d.rev); await this._save();
    try { if (this.ble && this.ble.net && typeof this.ble.net._bgConfig === 'function') this.ble.net._bgConfig(); } catch (e) {}
  }
  // Entró su registro: los «No fue él» que esperaban se miran otra vez
  async trasRegistro(nx) {
    // La lista con la que le diré que no a esa llave si hace falta: la que firmó la llave de ANTES, nunca una que pudo dejar quien entró
    var c0 = this._contact(nx), prev = c0 && c0.fe && c0.fe.prevIk, ra = this.d.rosAntes = this.d.rosAntes || {}, cand = [this._rosDe(nx), ra[nx] && ra[nx].ros], r0 = null;
    for (var ci = 0; prev && !r0 && ci < cand.length; ci++) if (cand[ci] && (await _verify(prev, cand[ci].sig, fxRosBody(cand[ci])))) r0 = cand[ci];
    if (r0) { ra[nx] = { ik: c0.publicKey, ros: r0 }; await this._save(); }
    await this._finRev(nx);
    var l = this.d.vpend[nx] || [];
    if (!l.length) return;
    this.d.vpend[nx] = [];
    for (var i = 0; i < l.length; i++) await this._onVeto(l[i], '');
  }
  // nk: la llave de un registro bueno que viene en el mismo paquete (de un «No fue él»: aún no es la del contacto)
  async _onAviso(a, dev, nk) {
    if (!a || !_isNx(_nid(a.nx)) || typeof a.rs !== 'number' || !(a.rs > 0) || typeof a.ms !== 'number' || !_HEX32.test(a.rd || '') || !_SIG.test(a.sig || '')) return 'shape';
    var nx = _nid(a.nx), now = Date.now();
    if (nx === this.me()) {
      // Alguien recuperó MI cuenta en otro teléfono (yo soy el anterior), o es mi propio aviso que vuelve
      if (a.rd === this.myRd() || this.d.claims[a.rd]) return 'mine';
      if (!(await _verify(e2eMyPublicKey(), a.sig, fxAvisoBody(a)))) return 'bad_sig';
      this.d.claims[a.rd] = { rs: a.rs, rd: a.rd, at: now, until: now + NOFUE_MS };
      await this._save();
      console.warn('[FENIX] Otro teléfono recuperó MI cuenta: puedo decir «No fui yo»');
      _ev('nexo:fenix:aviso', { self: true, nx: nx, rd: a.rd, rs: Math.min(a.rs, now), until: this.d.claims[a.rd].until, canVeto: true });
      return 'claim';
    }
    var c = this._contact(nx);
    if (!c || !c.publicKey) return 'not_contact';
    if (dev && !/^(net|lan)/i.test(String(dev))) fxRevNoteLink(nx, dev, a.rd); // llegó por un enlace de cerca: ese enlace es el teléfono nuevo
    var cur = this.d.seen[nx];
    if (cur && cur.rd === a.rd) return 'dup';
    var fe = c.fe, ik = '';
    if (await _verify(c.publicKey, a.sig, fxAvisoBody(a))) ik = fe && fe.st === 'ok' && fe.rec && fe.rec.nw.ik === c.publicKey ? c.publicKey : ''; // (la que puso su registro, no una aceptada a mano)
    else if (nk && (await _verify(nk, a.sig, fxAvisoBody(a)))) ik = nk;
    else {
      console.warn('[FENIX] Aviso de recuperación de ' + nx + ' sin firma de su llave de ahora: no se muestra'); return 'bad_sig';
    }
    this.d.seen[nx] = { rs: a.rs, rd: a.rd, at: now, until: now + NOFUE_MS, vis: now + _clampMs(a.ms), ms: a.ms, sig: a.sig }; // vis: hasta cuándo lo ve quien no es guardián
    if (ik) this.d.seen[nx].ik = ik; // la llave que estrenó ese teléfono
    var ra = (this.d.rosAntes || {})[nx], miRos = this._rosDe(nx, ra && ra.ik === ik ? ra : null); if (miRos) this.d.seen[nx].ros = miRos; // SEG-M2: quien entró no puede quitarme el botón borrando lo que le guardo
    var rv = this.d.rev[nx];
    if (rv && rv.rd.indexOf(a.rd) >= 0) { this.d.seen[nx].vetoed = now; await this._save(); await this._llaveRechazada(nx, ik); return 'rechazado'; } // ya se había dicho «No fue él»
    await this._save();
    var guardian = !!(this.fx && this.fx.store && this.fx.store.owners[nx]);
    console.log('[FENIX] ' + nx + ' recuperó su cuenta en otro teléfono' + (guardian ? ' (soy su guardián: puedo decir «No fue él»)' : ''));
    _ev('nexo:fenix:aviso', { nx: nx, name: c.name || nx, rd: a.rd, rs: Math.min(a.rs, now), until: this.d.seen[nx].until, canVeto: guardian });
    await this._vetosEnEspera(nx, a.rd);
    return 'seen';
  }

  // La lista firmada con la que soy guardián de esa cuenta (o la que tenía cuando llegó el aviso)
  // Primero la de ENTONCES: quien entró puede borrarla o cambiarla por otra suya
  _rosDe(nx, s) { var rec = this.fx && this.fx.store && this.fx.store.owners[nx]; return (s && s.ros) || (rec && rec.ros) || null; }

  async _vetosEnEspera(nx, rd) {
    var l = this.d.vpend[nx] || [], van = l.filter(function(v) { return v.rd === rd; });
    if (!van.length) return;
    this.d.vpend[nx] = l.filter(function(v) { return v.rd !== rd; });
    for (var i = 0; i < van.length; i++) await this._onVeto(van[i], '');
  }

  // Avisos activos (para Ajustes y la primera pantalla): [{ nx, name, rd, until, canVeto, self }]
  list() {
    var now = Date.now(), self = this, out = [];
    Object.keys(this.d.seen).forEach(function(nx) {
      var s = self.d.seen[nx];
      var g = !!(s.ros || (self.fx && self.fx.store && self.fx.store.owners[nx]));
      if ((g ? s.until : s.vis || s.until) > now && !s.vetoed) { var c = self._contact(nx); out.push({ nx: nx, name: (c && c.name) || nx, rd: s.rd, rs: Math.min(s.rs, s.at), until: s.until, canVeto: g }); }
    });
    Object.keys(this.d.claims).forEach(function(rd) { var s = self.d.claims[rd]; if (s.until > now && !s.vetoed) out.push({ nx: self.me(), self: true, rd: rd, rs: Math.min(s.rs, s.at), until: s.until, canVeto: true }); });
    var en = self.fx && self.fx.ent; // con llave nueva (Entorno), el teléfono de siempre se entera por el registro
    if (en && typeof en.reclamos === 'function') en.reclamos().forEach(function(x) { out.push({ nx: self.me(), self: true, rd: 'fe:' + x.n, rs: x.rs, until: x.until, canVeto: true }); });
    return out;
  }

  // «No fue él» (guardián) / «No fui yo» (teléfono anterior). → 'sent' | motivo
  async veto(nx, rd) {
    await this.init();
    nx = _nid(nx);
    var me = this.me(), now = Date.now(), v, to;
    if (nx === me && /^fe:/.test(rd)) { var ve = await this.fx.ent.veto(rd.slice(3)); return /^sent/.test(ve) ? 'sent' : ve; }
    if (nx === me) {
      var cl = this.d.claims[rd];
      if (!cl || now > cl.until) return 'no_claim';
      // Como Fénix Entorno (3150, dueño 16-11): desde el teléfono anterior exige su desbloqueo (un ladrón con el teléfono abierto no frena al dueño)
      var gate = this.gate || (this.fx && this.fx.ent && this.fx.ent.gate);
      var g = gate ? await gate(t('fx3_veto_auth', 'Confirma que no fuiste tú')) : { ok: true };
      if (!g || g.none) return 'no_lock';
      if (!g.ok) return 'auth_failed';
      v = { o: me, rs: cl.rs, rd: rd, by: me, ts: now, k: 'o' };
      to = this._contacts().map(function(c) { return _nid(c.nexoId || c.deviceUUID); }).filter(_isNx);
      cl.vetoed = now;
    } else {
      var s = this.d.seen[nx], ros = this._rosDe(nx, s && s.rd === rd ? s : null);
      if (!ros && !(this.fx && this.fx.store && this.fx.store.owners[nx])) return 'not_guardian';
      if (!s || s.rd !== rd || now > s.until) return 'no_aviso';
      if (!ros) return 'no_roster';
      v = { o: nx, rs: s.rs, rd: rd, by: me, ts: now, k: 'g', ros: ros };
      if (s.sig) v.a = { nx: nx, rs: s.rs, rd: s.rd, ms: s.ms, sig: s.sig }; // SEG-H: el aviso va dentro, por si al otro no le llegó
      var cf = (this._contact(nx) || {}).fe;
      if (cf && cf.st === 'ok' && cf.rec) v.r = cf.rec; // y el registro de su llave nueva
      to = (ros.cs || []).concat((ros.g || []).map(function(x) { return x[0]; })).concat([nx]);
    }
    v.sig = await _sign(fxVetoBody(v));
    if (!v.sig) return 'no_key';
    if (nx !== me) await this._apply(v);
    var seen = {};
    to = to.map(_nid).filter(function(x) { if (!_isNx(x) || (x === me && nx !== me) || seen[x]) return false; seen[x] = 1; return true; }); // el anterior: también a mi buzón (lo ve el nuevo)
    if (nx === me) to.push(me);
    this.d.out.push({ v: v, to: to, done: {} });
    await this._save();
    var self = this;
    to.forEach(function(x) { var dev = self.fx && self.fx._readyDevice && self.fx._readyDevice(x); if (dev) { (self.sent[x + '|' + dev] = self.sent[x + '|' + dev] || {})['fn' + rd] = 1; self.fx._ctl(dev, { type: 'fn', v: v }); } });
    console.warn('[FENIX] «No fue él» para el teléfono que recuperó la cuenta ' + nx + ': aviso a ' + to.length + ' contacto(s)');
    this._pump();
    return 'sent';
  }

  async _onVeto(v, dev) {
    if (!v || !_isNx(_nid(v.o)) || !_isNx(_nid(v.by)) || !(v.rs > 0) || !_HEX32.test(v.rd || '') || !(v.ts > 0) || (v.k !== 'o' && v.k !== 'g') || !_SIG.test(v.sig || '')) return 'shape';
    var o = _nid(v.o), now = Date.now(), me = this.me();
    if (v.ts > now + FUTURE) return 'future';
    if (o === me && this.fx && this.fx.ent && typeof this.fx.ent.init === 'function') await this.fx.ent.init(); // (mi llave de antes: ent.mine)
    var ownerKey = o === me ? e2eMyPublicKey() : ((this._contact(o) || {}).publicKey || null);
    if (!ownerKey) return 'not_contact';
    // SEG-0: la lista de guardianes la firmó la llave de ANTES de la recuperación; tras aceptar la nueva se comprueba también con esa
    var fe = o === me ? null : (this._contact(o) || {}).fe, ent = this.fx && this.fx.ent;
    var antes = o === me ? (ent && ent.mine && ent.mine.old && ent.mine.old.ik) : (fe && fe.st === 'ok' && fe.prevIk);
    var key = null;
    if (v.k === 'o') { if (_nid(v.by) !== o) return 'shape'; key = ownerKey; }
    else {
      // SEG-H: SIEMPRE tiene que estar en la lista de guardianes que firmó el dueño (antes, siendo contacto mío, bastaba su firma)
      var by = _nid(v.by), gc = this._contact(by), ros = v.ros;
      if (ros && _nid(ros.nx) === o && Array.isArray(ros.g) && ((await _verify(ownerKey, ros.sig, fxRosBody(ros))) || (antes && (await _verify(antes, ros.sig, fxRosBody(ros)))))) {
        var hit = ros.g.find(function(x) { return Array.isArray(x) && _nid(x[0]) === by; });
        if (hit) key = gc && gc.publicKey && !gc.pendingKey && !gc.pkHearsay ? gc.publicKey : hit[1];
      }
      // un guardián que el dueño ya había quitado: con la lista vieja no vale (la del registro es la última que firmó)
      var rr = fe && fe.st === 'ok' && (ent && typeof ent.rosDe === 'function' ? await ent.rosDe(fe) : fe.ros); // (comprobada: la que viene en el registro se puede cambiar por el camino)
      if (key && this._quitado(ros, rr, by)) key = null;
      if (!key) return 'unknown_guardian';
    }
    if (!(await _verify(key, v.sig, fxVetoBody(v)))) { console.warn('[FENIX] «No fue él» de ' + v.by + ' sin firma válida: ignorado'); return 'bad_sig'; }
    if (o === me) {
      if (v.rd === this.myRd() && this.d.mine && !this.d.mine.vetoed) {
        this.d.mine.vetoed = now;
        // SEG-M2: si 2 guardianes más me confirmaron en persona, un solo «no» no me calla: sigo mandando mi registro y mi aviso, y cada contacto decide
        var at = (ent && ent.mine && ent.mine.att) || [], otro = _nid(v.by);
        if (v.k === 'g' && at.filter(function(x) { return x && _nid(x.g) !== otro && (x.ev || []).indexOf('cp') >= 0; }).length >= 2) this.d.mine.sigue = 1;
        await this._save();
        console.warn('[FENIX] Mi recuperación fue rechazada («No fue él»): los contactos ya no confían en este teléfono');
        _ev('nexo:fenix:vetoed', { self: true, nx: o, by: _nid(v.by) });
      }
      return 'self';
    }
    // Dentro del aviso (desde que me llegó, o si aún no me llegó: un «No fue él» reciente vale y frena al teléfono cuando aparezca)
    var s = this.d.seen[o];
    // SEG-H: un guardián solo puede rechazar un teléfono que anunció la recuperación. Sin su aviso (ni dentro ni recibido) se guarda y se
    // aplica cuando llegue; antes un identificador inventado dejaba a los dos sin internet
    if (v.k === 'g' && !(s && s.rd === v.rd)) {
      if (v.a && v.a.rd === v.rd && _nid(v.a.nx) === o) {
        var nk = v.r && ent && typeof ent.llaveDe === 'function' && _nid(v.r.nx) === o ? await ent.llaveDe(v.r) : '';
        await this._onAviso(v.a, '', nk);
      }
      s = this.d.seen[o];
      if (!(s && s.rd === v.rd)) {
        await this._aEspera(o, v, now);
        return 'sin_aviso';
      }
    }
    if (v.k === 'g' && s && s.rd === v.rd && now - s.at > VETO_MAX_MS) return 'late';
    if (s && s.rd === v.rd ? v.ts > s.at + VETO_MAX_MS + SLACK : now - v.ts > VETO_MAX_MS + SLACK) return 'late';
    // Ya dijo que no otra vez y aquí aún no entró el registro de ese teléfono (su llave no vale todavía: no hay nada que frenar): se decide al entrar,
    // con el registro del dueño y no con el que mande quien dice que no
    var rp = this.d.rev[o], cp = this._contact(o);
    if (v.k === 'g' && rp && rp.de && rp.de[_nid(v.by)] && rp.rd.indexOf(v.rd) < 0 && s && s.ik && cp && s.ik !== cp.publicKey) { await this._aEspera(o, v, now); return 'sin_registro'; }
    if (v.k === 'g' && fe && fe.ap && s && s.rd === v.rd && s.ik && fe.ap.nik === s.ik && fe.ap.ts > v.ts) return 'anterior_al_si'; // después de ese «no», el teléfono de siempre dijo «sí, soy yo»
    if (v.k === 'g' && this._yaNoFrena(o, _nid(v.by), v.rd)) {
      console.warn('[FENIX] Otro «No fue él» de ' + v.by + ' para ' + o + ': esta vez la cuenta la confirmaron otros guardianes en persona o su teléfono de siempre: no la frena');
      return 'ya_no_frena';
    }
    return (await this._apply(v)) ? 'applied' : 'dup';
  }

  // ¿El dueño ya lo había quitado de guardián? (la lista con la que habla es vieja y en la última no está)
  _quitado(ros, rr, by) { return !!(ros && rr && Array.isArray(rr.g) && Number(ros.ts) < Number(rr.ts) - 86400000 && !rr.g.some(function(x) { return Array.isArray(x) && _nid(x[0]) === by; })); }
  // Antes de poner la llave de un registro bueno (fenix_entorno._onRecord): ¿la rechaza un «no» que esperaba por él? Entonces no entra: ni un
  // mensaje sale para ella. (Lo llama la cola del Entorno: aquí no se espera a nada que pase por esa cola)
  frenaEnEspera(nx, p) {
    var r = this.d.rev[nx], s = this.d.seen[nx], self = this, l = this.d.vpend[nx] || [];
    if (!r || !r.de || !s || s.ik !== p.ik || p.rank === 1) return false; // 1: el teléfono de siempre dijo «sí, soy yo»
    var v = l.find(function(x) { return x.rd === s.rd && !self._quitado(x.ros, p.ros, _nid(x.by)) && r.de[_nid(x.by)] && !self._yaNoFrena(nx, _nid(x.by), x.rd, p); });
    if (!v) return false;
    this.d.vpend[nx] = l.filter(function(x) { return x !== v; });
    r.ik = (r.ik || []).concat(p.ik).slice(-10);
    setTimeout(function() { self._apply(v).catch(function() {}); }, 0);
    return true;
  }
  // La hora del último «no» que vale contra el teléfono de esa llave: los que se sabe que fueron a OTRO teléfono no cuentan
  _noA(r, ik) {
    var rd = (r.kr || {})[ik], dr = r.dr || {}, de = r.de || {}, no = (rd && dr[rd] && dr[rd].ts) || 0;
    Object.keys(de).forEach(function(g) { if (!Object.keys(dr).some(function(x) { return x !== rd && dr[x].by === g && dr[x].ts >= de[g]; })) no = Math.max(no, de[g]); });
    return no;
  }
  // El teléfono de siempre dijo «sí, soy yo» a esa llave: deja de estar rechazada (un guardián no la quita: `rechazar`). Si el «no» de un guardián es
  // POSTERIOR, queda la pausa, igual que si el «sí» llega antes; si fue el propio teléfono de siempre quien dijo después que no, no se toca
  async siManda(nx, ik, ts) {
    await this.init();
    var r = this.d.rev[nx], s = this.d.seen[nx], rd = r && ((r.kr || {})[ik] || (s && s.ik === ik && s.rd));
    if (!r || !r.de || !r.ik || r.ik.indexOf(ik) < 0 || (r.de[nx] || 0) >= ts) return;
    r.ik = r.ik.filter(function(x) { return x !== ik; });
    if (rd && this._noA(r, ik) < ts) { r.rd = r.rd.filter(function(x) { return x !== rd; }); if (s && s.rd === rd) delete s.vetoed; }
    fxRevLoad(this.d.rev);
    await this._save();
  }
  // Un «no» que espera (su aviso o su registro): uno por guardián (el de otro no lo saca) y solo sus campos
  async _aEspera(o, v, now) {
    var ve = (this.d.vpend[o] || []).filter(function(x) { return _nid(x.by) !== _nid(v.by) && now - x.ts < VETO_MAX_MS; });
    ve.push({ o: o, rs: v.rs, rd: v.rd, by: _nid(v.by), ts: v.ts, k: 'g', sig: v.sig, ros: { nx: v.ros.nx, ts: v.ros.ts, g: v.ros.g, cs: v.ros.cs, sig: v.ros.sig }, a: v.a, r: v.r && JSON.stringify(v.r).length < 20000 ? v.r : undefined });
    this.d.vpend[o] = ve.slice(-20);
    await this._save();
  }
  // La llave que estrenó un teléfono rechazado: su registro ya no entra y, si estaba puesta, se vuelve a la de antes
  async _llaveRechazada(o, ik) {
    var r = this.d.rev[o], en = this.fx && this.fx.ent;
    if (!ik || !r) return;
    if (!r.ik || r.ik.indexOf(ik) < 0) { r.ik = (r.ik || []).concat(ik).slice(-10); await this._save(); }
    if (en && typeof en.rechazar === 'function') await en.rechazar(o, ik);
  }
  // SEG-M2: un guardián malo no deja fuera al dueño para siempre. Su primer «no» frena; si la cuenta vuelve otra vez y DESPUÉS de aquel «no» la
  // confirmaron 2 guardianes más en persona (o el teléfono de siempre, con su desbloqueo), otro «no» suyo ya no. El de otro guardián, sí.
  // p: lo que prueba un registro que aún no se aplicó ({ ik, rank, cerca }); sin él, el aceptado
  _yaNoFrena(o, by, rd, p) {
    var r = this.d.rev[o], antes = r && r.de && r.de[by], c = this._contact(o), fe = c && c.fe, s = this.d.seen[o];
    if (!p && fe && fe.st === 'ok' && fe.rec && fe.rec.nw.ik === c.publicKey) p = { ik: c.publicKey, rank: fe.rk, cerca: fe.cerca };
    if (!antes || r.rd.indexOf(rd) >= 0 || !s || s.rd !== rd || !p || s.ik !== p.ik) return false;
    if (p.rank === 1 && fe && fe.ap && fe.ap.ts > antes) return true; // 1 = FE_RANK.lock
    return Object.keys(p.cerca || {}).filter(function(g) { return g !== by && p.cerca[g] > antes; }).length >= 2;
  }
  async _apply(v) {
    var o = _nid(v.o), r = this.d.rev[o] = this.d.rev[o] || { rd: [], at: 0 };
    if (r.rd.indexOf(v.rd) >= 0) return false;
    r.rd.push(v.rd); r.rd = r.rd.slice(-10); r.at = Date.now(); r.by = _nid(v.by); delete r.fin;
    r.de = r.de || {}; r.de[r.by] = Math.min(v.ts, r.at); // quién dijo que no y cuándo lo dijo (no cuándo me llegó: se compara con la hora de los guardianes)
    var sn = this.d.seen[o], ikF = sn && sn.rd === v.rd ? sn.ik : '';
    r.dr = r.dr || {}; r.dr[v.rd] = { by: r.by, ts: r.de[r.by] }; Object.keys(r.dr).forEach(function(x) { if (r.rd.indexOf(x) < 0) delete r.dr[x]; }); // a qué teléfono
    if (ikF) { r.kr = r.kr || {}; r.kr[ikF] = v.rd; } // y qué llave estrenó ese teléfono
    if (sn && sn.rd === v.rd) sn.vetoed = r.at;
    fxRevLoad(this.d.rev);
    await this._save();
    await this._llaveRechazada(o, ikF);
    try { if (this.ble && this.ble.net && typeof this.ble.net._bgConfig === 'function') this.ble.net._bgConfig(); } catch (e) {}
    var c = this._contact(o), bc = this._contact(r.by);
    console.warn('[FENIX] Ya no confío en el teléfono que recuperó la cuenta de ' + o + ' («No fue él» de ' + r.by + '): no le entrego ni le acepto mensajes');
    _ev('nexo:fenix:vetoed', { nx: o, name: (c && c.name) || o, by: r.by, byName: r.by === this.me() ? '' : ((bc && bc.name) || r.by) });
    return true;
  }
}

export function createFenixAviso(ble, fx) { return new FenixAviso(ble, fx); }
