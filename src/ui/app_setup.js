/**
 * NEXO — Preparar la interfaz (sacado de main.js en la ronda 2752, sin cambios en su código): cuadro de texto y botón de
 * enviar (con respuesta y micrófono), cabecera del chat, menú de adjuntar, atajos, botones, pantalla de permisos,
 * pantalla de carga y modo de emergencia. initializeNexoApp lo da main.js con appSetupUse().
 */
import { presenciaEscribe } from './presencia_viva.js'; // D-10
import { rndId } from '../core/rnd_id.js'; // 3247: ids con crypto.getRandomValues
import { _bindCameraPreviewHandlers, _handleCamera } from './camera.js';
import { _cancelReply, _editing, _replyTo, _submitEdit } from './chat_actions.js';
import { _closeAttachMenu, _toggleAttachMenu } from './ui_bits.js';
import { _getCurrentContactId, _peerUnderstands } from './chat_format.js';
import { _handleFile, _handleGallery } from './pickers.js';
import { _handleLocation } from './location.js';
import { _handleCobro } from './cobro.js';
import { openPollSheet } from './poll.js';
import { _handleShareContacts } from './share_contacts.js';
import { _handleVoiceToggle, _prewarmMic, voiceSlideStart, voiceSlideMove, voiceSlideEnd, voiceHoldRelease } from './voice.js';
import { _msgContactMap } from './chat_state.js';
import { _noteContactMessage } from './send.js';
import { _renderMessage, _updateMessageStatus, _updateMessageStorageStatus, armSentFallback, clearSentFallback } from './render.js';
import { _failStatus } from './ble_helpers.js'; import { textoDeGrupo, instalaMenciones } from './menciones.js'; // D-1
import { haptic } from './haptics.js'; // NEXO Touch (2968): confirm al enviar, reject si falla de verdad
import { openStickerPicker, isValidStickerImg, isValidStickerVid } from './stickers.js';
import { openTttForContact } from './ttt.js';
import { openGamePicker } from './game_menu.js';
import { programarEscrito } from './programados_ui.js'; // D-5
import { buscaEnChat } from './chat_menu.js';
import { getPermissionShim } from '../core/NexoPermissionShim.js';
import { markBtSkipped } from './add_empty.js'; // 04-12: «Seguir sin Bluetooth» deja rastro (aviso en Agregar)
import { rem } from './rem.js';
import { vaultFindContactByNexoId, vaultSaveContact } from '../vault/vault_manager.js';
import { t } from './i18n.js';

// [pegamento] Lo que usa del resto de la app (main.js lo da al arrancar)
var initializeNexoApp;
export function appSetupUse(d) { initializeNexoApp = d.initializeNexoApp; } // [/pegamento]


