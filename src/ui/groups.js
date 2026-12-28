/**
 * groups.js v1.0 (ronda 2758, plan del dueño punto 14) — Chats de grupo.
 * Sin servidor (como todo NEXO): un grupo es { id, nombre, miembros } guardado en cada teléfono. Cada mensaje se manda
 * a cada miembro por su chat de siempre (cifrado de extremo a extremo y por cualquier camino: Bluetooth, Jump, Wi-Fi,
 * internet) dentro de un sobre:
 *     { type:'nexo_grp', g:'gr…', n:nombre, m:[NEXO ID de todos], i:id del mensaje, c:texto (o nexo_txt) }
 * Quien lo recibe crea o actualiza el grupo con esos datos (solo si el remitente y él mismo son miembros) y lo guarda en
 * el chat del grupo. El primer mensaje (al crearlo) lleva además k: las tarjetas de los miembros (NEXO ID, nombre y
 * claves, como al compartir contactos): así cada miembro puede escribir cifrado a los demás aunque no se conocieran. El id que viaja a cada miembro es i + '_' + 8 letras del miembro: así las confirmaciones (✓, ✓✓,
 * leído) de cada uno se juntan en la burbuja del grupo (✓✓ cuando les llegó a todos; leído cuando todos lo leyeron).
 * Cada copia queda (oculta) en el chat del miembro: si no está a alcance se reenvía sola como cualquier mensaje.
 * Fotos, notas de voz, ubicación, contactos y archivos (hasta ~1 MB) van igual, dentro del sobre (fase 2, 2758); el
 * vídeo, solo la previa. La copia oculta de cada miembro se borra al confirmarse que le llegó.
 * 3071 (desatasco, modo adelanto 13-11): si el sobre es pequeño (≤ 16 KB: texto, puntero de foto/archivo), la copia se guarda hasta que
 * el miembro lo LEE o pasan 6 h: su nativo puede dar ✓✓ con la app cerrada sin poder descifrarlo (atasco del cifrado) y el
 * desatasco (resync.js) la reenvía desde ahí. Sin copia, ese mensaje de grupo se perdía para él.
 */
import { corta } from './corta.js'; // F-167
import { vaultDeleteMessage, vaultLoadMessages, vaultPatchMessage } from '../vault/vault_manager.js'; import { faltaArchivo, horaDeId } from './leidos_repite.js';
import { _failStatus, _getBLEContacts, _isBLEContact } from './ble_helpers.js';
import { vaultContactosLeidos } from '../vault/vault_contacts.js'; import { retGuarda } from './rx_retenidos.js';
import { rxTrasGuardar } from './rx_disco.js'; import { rxClave } from '../core/id_autor.js'; // S-29
import { nombreG } from './i18n.js'; import { getContactProfile } from './profile_share.js'; import { personAvatar } from './person_avatar.js'; // F-221
import { t } from './i18n.js'; import { myDisplayName } from './display_name.js'; // D-1
import { groupSobreMethods } from './group_sobre.js'; // 06-12: un sobre por mensaje de grupo por internet (docs/PRESENCIA_RELES.md condición 7)
import { grpFirmable, grpFirmaForma, grpFirmar } from './group_firma.js'; // SEG-F: cada texto, firmado por quien lo escribe
import { groupClavesMethods, groupTarjetasMethods, groupNombresMethods } from './group_claves.js'; // F-84: claves de los miembros que no son contactos
import { groupRecienMethods } from './group_recien.js'; // F-220
import { groupAdminMethods } from './group_admin.js'; // 22-11 (COLA 4b): estado firmado del grupo, permisos y administración

