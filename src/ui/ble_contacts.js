/**
 * NEXO — Contactos y no leídos (métodos de BLEInterface sacados de ble_interface.js en la ronda 2752, sin cambios):
 * contadores de no leídos, último mensaje de cada chat, contactos compartidos, quitar y consultar contactos.
 */
import { internoRecibido } from '../core/interno.js'; import { sinOcultos, quitarOculto } from './chats_ocultos.js'; // D-11
import { borraLoSuyo, noteRemoved } from './eliminados.js'; import { avisaFuera } from './sin_mi.js'; import { isBlocked } from './bloqueo.js'; import { olvidaTope } from './tope_chat.js'; import { vaultUneMensajes } from '../vault/vault_quita.js'; import { olvidaPins } from './chat_pin.js'; import { ratchetForget } from '../vault/e2e_ratchet.js'; // F-90
import { _cut, _getBLEContacts, _getContactByUUID, _messagePreview, _normId, _removeBLEContact, _safeDispatchEvent, _saveBLEContacts, _showToast, _vaultLoadMessages } from './ble_helpers.js';
import { t } from './i18n.js'; import { esNotas, notasAnota } from './notas.js';
import { colaDeBorrado, cortaEnvio } from './ble_borrado.js';


// 3183: el último mensaje que el usuario VE en un chat (sin copias ocultas ni acciones/diagnósticos, que no tienen vista previa)
function _lastVisible(msgs) {
  return (msgs || []).reduce(function(m, x) {
    if (!x || x.hidden || internoRecibido(x) || _messagePreview(x.content || x.text, x.attachmentType) === null) return m;
    return (x.timestamp || 0) > ((m && m.timestamp) || 0) ? x : m;
  }, null);
}