// Stickers (2829): manda un sticker como mensaje VISIBLE normal — por el cable va solo el ID
// ({type:'nexo_sticker', s:id}); el dibujo es un SVG incorporado (stickers.js). Mismo camino que _doSend (texto),
// sin adjuntos ni base64. En grupo va a cada miembro con una vista previa «🎟️ Sticker».
export async function _sendStickerTo(cid, sticker) {
  var chatContactId = cid || _getCurrentContactId();
  if (!chatContactId || !sticker) return;
  // sticker del pack: string con el ID (viaja solo el ID). Sticker PROPIO: {img} (viaja la imagen VALIDADA, 2878).
  var wire;
  if (typeof sticker === 'string') wire = JSON.stringify({ type: 'nexo_sticker', s: String(sticker) });
  else if (sticker && typeof sticker === 'object' && isValidStickerImg(sticker.img)) wire = JSON.stringify({ type: 'nexo_sticker', img: sticker.img });
  else if (sticker && typeof sticker === 'object' && isValidStickerVid(sticker.vid)) wire = JSON.stringify({ type: 'nexo_sticker', vid: sticker.vid }); // 3213: sticker de video
  else return;
  var msgId = 'msg' + Date.now() + '' + rndId(9);
  var seq = (window.bleInterface && typeof window.bleInterface.getNextSeq === 'function') ? window.bleInterface.getNextSeq() : 0;
  _msgContactMap[msgId] = chatContactId;
  var gsx = window.bleInterface && window.bleInterface.groups;
  if (gsx && gsx.isGroup(chatContactId) && typeof window.NEXO_sendGroupText === 'function') {
    window.NEXO_sendGroupText(chatContactId, wire, t('chat_sticker', '🎟️ Sticker'), 'gm' + msgId.substring(3));
    return;
  }
  var vaultMsg = { msgId: msgId, messageId: msgId, contactNexoId: chatContactId, content: wire, _own: true, status: 'sending', timestamp: Date.now(), seq: seq };
  _renderMessage(vaultMsg);
  _noteContactMessage(chatContactId, t('chat_sticker', '🎟️ Sticker'), vaultMsg.timestamp);
  _updateMessageStatus(msgId, 'sending');
  _updateMessageStorageStatus(msgId, 'sending');
  try {
    await window.NEXO.app.sendMessage({ content: wire, msgId: msgId, messageId: msgId, seq: seq });
        haptic('confirm'); // NEXO Touch: momento de verdad (mensaje enviado)
    armSentFallback(msgId, chatContactId); // 3247: solo sube a ✓ lo que sigue en curso (render.js)
  } catch (e) {
    clearSentFallback(msgId);
    var st = _failStatus(e);
        if (st === 'failed') haptic('reject'); // NEXO Touch: error de verdad (no un «esperando»)
    _updateMessageStatus(msgId, st);
    _updateMessageStorageStatus(msgId, st);
  }
}
// Gancho de pruebas (tests/sim/stickers.js) y acceso directo del selector.
try { if (typeof window !== 'undefined') window.__nexoSendSticker = _sendStickerTo; } catch (e) {}


export function _bindAttachmentHandlers() {
  _bindCameraPreviewHandlers();
  var attachBtn = document.getElementById('attach-btn');
  var menuItems = document.querySelectorAll('.attach-menu-item');
  if (attachBtn) {
    attachBtn.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      _toggleAttachMenu();
    });
  }
  menuItems.forEach(function(item) {
    item.addEventListener('click', function(e) {
      e.preventDefault();
      e.stopPropagation();
      var type = item.getAttribute('data-type');
      if (type === 'more') { var am = document.getElementById('attach-menu'); if (am) am.classList.toggle('expanded'); return; } // dueño 23-11
      if (type === 'camera') _handleCamera();
      else if (type === 'gallery') _handleGallery();
      else if (type === 'file') _handleFile();
      else if (type === 'location') _handleLocation();
      else if (type === 'cobro') _handleCobro();
      else if (type === 'poll') openPollSheet(); // 3361
      else if (type === 'contact') _handleShareContacts();
      else if (type === 'sticker') { _closeAttachMenu(); var _scid = _getCurrentContactId(); openStickerPicker(_scid, _sendStickerTo, function() { import('./sticker_editor.js').then(function(m) { m.openStickerEditor(_scid, _sendStickerTo); }).catch(function(e) { console.warn('[STICKER] El editor no cargó: ' + (e && e.message)); }); }); }
      else if (type === 'ttt') { _closeAttachMenu(); openTttForContact(_getCurrentContactId()); } // compat: por si quedó algún item viejo
      else if (type === 'games') { _closeAttachMenu(); openGamePicker(_getCurrentContactId()); } // salón de juegos (game_menu.js)
      else if (type === 'programar') { _closeAttachMenu(); programarEscrito(_tomaEscrito, _vaciaCaja); } // D-5
      else if (type === 'search') { _closeAttachMenu(); buscaEnChat(); } // #dueño 05-11: la lupa se mudó acá (antes en la cabecera)
    });
  });
  document.addEventListener('click', function(e) {
    var menu = document.getElementById('attach-menu');
    var attachBtn = document.getElementById('attach-btn');
    if (menu && !menu.classList.contains('hidden') &&
        !menu.contains(e.target) &&
        e.target !== attachBtn &&
        !attachBtn.contains(e.target)) {
      _closeAttachMenu();
    }
  });
}

