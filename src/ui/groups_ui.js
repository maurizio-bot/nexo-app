/**
 * groups_ui.js v1.0 (ronda 2758, plan del dueño punto 14) — Pantallas de los grupos (la lógica está en groups.js):
 * botón 👥 en la cabecera para crear un grupo (nombre + elegir contactos), abrir el chat de un grupo y su menú
 * (miembros y salir del grupo).
 */
import { nombreG } from './i18n.js'; // F-221
import { openOcultar } from './ocultos_ui.js'; // D-11
import { sinOcultos } from './chats_ocultos.js'; // D-11
import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { _contactsStyles, _pickAvatar, SHEET_CLOSE_SVG } from './share_contacts.js';
import { ratchetPeerBundle } from '../vault/e2e_ratchet.js';
import { _normId } from './chat_format.js';
import { vaultLoadContacts } from '../vault/vault_manager.js';
import { _renderMessage } from './render.js';
import { _showInfoToast, alTocar } from './ui_bits.js';
import { t } from './i18n.js';
import { isPreviewHidden, toggleHidePreview } from './chat_hide_preview.js';
import { isMuted, muteMenuLabel, openMuteSheet } from './chat_mute.js'; // 3219: silenciar el grupo
import { isArchived, archiveWithUndo } from './contacts_listview.js'; // dueño 01-12: archivar
import { installGroupReject } from './group_reject.js'; // dueño 05-12: «No se entregó» a quien escribió sin permiso
import { setGroupWpOpener } from './wallpaper.js';
import { _doChatBack } from './chat_nav.js';
import { historyAllowed, requestHistory } from './group_history.js'; // 24-11: historial para los nuevos
import { sheetRow } from './chat_sheet.js'; // B-EST (26-11): filas de hoja comunes
import { ccStart } from './concierto.js'; // modo concierto (dueño 25-11, docs/MODO_CONCIERTO.md)
import { ccSwitch, installCcUi } from './concierto_ui.js';
import { corta } from './corta.js'; // F-167

function _bi() { return window.bleInterface || (window.NEXO && window.NEXO.app && window.NEXO.app.bleInterface) || null; }
function _groups() { var b = _bi(); return b && b.groups; }
function _toast(t) { try { _showInfoToast(t, 3000); } catch (e) { console.log('[GROUP] ' + t); } }

// Texto de la cabecera: "3 personas: Ana, Luis, tú"
export function groupSubtitle(g) {
  var gs = _groups(), me = _normId(_bi() && _bi().localNexoId);
  if (!g || !gs) return '';
  var dentro = typeof gs.dentroDe === 'function' ? gs.dentroDe(g) : g.members; // F-228: quien no ha aceptado aún no cuenta
  var nom = function(nx) { return nx === me ? t('prof_group_you', 'tú') : gs.memberName(nx); };
  if (dentro.length < 2 && dentro.length < g.members.length) return t('grp_inv_sent', 'Invitación enviada') + ': ' + g.members.filter(function(x) { return dentro.indexOf(x) < 0; }).map(nom).join(', '); // aún no entra nadie
  return dentro.length + t('prof_group_people', ' personas: ') + dentro.map(nom).join(', ');
}

// Abrir el chat de un grupo (como openChat de un contacto, sin Bluetooth: cada mensaje va a cada miembro por su camino)
export function openGroupChat(gid) {
  var bi = _bi(), gs = _groups(), g = gs && gs.get(gid);
  if (!bi || !g) return false;
  bi._activeChatDeviceId = g.id;
  bi._activeChatDeviceIdNative = null;
  if (window.NEXO && window.NEXO.app) window.NEXO.app.activeContact = { nexoId: g.id, name: g.name, displayName: g.name, isGroup: true };
  if (typeof bi.clearUnread === 'function') bi.clearUnread(g.id);
  var app = document.getElementById('app');
  if (app) app.classList.remove('hidden');
  var nameInput = document.getElementById('chat-contact-name');
  if (nameInput) nameInput.value = g.name;
  try { window.dispatchEvent(new CustomEvent('nexo:ble:openChat', { detail: { contactId: g.id, name: g.name, deviceId: null, transport: 'group', source: 'groups' } })); } catch (e) {}
  var sub = document.getElementById('chat-contact-subtitle');
  if (sub) sub.textContent = groupSubtitle(g);
  if (bi.elements && bi.elements.panel) bi.elements.panel.classList.remove('active');
  if (bi.elements && bi.elements.overlay) bi.elements.overlay.classList.remove('active');
  try { window.dispatchEvent(new CustomEvent('nexo:vault:messagesLoaded', { detail: { contactId: g.id } })); } catch (e) {}
  return true;
}

