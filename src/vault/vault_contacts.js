import { _normId, _nativePlugin, _safeNativeCall, VAULT_CONTACTS_FILE } from './vault_shared.js';
import { _flushPendingWrites, _pendingAttachments, vaultSaveFile } from './vault_messages.js';
import { vaultEarlyReady } from './vault_early_acts.js';
import { arranqueFalla } from '../ui/arranque_red.js'; // F-156
// vault_manager.js — CONTACTOS: la lista, su arranque (initVault), guardado y búsqueda; y volcar todo a disco (vaultFlushAll).
// Reestructuración 15-11: movido TAL CUAL desde vault_manager.js (que lo sigue exportando).
var _vaultContacts = [];
var _vaultInitDone = false;
// 01-12 (Katy arrancó con 0 contactos y no había forma de saber desde cuándo ni por qué): cada contacto que sale de la lista queda
// apuntado (cuándo, por qué y cuántos quedan) dentro del mismo archivo de contactos; el diagnóstico lo muestra. Los últimos 20.
var _removedLog = [], _removeWhy = '', _loadInfo = '';
export function vaultNoteRemoveWhy(w) { _removeWhy = String(w || ''); }
export function vaultRemovedLog() { return { removed: _removedLog.slice(), load: _loadInfo }; }
function _noteRemoved(prev, next) {
  try {
    var keep = Object.create(null); next.forEach(function(c) { keep[_getContactIdentity(c)] = 1; });
    var now = Date.now(), why = _removeWhy || 'sin motivo apuntado';
    prev.forEach(function(c) { var id = _getContactIdentity(c); if (id && !keep[id]) _removedLog.push({ nx: id, at: now, why: why, quedan: next.length }); });
    if (_removedLog.length > 20) _removedLog = _removedLog.slice(-20);
  } catch (e) {}
  _removeWhy = '';
}
function _getContactIdentity(contact) {
  if (!contact) return '';
  /*
   * La identidad principal de NEXO es el NEXO ID.
   *
   * NO usamos:
   * - nombre
   * - deviceId
   * - MAC
   */
  return _normId(
    contact.nexoId ||
    contact.deviceUUID
  );
}
function _dedupeContacts(contacts) {
  if (!Array.isArray(contacts)) return [];
  var result = [];
  var seen = Object.create(null);
  contacts.forEach(function(contact) {
    if (!contact || typeof contact !== 'object') {
      return;
    }
    var identity = _getContactIdentity(contact);
    /*
     * Un registro sin identidad válida no puede ser
     * considerado un contacto NEXO.
     */
    if (!identity) {
      return;
    }
    /*
     * Primera aparición: conservarla.
     */
    if (!seen[identity]) {
      seen[identity] = result.length;
      contact.nexoId = identity;
      contact.deviceUUID = identity;
      result.push(contact);
      return;
    }
    /*
     * Ya existe el mismo NEXO ID.
     *
     * Fusionamos información para no perder:
     * - nombre
     * - última conexión
     * - mensajes
     * - estado
     * - dirección BLE actual
     */
    var existingIndex = seen[identity];
    var existing = result[existingIndex];
    if ((contact.lastSeen || 0) > (existing.lastSeen || 0)) {
      existing.lastSeen = contact.lastSeen;
      existing.online = contact.online;
      existing.deviceId = contact.deviceId || existing.deviceId;
    }
    if (contact.name && !existing.name) {
      existing.name = contact.name;
    }
    if (contact.displayName && !existing.displayName) {
      existing.displayName = contact.displayName;
    }
    if (contact.deviceName && !existing.deviceName) {
      existing.deviceName = contact.deviceName;
    }
    if (contact.publicKey && !existing.publicKey) {
      existing.publicKey = contact.publicKey;
    }
    if ((contact.unreadCount || 0) > (existing.unreadCount || 0)) {
      existing.unreadCount = contact.unreadCount;
    }
    if ((contact.lastMessageAt || 0) > (existing.lastMessageAt || 0)) {
      existing.lastMessageAt = contact.lastMessageAt;
      if (contact.lastMessage) existing.lastMessage = contact.lastMessage;
    } else if (contact.lastMessage && !existing.lastMessage) {
      existing.lastMessage = contact.lastMessage;
    }
  });
  return result;
}
function _generateColor(str) {
  var colors = ['#FF6B6B','#4ECDC4','#45B7D1','#96CEB4','#FFEAA7','#DDA0DD','#98D8C8','#F7DC6F','#BB8FCE','#85C1E9'];
  var hash = 0;
  for (var i = 0; i < (str || '').length; i++) hash = ((hash << 5) - hash) + str.charCodeAt(i);
  return colors[Math.abs(hash) % colors.length];
}
// F-3: se pide al arrancar y otra vez al montar la app; mientras se lee, las dos esperan a la misma lectura
var _vaultInitP = null;
export function initVault() {
  if (_vaultInitDone) return Promise.resolve();
  return _vaultInitP || (_vaultInitP = _initVault().finally(function() { _vaultInitP = null; }));
}
// F-156 (dueño 24-12): si el teléfono da ERROR al leer los contactos (Keystore o disco, un momento), antes se seguía y la app abría con la lista
// vacía, como si se hubieran perdido. Se reintenta a 1 s y a 2 s; si tampoco, se dice (arranque_red.js) y se sigue intentando: en cuanto lee, abre.
// Mientras tanto no se guarda nada (_contactosLeidos). Con la clave del cifrado perdida no se espera: eso lo elige la persona (app_lock.js).
async function _leeLibreta(plugin) {
  if (typeof plugin.loadFromFile !== 'function') throw new Error('Metodo loadFromFile no disponible');
  for (var i = 1; ; i++) {
    try { var r = await _safeNativeCall(plugin, 'loadFromFile', { filename: VAULT_CONTACTS_FILE }); if (i > 1) console.log('[VaultManager] Contactos leídos al intento ' + i); return r; } // i18n-ok: registro
    catch (e) {
      console.warn('[VaultManager] No se pudieron leer los contactos (intento ' + i + '): ' + ((e && e.message) || e)); // i18n-ok: registro
      var st = await Promise.race([_safeNativeCall(plugin, 'atRestStatus', {}).catch(function() { return null; }), new Promise(function(f) { setTimeout(f, 1000); })]);
      if (st && st.perdida) throw e;
      if (i === 3) arranqueFalla('leer los contactos', e); // i18n-ok: registro
      await new Promise(function(f) { setTimeout(f, i === 1 ? 1000 : i === 2 ? 2000 : 3000); });
    }
  }
}
async function _initVault() {
  var plugin = _nativePlugin();
  if (!plugin) {
    _vaultContacts = [];
    _vaultLoadFailed = true; // 01-12: sin plugin no se leyó nada: no pisar el archivo real con una lista vacía
    _loadInfo = 'sin plugin nativo al arrancar';
    _vaultInitDone = true;
    return;
  }
  try {
    var result = await _leeLibreta(plugin);

    if (result && result.exists && result.content) {
      var data = JSON.parse(result.content);
      var loadedContacts =
        Array.isArray(data.contacts)
          ? data.contacts
          : [];
      /*
       * Limpieza automática de duplicados existentes.
       */
      if (Array.isArray(data.removed)) _removedLog = data.removed.slice(-20);
      var cleanedContacts =
        _dedupeContacts(loadedContacts);
      _vaultContacts = cleanedContacts;
      // EDC cambio 7: lo que hay en el archivo (si se limpió algo, no coincide y se guarda)
      _savedKey = cleanedContacts.length === loadedContacts.length ? _contactsKey() : null;
      /*
       * Si encontramos duplicados, guardamos inmediatamente
       * la versión limpia.
       */
      if (cleanedContacts.length !== loadedContacts.length) {
        _persistContacts();
      }
    } else {
      _vaultContacts = [];
    }
    _loadInfo = result && result.exists ? (_vaultContacts.length + ' contacto(s) en el archivo') : 'no había archivo de contactos';
    // 01-12 (Katy y Austin, los dos HONOR, arrancaron con 0 contactos y la identidad intacta): si la lista sale VACÍA y lo último
    // apuntado no es «el usuario borró el último», se recupera la copia (última lista no vacía guardada aparte).
    if (!_vaultContacts.length) {
      var last = _removedLog.length ? _removedLog[_removedLog.length - 1] : null;
      if (!(last && last.quedan === 0)) {
        try {
          var bk = await _safeNativeCall(plugin, 'loadFromFile', { filename: VAULT_CONTACTS_COPY });
          var bl = bk && bk.exists && bk.content ? JSON.parse(bk.content) : null;
          var bc = bl && Array.isArray(bl.contacts) ? _dedupeContacts(bl.contacts) : [];
          if (bc.length) {
            _vaultContacts = bc; _savedKey = null;
            _loadInfo += '; VACÍA: recuperados ' + bc.length + ' de la copia del ' + (function(d) { function z(x) { return ('0' + x).slice(-2); } return z(d.getDate()) + '-' + z(d.getMonth() + 1) + ' ' + z(d.getHours()) + ':' + z(d.getMinutes()); })(new Date(bl.savedAt || 0)) + ' (hora local)';
            console.warn('[VaultManager] La lista de contactos salió vacía al arrancar: recuperados ' + bc.length + ' de la copia');
            _persistContacts();
          }
        } catch (e2) {}
      }
    }
  } catch (e) {
    _loadInfo = 'no se pudo leer el archivo de contactos';
    console.error('[VaultManager] initVault:', e);
    _vaultContacts = [];
    _vaultLoadFailed = true; // auditoría #7: no pisar el archivo real mientras no se haya podido leer
  }
  _contactosLeidos = true;
  // 3175: las acciones que esperan a su mensaje (lápidas de «eliminar para todos»), listas antes de que llegue nada
  try { await vaultEarlyReady(); } catch (e) {}
  _vaultInitDone = true;
}
var _persistContactsTimer = null;
var _vaultLoadFailed = false;
// S-28 (22-12): hasta haber leído el archivo, la lista en memoria está vacía y NO es la del usuario: al ocultar o cerrar la app recién abierta
// (o al recargarse tras «Ya tengo cuenta») se guardaba esa lista vacía encima de sus contactos
var _contactosLeidos = false;
/** ¿La libreta en memoria es la del usuario? 1 sí · 0 aún se está leyendo · -1 no se pudo leer (F-84c: sin ella, un contacto pasa por desconocido) */
export function vaultContactosLeidos() { return _vaultLoadFailed ? -1 : _contactosLeidos ? 1 : 0; }
 // auditoría #7: si la carga de contactos FALLÓ (plugin/JSON), no sobrescribir el archivo real con []
