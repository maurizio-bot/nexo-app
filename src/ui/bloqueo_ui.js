/**
 * Bloquear contacto (dueño 24-11): lo de pantalla (la confirmación, el texto de las opciones y la lista de Ajustes). El núcleo
 * (quién está bloqueado, guardar, avisar a la parte nativa) está en bloqueo.js.
 */
import { nombreO } from './i18n.js'; // F-222
import { t } from './i18n.js';
import { openSheet } from './chat_sheet.js';
import { _showInfoToast, alTocar } from './ui_bits.js';
import { blockedName, isBlocked, setBlocked, unblockAskText } from './bloqueo.js';
import { evidList, evidMensaje, evidOn, evidSet } from './evidencia.js'; // F-91
import { _getContactByUUID } from './ble_helpers.js';
import { senalNota, senalPon, senalQuitara, senalQuito, senalVale } from './senal_ui.js'; // F-104

function _n(id) { return (id || '').toString().toLowerCase().trim(); }
var NX_RE = /^nx[0-9a-z]{8}$/;

export function blockMenuLabel(nx) { return isBlocked(nx) ? t('block_off', 'Desbloquear') : t('block_on', 'Bloquear'); }

// F-104: pedí agregar a quien tengo bloqueado: no se le manda nada y se ofrece desbloquearlo (después, se le puede pedir otra vez)
// El panel «Agregar» (#ble-overlay) va por encima de las hojas del chat: estas dos, por encima de él
function _encima(box) { if (box && box.style) box.style.zIndex = '2147483646'; return box; }
export function ofreceDesbloquear(nx, name) {
  var id = _n(nx);
  if (!isBlocked(id)) return null;
  return _encima(openSheet('nexo-unblock-menu', unblockAskText(id, name), t('unblock_ask_n', 'Para mandarle una solicitud, desbloquea primero este contacto.') + senalQuitara(id), [
    { label: t('block_off', 'Desbloquear'), cls: 'chat-unblock', icon: 'chat-block', fn: function() { if (isBlocked(id)) openBlockSheet(id, name || blockedName(id)); } },
    { label: t('chat_cancel', 'Cancelar'), cls: 'mm-cancel', fn: function() {} }
  ]));
}

// Confirmación (como WhatsApp): «¿Bloquear a X?» con lo que pasa; desbloquear es directo.
// solicitud (F-104): alguien que no es contacto. Su nota es otra y no se ofrece guardar evidencia (de quien no es contacto no se guarda nada)
export function openBlockSheet(nx, name, done, solicitud) {
  var id = _n(nx);
  if (!NX_RE.test(id)) return null;
  var who = nombreO(name);
  if (isBlocked(id)) {
    var quito = senalQuito(id); // antes de desbloquear: con eso se quita
    setBlocked(id, false);
    _showInfoToast(t('block_off_done', 'Desbloqueaste a ') + who + quito, quito ? 3500 : 2200);
    if (typeof done === 'function') done(false);
    return null;
  }
  var vale = senalVale(id), bloquea = function(senalar) {
    setBlocked(id, true, String(name || '').trim()); evidSet(id, evid).catch(function() {}); // F-91
    if (senalar) senalPon(id, vale);
    _showInfoToast(t('block_on_done', 'Bloqueaste a ') + who, 2200);
    if (typeof done === 'function') done(true);
  };
  var evid = false, op = openSheet('nexo-block-menu', t('block_ask', '¿Bloquear a ') + who + '?',
    (solicitud ? t('block_note_req', 'No podrá escribirte ni llamarte ni volver a mandarte solicitud.') : t('block_note', 'No recibirás sus mensajes, llamadas ni estados, y no verá tu foto ni tus estados. No se le avisa. En los grupos se le sigue viendo.')) + (vale ? senalNota() : ''), (vale ? [{ label: t('senal_si', 'Bloquear y señalar'), cls: 'chat-senala', icon: 'chat-block', danger: true, fn: function() { bloquea(true); } }] : []).concat([
    { label: vale ? t('senal_no', 'Solo bloquear') : t('block_on', 'Bloquear'), cls: 'chat-block', danger: true, fn: function() { bloquea(false); } },
    { label: t('chat_cancel', 'Cancelar'), cls: 'mm-cancel', fn: function() {} }
  ])), antes = document.querySelector('#nexo-block-menu .chat-senala, #nexo-block-menu .chat-block'); _encima(op);
  if (antes && !solicitud) antes.parentNode.insertBefore(evidCasilla(false, function(v) { evid = v; }), antes);
  return op;
}