// Hoja para crear un grupo: nombre y contactos. 3222: `pre` (opcional) = el contacto con el que se abre (⋮ «Crear grupo»): ya elegido y arriba
export function openCreateGroupSheet(pre) {
  var gs = _groups();
  if (!gs) return;
  _contactsStyles();
  var all = sinOcultos(vaultLoadContacts()).filter(function(c) { return /^nx[0-9a-z]{8}$/.test(_normId(c.nexoId || c.deviceUUID)); });
  var preNx = '';
  if (pre) { var pc = all.filter(function(c) { return c.deviceUUID === pre || _normId(c.nexoId || c.deviceUUID) === _normId(pre); })[0]; if (pc) { preNx = _normId(pc.nexoId || pc.deviceUUID); all = [pc].concat(all.filter(function(c) { return c !== pc; })); } }
  var old = document.getElementById('nexo-group-sheet');
  if (old) old.remove();
  var sheet = document.createElement('div');
  sheet.id = 'nexo-group-sheet';
  sheet.style.cssText = 'position:fixed;inset:0;z-index:2147483646;background:var(--nx-bg);color:#fff;display:flex;flex-direction:column;padding:16px;box-sizing:border-box;';
  sheet.innerHTML = '<div class="nx-page-head nx-sheet-head">' +
    '<div class="nx-page-title">' + t('prof_group_new', 'Nuevo grupo') + '</div>' +
    '<button id="nexo-group-cancel" class="nx-round-btn" aria-label="' + t('cancel') + '" title="' + t('cancel') + '">' + SHEET_CLOSE_SVG + '</button></div>' +
    // Dueño 25-11 (docs/MODO_CONCIERTO.md 10, 11 y 14): UNA sola pantalla de arriba abajo: «Modo concierto» (apagado, con su descripción y,
    // al encenderlo, el aviso amarillo) → nombre («Grupo N») → contactos como en la lista de contactos (palomita a la derecha) → «Crear
    // grupo». Sin opciones ni permisos al crear: el grupo nace «todos pueden todo» y se cambia en «Ajustes del grupo».
    '<div id="nexo-group-body" style="flex:1;display:flex;flex-direction:column;min-height:0;overflow-y:auto;">' +
    '<div id="nexo-group-cc"></div>' +
    '<input id="nexo-group-name" maxlength="60" placeholder="' + t('prof_group_name_ph', 'Nombre del grupo') + '" style="background:rgba(255,255,255,0.08);border:none;border-radius:10px;padding:12px;color:#fff;font-size:16px;margin:4px 0 8px;flex-shrink:0;">' +
    '<div class="nx-sec-label" style="margin:4px 2px 6px;">' + t('prof_group_choose', 'Elige quién está en el grupo') + '</div>' +
    '<div id="nexo-group-list"></div></div>' +
    '<button id="nexo-group-create" disabled style="background:linear-gradient(135deg,#00c8ff,#a855f7);color:#fff;border:none;border-radius:12px;padding:14px;font-size:16px;font-weight:600;margin-top:8px;opacity:0.5;flex-shrink:0;">' + t('prof_group_create', 'Crear grupo') + '</button>';
  document.body.appendChild(sheet);
  var listEl = sheet.querySelector('#nexo-group-list'), btn = sheet.querySelector('#nexo-group-create'), nameEl = sheet.querySelector('#nexo-group-name');
  // #dueño 31-10: nombre por defecto «Grupo N» (editable). Así siempre hay un nombre (no bloquea crear) y el dueño lo cambia si quiere.
  try { var _gn = Object.keys((gs && gs.list) || {}).length + 1; nameEl.value = t('prof_group_default_pre', 'Grupo ') + _gn; } catch (e) {}
  var chosen = {}, ccHost = sheet.querySelector('#nexo-group-cc');
  var cc = ccSwitch(false, function() { refresh(); }, ccHost);
  cc.el.id = 'nexo-group-cc-sw';
  ccHost.insertBefore(cc.el, ccHost.firstChild);
  function refresh() {
    var n = Object.keys(chosen).length;
    var ok = n > 0;
    btn.disabled = !ok; btn.style.opacity = ok ? '1' : '0.5';
    // Ronda 2792 + informe del dueño 31-10: el NOMBRE es OPCIONAL; el botón se habilita en cuanto hay AL MENOS UN contacto.
    btn.textContent = !n ? t('prof_group_need_contact', 'Elige al menos un contacto') : (cc.on() ? '🎵 ' : '') + t('prof_group_create_n_pre', 'Crear grupo (') + (n + 1) + t('prof_group_create_n_post', ' personas)');
  }
  if (!all.length) listEl.innerHTML = '<div style="color:var(--nx-muted);font-size:15px;line-height:1.5;text-align:center;padding:24px;">' + t('prof_group_no_contacts', 'Aún no tienes contactos.') + '</div>';
  all.forEach(function(c) {
    var id = _normId(c.nexoId || c.deviceUUID);
    var row = document.createElement('label');
    row.className = 'nexo-pick-row';
    var cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.nx = id;
    var nm = document.createElement('div'); nm.className = 'nx-pick-name'; nm.textContent = nombreG(c.name);
    row.appendChild(_pickAvatar(id, nombreG(c.name))); row.appendChild(nm); row.appendChild(cb); // como la lista de contactos: la palomita a la derecha
    cb.addEventListener('change', function() { if (cb.checked) chosen[id] = true; else delete chosen[id]; refresh(); });
    if (id === preNx) { cb.checked = true; chosen[id] = true; }
    listEl.appendChild(row);
  });
  refresh();
  nameEl.addEventListener('input', refresh);
  sheet.querySelector('#nexo-group-cancel').onclick = function() { sheet.remove(); };
  btn.onclick = function() {
    var g, yo = gs._esperaYo && gs._esperaYo();
    if (yo) { btn.disabled = true; yo.then(function() { refresh(); if (sheet.isConnected && gs._me()) btn.click(); }); return; } // F-ROTID2: sin mi ID aún, el grupo salía sin mí
    // El nombre viene con «Grupo N» por defecto y es editable; si aun así quedara vacío, create() pone «Grupo».
    try { g = gs.create(nameEl.value, Object.keys(chosen)); } catch (e) { _toast(e.message); return; }
    var withCc = cc.on();
    sheet.remove();
    var bi = _bi();
    if (bi && typeof bi.renderContactsList === 'function') bi.renderContactsList();
    openGroupChat(g.id);
    // Primer mensaje: así el grupo aparece en los teléfonos de todos, con las tarjetas de los miembros
    // 22-11 (COLA 4b): con el estado firmado (v1: «todos pueden todo», el creador único admin); si no se pudo firmar, como antes.
    // window.__nexoGrpOpts: solo las pruebas (gruposadmin.js) crean un grupo con otras opciones de entrada
    var opts = Object.assign({ md: 'o', ow: 0, oa: 0, ad: [] }, window.__nexoGrpOpts || {});
    var txt = '👥 ' + t('grp_n_created', 'Creó el grupo ') + '«' + g.name + '»';
    var p = typeof gs.signGenesis === 'function' ? gs.signGenesis(g.id, Object.assign({ espera: 1 }, opts)) : Promise.resolve(null);
    p.then(function(chain) {
      sendGroupText(g.id, JSON.stringify(chain ? { type: 'nexo_txt', t: txt, gs: 1 } : { type: 'nexo_txt', t: txt }), '👥 ' + t('grp_n_created', 'Creó el grupo '), null, memberCards(g), chain ? { extra: { s: chain, nn: g.nn } } : null);
      if (withCc) ccStart(g.id); // modo concierto: entro yo y a cada uno le llega la invitación con el aviso amarillo
    });
  };
}