function _persistContacts() {
  if (_persistContactsTimer) return;
  _persistContactsTimer = setTimeout(function() { _persistContactsTimer = null; _persistContactsNow(); }, 300);
}
var VAULT_CONTACTS_COPY = 'nexo_vault_contacts_copia.json', _copyAt = 0, _copyN = -1;
// EDC cambio 7 (07-12): guardar solo si algo cambió. Cada aviso de un contacto pedía guardar la libreta ENTERA aunque fuera igual (con
// 5000 contactos, varios MB por el puente nativo). Se compara con lo último escrito con éxito (sin la hora). Prueba: listapartes.js.
var _savedKey = null;
function _contactsKey() { return JSON.stringify({ contacts: _vaultContacts || [], removed: _removedLog }); }
function _persistContactsNow() {
  var plugin = _nativePlugin();
  if (!plugin) return Promise.resolve();
  // Auditoría #7: si initVault no pudo LEER los contactos (error del plugin o JSON dañado), la lista en memoria no es
  // de fiar: no se sobrescribe el archivo (así no se pisan los contactos reales con una lista vacía/parcial).
  if (_vaultLoadFailed) { console.warn('[VaultManager] contactos no se guardan: la carga inicial había fallado (archivo conservado)'); return Promise.resolve(); }
  if (!_contactosLeidos) return Promise.resolve();
  var key = _contactsKey();
  if (key === _savedKey) return Promise.resolve();
  // 01-12: copia aparte de la última lista NO vacía (como mucho 1 por minuto, o ya si cambió cuántos hay); ver initVault
  var n = (_vaultContacts || []).length, now = Date.now();
  if (n && (n !== _copyN || now - _copyAt > 60000)) {
    _copyAt = now; _copyN = n;
    _safeNativeCall(plugin, 'saveToFile', { filename: VAULT_CONTACTS_COPY, content: JSON.stringify({ contacts: _vaultContacts, savedAt: now }) }).catch(function() {});
  }
  return _safeNativeCall(plugin, 'saveToFile', {
    filename: VAULT_CONTACTS_FILE,
    content: JSON.stringify({ contacts: _vaultContacts, savedAt: Date.now(), removed: _removedLog })
  }).then(function(r) { _savedKey = key; return r; }).catch(function(e) { console.warn('[VaultManager] fallo al guardar contactos (R2): ' + ((e && e.message) || e)); }); // R2: no tragar el error en silencio
}
export function vaultLoadContacts() { return _vaultContacts || []; }
export function vaultSaveContacts(contacts) {
  try {
    /*
     * Segunda barrera contra duplicados.
     */
    var prev = _vaultContacts || [];
    _vaultContacts = _dedupeContacts(
      Array.isArray(contacts)
        ? contacts
        : []
    );
    _noteRemoved(prev, _vaultContacts);
    _persistContacts();
    return true;
  } catch (e) {
    console.error('[VaultManager] saveContacts:', e);
    return false;
  }
}
export function vaultSaveContact(contact) {
  try {
    if (!contact || typeof contact !== 'object') {
      return false;
    }

    var contacts = _vaultContacts || [];
    var identity = _getContactIdentity(contact);

    if (!identity) {
      console.warn(
        '[VaultManager] Contacto rechazado: sin NEXO ID'
      );
      return false;
    }

    var now = Date.now();

    var normalized = {
      nexoId: identity,
      deviceUUID: identity,

      displayName:
        contact.displayName ||
        contact.name ||
        contact.deviceName ||
        'Desconocido',

      avatarColor:
        contact.avatarColor ||
        _generateColor(identity),

      deviceName:
        contact.deviceName ||
        contact.displayName ||
        '',

      createdAt:
        contact.createdAt ||
        now,

      lastSeen: now,

      isGuardian:
        !!contact.isGuardian,

      trustScore:
        contact.trustScore || 0,

      verifiedInPerson:
        !!contact.verifiedInPerson,

      messageFrequency:
        contact.messageFrequency || 0,

      proximityScore:
        contact.proximityScore || 0,

      publicKey:
        contact.publicKey || '',
      /*
       * Dirección BLE actual.
       * NO se utiliza para identificar al contacto.
       */
      deviceId:
        contact.deviceId ||
        contact.deviceUUID ||
        null
    };
    /*
     * Buscar únicamente por identidad NEXO.
     */
    var idx = contacts.findIndex(function(c) {
      return _getContactIdentity(c) === identity;
    });
    if (idx >= 0) {
      var existing = contacts[idx];
      /*
       * Actualizamos el registro existente.
       * Nunca agregamos una segunda entrada.
       */
      contacts[idx] = Object.assign(
        {},
        existing,
        normalized,
        {
          createdAt:
            existing.createdAt ||
            normalized.createdAt
        }
      );
    } else {
      contacts.push(normalized);
    }
    /*
     * Última barrera:
     * incluso si contacts ya contenía duplicados,
     * no permitimos que sobrevivan.
     */
    _vaultContacts = _dedupeContacts(contacts);
    _persistContacts();
    return true;
  } catch (e) {
    console.error(
      '[VaultManager] saveContact:',
      e
    );
    return false;
  }
}
export function vaultFindContactByNexoId(nexoId) {
  if (!nexoId) return null;
  return _vaultContacts.find(function(c) { return _normId(c.nexoId) === _normId(nexoId); }) || null;
}
export function vaultUpdateContactLastSeen(nexoId) {
  var c = vaultFindContactByNexoId(nexoId);
  if (c) { c.lastSeen = Date.now(); vaultSaveContact(c); }
}
export function vaultGetOrCreateContact(nexoId, deviceName) {
  var identity = _normId(nexoId);
  if (!identity) {
    return null;
  }
  var c = vaultFindContactByNexoId(identity);
  if (!c) {
    c = {
      nexoId: identity,
      deviceUUID: identity,

      displayName:
        deviceName ||
        identity.substring(0, 8),

      deviceName:
        deviceName || '',

      deviceId: null
    };
    vaultSaveContact(c);
    return vaultFindContactByNexoId(identity) || c;
  } else if (
    deviceName &&
    !c.deviceName
  ) {
    c.deviceName = deviceName;
    vaultSaveContact(c);
  }
  return c;
}
// Ronda 2759 (pasar la cuenta): todo lo pendiente a disco antes de empaquetarlo
export function vaultFlushAll() {
  // Auditoría #8b: volcar TAMBIÉN el temporizador de contactos (antes solo mensajes + adjuntos), si no un contacto
  // guardado en los últimos 300 ms no entraba en la cuenta al pasarla.
  if (_persistContactsTimer) { clearTimeout(_persistContactsTimer); _persistContactsTimer = null; }
  return Promise.all([_persistContactsNow(), _flushPendingWrites()]).then(function() { return Promise.all(Object.keys(_pendingAttachments).map(function(f) { return vaultSaveFile(f, _pendingAttachments[f]); })); });
}
if (typeof document !== 'undefined') {
  // R3 (auditoría 03-11): al pasar a 2.º plano hay que volcar TAMBIÉN los adjuntos pendientes (`_pendingAttachments`),
  // no solo los mensajes. Antes se llamaba a `_flushPendingWrites` (solo mensajes) → si el proceso moría ahí, un mensaje
  // podía quedar apuntando a un adjunto que nunca se escribió. `vaultFlushAll` vuelca mensajes + adjuntos + contactos.
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') vaultFlushAll(); });
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('pagehide', function() { vaultFlushAll(); });
}

// Para las otras piezas de vault_manager.js
export { _vaultContacts, _getContactIdentity };
