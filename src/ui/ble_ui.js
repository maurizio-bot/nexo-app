/**
 * NEXO — Interfaz de la pantalla de contactos (métodos de BLEInterface sacados de ble_interface.js en la ronda 2752,
 * sin cambios): panel, botones de visibilidad y búsqueda, lista de chats, franja de en línea, menú de cada contacto,
 * barra de teléfonos nuevos, insignia y estado.
 */
import { paintInParts } from './contacts_chunks.js';
import { conNombre } from './display_name.js'; // 05-12 (dueño): no se habla con nadie sin nombre
import { haptic } from './haptics.js'; // NEXO Touch (2968): háptica del sistema
import { avatarOf, paintAvatar, avatarBig } from './avatar.js';
import { metaRow, unreadN } from './contact_meta.js'; // S24 (P-33c)
import { t } from './i18n.js'; // #132 idioma
import { parseInvite, shareInvite } from './invite.js'; // 3129: enlace de invitación
import { addEmptyNote } from './add_empty.js'; // 04-12: «Agregar» sin nadie / sin Bluetooth dice por qué
import { guiaFila, guiaAviso } from './guia_chat.js'; // dueño 05-12: guía interactiva
import { btOffAviso } from './bt_aviso.js'; // dueño 05-12: Bluetooth apagado al buscar
import { invitacionLlego, listaVacia } from './primeros.js'; // DOC2: invitación de un toque y lista vacía con tarjetas
import { personAvatar } from './person_avatar.js'; // 3140: el círculo de color de Contactos
import { isPreviewHidden, toggleHidePreview } from './chat_hide_preview.js';
import { markMutedRow, muteMenuLabel, isMuted, openMuteSheet } from './chat_mute.js';
import { sheetSvg, SHEET_ICONS } from './chat_sheet.js';
function _escMenu(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function(c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); } // 3219: silenciar un chat
import { blockMenuLabel, openBlockSheet } from './bloqueo_ui.js'; // bloquear contacto (24-11)
import { groupInviteRow } from './group_invite_row.js'; // invitación a grupo (24-11)
import { requestRow, prependReqCards } from './req_cards.js'; // 28-11: solicitudes arriba de la lista
import { contactSearchQuery, _csMatch, installContactSearch, paintArchiveBox } from './contacts_search.js';
import { listViewFilter, archivedUnread, attachRowSwipe, isArchived, archiveWithUndo, archivedView } from './contacts_listview.js'; // dueño 01-12: quitar y archivar // 3196: lupa de Contactos
import { BLE_STATES, _formatTime, _niceName, _getBLEContacts, _getGradientForUUID, _getInitials, _getPinnedContacts, _hasNativeMethod, _isPinned, _normId, _rssiToBars, _safeDispatchEvent, _safeNativeCall, _showToast, _togglePinnedContact } from './ble_helpers.js';
import { scanPedir, scanSoltar } from '../core/scan_usuario.js'; import { agAbrir, agEtapa, agResumen } from './agregar_diag.js'; // chico 9: diagnóstico de «Agregar»
// s20-uoff u3: texto del aviso de servicio apagado por el usuario (sin vigilancia ni toque FCM, no llegan mensajes con la app cerrada)
export function _visOffText() { return t('vis_off_aviso', 'Servicio apagado: con la app cerrada no recibes mensajes hasta que abras Nexbeat o lo enciendas.'); }

// #dueño 08-11 (scan rápido): barritas de señal (como el wifi) para una fila de contacto encontrado — de un vistazo se ve
// quién está más cerca, SIN mover la lista de lugar (el orden sigue siendo por aparición). Devuelve null si no hay señal.
// P4·F4 (15-12): el subtítulo de la lista dice POR DÓNDE se le alcanza (Wi-Fi · Internet · Bluetooth · Jump), no «En línea»/«Sin conexión» de
// presencia (que con el «me voy» del contacto daba «sin conexión» aunque el buzón le siga entregando). Sin ningún camino: «Sin conexión».
var _VIA_KEY = { wifi: ['st_via_wifi', 'Wi-Fi'], internet: ['st_via_internet', 'Internet'], bluetooth: ['st_via_bt', 'Bluetooth'], jump: ['st_jump', 'Por Jump'] };
function _viasLista(nx, nuevo) {
  var off = nuevo ? t('ct_new_ready', 'Nuevo contacto · listo para escribir') : t('st_offline', 'Sin conexión'); // (uno nuevo ya conectado: por dónde, como todos)
  try {
    var bi = window.bleInterface, v = bi && typeof bi.viasOf === 'function' ? bi.viasOf(nx) : [];
    var w = v.filter(function(x) { return _VIA_KEY[x]; }).map(function(x) { return x === 'wifi' ? t('st_via_wifi', 'Wi-Fi') : x === 'internet' ? t('st_via_internet', 'Internet') : x === 'bluetooth' ? t('st_via_bt', 'Bluetooth') : t('st_jump', 'Por Jump'); });
    return w.length ? w.join(' · ') : off;
  } catch (e) { return off; }
}
function _signalBarsEl(rssi) {
  try {
    var n = _rssiToBars(rssi);
    if (!n) return null;
    var wrap = document.createElement('span');
    wrap.setAttribute('aria-label', 'Señal ' + n + ' de 4');
    wrap.title = 'Señal ' + n + '/4';
    wrap.style.cssText = 'display:inline-flex;align-items:flex-end;gap:2px;height:16px;margin-right:12px;flex-shrink:0;';
    for (var i = 1; i <= 4; i++) {
      var b = document.createElement('span');
      b.style.cssText = 'width:3px;height:' + (4 + i * 3) + 'px;border-radius:1px;background:' + (i <= n ? 'var(--nx-cyan)' : 'rgba(255,255,255,0.18)') + ';';
      wrap.appendChild(b);
    }
    return wrap;
  } catch (e) { return null; }
}

// 3184 (estudio EDC 17-11, docs/EDC_LIMITES.md, cambio n.º 1): en una multitud el escaneo avisa cientos de veces por segundo y
// cada aviso de un NEXO con su ID visible rehacía TODA la lista de «Agregar», aunque estuviera cerrada, y por cada fila recorría
// la libreta entera (90–98 % del tiempo de JS: con 500 NEXO cerca, lag de hasta 2,5 s; con 1000, la app colgada). Ahora los
// avisos se agrupan: con el panel abierto, como mucho un dibujo cada 0,5 s; cerrado (no se ve), uno cada 3 s (al abrirlo,
// togglePanel dibuja YA con todo lo acumulado); como mucho 30 filas (las vistas hace poco con mejor señal, en su orden de
// aparición), y los contactos se miran en un conjunto.
var NEW_BAR_OPEN_MS = 500, NEW_BAR_CLOSED_MS = 3000, NEW_BAR_MAX_ROWS = 30, NEW_BAR_RECENT_MS = 20000;