// Mandar un texto al grupo desde la app (burbuja propia, último mensaje y envío a cada miembro)
// opt (22-11, COLA 4b): { to: a quién (por defecto, los miembros), extra: campos del estado del grupo } — un cambio del estado; aqui: lo que se
// guarda y se ve en este teléfono si no es lo mismo que sale (F-221: con el nombre que yo le puse a esa persona)
export function sendGroupText(gid, wire, plain, msgId, cards, opt) {
  var gs = _groups(), bi = _bi();
  if (!gs || !gs.isGroup(gid)) return null;
  opt = opt || {};
  if (!opt.extra && typeof gs.canWrite === 'function' && gs.get(gid).s && !gs.canWrite(gid)) { _toast(groupWriteBlockReason(gid)); return null; }
  msgId = msgId || ('gm' + Date.now() + rndId(6));
  var seq = bi && typeof bi.getNextSeq === 'function' ? bi.getNextSeq() : 0;
  var vm = { msgId: msgId, messageId: msgId, contactNexoId: gid, content: opt.aqui || wire, _own: true, status: 'sending', timestamp: Date.now(), seq: seq };
  // Se dibuja si el chat del grupo está abierto y se guarda en su historial
  _renderMessage(vm);
  if (bi && typeof bi.noteContactMessage === 'function') bi.noteContactMessage(gid, corta(plain, 50), vm.timestamp);
  gs.sendText(gid, wire, msgId, seq, opt.to || null, cards, opt.extra || null);
  return msgId;
}

