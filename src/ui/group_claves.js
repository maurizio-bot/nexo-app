/**
 * group_claves.js (F-84, diagnóstico 3700 23-12) — CLAVES DE LOS MIEMBROS QUE NO SON CONTACTOS. Se mezcla en Groups.prototype (groups.js).
 * PORQUÉ: todo lo que cifra, pide claves, escucha por internet y comprueba ✓✓ mira la libreta. A un miembro que borré (o cuya tarjeta no
 * llegó) lo que escribo en el grupo no le salía nunca («Sin clave pública…» durante días) y lo suyo me caía en Solicitudes.
 * Cómo:
 *  - Su clave se guarda AQUÍ (`mk`, con la lista de grupos), no en la libreta: por un grupo nadie se agrega (7A). Solo sirve para lo del grupo:
 *    no se le saluda, ni ve si estoy en línea, ni recibe mi boleto del toque, ni sale nada del chat 1 a 1 (F-78).
 *  - Solo cuenta mientras comparta un grupo en el que sigo y NO sea contacto (si lo es, manda la libreta); al salir del grupo se borra.
 *  - Al borrar un contacto con el que sigo en un grupo, la clave que ya usaba pasa aquí (conservaClave).
 *  - Si falta, se pide a un miembro común del que sí tengo clave (administradores primero; el pedido y la respuesta van cifrados con él):
 *    «kp» = de quién la necesito. Va con «q» para que una build anterior también conteste (con su estado y sus tarjetas).
 *  - Lo que contesta NO se cree sin más: el miembro común tiene que ser del grupo, el otro también, y la clave tiene que dar su NEXO ID; su
 *    paquete del protocolo 2 lo comprueba e2e_ratchet (certificado por esa clave). Queda «de oídas» (pkHearsay): no vale para un salto de
 *    estado del grupo. Una clave ya guardada no se cambia.
 */
import { _failStatus, _getBLEContacts, _hydrateAttachments, _isResendable, _netHeld, nexoIdMatchesPk } from './ble_helpers.js';
import { isBlocked } from './bloqueo.js';
import { parseGroupEnvelope } from './groups.js';
import { gsVerify } from './group_state.js';
import { vencido } from '../core/late_ts.js';
import { ratchetCanEncrypt, ratchetInit } from '../vault/e2e_ratchet.js';

var NX_RE = /^nx[0-9a-z]{8}$/;
var PK_RE = /^[A-Za-z0-9+/=]{80,100}$/;
var COPIA_RE = /^gm[0-9a-z]+_[0-9a-z]{8}$/;   // id de la copia de un mensaje de grupo para un miembro
var PIDE_MAX = 32;               // miembros por pedido (tope de un grupo)
var PIDE_GAP_MS = 45000;         // entre un pedido y el siguiente del mismo grupo (a otro miembro)
var PIDE_BASE_MS = 30 * 60000;   // al mismo miembro: 30 min, el doble cada vez…
var PIDE_TOPE_MS = 24 * 3600000; // …hasta un día
var DA_GAP_MS = 5000;            // contestar a la misma persona
var REENVIO_BASE_MS = 15000, REENVIO_TOPE_MS = 2 * 60000; // como la vuelta de pendientes de un contacto
var SIN_SALIR = { pending: 1, failed: 1, sending: 1, queued: 1 };
// Acciones que son de un mensaje o de la vida de un GRUPO (las demás —foto, estado, perfil, comentario…— son de contactos, lleven g o no)
var ACT_GRUPO = { del: 1, edit: 1, react: 1, pin: 1, dsp: 1, vote: 1, gavg: 1, ghq: 1, ghr: 1, gsy: 1 };
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
function _ctl() { return JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 }); }
function _contacto(nx) { return (_getBLEContacts() || []).find(function(c) { return _nid(c.nexoId || c.deviceUUID) === nx; }) || null; }