export const BLE_UI_METHODS = {
  _initVisibility() {
    var self = this;
    if (self.isDummyMode) return Promise.resolve();
    if (_hasNativeMethod(self.nativePlugin, 'isBluetoothEnabled')) {
      return _safeNativeCall(self.nativePlugin, 'isBluetoothEnabled', {})
        .then(function(btState) {
          self.canAdvertise = (btState && btState.canAdvertise) || false;
          if (_hasNativeMethod(self.nativePlugin, 'isAdvertising')) {
            return _safeNativeCall(self.nativePlugin, 'isAdvertising', {}).then(function(adState) {
              self.isAdvertising = adState && adState.isAdvertising === true;
              self._userOff = !!(adState && adState.userOff === true); // user_off r1: persistido en el nativo, no solo en memoria
              self.updateVisibilityButton();
              self._setupNativeAdvertisingListeners();
            });
          } else {
            self.updateVisibilityButton();
            self._setupNativeAdvertisingListeners();
          }
        }).catch(function(err) { console.error('[BLEInterface] Error estado:', err); });
    }
    self.updateVisibilityButton('');
    return Promise.resolve();
  },
  updateVisibilityButton() {
    var btn = this.elements.visibilityBtn;
    if (!btn) return;
    if (this.isAdvertising) btn.classList.add('active'); else btn.classList.remove('active');
    // s20-uoff u3 (validador c3): apagado por el usuario → ni la vigilancia ni el toque FCM lo reviven: aviso visible mientras siga así (FOCO 0)
    var off = !this.isAdvertising && !!this._userOff, h = document.getElementById('nx-vis-off');
    btn.title = off ? _visOffText() : '';
    if (off && !h && btn.parentNode) { h = document.createElement('div'); h.id = 'nx-vis-off'; h.className = 'nx-vis-off'; h.setAttribute('role', 'status'); h.style.cssText = 'font-size:12px;opacity:.85;padding:4px 8px'; btn.parentNode.insertBefore(h, btn.nextSibling); }
    if (h) { h.textContent = off ? _visOffText() : ''; h.style.display = off ? '' : 'none'; }
  },
  updateScanButton() {
    var btn = this.elements.scanBtn;
    if (!btn) return;
    var panelActive = this.elements.panel && this.elements.panel.classList.contains('active');
    btn.style.display = panelActive ? 'flex' : 'none';
    if (this.isScanning) btn.classList.add('scanning');
    else btn.classList.remove('scanning');
    // 04-12: una búsqueda del USUARIO que acaba → la barra de «Agregar» puede decir «no se ve a nadie» (add_empty.js)
    if (this.isScanning) { this._userScanEmptyAt = 0; }
    else if (this._scanWasOn && !this._autoScanActive && (this._userScanWanted || 0) > Date.now()) { this._userScanEmptyAt = Date.now(); if (panelActive) { var sNb = this; setTimeout(function() { try { sNb.renderNewDeviceBar(); } catch (e) {} }, 0); } }
    this._scanWasOn = !!this.isScanning;
    // 29-11: la tarjeta «Cerca de ti» dice si está buscando (el radar late solo mientras busca: CSS .nx-add-near.on)
    var nearCard = btn.closest ? btn.closest('.nx-add-near') : null, nearSub = document.getElementById('nx-add-near-sub');
    if (nearCard) nearCard.classList.toggle('on', !!this.isScanning);
    if (nearSub) nearSub.textContent = this.isScanning ? t('add_near_on', 'Buscando… mantén esta pantalla abierta') : t('add_near_s', 'Busca teléfonos con Nexbeat a tu alrededor');
    if (panelActive) { this.renderPanelLists(); this.updateStatus(); } // (ronda 2771: el número de conectados, al día)
  },
  // Ronda 2771 (revisión, parte 4: interfaz): en "Agregar" no se rellenaban nunca "En línea ahora" ni la lista (decía "No
  // hay contactos" aunque los hubiera): tus contactos cerca y todos (los últimos agregados primero), con el buscador
  _panelMatch(name, id) {
    var q = this._panelQuery || '';
    return !q || (String(name || '') + ' ' + String(id || '')).toLowerCase().indexOf(q) >= 0;
  },
  // Ronda 2813 (pedido del dueño: «en la pantalla de contactos... solo quiero que se vean los que se escanean»): la
  // pantalla «Agregar contactos» YA NO muestra «En línea ahora» ni «Tus contactos» (esos viven en la pestaña Chats);
  // aquí solo los teléfonos NUEVOS que aparecen al escanear, que salen abajo en #ble-new-device (renderNewDeviceBar).
  // Esto invierte la ronda 2771 (que los metía aquí). Queda una pista en el área principal.
  renderPanelLists() {
    var strip = this.elements.onlineStrip, list = this.elements.contactsList;
    if (!list) return;
    var onlineLabel = document.getElementById('ble-online-label');
    var contactsLabel = document.getElementById('ble-contacts-label');
    if (strip) { strip.style.display = 'none'; strip.innerHTML = ''; }
    if (onlineLabel) onlineLabel.style.display = 'none';
    if (contactsLabel) contactsLabel.style.display = 'none';
    list.innerHTML = '';
    var hint = document.createElement('div');
    hint.className = 'ble-empty';
    hint.textContent = this.isScanning ? t('add_near_list_on', 'Los teléfonos que encuentre aparecerán aquí.')
      : t('add_near_list_off', 'Toca «Buscar» para encontrar teléfonos con Nexbeat cerca. Tus contactos están en Chats.');
    list.appendChild(hint);
  },
  toggleVisibility() {
    var self = this;
    if (self.isDummyMode) return Promise.resolve();
    var permsReady = false;
    if (window.ensureBLEPermissions) {
      return window.ensureBLEPermissions().then(function(result) { permsReady = result; }).catch(function() { permsReady = true; }).then(function() {
        if (!permsReady) return Promise.resolve();
        if (!self.nativePlugin) return Promise.resolve();
        var promise;
        if (self.isAdvertising) {
          if (_hasNativeMethod(self.nativePlugin, 'stopAdvertising')) promise = _safeNativeCall(self.nativePlugin, 'stopAdvertising', { user: true }); else promise = Promise.resolve();
          if (promise) return promise.then(function() { self.isAdvertising = false; self._userOff = true; self.updateVisibilityButton(); _showToast(_visOffText(), 'warn'); });
          self.isAdvertising = false;
        } else {
          if (_hasNativeMethod(self.nativePlugin, 'startAdvertising')) promise = _safeNativeCall(self.nativePlugin, 'startAdvertising', {}); else promise = Promise.resolve();
          if (promise) return promise.then(function() { self.isAdvertising = true; self._userOff = false; self.updateVisibilityButton(); });
          self.isAdvertising = true;
        }
        self.updateVisibilityButton();
        return Promise.resolve();
      }).catch(function(err) {});
    } else { permsReady = true; }
    if (!permsReady) return Promise.resolve();
    if (!self.nativePlugin) return Promise.resolve();
    var promise;
    if (self.isAdvertising) {
      if (_hasNativeMethod(self.nativePlugin, 'stopAdvertising')) promise = _safeNativeCall(self.nativePlugin, 'stopAdvertising', { user: true });
      if (promise) return promise.then(function() { self.isAdvertising = false; self._userOff = true; self.updateVisibilityButton(); _showToast(_visOffText(), 'warn'); });
      self.isAdvertising = false;
    } else {
      if (_hasNativeMethod(self.nativePlugin, 'startAdvertising')) promise = _safeNativeCall(self.nativePlugin, 'startAdvertising', {});
      if (promise) return promise.then(function() { self.isAdvertising = true; self._userOff = false; self.updateVisibilityButton(); });
      self.isAdvertising = true;
    }
    self.updateVisibilityButton();
    return Promise.resolve();
  },

  createDOM() {
    var self = this;
    var panel = document.createElement('div');
    panel.id = 'ble-panel';
    panel.innerHTML =
      '<div class="ble-header nx-page-head" style="position:relative;">' +
      '<button id="ble-panel-back" style="position:absolute;left:12px;top:50%;transform:translateY(-50%);width:38px;height:38px;border-radius:50%;background:linear-gradient(135deg,#00c8ff,#a855f7);border:none;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,200,255,0.3);transition:transform 0.15s ease;z-index:2;">' +
      '<svg viewBox="0 0 24 24" width="16" height="16" fill="#fff"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" transform="scale(-1,1) translate(-24,0)"/></svg>' +
      '</button>' +
      '<div class="contacts-title nx-page-title">' + t('add_contacts', 'Agregar contactos') + '</div>' +
      '</div>' +
      // 29-11 (dueño: «muy feo, muy complejo, no es intuitivo ni rápido»): tres tarjetas, una por manera de agregar —cerca, con un
      // enlace (WhatsApp/TikTok con su icono) y con su Nexbeat ID—; el buscador de tus contactos baja junto a «Tus contactos».
      '<div class="nx-add-wrap">' +
      '<div class="nx-add-card nx-add-near">' +
      '<div class="nx-add-radar" aria-hidden="true"><i></i><i></i><span>📡</span></div>' +
      '<div class="nx-add-txt"><div class="nx-add-h">' + t('add_near_t', 'Cerca de ti') + '</div>' +
      '<div class="nx-add-s" id="nx-add-near-sub">' + t('add_near_s', 'Busca teléfonos con Nexbeat a tu alrededor') + '</div></div>' +
      '<button id="ble-scan-btn" class="ble-btn-scan-round"></button>' +
      '</div>' +
      '<div class="nx-add-card">' +
      '<div class="nx-add-h">' + t('invite_title2', 'Invitar con un enlace') + '</div>' +
      '<div id="ble-invite-row" class="nx-add-apps">' +
      '<button id="ble-inv-whatsapp" data-inv="whatsapp" class="nx-add-app"><span class="nx-add-ico wa"><svg viewBox="0 0 24 24" width="26" height="26" fill="#fff" aria-hidden="true"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg></span>WhatsApp</button>' +
      '<button id="ble-inv-tiktok" data-inv="tiktok" class="nx-add-app"><span class="nx-add-ico tt"><svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" fill="#25F4EE" transform="translate(-0.8,-0.6)"/><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" fill="#FE2C55" transform="translate(0.8,0.6)"/><path d="M12.525.02c1.31-.02 2.61-.01 3.91-.02.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.15 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z" fill="#fff"/></svg></span>TikTok</button>' +
      '<button id="ble-inv-more" data-inv="more" class="nx-add-app"><span class="nx-add-ico more"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/></svg></span>' + t('invite_more2', 'Otra app') + '</button>' +
      '</div>' +
      '<div id="ble-invite-note" class="nx-add-s nx-add-note">' + t('invite_sub2', 'Manda un enlace: quien lo toque te manda una solicitud y tú decides si la aceptas. Vale 7 días y para una persona.') + '</div>' +
      '</div>' +
      '<div class="nx-add-card">' +
      '<div class="nx-add-h">' + t('add_by_id2', 'Con su Nexbeat ID') + '</div>' +
      '<div id="ble-addid-row" class="nx-add-idrow">' +
      '<input id="ble-addid-input" type="text" placeholder="' + t('ph_addid2', 'Su ID o su enlace (NX…)') + '" autocomplete="off" spellcheck="false" maxlength="600">' +
      '<button id="ble-addid-btn">' + t('add', 'Agregar') + '</button>' +
      '</div>' +
      '<div id="ble-addid-note" class="nx-add-s nx-add-note" style="min-height:1px;"></div>' +
      '</div>' +
      '</div>' +
      '<div id="ble-requests" style="display:none;">' +
      '<div class="ble-section-label">' + t('requests_for_you', 'Solicitudes para ti') + '</div>' +
      '<div id="ble-requests-list" style="padding:0 6px 6px;"></div>' +
      '</div>' +
      '<div id="ble-online-label" class="ble-section-label">' + t('online_now', 'En línea ahora') + '</div>' +
      '<div id="ble-online-strip" class="ble-online-strip"></div>' +
      '<div id="ble-contacts-label" class="ble-section-label">' + t('your_contacts', 'Tus contactos') + '</div>' +
      '<div class="ble-search-bar">' +
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>' +
      '<input id="ble-search-input" type="search" placeholder="' + t('ph_search_contact', 'Buscar por nombre o Nexbeat ID') + '" autocomplete="off" spellcheck="false">' +
      '</div>' +
      '<div id="ble-contacts-list" class="ble-contacts-list">' +
      '<div class="ble-empty"></div>' +
      '</div>' +
      '<div class="ble-bottom-bar">' +
      '<div id="ble-new-device" class="ble-new-device" style="display:none">' +
      '<span id="ble-new-device-name"></span>' +
      '<button id="ble-add-btn" class="ble-btn-add-small">+</button>' +
      '</div>' +
      '</div>' +
      '<div id="ble-status-bar" class="ble-status-bar"><span id="ble-status-text"></span></div>' +
      '<div id="ble-visible-note" style="font-size:11px;color:var(--nx-muted);text-align:center;padding:0 16px calc(8px + env(safe-area-inset-bottom,0px))"></div>';
    document.body.appendChild(panel);
    this.elements.panel = panel;
    var overlay = document.createElement('div');
    overlay.id = 'ble-overlay';
    document.body.appendChild(overlay);
    this.elements.overlay = overlay;
    var bottomNav = document.createElement('div');
    bottomNav.id = 'ble-bottom-nav';
    bottomNav.className = 'ble-bottom-nav';
    bottomNav.innerHTML =
      '<div class="ble-nav-item active" data-tab="chats">' +
      '<svg viewBox="0 0 24 24"><path d="M20 2H4c-1.1 0-2 .9-2 2v18l4-4h14c1.1 0 2-.9 2-2V4c0-1.1-.9-2-2-2z"/></svg>' +
      '<span>Chats</span>' +
      '</div>' +
      '<div class="ble-nav-item" data-tab="people">' +
      '<svg viewBox="0 0 24 24"><path d="M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z"/></svg>' +
      '<span>Gente</span>' +
      '</div>' +
      '<div class="ble-nav-item" data-tab="map">' +
      '<svg viewBox="0 0 24 24"><path d="M20.5 3l-.16.03L15 5.1 9 3 3.36 4.9c-.21.07-.36.25-.36.48V20.5c0 .28.22.5.5.5l.16-.03L9 18.9l6 2.1 5.64-1.9c.21-.07.36-.25.36-.48V3.5c0-.28-.22-.5-.5-.5zM15 19l-6-2.11V5l6 2.11V19z"/></svg>' +
      '<span>Mapa</span>' +
      '</div>' +
      '<div class="ble-nav-item" data-tab="profile">' +
      '<svg viewBox="0 0 24 24"><path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z"/></svg>' +
      '<span>Perfil</span>' +
      '</div>';
    document.body.appendChild(bottomNav);
    this.elements.bottomNav = bottomNav;
    this.elements.visibilityBtn = document.getElementById('ble-visibility-btn');
    this.elements.scanBtn = document.getElementById('ble-scan-btn');
    this.elements.contactsList = document.getElementById('ble-contacts-list');
    this.elements.onlineStrip = document.getElementById('ble-online-strip');
    this.elements.newDeviceBar = document.getElementById('ble-new-device');
    this.elements.newDeviceName = document.getElementById('ble-new-device-name');
    this.elements.addBtn = document.getElementById('ble-add-btn');
    this.elements.statusBar = document.getElementById('ble-status-bar');
    this.elements.statusText = document.getElementById('ble-status-text');
    this.elements.mainContactsList = document.getElementById('main-contacts-list');
    this.elements.mainOnlineStrip = document.getElementById('main-contacts-online-strip');
    this.elements.mainEmptyMsg = document.getElementById('main-contacts-empty-msg');
    var fabBtn = document.createElement('button');
    fabBtn.id = 'ble-fab-btn';
    fabBtn.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>'; // 26-11 (dueño): el + (la burbuja de mensaje no tiene relación con agregar)
    fabBtn.setAttribute('aria-label', t('add_contacts', 'Agregar contactos')); fabBtn.title = t('add_contacts', 'Agregar contactos');
    fabBtn.style.cssText = 'position:fixed;bottom:80px;right:16px;width:56px;height:56px;border-radius:50%;background:linear-gradient(135deg,#00c8ff,#a855f7);border:none;cursor:pointer;display:flex;align-items:center;justify-content:center;z-index:2147483643;box-shadow:0 4px 15px rgba(0,200,255,0.3);transition:transform 0.15s ease;';
    // 3222 (dueño 17-11: «el botón de agregar puede también servir para crear un grupo»): si hay menú (groups_ui.js), pregunta qué hacer
    fabBtn.addEventListener('click', function() { self.togglePanel(); }); // 26-11 (dueño): sin menú; «Crear grupo» vive solo en los ⋮ del contacto
    fabBtn.addEventListener('mousedown', function() { this.style.transform = 'scale(0.92)'; });
    fabBtn.addEventListener('mouseup', function() { this.style.transform = 'scale(1)'; });
    fabBtn.addEventListener('touchstart', function() { this.style.transform = 'scale(0.92)'; });
    fabBtn.addEventListener('touchend', function() { this.style.transform = 'scale(1)'; });
    document.body.appendChild(fabBtn);
    this.elements.fabBtn = fabBtn;
  },

  setupEventListeners() {
    var self = this;
    this.elements.overlay.addEventListener('click', function() { self.togglePanel(); });
    this.elements.scanBtn.addEventListener('click', function() { guiaAviso('cerca'); self.toggleScan(); }); // ya sabe buscar cerca: la guía se salta ese paso
    this.elements.addBtn.addEventListener('click', function() { conNombre(self).then(function(ok) { if (ok) self._addNewDevice(); }); }); // 05-12: seguro del nombre
    // Ronda 2779 (pedido del dueño): agregar por NEXO ID a alguien que está lejos (solicitud por internet) + bandeja
    var addIdBtn = document.getElementById('ble-addid-btn'), addIdInput = document.getElementById('ble-addid-input'), addNote = document.getElementById('ble-addid-note');
    var doAddId = function() {
      if (!addIdInput) return;
      var v = String(addIdInput.value || '').trim().toUpperCase();
      if (!v) return;
      // si pegó un mensaje entero ("Agrégame… ID: NX…") o un enlace de invitación (3129), saca el ID y el código
      var inv = parseInvite(v), code = '', x = '';
      if (inv) { v = inv.id.toUpperCase(); code = inv.code; x = inv.x || ''; }
      // seguridad 07-12: lo del enlace que abrió la app (su clave y el secreto) si es el mismo ID y código
      if (!x && code && self._invX && self._invX.id === v && self._invX.code === code) x = self._invX.x;
      if (addNote) { addNote.style.color = ''; addNote.textContent = t('add_sending', 'Enviando solicitud…'); }
      if (typeof self.addByNexoId !== 'function') { if (addNote) addNote.textContent = t('add_unsupported', 'Esta versión no lo permite.'); return; }
      conNombre(self).then(function(ok) { if (!ok) { if (addNote) addNote.textContent = ''; return Promise.reject(null); } return self.addByNexoId(v, code, x); }).then(function() {
        addIdInput.value = '';
        if (addNote) { addNote.style.color = 'var(--nx-cyan)'; addNote.textContent = t('ble_req_sent', 'Solicitud enviada a {id}. Aparecerás cuando la acepte.').replace(/\{id\}/g, v); }
      }).catch(function(e) { if (e === null) return; if (addNote) { addNote.style.color = '#ff8a80'; addNote.textContent = (e && e.message) || t('ble_req_fail', 'No se pudo enviar la solicitud.'); } });
    };
    // 3129: invitar por WhatsApp / TikTok / el menú del teléfono (una invitación nueva por toque: código de un uso, 7 días)
    ['whatsapp', 'tiktok', 'more'].forEach(function(k) {
      var b = document.getElementById('ble-inv-' + k);
      if (!b) return;
      b.addEventListener('click', function() {
        shareInvite(k, self.localNexoId, self.localDeviceName).then(function(via) {
          if (via === 'copiado') _showToast(t('invite_copied', 'Invitación copiada: pégala donde quieras.'), 'info');
        }).catch(function(e) { _showToast((e && e.message) || t('invite_copied', 'Invitación copiada: pégala donde quieras.'), 'info'); });
      });
    });
    // 3129: la app se abrió con un enlace de invitación (nativo onInviteLink → nexo:invite): «Agregar» abierto con su ID puesto
    if (typeof window !== 'undefined' && window.addEventListener) {
      var onInvite = function(e) {
        var d = (e && e.detail) || {}, id = String(d.id || '').toUpperCase();
        self._pendingInvite = null;
        if (!/^NX[0-9A-Z]{8}$/.test(id) || !addIdInput) return;
        self._invX = d.x && d.code ? { id: id, code: String(d.code).toUpperCase(), x: d.x } : null; // seguridad 07-12
        if (d.code && invitacionLlego(d)) return; // DOC2 #3: con código, «X te está esperando» y un toque (primeros.js)
        if (!self.elements.panel.classList.contains('active')) self.togglePanel();
        addIdInput.value = id + (d.code ? '-' + d.code : '');
        if (addNote) { addNote.style.color = 'var(--nx-cyan)'; addNote.textContent = t('invite_opened', 'Te invitó {id}: toca «Agregar» para mandarle la solicitud.').replace(/\{id\}/g, id); }
      };
      window.addEventListener('nexo:invite', onInvite);
      if (self._pendingInvite) onInvite({ detail: self._pendingInvite }); // llegó antes de que existiera la pantalla
    }
    if (addIdBtn) addIdBtn.addEventListener('click', doAddId);
    if (addIdInput) addIdInput.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); doAddId(); } });
    if (typeof window !== 'undefined' && window.addEventListener) {
      window.addEventListener('nexo:ble:reqIncoming', function(e) {
        self.renderRequests();
        self.renderContactsList(); // #dueño 04-11: que el aviso de la solicitud salga en la LISTA (antes solo dentro de «Agregar» → si no entrabas ahí, no te enterabas)
        // 3190 (dueño 17-11): en el idioma de la app y sin voseo; solo cuando LLEGA una (aceptar o eliminar también avisan, sin id, y
        // salía «Alguien quiere agregarte»)
        try {
          var d = (e && e.detail) || {};
          if (d.id) { var nm = d.name || String(d.id).toUpperCase(), put = function() { return nm; }; _showToast(d.acc ? t('req_toast_acc', '✅ {name} aceptó tu solicitud — confírmala en «Solicitudes para ti»').replace(/\{name\}/g, put) : t('req_toast', '👋 {name} quiere agregarte — mira «Solicitudes para ti»').replace(/\{name\}/g, put), 'info'); }
        } catch (x) {}
      });
      // Invitación a grupo (24-11): aviso y a «Solicitudes para ti»
      window.addEventListener('nexo:groups:invite', function(e) {
        self.renderRequests(); self.renderContactsList();
        try { var d = (e && e.detail) || {}; var who = (self.groups && d.by) ? self.groups.memberName(d.by) : ''; _showToast(t('grp_inv_toast', '👥 {name} te agregó a «{group}» — acepta o rechaza en «Solicitudes para ti»').replace('{name}', function() { return who || '?'; }).replace('{group}', function() { return d.name || ''; }), 'info'); } catch (x) {}
      });
      window.addEventListener('nexo:ble:reqAccepted', function(e) {
        self.renderRequests(); self.renderContactsList();
        if (addNote) { addNote.style.color = 'var(--nx-cyan)'; addNote.textContent = t('add_accepted', '{name} te aceptó. Ya están conectados.').replace(/\{name\}/g, (e.detail && (e.detail.name || e.detail.id)) || t('add_your_contact', 'Tu contacto')); }
      });
    }
    // Ronda 2771 (revisión, parte 4): el buscador de "Agregar" filtra tus contactos y los teléfonos encontrados
    var searchInput = document.getElementById('ble-search-input');
    if (searchInput) searchInput.addEventListener('input', function() {
      self._panelQuery = String(searchInput.value || '').trim().toLowerCase();
      self.renderPanelLists();
      self.renderNewDeviceBar();
    });
    var backBtn = document.getElementById('ble-panel-back');
    if (backBtn) {
      backBtn.addEventListener('click', function() {
        self.elements.panel.classList.remove('active');
        self.elements.overlay.classList.remove('active');
        self.updateScanButton();
      });
    }
    var navItems = this.elements.bottomNav.querySelectorAll('.ble-nav-item');
    navItems.forEach(function(item) {
      item.addEventListener('click', function() {
        navItems.forEach(function(n) { n.classList.remove('active'); });
        item.classList.add('active');
        var tab = item.dataset.tab;
        if (tab === 'people') self.togglePanel();
        else if (tab === 'profile') {
          // v6.1.10: Perfil con el registro de diagnóstico (main.js)
          _safeDispatchEvent('nexo:ui:profile', {});
          navItems.forEach(function(n) { n.classList.toggle('active', n.dataset.tab === 'chats'); });
        }
        else if (tab === 'chats') {
          self.elements.panel.classList.remove('active');
          self.elements.overlay.classList.remove('active');
        }
      });
    });
    window.addEventListener('nexo:ble:sendReadReceipt', function(e) {
      try {
        var d = e.detail || {};
        if (!d.nexoId || !d.msgId) return;
        var nxR = _normId(d.nexoId);
        var devId = self._resolveDeviceIdForNexoId(d.nexoId);
        var stR = devId ? self._getDeviceState(devId) : {};
        var directR = stR.state === BLE_STATES.READY_TO_CHAT || stR.state === BLE_STATES.NOTIFICATIONS_READY;
        // Jump: sin enlace directo, la confirmación de lectura va dirigida por las rutas
        if (!directR && self.relay && self.relay.relayHop(d.nexoId)) {
          if (self.ackSystem && self.ackSystem.sendReadReceipt) self.ackSystem.sendReadReceipt(null, d.msgId, nxR);
          return;
        }
        // Ronda 2827 (informe del dueño: por Bluetooth el ✓✓ de «leído» no se ponía azul): el acuse de lectura es un
        // paquete de control de un solo intento; si el enlace no está listo al leer (se cayó, aún reconectando) se perdía.
        // 3178 (ciudad 17-11): ya no se deja en la cola de un Bluetooth caído ni espera solo a que vuelva el Bluetooth: el sistema
        // de acuses lo manda por el camino que haya (su buzón de internet, Jump…) o lo apunta y lo reintenta al volver un camino
        // (ble_ack queueReceipt/flushReceipts). Un acuse duplicado es inofensivo: el emisor lo deduplica por tipo+id.
        if (!self.ackSystem) return;
        if (!directR || !devId) { if (self.ackSystem.queueReceipt) self.ackSystem.queueReceipt('read_receipt', nxR, d.msgId); return; }
        if (self.ackSystem.sendReadReceipt) self.ackSystem.sendReadReceipt(devId, d.msgId);
      } catch (err) {}
    });
    // Ronda 2827: al reconectar con un contacto, reenviar los acuses que quedaron sin salir (3178: los de cualquier camino; también
    // los pide cada evento de enlace por _resendPendingMessages)
    window.addEventListener('nexo:ble:peerReady', function(e) {
      try {
        var nxP = _normId((e.detail && e.detail.nexoId) || '');
        if (nxP && self.ackSystem && typeof self.ackSystem.flushReceipts === 'function') self.ackSystem.flushReceipts(nxP, 'Bluetooth listo');
      } catch (err) {}
    });
    // 3176: contacto recién creado cuyo kx (fx: entiende reacciones, editar, eliminar para todos…) llegó antes de serlo
    window.addEventListener('nexo:ble:contactAdded', function(e) {
      try { var nxA = e && e.detail && e.detail.nexoId; if (nxA && typeof self._applyFxKnown === 'function') self._applyFxKnown(nxA); } catch (err) {}
    });
    window.addEventListener('nexo:ble:closeChat', function() {
      self._activeChatDeviceId = null;
      self._activeChatDeviceIdNative = null;
      self.updateBadge();
      if (self.elements.fabBtn) self.elements.fabBtn.style.display = 'flex';
      if (self.elements.bottomNav) self.elements.bottomNav.style.display = 'flex';
      if (self.elements.panel) self.elements.panel.classList.remove('active');
      if (self.elements.overlay) self.elements.overlay.classList.remove('active');
      self.renderContactsList();
      self.renderOnlineStrip();
    });
    window.addEventListener('nexo:ble:openChat', function() {
      if (self.elements.fabBtn) self.elements.fabBtn.style.display = 'none';
      if (self.elements.bottomNav) self.elements.bottomNav.style.display = 'none';
      var rm = document.querySelector('.ble-contact-menu'); if (rm) rm.remove(); // revisión visual 28-11: el menú ⋮ de la lista no queda encima del chat
    });
    // 3196 (dueño 17-11: «falta el botón para buscar contactos en la pantalla Contactos»): la lupa de la cabecera (contacts_search.js)
    installContactSearch(self);
  },

  togglePanel() {
    this.elements.panel.classList.toggle('active');
    this.elements.overlay.classList.toggle('active');
    // Ronda 2755: con "Agregar" abierto se anuncia el NEXO ID (los demás pueden encontrarte); al cerrar, código rotativo
    if (typeof this.setVisible === 'function') this.setVisible(this.elements.panel.classList.contains('active'));
    if (this.elements.panel.classList.contains('active')) {
      agAbrir(); // chico 9: lo ya visto antes de abrir cuenta como visto en +0
      if (this.foundDevices) this.foundDevices.forEach(function(d, k) { agEtapa(k, 'visto', 'ya_antes'); });
      this.newDevicesCount = 0;
      this.updateBadge();
      this._panelQuery = '';
      var si = document.getElementById('ble-search-input');
      if (si) si.value = '';
      this.renderContactsList();
      this.renderOnlineStrip();
      this.renderPanelLists();
      this.renderNewDeviceBar();
      this.renderRequests(); // ronda 2779: solicitudes de alta por ID pendientes
      var self = this;
      // #dueño 08-11 (scan rápido, paso 1): al ABRIR «Agregar» arranca un escaneo con PRIORIDAD DEL USUARIO (inmediato),
      // NO el auto-escaneo de fondo que lleva un throttle de 8 s (si acababa de escanear, abrir «Agregar» no hacía NADA
      // hasta 8 s después → «abro y no veo nada»). El camino del usuario no pasa por ese throttle: arranca al toque.
      setTimeout(function() { self._startUserScan(); }, 150);
    } else agResumen(); // chico 9: al cerrar, dónde se quedó cada uno
    this.updateScanButton();
  },

  // 3190 (dueño 17-11: «hay que poner esa notificación: hay un contacto que te quiere agregar»): tocar el aviso del teléfono de una
  // solicitud (destino nexo_requests, main_chats.js) abre «Agregar» en «Solicitudes para ti» (como el cartel de la lista)
  openRequests() {
    if (!this.elements || !this.elements.panel) return false;
    if (!this.elements.panel.classList.contains('active')) this.togglePanel();
    else this.renderRequests();
    try { var box = document.getElementById('ble-requests'); if (box && box.style.display !== 'none' && box.scrollIntoView) box.scrollIntoView({ block: 'start' }); } catch (e) {}
    return true;
  },

  // #dueño 08-11 (scan rápido): arranca YA un escaneo con prioridad del usuario. Si ya hay uno en curso (p. ej. uno de
  // fondo), lo ADOPTA como del usuario (no deja que el temporizador automático lo corte a los 6 s) en vez de arrancar otro.
  // El límite de Android (5/30 s) y el diferido si la ventana está llena siguen intactos (es el mismo camino del usuario).
  _startUserScan() {
    var self = this;
    if (self.isDummyMode || !self.nativePlugin) return Promise.resolve();
    // M1c paso B: si ya hay un escaneo (p. ej. de fondo), el pedido del usuario entra en él y lo ALARGA a sus 15 s (el nativo no lo reinicia)
    if (self.isScanning) return self._userScanRequest();
    // b (12-12): nunca por el ALTERNAR (_doToggleScan): si mientras se piden permisos arranca uno de fondo, lo apagaba
    var perms = window.ensureBLEPermissions ? window.ensureBLEPermissions().catch(function() { return true; }) : Promise.resolve(true);
    return perms.then(function(ok) { if (!ok) return; try { self.renderNewDeviceBar(); } catch (e) {} return self._userScanRequest(); }); // sin aviso «nadie cerca» viejo (agregarvacio V2)
  },

  // M1c paso B (06-12): «Buscar» / «Agregar» PIDE al único escáner del proceso (who 'usuario': salta las esperas de los demás y tiene el
  // 5.º hueco del cupo de Android; nunca un 6.º). Si no cabe aún, el nativo lo arranca SOLO en cuanto quepa (la app ya no reintenta).
  _userScanRequest() {
    var self = this;
    if (!_hasNativeMethod(self.nativePlugin, 'startScan')) { self.isScanning = true; self.updateScanButton(); return Promise.resolve(); }
    self._autoScanActive = false; // escaneo del usuario
    self._userScanWanted = Date.now() + 20000;
    // Build 2838: con filtro NEXO siempre (el controlador descarta el ruido de una multitud antes de llegar a la app)
    return scanPedir('agregar', 0, function() { return _safeNativeCall(self.nativePlugin, 'startScan', { filtered: true, who: 'usuario' }); }).then(function(r) {
      if (r && r.started === false) {
        if (!(Number(r.retryInMs) > 0)) { try { _showToast(t('scan_unsupported', 'Este teléfono no puede buscar por Bluetooth ahora mismo.'), 'warn'); } catch (e) {} return; }
        var w = Number(r.retryInMs) || 0;
        console.log('[BLEInterface] «Buscar» espera ' + Math.round(w / 1000) + ' s (' + (r.motivo || 'turno') + '): el nativo la arranca sola'); // i18n-ok: registro
        try { _showToast('Buscando en un momento…', 'info'); } catch (e) {}
        self._userScanWanted = Date.now() + w + 20000;
        return;
      }
      self.isScanning = true;
      self._autoScanActive = false;
      self.updateScanButton();
      // Ronda 2766: el nativo avisa al parar (onScanStopped); si no avisa (versión anterior), se da por parada igual
      clearTimeout(self._userScanTimer);
      self._userScanTimer = setTimeout(function() { if (self.isScanning && !self._autoScanActive) { self.isScanning = false; self.updateScanButton(); } }, 16000);
    }).catch(function(e) { self._userScanFallo(e); }); // F-34: Bluetooth apagado → el aviso de siempre
  },

  _executeToggleScan() {
    var self = this;
    if (self.isScanning) {
      if (_hasNativeMethod(self.nativePlugin, 'stopScan')) {
        return scanSoltar('agregar', function() { return _safeNativeCall(self.nativePlugin, 'stopScan', { who: 'usuario' }); }).then(function() { // s21-fx-dueños: no corta a «Buscar a…» ni a la recuperación
          self.isScanning = false;
          self.updateScanButton();
          self.updateStatus();
        });
      }
      self.isScanning = false;
      self.updateScanButton();
      self.updateStatus();
      return Promise.resolve();
    } else {
      self.foundDevices.clear();
      self.renderContactsList();
      self.renderNewDeviceBar();
      self.renderOnlineStrip();
      return self._userScanRequest();
    }
  },

  _doToggleScan() {
    var self = this;
    var permsReady = false;
    if (window.ensureBLEPermissions) {
      return window.ensureBLEPermissions().then(function(result) { permsReady = result; }).catch(function() { permsReady = true; }).then(function() {
        if (!permsReady) return Promise.resolve();
        return self._executeToggleScan();
      }).catch(function(err) {
        self._scanOn(false); // el botón también
        console.warn('[BLEInterface] «Buscar» falló: ' + (err && err.message)); // i18n-ok: registro (F-34: no callarlo)
      });
    } else { permsReady = true; }
    if (!permsReady) return Promise.resolve();
    return self._executeToggleScan();
  },

  toggleScan() {
    var self = this;
    if (self.isDummyMode) return Promise.resolve();
    if (self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'isBluetoothEnabled')) {
      return _safeNativeCall(self.nativePlugin, 'isBluetoothEnabled', {})
        .then(function(btState) {
          if (!btState || !btState.enabled) {
            btOffAviso(self); // dueño 05-12: aviso con «Activar Bluetooth»; al encenderse busca sola (bt_aviso.js)
            return Promise.resolve();
          }
          return self._doToggleScan();
        }).catch(function() { return self._doToggleScan(); });
    }
    return self._doToggleScan();
  },

  renderOnlineStrip() {
    var self = this;
    var strip = this.elements.mainOnlineStrip;
    if (!strip) return;
    strip.innerHTML = '';
    var contacts = _getBLEContacts();
    var now = Date.now();
    var STRIP_MS = (typeof window !== 'undefined' && Number(window.NEXO_STRIP_MS)) || 60000;
    // Ronda 2784 (pedido del dueño): la franja de conectados NO parpadea. Un contacto entra solo si lleva >=60s en
    // línea y se quita solo si lleva >=60s sin conexión (histéresis): se ignora cualquier cambio de estado que dure
    // menos de 60s, así que un corte breve (p. ej. tras 15s en línea) no lo hace desaparecer.
    var deb = this._stripDeb || (this._stripDeb = {});
    var onlineContacts = contacts.filter(function(c) {
      var nx = _normId(c.nexoId || c.deviceUUID);
      var live = !!c.online && (now - (c.lastSeen || 0)) < 60000;
      var s = deb[nx] || (deb[nx] = { on: false, liveSince: live ? now : 0, deadSince: live ? 0 : now });
      if (live) { if (!s.liveSince) s.liveSince = now; s.deadSince = 0; if (!s.on && now - s.liveSince >= STRIP_MS) s.on = true; }
      else { if (!s.deadSince) s.deadSince = now; s.liveSince = 0; if (s.on && now - s.deadSince >= STRIP_MS) s.on = false; }
      return s.on;
    });
    // Re-evaluar cada 10s para que las transiciones (aparecer/quitarse al cruzar el minuto) se cumplan sin un evento nuevo
    if (!this._stripTimer && typeof setInterval === 'function') this._stripTimer = setInterval(function() { try { self.renderOnlineStrip(); } catch (e) {} }, 10000);
    if (onlineContacts.length === 0) { strip.style.display = 'none'; return; }
    strip.style.display = 'flex';
    onlineContacts.forEach(function(contact) {
      var uuid = _normId(contact.nexoId || contact.deviceUUID);
      var item = document.createElement('div');
      item.className = 'ble-online-item';
      var initials = _getInitials(contact.name);
      var gradClass = _getGradientForUUID(uuid);
      item.innerHTML = '<div class="ble-online-avatar ' + gradClass + '"><span></span><div class="ble-online-dot"></div></div><span class="ble-online-name"></span>';
      item.querySelector('.ble-online-avatar span').textContent = initials;
      paintAvatar(item.querySelector('.ble-online-avatar'), uuid, item.querySelector('.ble-online-avatar span')); // ronda 2765: foto de perfil
      item.querySelector('.ble-online-name').textContent = contact.name || '';
      item.addEventListener('click', function() { self.openChat(uuid); });
      strip.appendChild(item);
    });
  },

  // Ronda 2779: bandeja de solicitudes de contacto por ID (aceptar / eliminar). Se oculta si no hay ninguna.
  renderRequests() {
    var self = this;
    var box = document.getElementById('ble-requests'), list = document.getElementById('ble-requests-list');
    if (!box || !list || typeof self.pendingRequests !== 'function') return;
    var reqs = self.pendingRequests() || [];
    var invs = (self.groups && typeof self.groups.invitations === 'function') ? self.groups.invitations() : []; // invitación a grupo (24-11)
    if (!reqs.length && !invs.length) { box.style.display = 'none'; list.innerHTML = ''; return; }
    box.style.display = '';
    list.innerHTML = '';
    invs.forEach(function(g) { list.appendChild(self._groupInviteRow(g)); });
    reqs.forEach(function(req) { list.appendChild(requestRow(self, req)); }); // 28-11: la fila vive en req_cards.js (también arriba de la lista)
  },

  // Invitación a grupo (dueño 24-11): la fila con Aceptar / Rechazar (group_invite_row.js)
  _groupInviteRow(g) { return groupInviteRow(this, g); },

  // 28-11 (dueño): las solicitudes salen ARRIBA de la lista de chats con Aceptar / Rechazar (req_cards.js); aceptar abre el chat
  _prependReqBanner(list) { var self = this; prependReqCards(self, list, function(g) { return self._groupInviteRow(g); }); },

  renderContactsList() {
    var self = this;
    var now = Date.now();
    if (self._contactsRenderTimer) return;
    var wait = 300 - (now - (self._lastContactsRender || 0));
    if (wait <= 0) { self._renderContactsListNow(); return; }
    self._contactsRenderTimer = setTimeout(function() { self._contactsRenderTimer = null; self._renderContactsListNow(); }, wait);
  },

  _renderContactsListNow() {
    var self = this;
    self._lastContactsRender = Date.now();
    var list = this.elements.mainContactsList;
    if (!list) return;
    list.innerHTML = '';
    // 3196 (dueño 17-11): con el buscador de Contactos abierto y algo escrito, solo lo que coincide (contacts_search.js). Se
    // aplica aquí, en el dibujo, para que siga puesto cuando la lista se redibuja sola (mensaje nuevo, alguien se conecta).
    var csq = contactSearchQuery();
    // #dueño 04-11: si hay solicitudes de contacto esperando, avisarlo EN LA LISTA (banner arriba de todo) para que no
    // queden escondidas dentro de «Agregar». Tocarlo abre ese panel (donde se aceptan/eliminan). (3196: buscando, no)
    if (!csq) self._prependReqBanner(list);
    var contacts = _getBLEContacts();
    var seenNexoIds = {};
    var deduped = [];
    contacts.forEach(function(c) {
      var nid = _normId(c.nexoId || c.deviceUUID);
      if (!nid) return;
      if (!seenNexoIds[nid]) { seenNexoIds[nid] = true; deduped.push(c); }
      else {
        var existing = deduped.find(function(d) { return _normId(d.nexoId || d.deviceUUID) === nid; });
        if (existing && (c.lastSeen || 0) > (existing.lastSeen || 0)) {
          existing.name = c.name || existing.name;
          existing.lastSeen = c.lastSeen;
          existing.online = c.online;
          existing.lastMessage = c.lastMessage || existing.lastMessage;
          existing.lastMessageAt = Math.max(existing.lastMessageAt || 0, c.lastMessageAt || 0);
          existing.unreadCount = Math.max(existing.unreadCount || 0, c.unreadCount || 0);
          existing.deviceId = c.deviceId || existing.deviceId;
        }
      }
    });
    contacts = deduped;
    // Ronda 2758: los grupos en la misma lista (groups.js)
    var groupRows = self.groups ? self.groups.all().map(function(g) {
      return { nexoId: g.id, name: '👥 ' + g.name, lastMessage: g.lastMessage || '', lastMessageAt: g.lastMessageAt || 0, addedAt: g.createdAt || 0, unreadCount: g.unreadCount || 0, isGroup: true };
    }) : [];
    contacts = contacts.concat(groupRows);
    // Dueño 01-12 (contacts_listview.js): los quitados hasta su próximo mensaje y los archivados no salen; con la cajita, solo archivados
    var _lvId = function(c) { return _normId(c.nexoId || c.deviceUUID); }, _lvv = archivedView();
    paintArchiveBox(archivedUnread(contacts, _lvId)); var _lvAll = contacts.length;
    contacts = listViewFilter(contacts, _lvId, !!csq);
    if (_lvv) { var lvh = document.createElement('div'); lvh.id = 'nx-lv-head'; lvh.textContent = t('lv_box_title', 'Archivados · no avisan. Toca la caja para volver'); list.innerHTML = ''; list.appendChild(lvh); }
    if (contacts.length === 0) {
      list.innerHTML = '';
      if (!csq) self._prependReqBanner(list); // sin contactos todavía, pero la solicitud pendiente igual tiene que avisarse
      if (!csq && !_lvv) guiaFila(list); // dueño 05-12: el chat «Nexbeat» (guía interactiva) fijo arriba
      if (this.elements.mainEmptyMsg && !_lvAll) { listaVacia(this.elements.mainEmptyMsg); this.elements.mainEmptyMsg.classList.add('visible'); } // DOC2 #6 (01-12: no si solo están quitados o archivados)
      this.renderOnlineStrip();
      return;
    }
    if (this.elements.mainEmptyMsg) this.elements.mainEmptyMsg.classList.remove('visible');
    if (!csq && !_lvv) guiaFila(list); // dueño 05-12: el chat «Nexbeat» (guía interactiva) fijo arriba, antes de los chats
    // 3196: por nombre sin acentos ni mayúsculas, o por un trozo del NEXO ID (con o sin «NX»); los grupos, por su nombre. Se filtra
    // antes de ordenar: lo que queda sale en el mismo orden que en la lista completa (fijados, nuevo, el más reciente arriba).
    if (csq) {
      contacts = contacts.filter(function(c) { return _csMatch(csq, c.isGroup ? String(c.name || '').replace(/^👥 /, '') : c.name, _normId(c.nexoId || c.deviceUUID), c.isGroup); });
      if (!contacts.length) {
        var nm = document.createElement('div');
        nm.id = 'main-contacts-nomatch';
        nm.textContent = t('contacts_no_match', 'Ningún contacto coincide');
        list.appendChild(nm);
      }
    }
    var pinned = _getPinnedContacts();
    contacts.sort(function(a, b) {
      var aPinned = pinned.indexOf(_normId(a.nexoId || a.deviceUUID)) >= 0 ? 1 : 0;
      var bPinned = pinned.indexOf(_normId(b.nexoId || b.deviceUUID)) >= 0 ? 1 : 0;
      if (aPinned !== bPinned) return bPinned - aPinned;
      // v6.1.11: recién agregados (dueño 22-12: por cualquier camino), arriba hasta abrir su chat o el primer mensaje
      // #dueño 08-11 (hueco del 2955): solo flota «nuevo» si NO tiene NINGÚN mensaje. Un contacto que ya cruzó un mensaje
      // (lastMessageAt>0) nunca flota, aunque le haya quedado la marca isNewShared vieja de una build anterior (donde solo
      // se limpiaba al ABRIR el chat) — por eso vivo Y03 (06:44) salía clavado arriba de Galaxy («Ahora») en la 2965.
      var aNew = (a.isNewShared && !a.lastMessageAt) ? 1 : 0, bNew = (b.isNewShared && !b.lastMessageAt) ? 1 : 0;
      if (aNew !== bNew) return bNew - aNew;
      // v6.1.8: por último mensaje; sin mensajes, por fecha de alta (estable)
      var d = (b.lastMessageAt || 0) - (a.lastMessageAt || 0);
      if (d !== 0) return d;
      d = (b.addedAt || 0) - (a.addedAt || 0);
      if (d !== 0) return d;
      return String(a.name || '').localeCompare(String(b.name || ''));
    });
    paintInParts(list, contacts, function(list, contact, index) { // EDC cambio 7: por partes (contacts_chunks.js)
      var uuid = _normId(contact.nexoId || contact.deviceUUID);
      var initials = _getInitials(contact.name);
      var gradClass = _getGradientForUUID(uuid);
      var lastMsg = contact.isGroup ? (contact.lastMessage || 'Grupo') : contact.lastMessage || _viasLista(uuid, contact.isNewShared);
      var timeStr = _formatTime(contact.lastMessageAt);
      var unread = unreadN(contact.unreadCount);
      var row = document.createElement('div');
      row.className = 'ble-contact-row' + ((contact.isNewShared && !contact.lastMessageAt) ? ' ble-contact-new' : '');
      row.addEventListener('click', function(e) {
        if (e.target.closest('.ble-contact-menu') || e.target.closest('.ble-contact-avatar')) return;
        self.openChat(uuid);
      });
      var avatar = document.createElement('div');
      avatar.className = 'ble-contact-avatar ' + gradClass;
      avatar.textContent = initials;
      if (!contact.isGroup) paintAvatar(avatar, uuid); // ronda 2765: foto de perfil
      else { var gph = window.NEXO_groupPhoto && window.NEXO_groupPhoto(uuid); if (gph) { avatar.style.backgroundImage = 'url("' + gph + '")'; avatar.style.backgroundSize = 'cover'; avatar.classList.add('nx-has-photo'); avatar.textContent = ''; } } // 22-11 (COLA 4b, G6): foto del grupo
      // Dueño 08-12: tocar la FOTO abre las opciones del chat (lo que antes hacía el botón ⋮, que ya no está); tocar el resto de la
      // fila entra al chat. Ver la foto en grande (ronda 2797) pasa a ser la primera opción del menú («Ver foto»), si tiene foto.
      avatar.setAttribute('role', 'button'); avatar.setAttribute('aria-label', t('chat_opts', 'Opciones del chat'));
      avatar.addEventListener('click', function(e) {
        e.stopPropagation();
        if (contact.isGroup && typeof window.NEXO_openGroupMenu === 'function') { window.NEXO_openGroupMenu(uuid); return; }
        self._toggleContactMenu(uuid, avatar);
      });
      row.appendChild(avatar);
      var info = document.createElement('div');
      info.className = 'ble-contact-info';
      // v6.1.11: texto, no HTML (nombres y mensajes vienen de otros teléfonos)
      var nameDiv = document.createElement('div'); nameDiv.className = 'ble-contact-name'; nameDiv.textContent = contact.name || '';
      var msgDiv = document.createElement('div'); msgDiv.className = 'ble-contact-msg'; msgDiv.textContent = lastMsg;
      info.appendChild(nameDiv); info.appendChild(msgDiv);
      row.appendChild(info);
      var meta = metaRow(document, timeStr, unread); // S24: sin innerHTML
      row.appendChild(meta);
      attachRowSwipe(row, uuid); // dueño 01-12: de izquierda a derecha = quitar de la lista hasta el próximo mensaje
      if (contact.isGroup && typeof window.__nexoMarkCcRow === 'function') { try { window.__nexoMarkCcRow(row, uuid); } catch (e) {} } // 03-12 (dueño): el grupo en modo concierto, en ámbar
      markMutedRow(row, uuid); // 3219: altavoz tachado junto al nombre y el número en gris si está silenciado
      list.appendChild(row);
      if (index < contacts.length - 1) {
        var divider = document.createElement('div');
        divider.className = 'ble-divider';
        list.appendChild(divider);
      }
    }, self);
    this.renderOnlineStrip();
    if (this.elements.panel && this.elements.panel.classList.contains('active')) this.renderPanelLists();
  },

  _toggleContactMenu(uuid, btn) {
    var self = this;
    var existing = document.querySelector('.ble-contact-menu');
    if (existing) { existing.remove(); return; }
    var menu = document.createElement('div');
    menu.className = 'ble-contact-menu';
    var isPinned = _isPinned(uuid);
    // Ronda 2771: "Cambiar nombre" (el nombre del chat ya se podía tocar y cambiar, pero nada lo decía)
    // 26-11 (dueño, estilo parejo): los mismos iconos de línea que el menú del chat (chat_sheet.js) en vez de emojis; «Eliminar» (peligro) al final
    var _mi = function(action, svgPath, label, cls) { return '<div class="ble-menu-item' + (cls ? ' ' + cls : '') + '" data-action="' + action + '"><span class="mm-ico" aria-hidden="true">' + sheetSvg(svgPath.charAt(0) === '<' ? svgPath : '<path d="' + svgPath + '"/>', 19) + '</span><span>' + _escMenu(label) + '</span></div>'; };
    var _P = { pin: 'M12 17v5M5 17h14l-2-4V5H7v8z', rename: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', hide: 'M3 3l18 18M10.6 10.6a2 2 0 0 0 2.8 2.8M9.4 5.2A9.8 9.8 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3.1 3.9M6.6 6.6A17 17 0 0 0 2.5 12S6 19 12 19a9.6 9.6 0 0 0 4.2-.9',
      show: 'M2.5 12S6 5 12 5s9.5 7 9.5 7-3.5 7-9.5 7-9.5-7-9.5-7zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z', profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0', group: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 7M18 13.5a6.5 6.5 0 0 1 3.5 6.5',
      del: 'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3' };
    var hidden = isPreviewHidden(uuid), muted = isMuted(uuid);
    var foto = avatarOf(uuid); // dueño 08-12: la foto se toca para abrir este menú; verla en grande es su primera opción
    menu.innerHTML = (foto ? _mi('photo', 'M4 7h3l2-3h6l2 3h3v13H4zM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8z', t('photo_see', 'Ver foto')) : '') + _mi('pin', _P.pin, isPinned ? 'Desfijar' : 'Fijar') + _mi('rename', _P.rename, 'Cambiar nombre') +
      (typeof window.NEXO_newGroupWith === 'function' ? _mi('newgroup', _P.group, t('prof_group_create', 'Crear grupo')) : '') +
      _mi('hidetext', hidden ? _P.show : _P.hide, hidden ? t('chat_show_preview', 'Mostrar el texto en los avisos') : t('chat_hide_preview', 'Ocultar el texto en los avisos')) +
      _mi('mute', SHEET_ICONS[muted ? 'chat-unmute' : 'chat-mute'], muteMenuLabel(uuid)) + _mi('archive', SHEET_ICONS['nx-archive'], isArchived(uuid) ? t('lv_unarchive', 'Desarchivar') : t('lv_archive', 'Archivar')) + _mi('profile', _P.profile, 'Perfil') +
      _mi('block', SHEET_ICONS['chat-block'], blockMenuLabel(uuid)) + _mi('delete', _P.del, 'Eliminar', 'ble-menu-delete');
    var rect = btn.getBoundingClientRect();
    // dueño 08-12: se abre desde la foto (a la izquierda): el menú sale alineado a ella; desde la derecha, como antes
    if (rect.left < (window.innerWidth || 360) / 2) menu.style.left = Math.max(4, rect.left) + 'px'; else menu.style.right = (window.innerWidth - rect.right) + 'px';
    // #dueño 05-11: el menú se abría SIEMPRE hacia abajo (top = rect.bottom), así que en los contactos del final de
    // la lista se salía por debajo de la pantalla y quedaba recortado (y el botón flotante estorbaba el ⋮). Ahora se
    // mide el alto real y, si no cabe abajo, se abre hacia ARRIBA del botón. Se mide con el menú invisible para que no
    // parpadee saltando de abajo hacia arriba.
    menu.style.visibility = 'hidden';
    document.body.appendChild(menu);
    var mh = menu.offsetHeight || 200;
    var vh = window.innerHeight;
    if (rect.bottom + mh + 8 > vh && rect.top - mh - 8 >= 0) {
      menu.style.bottom = (vh - rect.top + 4) + 'px';
    } else {
      menu.style.top = (rect.bottom + 4) + 'px';
    }
    menu.style.visibility = '';
    menu.addEventListener('click', function(e) {
      var it = e.target && e.target.closest ? e.target.closest('[data-action]') : null; var action = it ? it.dataset.action : e.target.dataset.action;
      if (action === 'photo') { // 3028 (dueño 12-11): sin «Guardar en galería»; 29-11: la chica al momento y la grande al llegar
        if (typeof window.__nexoOpenMedia === 'function') { window.__nexoOpenMedia(foto, 'image', true); avatarBig(uuid).then(function(d) { var ov = document.getElementById('fullscreen-media-overlay'), im = ov && ov.querySelector('img'); if (d && im && im.getAttribute('src') === foto) { im.src = d; im.classList.add('nx-photo-hd'); } }).catch(function() {}); }
      }
      else if (action === 'pin') { _togglePinnedContact(uuid); self.renderContactsList(); }
      else if (action === 'hidetext') { toggleHidePreview(uuid); }
      else if (action === 'newgroup') { window.NEXO_newGroupWith(uuid); }
      else if (action === 'mute') { openMuteSheet(uuid); } // 3219
      else if (action === 'archive') { archiveWithUndo(uuid); } // dueño 01-12
      else if (action === 'block') { var bc = _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === _normId(uuid); }); openBlockSheet(uuid, bc && bc.name); } // bloqueo (24-11)
      else if (action === 'delete') { // 01-12: borrar un contacto es irreversible (se pierde su clave): antes se borraba al primer toque, sin preguntar
        var dc = _getBLEContacts().find(function(c) { return _normId(c.nexoId || c.deviceUUID) === _normId(uuid); });
        var okDel = false; try { okDel = window.confirm(t('contact_delete_q', '¿Eliminar a {name}? Dejarás de tener su clave: no podrás escribirle ni confirmar sus mensajes hasta volver a agregarlo.').replace('{name}', (dc && dc.name) || String(uuid).toUpperCase())); } catch (e) { okDel = false; }
        if (okDel) self.removeContact(uuid, 'el usuario lo borró (menú del contacto)'); // i18n-ok: motivo para el diagnóstico
      }
      else if (action === 'profile') { _safeDispatchEvent('nexo:ble:goToProfile', { deviceUUID: uuid }); }
      else if (action === 'rename') {
        self.openChat(uuid);
        // Dueño 27-11 (propuesta B): el nombre ya no se edita en la cabecera: se abre «Información» con su campo listo para escribir
        setTimeout(function() { if (typeof window.NEXO_openChatInfo === 'function') window.NEXO_openChatInfo(uuid); var ni = document.querySelector('#nexo-chat-info .nx-info-name'); if (ni) { ni.focus(); try { ni.select(); } catch (er) {} } }, 300);
      }
      menu.remove();
    });
    setTimeout(function() {
      document.addEventListener('click', function closeMenu(e) {
        if (!menu.contains(e.target)) {
          menu.remove();
          document.removeEventListener('click', closeMenu);
        }
      });
    }, 10);
  },

  // 3184: pedir que se dibuje «Agregar» desde lo que llega a ráfagas (cada aviso del escaneo): agrupa y dibuja como mucho cada
  // NEW_BAR_OPEN_MS con el panel abierto y cada NEW_BAR_CLOSED_MS cerrado. now = lo dice el propio teléfono al identificarse (su kx,
  // uno por conexión, no por aviso): al momento, como antes (3012: «en cuanto contesta, con su nombre»). Lo que pide el usuario
  // (abrir, buscar, escanear, «+») sigue llamando a renderNewDeviceBar, que dibuja al momento.
  _newBarSoon(now) {
    if (now) { this.renderNewDeviceBar(); return; }
    if (this._newBarTimer) return;
    var self = this, open = !!(this.elements.panel && this.elements.panel.classList.contains('active'));
    var wait = (this._newBarAt || 0) + (open ? NEW_BAR_OPEN_MS : NEW_BAR_CLOSED_MS) - Date.now();
    if (wait <= 0) { this.renderNewDeviceBar(); return; }
    this._newBarTimer = setTimeout(function() { self._newBarTimer = null; try { self.renderNewDeviceBar(); } catch (e) {} }, wait);
  },

  renderNewDeviceBar() {
    if (this._newBarTimer) { clearTimeout(this._newBarTimer); this._newBarTimer = null; } // 3184: este dibujo ya lleva lo pendiente
    this._newBarAt = Date.now();
    var bar = this.elements.newDeviceBar;
    if (!bar) return;
    var self = this;
    var newDevices = [];
    // 3184: los contactos, en un conjunto (antes se recorría la libreta entera por cada fila)
    var inBook = new Set();
    _getBLEContacts().forEach(function(c) { var id = _normId(c.nexoId || c.deviceUUID); if (id) inBook.add(id); });
    var k = 0;
    this.foundDevices.forEach(function(device, deviceId) {
      var uuid = device.deviceUUID;
      if (uuid && inBook.has(_normId(uuid))) agEtapa(uuid, 'en_libreta'); // chico 9: visto pero ya es contacto (sin fila)
      if (uuid && !inBook.has(_normId(uuid)) && self._panelMatch(_niceName(device.name, uuid), uuid)) newDevices.push({ deviceId: deviceId, device: device, k: k++ });
    });
    // 3184: como mucho NEW_BAR_MAX_ROWS filas: las vistas hace poco y con mejor señal, mostradas en su orden de aparición (la lista no
    // se reordena sola, #dueño 08-11); a los demás se los encuentra con el buscador (aviso «Y N más…» al final)
    var more = 0;
    if (newDevices.length > NEW_BAR_MAX_ROWS) {
      var nowB = Date.now();
      var score = function(it) { var d = it.device; return (nowB - (d.lastSeen || 0) < NEW_BAR_RECENT_MS ? 1000 : 0) + (typeof d.rssi === 'number' ? d.rssi : -127); };
      more = newDevices.length - NEW_BAR_MAX_ROWS;
      newDevices = newDevices.sort(function(a, b) { return (score(b) - score(a)) || (a.k - b.k); }).slice(0, NEW_BAR_MAX_ROWS).sort(function(a, b) { return a.k - b.k; });
    }
    // 3012 (regla del dueño 11-11: «cualquiera que tiene NEXO debe aparecer al instante en un escaneo»): los NEXO cercanos que el
    // escaneo ve pero aún no dijeron quiénes son salen YA como «identificando…» (ble_privacy._anonRows) y pasan a su nombre al contestar
    var anonRows = (typeof this._anonRows === 'function' && !this._panelQuery) ? this._anonRows() : [];
    // 3014 (dueño 12-11: «encontrar rápido, pero que se vean solo los que son»; eligió A): los NEXO cercanos que aún no dijeron quiénes
    // son NO salen como filas sin nombre. Una sola línea discreta dice cuántos se están identificando (solo los vistos hace poco: el
    // que no contesta deja de contar) y cada uno aparece, con su nombre, en cuanto contesta.
    var fresh = anonRows.filter(function(a) { return !a.waiting; }).length;
    if (newDevices.length === 0 && fresh === 0) {
      var emptyNote = (this.elements.panel && this.elements.panel.classList.contains('active')) ? addEmptyNote(this) : null; // 04-12
      if (emptyNote) { bar.style.display = 'flex'; bar.style.flexDirection = 'column'; bar.innerHTML = ''; bar.appendChild(emptyNote); return; }
      bar.style.display = 'none'; bar.innerHTML = ''; if (anonRows.length && !this._anonRowTimer) { this._anonRowTimer = setTimeout(function() { self._anonRowTimer = null; try { self.renderNewDeviceBar(); } catch (e) {} }, 2500); } return; }
    bar.style.display = 'flex';
    bar.style.flexDirection = 'column';
    bar.style.gap = '8px';
    // 3012: con muchos teléfonos cerca la lista no se sale de la pantalla: se desplaza
    bar.style.maxHeight = '46vh';
    bar.style.overflowY = 'auto';
    bar.innerHTML = '';
    // (se vuelve a pintar sola mientras haya filas «identificando…»: pasan a «no responde todavía» o caducan)
    if (anonRows.length && !this._anonRowTimer) { this._anonRowTimer = setTimeout(function() { self._anonRowTimer = null; try { self.renderNewDeviceBar(); } catch (e) {} }, 2500); }
    if (fresh > 0) {
      var note = document.createElement('p');
      note.className = 'ble-anon-note';
      note.dataset.n = String(fresh);
      note.textContent = fresh === 1 ? t('add_anon_one', 'Buscando… 1 teléfono Nexbeat cerca') : t('add_anon_count', 'Buscando… {n} teléfonos Nexbeat cerca').replace('{n}', String(fresh));
      note.style.cssText = 'width:100%;margin:0;text-align:center;font-size:12px;color:var(--nx-muted);padding:2px 0;';
      bar.appendChild(note);
    }
    newDevices.forEach(function(item) {
      var device = item.device;
      var deviceId = item.deviceId;
      agEtapa(deviceId, 'fila'); // chico 9
      var displayName = _niceName(device.name, device.deviceUUID);
      var row = document.createElement('div');
      row.className = 'ble-found-row'; // 3140: fila como las de Contactos (estilo en nexo_theme.css)
      var nameSpan = document.createElement('span');
      nameSpan.textContent = displayName;
      nameSpan.className = 'ble-contact-name';
      nameSpan.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;';
      var addBtn = document.createElement('button');
      addBtn.textContent = '+';
      addBtn.className = 'ble-btn-add-small';
      addBtn.addEventListener('click', function(e) {
        e.stopPropagation(); agEtapa(deviceId, 'pulso');
        conNombre(self).then(function(ok) { if (ok) self._addNewDevice(deviceId); }); // 05-12: seguro del nombre
      });
      // 3140: el círculo de color (un <div>, sin <span>: el nombre sigue siendo el PRIMER <span> de la fila)
      row.appendChild(personAvatar(device.deviceUUID || deviceId, displayName));
      row.appendChild(nameSpan);
      // #dueño 08-11 (scan rápido): barritas de señal — se ve quién está más cerca sin re-ordenar la lista.
      var barsEl = _signalBarsEl(device.rssi);
      if (barsEl) row.appendChild(barsEl);
      row.appendChild(addBtn);
      bar.appendChild(row);
    });
    if (more > 0) {
      var moreEl = document.createElement('p');
      moreEl.className = 'ble-more-note';
      moreEl.dataset.n = String(more);
      moreEl.textContent = t('add_more_hint', 'Y {n} más cerca: búscalos por nombre o Nexbeat ID').replace('{n}', String(more));
      moreEl.style.cssText = 'width:100%;margin:0;text-align:center;font-size:12px;color:var(--nx-muted);padding:2px 0;';
      bar.appendChild(moreEl);
    }
  },

  updateBadge() {
    var fabBtn = this.elements.fabBtn;
    if (!fabBtn) return;
    if (this._activeChatDeviceId) { fabBtn.style.display = 'none'; return; }
    fabBtn.style.display = 'flex';
    // Ronda 2771: teléfonos nuevos cerca: el icono se queda y el número va en una burbuja (antes, un número suelto)
    fabBtn.innerHTML = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>' +
      (this.newDevicesCount > 0 ? '<span class="ble-fab-badge" style="position:absolute;top:-2px;right:-2px;min-width:20px;height:20px;padding:0 5px;box-sizing:border-box;border-radius:10px;background:#ff6b35;border:2px solid #0a0a15;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center;">' + Math.min(this.newDevicesCount, 99) + '</span>' : '');
  },

  updateStatusBar(text) {
    if (this.elements.statusText) this.elements.statusText.textContent = text || '';
  },

  updateStatus(customStatus) {
    var self = this;
    if (customStatus) { self.updateStatusBar(customStatus); return Promise.resolve(); }
    if (self.isDummyMode) { self.updateStatusBar('OFFLINE (Dummy)'); return Promise.resolve(); }
    if (self.nativePlugin && _hasNativeMethod(self.nativePlugin, 'isBluetoothEnabled')) {
      return _safeNativeCall(self.nativePlugin, 'isBluetoothEnabled', {})
        .then(function(state) {
          if (state && state.enabled) {
            // (ronda 2771: teléfonos, no enlaces: con el mismo teléfono puede haber dos, uno en cada sentido)
            var peers = {};
            if (self.connectedDevices) self.connectedDevices.forEach(function(d, id) { peers[d && d.deviceUUID ? _normId(d.deviceUUID) : id] = true; });
            var connCount = Object.keys(peers).length;
            self.updateStatusBar('Bluetooth activo · ' + connCount + (connCount === 1 ? ' conectado' : ' conectados'));
          } else {
            self.updateStatusBar('Bluetooth apagado');
          }
        })
        .catch(function() { self.updateStatusBar(''); });
    }
    self.updateStatusBar('');
    return Promise.resolve();
  }
};