// En el chat de un bloqueado, en lugar de la caja de escribir: «Bloqueaste a este contacto. Toca para desbloquear.» (como WhatsApp)
export function paintBlockedBar(cid, name) {
  var area = typeof document !== 'undefined' ? document.getElementById('input-area') : null;
  if (!area) return;
  var id = _n(cid), bar = document.getElementById('nx-blocked-bar');
  if (!id || !isBlocked(id)) { area.classList.remove('nx-blocked'); if (bar) bar.remove(); return; }
  area.classList.add('nx-blocked');
  if (!bar) {
    bar = document.createElement('button');
    bar.id = 'nx-blocked-bar';
    bar.type = 'button';
    area.appendChild(bar);
  }
  bar.textContent = t('block_bar', 'Bloqueaste a este contacto. Toca para desbloquear.');
  bar.onclick = function(e) { e.stopPropagation(); openBlockSheet(id, name); };
}

// Ajustes → Seguridad → Privacidad: «Contactos bloqueados» (lista con «Desbloquear» en cada uno)
export function blockedListHtml() {
  return '<div class="nx-sub" style="margin-top:12px;font-weight:700;">' + t('block_list', 'Contactos bloqueados') + '</div><div id="nexo-blocked-list"></div><button id="nexo-evid-btn" type="button" class="nx-btn" style="margin-top:8px;">' + t('evid_title', 'Evidencia') + '</button>';
}
export function paintBlockedList(box, ids, nameOf) {
  if (!box) return;
  var ev = box.parentNode && box.parentNode.querySelector('#nexo-evid-btn'); if (ev) ev.onclick = function() { openEvid().catch(function() {}); }; // F-91
  box.textContent = '';
  if (!ids.length) {
    var none = document.createElement('div');
    none.className = 'nx-sub';
    none.textContent = t('block_none', 'Ninguno. Puedes bloquear a alguien desde su chat o su perfil.');
    box.appendChild(none);
    return;
  }
  ids.forEach(function(nx) {
    var row = document.createElement('div');
    row.className = 'nx-blocked-row';
    var nm = document.createElement('span');
    nm.textContent = nombreO(nameOf && nameOf(nx), blockedName(nx));
    var b = document.createElement('button');
    b.className = 'nx-link';
    b.type = 'button';
    b.textContent = t('block_off', 'Desbloquear');
    b.onclick = function() { openBlockSheet(nx, nm.textContent, function() { paintBlockedList(box, ids.filter(function(x) { return x !== nx; }), nameOf); }); };
    row.appendChild(nm); row.appendChild(b);
    box.appendChild(row);
  });
}
// Desde el Bluetooth (ble_near_req.js), por evento: importar esto allí arrastra media interfaz
if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('nexo:desbloquear', function(e) { var d = (e && e.detail) || {}; ofreceDesbloquear(d.nexoId, d.name); });

function _el(n, c, x) { var e = document.createElement(n); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
// Casilla con su aviso; → elemento. fn(marcada)
export function evidCasilla(on, fn, corta) {
  var box = _el('div', 'nx-evid-op'), l = _el('label', 'nx-evid-label'), c = document.createElement('input'), n = _el('div', 'nx-sheet-note', t('evid_note', 'Lo que te mande se guarda aparte en este teléfono, sin avisarte ni salir en el chat. No se le avisa. Quien revise tu teléfono podría encontrarlo. Se guardan los textos y los archivos que lleguen por internet; los muy grandes o enviados de cerca, no.'));
  c.type = 'checkbox'; c.id = 'nx-evid-on'; c.checked = !!on; n.id = 'nx-evid-note'; n.hidden = !on;
  c.onchange = function() { n.hidden = !c.checked; if (fn) fn(c.checked); };
  l.appendChild(c); l.appendChild(_el('span', '', t('evid_on', 'Guardar como evidencia')));
  box.appendChild(l); if (!corta) box.appendChild(n); // corta: ya se leyó al encenderla
  return box;
}

// F-237: la pantalla de evidencia se lee al abrirla; la casilla está aquí porque sale con la hoja de bloquear
function openEvid(nx) { return alTocar('evidencia_ui', function() { return import('./evidencia_ui.js'); }, function(m) { return m.openEvid(nx); }); }
try { window.__nexoEvid = { list: evidList, on: evidOn, open: openEvid, prueba: function(nx, id, x, ts, sent, k) { var c = _getContactByUUID(nx); return evidMensaje(nx, id, x, ts, sent, '', k || (c && c.publicKey)); } }; } catch (e) {} // gancho de pruebas (evidencia.js)