// D-5: lo escrito en la caja, tal como saldría al enviarlo (con su cita); null si no hay nada o se está editando
function _tomaEscrito() {
  var i = document.getElementById('message-input'), text = i ? i.value.trim() : '', cid = _getCurrentContactId();
  if (!text || !cid || (_editing && _editing.id)) return null;
  var gs = window.bleInterface && window.bleInterface.groups, grupo = gs && gs.isGroup(cid);
  if (grupo) return { cid: cid, plain: text, wire: textoDeGrupo(cid, text, _replyTo, true) }; // D-1: con a quién menciona
  var cita = _replyTo && _peerUnderstands(cid);
  return { cid: cid, plain: text, wire: cita ? JSON.stringify({ type: 'nexo_txt', t: text, rp: _replyTo }) : text };
}
function _vaciaCaja() {
  var i = document.getElementById('message-input'); if (!i) return;
  i.value = ''; _cancelReply();
  i.dispatchEvent(new Event('input', { bubbles: true }));
}

export function _showPermissionOverlay() {
  try {
    if (document.getElementById('nexo-perm-overlay')) return;
    var overlay = document.createElement('div');
    overlay.id = 'nexo-perm-overlay';
    overlay.innerHTML = '<div class="perm-overlay-content"> <h2>' + t('chat_perm_title', 'Permisos necesarios') + '</h2> <p>' + t('chat_perm_body', 'Nexbeat necesita el Bluetooth y «Dispositivos cercanos» para hablar con otros teléfonos sin internet.') + '</p> <p class="perm-sub">' + t('chat_perm_sub', 'Si ya los diste en Ajustes, la app seguirá sola.') + '</p> <button id="perm-btn-grant" class="perm-btn-primary">' + t('chat_perm_grant', 'Dar permisos') + '</button> <button id="perm-btn-settings" class="perm-btn-secondary">' + t('chat_perm_settings', 'Abrir Ajustes') + '</button> <button id="perm-btn-skip" class="perm-btn-ghost">' + t('chat_perm_skip', 'Seguir sin Bluetooth') + '</button> </div>';
    document.body.appendChild(overlay);
    var style = document.createElement('style');
    style.id = 'perm-overlay-styles';
    style.textContent = '#nexo-perm-overlay { position: fixed; inset: 0; background: var(--nx-bg,#000); z-index: 2147483647; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(8px); } .perm-overlay-content { background: var(--nx-sheet); border: 1px solid var(--nx-line); border-radius: var(--nx-radius); padding: 32px; max-width: 360px; width: 90%; text-align: center; color: #fff; box-shadow: none; box-sizing: border-box; } .perm-overlay-content h2 { margin: 0 0 12px; font-size: 22px; font-weight: 800; letter-spacing: -0.3px; color: #fff; } .perm-overlay-content p { margin: 0 0 8px; font-size: 14px; color: var(--nx-muted); line-height: 1.5; } .perm-sub { font-size: 12px !important; color: var(--nx-muted) !important; } .perm-btn-primary { display: block; width: 100%; margin: 16px 0 8px; padding: 14px; background: var(--nx-grad); color: #fff; border: none; border-radius: 14px; font-weight: 700; font-size: 15px; cursor: pointer; box-shadow: 0 10px 30px rgba(0,200,255,0.35), 0 4px 12px rgba(168,85,247,0.35); } .perm-btn-secondary { display: block; width: 100%; margin: 0 0 8px; padding: 12px; background: var(--nx-surface-2); color: #fff; border: 1px solid var(--nx-line); border-radius: 14px; font-weight: 600; font-size: 14px; cursor: pointer; } .perm-btn-ghost { display: block; width: 100%; margin: 0; padding: 10px; background: transparent; color: var(--nx-muted); border: none; font-size: 13px; cursor: pointer; }';
    document.head.appendChild(style);
    var btnGrant = document.getElementById('perm-btn-grant');
    var btnSettings = document.getElementById('perm-btn-settings');
    var btnSkip = document.getElementById('perm-btn-skip');
    if (btnGrant) {
      btnGrant.addEventListener('click', async function() {
        try {
          var shim = getPermissionShim();
          var granted = await shim.request();
          if (granted) {
            markBtSkipped(false);
            _hidePermissionOverlay();
            await initializeNexoApp();
          }
        } catch (e) {}
      });
    }
    if (btnSettings) {
      btnSettings.addEventListener('click', function() {
        try {
          if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App && window.Capacitor.Plugins.App.openUrl) {
            window.Capacitor.Plugins.App.openUrl({ url: 'app-settings:' });
          } else {
            window.location.href = 'app-settings:';
          }
        } catch (e) {
          alert(t('chat_perm_alert', 'Ve a Ajustes > Aplicaciones > Nexbeat > Permisos\nActiva «Dispositivos cercanos» y «Bluetooth»'));
        }
      });
    }
    if (btnSkip) {
      btnSkip.addEventListener('click', async function() {
        markBtSkipped(true);
        _hidePermissionOverlay();
        await initializeNexoApp();
      });
    }
  } catch (overlayErr) {
    console.error('[MAIN] Error creando permission overlay:', overlayErr);
  }
}