// 22-11 (COLA 4b): por qué no puedo escribir en este grupo ('' si sí puedo)
export function groupWriteBlockReason(gid) {
  var gs = _groups(), g = gs && gs.get(gid);
  if (!g || typeof gs.canWrite !== 'function' || gs.canWrite(gid)) return '';
  if (g.kicked || g.left) return t('grp_err_not_member', 'Ya no estás en este grupo');
  return t('grp_only_admins_write', 'Solo los administradores pueden escribir en este grupo');
}

// Tarjetas de los miembros (NEXO ID, claves aceptadas y el nombre que cada quien dice tener, o ninguno: el que YO le puse no sale de aquí, F-221)
export function memberCards(g) {
  var all = vaultLoadContacts() || [], gs = _groups();
  return g.members.map(function(nx) {
    var c = all.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    if (!c || !c.publicKey || c.pendingKey || c.netHold) return null; // S-7: ni una clave que yo no he aceptado
    var card = { nexoId: nx.toUpperCase(), name: (gs && gs.nombreQueDice(nx)) || '', publicKey: c.publicKey };
    var b2 = ratchetPeerBundle(nx);
    if (b2 && b2.ik === c.publicKey) card.b2 = b2;
    if (c.ss) card.ss = 1;
    if (c.nt) card.nt = 1;
    return card;
  }).filter(Boolean);
}