export var groupClavesMethods = {
  // Grupos en los que sigo (aceptados)
  _vivos() { var l = this.list || {}; return Object.keys(l).map(function(k) { return l[k]; }).filter(function(g) { return g && !g.left && !g.kicked && !g.inv; }); },
  // ¿Ese grupo sigue siendo mío y él sigue dentro? (ble_outbox: lo pendiente para quien ya salió no se manda)
  vaA(gid, nx) { var self = this; return !!gid && this._vivos().some(function(g) { return g.id === gid && self._isMember(g, nx); }); },
  // SEG-R 10: mis grupos en los que sigue
  _enComun(nx) { var self = this; return this._vivos().filter(function(g) { return self._isMember(g, nx); }).map(function(g) { return g.id; }).sort(); },
  _comparte(nx) { var self = this; return this._vivos().some(function(g) { return self._isMember(g, nx); }); },
  // La fila de un miembro que NO es contacto (con la forma de un contacto: publicKey, proto, nt…), o null
  miembroDe(nexoId) {
    var nx = _nid(nexoId), r = this.loaded && this.mk && this.mk[nx];
    return r && r.publicKey && !_contacto(nx) && this._comparte(nx) ? r : null;
  },
  miembros() { var self = this; return Object.keys(this.mk || {}).map(function(nx) { return self.miembroDe(nx); }).filter(Boolean); },
  // Fuera las de quien ya no comparte grupo conmigo o ya es contacto. La llama _save (cambios de la lista) → true si quitó alguna
  _clavesPoda() {
    var self = this, n = 0;
    Object.keys(this.mk || {}).forEach(function(nx) { if (!_contacto(nx) && self._comparte(nx)) return; delete self.mk[nx]; n++; });
    return n > 0;
  },
  // Se borra un contacto con el que sigo en un grupo: la clave que ya usaba con él sigue valiendo para el grupo
  conservaClave(c) {
    var nx = _nid(c && (c.nexoId || c.deviceUUID));
    if (!this.loaded || !NX_RE.test(nx) || !c.publicKey || c.proto !== 2 || c.pendingKey || c.pkConflict || _netHeld(c) || !this._comparte(nx)) return false;
    var r = { nexoId: nx, deviceUUID: nx, miembro: 1, publicKey: c.publicKey, proto: 2, addedAt: Date.now() };
    ['proto2At', 'nt', 'ss', 'c1', 'idk', 'pkHearsay'].forEach(function(k) { if (c[k] !== undefined) r[k] = c[k]; });
    (this.mk = this.mk || {})[nx] = r;
    this._guardaClaves();
    return true;
  },
  // (sin poda: al borrar un contacto se guarda antes de que salga de la libreta)
  _guardaClaves() { this._sinPoda = true; try { this._save(); } finally { this._sinPoda = false; } },

  // ¿Ya le puedo cifrar? (clave y su paquete del protocolo 2, o una sesión)
  _sirve(nx) { var r = this.mk && this.mk[nx]; return !!(r && r.publicKey && r.proto === 2 && ratchetCanEncrypt(nx, r.publicKey)); },

  // ---- pedirla ----
  _faltan(g) {
    var self = this, me = this._me();
    return (g.s ? g.s.m : (g.members || [])).map(_nid).filter(function(nx) { return nx !== me && NX_RE.test(nx) && !_contacto(nx) && !self._sirve(nx); });
  },
  _conClave(nx) {
    var c = _contacto(nx);
    return c ? !!(c.publicKey && c.proto === 2 && !_netHeld(c)) && !isBlocked(nx) : !!this.miembroDe(nx);
  },
  // Pide las que falten: un miembro común por vuelta y grupo. Se arma sola la siguiente vuelta mientras falte alguna
  pideClaves() {
    var self = this, bi = this.ble, me = this._me(), now = Date.now(), prox = 0;
    if (!this.loaded || !me || !bi || typeof bi.sendChatMessage !== 'function') return 0;
    var at = this._kpAt || (this._kpAt = new Map()), n = 0;
    var luego = function(t) { if (!prox || t < prox) prox = t; };
    this._vivos().forEach(function(g) {
      var faltan = self._faltan(g).slice(0, PIDE_MAX);
      if (!faltan.length) return;
      var ad = (g.s && g.s.ad) || [], gap = (at.get(g.id) || 0) + PIDE_GAP_MS;
      var quien = (g.s ? g.s.m : g.members).map(_nid).filter(function(nx) { return nx !== me && self._conClave(nx); })
        .sort(function(a, b) { return (ad.indexOf(b) >= 0 ? 1 : 0) - (ad.indexOf(a) >= 0 ? 1 : 0); });
      if (!quien.length) return;
      if (now < gap) { luego(gap); return; }
      var listo = null;
      quien.forEach(function(nx) {
        var r = at.get(g.id + '|' + nx), t = r ? r.at + Math.min(PIDE_TOPE_MS, PIDE_BASE_MS * Math.pow(2, r.n - 1)) : 0;
        if (t > now) luego(t); else if (!listo) listo = nx; else luego(now + PIDE_GAP_MS);
      });
      if (!listo) return;
      var k = g.id + '|' + listo, r0 = at.get(k);
      at.set(k, { at: now, n: Math.min(12, (r0 ? r0.n : 0) + 1) }); at.set(g.id, now); n++;
      console.log('[GROUP] ' + g.id + ': sin la clave de ' + faltan.length + ' miembro(s) que no son contactos: se la pido a ' + listo); // i18n-ok: registro
      self.sendText(g.id, _ctl(), null, null, [listo], null, { q: 1, kp: faltan });
    });
    if (at.size > 500) at.delete(at.keys().next().value);
    if (this._kpT) { clearTimeout(this._kpT); this._kpT = null; }
    if (prox) this._kpT = setTimeout(function() { self._kpT = null; self.pideClaves(); }, Math.max(1000, prox - now) + 200);
    return n;
  },
  pideClavesPronto() { var self = this; if (this._kpS) return; this._kpS = setTimeout(function() { self._kpS = null; Promise.resolve(ratchetInit()).then(function() { self.pideClaves(); }).catch(function(e) { console.warn('[GROUP] Pedir claves: ' + ((e && e.message) || e)); }); }, 1500); },

  // ---- darla ---- Me piden la clave de otros miembros: solo a un miembro, solo de miembros, y solo las que yo acepté (memberCards)
  _daClaves(g, from, kp) {
    if (!g || g.left || g.kicked || g.inv || !this._isMember(g, from) || isBlocked(from) || !this._throttle('K|' + g.id + '|' + from, DA_GAP_MS)) return false;
    var self = this, ids = kp.slice(0, PIDE_MAX).map(_nid).filter(function(nx) { return NX_RE.test(nx) && nx !== from && self._isMember(g, nx); });
    var cards = ids.length && typeof window.NEXO_groupCards === 'function' ? window.NEXO_groupCards(g).filter(function(c) { return ids.indexOf(_nid(c.nexoId)) >= 0; }) : [];
    if (!cards.length) return false;
    cards = cards.map(function(c) { return Object.assign({}, c, { name: '' }); }); // el nombre que YO le puse no hace falta
    console.log('[GROUP] ' + g.id + ': le mando a ' + from + ' la clave de ' + cards.length + ' miembro(s)'); // i18n-ok: registro
    return !!this.sendText(g.id, _ctl(), null, null, [from], cards, { kr: 1 }); // (con extra: también en un grupo donde solo escriben los administradores)
  },

  // ---- recibirla ---- (tarjetas de un sobre del grupo). Solo de quien no es contacto y de quien no tengo clave
  _tomaClaves(g, cards, from) {
    var self = this, me = this._me();
    if (!this.loaded || !g || g.left || g.kicked || g.inv || !this._isMember(g, from)) return;
    var falta = function(nx) { return nx !== me && self._isMember(g, nx) && !_contacto(nx) && !(self.mk && self.mk[nx]); };
    cards.slice(0, PIDE_MAX).forEach(function(c) {
      var nx = _nid(c && c.nexoId), pk = c && c.publicKey, b2 = c && c.b2;
      var ya = self.mk && self.mk[nx];
      if (ya && ya.publicKey === pk && b2 && b2.ik === pk && self.miembroDe(nx) && !self._sirve(nx)) { // tenía la clave (de un mensaje suyo) y faltaba el paquete
        if (c.nt && !ya.nt) ya.nt = 1;
        Promise.resolve(self.ble && self.ble._notePeerBundle ? self.ble._notePeerBundle(nx, b2) : false).then(function(ok) { if (ok) self.claveLista(nx, true); });
        return;
      }
      if (!NX_RE.test(nx) || !falta(nx) || typeof pk !== 'string' || !PK_RE.test(pk) || !b2 || b2.ik !== pk) return;
      self._guardaClave(nx, pk, { nt: c.nt ? 1 : undefined, ss: c.ss ? 1 : undefined, por: from }, b2, falta);
    });
  },
  // F-104: las tarjetas de quien tengo BLOQUEADO y no es contacto: su clave queda solo en el grupo, no en la libreta (addSharedContacts las
  // salta). De una invitación aún sin contestar se apartan (g.kb) hasta aceptarla: quien invitó puede no estar para volver a darlas
  _tarjetasBloq(g, cards, from) {
    var self = this, l = cards.filter(function(c) { var nx = _nid(c && c.nexoId); return isBlocked(nx) && !_contacto(nx) && (typeof self.tarjetaVale !== 'function' || self.tarjetaVale(nx, c.publicKey, from)); }).slice(0, PIDE_MAX);
    if (!l.length) return;
    if (g.inv) { // se juntan: una tarjeta que llega después no quita la que ya había (cuál vale lo dice su NEXO ID, al aceptar)
      var ya = Array.isArray(g.kb) ? g.kb : [];
      l.forEach(function(c) { if (c.b2 && c.b2.ik === c.publicKey && !ya.some(function(x) { return x.de === from && x.c.publicKey === c.publicKey && _nid(x.c.nexoId) === _nid(c.nexoId); })) ya.push({ de: from, c: c }); });
      g.kb = ya.slice(0, PIDE_MAX * 2); return;
    }
    this._tomaClaves(g, l, from);
  },
  _tarjetasAlEntrar(g) { var self = this, l = g.kb; delete g.kb; if (Array.isArray(l)) l.forEach(function(x) { self._tomaClaves(g, [x.c], _nid(x.de)); }); },
  // Guarda la clave si da su NEXO ID → promesa de true si quedó
  _guardaClave(nx, pk, extra, b2, falta) {
    var self = this, bi = this.ble;
    return nexoIdMatchesPk(nx, pk).then(function(ok) {
      if (!ok) { console.warn('[GROUP] Clave de ' + nx + ' que no da su NEXO ID: descartada'); return false; } // i18n-ok: registro
      if (!falta(nx)) return false;
      (self.mk = self.mk || {})[nx] = Object.assign({ nexoId: nx, deviceUUID: nx, miembro: 1, publicKey: pk, idk: pk, pkHearsay: 1, addedAt: Date.now() }, extra);
      self._save();
      console.log('[GROUP] Clave de ' + nx + ' (miembro, no contacto) guardada'); // i18n-ok: registro
      return Promise.resolve(b2 && bi && typeof bi._notePeerBundle === 'function' ? bi._notePeerBundle(nx, b2) : null).then(function() { self.claveLista(nx, true); return true; });
    }).catch(function() { return false; });
  },
  // nueva: la clave acaba de llegar (no la que ya usaba con un contacto que borré): además, su historial en los relés
  claveLista(nx, nueva) {
    var bi = this.ble; if (!bi) return;
    // que se le escuche ya; y lo que me dejó en los relés antes de tener su clave (el historial normal llega solo a unos minutos)
    try { if (bi.net) { if (nueva) (bi.net._histM = bi.net._histM || new Map()).set(nx, { at: Date.now(), ya: new Set() }); bi.net.tick(); } } catch (e) {}
    var w = bi._kxWait && bi._kxWait.get(nx); if (w) { if (w.timer) clearTimeout(w.timer); bi._kxWait.delete(nx); }
    if (this._reAt) this._reAt.delete(nx);
    this._sobresYa(nx);
    this.reenvia(nx, true);
  },

  // Un sobre de grupo (group_sobre.onSobre) de un miembro sin clave para comprobar su firma: se guarda (en memoria) y se vuelve a mirar al
  // tenerla. PORQUÉ: quien lo mandó da ese miembro por cubierto y no sube su copia aparte
  _sobreEspera(gid, b64, from, tn) {
    var l = this._sobresSin || (this._sobresSin = []);
    if (!l.some(function(x) { return x.b === b64; })) l.push({ g: gid, b: b64, f: from, tn: tn });
    if (l.length > 100) l.shift();
    this.pideClavesPronto();
  },
  _sobresYa(nx) {
    var self = this, l = this._sobresSin || [], mios = l.filter(function(x) { return x.f === nx; });
    if (!mios.length) return;
    this._sobresSin = l.filter(function(x) { return x.f !== nx; });
    mios.reduce(function(p, x) { return p.then(function() { return self.onSobre(x.g, x.b, nx, x.tn); }).catch(function() {}); }, Promise.resolve());
  },

  // ---- qué sale hacia un miembro que no es contacto ---- Solo lo del grupo: sendChatMessage pregunta con el texto aún sin cifrar y apunta el
  // id; por internet (net.send, ya cifrado) solo pasan esos ids, las copias de grupo y los acuses. Lo del chat 1 a 1 de un contacto borrado,
  // los pedazos de Fénix, saludos… no (F-78: su reintento seguía vivo y encontraba el buzón abierto)
  deGrupo(content, id) {
    var g = null;
    if (typeof content !== 'string') return false;
    // (una llamada de grupo no: su señal no dice de qué grupo es, y al otro le caería en Solicitudes)
    try { g = JSON.parse(content); } catch (e) { return false; }
    if (!g || !(g.type === 'nexo_grp' || (g.type === 'nexo_act' && ACT_GRUPO[g.act] === 1)) || typeof g.g !== 'string' || !this.get(g.g)) return false;
    var s = this._idsM || (this._idsM = new Set());
    s.add(String(id)); if (s.size > 500) s.delete(s.values().next().value);
    return true;
  },
  dejaSalir(p) {
    var o = null; try { o = JSON.parse(p); } catch (e) { return false; }
    if (!o || typeof o !== 'object') return false;
    if (o.type === 'ack' || o.type === 'acks' || o.type === 'read_receipt' || o.t === 'ba') return true;
    var id = o.type === 'chat' ? o.msgId : ((o.t === 'c' || o.t === 'f') ? o.m : '');
    return typeof id === 'string' && !!id && (COPIA_RE.test(id.replace(/_hd$/, '')) || !!(this._idsM && this._idsM.has(id)));
  },

  // ---- un mensaje corto de alguien que no es contacto (ble_receive) ---- ¿es de un grupo mío, de un miembro y con SU clave?
  // → true (sigue su camino al grupo), false (como siempre: Solicitudes) o una promesa de lo uno o lo otro (primera vez que se ve su clave)
  admite(nexoId, content, key, sobre) {
    var nx = _nid(nexoId), o = null;
    if (typeof content !== 'string' || (content.indexOf('"nexo_grp"') < 0 && content.indexOf('"nexo_act"') < 0)) return false;
    try { o = JSON.parse(content); } catch (e) { return false; }
    if (!o || !(o.type === 'nexo_grp' || (o.type === 'nexo_act' && ACT_GRUPO[o.act] === 1)) || typeof o.g !== 'string') return false;
    if (o.type === 'nexo_grp' && !parseGroupEnvelope(content)) return false; // a medias: el resto de la app lo trata como un mensaje 1 a 1 (y lo agregaba)
    if (!sobre && (typeof key !== 'string' || !PK_RE.test(key))) return false; // sin cifrar
    if (!this.loaded) return false; // sin la lista no se sabe: quien llama espera a leerla (ble_receive, _deNoContacto) y vuelve a preguntar
    var g = this.get(o.g);
    if (!g || g.left || g.kicked || g.inv || !this._isMember(g, nx)) return false;
    if (sobre) return true; // dentro del sobre del grupo: su firma ya se comprobó (group_sobre.js)
    return this._esSuClave(nx, key);
  },
  // La clave que abrió el mensaje, ¿es la de ese miembro? Si aún no tenía la suya, se comprueba contra su NEXO ID y se guarda
  _esSuClave(nx, key) {
    var self = this;
    var m = this.miembroDe(nx);
    if (m) return m.publicKey === key;
    // el mensaje venía cifrado con esta clave: quien lo mandó la tiene. Falta que sea la de ese NEXO ID
    return this._guardaClave(nx, key, { nt: 1, proto: ratchetCanEncrypt(nx, key) ? 2 : undefined }, null, function() { return !_contacto(nx) && self._comparte(nx) && !(self.mk && self.mk[nx]); })
      .then(function(ok) { var r = self.miembroDe(nx); return ok || !!(r && r.publicKey === key); });
  },
  // Un aviso automático 1 a 1 (nexo_act: foto, estado, perfil…) de un miembro que no es contacto (lo borré y él a mí no): no es «te escribió».
  // PORQUÉ: antes de F-84 no se le escuchaba por internet; ahora cada aviso suyo abría una solicitud. Se ignora sin ✓✓; con una solicitud ya
  // abierta, se retiene como siempre
  soloAviso(nexoId, content) {
    var nx = _nid(nexoId), bi = this.ble, o = null;
    if (typeof content !== 'string' || content.indexOf('"nexo_act"') < 0 || !this.miembroDe(nx)) return false;
    try { o = JSON.parse(content); } catch (e) { return false; }
    if (!o || o.type !== 'nexo_act' || (bi && typeof bi.pendingRequests === 'function' && bi.pendingRequests().some(function(x) { return _nid(x.id) === nx; }))) return false;
    console.log('[GROUP] Aviso «' + String(o.act || '').substring(0, 12) + '» de ' + nx + ' (miembro, no contacto): ignorado, no es una solicitud'); // i18n-ok: registro
    return true;
  },
  // El HD de un vídeo de grupo (llega como archivo suelto, group_media.js): de un miembro y para un mensaje de grupo
  admiteHd(nexoId, hdFor, key) {
    var self = this, nx = _nid(nexoId);
    if (!/^gm[0-9a-z_]+$/.test(String(hdFor || '')) || typeof key !== 'string' || !PK_RE.test(key)) return false;
    if (!this.loaded) return new Promise(function(res) { self.whenLoaded(null, function() { res(self.admiteHd(nexoId, hdFor, key)); }); });
    return this._comparte(nx) ? this._esSuClave(nx, key) : false;
  },

  // ---- lo pendiente ---- Solo las copias de GRUPO (lo del chat 1 a 1 de un contacto borrado no sale: F-78), en orden, por sendChatMessage
  // ya: llegó la clave o lo pide la persona: sin esperas. Si no, su espera es la del CAMINO que falló (con otro camino listo, sale)
  reenvia(nexoId, ya) {
    var self = this, bi = this.ble, nx = _nid(nexoId), now = Date.now();
    if (!bi || !this.miembroDe(nx)) return Promise.resolve(0);
    var cola = bi._pendingMessageQueue && bi._pendingMessageQueue.get('nx:' + nx), mios = (cola || []).filter(function(it) { return COPIA_RE.test(String(it.messageId)); });
    if (mios.length) bi._pendingMessageQueue.set('nx:' + nx, cola.filter(function(it) { return mios.indexOf(it) < 0; }));
    mios.forEach(function(it) { bi.sendChatMessage(nx, it.content, it.messageId, it.seq).then(it.resolve, it.reject); });
    var re = this._reAt || (this._reAt = new Map()), r = re.get(nx) || { n: 0, hasta: 0, va: false };
    var cam = typeof bi._resendCamino === 'function' ? bi._resendCamino(nx) : 'sin';
    if (r.va || (!ya && now < r.hasta && (cam === 'sin' || cam === r.cam)) || typeof window.vaultLoadMessages !== 'function') return Promise.resolve(mios.length);
    r.va = true; r.cam = cam; re.set(nx, r);
    // también las que se quedaron en «enviando»: la cola vivía en memoria y se fue al cerrar la app o al borrar el contacto
    return window.vaultLoadMessages(nx).then(function(l) {
      return _hydrateAttachments((l || []).filter(function(m) {
        var id = String(m.msgId || m.messageId);
        if (m.hidden !== true || m._own !== true || !COPIA_RE.test(id) || bi._isMsgInFlight(id)) return false;
        return ya ? SIN_SALIR[m.status] === 1 && !m.attMissing && !vencido(m) : m.status === 'sending' || m.status === 'queued' ? !vencido(m) : _isResendable(m, nx);
      }).sort(function(a, b) { return (Number(a.timestamp) || 0) - (Number(b.timestamp) || 0); }));
    }).then(function(l) {
      var ok = 0, mal = 0;
      return (l || []).reduce(function(p, m) {
        return p.then(function() {
          var id = m.msgId || m.messageId, txt = m.content;
          if (mal || typeof txt !== 'string' || txt.indexOf('"nexo_grp"') < 0 || !self.miembroDe(nx) || bi._isMsgInFlight(id) || (bi.ackSystem && bi.ackSystem.isDone(id))) return null;
          if (typeof bi._markHiddenQuiet === 'function') bi._markHiddenQuiet([m]); // el grupo, para el aviso del otro
          if (self._callado(txt)) (bi._quietOut = bi._quietOut || new Set()).add(id);
          return bi.sendChatMessage(nx, txt, id, m.seq).then(function() { ok++; self._onMemberStatus(id, 'sent'); }, function(e) { mal++; self._onMemberStatus(id, _failStatus(e)); });
        });
      }, Promise.resolve()).then(function() {
        r.va = false; r.n = mal ? r.n + 1 : 0;
        r.hasta = Date.now() + (mal ? Math.min(REENVIO_TOPE_MS, REENVIO_BASE_MS * Math.pow(2, r.n - 1)) : 2000);
        if (mal && !r.t) r.t = setTimeout(function() { r.t = null; self.reenvia(nx); }, r.hasta - Date.now() + 100);
        if (ok) console.log('[GROUP] ' + nx + ' (miembro, no contacto): ' + ok + ' mensaje(s) del grupo que esperaban, enviados'); // i18n-ok: registro
        return ok;
      });
    }).catch(function(e) { r.va = false; r.hasta = Date.now() + REENVIO_BASE_MS; console.warn('[GROUP] Reenvío a ' + nx + ': ' + ((e && e.message) || e)); return 0; }); // i18n-ok: registro
  },
  // ¿Copia de control (pedir/dar estado o claves)? Va callada: no es un mensaje nuevo para quien la recibe
  _callado(txt) { try { var o = JSON.parse(txt), w = JSON.parse(o.c); return !!(w && w.gs === 1 && !w.t); } catch (e) { return false; } }
};