export function _hidePermissionOverlay() {
  try {
    var overlay = document.getElementById('nexo-perm-overlay');
    if (overlay) {
      overlay.style.opacity = '0';
      setTimeout(function() { overlay.remove(); }, 300);
    }
    var styles = document.getElementById('perm-overlay-styles');
    if (styles) styles.remove();
  } catch (e) {}
}

export function _ensureDOMStructure() {
  try {
    var stream = document.getElementById('nexo-stream') || document.querySelector('.stream-container');
    var vault = document.getElementById('nexo-vault') || document.querySelector('.vault-panel');
    if (stream && !stream.id) stream.id = 'nexo-stream';
    if (vault && !vault.id) vault.id = 'nexo-vault';
    if (!document.getElementById('messages-container')) {
      var msgContainer = document.createElement('div');
      msgContainer.id = 'messages-container';
      msgContainer.className = 'messages-container';
      (stream || document.body).appendChild(msgContainer);
    }
  } catch (e) {
    console.warn('[MAIN] _ensureDOMStructure error:', e);
  }
}

export function _fixLogoPath() {
  try {
    var logo = document.getElementById('main-logo');
    if (logo) {
      logo.style.backgroundImage = 'url(\"./assets/nexo_logo.png\")';
      logo.style.backgroundSize = 'contain';
      logo.style.backgroundRepeat = 'no-repeat';
      logo.style.backgroundPosition = 'center';
    }
  } catch (e) {
    console.warn('[MAIN] _fixLogoPath error:', e);
  }
}

