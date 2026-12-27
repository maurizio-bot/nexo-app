/**
 * group_admin.js (22-11, COLA 4b «Grupos: administración», G2–G5 y G9) — La parte de Groups (groups.js) que lleva el ESTADO firmado
 * del grupo (group_state.js): hacer un cambio (firmarlo, guardarlo y mandarlo), recibir los de los demás (validarlos y avisar en el
 * chat), ponerse al día con quien va adelantado o atrasado y la copia cifrada en el buzón de archivos de los relés.
 * Se mezcla en Groups.prototype (groups.js). Los permisos se hacen cumplir AL RECIBIR: un cambio o un mensaje de quien no tiene
 * permiso se descarta (registro «[GROUP] … descartado»).
 * Cómo viaja: en el sobre de grupo (nexo_grp) de siempre, con campos nuevos:
 *   s  los últimos estados firmados (hasta GS_CHAIN_SEND), en un cambio y al ponerse al día
 *   sv versión del estado que tiene quien manda (en todos los sobres de un grupo con estado) y sh, el principio de su huella:
 *      misma versión con otra huella = dos ramas (se cruzan los estados y gana la misma en los dos, gsBranchWins)
 *   sp puntero a la copia cifrada del estado en el buzón de archivos (hasta GS_LOG_KEEP estados, 7 días)
 *   q  1 = «mándame tu estado» (quien manda vio que va atrasado)
 *   pi la foto del grupo (data URL), solo cuando el cambio la trae (su huella va firmada en el estado: ph)
 * El texto (c) de un cambio lleva gs:1: el que recibe NO lo muestra; escribe él mismo el aviso con lo que de verdad cambió.
 */
import { ocultoMudo } from './chats_ocultos.js'; // D-11
import { corta } from './corta.js'; // F-167
import { gsClean, gsVerify, gsImplicit, gsCan, gsStepError, gsJumpError, gsGenesisError, gsBranchWins, gsWriteOk, gsNext, gsDiff, gsSigned, gsSigToB64, gsIsBoss, gsOpen, gsId, GS_LOG_KEEP, GS_CHAIN_SEND, GS_MAX_MEMBERS } from './group_state.js';
import { e2eSign, e2eMyPublicKey } from '../vault/e2e_crypto.js';
import { _getBLEContacts } from './ble_helpers.js';
import { stageBlob, fetchBlob, validatePointer, _bytesToB64, _b64ToBytes } from '../net/blob_mailbox.js';
import { setChatWallpaperFor, ensureChatWallpaperFor, setGroupWpOffer } from './wallpaper.js';
import { nombreG, t } from './i18n.js';
import { groupPhotoBigSet } from './group_photo_big.js'; // 30-11: la foto del grupo también en grande
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js'; import { hayNet } from '../net/net_oida.js';

var SYNC_EVERY_MS = 60000;      // pedir o mandar el estado a un mismo miembro, como mucho una vez por minuto
var HEAL_EVERY_MS = 10 * 60000; // quien hace de creador reafirma el estado (para quien no puede engancharse), como mucho cada 10 min por grupo
var HEAL_MAX_STEPS = 4;
var SH_LEN = 12;                // letras de la huella que viajan en cada sobre (sh)
var PH_RE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;
var PH_MAX = 60000;

function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
function _emit(name, detail) { try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }
function _toast(s) { try { if (window.NEXO_toast) window.NEXO_toast(s); } catch (e) {} }
function _inner(c) { try { var o = JSON.parse(c); return o && typeof o === 'object' ? o : null; } catch (e) { return null; } }
// I3 E1: el id del grupo va dentro del nombre de archivo del almacenamiento nativo: solo «gr» + 8 [0-9a-z] (un id raro como «../x» no toca el disco)
var GID_FILE_RE = /^gr[0-9a-z]{8}$/;
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
// Huella corta de la foto del grupo (la que va firmada en el estado)
// (revisión 22-11: SHA-256; con una suma corta, quien reenvía el estado podía colar OTRA foto con la misma huella)
export function groupPhotoHash(img) {
  var s = String(img || '');
  return s ? ('p' + bytesToHex(sha256(new TextEncoder().encode(s)).subarray(0, 16))) : '';
}