/**
 * LAS TARJETAS DE MIEMBROS (NEXO ID, nombre y clave) que llegan por otra persona. Se mezcla en Groups.prototype.
 * Los cambios firmados que ya guardo de mis grupos dicen con qué clave firmó cada quien: una tarjeta que no concuerda con ellos no entra.
 * Una clave que ya tengo no la cambia ninguna tarjeta. Sin cambios suyos guardados, como siempre (un NEXO ID de los de antes no sale de su
 * clave: eso solo no es motivo para no tomarla). De un administrador se toma igual: puede traer la clave de una cuenta recuperada.
 */
export var groupTarjetasMethods = {
  // Lo que dicen los cambios guardados: 1 = `nx` firmó con esta clave; -1 = firmó, pero con otra; 0 = no hay ninguno suyo
  firmoCon(nx, k) {
    var r = 0; nx = _nid(nx);
    this._vivos().forEach(function(g) { (g.sl || []).forEach(function(s) { if (r < 1 && s.by === nx) r = gsVerify(s, k) ? 1 : -1; }); });
    return r;
  },
  // ¿Se toma la clave `k` de `nx` que manda `por`?
  tarjetaVale(nx, k, por) {
    var self = this; por = _nid(por);
    return this.firmoCon(nx, k) >= 0 || this._vivos().some(function(g) { return self._isMember(g, nx) && self.isAdminOf(g.id, por); });
  }
};