export function _setupMessageInput() {
  try {
    var input = document.getElementById('message-input');
    var btn = document.getElementById('send-btn');
    if (!input || !btn || !window.NEXO.app) return;
    var _isComposing = false;
    var _longPressTimer = null;
    var _isLongPress = false;
    var LONG_PRESS_MS = 600;

    var charCounter = document.getElementById('char-counter');
    if (!charCounter && input.parentNode) {
      charCounter = document.createElement('span');
      charCounter.id = 'char-counter';
      charCounter.style.cssText = 'position:absolute;right:10px;bottom:calc(100% + 6px);padding:2px 8px;border-radius:10px;background:var(--nx-sheet,#14152a);font-size:12px;color:#FFC107;pointer-events:none;';
      input.parentNode.style.position = 'relative';
      input.parentNode.appendChild(charCounter);
    }

    function _updateBtnState() {
      var hasText = input.value.trim().length > 0;
      btn.classList.toggle('mic-mode', !hasText);
      if (charCounter) {
        var len = input.value.length;
        charCounter.textContent = len > 180 ? len + t('chat_chars', ' caracteres') : ''; // D-15b: solo en un texto largo, encima de la caja (dentro tapaba lo escrito)
        charCounter.style.display = len > 180 ? '' : 'none';
      }
    }
    _updateBtnState();

    var _doSend = async function() {
      var text = input.value.trim();
      if (!text) return;
      // Ronda 2782: si estamos editando un mensaje, mandar la edición en vez de crear uno nuevo
      // 3195: un texto igual no manda nada; pasadas las 24 h avisa y el texto se queda en la caja; una edición de otro chat se olvida
      if (_editing && _editing.id) {
        var er = _submitEdit(text);
        if (er === 'late') { _updateBtnState(); input.focus(); return; }
        if (er !== 'other') { input.value = ''; _updateBtnState(); input.focus(); return; }
      }
      input.value = '';
      _routeTyped = ''; // 3147: el próximo mensaje vuelve a preparar el camino
      _updateBtnState();
      input.focus();
      var msgId = 'msg' + Date.now() + '' + rndId(9);
      var seq = (window.bleInterface && typeof window.bleInterface.getNextSeq === 'function') ? window.bleInterface.getNextSeq() : 0;
      // FIX v9.9.26: sin contactNexoId el mensaje propio no se guardaba en el vault (desaparecía al
      // reabrir el chat y la cola de reenvío no lo veía).
      var chatContactId = _getCurrentContactId();
      if (chatContactId) _msgContactMap[msgId] = chatContactId;
      // Ronda 2758: en un grupo, a cada miembro (groups_ui.js)
      var gsx = window.bleInterface && window.bleInterface.groups;
      if (gsx && gsx.isGroup(chatContactId) && typeof window.NEXO_sendGroupText === 'function') {
        var gwire = textoDeGrupo(chatContactId, text, _replyTo); // D-1: con a quién menciona
        _cancelReply();
        window.NEXO_sendGroupText(chatContactId, gwire, text, 'gm' + msgId.substring(3));
        haptic('confirm'); // NEXO Touch: momento de verdad (mensaje de grupo enviado)
        return;
      }
      // v9.9.45: respuesta a una burbuja (solo si el otro la entiende; si no, va el texto solo)
      var wire = text;
      if (_replyTo && _peerUnderstands(chatContactId)) wire = JSON.stringify({ type: 'nexo_txt', t: text, rp: _replyTo });
      _cancelReply();
      var vaultMsg = {
        msgId: msgId,
        messageId: msgId,
        contactNexoId: chatContactId,
        content: wire,
        _own: true,
        status: 'sending',
        timestamp: Date.now(),
        seq: seq
      };
      _renderMessage(vaultMsg);
      _noteContactMessage(chatContactId, text, vaultMsg.timestamp);
      try { window.dispatchEvent(new CustomEvent('nexo:msg:sent', { detail: { cid: String(chatContactId || '').toLowerCase() } })); } catch (e) {} // DOC2 #4: tras el 1.er mensaje, los avisos
      _updateMessageStatus(msgId, 'sending');
      _updateMessageStorageStatus(msgId, 'sending');
      try {
        await window.NEXO.app.sendMessage({ content: wire, msgId: msgId, messageId: msgId, seq: seq });
        armSentFallback(msgId, chatContactId); // 3247: solo sube a ✓ lo que sigue en curso (render.js)
      } catch (e) {
        console.warn('[MAIN] sendMessage failed:', e.message);
        clearSentFallback(msgId);
        // Ronda 2767: si se espera a un camino (sin clave aún, contacto ausente, Wi-Fi cortado) queda pendiente, sin "!"
        var st = _failStatus(e);
        _updateMessageStatus(msgId, st);
        _updateMessageStorageStatus(msgId, st);
      }
    };

    input.addEventListener('input', _updateBtnState);
    // Dueño 30-12: un espacio o un salto suelto no se ve, pero la caja ya no está vacía: escondía «Mensaje...» y el tentáculo en todos los chats. Se quita solo
    var _soloEsp = null;
    input.addEventListener('input', function() {
      clearTimeout(_soloEsp); if (!input.value || input.value.trim()) return;
      _soloEsp = setTimeout(function() { if (input.value && !input.value.trim()) { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); } }, 1000);
    });
    instalaMenciones(input, function() { return !!_editing; }); // D-1
    // 3147 (dueño 16-11): al empezar a escribir un mensaje, preparar el camino (saludo por internet y Bluetooth si está cerca)
    var _routeTyped = ''; // contacto para el que ya se preparó este mensaje
    input.addEventListener('input', function() {
      presenciaEscribe(_getCurrentContactId(), input.value); // D-10
      if (!input.value) { _routeTyped = ''; return; }
      try {
        var bi = window.bleInterface, cid = _getCurrentContactId();
        if (!cid || cid === _routeTyped) return;
        _routeTyped = cid;
        if (bi && typeof bi._prepRoute === 'function') bi._prepRoute(cid, 'Al escribir');
      } catch (e) {}
    });
    input.addEventListener('keyup', _updateBtnState);
    input.addEventListener('paste', function() { requestAnimationFrame(_updateBtnState); });
    input.addEventListener('cut', function() { requestAnimationFrame(_updateBtnState); });
    input.addEventListener('compositionstart', function() { _isComposing = true; });
    input.addEventListener('compositionend', function() {
      _isComposing = false;
      _updateBtnState();
    });
    // Dueño 06-12: el Enter del teclado NO envía: salta de línea (comportamiento normal del cuadro de texto). Solo envía el botón azul.
    btn.addEventListener('click', function(e) {
      if (_isLongPress) {
        _isLongPress = false;
        return;
      }
      var text = input.value.trim();
      if (text) {
        e.preventDefault();
        e.stopPropagation();
        _doSend();
      } else {
        e.preventDefault();
        e.stopPropagation();
        _handleVoiceToggle();
      }
    });
    // #dueño 07-11: precalentar el micrófono apenas tocás el botón, para que al grabar ya esté listo y no se coma la 1.ª palabra.
    try { if (typeof window !== 'undefined') window.__nexoPrewarmMic = _prewarmMic; } catch (e) {}
    btn.addEventListener('pointerdown', function() { if (btn.classList.contains('mic-mode')) _prewarmMic(); });
    btn.addEventListener('contextmenu', function(e) { if (!btn.classList.contains('mic-mode')) e.preventDefault(); });
    btn.addEventListener('touchstart', function(e) {
      if (!btn.classList.contains('mic-mode')) { // D-5: con texto, mantener pulsado = programarlo
        _isLongPress = false;
        if ((_editing && _editing.id) || document.body.classList.contains('nx-notas')) return; // guardar una edición o una nota, aunque se pulse largo
        _longPressTimer = setTimeout(function() { _isLongPress = true; haptic('confirm'); programarEscrito(_tomaEscrito, _vaciaCaja); }, LONG_PRESS_MS);
        return;
      }
      _prewarmMic(); // #dueño 07-11: el micrófono empieza a encenderse ya, durante el toque
      _isLongPress = false;
      try { voiceSlideStart(e.touches && e.touches[0] ? e.touches[0].clientX : null); } catch (er) {} // 3143: deslizar a la izquierda cancela la nota
      _longPressTimer = setTimeout(function() {
        _isLongPress = true;
        _handleVoiceToggle();
      }, LONG_PRESS_MS);
    }, { passive: true });
    btn.addEventListener('touchmove', function(e) {
      try { if (e.touches && e.touches[0]) voiceSlideMove(e.touches[0].clientX); } catch (er) {}
    }, { passive: true });
    btn.addEventListener('touchend', function() {
      if (_longPressTimer) { clearTimeout(_longPressTimer); _longPressTimer = null; }
      if (_isLongPress) setTimeout(function() { _isLongPress = false; }, 600); // D-5: si el toque largo no trae su clic, el siguiente no se pierde
      if (document.getElementById('nexo-prog-sheet')) return; // D-5: no era una nota de voz
      var cancelled = false;
      try { cancelled = voiceSlideEnd(); } catch (er) {}
      // 3145: pulsación larga + soltar = enviar la nota (como WhatsApp); el toque rápido sigue grabando hasta ➤
      if (_isLongPress && !cancelled) { try { voiceHoldRelease(); } catch (er) {} }
    });
    btn.addEventListener('touchcancel', function() {
      if (_longPressTimer) { clearTimeout(_longPressTimer); _longPressTimer = null; }
      try { voiceSlideEnd(); } catch (er) {}
    });
    window.addEventListener('resize', function() {
      var s = document.getElementById('messages-container');
      if (s) requestAnimationFrame(function() { s.scrollTop = s.scrollHeight; });
    });
    input.focus();
  } catch (e) {
    console.warn('[MAIN] _setupMessageInput error:', e);
  }
}