export var groupAdminMethods = {
  // Estado vigente (el firmado o, en un grupo viejo, el implícito)
  state(gid) { var g = this.get(gid); return g ? (g.s || gsImplicit(g)) : null; },
  can(gid, what, target, who) { var s = this.state(gid); return !!s && gsCan(s, who || this._me(), what, target); },
  // F-ROTID2: sin saber aún quién soy no se dice «no tienes permiso»: se deja escribir y sendText lo mira al tener el ID
  canWrite(gid) { var g = this.get(gid); return !!g && !g.kicked && !g.left && (!!(this._esperaYo && this._esperaYo()) || this.can(gid, 'write')); },
  isAdminOf(gid, nx) { var s = this.state(gid); return !!s && s.ad.indexOf(_nid(nx)) >= 0; },
  creatorOf(gid) { var s = this.state(gid); return s ? (s.cr || null) : null; },
  blockedOf(gid) { var s = this.state(gid); return s ? s.bl.slice() : []; },

  // Clave pública de un miembro: la mía, la de su contacto o (solo al ENTRAR a un grupo: cards) la de una tarjeta de ESTE sobre.
  // En un grupo que ya conozco no vale una tarjeta del mismo sobre: si no, un miembro colaría una clave falsa de otro y firmaría por él.
  // Auditoría 23-11 (G-K1): strict = para un SALTO (cambia todo el grupo de golpe) no vale una clave «de oídas»; y una clave en
  // conflicto (llegaron dos «de oídas» distintas) no vale para nada hasta verificar.
  _keyOf(nx, cards, strict) {
    nx = _nid(nx);
    if (nx === this._me()) return e2eMyPublicKey();
    var c = (_getBLEContacts() || []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === nx; });
    if (c && c.publicKey && (c.pkConflict || (strict && c.pkHearsay))) return null;
    if (c && c.publicKey && !c.pendingKey) return c.publicKey;
    // F-84: miembro que no es contacto: la clave que guarda el grupo (de oídas: tampoco vale para un salto)
    var mk = !c && typeof this.miembroDe === 'function' ? this.miembroDe(nx) : null;
    if (mk) return strict && mk.pkHearsay ? null : mk.publicKey;
    return (cards && this._cardKeys && this._cardKeys[nx]) || null;
  },
  _verify(s, cards, strict) { var k = this._keyOf(s.by, cards, strict); var ok = !!k && gsVerify(s, k); if (!ok) console.warn('[GROUP] Estado v' + s.v + ' de ' + s.g + ' firmado por ' + s.by + ': firma ' + (k ? 'no válida' : 'sin clave para comprobarla')); return ok; },
  // Huella entera de mi estado (la que lleva en p el cambio siguiente) y su principio (viaja en cada sobre: sh)
  stateId(gid) { var g = this.get(gid); return g && g.s ? gsId(g.s) : ''; },
  _headId(g) { return g && g.s ? gsId(g.s).substring(0, SH_LEN) : undefined; },
  // ¿`nx` es miembro según MI estado (o, en un grupo viejo sin estado, según mi lista)?
  _isMember(g, nx) { nx = _nid(nx); return !!g && (g.s ? g.s.m : (g.members || []).map(_nid)).indexOf(nx) >= 0; },
  // ¿Lo que manda `nx` dice que es miembro (el último estado bien formado)? Así entra lo de un recién agregado cuyo agregado aún
  // no me llegó; las firmas y los pasos se comprueban igual al aplicarlo
  _claims(raw, nx, gid) {
    var top = null;
    raw.slice(0, GS_LOG_KEEP + GS_CHAIN_SEND).forEach(function(x) { var c = gsClean(x); if (c && c.g === gid && (!top || c.v > top.v)) top = c; });
    return !!top && top.m.indexOf(_nid(nx)) >= 0;
  },
  // Auditoría 23-11 (G-O2): ¿sirve este estado para ENTRAR al grupo? Nunca un grupo «abierto» (sin creador ni admins: ya no se
  // crean, punto 27); una creación (v1) la firma el creador (gsGenesisError), salvo el primer cambio de un grupo VIEJO (punto 24):
  // lo firma un miembro sobre el estado implícito, así que el creador es el único admin y nada de los ajustes cambió
  _joinError(top) {
    if (gsOpen(top)) return 'grupo abierto';
    if (top.v !== 1 || !gsGenesisError(top)) return null;
    if (top.cr && top.cr !== top.by && top.ad.length === 1 && top.ad[0] === top.cr && top.md === 'o' && !top.ow && !top.oa && !top.bl.length) return null;
    return gsGenesisError(top);
  },
  _logPut(g, s) {
    g.sl = (g.sl || []).filter(function(x) { return x.v < s.v; });
    g.sl.push(s);
    if (g.sl.length > GS_LOG_KEEP) g.sl = g.sl.slice(g.sl.length - GS_LOG_KEEP);
    g.s = s;
  },
  _chain(g) { var l = g.sl || (g.s ? [g.s] : []); return l.slice(Math.max(0, l.length - GS_CHAIN_SEND)); },

  // ---- hacer un cambio ----
  // ch: campos nuevos del estado (m, ad, bl, n, ph, md, ow, oa). opts: { notice: texto (_avisa), to: a quién además, pi: foto, cards }
  // Devuelve una promesa con el estado nuevo (o lanza si no está permitido).
  change(gid, ch, opts) {
    var self = this, g = this.get(gid), me = this._me();
    opts = opts || {};
    if (!g || ((g.left || g.kicked) && !opts.force)) return Promise.reject(new Error(t('grp_err_not_member', 'Ya no estás en este grupo')));
    var prev = this.state(gid), next = gsNext(prev, me, ch);
    var err = gsStepError(prev, next);
    if (err) { console.warn('[GROUP] Cambio no permitido en ' + gid + ': ' + err); return Promise.reject(new Error(t('grp_err_not_allowed', 'No tienes permiso para hacer eso en este grupo'))); }
    if (next.m.length > GS_MAX_MEMBERS) return Promise.reject(new Error(t('grp_max_a', 'Máximo ') + GS_MAX_MEMBERS + t('grp_max_people', ' personas')));
    return this._sign(next).then(function(sn) { return typeof self._nombresFirma === 'function' ? self._nombresFirma(g, sn).then(function() { return sn; }) : sn; }).then(function(sn) {
      // llegó otro cambio mientras se firmaba: este ya no sale del estado de ahora
      if (prev.v > 0 ? g.s !== prev : !!g.s) throw new Error(t('grp_change_lost', 'Tu último cambio en este grupo no se aplicó: otro cambio llegó antes. Si hace falta, hazlo de nuevo.'));
      if (!g.sl) g.sl = [];
      self._logPut(g, sn);
      self._applied(g, [{ prev: prev, next: sn }], true);
      if (opts.ci) { (g.wx = g.wx || {})[opts.ci] = 1; self._save(); } // F-228
      var to = prev.m.concat(sn.m).filter(function(x, i, a) { return x !== me && a.indexOf(x) === i; });
      var txt = function(x) { return JSON.stringify(Object.assign({ type: 'nexo_txt', t: x || '👥', gs: 1 }, opts.gl ? { gl: 1 } : {}, opts.rj ? { rj: opts.rj } : {}, opts.ci ? { ci: 1 } : {})); }; // rj: no aceptó la invitación (24-11)
      var wire = txt(opts.notice);
      var extra = { s: self._chain(g), nn: g.nn }; // nn: los nombres de los miembros (F-221)
      if (opts.pi) extra.pi = opts.pi;
      if (g.sp) extra.sp = g.sp;
      if (typeof window.NEXO_sendGroupText === 'function' && !opts.quiet && opts.notice !== '') window.NEXO_sendGroupText(gid, wire, opts.notice || '👥', null, opts.cards || null, { to: to, extra: extra, aqui: txt(opts.notice) });
      else self.sendText(gid, wire, null, null, to, opts.cards || null, extra);
      self._stageCopy(g);
      console.log('[GROUP] Cambio v' + sn.v + ' en ' + gid + ' (' + JSON.stringify(gsDiff(prev, sn)).substring(0, 160) + ')');
      return sn;
    });
  },
  _sign(s) {
    return e2eSign(gsSigned(s)).then(function(sig) {
      if (!sig || sig.length !== 64) throw new Error(t('grp_err_sign', 'No se pudo firmar el cambio'));
      s.sg = gsSigToB64(sig);
      return s;
    });
  },
  // Estado de creación (v1) de un grupo nuevo: lo firma el creador; devuelve los estados para el primer sobre.
  // o: { md, ow, oa, ad: administradores elegidos al crear (además del creador) } (o, como antes, md y ow sueltos)
  signGenesis(gid, md, ow) {
    var o = md && typeof md === 'object' ? md : { md: md, ow: ow, oa: 0 };
    var self = this, g = this.get(gid), me = this._me();
    if (!g || g.s) return Promise.resolve(g && g.s ? this._chain(g) : null);
    var want = (o.ad || []).map(_nid);
    var ad = [me].concat(g.members.filter(function(x) { return x !== me && want.indexOf(x) >= 0; }));   // por antigüedad de miembro
    var esp = typeof this._nombresEspera === 'function' ? this._nombresEspera(g, g.members) : null; g.nv = 1; // F-221
    return Promise.resolve(esp).then(function() {
      if (o.espera && typeof self._nombresApartan === 'function') g.members = self._nombresApartan(g, g.members); // quien aún no tiene nombre entra después, con él
      ad = ad.filter(function(x) { return g.members.indexOf(x) >= 0; });
      return self._sign({ g: g.id, v: 1, p: '', cr: me, ad: ad, md: o.md === 'c' ? 'c' : 'o', ow: o.ow ? 1 : 0, oa: o.oa ? 1 : 0, m: g.members.slice(), bl: [], n: g.name, ph: '', by: me, t: Date.now(), sg: '' });
    }).then(function(sn) { return typeof self._nombresFirma === 'function' ? self._nombresFirma(g, sn).then(function() { return sn; }) : sn; }).then(function(sn) { g.sl = []; self._logPut(g, sn); self._save(); self._stageCopy(g); _emit('nexo:groups', { id: g.id }); return self._chain(g); }).catch(function(e) { console.warn('[GROUP] Sin estado firmado para ' + gid + ': ' + (e && e.message)); return null; });
  },

  // El aviso de un cambio que hago yo, el que viaja y el que se queda en mi chat (se puede citar): solo con el nombre que cada quien dice (F-221). Cada
  // teléfono escribe el suyo (_diffText); el que viaja solo lo enseña una versión de antes. '' = nadie a quien nombrar: no hay burbuja
  _avisa(partes) {
    var self = this, l = partes.map(function(p) { return [p[0], self.conNombre(p[1])]; }).filter(function(p) { return p[1].length; });
    return { notice: l.length ? '👥 ' + l.map(function(p) { return p[0] + p[1].map(function(x) { return self.memberName(x); }).join(', '); }).join(' · ') : '' };
  },

  // Atajos (los usa el panel «Ajustes del grupo»)
  addMembers(gid, list, cards, ya) {
    var self = this, s = this.state(gid), add = (list || []).map(_nid).filter(function(x) { return s.m.indexOf(x) < 0; });
    if (!add.length) return Promise.resolve(s);
    var esp = !ya && typeof this._nombresEspera === 'function' && this.get(gid) ? this._nombresEspera(this.get(gid), s.m.concat(add)) : null; // F-221: entra con su nombre
    if (esp) return esp.then(function() { return self.addMembers(gid, list, cards, true); });
    var bl = s.bl.filter(function(x) { return add.indexOf(x) < 0; });   // volver a agregar a un bloqueado = desbloquearlo (solo quien puede)
    return this.change(gid, { m: s.m.concat(add), bl: bl }, Object.assign(this._avisa([[t('grp_n_added', 'Nuevo en el grupo: '), add]]), { cards: cards }));
  },
  kick(gid, nx, block) {
    var s = this.state(gid); nx = _nid(nx);
    var ch = { m: s.m.filter(function(x) { return x !== nx; }), ad: s.ad.filter(function(x) { return x !== nx; }) };
    if (block && s.bl.indexOf(nx) < 0) ch.bl = s.bl.concat([nx]);
    return this.change(gid, ch, this._avisa([[block ? t('grp_n_kicked_bl', 'Expulsado y bloqueado en este grupo: ') : t('grp_n_kicked', 'Expulsado del grupo: '), [nx]]]));
  },
  // ---- F-228 (dueño 27-12): a quien se invitó y aún no acepta. g.wi: { NEXO ID: quién lo invitó }, hasta que acepta («✅ Se unió», o algo
  // que escribe) o deja de ser miembro. g.wc: los que yo cancelé y aún no me consta que estén fuera. g.wx: los que
  // quedaron fuera así (para _pushRemoval) ----
  invitado(gid, nx) { var g = this.get(gid); return !!(g && g.wi && g.wi[nx] && this._isMember(g, nx)); },
  dentroDe(g) { return (g.members || []).filter(function(x) { return !(g.wi && g.wi[x]); }); },
  puedeCancelar(gid, nx) { return this.invitado(gid, nx) && (this.can(gid, 'kick', nx) || this.get(gid).wi[nx] === this._me()); },
  _acepto(g, nx) { if (!g || !g.wi || !g.wi[nx]) return; delete g.wi[nx]; if (g.wc) delete g.wc[nx]; this._save(); _emit('nexo:groups', { id: g.id }); },
  // Quien puede expulsar lo saca él. Quien solo invitó no tiene ese permiso (y su cambio no valdría): se lo pide al teléfono del invitado, que
  // sale solo si sigue sin contestar y la invitación es de quien lo pide
  cancelaInvitacion(gid, nx) {
    var g = this.get(gid), s = this.state(gid); nx = _nid(nx);
    if (g && this._isMember(g, nx) && !this.invitado(gid, nx)) { var quien = this.memberName(nx); return Promise.reject(new Error(t('grp_inv_ya', '{name} ya entró al grupo.').replace('{name}', function() { return quien; }))); } // su «sí» llegó antes de tocar «Cancelar»: no se le saca
    if (!this.puedeCancelar(gid, nx)) return Promise.resolve(null);
    if (this.can(gid, 'kick', nx)) return this.change(gid, { m: s.m.filter(function(x) { return x !== nx; }), ad: s.ad.filter(function(x) { return x !== nx; }) }, Object.assign(this._avisa([[t('grp_n_inv_cancel', 'Invitación cancelada: '), [nx]]]), { ci: nx })); // ci: aunque haya aceptado sin conexión, leerá que se canceló, no que lo expulsaron
    (g.wc = g.wc || {})[nx] = 1; this._save(); _emit('nexo:groups', { id: gid });
    this.sendText(gid, JSON.stringify({ type: 'nexo_act', act: 'gci' }), null, null, [nx], null, {});
    return Promise.resolve(s);
  },
  _meCancelan(g, from) {
    if (!g || !g.inv || g.left || g.invBy !== from) return;
    console.log('[GROUP] ' + from + ' canceló su invitación a ' + g.id + ': salgo');
    if (!ocultoMudo(g.id)) _toast(t('grp_n_inv_you', 'Se canceló la invitación al grupo') + ' «' + g.name + '»');
    delete g.kb; g.inv = 0; delete g.invBy; delete g.invAt;
    Promise.resolve(this.leave(g.id, t('grp_n_inv_cancel1', '🚫 Se canceló su invitación'), 2)).then(function() { _emit('nexo:groups', { id: g.id, gone: 1 }); _emit('nexo:mute:refresh', {}); });
  },
  unblock(gid, nx) {
    var s = this.state(gid); nx = _nid(nx);
    return this.change(gid, { bl: s.bl.filter(function(x) { return x !== nx; }) }, this._avisa([[t('grp_n_unblocked', 'Desbloqueado en este grupo: '), [nx]]]));
  },
  setAdmins(gid, list) {
    var s = this.state(gid), want = (list || []).map(_nid).filter(function(x) { return s.m.indexOf(x) >= 0; });
    if (s.cr && want.indexOf(s.cr) < 0) want.unshift(s.cr);
    var ad = s.ad.filter(function(x) { return want.indexOf(x) >= 0; }).concat(want.filter(function(x) { return s.ad.indexOf(x) < 0; }));
    var plus = ad.filter(function(x) { return s.ad.indexOf(x) < 0; }), minus = s.ad.filter(function(x) { return ad.indexOf(x) < 0; });
    if (!plus.length && !minus.length) return Promise.resolve(s);
    var n = [];
    if (plus.length) n.push([t('grp_n_admin', 'Ahora es admin: '), plus]);
    if (minus.length) n.push([t('grp_n_unadmin', 'Ya no es admin: '), minus]);
    return this.change(gid, { ad: ad }, this._avisa(n));
  },
  setSettings(gid, ch) {
    var s = this.state(gid), o = {}, n = [];
    if (ch.md && ch.md !== s.md) { o.md = ch.md; n.push(ch.md === 'c' ? t('grp_n_edit_adm', 'Solo los administradores cambian nombre y foto') : t('grp_n_edit_all', 'Todos pueden cambiar nombre y foto')); }
    if ('ow' in ch && (ch.ow ? 1 : 0) !== s.ow) { o.ow = ch.ow ? 1 : 0; n.push(o.ow ? t('grp_n_ow1', 'Solo los administradores escriben') : t('grp_n_ow0', 'Todos pueden escribir')); }
    if ('oa' in ch && (ch.oa ? 1 : 0) !== s.oa) { o.oa = ch.oa ? 1 : 0; n.push(o.oa ? t('grp_n_oa1', 'Solo los administradores agregan') : t('grp_n_oa0', 'Todos pueden agregar')); }
    if ('hx' in ch && (ch.hx ? 1 : 0) !== (s.hx ? 1 : 0)) { o.hx = ch.hx ? 1 : 0; n.push(o.hx ? t('grp_n_hx1', 'Los nuevos ya no ven los mensajes anteriores') : t('grp_n_hx0', 'Los nuevos pueden ver los mensajes anteriores')); }
    if (!n.length) return Promise.resolve(s);
    return this.change(gid, o, { notice: '👥 ' + n.join(' · ') });
  },
  renameSigned(gid, name) {
    var nm = corta(String(name || '').trim(), 60);
    if (!nm || nm === this.state(gid).n) return Promise.resolve(this.state(gid));
    return this.change(gid, { n: nm }, { notice: '👥 ' + t('grp_n_name', 'Nombre del grupo: ') + '«' + nm + '»' });
  },
  setPhoto(gid, img) {
    img = img || '';
    if (img && (!PH_RE.test(img) || img.length > PH_MAX)) return Promise.reject(new Error(t('grp_err_photo', 'Esa foto no sirve')));
    var self = this, ph = groupPhotoHash(img);
    if (ph === (this.state(gid).ph || '')) return Promise.resolve(this.state(gid));   // la misma foto: nada que cambiar
    return this.change(gid, { ph: ph }, { notice: '👥 ' + (img ? t('grp_n_photo', 'Foto del grupo nueva') : t('grp_n_photo0', 'Se quitó la foto del grupo')), pi: img || undefined }).then(function(s) { self._photoPut(gid, ph, img); groupPhotoBigSet(gid, img, ph); return s; });
  },
  // Salir con estado firmado (si soy el creador, el mando pasa al admin más antiguo y, si no hay, al miembro más antiguo)
  leaveSigned(gid, quiet, notice, rj) {
    var s = this.state(gid), me = this._me();
    var ad = s.ad.filter(function(x) { return x !== me; }), m = s.m.filter(function(x) { return x !== me; }), cr = s.cr;
    if (s.cr === me) { cr = ad[0] || m[0] || null; if (!ad.length && cr) ad = [cr]; }
    var ch = { m: m, ad: ad, cr: cr };
    return this.change(gid, ch, { notice: notice || t('grp_left_msg', '👋 Salió del grupo'), gl: 1, rj: rj === 2 ? 2 : rj ? 1 : 0, force: true, quiet: !!quiet });
  },

  // ---- foto del grupo (G6): se guarda aparte, por su huella ----
  _photoPut(gid, ph, img) {
    this._photos = this._photos || {};
    this._photos[gid] = img ? { ph: ph, img: img } : null;
    var pl = _plugin();
    if (!GID_FILE_RE.test(String(gid))) { _emit('nexo:groups', { id: gid, photo: 1 }); return; } // I3 E1: id inválido → no se toca el almacenamiento
    if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: 'nexo_grpav_' + gid + '.json', content: JSON.stringify({ ph: ph, img: img || '' }) }).catch(function() {});
    _emit('nexo:groups', { id: gid, photo: 1 });
  },
  photoOf(gid) {
    var g = this.get(gid), p = this._photos && this._photos[_nid(gid)];
    return g && g.s && g.s.ph && p && p.ph === g.s.ph ? p.img : null;
  },
  _photosLoad() {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.loadFromFile !== 'function') return;
    this._photos = this._photos || {};
    Object.keys(this.list).forEach(function(gid) {
      var g = self.list[gid];
      if (!g.s || !g.s.ph || !GID_FILE_RE.test(String(gid))) return; // I3 E1: id inválido → no se toca el almacenamiento
      pl.loadFromFile({ filename: 'nexo_grpav_' + gid + '.json' }).then(function(r) {
        var o = r && r.exists && r.content ? JSON.parse(r.content) : null;
        if (o && o.ph && !self._photos[gid]) { self._photos[gid] = o; _emit('nexo:groups', { id: gid, photo: 1 }); }
      }).catch(function() {});
    });
  },

  // ---- recibir ----
  // Lo llama receive() (groups.js) ANTES de lo de siempre. Devuelve undefined para seguir con lo de siempre, o { ret } para terminar.
  _adminReceive(env, from, wireId) {
    var self = this, gid = _nid(env.g), g = this.list[gid], me = this._me(), inner = _inner(env.c);
    if (Array.isArray(env.k)) { this._cardKeys = {}; env.k.forEach(function(c) { var id = _nid(c && c.nexoId); if (/^nx[0-9a-z]{8}$/.test(id) && typeof c.publicKey === 'string') self._cardKeys[id] = c.publicKey; }); }
    this._nnVa = env.nn; // F-221: los nombres de los miembros que vienen con el cambio
    if (Array.isArray(env.k) && typeof this._tomaClaves === 'function') this._tomaClaves(g, env.k, _nid(from)); // F-84
    try {
      // Auditoría 23-11 (G-L1): los estados de quien NO es miembro de mi estado ni dice serlo en lo que manda no se miran (antes
      // se aplicaban y, con el hueco, se le pedía el estado: sacaba nombre y lista de miembros y hacía bajar copias de relés suyos)
      if (Array.isArray(env.s) && env.s.length && g && g.s && !g.pend && !this._isMember(g, from) && !this._claims(env.s, from, gid)) {
        console.warn('[GROUP] Estados de ' + gid + ' de ' + from + ' (no es miembro) descartados');
        if (inner && inner.gs) return { ret: null };
      } else if (Array.isArray(env.s) && env.s.length) {
        this._ci = !!(inner && inner.gs && inner.ci); // F-228
        this._rjFrom = inner && inner.gl && inner.rj ? from : null; this._rjDe = inner && inner.rj; // invitación rechazada (24-11): el aviso lo dice así
        var res = this._applyChain(gid, env.s, from, env);
        this._rjFrom = null; this._ci = false;
        g = this.list[gid];
        if (env.nn && g && !g.left && typeof this._nombresToma === 'function') this._nombresToma(g);
        if (g && !g.left && res.applied.length) this._takeCards(g, env, from);
        this._gapN = this._gapN || {};
        if (res.applied.length) delete this._gapN[gid];
        // G-L1: pedir el estado y bajar la copia del buzón, solo a un miembro de MI estado (o quien hace de creador, que lo es)
        if (res.gap && g && this._isMember(g, from)) {
          this._askState(gid, from);
          if (env.sp) this._fetchCopy(gid, env.sp, env.s);
          // Si ni con todo lo que guarda `from` me engancho (segunda vez seguida), se lo digo a quien hace de creador («atascado»):
          // él reafirma el estado y de él sí acepto el salto
          this._gapN[gid] = (this._gapN[gid] || 0) + 1;
          var boss = g.s && !gsOpen(g.s) ? (g.s.cr || g.s.ad[0]) : null;
          if (this._gapN[gid] >= 2 && boss && boss !== me) this._askState(gid, boss, true);
        }
        // Grupo viejo (sin estado): una salida que no se pudo validar sigue como antes (quita al que se va)
        if (!res.applied.length && inner && inner.gl && g && !g.s) return undefined;
        if (inner && inner.gs) { if (env.nk) this._nkCheck(gid, env, from); return { ret: null }; }
      }
      else if (env.nn && g && !g.left && this._isMember(g, from) && typeof this._nombresToma === 'function') this._nombresToma(g);
      if (env.nk) { this._nkCheck(gid, env, from); return { ret: null }; }
      if (env.q && Array.isArray(env.kp) && typeof this._daClaves === 'function') { this._daClaves(g, _nid(from), env.kp); return { ret: null }; } // F-84: pide claves de miembros, no el estado
      if (env.q) {
        if (g && g.s && !g.left && !g.kicked && g.s.m.indexOf(from) >= 0) {
          // ¿Su estado está en mi cadena? Si no (otra rama, o demasiado atrás) y yo hago de creador, reafirmo el estado: de mí
          // acepta el salto. Después (o si no hace falta) le mando lo que tengo.
          var known = typeof env.sh !== 'string' || (g.sl || []).some(function(x) { return gsId(x).substring(0, SH_LEN) === env.sh; });
          if (env.qg && !known && !gsOpen(g.s) && gsIsBoss(g.s, me)) this._heal(gid, Number(env.sv) || 0).then(function() { self._pushState(gid, from, true); });
          else this._pushState(gid, from, true);
        }
        return { ret: null };
      }
      if (inner && inner.gs) return { ret: null };   // un aviso de cambio sin estado válido: no se muestra
      // Dueño 26-11: «✅ Se unió al grupo» no se muestra si aquí ya salió «Nuevo en el grupo: X» (un solo aviso por entrada)
      if (env.u && g && this._isMember(g, from) && typeof this._apuntaNombre === 'function') this._apuntaNombre(g, _nid(from), env); // F-221: entra con su nombre; su aviso, si esperaba, sale aquí
      if (inner && inner.type === 'nexo_act' && inner.act === 'gci') { this._meCancelan(g, _nid(from)); return { ret: null }; } // F-228
      if (g && this._isMember(g, from) && !(inner && inner.type === 'nexo_act')) this._acepto(g, _nid(from)); // F-228: se unió, o ya escribe
      if (inner && inner.gj && g && g.addN && g.addN[from]) { delete g.addN[from]; this._save(); return { ret: null }; }
      if (inner && inner.gj && g && g.s && !gsCan(g.s, from, 'write')) return { ret: null }; // F-228: aceptó y no puede escribir: apuntado, sin burbuja
      // G7: fondo del grupo compartido: solo de quien puede cambiar el grupo; se aplica aquí (local) y no se muestra como mensaje
      // Dueño 26-11: cada quien pone el fondo SOLO para sí y compartirlo es a propósito (lo puede hacer quien escribe en el grupo). El que
      // lo recibe lo usa si no tiene uno propio (o el que tenía también le llegó compartido); si eligió el suyo, el suyo se queda y el
      // compartido queda a mano en ⚙️ → Fondo del grupo.
      if (inner && inner.type === 'nexo_act' && inner.act === 'gwp') {
        var st0 = this.state(gid), okFrom = g && !g.left && !g.kicked && (st0 ? gsCan(st0, from, 'write') : (g.members || []).indexOf(from) >= 0), who = this.memberName(from);
        if (okFrom && typeof inner.img === 'string') {
          ensureChatWallpaperFor(gid).then(function(cur) {
            if (cur.img && !cur.from && cur.img !== inner.img) {
              if (setGroupWpOffer(gid, inner.img, from)) { console.log('[GROUP] Fondo del grupo ' + gid + ' compartido por ' + from + ': tengo uno propio, queda para usarlo si quiero'); if (!ocultoMudo(gid)) _toast('🎨 ' + who + ' ' + t('grp_wp_got_offer', 'compartió un fondo del grupo. El tuyo se queda; para usarlo: ⚙️ → Fondo del grupo')); }
            } else if (setChatWallpaperFor(gid, inner.img, from)) {
              console.log('[GROUP] Fondo del grupo ' + gid + ' compartido por ' + from);
              if (!ocultoMudo(gid)) _toast('🎨 ' + who + ' ' + t('grp_wp_got', 'compartió el fondo del grupo'));
            } else console.warn('[GROUP] Fondo del grupo ' + gid + ' de ' + from + ' descartado (no válido)');
          }).catch(function() {});
        } else console.warn('[GROUP] Fondo del grupo ' + gid + ' de ' + from + ' descartado (sin permiso o no válido)');
        return { ret: null };
      }
      if (g && g.s && !g.left && !g.kicked) {
        if (g.s.m.indexOf(from) < 0) { if (!this._recien(env, from)) this._pushRemoval(g, from); return undefined; }   // lo de siempre lo descarta (no es miembro)
        this._syncCheck(g, env, from);
        if (!gsWriteOk(g, from, Date.now(), 'vivo')) { console.warn('[GROUP] Mensaje de ' + from + ' en ' + gid + ' descartado: solo los administradores escriben'); this._rejectWrite(g, from, env.i); return { ret: null }; }
      } else if (g && g.s && (g.left || g.kicked) && g.s.m.indexOf(me) < 0 && env.sv !== undefined && this._keyOf(from)) {
        // Salí (o me sacaron) y alguien me sigue escribiendo al grupo: en su teléfono sigo dentro (mi salida perdió un cruce,
        // o me volvieron a meter). Le pido su estado: si de verdad sigo dentro, repito la salida (o vuelvo a entrar si me sacaron).
        this._syncCheck(g, env, from);
      } else if (g && !g.s && g.left && Number(env.sv) > 0 && (g.members || []).indexOf(_nid(from)) >= 0 && this._throttle('o|' + gid + '|' + from, 10 * SYNC_EVERY_MS)) this._askState(gid, from); // F-218: salí de un grupo viejo y me escriben con estado: el suyo no me llegó
      return undefined;
    } finally { this._cardKeys = null; this._nnVa = null; }
  },
  // Un grupo que se crea por un sobre de un grupo CON estado que aún no llegó: se marca y se pide el estado
  _adminCreated(g, env, from) { if (Number(env.sv) > 0) { g.pend = 1; this._askState(g.id, from); } },

  // Aplica los estados que llegan (en orden). Devuelve { applied: [{prev,next}], gap }
  _applyChain(gid, raw, from, env) {
    var self = this, me = this._me(), g = this.list[gid];
    var chain = raw.slice(0, GS_LOG_KEEP + GS_CHAIN_SEND).map(gsClean).filter(function(s) { return s && s.g === gid; }).sort(function(a, b) { return a.v - b.v; });
    var applied = [], gap = false, lost = [];
    if (!chain.length) return { applied: applied, gap: false };
    // F-218 (dueño 27-12: «Si un contacto sale de un grupo y vuelve a ser invitado el proceso es igual que la primera vez»): salí por mi cuenta. Lo
    // firmado DESPUÉS de mi salida (lt) y conmigo dentro es que me invitan otra vez, también en un grupo viejo (antes se tiraba callado)
    var fuera = !!g && !!g.left && !g.kicked;
    if (g && !g.pend && !(fuera && !g.s)) {
      var r = this._applyKnown(g, chain);
      applied = r.applied; gap = r.gap; lost = r.lost;
    }
    // Entrar (invitación) o volver a entrar tras una expulsión: vale el último, firmado por un miembro, con quien manda y conmigo
    // dentro. (Si el grupo ya lo llevo y la cadena engancha, se resolvió arriba con las reglas de siempre.) También un grupo VIEJO
    // que se perdió su primer estado firmado (ya no viaja): entra como quien llega de nuevo.
    var oldLate = g && !g.pend && !g.kicked && !fuera && !g.s && chain[0].v > 1;
    if (!applied.length && (!g || g.pend || g.kicked || oldLate || (fuera && chain[chain.length - 1].m.indexOf(me) >= 0 && (!g.s || chain[chain.length - 1].v > g.s.v)))) {
      var top = chain[chain.length - 1], salida = fuera ? this._salidaT(g) : 0;
      if (fuera && top.t <= salida) {
        console.log('[GROUP] Estado de ' + gid + ' v' + top.v + ' (de ' + from + ') anterior a mi salida: sigo fuera'); // i18n-ok: registro
        // Grupo viejo: mi salida (sin firmar) se cruzó con su primer cambio y ya no les vale: la repito firmada, como en uno con estado
        if (!g.s && !this._joinError(top) && top.m.indexOf(from) >= 0 && top.m.indexOf(top.by) >= 0 && this._verify(top, true)) { g.sl = [top]; g.s = top; g.members = top.m.slice(); this._repiteSalida(g); }
        return { applied: applied, gap: gap };
      }
      // Auditoría 23-11 (G-O1): un grupo VIEJO (sin estado firmado) solo lo puede «tomar» quien ya estaba en su lista
      var oldOk = !oldLate || ((g.members || []).map(_nid).indexOf(_nid(from)) >= 0 && (g.members || []).map(_nid).indexOf(_nid(top.by)) >= 0);
      var jerr = oldLate ? null : this._joinError(top);
      if (jerr) console.warn('[GROUP] Estado de ' + gid + ' (de ' + from + ') para entrar descartado: ' + jerr);
      var ok = oldOk && !jerr && top.m.indexOf(me) >= 0 && top.m.indexOf(from) >= 0 && top.m.indexOf(top.by) >= 0 && (!g || !g.s || top.v > g.s.v) && this._verify(top, true);
      if (!ok) { if (!g || g.pend || fuera) console.warn('[GROUP] Estado de ' + gid + ' (de ' + from + ') no sirve para entrar al grupo'); return { applied: applied, gap: fuera && gap }; }
      var prev = g && g.s ? g.s : null, joinOut = !g || !!g.kicked || !!g.left; // invitación (dueño 24-11): entro desde fuera
      if (!g) g = this.list[gid] = { id: gid, name: top.n, members: top.m.slice(), createdBy: top.cr || top.by, createdAt: Date.now(), lastMessageAt: 0, unreadCount: 0 };
      var impl = oldLate ? gsImplicit(g) : null;
      g.sl = [top]; g.s = top;
      g.pend = 0; g.kicked = false; g.left = false; delete g.lv; delete g.lt;
      if (joinOut && top.by !== me && typeof this._invited === 'function') this._invited(g, top.by);
      applied.push(oldLate ? { prev: impl, next: top } : { prev: prev, next: top, join: true });
      gap = false;
      console.log('[GROUP] Entro al grupo ' + gid + ' con el estado v' + top.v + ' (de ' + from + ')');
    }
    if (applied.length) {
      var last = g.s;
      if (env && typeof env.pi === 'string' && last.ph && groupPhotoHash(env.pi) === last.ph && PH_RE.test(env.pi) && env.pi.length <= PH_MAX) this._photoPut(gid, last.ph, env.pi);
      if (env && env.sp && !validatePointer(env.sp)) g.sp = env.sp;
      this._applied(g, applied, false);
      // Cambios MÍOS que perdieron un cruce: no se reaplican solos (podrían ya no tener sentido); se avisa para repetirlos
      if (lost.some(function(x) { return x.by === me && x.m.indexOf(me) >= 0; })) {
        console.warn('[GROUP] Un cambio mío en ' + gid + ' perdió el cruce con otro cambio: no se aplicó');
        var lostTxt = '⚠️ ' + t('grp_change_lost', 'Tu último cambio en este grupo no se aplicó: otro cambio llegó antes. Si hace falta, hazlo de nuevo.');
        if (!g.left && !g.kicked) { this._notice(gid, g.s.by, lostTxt); _toast(lostTxt); }
      }
    }
    return { applied: applied, gap: gap };
  },
  // El grupo ya lo llevo (con estado firmado o viejo): cada estado que llega o sigue a mi estado, o abre una bifurcación desde
  // uno que guardo (gana la misma rama en todos: gsBranchWins), o es un salto de quien hace de creador, o no lo puedo enganchar.
  _applyKnown(g, chain) {
    var self = this, applied = [], lost = [], gap = false, used = {};
    var first = g.s || null;
    chain.forEach(function(s, i) {
      if (used[i]) return;
      var log = g.sl || [], head = g.s || null, id = gsId(s);
      if (!head) {
        // Grupo VIEJO (sin estado): su primer estado firmado. Cada teléfono apuntó como creador a quien le mandó el primer
        // mensaje (puede no coincidir), así que aquí vale el creador que dice el estado si es miembro: la app aún no está en la
        // tienda y los grupos viejos son los de las pruebas (no engordar con más reglas para ellos).
        if (s.v !== 1 || gsOpen(s)) return;   // G-O2: nunca un grupo «abierto»
        var imp = gsImplicit(g);
        var cr = s.cr && imp.m.indexOf(s.cr) >= 0 ? s.cr : null;
        imp.cr = cr; imp.ad = cr ? [cr] : [];
        if (!self._verify(s)) return;
        var e0 = gsStepError(imp, s);
        if (e0) { console.warn('[GROUP] Primer estado de ' + s.by + ' en ' + g.id + ' descartado: ' + e0); return; }
        g.sl = [s]; g.s = s; applied.push({ prev: imp, next: s });
        return;
      }
      if (log.some(function(x) { return gsId(x) === id; })) return;   // ya lo tengo
      var pi = -1;
      if (s.p) log.forEach(function(x, k) { if (x.v === s.v - 1 && gsId(x) === s.p) pi = k; });
      if (pi >= 0 && pi === log.length - 1) {   // sigue a mi estado
        if (!self._verify(s)) return;
        var err = gsStepError(head, s);
        if (err) { console.warn('[GROUP] Cambio v' + s.v + ' de ' + s.by + ' en ' + g.id + ' descartado: ' + err); return; }
        self._logPut(g, s); applied.push({ prev: head, next: s });
        return;
      }
      if (pi >= 0) {   // bifurcación desde un estado que guardo
        var base = log[pi], alt = [], prev = base;
        for (var j = i; j < chain.length; j++) {
          var c = chain[j];
          if (used[j] || c.v !== prev.v + 1 || c.p !== gsId(prev)) continue;
          if (!self._verify(c)) break;
          var e2 = gsStepError(prev, c);
          if (e2) { console.warn('[GROUP] Cambio v' + c.v + ' de ' + c.by + ' en ' + g.id + ' (otra rama) descartado: ' + e2); break; }
          alt.push(c); used[j] = 1; prev = c;
        }
        var mine = log.slice(pi + 1);
        if (alt.length && gsBranchWins(alt, mine, base)) {
          console.log('[GROUP] Bifurcación en ' + g.id + ' desde v' + base.v + ': gana la rama de ' + alt[0].by + ' (v' + prev.v + '); se deshacen ' + mine.length + ' cambio(s) de aquí');
          lost = lost.concat(mine);
          g.sl = log.slice(0, pi + 1).concat(alt);
          if (g.sl.length > GS_LOG_KEEP) g.sl = g.sl.slice(g.sl.length - GS_LOG_KEEP);
          g.s = prev;
          applied.push({ prev: head, next: prev, fork: true });
        }
        return;
      }
      // No engancha con nada de lo que guardo. De quien hace de creador se acepta el SALTO (a su versión o a una mayor; en un
      // grupo abierto, donde todos mandan, solo a una mayor, y nunca dos veces a la misma altura del mismo firmante: sin vaivén)
      var open = gsOpen(head);
      if (gsIsBoss(head, s.by) && (s.v > head.v || (s.v === head.v && !open && head.by !== s.by)) && self._verify(s, false, true)) {
        var e3 = gsJumpError(head, s);
        if (!e3) {
          console.log('[GROUP] Salto en ' + g.id + ' de v' + head.v + ' a v' + s.v + ' (firmado por ' + s.by + ', que hace de creador)');
          g.sl = [s]; g.s = s;
          applied.push({ prev: head, next: s, fork: true });
          return;
        }
        console.warn('[GROUP] Salto a v' + s.v + ' de ' + s.by + ' en ' + g.id + ' descartado: ' + e3);
      }
      if (s.v > log[0].v) gap = true;   // lo anterior a lo que guardo es historia vieja: no se pide nada
    });
    // Varias entradas de la misma tanda acaban en un solo aviso si hubo bifurcación (lo que cuenta es de dónde a dónde)
    if (applied.some(function(a) { return a.fork; }) && first) applied = [{ prev: first, next: g.s, fork: true }];
    return { applied: applied, lost: lost, gap: gap && !applied.length };
  },
  // F-218: cuándo salí yo por mi cuenta, con el reloj de quien firma (0: no se sabe, salí con una versión anterior)
  _salidaT(g) { return Number(g.lt) || (g.s && g.s.by === this._me() && g.s.m.indexOf(this._me()) < 0 ? g.s.t : 0) || 0; },
  _repiteSalida(g) {
    this._save();
    if (this._throttle('L|' + g.id)) this.leaveSigned(g.id, true).catch(function(e) { console.warn('[GROUP] No se pudo repetir la salida de ' + g.id + ': ' + (e && e.message)); });
  },
  // Salí y el estado de ahora (ya aplicado) me lleva dentro: ¿me invitan otra vez, o es que mi salida perdió un cruce? Me invitan si mi salida
  // sigue en la cadena (G-O3), si después de ella hay un estado sin mí, o (F-218) si la cadena que llega empieza más allá de mi salida (hubo
  // más cambios de los que viajan juntos) y se firmó después. prev: el estado que tenía al salir.
  _meVuelven(g, prev) {
    var me = this._me(), sl = g.sl || [], v = prev ? prev.v : 0;
    if (g.lv && sl.some(function(x) { return gsId(x) === g.lv; })) return true;
    if (sl.some(function(x) { return x.v > v && x.m.indexOf(me) < 0; })) return true;
    return !!sl.length && sl[0].v > v && g.s.t > (Number(g.lt) || (prev && prev.t) || 0);
  },
  // Después de aplicar: lista, nombre, si me sacaron (o volví), y los avisos en el chat
  _applied(g, applied, mine) {
    var self = this, me = this._me(), s = g.s, inNow = s.m.indexOf(me) >= 0;
    g.members = s.m.slice();
    g.name = s.n;
    if (g.av) Object.keys(g.av).forEach(function(x) { if (s.m.indexOf(x) < 0) delete g.av[x]; });
    if (!mine && typeof this._nombresToma === 'function') { this._nombresToma(g, applied.some(function(a) { return a.join; })); if (inNow && this._sinNombre(s.m).length) this._nombresPide(g); } // antes de los letreros
    if (this.ble && this.ble._outboxSig && typeof this.ble._outboxSoon === 'function') this.ble._outboxSoon('cambió un grupo'); // F-84b: a quien salió, que el teléfono no le mande lo que esperaba
    var by = applied[applied.length - 1].next.by, wasOut = !!(g.kicked || g.left), gone = false;
    if (!inNow && g.sk) g.sk.mh = ''; // F-228: los demás tiran mi llave al salir yo; si vuelvo con la misma gente, sale una nueva (creía que ya la tenían y mi «Se unió» no lo podía abrir nadie)
    if (!inNow && mine) { g.left = true; g.lv = gsId(s); g.lt = s.t; }   // mi propia salida: fuera, pero no «expulsado» (lv: cuál fue)
    else if (!inNow && !g.left && !g.kicked) {
      // Expulsado (dueño 22-11, opción B): el grupo DESAPARECE de su lista (como al salir); solo un aviso de por qué.
      // Lo guardado no se borra: si lo vuelven a agregar, el grupo vuelve como estaba.
      var sinContestar = !!g.inv || self._ci; g.kicked = true; g.left = true; gone = true; delete g.kb; g.inv = 0; delete g.invBy; delete g.invAt; // F-218: una invitación sin contestar se va con él
      if (!ocultoMudo(g.id)) _toast('🚫 ' + (sinContestar ? t('grp_n_inv_you', 'Se canceló la invitación al grupo') : t('grp_n_you_out', 'Te expulsaron del grupo')) + ' «' + g.name + '»');
    } else if (inNow && g.kicked && !applied.some(function(a) { return a.join; })) {
      // La expulsión perdió un cruce (o se deshizo): vuelvo a estar dentro
      g.kicked = false; g.left = false; delete g.lv;
      if (typeof self._invited === 'function') self._invited(g, by); // dueño 24-11: volver a entrar también es una invitación
      self._notice(g.id, by, '👥 ' + t('grp_n_you_in', 'Te agregaron al grupo'));
    } else if (inNow && g.left && !g.kicked && !mine && this._meVuelven(g, applied[0].prev)) {
      // Auditoría 23-11 (G-O3): mi salida SIGUE en la cadena y un estado posterior me vuelve a meter: me agregaron otra vez (antes
      // se tomaba por una salida que perdió un cruce y se repetía en silencio: quien salió por su cuenta no podía volver)
      g.left = false; delete g.lv; delete g.lt;
      if (typeof self._invited === 'function') self._invited(g, by); // dueño 24-11
      self._notice(g.id, by, '👥 ' + t('grp_n_you_in', 'Te agregaron al grupo'));
    } else if (inNow && g.left && !g.kicked && !mine) {
      // Salí yo y mi salida perdió un cruce con otro cambio: la repito sobre el estado de ahora (sin avisos aquí: ya no lo veo)
      this._repiteSalida(g);
      return;
    }
    // Dueño 26-11 (3160: «al entrar alguien salen 3–4 avisos; con uno es suficiente»): UN aviso por teléfono. El que entra ve solo «Te
    // agregaron al grupo» (ya no además «Nuevo en el grupo: tú»); los demás, «Nuevo en el grupo: X», y el «✅ Se unió» que manda X al
    // aceptar ya no se muestra donde ese aviso salió (g.addN: a quién se anunció y cuándo).
    var youIn = (inNow && wasOut) || applied.some(function(a) { return a.join; });
    applied.forEach(function(a) {
      if (a.join || !a.prev) return;
      var ad = gsDiff(a.prev, a.next).added || [];
      ad.forEach(function(x) {
        if (x === me) return;
        (g.wi = g.wi || {})[x] = a.next.by; if (g.wc) delete g.wc[x]; if (g.wx) delete g.wx[x]; // F-228
        if (self.nombreQueDice(x)) { g.addN = g.addN || {}; g.addN[x] = Date.now(); }
        else if (!g.left) (g.av = g.av || {})[x] = a.next.by; // F-221: su aviso espera a su nombre (_nombreLlego)
      });
    });
    // (quien ya estaba fuera y sigue fuera no ve avisos de lo que pase después en el grupo)
    if (!mine && !g.left && !(wasOut && !inNow)) applied.forEach(function(a) {
      if (a.join) { self._notice(g.id, a.next.by, '👥 ' + (a.next.v === 1 ? t('grp_n_created', 'Creó el grupo ') + '«' + a.next.n + '»' : t('grp_n_you_in', 'Te agregaron al grupo'))); return; }
      var addedMe = a.prev && a.prev.m.indexOf(me) < 0 && a.next.m.indexOf(me) >= 0;
      var txt = self._diffText(a.prev, a.next, true, g.wi);
      if (addedMe && !youIn) { youIn = true; self._notice(g.id, a.next.by, '👥 ' + t('grp_n_you_in', 'Te agregaron al grupo')); }
      if (txt && a.next.by !== me) self._notice(g.id, a.next.by, txt);
    });
    if (g.nomA) Object.keys(g.nomA).forEach(function(x) { if (s.m.indexOf(x) < 0) { delete g.nomA[x]; if (g.nomD) delete g.nomD[x]; } }); // F-221: si vuelve, con el nombre que traiga (después de los avisos: el de que salió lo dice)
    ['wi', 'wc'].forEach(function(k) { if (g[k]) Object.keys(g[k]).forEach(function(x) { if (s.m.indexOf(x) < 0) delete g[k][x]; }); }); // F-228 (después de los avisos)
    if (s.ph && !this.photoOf(g.id)) this._photosLoad();
    this._save();
    _emit('nexo:groups', gone ? { id: g.id, gone: 1 } : { id: g.id });
    if (typeof this._recienMira === 'function') this._recienMira(g.id); // F-220
  },
  _diffText(prev, next, noMe, wi) { // wi (F-228): quiénes no habían aceptado
    var self = this, d = gsDiff(prev, next), n = [], nm = this.memberName.bind(this), me = this._me();
    d.added = this.conNombre(d.added); // F-221: el aviso de su entrada espera a su nombre
    if (noMe && d.added) d.added = d.added.filter(function(x) { return x !== me; }); // «Te agregaron al grupo» ya lo dice
    var who = function(l) { return l.map(function(x) { return x === me ? t('prof_group_you', 'tú') : nm(x); }).join(', '); };
    if (d.left && this._rjFrom && next.by === this._rjFrom) return (this._rjDe === 2 ? t('grp_n_inv_cancel', 'Invitación cancelada: ') + who([next.by]) : t('grp_reject_msg', '🚫 No aceptó la invitación')) + (d.creator ? ' · ' + t('grp_n_boss', 'Ahora administra el grupo: ') + who([d.creator]) : '');
    if (d.left) return t('grp_left_msg', '👋 Salió del grupo') + (d.creator ? ' · ' + t('grp_n_boss', 'Ahora administra el grupo: ') + who([d.creator]) : '');
    if (d.added.length) n.push(t('grp_n_added', 'Nuevo en el grupo: ') + who(d.added));
    var blk = d.removed.filter(function(x) { return d.blocked.indexOf(x) >= 0; }), out = d.removed.filter(function(x) { return d.blocked.indexOf(x) < 0; });
    var sinEntrar = out.filter(function(x) { return self._ci || (wi && wi[x]); }); out = out.filter(function(x) { return sinEntrar.indexOf(x) < 0; });
    if (sinEntrar.length) n.push(t('grp_n_inv_cancel', 'Invitación cancelada: ') + who(sinEntrar));
    if (out.length) n.push(t('grp_n_kicked', 'Expulsado del grupo: ') + who(out));
    if (blk.length) n.push(t('grp_n_kicked_bl', 'Expulsado y bloqueado en este grupo: ') + who(blk));
    if (d.unblocked.length) n.push(t('grp_n_unblocked', 'Desbloqueado en este grupo: ') + who(d.unblocked));
    if (d.promoted.length) n.push(t('grp_n_admin', 'Ahora es admin: ') + who(d.promoted));
    if (d.demoted.length) n.push(t('grp_n_unadmin', 'Ya no es admin: ') + who(d.demoted));
    if (d.creator !== undefined && d.creator) n.push(t('grp_n_boss', 'Ahora administra el grupo: ') + who([d.creator]));
    if (d.name !== undefined) n.push(t('grp_n_name', 'Nombre del grupo: ') + '«' + d.name + '»');
    if (d.photo !== undefined) n.push(d.photo ? t('grp_n_photo', 'Foto del grupo nueva') : t('grp_n_photo0', 'Se quitó la foto del grupo'));
    if (d.mode !== undefined) n.push(d.mode === 'c' ? t('grp_n_edit_adm', 'Solo los administradores cambian nombre y foto') : t('grp_n_edit_all', 'Todos pueden cambiar nombre y foto'));
    if (d.ow !== undefined) n.push(d.ow ? t('grp_n_ow1', 'Solo los administradores escriben') : t('grp_n_ow0', 'Todos pueden escribir'));
    if (d.oa !== undefined) n.push(d.oa ? t('grp_n_oa1', 'Solo los administradores agregan') : t('grp_n_oa0', 'Todos pueden agregar'));
    if (d.hx !== undefined) n.push(d.hx ? t('grp_n_hx1', 'Los nuevos ya no ven los mensajes anteriores') : t('grp_n_hx0', 'Los nuevos pueden ver los mensajes anteriores'));
    return n.length ? '👥 ' + n.join(' · ') : '';
  },
  // Aviso en el chat del grupo, escrito AQUÍ (no el texto que mandó el otro), como un mensaje de quien hizo el cambio
  _notice(gid, by, text) {
    var id = 'gsn' + Date.now().toString(36) + Math.random().toString(36).substring(2, 7);
    var msg = { messageId: id, msgId: id, content: JSON.stringify({ type: 'nexo_txt', t: text }), _own: false, status: 'delivered', timestamp: Date.now(), senderNexoId: by, senderName: this.memberName(by), groupId: gid };
    if (window.vaultAppendMessage) window.vaultAppendMessage(gid, Object.assign({}, msg)).catch(function() {});
    this.noteMessage(gid, this.memberName(by) + ': ' + text, msg.timestamp);
    _emit('nexo:ble:messageReceived', msg);
  },
  _takeCards(g, env, nx) {
    var me = this._me();
    if (!Array.isArray(env.k) || !this.ble || typeof this.ble.addSharedContacts !== 'function') return;
    var cards = env.k.filter(function(c) { var id = _nid(c && c.nexoId); return id !== me && id !== nx && g.members.indexOf(id) >= 0; });
    if (cards.length) { if (typeof this._tarjetasBloq === 'function') this._tarjetasBloq(g, cards, nx); this.ble.addSharedContacts(cards, nx, { quiet: true }); }
  },

  // ---- ponerse al día ----
  _syncCheck(g, env, from) {
    if (env.sv === undefined) return;
    // Auditoría 23-11 (G-L2): solo con miembros de mi estado (el teléfono de quien salió no entrega estados ni tarjetas a cualquiera)
    if (!g.s || g.s.m.indexOf(_nid(from)) < 0) return;
    var sv = Number(env.sv) || 0, v = g.s ? g.s.v : 0;
    // fuera aquí y dentro allí: le pido su estado y le mando el mío (con mi salida); en los dos gana la misma rama
    if (g.left || g.kicked) { if (this._throttle('o|' + g.id + '|' + from, 10 * SYNC_EVERY_MS)) { this._askState(g.id, from); this._pushState(g.id, from); } return; }
    if (sv > v) { this._askState(g.id, from); if (env.sp) this._fetchCopy(g.id, env.sp); }
    else if (sv < v) this._pushState(g.id, from);
    // misma versión y otra huella: dos ramas. Le mando la mía (él hará lo mismo con la suya) y en los dos gana la misma
    else if (typeof env.sh === 'string' && env.sh !== this._headId(g)) this._pushState(g.id, from);
  },
  // Dueño 05-12: a quien escribió sin permiso (iba atrasado) se le contesta con el estado y el id del mensaje: su teléfono se
  // pone al día (se le quita la barra de escribir) y ese mensaje pasa a «No se entregó» (group_reject.js). El estado, como mucho
  // cada 15 s por persona; el aviso, por cada mensaje.
  _rejectWrite(g, from, msgId) {
    if (typeof msgId !== 'string' || !/^gm[0-9a-z]{4,40}$/.test(msgId)) return;
    var extra = { nk: msgId };
    if (this._throttle('R|' + g.id + '|' + from, 15000)) extra.s = this._chain(g);
    this.sendText(g.id, JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 }), null, null, [from], null, extra);
  },
  // Me dicen que un mensaje mío no se aceptó. Solo cuenta si, con mi estado (ya con lo que venía), de verdad no puedo escribir;
  // si aún creo que puedo, pido el estado y lo miro otra vez en un rato (nunca marca algo que sí se entregó a quien sí podía).
  _nkCheck(gid, env, from, again) {
    var self = this, g = this.get(gid), id = env.nk;
    if (typeof id !== 'string' || !/^gm[0-9a-z]{4,40}$/.test(id) || !g || !g.s || g.s.m.indexOf(_nid(from)) < 0) return;
    if (!this.canWrite(gid)) { _emit('nexo:groups:rejected', { gid: gid, msgId: id }); return; }
    if (again) return;
    this._askState(gid, from);
    setTimeout(function() { self._nkCheck(gid, env, from, true); }, 8000);
  },
  _throttle(key, ms) {
    this._syncAt = this._syncAt || new Map();
    var now = Date.now();
    if (now - (this._syncAt.get(key) || 0) < (ms || SYNC_EVERY_MS)) return false;
    this._syncAt.set(key, now);
    return true;
  },
  // stuck: ni con todo lo que guardan los demás me engancho (solo a quien hace de creador: qg)
  _askState(gid, nx, stuck) {
    if (!this._throttle((stuck ? 'Q|' : 'q|') + gid + '|' + nx)) return;
    console.log('[GROUP] Voy atrasado (o en otra rama) en ' + gid + ': le pido el estado a ' + nx + (stuck ? ' (atascado)' : ''));
    this.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 }), null, null, [nx], null, stuck ? { q: 1, qg: 1 } : { q: 1 });
  },
  // force: me lo pidió (q): le mando TODO lo que guardo (hasta GS_LOG_KEEP), no solo lo último. Un pedido se contesta SIEMPRE (como
  // mucho uno por segundo y persona, contra ráfagas): quien pide ya se frena (60 s por «q» y por «Q» aparte); con 60 s también aquí,
  // su pedido normal tras uno «atascado» se quedaba sin respuesta un minuto (CI 3227, gruposadmin «B_al_dia»; grupopide.js).
  _pushState(gid, nx, force) {
    var g = this.get(gid);
    if (!g || !g.s || (!force && !this._throttle('p|' + gid + '|' + nx)) || (force && !this._throttle('P|' + gid + '|' + nx, 1000))) return;
    console.log('[GROUP] ' + nx + ' va atrasado (o en otra rama) en ' + gid + ': le mando el estado v' + g.s.v);
    var extra = { s: force ? (g.sl || [g.s]).slice() : this._chain(g), nn: g.nn }, ph = this.photoOf(gid);
    if (ph) extra.pi = ph;
    if (g.sp) extra.sp = g.sp;
    var cards = typeof window.NEXO_groupCards === 'function' ? window.NEXO_groupCards(g) : null;
    this.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 }), null, null, [nx], cards, extra);
  },
  // Alguien que ya NO es miembro me escribe al grupo: se perdió el cambio que lo sacó (o que registró su salida). Le mando los
  // estados hasta ESE cambio (no los de después: lo que pasa en el grupo ya no es cosa suya) para que su teléfono se entere.
  _pushRemoval(g, nx) {
    var l = g.sl || [], k = -1;
    for (var i = 1; i < l.length; i++) if (l[i - 1].m.indexOf(nx) >= 0 && l[i].m.indexOf(nx) < 0) k = i;
    if (k < 0 || !this._keyOf(nx) || !this._throttle('x|' + g.id + '|' + nx)) return;
    console.log('[GROUP] ' + nx + ' escribe a ' + g.id + ' y ya no está: le mando el cambio que lo sacó (v' + l[k].v + ')');
    this.sendText(g.id, JSON.stringify(Object.assign({ type: 'nexo_txt', t: '', gs: 1 }, g.wx && g.wx[nx] ? { ci: 1 } : {})), null, null, [nx], null, { s: l.slice(Math.max(0, k - GS_CHAIN_SEND + 1), k + 1) });
  },
  // REAFIRMAR (solo quien hace de creador): un estado nuevo SIN cambios, para que quien no puede engancharse con la cadena
  // (viene de una rama que perdió, o se perdió más cambios de los que se guardan) salte a él. `sv`: la versión que dice tener
  // el atascado; el salto necesita una versión igual o mayor, así que se dan los pasos que hagan falta (pocos).
  _heal(gid, sv) {
    var self = this, g = this.get(gid);
    if (!g || !g.s || gsOpen(g.s) || !gsIsBoss(g.s, this._me()) || !this._throttle('H|' + gid, HEAL_EVERY_MS)) return Promise.resolve();
    var steps = Math.max(1, Math.min(HEAL_MAX_STEPS, sv - g.s.v + 1)), p = Promise.resolve();
    console.log('[GROUP] Reafirmo el estado de ' + gid + ' (v' + g.s.v + ' + ' + steps + '): alguien no puede engancharse');
    for (var i = 0; i < steps; i++) p = p.then(function() { return self.change(gid, {}, { quiet: true }); });
    return p.catch(function(e) { console.warn('[GROUP] No se pudo reafirmar el estado de ' + gid + ': ' + (e && e.message)); });
  },

  // ---- copia cifrada del estado en el buzón de archivos (relés; 7 días; cada cambio sube una nueva) ----
  _stageCopy(g) {
    var self = this, net = this.ble && this.ble.net;
    if (!hayNet(net) || !g.sl || !g.sl.length) return;
    var data = _bytesToB64(new TextEncoder().encode(JSON.stringify({ t: 'nexo_gs', g: g.id, s: g.sl, nn: g.nn })));
    var v = g.s.v;
    stageBlob(net, data).then(function(res) {
      if (!g.s || g.s.v !== v) return;   // ya hubo otro cambio
      g.sp = res.pointer; self._save();
      console.log('[GROUP] Copia del estado v' + v + ' de ' + g.id + ' en el buzón de archivos (' + res.replication + ' relés)');
    }).catch(function(e) { console.warn('[GROUP] No se pudo subir la copia del estado de ' + g.id + ': ' + ((e && e.message) || e)); });
  },
  // pend: los estados que llegaron con el sobre y no se pudieron aplicar por el hueco (se aplican después de la copia)
  _fetchCopy(gid, ptr, pend) {
    var self = this, net = this.ble && this.ble.net;
    if (!ptr || validatePointer(ptr) || !hayNet(net) || !this._throttle('f|' + gid)) return;
    fetchBlob(net, ptr).then(function(res) {
      var o = JSON.parse(new TextDecoder().decode(_b64ToBytes(res.b64)));
      if (!o || o.t !== 'nexo_gs' || _nid(o.g) !== gid || !Array.isArray(o.s)) return;
      var g = self.list[gid];
      if (!g || g.left || g.kicked) return;
      self._nnVa = o.nn; var r = self._applyChain(gid, o.s.concat(Array.isArray(pend) ? pend : []), (g.s && g.s.by) || '', null);
      console.log('[GROUP] Copia del estado de ' + gid + ' bajada del buzón: ' + r.applied.length + ' cambio(s) aplicados');
      if (o.nn && typeof self._nombresToma === 'function') self._nombresToma(g); self._nnVa = null; // F-221
    }).catch(function(e) { console.warn('[GROUP] No se pudo bajar la copia del estado de ' + gid + ': ' + ((e && e.message) || e)); });
  }
};