var STORE_FILE = 'nexo_groups.json';
var STORE_BAK = 'nexo_groups.bak.json';      // 07-12: copia de la última lista que se leyó bien
var LOAD_RETRY_MS = [1000, 2000, 5000, 10000, 30000, 60000];
// 07-12: sobres de grupo por textos largos que llegan con la lista sin leer: se guardan en disco (uno por archivo, cifrado en reposo)
// ANTES de confirmarlos (✓✓) y se atienden al leerla, también tras reiniciar. En localStorage solo van sus ids (sin contenido).
var LATE_KEY = 'nexo_groups_late';
var LATE_MAX = 300;
function _lateIds() { try { var a = JSON.parse(localStorage.getItem(LATE_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function _lateSet(a) { try { if (a.length) localStorage.setItem(LATE_KEY, JSON.stringify(a.slice(-LATE_MAX))); else localStorage.removeItem(LATE_KEY); } catch (e) {} }
// F-84: lo de quien NO es contacto espera con su autor, su id y la clave que lo abrió: otro que diga ser él, con el mismo id, no ocupa su sitio
export function claveEspera(de, id, key) { return rxClave(de, id) + '|' + String(key || '').replace(/[^0-9A-Za-z]/g, '').slice(-24); }
export function _lateFile(id) {
  var p = /^([^|]*\|.*)\|([0-9A-Za-z]{0,24})$/.exec(String(id)), x = p ? p[1] : String(id);
  // SEG-A: un punto seguido de otro, o el último (junto a «.json»), pasa a «_»: con «..» el nombre cae en la lista negra del nativo
  return 'nexo_grpw_' + (p ? p[2] + '_' : '') + x.replace(/[^0-9A-Za-z_.-]/g, '').substring(0, 100).replace(/\.(?=\.|$)/g, '_') + '.json';
}
var GID_RE = /^gr[0-9a-z]{8}$/;
var NX_RE = /^nx[0-9a-z]{8}$/;
var MAX_MEMBERS = 32;
var STATUS_RANK = { failed: 0, pending: 1, sending: 2, sent: 3, delivered: 4, read: 5 };
var KEEP_MS = 6 * 3600000;        // 3071: tanto como la ventana del desatasco (resync.js WINDOW_MAX_MS)
var KEEP_MAX_CHARS = 16 * 1024;   // 3071: solo sobres pequeños: textos y punteros (una foto o archivo DENTRO del sobre ocuparía
                                  // su tamaño una vez por miembro: esa copia se sigue borrando con el ✓✓, groups.js de la batería)
var SWEEP_EVERY_MS = 10 * 60000;

function _esAccion(c) { try { var p = JSON.parse(c); return !!p && (p.type === 'nexo_act' || p.type === 'nexo_diag'); } catch (e) { return false; } }
function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
// 07-12 (pérdida de datos): la lista guardada → { groups, st } | null (no hay). LANZA si no se pudo leer (y entonces no se escribe
// encima). Un archivo que no es JSON se guarda tal cual aparte (.roto) y se usa la copia (.bak).
async function _readStore(pl) {
  var r = await pl.loadFromFile({ filename: STORE_FILE });
  if (r && r.exists && r.content) {
    var o = null; try { o = JSON.parse(r.content); } catch (e) {}
    if (o && typeof o === 'object') { Promise.resolve(pl.saveToFile({ filename: STORE_BAK, content: r.content })).catch(function() {}); return o; }
    await pl.saveToFile({ filename: 'nexo_groups.roto.' + Date.now() + '.json', content: String(r.content) });
    console.warn('[GROUP] La lista de grupos no es JSON: guardada aparte; se usa su copia'); // i18n-ok: registro
  }
  var b = await pl.loadFromFile({ filename: STORE_BAK });
  if (b && b.exists && b.content) { try { var ob = JSON.parse(b.content); if (ob && typeof ob === 'object') return ob; } catch (e) {} }
  return null;
}
function _rnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a).map(function(b) { return (b % 36).toString(36); }).join(''); }
function _emit(name, detail) { try { window.dispatchEvent(new CustomEvent(name, { detail: detail })); } catch (e) {} }

export function isGroupId(id) { return GID_RE.test(_nid(id)); }

// Contenido de un mensaje de grupo: si es un adjunto (foto, audio, archivo…), el objeto; si no, null
export function groupAttachment(content) {
  if (typeof content !== 'string' || content.charAt(0) !== '{' || content.indexOf('"attachmentType"') < 0) return null;
  try { var a = JSON.parse(content); return a && a.type === 'attachment' && a.attachmentType ? a : null; } catch (e) { return null; }
}

// ¿Es un sobre de grupo? Devuelve el objeto o null
export function parseGroupEnvelope(content) {
  if (typeof content !== 'string' || content.indexOf('"nexo_grp"') < 0) return null;
  try {
    var o = JSON.parse(content);
    if (!o || o.type !== 'nexo_grp' || !GID_RE.test(_nid(o.g)) || !Array.isArray(o.m) || typeof o.c !== 'string') return null;
    return o;
  } catch (e) { return null; }
}

// F-23b: ¿hace falta la lista de grupos para atenderlo? Un sobre de grupo o una acción sobre un mensaje de un grupo (editar, reaccionar, fijar,
// eliminar, votar…): con la lista aún sin leer se descartaba como «no es miembro o el grupo no está» y, ya confirmada, no volvía.
export function pideGrupos(content) {
  if (typeof content !== 'string') return false;
  if (content.indexOf('"nexo_grp"') >= 0) return true;
  if (content.charAt(0) !== '{' || content.indexOf('"nexo_act"') < 0) return false;
  try { var o = JSON.parse(content); return !!o && o.type === 'nexo_act' && typeof o.g === 'string' && isGroupId(o.g); } catch (e) { return false; }
}

export class Groups {
  constructor(ble) {
    this.ble = ble;
    this.list = {};          // id → { id, name, members, createdBy, createdAt, lastMessage, lastMessageAt, unreadCount, left }
    this.st = {};            // id del mensaje del grupo → { g: grupo, m: { miembro: estado } } (propios recientes)
    this.senders = new Map(); // id recibido → NEXO ID del remitente (para mandarle el "leído")
    this.loaded = false;     // 07-12: la lista guardada ya se leyó (hasta entonces nada se escribe encima: _save espera)
    this._later = [];        // 07-12: sobres de grupo que llegaron antes de poder leerla (ble_receive): se atienden al leerla
    var self = this;
    if (typeof self.miembroDe === 'function') window.NEXO_miembroDe = function(nx) { return self.miembroDe(nx); }; // F-84 (e2e_proto)
    this.ready = this._load().then(function() { if (typeof self._photosLoad === 'function') self._photosLoad(); });
    window.addEventListener('nexo:ble:ackStatus', function(e) { var d = e && e.detail; if (d && d.msgId) self._onMemberStatus(d.msgId, d.status, d.desde); });
  }

  // 07-12 (pérdida de datos): ANTES, si la lista no se podía LEER (Keystore aún no listo, E/S) o no era JSON, se seguía con la lista vacía
  // y el siguiente _save la escribía encima = todos los grupos borrados. AHORA se reintenta sola y, hasta leerla, no se guarda nada.
  // La promesa se cumple al leerla (ready). Prueba grupospisados.js.
  _load() {
    var self = this, pl = _plugin();
    if (!this._loadP) this._loadP = new Promise(function(res) { self._loadRes = res; });
    if (!pl || typeof pl.loadFromFile !== 'function') { this._loadedOk(null); return this._loadP; }
    _readStore(pl).then(function(o) { self._loadedOk(o); }, function(e) { self._loadFail(e); });
    return this._loadP;
  }
  _loadedOk(o) {
    if (this.loaded) return;
    if (o) { this.list = Object.assign(o.groups || {}, this.list); this.st = Object.assign(o.st || {}, this.st); this.mk = Object.assign(o.mk || {}, this.mk); if (typeof this._kpLee === 'function') this._kpLee(o.kp); }
    if (this._bad) console.log('[GROUP] Lista de grupos leída tras ' + this._bad.tries + ' intento(s)');
    this._bad = null; this.loaded = true;
    if (this._dirty) { this._dirty = false; this._save(); }
    if (typeof this.pideClavesPronto === 'function') this.pideClavesPronto(); // F-84
    if (typeof this._nombresUnaVez === 'function') this._nombresUnaVez(); // F-221
    _emit('nexo:groups', {});
    var later = this._later; this._later = [];
    later.forEach(function(x) { try { x.fn(); } catch (e) {} });
    this._lateReplay(later.map(function(x) { return x.key; }));
    if (typeof this._recienMira === 'function') this._recienMira(); // F-220
    if (this._loadRes) { this._loadRes(); this._loadRes = null; }
  }
  // Guarda en disco un sobre (texto largo ya descifrado) ANTES de confirmarlo → promesa de true si quedó guardado
  // SEG-M5b: con su autor («nx…|id», rxClave): dos autores con el mismo id no se pisan (lo guardado por una versión de antes, solo con el id, se atiende igual)
  // k: la clave que lo abrió (F-84), para comprobarlo al leer la lista. ajeno: no es contacto
  keepLate(mid, entry, ajeno) {
    var pl = _plugin(), de = (entry.m && entry.m.fr) || entry.s, id = mid && (ajeno ? claveEspera(de, mid, entry.k) : rxClave(de, mid));
    entry.i = mid;
    if (!id || !pl || typeof pl.saveToFile !== 'function') return Promise.resolve(false);
    // F-23b: lleno, no se guarda (sin ✓✓: quien lo manda lo reenvía); antes echaba al más viejo, que ya estaba confirmado
    var self = this, van = this._lateVan || (this._lateVan = new Set()), hay = new Set(_lateIds().concat(Array.from(van)));
    if (!hay.has(id) && hay.size >= LATE_MAX) { console.warn('[GROUP] Sobre ' + id + ': ya esperan ' + LATE_MAX + ', no se guarda ni se confirma'); return Promise.resolve(false); } // i18n-ok: registro
    van.add(id);
    return Promise.resolve(pl.saveToFile({ filename: _lateFile(id), content: JSON.stringify(entry) })).then(function() {
      van.delete(id);
      var a = _lateIds(); if (a.indexOf(id) < 0) { a.push(id); _lateSet(a); }
      if (self.loaded) self._lateAtiende(id, entry, true); // la lista se leyó mientras se guardaba: ya se atendió desde memoria
      return true;
    }, function(e) { van.delete(id); console.warn('[GROUP] Sobre ' + id + ' sin guardar a la espera (' + ((e && e.message) || e) + ')'); return false; }); // i18n-ok: registro
  }
  // Lo atendido deja de esperar en disco cuando lo suyo ya está en el chat (S-29); si no, queda para el próximo arranque
  _lateFin(id, de, mid) {
    var self = this, bi = this.ble && this.ble.ackSystem && this.ble.ackSystem.ble;
    setTimeout(function() { rxTrasGuardar(bi, mid, function(ok) {
      if (ok) self._lateQuita(id);
    }, de); }, 3000);
  }
  _lateQuita(id) {
    var pl = _plugin();
    _lateSet(_lateIds().filter(function(x) { return x !== id; }));
    if (pl && typeof pl.deleteFile === 'function') Promise.resolve(pl.deleteFile({ filename: _lateFile(id) })).catch(function() {});
  }
  // Al leer la lista: los guardados a la espera (de esta sesión ya están en _later: solo se borran; de antes de reiniciar: se atienden)
  _lateReplay(done) {
    var self = this, pl = _plugin();
    if (!pl || typeof pl.loadFromFile !== 'function' || !_lateIds().length) return;
    if (!this._me()) { setTimeout(function() { self._lateReplay(done); }, 300); return; } // sin saber aún quién soy, receive los descarta (y se borraban)
    _lateIds().forEach(function(id) {
      Promise.resolve(pl.loadFromFile({ filename: _lateFile(id) })).then(function(r) {
        var e = null; try { e = JSON.parse(r.content); } catch (x) {}
        self._lateAtiende(id, e, done.indexOf(id) >= 0);
      }, function() {}); // no se pudo leer: queda para el próximo arranque
    });
  }
  // e: lo que esperaba en disco; ya: se atendió desde memoria (falta solo quitarlo del disco)
  _lateAtiende(id, e, ya) {
    var self = this, ack = this.ble && this.ble.ackSystem, de = (e && ((e.m && e.m.fr) || e.s)) || '', mid = (e && e.i) || String(id).replace(/^[^|]*\|/, '');
    if (!e || !ack || typeof ack._dispatchChunkedMessageComplete !== 'function' || typeof ack._deNoContacto !== 'function') { this._lateFin(id, de, mid); return; }
    var va = function() { try { console.log('[GROUP] Sobre ' + id + ' guardado a la espera: se atiende'); ack._dispatchChunkedMessageComplete(e.s, e.t, e.m || {}, e.d || null, mid, null, true); } catch (x) {} }; // i18n-ok: registro
    var nx = _nid(de);
    if (_isBLEContact(nx)) {
      // F-84: con la clave que lo abrió, como lo que llega en vivo: otra que la suya queda retenida
      var v = ya || !e.k || typeof ack._checkSender !== 'function' ? 'ok' : ack._checkSender(nx, { senderKey: e.k, proto: 2 });
      if (v === 'drop') { this._lateQuita(id); return; }
      if (v === 'hold') { // F-84c: ya en disco con lo retenido, deja de esperar aquí (se repetía en cada arranque)
        var rec = { t: 'c', a: [e.s, e.t, e.m || {}, e.d || null], sk: e.k };
        ack._hold(nx, va, mid, rec); retGuarda(ack.ble, nx, mid, rec).then(function(ok) { if (ok) self._lateQuita(id); }, function() {});
        return;
      }
      if (!ya) va();
      this._lateFin(id, de, mid);
      return;
    }
    // F-84c: sin la libreta leída no se sabe si es contacto: ni se atiende ni se borra (si no se pudo leer, queda para el próximo arranque)
    var lib = vaultContactosLeidos();
    if (lib < 1) { if (!lib) setTimeout(function() { self._lateAtiende(id, e, ya); }, 300); return; }
    // F-84: de quien no es contacto, solo si es un miembro y con SU clave; si no, a Solicitudes y no se queda aquí (volvería en cada arranque)
    Promise.resolve(ya ? (typeof this.admite === 'function' && this.admite(nx, e.t, e.k, false)) : ack._deNoContacto(nx, e.t, null, e.k, (e.m && e.m.f) || '', mid, va, e.m && e.m.nf))
      .then(function(si) { if (si === true) self._lateFin(id, de, mid); else self._lateQuita(id); });
  }
  _loadFail(e) {
    var self = this, b = this._bad || (this._bad = { since: Date.now(), tries: 0 }), err = (e && e.message) || String(e);
    b.tries++;
    console.warn('[GROUP] Lista de grupos NO LEÍDA (' + err + '): no se escribe encima; intento ' + b.tries); // i18n-ok: registro
    if (b.tries === 1) _emit('nexo:diag:symptom', { kind: 'grupos_ilegible', info: err });
    setTimeout(function() { self._load(); }, LOAD_RETRY_MS[Math.min(b.tries - 1, LOAD_RETRY_MS.length - 1)]);
  }
  // Atiende fn al poder leer la lista (ya leída: ahora). key: no repetir lo mismo (un reenvío del mismo mensaje)
  whenLoaded(key, fn) {
    if (this.loaded) { fn(); return; }
    if (key && this._later.some(function(x) { return x.key === key; })) return;
    if (this._later.length >= 300) this._later.shift();
    this._later.push({ key: key, fn: fn });
  }
  _save() {
    if (!this.loaded) { this._dirty = true; return; } // 07-12: sin haber leído la lista, no se escribe encima (se guarda al leerla)
    if (this.mk && !this._sinPoda && typeof this._clavesPoda === 'function') this._clavesPoda(); // F-84
    var pl = _plugin();
    // Solo los estados de los 200 últimos mensajes propios
    var ids = Object.keys(this.st);
    if (ids.length > 200) ids.slice(0, ids.length - 200).forEach(function(k) { this._dropKept(k); delete this.st[k]; }, this);
    if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: STORE_FILE, content: JSON.stringify({ groups: this.list, st: this.st, mk: this.mk, kp: typeof this._kpGuarda === 'function' ? this._kpGuarda() : undefined }) }).catch(function() {});
  }
  _me() { return _nid(this.ble && this.ble.localNexoId); }
  // F-ROTID2: mi ID aún sin leer (recién abierta): promesa que acaba al tenerlo; null = ya está
  _esperaYo() {
    var bi = this.ble, ack = bi && bi.ackSystem;
    return !this._me() && bi && bi._nexoIdP && ack && typeof ack._whenMyNx === 'function' ? ack._whenMyNx() : null;
  }
  // L6 F16 (16-12): «llegó a N de M» de un mensaje propio de grupo, leído de `st` (la regla de la palomita de la burbuja no cambia).
  // M = miembros actuales (sin mí) con estado; el que salió del grupo queda fuera. Sin `st` (reinicio o podado) → null.
  memberStatus(msgId) {
    var e = this.st[msgId];
    if (!e || !e.m) return null;
    var g = this.list[e.g], me = this._me(), mem = g && Array.isArray(g.members) ? g.members : null;
    var lista = Object.keys(e.m).filter(function(nx) { return nx !== me && (!mem || mem.indexOf(nx) >= 0); })
      .map(function(nx) { return { nx: nx, estado: e.m[nx] }; });
    var rk = function(s) { return STATUS_RANK[s] || 0; };
    lista.sort(function(a, b) { return rk(b.estado) - rk(a.estado); });
    return { total: lista.length,
      entregado: lista.filter(function(x) { return rk(x.estado) >= STATUS_RANK.delivered; }).length,
      leido: lista.filter(function(x) { return x.estado === 'read'; }).length, lista: lista };
  }

  // 3071: borrar las copias guardadas (ya entregadas) de un mensaje propio; las que no llegaron siguen (son su reintento)
  _dropKept(msgId) {
    var e = this.st[msgId];
    if (!e || !e.k) return;
    e.k = 0;
    Object.keys(e.m || {}).forEach(function(nx) {
      if ((STATUS_RANK[e.m[nx]] || 0) >= STATUS_RANK.delivered) vaultDeleteMessage(nx, msgId + '_' + nx.substring(2)).catch(function() {});
    });
  }
  // 3071: las copias guardadas de más de KEEP_MS se borran (como mucho una pasada cada 10 min; desde _onMemberStatus, con el
  // almacén ya abierto: al cargar puede no estarlo y el borrado fallaría en silencio)
  _sweepKept() {
    var now = Date.now(), self = this;
    if (now - (this._sweptAt || 0) < SWEEP_EVERY_MS) return;
    this._sweptAt = now;
    var n = 0;
    Object.keys(this.st).forEach(function(id) { var e = self.st[id]; if (e && e.k && now - (e.t || 0) > KEEP_MS) { self._dropKept(id); n++; } });
    if (n) this._save();
  }

  isGroup(id) { return isGroupId(id) && !!this.list[_nid(id)]; }
  get(id) { return this.list[_nid(id)] || null; }
  all() { var l = this.list; return Object.keys(l).map(function(k) { return l[k]; }).filter(function(g) { return !g.left && !g.inv; }); }

  // ---- Invitación (dueño 24-11: «al agregar a alguien a un grupo se le manda solicitud y debe poder aceptar o rechazar») ----
  // Cuando otro me mete en un grupo (al crearlo, al agregarme o al volver a agregarme) el grupo queda «invitado» (inv): no sale en
  // la lista ni avisa (con la app viva, notify.js vía main.js; sin ella, la parte nativa lo tiene como silenciado, chat_mute.js) y lo
  // que llega se guarda. En «Solicitudes para ti»: Aceptar (sale en la lista con lo que llegó y el grupo ve «Se unió al grupo») o
  // Rechazar (salgo del grupo y el grupo ve «No aceptó la invitación»).
  _invited(g, by) {
    if (!g || g.inv) return;
    g.inv = 1; g.invBy = _nid(by); g.invAt = Date.now();
    console.log('[GROUP] Invitación al grupo ' + g.id + ' de ' + g.invBy + ': espera Aceptar o Rechazar');
    _emit('nexo:groups:invite', { id: g.id, name: g.name, by: g.invBy });
    _emit('nexo:mute:refresh', {});
  }
  isInvited(id) { var g = this.get(id); return !!(g && g.inv && !g.left); }
  invitations() { var l = this.list; return Object.keys(l).map(function(k) { return l[k]; }).filter(function(g) { return g.inv && !g.left; }); }
  acceptInvite(id) {
    var g = this.get(id);
    if (!g || !g.inv) return false;
    g.nv = 1; g.joinedAt = Date.now(); g.joinBy = g.invBy || ''; // historial para los nuevos (24-11): el botón y a quién pedírselo primero
    g.inv = 0; delete g.invBy; delete g.invAt; delete g.histGot; // F-218: cada entrada es como la primera
    if (typeof this._tarjetasAlEntrar === 'function') this._tarjetasAlEntrar(g); // F-104
    this._save();
    _emit('nexo:groups', { id: g.id });
    _emit('nexo:mute:refresh', {});
    var me = this._me(), others = (g.members || []).filter(function(x) { return x !== me; });
    // F-228: sin permiso para escribir también se avisa (extra): quien invitó tiene que saber que aceptó. Quien lo recibe solo lo apunta
    var mudo = typeof this.canWrite === 'function' && !this.canWrite(g.id);
    try { this.sendText(g.id, JSON.stringify({ type: 'nexo_txt', t: t('grp_joined_msg', '✅ Se unió al grupo'), gj: 1 }), null, null, others, null, mudo ? {} : null); } catch (e) {}
    console.log('[GROUP] Invitación a ' + g.id + ' aceptada');
    if (typeof this._recienMira === 'function') this._recienMira(g.id); // F-220
    return true;
  }
  rejectInvite(id) {
    var g = this.get(id), sg = this, yo = this._esperaYo();
    if (!g || !g.inv) return false;
    if (yo) { yo.then(function(n) { if (n) sg.rejectInvite(id); }); return true; } // F-ROTID2: hasta poder avisar, sigue siendo una invitación
    delete g.kb; g.inv = 0; delete g.invBy; delete g.invAt;
    console.log('[GROUP] Invitación a ' + g.id + ' rechazada: salgo del grupo');
    var r = this.leave(id, t('grp_reject_msg', '🚫 No aceptó la invitación'), true);
    _emit('nexo:mute:refresh', {});
    return r || true;
  }

  // Crear un grupo con estos contactos (el propio NEXO ID se añade solo)
  create(name, members) {
    var me = this._me();
    var m = [me].concat((members || []).map(_nid)).filter(function(x, i, a) { return NX_RE.test(x) && a.indexOf(x) === i; });
    if (m.length < 2) throw new Error(t('grp_pick_one', 'Elige al menos un contacto'));
    if (m.length > MAX_MEMBERS) throw new Error(t('grp_max_a', 'Máximo ') + MAX_MEMBERS + t('grp_max_people', ' personas'));
    var id = 'gr' + _rnd(8);
    var g = { id: id, name: corta(String(name || '').trim(), 60) || t('grp_default_name', 'Grupo'), members: m, createdBy: me, createdAt: Date.now(), lastMessageAt: Date.now(), unreadCount: 0 };
    m.forEach(function(x) { if (x !== me) (g.wi = g.wi || {})[x] = me; }); // F-228
    this.list[id] = g;
    this._save();
    _emit('nexo:groups', { id: id });
    console.log('[GROUP] Creado ' + id + ' con ' + m.length + ' personas');
    return g;
  }

  // Salir: se avisa al resto (mensaje "salió del grupo") y deja de recibirse
  leave(id, notice, rj) {
    var g = this.get(id);
    if (!g) return;
    var yo = this._esperaYo(), sg = this; if (yo) return yo.then(function(n) { return n ? sg.leave(id, notice, rj) : undefined; });
    var me = this._me();
    // 22-11 (COLA 4b): expulsado → solo se quita de la lista (ya no es miembro); con estado firmado, la salida va firmada
    if (g.kicked) { g.left = true; this._save(); _emit('nexo:groups', { id: id }); return; }
    if (g.s && typeof this.leaveSigned === 'function') {
      var self = this;
      return this.leaveSigned(id, false, notice, rj).catch(function(e) { console.warn('[GROUP] Salida firmada de ' + id + ' falló: ' + (e && e.message)); }).then(function() { g.left = true; self._save(); _emit('nexo:groups', { id: id }); });
    }
    var others = g.members.filter(function(x) { return x !== me; });
    this.sendText(id, JSON.stringify({ type: 'nexo_txt', t: notice || t('grp_left_msg', '👋 Salió del grupo'), gl: 1 }), null, null, others);
    g.left = true; g.lt = Date.now(); // F-218
    g.members = others;
    this._save();
    _emit('nexo:groups', { id: id });
  }

  // Mandar un texto (wire: texto o nexo_txt) a todos los miembros. Devuelve el id del mensaje del grupo.
  // extra (22-11, COLA 4b): campos del estado del grupo (s, sp, pi, q) para un cambio o para ponerse al día; sin extra, un mensaje
  // normal, que no sale si no tengo permiso de escribir (el que recibe también lo descarta)
  sendText(gid, wire, msgId, seq, onlyTo, cards, extra) {
    var self = this, g = self.get(gid), bi = self.ble, me = self._me();
    if (!g || !bi || typeof bi.sendChatMessage !== 'function') return null;
    var yo = self._esperaYo(); // sin saber quién soy no se puede mirar el permiso: se mira al tenerlo
    if (!yo && !extra && typeof self.canWrite === 'function' && g.s && !self.canWrite(gid)) { console.warn('[GROUP] No sale el mensaje a ' + gid + ': sin permiso para escribir'); return null; }
    msgId = msgId || ('gm' + Date.now() + _rnd(6));
    // SEG-F: la firma del texto (asíncrona); los siguientes de ese grupo esperan su turno y salen en orden
    // (nombre, miembros y destinatarios quedan fijados aquí: al salir del grupo la lista cambia enseguida y el aviso se descartaba)
    var foto = { n: g.name, m: g.members.slice(), to: (onlyTo || g.members).slice() };
    var cola = self._firmando = self._firmando || {}, firma = !extra && grpFirmable(wire);
    self._abreEstado(g, msgId, foto.to.filter(function(x) { return x !== me; }));
    if (!yo && !firma && !cola[gid]) { self._sendNow(gid, wire, msgId, seq, foto, cards, extra); return msgId; }
    // si la firma tarda, la copia de cada miembro se guarda ya (sin ella): si Android cierra la app en ese rato, se reenvía igual
    var tarda = setTimeout(function() { self._guardaCopias(g, wire, msgId, foto, cards, extra); }, 150);
    var p = (cola[gid] || Promise.resolve()).then(function() { return yo; }).then(function() {
      me = self._me(); if (!me) throw new Error('sin el ID propio');
      if (!yo) return;
      if (self.st[msgId]) delete self.st[msgId].m[me]; // abierto sin saber cuál era yo
      vaultDeleteMessage(me, msgId + '_' + me.substring(2)).catch(function() {}); // ni una copia para mí
      if (!extra && g.s && typeof self.canWrite === 'function' && !self.canWrite(gid)) { clearTimeout(tarda); self.olvidaEnvio(msgId); foto.to.forEach(function(nx) { self._onMemberStatus(msgId + '_' + nx.substring(2), 'failed'); }); throw new Error('sin permiso para escribir'); }
    }).then(function() { return firma ? grpFirmar(gid, msgId, me, Date.now(), wire) : null; }).then(function(f) { clearTimeout(tarda); if ((self.st[msgId] || {}).fuera) return; self._sendNow(gid, wire, msgId, seq, foto, cards, extra, f); })
      .catch(function(e) { clearTimeout(tarda); console.warn('[GROUP] ' + msgId + ': ' + (e && e.message)); }).then(function() { if (cola[gid] === p) delete cola[gid]; });
    cola[gid] = p;
    return msgId;
  }
  _abreEstado(g, msgId, to) {
    var e = this.st[msgId] = { g: g.id, m: {}, t: Date.now(), k: 1 };
    to.forEach(function(nx) { e.m[nx] = 'sending'; });
    return e;
  }
  _guardaCopias(g, wire, msgId, foto, cards, extra) {
    var me = this._me(), env = JSON.stringify(this._sobreTexto(g, wire, msgId, foto, cards, extra));
    foto.to.forEach(function(nx) {
      if (nx === me || !window.vaultAppendMessage) return;
      var wid = msgId + '_' + nx.substring(2);
      window.vaultAppendMessage(nx, { msgId: wid, messageId: wid, contactNexoId: nx, content: env, _own: true, status: 'sending', timestamp: Date.now(), seq: 0, hidden: true }).catch(function() {});
    });
    this._save();
  }
  // Lo que lleva el sobre de un mensaje del grupo (sin la firma ni las llaves del sobre único)
  _sobreTexto(g, wire, msgId, foto, cards, extra) {
    var envO = { type: 'nexo_grp', g: g.id, n: foto.n, m: foto.m, i: msgId, c: wire };
    if (cards && cards.length) envO.k = cards;
    if (g.s) { envO.sv = g.s.v; envO.n = g.s.n; if (typeof this._headId === 'function') envO.sh = this._headId(g); }
    if (extra) Object.keys(extra).forEach(function(k) { if (extra[k] !== undefined) envO[k] = extra[k]; });
    // Auditoría 23-11 (G-L1): la pregunta «mándame tu estado» (q) no lleva el nombre ni la lista de miembros (no le hacen falta a
    // quien contesta y no se filtran si la pregunta va a quien no debía)
    var yo = envO.q ? '' : myDisplayName(); if (yo) envO.u = yo; // D-1: cómo me llamo: con ese nombre me mencionan los demás, no con el que me tenga puesto cada uno
    if (envO.q) { delete envO.n; envO.m = []; delete envO.k; }
    return envO;
  }
  _sendNow(gid, wire, msgId, seq, foto, cards, extra, firma) {
    var self = this, g = self.get(gid), bi = self.ble, me = self._me();
    if (!g || !bi) return null;
    var to = foto.to.filter(function(x) { return x !== me; });
    var envO = self._sobreTexto(g, wire, msgId, foto, cards, extra);
    if (firma) envO.gf = firma;
    var kid = ''; try { kid = self._sobreFields(g, envO, to); } catch (eK) {} // 06-12: mi llave de remitente del grupo (gk) y gv
    var env = JSON.stringify(envO);
    // Diag. dueño 05-12 («me llegan avisos del grupo y no aparece nada»): lo interno del grupo (pedir/mandar el estado: gs:1, sin
    // texto) no es un mensaje: va oculto (sin aviso ni toque en el otro teléfono), como las reacciones o las ediciones
    var quiet = false;
    try { var wi = JSON.parse(wire); quiet = !!(wi && wi.gs === 1 && !wi.t); } catch (eQ) {}
    var est = self.st[msgId] || self._abreEstado(g, msgId, to); // (ya abierto en sendText: puede llevar apuntado el vídeo HD)
    est.k = env.length <= KEEP_MAX_CHARS ? 1 : 0;
    if (kid) est.kid = kid;
    self._save();
    // 06-12 (condición 7): a los miembros que puede cubrir, UN sobre de grupo por internet; su copia por miembro no sube otro (net.send)
    var seq0 = typeof seq === 'number' ? seq : (typeof bi.getNextSeq === 'function' ? bi.getNextSeq() : 0), cub = [];
    // 07-12: lo oculto (quiet) nunca va por el sobre del grupo: la parte nativa que lo oiga con la app recién oculta solo ve la etiqueta y
    // avisaría «mensaje nuevo» de algo que no lo es (casi siempre va a uno solo, así que no sube el número de sobres)
    try { cub = quiet ? [] : self._sobreCubiertos(g, to); if (cub.length >= 2) self._sobreSend(g, env, msgId, seq0, cub, quiet); else cub = []; } catch (eS) { cub = []; }
    to.forEach(function(nx) {
      var wid = msgId + '_' + nx.substring(2);
      var s = typeof seq === 'number' ? seq : (cub.indexOf(nx) >= 0 ? seq0 : (typeof bi.getNextSeq === 'function' ? bi.getNextSeq() : 0));
      // Copia oculta en el chat del miembro: la cola de reenvío de ese contacto la reintenta si no está a alcance
      var vm = { msgId: wid, messageId: wid, contactNexoId: nx, content: env, _own: true, status: 'sending', timestamp: Date.now(), seq: s, hidden: true };
      if (window.vaultAppendMessage) window.vaultAppendMessage(nx, vm).catch(function() {});
      // Ronda 2763: el id del grupo va por fuera del sobre (directo) para el aviso con la app cerrada (ble_messages.js)
      if (quiet) { bi._quietOut = bi._quietOut || new Set(); bi._quietOut.add(wid); if (bi._quietOut.size > 2000) bi._quietOut.delete(bi._quietOut.values().next().value); }
      bi._groupOut = bi._groupOut || new Map(); bi._groupOut.set(wid, g.id);
      if (bi._groupOut.size > 500) bi._groupOut.delete(bi._groupOut.keys().next().value);
      bi.sendChatMessage(nx, env, wid, s).then(function() {
        self._onMemberStatus(wid, 'sent');
      }).catch(function(err) {
        self._onMemberStatus(wid, _failStatus(err));
      });
    });
    if (typeof self.pideClavesPronto === 'function' && self._faltan(g).length) self.pideClavesPronto(); // F-84
    console.log('[GROUP] ' + msgId + ' a ' + to.length + ' persona(s) del grupo ' + g.id + (cub.length ? ' (' + cub.length + ' por un solo sobre de grupo por internet)' : ''));
    return msgId;
  }

  // F-66 (lectura en frío): borro un mensaje de grupo que aún no salió para alguien: su copia tampoco sale después (ni la bandeja del
  // teléfono con la app cerrada, ni la cola de reenvío al volver). Lo que ya salió (✓ o más) no se toca.
  olvidaEnvio(msgId) {
    var self = this, st = self.st[msgId], n = 0;
    if (!st || !st.m) return 0;
    if (self._firmando && self._firmando[st.g]) st.fuera = 1; // aún esperando su turno (firma o mi ID): que no salga después
    Object.keys(st.m).forEach(function(nx) {
      if ((STATUS_RANK[st.m[nx]] || 0) >= STATUS_RANK.sent) return;
      var wid = msgId + '_' + nx.substring(2); n++;
      if (self.ble && typeof self.ble._outboxDrop === 'function') self.ble._outboxDrop(wid, true);
      vaultDeleteMessage(nx, wid).catch(function() {});
    });
    return n;
  }

  // Estado de la copia de un miembro → estado de la burbuja del grupo (el menor de todos)
  _onMemberStatus(wid, status, desde) {
    var mm = /^(gm[0-9a-z]+)_([0-9a-z]{8})$/.exec(String(wid || ''));
    if (!mm || !this.st[mm[1]] || !(status in STATUS_RANK)) return;
    var per = this.st[mm[1]].m, gid = this.st[mm[1]].g, nx = 'nx' + mm[2];
    var yo = this._me();
    if (yo && yo in per) { delete per[yo]; vaultDeleteMessage(yo, mm[1] + '_' + yo.substring(2)).catch(function() {}); } // F-ROTID2: escrito sin saber mi ID y la app se cerró antes de saberlo
    if (!(nx in per)) return;
    if (STATUS_RANK[status] >= STATUS_RANK.delivered && this.st[mm[1]].kid) { try { this._sobreKeyOk(this.list[gid], nx, this.st[mm[1]].kid); } catch (eK) {} } // 06-12: ya tiene mi llave del grupo
    // #131 (informe del dueño 30-10): un miembro en 'sending' puede pasar a CUALQUIER resultado (sent/pending/failed).
    // Antes, como 'sending'(2) rankeaba por encima de 'pending'(1) y 'failed'(0), la compuerta anti-retroceso bloqueaba
    // sending→failed/pending y el miembro con el Bluetooth roto/offline se quedaba «enviando» para siempre → la burbuja
    // del grupo clavada en ○. Solo se bloquea un retroceso REAL desde un estado ya confirmado (p. ej. delivered→sent).
    if ((STATUS_RANK[status] || 0) <= (STATUS_RANK[per[nx]] || 0) && per[nx] !== 'sending') return;
    // L6 F31c / P-32c (16-12): un miembro en «fallido» es terminal para un reintento viejo (sent/pending/sending); solo un acuse real lo corrige
    if (per[nx] === 'failed' && (STATUS_RANK[status] || 0) < STATUS_RANK.delivered) return;
    per[nx] = status;
    var antes = status === 'read' ? this._leidosAntes(mm[1], nx, desde) : []; // F-223
    // Ya le llegó: la copia oculta de su chat sobra (con fotos o archivos ocuparía el tamaño una vez por miembro).
    // 3071: un sobre pequeño se guarda hasta que lo lee (o 6 h, _sweepKept): su ✓✓ pudo darlo su nativo sin poder descifrarlo
    var kept = !!this.st[mm[1]].k;
    if (STATUS_RANK[status] >= STATUS_RANK.delivered && (!kept || status === 'read')) vaultDeleteMessage(nx, wid).catch(function() {});
    else if (kept && STATUS_RANK[status] >= STATUS_RANK.delivered) vaultPatchMessage(nx, wid, { status: status }).catch(function() {});
    this._sweepKept();
    this._save();
    this._pintaEstado(mm[1]);
    antes.forEach(this._pintaEstado, this);
  }
  _pintaEstado(id) {
    var gid = this.st[id].g, per = this.st[id].m;
    // #131: la burbuja del grupo muestra el MEJOR progreso común, como WhatsApp — NO el mínimo crudo (un miembro
    // inalcanzable, atascado en 'sending'/'pending'/'failed', dejaba la burbuja en ○ aunque a otro ya le hubiera llegado).
    // ✓✓ (entregado) solo cuando TODOS confirman; ✓ (enviado) en cuanto salió para alguien; ○/⏳ solo mientras no ha
    // salido para nadie; ✗ solo si falló para todos.
    var all = Object.keys(per).map(function(k) { return per[k]; });
    var rk = function(s) { return STATUS_RANK[s] || 0; };
    var min;
    if (all.every(function(s) { return s === 'read'; })) min = 'read';
    else if (all.every(function(s) { return rk(s) >= STATUS_RANK.delivered; })) min = 'delivered';
    else if (all.some(function(s) { return rk(s) >= STATUS_RANK.sent; })) min = 'sent';
    else if (all.some(function(s) { return s === 'sending'; })) min = 'sending';
    else if (all.some(function(s) { return s === 'pending'; })) min = 'pending';
    else min = 'failed';
    _emit('nexo:groups:status', { msgId: id, gid: gid, status: min, per: per });
    return min;
  }
  // F-223: nx leyó el mío id: también los míos de antes en ese grupo que ya le llegaron (st va en el orden en que los mandé). → los que cambiaron
  _leidosAntes(id, nx, desde) {
    var self = this, gid = self.st[id].g, ids = Object.keys(self.st);
    return ids.slice(0, ids.indexOf(id)).filter(function(x) {
      var e = self.st[x];
      if (e.g !== gid || !e.m || e.m[nx] !== 'delivered' || (desde && horaDeId(x) <= desde) || (e.big && e.big[nx] !== 'sent') || faltaArchivo(x, nx)) return false;
      e.m[nx] = 'read';
      vaultDeleteMessage(nx, x + '_' + nx.substring(2)).catch(function() {});
      return true;
    });
  }
  // F-223: los que quedaron mal antes: por miembro, desde el último que leyó. → los que ya leyeron todos
  reparaVistos(gid) {
    var self = this, ids = Object.keys(self.st).filter(function(x) { return self.st[x].g === gid && self.st[x].m; }), hechos = {}, vistos = {};
    ids.slice().reverse().forEach(function(x) { Object.keys(self.st[x].m).forEach(function(nx) {
      if (self.st[x].m[nx] !== 'read' || vistos[nx]) return;
      vistos[nx] = 1; self._leidosAntes(x, nx).forEach(function(y) { hechos[y] = 1; });
    }); });
    if (Object.keys(hechos).length) self._save();
    return Object.keys(hechos).filter(function(y) { return self._pintaEstado(y) === 'read'; });
  }

  // Lo recibido: sobre de grupo de 'from' → { gid, content } (o null si no vale: remitente o yo fuera del grupo)
  // 06-12 (diag. dueño 05-12 19:05, avisos de grupo sin mensaje): un sobre que no da mensaje (control: pedir/mandar el estado, llave…;
  // o descartado) no deja el aviso nativo «mensaje nuevo» que pudo dar el teléfono con la app cerrada o dormida (builds ≤ 3224 mandan
  // el «mándame el estado» con la marca de mensaje nuevo). Aquí y no en cada camino: llegan por el corto (ble_receive), el de textos
  // largos (main_chats) y el del puntero, y los tres pasan por receive.
  receive(env, from, wireId) {
    var r = this._receive(env, from, wireId);
    this.espera = !r && !this.lastCtl && typeof this._recienRecibe === 'function' ? this._recienRecibe(env, from, wireId) : null; // F-220: no se descarta, espera el cambio que mete a quien lo manda (promesa: ¿quedó en el disco?)
    // SEG-R 8: una acción o un diagnóstico van siempre directos (1 a 1), nunca dentro de un mensaje de grupo: aquí no valen (se aplicaban como
    // 1 a 1, también las de alguien bloqueado, porque lo de un grupo sí entra)
    if (r && _esAccion(r.content)) { console.warn('[GROUP] Acción de ' + _nid(from) + ' dentro de un mensaje de grupo: descartada'); r = null; } // i18n-ok: registro
    if (!r && wireId && this.ble && typeof this.ble._dropNotif === 'function') { try { this.ble._dropNotif(wireId, from); } catch (eD) {} }
    return r;
  }
  _receive(env, from, wireId) {
    var me = this._me(), nx = _nid(from);
    var members = env.m.map(_nid).filter(function(x, i, a) { return NX_RE.test(x) && a.indexOf(x) === i; }).slice(0, MAX_MEMBERS);
    var gid = _nid(env.g);
    this.lastCtl = false; // 05-12: true = sobre de control ya atendido (estado, llave, pedir estado): no es un «descartado»
    if (!me || !NX_RE.test(nx)) return null;
    // 22-11 (COLA 4b): estado firmado, permisos y ponerse al día (group_admin.js); undefined = sigue lo de siempre
    var adm = typeof this._adminReceive === 'function' ? this._adminReceive(env, nx, wireId) : undefined;
    if (adm) {
      // 06-12: la llave de remitente también viaja en los sobres de control (el de crear el grupo, cambios del estado)
      try { var ga = this.list[gid]; if (ga && this._isMember(ga, nx)) { this._apuntaNombre(ga, nx, env); if (this._sobreRx(ga, nx, env)) this._save(); } } catch (eR) {}
      this.lastCtl = adm.ret === null; return adm.ret;
    }
    if (members.indexOf(nx) < 0) return null;
    var g = this.list[gid];
    var leaving = false;
    try { var inner = JSON.parse(env.c); leaving = !!(inner && inner.gl); } catch (e) {}
    if (!g) {
      if (members.indexOf(me) < 0) return null;
      g = this.list[gid] = { id: gid, name: corta(env.n || t('grp_default_name', 'Grupo'), 60), members: members, createdBy: nx, createdAt: Date.now(), lastMessageAt: 0, unreadCount: 0 };
      console.log('[GROUP] Nuevo grupo ' + gid + ' (de ' + nx + ', ' + members.length + ' personas)');
      if (typeof this._adminCreated === 'function') this._adminCreated(g, env, nx);
      this._invited(g, nx); // dueño 24-11: entrar es aceptar una invitación
    } else {
      if (g.left || g.kicked) return null;
      if (g.members.indexOf(nx) < 0) return null; // quien no es miembro no cambia el grupo
      // Auditoría (ronda 2774): un sobre NO reescribe la lista de un grupo ya conocido. Antes `g.members = members`
      // dejaba que cualquier miembro cambiara la lista entera (echar a otros, meter desconocidos) y, con ella, colar
      // claves de terceros por env.k. La lista se fija al crear el grupo (no hay forma en la app de añadir después);
      // la única baja es que uno se vaya (gl). Renombrar sigue siendo de cualquier miembro (función del chat).
      // 22-11: con estado firmado, la lista y el nombre solo cambian por el estado (group_admin.js)
      if (g.s) {}
      else if (leaving) g.members = g.members.filter(function(x) { return x !== nx; });
      else if (env.n) g.name = corta(env.n, 60);
    }
    // Tarjetas de los miembros (solo de miembros de la lista y no la propia): ayudan a tener su clave para escribirles.
    // Al no poder ampliarse la lista de un grupo ya conocido desde un sobre (ver arriba), un atacante ya no puede colar
    // la clave de un tercero que no sea miembro de verdad. (Riesgo residual en la creación: ver H3 en docs/AUDITORIA.md.)
    if (Array.isArray(env.k) && this.ble && typeof this.ble.addSharedContacts === 'function') {
      var cards = env.k.filter(function(c) { var id = _nid(c && c.nexoId); return id !== me && id !== nx && g.members.indexOf(id) >= 0; });
      if (cards.length) { if (typeof this._tarjetasBloq === 'function') this._tarjetasBloq(g, cards, nx); this.ble.addSharedContacts(cards, nx, { quiet: true }); }
    }
    this._apuntaNombre(g, nx, env); // D-1
    try { this._sobreRx(g, nx, env); } catch (eR) {} // 06-12: su llave de remitente del grupo y si su build sabe de sobres de grupo
    if (wireId) { this.senders.set(wireId, nx); if (this.senders.size > 500) this.senders.delete(this.senders.keys().next().value); }
    this._save();
    _emit('nexo:groups', { id: gid });
    return { gid: gid, content: env.c, gf: grpFirmaForma(env.gf) };
  }

  senderOf(wireId) { return this.senders.get(wireId) || null; }
  // F-223: de quién es uno recibido; tras reiniciar la app `senders` está vacío y su «leído» no salía: se mira en el chat
  deQuien(gid, wireId) {
    var de = this.senderOf(wireId);
    return de ? Promise.resolve(de) : vaultLoadMessages(gid).then(function(l) { var m = l.filter(function(x) { return !x._own && (x.msgId || x.messageId) === wireId; })[0]; return (m && _nid(m.senderNexoId)) || null; });
  }

  // Cambiar el nombre (desde la cabecera del chat): los demás lo ven con el siguiente mensaje
  rename(id, name) {
    var g = this.get(id), n = corta(String(name || '').trim(), 60);
    if (!g || !n) return;
    // 22-11 (COLA 4b): con estado firmado, el nombre es un cambio firmado (y solo si tengo permiso)
    if (g.s && typeof this.renameSigned === 'function') return this.renameSigned(id, n);
    g.name = n;
    this._save();
    _emit('nexo:groups', { id: g.id });
  }

  // Lista de chats: último mensaje y no leídos (como en ble_contacts.js)
  noteMessage(gid, preview, ts) {
    var g = this.get(gid);
    if (!g) return;
    g.lastMessage = corta(preview, 80);
    var now = Date.now();
    g.lastMessageAt = Math.max(g.lastMessageAt || 0, Math.min(ts || now, now)); // 3183: una hora del futuro (reloj adelantado) se acota a ahora
    this._save();
    _emit('nexo:groups', { id: g.id });
  }
  // 3195: una edición cambia solo el texto del último mensaje en la lista: ni su hora (no sube el grupo), ni los no leídos
  setPreview(gid, preview) {
    var g = this.get(gid);
    if (!g) return;
    g.lastMessage = corta(preview, 80);
    this._save();
    _emit('nexo:groups', { id: g.id });
  }
  bumpUnread(gid) { var g = this.get(gid); if (!g) return 0; g.unreadCount = (g.unreadCount || 0) + 1; this._save(); _emit('nexo:groups', { id: g.id }); return g.unreadCount; }
  clearUnread(gid) { var g = this.get(gid); if (!g || !g.unreadCount) return; g.unreadCount = 0; this._save(); _emit('nexo:groups', { id: g.id }); }
  ponSinLeer(gid, n) { var g = this.get(gid); if (!g || (g.unreadCount || 0) === n) return false; g.unreadCount = n; this._save(); _emit('nexo:groups', { id: g.id }); return true; } // F-223
  unreadList() { return this.all().filter(function(g) { return g.unreadCount > 0; }).map(function(g) { return { chatId: g.id, count: g.unreadCount }; }); }

  // Nombre de un miembro EN EL GRUPO: el suyo, el que él dice, igual en todos los teléfonos (F-221, dueño 27-12: «el
  // nombre que le vas a poner es el suyo de él», «los grupos son zonas neutras»; el ID, solo en su ficha). Mientras no me conste (al actualizar, tras
  // recuperar la cuenta), en MI pantalla el que ya le tenía: quien puede leer el grupo no falta en la lista. Ese no sale de aquí: lo que viaja, con nombreQueDice. Si dice llamarse como un contacto mío (y no es él) o como la app, con «~»
  // delante: que no se confundan (SEG-R 8)
  memberName(nx) {
    var d = this.nombreQueDice(nx);
    return nombreG(d && this._esDeOtro(nx, d) ? '~' + d : d, d ? '' : this.nombreMio(nx));
  }
  // El de mi libreta; '' si no hay o si lo trajo otro (nomT)
  nombreMio(nx) { var c = window.vaultFindContactByNexoId ? window.vaultFindContactByNexoId(nx) : null, n = String((c && c.name) || '').trim(); return !n || NX_RE.test(n.toLowerCase()) || c.nomT === c.name ? '' : n; }
  // Fuera de los grupos (los avisos de su chat): el de mi libreta y, si no es contacto, el suyo
  nombreFuera(nx) { var c = window.vaultFindContactByNexoId ? window.vaultFindContactByNexoId(nx) : null; return nombreG(c && c.name, c && c.displayName, this.memberName(nx)); }
  // El nombre con el que se presenta: el de sus mensajes en un grupo o el de su perfil; '' = no lo sé
  nombreQueDice(nx) {
    var id = _nid(nx), p = getContactProfile(id), l = this.list, d = '';
    Object.keys(l).forEach(function(k) { if (l[k].nom && l[k].nom[id]) d = l[k].nom[id]; });
    if (!d) d = (p && p.name) || (window.vaultFindContactByNexoId && (window.vaultFindContactByNexoId(id) || {}).suyo); // suyo: el que me dijo al conectar o en su solicitud
    if (!d) Object.keys(l).forEach(function(k) { if (l[k].nomA && l[k].nomA[id]) d = l[k].nomA[id]; }); // el que trajo quien lo agregó
    d = String(d || '').trim();
    return NX_RE.test(d.toLowerCase()) ? '' : d;
  }
  _esDeOtro(nx, d) {
    var id = _nid(nx), k = function(s) { return String(s || '').normalize('NFKD').replace(/[\u0300-\u036f\s~]/g, '').toLowerCase(); }, q = k(d);
    return /nexbeat|nexo/.test(q) || _getBLEContacts().some(function(c) { return _nid(c.nexoId || c.deviceUUID) !== id && k(c.name) === q; });
  }
  // Cómo se llama quien manda el sobre (lo dice él, por su canal cifrado). Al saberse, cambia también en lo ya pintado
  _apuntaNombre(g, nx, env) {
    if (typeof env.u !== 'string') return;
    var suyo = corta(env.u.replace(/[\u0000-\u001f<>@]/g, '').trim(), 40);
    if (!suyo || (g.nom && g.nom[nx] === suyo)) return;
    (g.nom = g.nom || {})[nx] = suyo;
    if (this.ble && typeof this.ble._notePeerName === 'function') this.ble._notePeerName(nx, suyo); // a un contacto que entró sin nombre (con la tarjeta de un miembro)
    if (typeof this._nombreLlego === 'function') this._nombreLlego(nx);
    this._repintaNombre(nx);
  }
  _repintaNombre(nx) {
    if (typeof document === 'undefined') return;
    var n = this.memberName(nx);
    document.querySelectorAll('.msg-group-from[data-nx="' + nx + '"]').forEach(function(e) {
      var s = e.querySelector('.msg-group-sender'), a = e.querySelector('.msg-group-av'); if (s) s.textContent = n;
      if (a && a.querySelector('.nx-silueta')) { var b = personAvatar(nx, n, 22); b.classList.add('msg-group-av'); a.replaceWith(b); } // ya tiene nombre
    });
  }
}

// 22-11 (COLA 4b): la administración (estado firmado) se mezcla aquí; sin ella (pruebas de groups.js suelto) todo sigue como antes
if (typeof groupAdminMethods !== 'undefined') Object.assign(Groups.prototype, groupAdminMethods);
if (typeof groupSobreMethods !== 'undefined') Object.assign(Groups.prototype, groupSobreMethods);
if (typeof groupClavesMethods !== 'undefined') Object.assign(Groups.prototype, groupClavesMethods); // F-84
if (typeof groupTarjetasMethods !== 'undefined') Object.assign(Groups.prototype, groupTarjetasMethods);
if (typeof groupNombresMethods !== 'undefined') Object.assign(Groups.prototype, groupNombresMethods); // F-221
if (typeof groupRecienMethods !== 'undefined') Object.assign(Groups.prototype, groupRecienMethods); // F-220

export function createGroups(ble) { return new Groups(ble); }