// Menú de un grupo en la lista (al tocar su foto): ver foto, miembros y salir
export function openGroupMenu(gid) {
  var gs = _groups(), g = gs && gs.get(gid);
  if (!g) return;
  var old = document.getElementById('nexo-group-menu');
  if (old) old.remove();
  var box = document.createElement('div');
  box.id = 'nexo-group-menu';
  box.className = 'nx-chat-sheet'; // B-EST (26-11): la hoja común (chat_sheet.js / chat_tools.css), como las opciones del chat
  var sheet = document.createElement('div');
  sheet.className = 'nx-chat-sheet-body';
  var title = document.createElement('div');
  title.className = 'nx-sheet-title';
  title.textContent = g.name;
  var mem = document.createElement('div');
  mem.className = 'nexo-group-members nx-sheet-note';
  mem.textContent = groupSubtitle(g);
  sheet.appendChild(title); sheet.appendChild(mem);
  // cada opción con su icono de trazo (los del menú ⋮ de un contacto), sin emojis
  var add = function(label, cls, fn, danger, icon) {
    var b = sheetRow(label, icon, cls, danger);
    b.onclick = function(e) { e.stopPropagation(); box.remove(); fn(); };
    sheet.appendChild(b);
  };
  // dueño 08-12: tocar la foto del grupo en la lista abre este menú; verla en grande es su primera opción (si tiene)
  var foto = typeof window.NEXO_groupPhoto === 'function' ? window.NEXO_groupPhoto(g.id) : null;
  if (foto && typeof window.__nexoOpenMedia === 'function') add(t('photo_see', 'Ver foto'), 'gm-photo', function() { window.__nexoOpenMedia(foto, 'image', true); }, false, 'nx-photo');
  add(t('prof_open', 'Abrir'), 'gm-open', function() { openGroupChat(g.id); }, false, 'nx-open');
  if (!g.kicked) add(t('grp_settings', 'Ajustes del grupo'), 'gm-settings', function() { openGroupSettings(g.id); }, false, 'nx-gear'); // 22-11 (COLA 4b)
  var meH = String((window.bleInterface && window.bleInterface.localNexoId) || '').toLowerCase();
  if (!g.kicked && !g.left && String(g.createdBy || '').toLowerCase() !== meH && historyAllowed(g.id)) add(t('grp_hist_btn', 'Ver mensajes anteriores'), 'gm-history', function() { requestHistory(g.id); }, false, 'nx-history'); // 24-11
  var hid = isPreviewHidden(g.id);
  add(hid ? t('chat_show_preview', 'Mostrar el texto en los avisos') : t('chat_hide_preview', 'Ocultar el texto en los avisos'), 'gm-hidetext', function() { toggleHidePreview(g.id); }, false, hid ? 'nx-eye' : 'nx-eye-off');
  add(muteMenuLabel(g.id), 'gm-mute', function() { openMuteSheet(g.id); }, false, isMuted(g.id) ? 'chat-unmute' : 'chat-mute'); // 3219
  add(isArchived(g.id) ? t('lv_unarchive', 'Desarchivar') : t('lv_archive', 'Archivar'), 'gm-archive', function() { archiveWithUndo(g.id); }, false, 'nx-archive'); // dueño 01-12
  add(t('oc_titulo', 'Ocultar chat'), 'gm-ocultar', function() { openOcultar(g.id); }, false, 'nx-ocultar'); // D-11
  add(g.kicked ? t('grp_remove_list', 'Quitar de la lista') : t('prof_group_leave', 'Salir del grupo'), 'gm-leave', function() {
    gs.leave(g.id);
    var bi = _bi();
    if (bi && typeof bi.renderContactsList === 'function') bi.renderContactsList();
  }, true, 'nx-leave');
  add(t('cancel'), 'gm-cancel', function() {}, false, 'mm-cancel');
  box.onclick = function(e) { if (e.target === box) box.remove(); };
  box.appendChild(sheet);
  document.body.appendChild(box);
}

// 3222 (dueño 17-11: «quitamos el botón de grupos de arriba… el botón de agregar puede también servir para crear un grupo, son la
// misma cosa con diferente número de contactos»; y en los ⋮ de cada contacto, «Crear grupo»): ya no hay botón 👥 en la cabecera.
// 26-11 (dueño): el botón redondo de abajo SOLO agrega contactos; «Crear grupo» vive en los ⋮ del contacto, que abren «Nuevo grupo» con él ya elegido (window.NEXO_newGroupWith).
export function installGroupButton() {
  window.NEXO_groupCards = memberCards; // 22-11: para mandar las tarjetas al ponerse al día (group_admin.js)
  window.NEXO_toast = _toast;
  window.NEXO_openGroupSettings = openGroupSettings;
  window.NEXO_groupPhoto = function(gid) { var gs = _groups(); return gs && typeof gs.photoOf === 'function' ? gs.photoOf(gid) : null; }; // G6: lista y cabecera
  installGroupPanel();
  window.NEXO_newGroupWith = function(uuid) { openCreateGroupSheet(uuid); };
  window.NEXO_sendGroupText = sendGroupText; // modo concierto: lo que escribe el buscado va al chat del grupo (concierto_ui.js)
  installCcUi();
}