export function _setupVaultToggle() {
  try {
    var vault = document.getElementById('vault-panel');
    if (vault) {
      vault.classList.add('vault-hidden');
      vault.classList.remove('vault-visible');
      vault.style.setProperty('display', 'none', 'important');
      vault.style.setProperty('visibility', 'hidden', 'important');
      vault.style.setProperty('opacity', '0', 'important');
      vault.style.setProperty('pointer-events', 'none', 'important');
    }
  } catch (e) {}
}

export function _setupChatHeader() {
  try {
    var nameInput = document.getElementById('chat-contact-name');
    if (!nameInput) return;
    var saveName = function() {
      try {
        var newName = nameInput.value.trim();
        if (!newName) {
          nameInput.value = (window.NEXO.app && window.NEXO.app.activeContact && window.NEXO.app.activeContact.name) ? window.NEXO.app.activeContact.name : 'NEXO';
          return;
        }
        if (window.NEXO.app && window.NEXO.app.activeContact) {
          window.NEXO.app.activeContact.name = newName;
          window.NEXO.app.activeContact.displayName = newName;
        }
        try {
          var activeId = window.NEXO.app && window.NEXO.app.activeContact ? window.NEXO.app.activeContact.nexoId : null;
          var gsn = window.bleInterface && window.bleInterface.groups;
          if (activeId && gsn && gsn.isGroup(activeId)) { gsn.rename(activeId, newName); activeId = null; } // ronda 2758
          if (activeId) {
            var c = vaultFindContactByNexoId(activeId);
            if (c) {
              c.displayName = newName;
              c.name = newName;
              vaultSaveContact(c);
            }
          }
        } catch (e) {}
      } catch (saveErr) {
        console.warn('[main] Error guardando nombre editado:', saveErr);
      }
    };
    nameInput.addEventListener('blur', saveName);
    // El nombre es un <textarea> (puede ir en 2 líneas); Enter NO mete salto de línea: confirma y sale (rename).
    nameInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        nameInput.blur();
      }
    });
  } catch (e) {
    console.warn('[MAIN] _setupChatHeader error:', e);
  }
}

