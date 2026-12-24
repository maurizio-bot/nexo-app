/**
 * D-2 (dueño 22-12): NOTAS PARA TI, el chat contigo mismo. Su id es mi propio NEXO ID. Todo queda en este teléfono: mandar algo aquí es
 * guardarlo (ble_send.sendChatMessage y ble_blobs.sendFile contestan «hecho» sin tocar ningún camino) y las acciones ocultas (editar,
 * borrar, fijar) se aplican sin mandarse. Lo que llegue de fuera diciendo ser mío se descarta (ble_receive, _deNoContacto, main_chats y, al guardar, vaultAppendMessage).
 * Entra en el respaldo Fénix con los demás chats (fenix._msgTick). Se abre desde Perfil y, cuando ya hay notas, desde su fila en la lista.
 */
import { t } from './i18n.js';
import { _getCurrentContactId, _myNexoId, _normId, _vista } from './chat_format.js';
import { vaultLoadRecent, vaultLoadMessages, vaultSaveMessages } from '../vault/vault_manager.js';
import { pendIsBad } from '../vault/vault_msgs_pend.js';
import { alLeerLista, notasMarca, ponNotasMarca } from './contacts_listview.js';

var ICONO = '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8M8 17h5"/></svg>'; // SVG fijo
export var NOTAS_ICONO = ICONO;
var _ult = null; // { at, txt } de la última nota; null = aún no hay

export function esNotas(cid) { var yo = _myNexoId(); return /^nx[0-9a-z]{8}$/.test(yo) && _normId(cid) === yo; }
export function notasNombre() { return t('notas_t', 'Notas para ti'); }

/** La fila de la lista de chats (como un contacto más), o null si aún no hay ninguna nota. */
export function notasFila() {
  return _ult ? { nexoId: _myNexoId(), name: notasNombre(), lastMessage: _ult.txt, lastMessageAt: _ult.at, addedAt: 0, unreadCount: 0, isNotas: true } : null;
}
export function notasAvatar(el) { el.textContent = ''; el.removeAttribute('data-ini'); el.style.backgroundImage = ''; el.innerHTML = ICONO; }

function _repinta() { var bi = window.bleInterface; if (bi && typeof bi.renderContactsList === 'function') bi.renderContactsList(); }
export function notasAnota(txt, at) { ponNotasMarca(_myNexoId(), 1); _ult = { at: at || Date.now(), txt: String(txt || '') }; _repinta(); }
// Al arrancar, si ya se sabe que no hay notas (nexo_listview.json, que se lee de todos modos), no se toca su historial (EDC: cada lectura cuenta)
function _alArrancar() { alLeerLista(function() { var m = notasMarca(); if (!(m && m.hay === 0 && m.nx === _myNexoId())) notasRelee(); }); }
/** Relee la última nota guardada: al arrancar y al borrar o editar. */
export function notasRelee() {
  var yo = _myNexoId();
  if (!esNotas(yo)) return Promise.resolve();
  return _mudanza(yo).then(function() { return _leeUltima(yo); });
}
// Recuperar la cuenta cambia mi NEXO ID: las notas escritas antes con el otro se juntan con las de este (las de allí no se tocan)
var YO_KEY = 'nexo_notas_yo';
function _antes() { var k = ''; try { k = localStorage.getItem(YO_KEY) || ''; } catch (e) {} return _normId(k || (notasMarca() || {}).nx || ''); }
function _mudanza(yo) {
  var antes = _antes();
  if (antes === yo) return Promise.resolve();
  var hecho = function() { try { localStorage.setItem(YO_KEY, yo); } catch (e) {} };
  if (!/^nx[0-9a-z]{8}$/.test(antes)) { hecho(); return Promise.resolve(); }
  return Promise.all([vaultLoadMessages(antes), vaultLoadMessages(yo)]).then(function(r) {
    var hay = {}; (r[1] || []).forEach(function(m) { hay[m.msgId] = 1; });
    var mias = (r[0] || []).filter(function(m) { return m && m._own && !m.hidden && m.msgId && !hay[m.msgId]; });
    if (!mias.length) return true;
    return vaultSaveMessages(yo, (r[1] || []).concat(mias).sort(function(a, b) { return (a.timestamp || 0) - (b.timestamp || 0); }));
  }).then(function(ok) { if (ok !== false) hecho(); }).catch(function() {}); // sin poder leer o guardar: se reintenta en el próximo arranque
}
function _leeUltima(yo) {
  return vaultLoadRecent(yo, 30).then(function(l) { return l || vaultLoadMessages(yo); }).then(function(l) { // null = no hay cola guardada: el historial completo dice si de verdad está vacío
    var u = null;
    (l || []).forEach(function(m) { if (!m.hidden && (!u || (m.timestamp || 0) >= (u.timestamp || 0))) u = m; });
    if (u) ponNotasMarca(yo, 1); else if (Array.isArray(l) && !pendIsBad(yo)) ponNotasMarca(yo, 0); // sin poder leer no se da por vacío
    _ult = u ? { at: u.timestamp || 0, txt: u.deleted ? '' : _vista(u, 50) } : null;
    _repinta();
  }).catch(function() {});
}

export function abrirNotas() {
  var bi = window.bleInterface, yo = _myNexoId();
  if (!bi || !esNotas(yo)) return false;
  bi._activeChatDeviceId = yo;
  bi._activeChatDeviceIdNative = null;
  if (window.NEXO && window.NEXO.app) window.NEXO.app.activeContact = { nexoId: yo, name: notasNombre(), displayName: notasNombre(), isNotas: true };
  var app = document.getElementById('app'); if (app) app.classList.remove('hidden');
  var n = document.getElementById('chat-contact-name'); if (n) n.value = notasNombre();
  // transport 'group': para quien prepara caminos, enlaces o despierta al otro, aquí no hay un teléfono al que llegar
  try { window.dispatchEvent(new CustomEvent('nexo:ble:openChat', { detail: { contactId: yo, name: notasNombre(), deviceId: null, transport: 'group', source: 'notas' } })); } catch (e) {}
  var s = document.getElementById('chat-contact-subtitle'); if (s) s.textContent = t('notas_s', 'Solo tú las ves');
  ['panel', 'overlay'].forEach(function(k) { var e = bi.elements && bi.elements[k]; if (e) e.classList.remove('active'); });
  try { window.dispatchEvent(new CustomEvent('nexo:vault:messagesLoaded', { detail: { contactId: yo } })); } catch (e) {}
  return true;
}

// En este chat no hay ✓, llamadas, juegos, cobros, encuestas ni «ver una vez» (chat_tools.css, body.nx-notas)
function _marca() {
  var on = esNotas(_getCurrentContactId());
  document.body.classList.toggle('nx-notas', on);
  var av = on && document.getElementById('chat-contact-avatar'); if (av) notasAvatar(av);
}
export function installNotas() {
  if (window.__nexoNotas) return; window.__nexoNotas = true;
  window.addEventListener('nexo:ble:openChat', function() { _marca(); setTimeout(_marca, 0); });
  window.addEventListener('nexo:ble:closeChat', function() { document.body.classList.remove('nx-notas'); });
  window.addEventListener('nexo:me', _alArrancar); // al arrancar, en cuanto sé quién soy
  window.addEventListener('nexo:fenix:messages', function() { notasRelee(); }); // recuperadas del respaldo
}