// F-237: los ajustes del grupo (group_panel.js) se leen al tocarlos; aquí queda lo que hace falta sin abrirlos: la barra de escribir y salir si me sacan
function _panelG(abre) { return alTocar('group_panel', function() { return import('./group_panel.js'); }, abre); }
function openGroupSettings(gid, opts) { return _panelG(function(m) { return m.openGroupSettings(gid, opts); }); } // 22-11 (COLA 4b)
// Dueño 27-11 (propuesta B): ya NO hay rueda en la cabecera del grupo; todo está en «Información» (tocar el nombre, chat_info.js).
// Se conserva la función (la llaman al abrir/cerrar el chat) para quitar una rueda que hubiera quedado puesta.
function refreshGroupGear() {
  var b = document.getElementById('nexo-gset-btn');
  if (b) b.remove();
}

// ===== G5: la barra de escribir, bloqueada con el motivo =====
var _phOrig = null;
function refreshGroupComposer() {
  var input = document.getElementById('message-input'), send = document.getElementById('send-btn'), att = document.getElementById('attach-btn');
  if (!input) return;
  var gs = _groups(), bi = _bi(), cid = bi && bi._activeChatDeviceId;
  var why = '';
  if (gs && cid && gs.isGroup(cid) && typeof gs.canWrite === 'function') {
    var g = gs.get(cid);
    if (g.kicked || g.left) why = t('grp_err_not_member', 'Ya no estás en este grupo');
    else if (g.s && !gs.canWrite(cid)) why = t('grp_only_admins_write', 'Solo los administradores pueden escribir en este grupo');
  }
  // Dueño 05-12: sin permiso NO hay barra de escribir (ni texto, ni adjuntar, ni micrófono): en su lugar, la línea con el motivo
  // (como el chat de un bloqueado). Así nadie cree que mandó algo que no sale.
  var area = document.getElementById('input-area'), bar = document.getElementById('nx-gro-bar');
  if (why) {
    if (_phOrig === null) _phOrig = input.getAttribute('placeholder') || '';
    input.value = ''; input.disabled = true; input.setAttribute('placeholder', why); input.classList.add('nx-locked');
    if (send) send.disabled = true; if (att) att.disabled = true;
    if (area) {
      area.classList.add('nx-gro');
      if (!bar) { bar = document.createElement('div'); bar.id = 'nx-gro-bar'; area.appendChild(bar); }
      bar.textContent = why;
    }
  } else if (input.classList.contains('nx-locked')) {
    input.disabled = false; input.setAttribute('placeholder', _phOrig || ''); input.classList.remove('nx-locked'); _phOrig = null;
    if (send) send.disabled = false; if (att) att.disabled = false;
  }
  if (!why) { if (area) area.classList.remove('nx-gro'); if (bar) bar.remove(); }
}
function installGroupPanel() {
  installGroupReject();
  setGroupWpOpener(function(gid) { _panelG(function(m) { return m._wpSheet(gid); }); }); // 27-11: pulsación larga sobre el fondo de un grupo → su hoja del fondo
  window.addEventListener('nexo:ble:openChat', function() { setTimeout(function() { refreshGroupComposer(); refreshGroupGear(); }, 0); });
  window.addEventListener('nexo:ble:closeChat', function() { setTimeout(function() { refreshGroupComposer(); refreshGroupGear(); }, 0); });
  window.addEventListener('nexo:me', function() { refreshGroupComposer(); }); // F-ROTID2: ya se sabe si puedo escribir
  window.addEventListener('nexo:groups', function(e) {
    // Me expulsaron (dueño 22-11): el grupo desaparece de la lista; si lo tenía abierto, se vuelve a la lista
    var d = e && e.detail, bi = _bi();
    if (d && d.gone && bi) {
      var old = document.getElementById('nexo-gset'); if (old) old.remove();
      if (bi._activeChatDeviceId === d.id) { try { _doChatBack(); } catch (x) {} }
      if (typeof bi.renderContactsList === 'function') bi.renderContactsList();
    }
    refreshGroupComposer(); refreshGroupGear();
  });
}