export function _setupKeyboardShortcuts() {
  try {
    document.addEventListener('keydown', function(e) {
      try {
        if (e.ctrlKey && e.shiftKey && e.key === 'V') {
          e.preventDefault();
          var vault = document.getElementById('vault-panel');
          if (vault) {
            var isHidden = vault.classList.contains('vault-hidden');
            _toggleVaultUI(!isHidden);
          }
        }
        if (e.ctrlKey && e.shiftKey && e.key === 'L') {
          e.preventDefault();
          if (rem.toggle) rem.toggle();
        }
        if (e.ctrlKey && e.shiftKey && e.key === 'H') {
          e.preventDefault();
          if (rem.showHistory) rem.showHistory();
        }
      } catch (shortcutErr) {}
    });
  } catch (e) {
    console.warn('[MAIN] _setupKeyboardShortcuts error:', e);
  }
}

export function _setupJumpButton() {
  try {
    // 10-12 (AREAS (a)1): buscaba #nexo-stream, que no existe: el botón ↓ nunca aparecía. Lo que se desliza es #messages-container,
    // y «lejos del final» es lo mismo que usa render.js para no bajar de golpe al llegar algo (_nxAway: > 300 px del final).
    var mc = document.getElementById('messages-container');
    var jumpBtn = document.getElementById('jump-to-bottom');
    if (!mc || !jumpBtn || jumpBtn._nxBound) return;
    jumpBtn._nxBound = true;
    jumpBtn.classList.remove('hidden');
    var update = function() {
      var away = (mc.scrollHeight - mc.scrollTop - mc.clientHeight) > 300;
      jumpBtn.classList.toggle('visible', away);
    };
    mc.addEventListener('scroll', update, { passive: true });
    jumpBtn.addEventListener('click', function() {
      mc._nxAway = false;
      if (typeof mc.scrollTo === 'function') mc.scrollTo({ top: mc.scrollHeight, behavior: 'smooth' }); else mc.scrollTop = mc.scrollHeight;
      jumpBtn.classList.remove('visible');
    });
    update();
  } catch (e) {
    console.warn('[MAIN] _setupJumpButton error:', e);
  }
}