export const BLE_CONTACT_METHODS = {
  getBLEContacts() { return _getBLEContacts(); },
  // F-84: la fila de un miembro de un grupo mío que NO es contacto (group_claves.js), o null. No está en la libreta
  miembroDe(nexoId) { return this.groups && typeof this.groups.miembroDe === 'function' ? this.groups.miembroDe(nexoId) : null; },

  bumpUnread(nexoId) {
    var nx = _normId(nexoId);
    if (this.groups && this.groups.isGroup(nx)) { var gn = this.groups.bumpUnread(nx); this.renderContactsList(); _safeDispatchEvent('nexo:unread', { nexoId: nx, count: gn }); return gn; } // ronda 2758
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) return 0;
    c.unreadCount = (c.unreadCount || 0) + 1;
    c.lastSeen = Date.now();
    _saveBLEContacts(contacts);
    this.renderContactsList();
    _safeDispatchEvent('nexo:unread', { nexoId: nx, count: c.unreadCount });
    return c.unreadCount;
  },

  clearUnread(nexoId) {
    var nx = _normId(nexoId);
    if (this.groups && this.groups.isGroup(nx)) { this.groups.clearUnread(nx); this.renderContactsList(); _safeDispatchEvent('nexo:unread', { nexoId: nx, count: 0 }); return; }
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (c && c.unreadCount) { c.unreadCount = 0; _saveBLEContacts(contacts); this.renderContactsList(); }
    _safeDispatchEvent('nexo:unread', { nexoId: nx, count: 0 });
  },

  // F-223: cuántos quedan sin verse en el chat abierto
  ponSinLeer(nexoId, n) {
    var nx = _normId(nexoId), cambia = false;
    if (this.groups && this.groups.isGroup(nx)) cambia = this.groups.ponSinLeer(nx, n);
    else {
      var contacts = _getBLEContacts(), c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
      if (c && (c.unreadCount || 0) !== n) { c.unreadCount = n; _saveBLEContacts(contacts); cambia = true; }
    }
    if (cambia) { this.renderContactsList(); if (n > 0) _safeDispatchEvent('nexo:unread', { nexoId: nx, count: n }); }
    return cambia;
  },

  unreadSummary() {
    return sinOcultos(_getBLEContacts().map(function(c) {
      return { chatId: _normId(c.nexoId || c.deviceUUID), name: c.name || '', count: c.unreadCount || 0 };
    }).filter(function(x) { return x.chatId; }).concat(this.groups ? this.groups.all().map(function(g) { return { chatId: g.id, name: g.name, count: g.unreadCount || 0 }; }) : []), function(x) { return x.chatId; });
  },

  // 3183 (dueño 17-11: «el vivo siempre está arriba, lo ocupe o no; nunca baja»): (1) una hora del FUTURO (reloj del otro
  // adelantado) se acota a ahora: si no, el contacto quedaba arriba hasta que llegara esa hora (y con «Ahora» de etiqueta).
  // (2) msgId = lo que llega de otro teléfono: si ese mensaje YA estaba en el chat cuenta su hora de entonces, no la de ahora.
  // El vivo, con la app dormida, no se entera de la confirmación y REENVÍA lo ya entregado al reconectar (o un desatasco
  // reenvía lo último); tras reiniciarse este teléfono ya no recuerda ese id y cada reenvío lo subía arriba sin mensaje nuevo.
  // Una copia OCULTA (acción, foto, estado…) tampoco sube a nadie: solo lo que el usuario ve.
  noteContactMessage(nexoId, preview, ts, msgId) {
    var nx = _normId(nexoId);
    if (!nx) return;
    var now = Date.now(), t0 = Math.min(ts || now, now), self = this;
    if (this.groups && this.groups.isGroup(nx)) { this.groups.noteMessage(nx, preview ? 'Tú: ' + preview : '', t0); this.renderContactsList(); return; } // propios en un grupo
    if (esNotas(nx)) { notasAnota(preview, t0); return; } // D-2
    if (!msgId) { this._noteContactAt(nx, preview, t0); return; }
    _vaultLoadMessages(nx).then(function(list) {
      var m = (list || []).find(function(x) { return (x.msgId || x.messageId) === msgId; });
      if (m && m.hidden) return;
      self._noteContactAt(nx, preview, (m && m.timestamp > 0 && m.timestamp < t0) ? m.timestamp : t0);
    }, function() { self._noteContactAt(nx, preview, t0); });
  },

  _noteContactAt(nx, preview, t) {
    var contacts = _getBLEContacts();
    var c = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c) return;
    // #dueño 08-11 (orden de la lista): con un mensaje (entrante o saliente) el contacto YA NO es «nuevo sin ver» → deja de
    // flotar arriba y se ordena por el más reciente como todos. El «nuevo arriba» queda solo para un contacto recién agregado
    // (de una tarjeta/grupo) con el que todavía NO cruzaste ningún mensaje. Antes solo se limpiaba al ABRIR el chat, así que un
    // contacto que te escribía pero cuyo chat no abriste se quedaba clavado arriba aunque su último mensaje fuera viejo.
    var cleared = !!c.isNewShared; if (cleared) c.isNewShared = false;
    // 3010: >= (no >): el mismo mensaje anotado dos veces (ble_messages y main.js) no vuelve a guardar ni redibujar
    if ((c.lastMessageAt || 0) >= t) { if (cleared) { _saveBLEContacts(contacts); this.renderContactsList(); } return; }
    c.lastMessageAt = t;
    if (preview) c.lastMessage = preview;
    _saveBLEContacts(contacts);
    this.renderContactsList();
  },

  // opts.quiet (ronda 2758, miembros de un grupo): sin resaltarlos como "nuevo contacto"
  addSharedContacts(list, sharedBy, opts) {
    var self = this;
    var res = { added: [], existing: [], blocked: [] }, keyFilled = false, bundles = [], addedIds = [];
    var me = _normId(self.localNexoId);
    var contacts = _getBLEContacts(), por = _normId(sharedBy); // por: quién manda la tarjeta (null = no viene de otra persona)
    var gs = por && self.groups && typeof self.groups.tarjetaVale === 'function' ? self.groups : null; // group_claves.js
    (Array.isArray(list) ? list.slice(0, 500) : []).forEach(function(c) { // 2805: tope anti-DoS (lista enorme de un contacto)
      var id = String((c && c.nexoId) || '').trim();
      if (!/^NX[0-9A-Z]{8}$/i.test(id)) return;
      var nx = _normId(id);
      if (nx === me) return;
      var name = _cut(String((c && c.name) || '').replace(/[<>]/g, '').trim(), 40) || id.toUpperCase();
      var cur = contacts.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
      // F-104: a quien bloqueé no lo mete en la libreta otra persona, ni con un grupo (su clave: group_claves.js _tarjetasBloq) ni con una tarjeta
      if (por && !cur && isBlocked(nx)) { res.blocked.push({ nexoId: nx, name: name }); return; }
      // Miembro de un grupo mío que no es contacto: su clave ya la tiene el grupo; por una tarjeta del grupo ni cambia ni vuelve a la libreta
      var mb = gs && !cur ? self.miembroDe(nx) : null;
      if (mb) {
        if (opts && opts.quiet) return;
        if (c.publicKey && c.publicKey !== mb.publicKey) c = { nexoId: id, name: c.name, publicKey: mb.publicKey, nt: mb.nt, ss: mb.ss };
      } else if (gs && c.publicKey && !(cur && cur.publicKey) && !gs.tarjetaVale(nx, c.publicKey, por)) {
        console.warn('[BLEInterface] ' + nx + ': la clave de esa tarjeta no es con la que firma en el grupo: no se toma'); // i18n-ok: registro
        if (!cur && opts && opts.quiet) return; // (sin fila en la libreta: su clave se le sigue pidiendo al grupo, group_claves.js)
        c = { nexoId: id, name: c.name };
      }
      if (cur) {
        // H3 (07-11): una clave que llega «de oídas» (tarjeta compartida o cartas de un grupo, sharedBy≠null) entra SIN
        // VERIFICAR: se usa igual (no rompe «compartir contacto»), pero queda marcada pkHearsay para avisar en el banner y
        // empujar a comparar el número de seguridad. Se confirma sola cuando el propio contacto conecta directo (_noteSenderKey).
        if (!cur.publicKey && c && typeof c.publicKey === 'string' && /^[A-Za-z0-9+/=]{80,100}$/.test(c.publicKey) && c.publicKey !== cur.rejectedKey) { // S-7: la que la persona rechazó no vuelve en una tarjeta
          cur.publicKey = c.publicKey; if (_normId(sharedBy)) cur.pkHearsay = 1; keyFilled = true; }
        // Auditoría 23-11 (G-K1): llega OTRA clave «de oídas» distinta de la «de oídas» que ya tenía: una de las dos es falsa (alguien la
        // plantó en una tarjeta o un grupo). No se cambia ninguna; se marca el conflicto y los estados de grupo firmados por él no se
        // aceptan con esa clave hasta comparar el número de seguridad o conectar directo.
        else if (cur.pkHearsay && c && typeof c.publicKey === 'string' && /^[A-Za-z0-9+/=]{80,100}$/.test(c.publicKey) && c.publicKey !== cur.publicKey && !cur.pkConflict) {
          cur.pkConflict = 1; keyFilled = true;
          console.warn('[BLEInterface] ' + nx + ': otra clave «de oídas» distinta de la guardada (conflicto: hay que verificar)');
        }
        if (c && c.b2) bundles.push([nx, c.b2]);
        res.existing.push(cur.name || name);
        return;
      }
      var pk = (c && typeof c.publicKey === 'string' && /^[A-Za-z0-9+/=]{80,100}$/.test(c.publicKey)) ? c.publicKey : '';
      contacts.push({
        nexoId: nx, deviceUUID: nx, name: name, deviceId: null, addedAt: Date.now(), lastSeen: 0,
        online: false, unreadCount: 0, lastMessage: '', isNewShared: !(opts && opts.quiet), sharedBy: _normId(sharedBy) || null,
        publicKey: pk, ss: pk && c.ss ? 1 : undefined, // v6.11.1: así el primer mensaje ya puede ir sellado
        nt: pk && c.nt ? 1 : undefined, // v6.13.0: y por internet
        suyo: !_normId(sharedBy) && c.name ? name : undefined, nomT: _normId(sharedBy) && opts && opts.quiet && c.name ? name : undefined, // F-221: lo dijo él (su solicitud) · lo trajo un miembro del grupo
        s9: pk && _normId(sharedBy) ? undefined : 1, // 23-12: agregado por internet (solicitud, invitación, «te escribió») o en una tarjeta sin clave: el chat dice que falta verificarlo (near_proof.js); no frena nada
        pkHearsay: (pk && _normId(sharedBy)) ? 1 : undefined // H3 (07-11): clave «de oídas» (tarjeta/grupo) → sin verificar hasta contacto directo o número de seguridad
      });
      if (pk && c.b2) bundles.push([nx, c.b2]);
      res.added.push(name); addedIds.push(nx);
      self._markPeerLost(nx);
    });
    if (keyFilled && !res.added.length) _saveBLEContacts(contacts);
    if (res.added.length) {
      _saveBLEContacts(contacts);
      addedIds.forEach(function(nx) { _safeDispatchEvent('nexo:ble:contactAdded', { nexoId: nx }); }); // 3129: foto y datos de nuevo
      self.renderContactsList();
      self._startPresenceSearch(120000);
      console.log('[BLEInterface] Contactos compartidos agregados:', res.added.join(', '));
    }
    // Paquetes de claves del protocolo 2 que trae la tarjeta (solo si son de la clave del contacto)
    bundles.forEach(function(x) { self._notePeerBundle(x[0], x[1]); });
    return res;
  },

  _backfillLastMessageAt() {
    var self = this;
    var all = _getBLEContacts();
    // #dueño 08-11 (hueco del 2955): un contacto que YA tiene mensajes pero quedó marcado isNewShared de una build vieja
    // (donde el flag solo se limpiaba al ABRIR el chat, y este chat nunca se abrió) seguía FLOTANDO arriba con su mensaje
    // viejo (vivo Y03 06:44 por encima de Galaxy «Ahora»). Al arrancar, cualquier contacto con lastMessageAt deja de ser
    // «nuevo sin ver» → se limpia el flag persistido (el orden y el resalte quedan bien). El «nuevo arriba» queda solo
    // para uno SIN ningún mensaje. (El sort además ya lo ignora en vivo, pero acá lo dejamos limpio en disco.)
    var staleCleared = 0, now = Date.now();
    all.forEach(function(c) { if (c.isNewShared && c.lastMessageAt) { c.isNewShared = false; staleCleared++; } });
    // 3183: una hora guardada del FUTURO lo dejaba arriba (y nada nuevo la superaba) hasta que llegara: se acota a ahora
    all.forEach(function(c) { if (c.lastMessageAt > now + 60000) { c.lastMessageAt = now; staleCleared++; } });
    if (staleCleared) { _saveBLEContacts(all); self.renderContactsList(); }
    var contacts = all.filter(function(c) { return !c.lastMessageAt && (c.nexoId || c.deviceUUID); });
    if (!contacts.length) return;
    Promise.all(contacts.map(function(c) {
      var nx = _normId(c.nexoId || c.deviceUUID);
      return _vaultLoadMessages(nx).then(function(msgs) {
        var last = _lastVisible(msgs); // 3183: el último que se VE (una copia oculta pendiente no cuenta)
        if (last) self.noteContactMessage(nx, _messagePreview(last.content || last.text, last.attachmentType), last.timestamp);
      }).catch(function() {});
    }));
  },

  // o.unido: se unió a su NEXO ID nuevo (reinstaló): Fénix no purga lo que le guardo (lo necesita para recuperar su cuenta)
  removeContact(deviceUUID, why, o) {
    try {
      try { if (typeof window.vaultNoteRemoveWhy === 'function') window.vaultNoteRemoveWhy(why || 'el usuario lo borró'); } catch (e0) {}
      // F-84: si seguimos en un grupo, su clave pasa al grupo (reinstalado y unido a su ID nuevo: no, ese ya no existe)
      var gsK = this.groups, sigue = false, fuera = _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === _normId(deviceUUID); });
      try { if (gsK && typeof gsK.conservaClave === 'function' && !(o && o.unido)) sigue = gsK.conservaClave(_getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === _normId(deviceUUID); })); } catch (eK) {}
      var devF = null; try { devF = this._resolveDeviceIdForNexoId(_normId(deviceUUID)); } catch (eD) {}
      _removeBLEContact(deviceUUID);
      quitarOculto(deviceUUID, o && o.unido); // D-11
      // S7b · P-22: borrar un contacto purga su papel en Fénix (su trozo si yo lo guardaba; si era mi guardián, la llave rota ya)
      try { if (this.fenix && typeof this.fenix.onContactRemoved === 'function') this.fenix.onContactRemoved(deviceUUID, { unido: !!(o && o.unido) }).catch(function(eF) { console.warn('[FENIX] Al borrar el contacto: ' + ((eF && eF.message) || eF)); }); } catch (eF0) {}
      // 12-12 (revisora, raíz del «no se ven»): su dirección deja de constar como suya; si no, al volver se le trataba como contacto
      // y no se preguntaba quién es (el enlace caía sin identificarlo y no salía en «Agregar»)
      try {
        var gone = _normId(deviceUUID), m2n = this._macToNexoId;
        var n2m = this._nexoIdToMac;
        if (n2m) Array.from(n2m.keys()).forEach(function(k) { if (_normId(k) === gone) n2m.delete(k); });
        if (m2n) Array.from(m2n.keys()).forEach(function(k) { if (_normId(m2n.get(k)) === gone) m2n.delete(k); });
      } catch (eMap) {}
      // Ronda 2764: sus códigos rotativos dejan de reconocerse ya (antes, hasta la siguiente revisión, ~30 s)
      if (this._ridBook) this._ridBook.refresh(_getBLEContacts(), true).catch(function() {});
      // Seguridad 07-12: mi código rotativo con llave nueva (el borrado tenía la vieja y me seguiría reconociendo en el aire)
      if (typeof this._ridRotate === 'function') this._ridRotate(why);
      console.log('[ADD] Contacto eliminado: ' + deviceUUID);
      var finB = colaDeBorrado(this, deviceUUID); // F-78: lo pendiente suyo deja de salir
      // F-90 (dueño 23-12): eliminar borra TODO lo suyo. Unido a su NEXO ID nuevo, no: su chat y sus archivos pasaron al otro
      if (!(o && o.unido)) {
        var pkF = (fuera && fuera.publicKey) || '', bloq = isBlocked(deviceUUID); // a un bloqueado, nada: ni ahora ni al desbloquearlo
        noteRemoved(deviceUUID, pkF, bloq); olvidaPins(deviceUUID); olvidaTope(deviceUUID); avisaFuera(this, deviceUUID, pkF, devF); _safeDispatchEvent('nexo:fenix:apartado', { nexoId: _normId(deviceUUID), name: (fuera && fuera.name) || '' });
        // (en un grupo común, o sin saber aún mis grupos, su sesión sigue haciendo falta)
        if (pkF && !(gsK && (gsK.loaded === false || (typeof gsK._comparte === 'function' && gsK._comparte(_normId(deviceUUID)))))) ratchetForget(deviceUUID, pkF).catch(function() {});
        finB = finB.then(function() { return borraLoSuyo(deviceUUID); });
        var pn = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
        if (pn && typeof pn.clearChatNotification === 'function') Promise.resolve(pn.clearChatNotification({ chatId: _normId(deviceUUID) })).catch(function() {});
      }
      if (this.net && typeof this.net._bgConfig === 'function') Promise.resolve(this.net._bgConfig()).catch(function() {}); // la escucha nativa de internet deja de tener su clave ya
      if (sigue) finB.then(function() { return gsK.claveLista(_normId(deviceUUID)); }); // F-84: lo del grupo, sí
      else if (gsK && typeof gsK.pideClavesPronto === 'function') gsK.pideClavesPronto();
      this.renderContactsList();
      this.renderNewDeviceBar();
    } catch (e) {}
  },

  // 3018 (opción A del dueño 12-11): al reinstalar NEXO el teléfono estrena NEXO ID y clave; para los demás es un contacto
  // NUEVO y el viejo se quedaba en la lista con sus pendientes (y la app lo buscaba sin fin). Al entrar un contacto nuevo con
  // el MISMO nombre que uno que ya está (y que ahora no se alcanza por ningún camino) se pregunta si es el mismo teléfono
  // reinstalado; si sí, el chat viejo y lo pendiente pasan al nuevo (lo pendiente sale cifrado con la clave nueva al enviarse)
  // y el viejo se borra. Nunca se une sin preguntar: dos personas pueden llamarse igual.
  // 3135 (anti-suplantación): un contacto que YA tengo con este mismo nombre y otro NEXO ID (para avisar en una solicitud nueva)
  _twinByName(name, exceptNexoId) {
    var norm = function(x) { return String(x || '').replace(/\s+/g, ' ').trim().toLowerCase(); };
    var n = norm(name), ex = _normId(exceptNexoId || ''), self = this;
    if (!n || n === 'nexo') return null;
    return _getBLEContacts().find(function(c) {
      var o = _normId(c.nexoId || c.deviceUUID);
      if (!o || o === ex || !/^nx[0-9a-z]{8}$/.test(o)) return false;
      if (self.groups && typeof self.groups.isGroup === 'function' && self.groups.isGroup(o)) return false;
      return norm(c.name) === n;
    }) || null;
  },
  _reinstallCandidates(newNexoId) {
    var self = this, nx = _normId(newNexoId);
    var norm = function(s) { return String(s || '').replace(/\s+/g, ' ').trim().toLowerCase(); };
    var all = _getBLEContacts();
    var cur = all.find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; });
    var name = norm(cur && cur.name);
    if (!cur || !name || name === 'nexo' || name === nx) return [];
    var reach = function(o) {
      try {
        if (typeof self._bleReadyFor === 'function' && self._bleReadyFor(o)) return true;
        if (self.lan && typeof self.lan.canReach === 'function' && self.lan.canReach(o)) return true;
        if (self.net && typeof self.net.canReach === 'function' && (typeof self._netLlego === 'function' ? self._netLlego(o) : self.net.canReach(o))) return true;
      } catch (e) {}
      return false;
    };
    return all.filter(function(c) {
      var o = _normId(c.nexoId || c.deviceUUID);
      if (!o || o === nx || !/^nx[0-9a-z]{8}$/.test(o)) return false;
      if (self.groups && typeof self.groups.isGroup === 'function' && self.groups.isGroup(o)) return false;
      return norm(c.name) === name && !reach(o); // si los dos están a la vez, son dos teléfonos distintos
    }).sort(function(a, b) { return (b.lastSeen || b.addedAt || 0) - (a.lastSeen || a.addedAt || 0); });
  },

  _offerReinstallMerge(newNexoId) {
    var self = this, nx = _normId(newNexoId);
    if (!nx) return;
    self._reinstallAsked = self._reinstallAsked || new Set();
    if (self._reinstallAsked.has(nx)) return;
    var cands = self._reinstallCandidates(nx);
    if (!cands.length) return;
    self._reinstallAsked.add(nx);
    var old = cands[0], oldNx = _normId(old.nexoId || old.deviceUUID), name = old.name || '';
    console.log('[ADD] ' + nx + ' se llama igual que ' + oldNx + ' (sin camino ahora): se pregunta si es el mismo teléfono reinstalado');
    // 3135 (dueño 15-11, tras un vídeo de una cuenta de WhatsApp robada pidiendo dinero: «ese tipo de cosas no quiero que puedan pasar
    // con nosotros»): un impostor que se pone el nombre de tu amigo heredaba su chat (y lo que tenías pendiente para él) con un «sí».
    // Ahora la pregunta avisa del impostor y pide una SEGUNDA confirmación («¿lo comprobaste por llamada o en persona?»; si no, queda
    // aparte), y el chat unido queda marcado en rojo «sin verificar» hasta comparar el número de seguridad (e2e_banner.js).
    setTimeout(function() {
      var ok = false;
      try { ok = window.confirm(t('merge_reinstall_q', '«{name}» ya estaba en tus contactos con otro Nexbeat ID. ¿Es su mismo teléfono, reinstalado? Cuidado: un impostor puede ponerse el mismo nombre. Si dices que sí, el chat anterior y lo pendiente pasan a este y el contacto viejo se borra.').replace('{name}', name)); } catch (e) { ok = false; }
      if (ok) { try { ok = window.confirm(t('merge_reinstall_sure', '¿Lo comprobaste con {name} por llamada o en persona? Si no estás seguro, di que no: el contacto nuevo queda aparte y no recibe nada del chat anterior.').replace('{name}', name)); } catch (e) { ok = false; } }
      if (!ok) { console.log('[ADD] ' + nx + ': el usuario dice que NO es el mismo que ' + oldNx + ' (o no lo comprobó)'); return; }
      self._mergeContactInto(oldNx, nx).catch(function(e) { console.warn('[ADD] No se pudo unir ' + oldNx + ' con ' + nx + ': ' + ((e && e.message) || e)); });
    }, 600);
  },

  async _mergeContactInto(oldNexoId, newNexoId) {
    var self = this, oldNx = _normId(oldNexoId), nx = _normId(newNexoId);
    if (!oldNx || !nx || oldNx === nx || !window.vaultSaveMessages) return false;
    var a = (await _vaultLoadMessages(oldNx)) || [], b = (await _vaultLoadMessages(nx)) || [];
    var seen, une = function(ya) { seen = new Set(); return a.concat(ya).filter(function(m) {
      var id = m && (m.msgId || m.messageId || m.id);
      if (!m) return false;
      if (!id) return true;
      if (seen.has(id)) return false;
      seen.add(id); return true;
    }).sort(function(x, y) { return (x.timestamp || 0) - (y.timestamp || 0); }); }, merged = une(b);
    // Lo propio aún no entregado vuelve a «pendiente» y se cortan sus envíos en curso hacia el viejo (iban a una dirección/clave
    // que ya no existe y, al fallar, apuntaban su estado en el chat viejo: el mensaje se quedaba «enviando» para siempre en el
    // nuevo). Lo reenvía la vuelta de pendientes del contacto nuevo, cifrado con su clave.
    var ack = self.ackSystem;
    merged.forEach(function(m) {
      if (!m._own || m.status === 'delivered' || m.status === 'read') return;
      var id = m.msgId || m.messageId || m.id;
      m.status = 'pending';
      if (!id || !ack) return;
      cortaEnvio(ack, id, new Error('interrupted: contacto unido a ' + nx));
    });
    // la cola de «esperando conexión» hacia el viejo (el envío esperaba a que su Bluetooth volviera)
    var gone = new Set(merged.filter(function(m) { return m._own && m.status === 'pending'; }).map(function(m) { return m.msgId || m.messageId || m.id; }));
    if (self._pendingMessageQueue && gone.size) {
      self._pendingMessageQueue.forEach(function(q, dev) {
        if (!Array.isArray(q)) return;
        var keep = q.filter(function(it) { return !(it && gone.has(it.messageId)); });
        if (keep.length !== q.length) { if (keep.length) self._pendingMessageQueue.set(dev, keep); else self._pendingMessageQueue.delete(dev); }
      });
    }
    // primero se guarda el chat unido en el contacto nuevo; solo si se guardó, se vacía el viejo (nada se pierde a medias)
    // (con las listas de ahora: lo que se apuntó mientras se cortaban sus envíos no se pierde)
    a = (await _vaultLoadMessages(oldNx)) || a;
    var saved = await vaultUneMensajes(nx, function(ya) {
      merged = une(ya);
      merged.forEach(function(m) { if (m._own && gone.has(m.msgId || m.messageId || m.id) && m.status !== 'delivered' && m.status !== 'read') m.status = 'pending'; });
      return merged;
    });
    if (saved === false) throw new Error('no se pudo guardar el chat unido');
    await window.vaultSaveMessages(oldNx, []);
    var all = _getBLEContacts(), oc = all.find(function(c) { return _normId(c.nexoId || c.deviceUUID) === oldNx; }), nc = all.find(function(c) { return _normId(c.nexoId || c.deviceUUID) === nx; });
    if (nc) {
      if (oc && oc.pinned && !nc.pinned) nc.pinned = oc.pinned;
      if (oc && oc.latOff) nc.latOff = 1; // D-9: su látigo sigue apagado
      if (oc) nc.unreadCount = (nc.unreadCount || 0) + (oc.unreadCount || 0);
      nc.antes = ((oc && oc.antes) || []).concat(nc.antes || [], oldNx).filter(function(x, i, l) { return l.indexOf(x) === i; }).slice(-10); // F-196: lo contestado en un aviso de su ID viejo
      // 3135: unido por el nombre = SIN VERIFICAR (aviso rojo en el chat) hasta comparar el número de seguridad (setContactVerified)
      if (nc.verified !== nc.publicKey || !nc.publicKey) { nc.mergeUnverified = 1; nc.mergedFrom = oldNx; }
      _saveBLEContacts(all);
    }
    [self._lostPeers, self._pendingWake, self._resendBackoff, self._nexoIdToMac].forEach(function(m) { try { if (m && typeof m.delete === 'function') m.delete(oldNx); } catch (e) {} });
    _safeDispatchEvent('nexo:contacto:unido', { de: oldNx, a: nx }); // D-5: sus mensajes programados pasan al nuevo
    self.removeContact(oldNx, 'unido a su NEXO ID nuevo (teléfono reinstalado)', { unido: nx });
    var last = _lastVisible(merged); // 3183: el último que se VE
    if (last && typeof self.noteContactMessage === 'function') self.noteContactMessage(nx, _messagePreview(last.content || last.text, last.attachmentType), last.timestamp);
    console.log('[ADD] Unido ' + oldNx + ' → ' + nx + ' (mismo teléfono reinstalado): ' + a.length + ' mensaje(s) pasados');
    try { _showToast(t('merge_reinstall_done', 'Listo: el chat anterior pasó a este contacto.'), 'info'); } catch (e) {}
    _safeDispatchEvent('nexo:vault:messagesLoaded', { contactId: nx });
    self.renderContactsList();
    if (typeof self._resendPendingMessages === 'function') (typeof self._avisar === 'function' ? self._avisar(nx, 'contacto_unido') : self._resendPendingMessages(nx));
    return true;
  },

  getContacts() { return _getBLEContacts(); },

  getContactByUUID(deviceUUID) { return _getContactByUUID(deviceUUID); }
};