export function _setupFABButton() {
  try {
    // ble_interface.js ya crea #ble-fab-btn y enlaza togglePanel.
    // NO añadir otro click aquí: provoca doble toggle.
    var fabBtn = document.getElementById('ble-fab-btn');
    if (!fabBtn) return;
  } catch (e) {
    console.warn('[MAIN] _setupFABButton error:', e);
  }
}

export function _toggleVaultUI(isOpen) {
  try {
    var vault = document.getElementById('vault-panel');
    var stream = document.getElementById('nexo-stream');
    if (vault) {
      vault.classList.toggle('vault-hidden', !isOpen);
      vault.classList.toggle('vault-visible', isOpen);
      if (isOpen) {
        vault.style.setProperty('display', 'flex', 'important');
        vault.style.setProperty('visibility', 'visible', 'important');
        vault.style.setProperty('opacity', '1', 'important');
        vault.style.setProperty('pointer-events', 'auto', 'important');
        vault.style.setProperty('position', 'relative', 'important');
        vault.style.setProperty('z-index', '1', 'important');
      } else {
        vault.style.setProperty('display', 'none', 'important');
        vault.style.setProperty('visibility', 'hidden', 'important');
        vault.style.setProperty('opacity', '0', 'important');
        vault.style.setProperty('pointer-events', 'none', 'important');
        vault.style.setProperty('position', 'absolute', 'important');
        vault.style.setProperty('z-index', '-9999', 'important');
      }
    }
    if (stream) {
      stream.style.transform = isOpen ? 'translateX(-20%)' : 'translateX(0)';
    }
  } catch (e) {
    console.warn('[MAIN] _toggleVaultUI error:', e);
  }
}

export function _focusInput(text) {
  try {
    var input = document.getElementById('message-input');
    if (input) {
      input.focus();
      if (text) input.value = text;
    }
  } catch (e) {}
}

export function _forceHideSplash() {
  try {
    var selectors = ['#splash-native', '#splash', '.splash-screen', '[id*="splash"]', '#nexo-setup'];
    for (var i = 0; i < selectors.length; i++) {
      var el = document.querySelector(selectors[i]);
      if (el) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
        setTimeout(function(element) { return function() { element.remove(); }; }(el), 150);
      }
    }
  } catch (e) {
    console.warn('[MAIN] _forceHideSplash error:', e);
  }
}

export function _enableFallbackMode() {
  try {
    console.warn('[NEXO] Activando modo fallback');
    var body = document.body;
    body.classList.add('nexo-fallback-mode');
    var msg = document.createElement('div');
    msg.className = 'fallback-notice';
    msg.innerHTML = '<h3>⚠ ' + t('chat_init_error', 'Nexbeat no pudo abrir') + '</h3> <p>' + t('chat_init_body', 'Reinicia tu teléfono y vuelve a abrirla. No la desinstales: ahí están tus chats.') + '</p>';
    body.appendChild(msg);
  } catch (e) {
    console.error('[MAIN] _enableFallbackMode error:', e);
  }
}
