import { loadRemoved } from './ui/eliminados.js'; // F-90
import { initSinSello } from './ui/sello_oculto.js'; import { esNotas } from './ui/notas.js'; import { programadosInstala } from './ui/programados.js'; import { avisoBotonesInstala } from './ui/aviso_botones.js'; import { installProgramadosUi } from './ui/programados_ui.js'; import { latigoLlega, installLatigo } from './ui/latigo.js'; // D-2, D-5, D-9
import { rxClave } from './core/id_autor.js'; import { meMenciona } from './ui/menciones_texto.js'; import { mencionesOn } from './ui/chat_mute.js'; import { isBlocked } from './ui/bloqueo.js'; // D-1
import { rxMarca, rxTrasGuardar } from './ui/rx_disco.js';
import { vaultLoadContacts, vaultFindContactByNexoId, vaultSaveContact, vaultGetOrCreateContact, initVault, vaultEarlyTombstoned, vaultBorradoPorMi, vaultSyncTombs } from './vault/vault_manager.js';
import { _normId, _PREVIEW_BY_TYPE, _cut, _plainText, _chatKind, _getCurrentContactId, _vista } from './ui/chat_format.js';
import { isGroupId, parseGroupEnvelope, groupAttachment, pideGrupos } from './ui/groups.js'; import { sinLocales } from './ui/ble_ack_shared.js';
import { openGroupChat } from './ui/groups_ui.js';
import { _clearMessageContainer, _setupBackButton } from './ui/chat_nav.js';
import { _loadPersistedMessages, _renderMessage, _removeIncomingPlaceholder, _onFileProgress, _updateMessageStatus, _updateMessageStorageStatus } from './ui/render.js';
import { parseCallSignal } from './ui/calls.js';
import { parseGroupCallSignal, isGroupCallEnvelope } from './ui/group_call.js';
import { _applyChatAction, _setupMessageActions } from './ui/chat_actions.js';
import { autoDiagReceived, autoDiagInit, autoDiagAskOnce } from './ui/autodiag.js'; // autoDiagAskOnce: DECISIÓN 1 (01-12), paso del diagnóstico en la bienvenida de la tienda
import { _notifier, _autoScan, _refreshLinkSubtitle } from './main.js';
import { arranquePaso, arranqueFalla, arranqueSinPulpo } from './ui/arranque_red.js'; // F-156
import { _resumeHdTransfers, _applyHdUpgrade, _onHdSent, _hdOutbox, _videoTimes, _startHd, _resumeHdForMsg } from './ui/video_send.js';
import { _noteContactMessage } from './ui/send.js';
import { isGroupWire, startGroupMedia } from './ui/group_media.js';
import { _msgContactMap } from './ui/chat_state.js';
import { NEXO_CONFIG } from './core/nexo_config.js';
import { NexoApp } from './app/nexo_app.js';
import { _toggleVaultUI, _focusInput, _setupMessageInput, _setupVaultToggle, _setupChatHeader, _setupKeyboardShortcuts, _setupJumpButton, _forceHideSplash, _enableFallbackMode } from './ui/app_setup.js';
import { rem } from './ui/rem.js';
import { initBLEInterface } from './ui/ble_interface.js';
import { createAckSystem } from './ui/ble_ack.js';
import { loadDisplayName, applyDisplayName } from './ui/display_name.js';
import { welcomeSeen } from './ui/welcome_guide.js';
import { guiaInstall } from './ui/guia_chat.js';
import { navidadArrancar } from './ui/navidad.js'; // dueño 22-12: saludo del 24-12 al 6-1, una vez
import { copiaInstalar } from './fenix/copia_cuenta.js';
import { cuentaTrasArrancar } from './ui/cuenta_inicio.js';
import { cercanosInstall } from './ui/cercanos.js'; // D-17
import { estadosLineaInstall } from './ui/estados_linea.js'; import { pistaOpcionesInstall } from './ui/pista_opciones.js'; // F-103
import { primerosInstall, primeraVez, primeraVezHecha, trasElNombre, bienvenidaEnCurso, bienvenidaTermina } from './ui/primeros.js'; // DOC2: los primeros 10 minutos
import { _getBLEContacts } from './ui/ble_helpers.js';
import { notifBannerInit } from './ui/notif_banner.js';
import { buscaTarjeta } from './ui/busca_ajustes.js'; import { buscaTratoPon } from './ui/busca_trato.js';
import { permisosEnFila } from './ui/permisos_fila.js';
import { avatarInit } from './ui/avatar.js';
import { adornoInit } from './ui/adornos.js';
import { updaterInit } from './ui/updater.js';
import { usageInit } from './ui/usage_stats.js';
import { profileInit } from './ui/profile_data.js';
import { profileShareInit } from './ui/profile_share.js'; import { nombreCorrigeInit } from './ui/nombre_corrige.js'; import { tecladoInit } from './ui/teclado_privado.js';
import { presenciaInit } from './ui/presencia_viva.js'; // D-10
import { psiInit } from './ui/psi.js';
import { gameStatsInit } from './ui/game_stats.js';
import { wallpaperInit } from './ui/wallpaper.js';
import { estadosInit } from './ui/estados.js';
import { estadosScreenInit } from './ui/estados_screen.js';
import { NEXO_DIAG } from './core/nap.js';
import { esOculto } from './ui/chats_ocultos.js'; // D-11
import { shareInInit } from './ui/share_in.js'; // 3161: NEXO en el menú «Compartir» de Android (texto y enlaces)
// main.js — abrir el chat correcto (desde un aviso, el único sin leer…) y el mensaje que llega.
// Reestructuración 15-11: movido TAL CUAL desde main.js (solo declaraciones; lo que se ejecuta al arrancar sigue allí, en su orden).



// 2995 (dueño 10-11: «al pulsar una notificación no me manda al chat que mandó el mensaje»): con la app cerrada el nativo avisa
// antes de que el vault y la interfaz estén listos; abrir entonces creaba un contacto «NEXO» vacío o no hacía nada. Espera (hasta
// 30 s) a que la app termine de arrancar y entonces abre el chat.
function _openChatWhenReady(deviceId, n) {
  try {
    if (window.NEXO && window.NEXO.initialized && window.NEXO.app && window.NEXO.app.bleInterface) { _openChatFromNotification(deviceId); return; }
  } catch (e) {}
  if (n < 60) setTimeout(function() { _openChatWhenReady(deviceId, n + 1); }, 500);
}

// 2999 (dueño 10-11: «pulso la notificación y no me abre el chat sino el estado anterior o Ajustes»): el aviso genérico «Mensaje nuevo» no trae
// chat; antes solo se abría si UN solo chat tenía mensajes sin leer (con 20 contactos casi nunca). Ahora se abre el chat con el mensaje sin
// leer MÁS RECIENTE (el que acaba de llegar).
function _latestUnreadChat(bi) {
  var u = bi.unreadSummary().filter(function(x) { return x.count > 0; });
  if (!u.length) return null;
  var best = null, bestAt = -1;
  u.forEach(function(x) {
    var at = 0;
    try {
      if (bi.groups && bi.groups.isGroup(x.chatId)) { var g = bi.groups.get(x.chatId); at = (g && g.lastMessageAt) || 0; }
      else { var c = (vaultLoadContacts() || []).find(function(k) { return _normId(k.nexoId || k.deviceUUID) === _normId(x.chatId); }); at = (c && c.lastMessageAt) || 0; }
    } catch (e) {}
    if (at > bestAt) { bestAt = at; best = x.chatId; }
  });
  return best;
}
function _openSoleUnreadWhenReady(n) {
  try {
    var bi = window.NEXO && window.NEXO.initialized && window.NEXO.app && window.NEXO.app.bleInterface;
    if (bi && typeof bi.unreadSummary === 'function' && _latestUnreadChat(bi)) {
      // hay mensajes: se deja un instante por si llega algo más reciente y se decide con lo que haya
      setTimeout(function() {
        try { var id = _latestUnreadChat(bi); if (id) { console.log('[NOTIF] Aviso genérico tocado: abro el chat con el último mensaje sin leer (' + id + ')'); _openChatFromNotification(id); } } catch (e) {}
      }, 1200);
      return;
    }
  } catch (e) {}
  if (n < 24) setTimeout(function() { _openSoleUnreadWhenReady(n + 1); }, 500);
}

// 3190 (dueño 17-11: «hay que poner esa notificación: hay un contacto que te quiere agregar»): el aviso del teléfono de una solicitud de
// contacto (NetBg, con la app en segundo plano o cerrada) abre «Agregar» en «Solicitudes para ti»; la solicitud llega a la bandeja en el
// mismo arranque (la parte nativa se la pasa a la app: netBgDrain)
function _openRequestsWhenReady(n) {
  try {
    var bi = window.NEXO && window.NEXO.initialized && window.NEXO.app && window.NEXO.app.bleInterface;
    if (bi && typeof bi.openRequests === 'function') {
      _closeSheetsForChat();
      console.log('[NOTIF] Aviso de solicitud de contacto tocado: abro «Solicitudes para ti»');
      bi.openRequests();
      return;
    }
  } catch (e) {}
  if (n < 60) setTimeout(function() { _openRequestsWhenReady(n + 1); }, 500);
}

// Al abrir un chat desde un aviso se cierra lo que hubiera encima (Ajustes, perfiles, un estado): si no, el chat se abre DETRÁS y se ve la pantalla de antes
function _closeSheetsForChat() {
  ['nexo-settings-sheet', 'nexo-profile-sheet', 'nexo-contact-profile', 'estado-overlay'].forEach(function(id) {
    try { var el = document.getElementById(id); if (el && el.parentNode) el.parentNode.removeChild(el); } catch (e) {}
  });
}

function _openChatFromNotification(deviceId) {
  try {
    // #41 (CAMBIOS revisora 20-12): el aviso de una petición de recuperación (Fénix) abre SU tarjeta, no un chat
    if (deviceId === 'nexo_fenix') { console.log('[NOTIF] Aviso de recuperación tocado: muestro la petición'); window.dispatchEvent(new CustomEvent('nexo:fenix:abrir')); return; }
    if (!window.NEXO.app) return;
    _closeSheetsForChat();
    console.log('[NOTIF] Aviso tocado: abro el chat ' + deviceId);
    // Ronda 2760: aviso de un grupo → su chat; aviso sin remitente conocido (Jump con remitente oculto y la app
    // cerrada) → solo se abre la app. Antes se guardaba un "contacto" con ese id
    if (isGroupId(deviceId)) { openGroupChat(_normId(deviceId)); return; }
    if (!/^nx[0-9a-z]{8}$/.test(_normId(deviceId))) return;
    _clearMessageContainer();
    var contact = vaultFindContactByNexoId(deviceId);
    if (!contact) {
      contact = { nexoId: deviceId, displayName: 'NEXO' };
      vaultSaveContact(contact);
    }
    if (!contact.name) contact.name = contact.displayName || 'NEXO';
    // v9.9.52: por openChat (pone a 0 los no leídos y quita la notificación)
    var obi = window.NEXO.app.bleInterface;
    if (obi && typeof obi.openChat === 'function') { obi.openChat(_normId(deviceId)).catch(function() {}); return; }
    window.NEXO.app.activeContact = contact;
    if (window.NEXO.app.bleInterface) {
      window.NEXO.app.bleInterface._activeChatDeviceId = deviceId;
    }
    window.dispatchEvent(new CustomEvent('nexo:ble:openChat', { detail: { contact: contact } }));
    document.body.classList.add('chat-view-active');
    var backBtn = document.getElementById('chat-back-btn');
    if (backBtn) backBtn.classList.add('visible');
    var nameInput = document.getElementById('chat-contact-name');
    if (nameInput) nameInput.value = contact.name || 'NEXO';
    _loadPersistedMessages();
    console.log('[MAIN] Chat abierto desde notificacion:', deviceId);
  } catch (e) {
    console.warn('[MAIN] _openChatFromNotification error:', e);
  }
}

function _handleIncomingMessage(msg) {
  try {
    if (!msg) return;
    // S1: lo que la sincronía pidió porque me faltaba se dibuja en su lugar (hora de quien lo escribió), no al final
    if (!msg.fromVault && !msg._own) { try { var sa = window.bleInterface && window.bleInterface.ackSystem, wts = sa && sa.syncPlaceIncoming ? sa.syncPlaceIncoming(msg.msgId || msg.messageId) : 0; if (wts) { msg.timestamp = wts; msg._syncOld = true; } } catch (e) {} }
    if (msg.fromVault === true) {
      _renderMessage(msg, true);
      return;
    }
    if (msg.content && typeof msg.content === 'string') {
      var trimmed = msg.content.trim();
      if (trimmed.charAt(0) === '{') {
        try {
          var protoCheck = JSON.parse(trimmed);
          if (protoCheck.jump && typeof protoCheck.jump.ttl === 'number') {
            console.warn('[MAIN] Protocol wrapper v1 con jump descartado:', protoCheck.msgId);
            return;
          }
          if (protoCheck.type === 'chat_meta' || protoCheck.type === 'chat_chunk' ||
              protoCheck.type === 'file_meta' || protoCheck.type === 'file_chunk' ||
              protoCheck.type === 'file_resume' || protoCheck.type === 'ack' ||
              protoCheck.type === 'read_receipt' || protoCheck.type === 'ping' || protoCheck.type === 'kx' ||
              protoCheck.type === 'rt' || protoCheck.type === 'rk' || protoCheck.type === 'rq' || protoCheck.type === 'rp' ||
              /^(w[qanfxsk]|l[qanx]|y[qankx])$/.test(protoCheck.type || '') || /^(f[poqdsvanerkcywz]|fq[crnp])$/.test(protoCheck.type || '') ||
              protoCheck.type === 'pong' ||
              protoCheck.t === 'c' || protoCheck.t === 'f' || protoCheck.t === 'n' ||
              protoCheck.t === 'a' || protoCheck.t === 'ba' || protoCheck.t === 'ss' || protoCheck.t === 'sr' || protoCheck.t === 'sd') {
            console.warn('[MAIN] Protocol JSON defensively dropped:', protoCheck.type || protoCheck.t);
            return;
          }
        } catch (e) {}
      }
    }
    // Ronda 2758: señal de llamada que llegó por el camino de los textos largos
    var csg = !msg.groupId ? parseCallSignal(msg.content) : null;
    if (csg) { var bcs = window.bleInterface && window.bleInterface.calls; if (bcs && msg.e2e === true) window.bleInterface._callSignal(msg.senderNexoId || msg.deviceUUID, csg, msg.messageId); else console.warn('[CALL] Señal sin cifrar descartada'); return; }
    // #128: señal de llamada de GRUPO por el camino de los textos largos (como la 1-a-1)
    var gcsg = !msg.groupId ? parseGroupCallSignal(msg.content) : null;
    if (gcsg) { var bgc = window.bleInterface && window.bleInterface.gcall; if (bgc && msg.e2e === true) bgc.onSignal(msg.senderNexoId || msg.deviceUUID, gcsg); else console.warn('[GCALL] Señal sin cifrar descartada'); return; }
    if (isGroupCallEnvelope(msg.content)) { console.warn('[GCALL] Sobre de llamada de grupo no válido descartado'); return; } // P2·S2 c2: nunca al chat (también con groupId)
    // Ronda 2758: mensaje de grupo que llegó por el camino de los textos largos (los cortos ya vienen con groupId)
    var bgs = window.bleInterface && window.bleInterface.groups;
    if (!msg.groupId) {
      var genv = parseGroupEnvelope(msg.content);
      if (genv) {
        // 07-12 (pérdida de datos): con la lista de grupos aún sin leer, se atiende al leerla (antes rehacía el grupo de cero o se perdía)
        if (bgs && bgs.loaded === false && typeof bgs.whenLoaded === 'function') { bgs.whenLoaded(rxClave(msg.senderNexoId || msg.deviceUUID, msg.messageId || msg.msgId), function() { _handleIncomingMessage(msg); }); return; }
        var gr = bgs ? bgs.receive(genv, msg.senderNexoId || msg.deviceUUID, msg.messageId || msg.msgId) : null;
        if (!gr) return;
        msg.groupId = gr.gid; gr.content = sinLocales(gr.content); msg.content = gr.content; msg.directo = 1; /* SEG-R 6 */ // SEG-F: de su autor, por su canal
        if (gr.gf && !groupAttachment(gr.content)) msg.gf = gr.gf; // SEG-F
        var gat = groupAttachment(gr.content);
        if (gat) { msg.attachmentType = gat.attachmentType; msg.attachmentPayload = gat.payload; msg.attachmentMeta = gat.meta || {}; }
        var gpv = gat ? (_PREVIEW_BY_TYPE[gat.attachmentType] || '📎 Archivo') : _cut(_plainText(gr.content), 50);
        if (!vaultBorradoPorMi(gr.gid, msg.messageId || msg.msgId) && !vaultEarlyTombstoned(gr.gid, msg.messageId || msg.msgId, msg.senderNexoId || msg.deviceUUID)) bgs.noteMessage(gr.gid, bgs.memberName(msg.senderNexoId) + ': ' + gpv, msg.timestamp || Date.now());
      }
    }
    // v9.9.45: acción del chat (eliminar para todos): se aplica, no se muestra
    var chatAct = _chatKind(msg.content);
    if (chatAct && chatAct.type === 'nexo_act') {
      if (esNotas(msg.senderNexoId || msg.deviceUUID)) { console.warn('[MAIN] Acción que dice ser mía: ignorada'); return; } // D-2: borraría o cambiaría mis notas // i18n-ok: registro
      // F-23b: una acción de grupo con la lista aún sin leer se atiende al leerla (la larga; la corta ya esperó en ble_receive)
      if (bgs && bgs.loaded === false && typeof bgs.whenLoaded === 'function' && pideGrupos(msg.content)) { var bid = msg.messageId || msg.msgId; bgs.whenLoaded(bid ? rxClave(msg.senderNexoId || msg.deviceUUID, bid) : null, function() {
        _handleIncomingMessage(msg);
        // atendida: si el disco no la pudo guardar mientras esperaba, ya no cuenta como «sin guardar» (sin esto, nunca su ✓✓ y el otro la reenviaba sin fin)
        if (bid) { var bde = msg.senderNexoId || msg.deviceUUID; var bbi = window.bleInterface; rxTrasGuardar(bbi, bid, function(okD) { if (!okD) { rxMarca(bbi, bid, true, bde); rxTrasGuardar(bbi, bid, function() {}, bde); } }, bde); }
      }); return; }
      _applyChatAction(msg.senderNexoId || msg.deviceUUID, chatAct);
      // 06-12: una acción (builds viejas, sin la marca de callado) no es un mensaje: fuera el aviso nativo que pudo dar
      try { var bdn = window.bleInterface; if (bdn && typeof bdn._dropNotif === 'function') bdn._dropNotif(msg.messageId || msg.msgId, msg.senderNexoId || msg.deviceUUID); } catch (eDn) {}
      return;
    }
    // 2974: diagnóstico automático de un probador: a la bandeja de Perfil, nunca al chat
    if (chatAct && chatAct.type === 'nexo_diag') { try { autoDiagReceived(msg.senderNexoId || msg.deviceUUID, chatAct, msg.e2e === true); } catch (e) {} return; }
    var bi = window.NEXO.app && window.NEXO.app.bleInterface;
    var localUUID = (bi && bi.localNexoId) || (bi && bi.localDeviceUUID) || '';
    var senderUUID = msg.senderNexoId || msg.deviceUUID || '';
    if (senderUUID && localUUID && _normId(senderUUID) === _normId(localUUID)) {
      console.log('[MAIN] Mensaje propio ignorado');
      return;
    }
    // 30-11 (diag. S23 → S24 29-11 noche, vídeo de TikTok que salió DOS veces; dueño: la 1.ª burbuja se ve mal y la 2.ª bien): el HD de
    // un vídeo que llega como MENSAJE (por el buzón de archivos o por el reenvío de pendientes, no por el flujo de archivo) creaba otra
    // burbuja: solo `nexo:ble:fileComplete` miraba `hdFor`. Llegue por donde llegue, el HD mejora la burbuja de su previa.
    if (!msg._own && msg.attachmentPayload && msg.attachmentMeta && msg.attachmentMeta.hdFor) {
      console.log('[VIDEO] El HD de ' + msg.attachmentMeta.hdFor + ' llegó como mensaje (' + (msg.messageId || msg.msgId || '?') + '): mejora la burbuja de su previa, no crea otra');
      _applyHdUpgrade(senderUUID, msg.attachmentMeta.hdFor, msg.attachmentPayload, msg.attachmentMeta);
      return;
    }
    // Raíz del «no se ven» (revisora 12-12, diag_escaneo_agregar_12-12.md): con groupId esto volvía a meter en la libreta (nombre
    // genérico) a un ex-contacto que sigue en el grupo → contaba como contacto y salía de «Agregar». Por un grupo nadie se agrega (7A).
    if (msg.senderNexoId && (!msg.groupId || vaultFindContactByNexoId(msg.senderNexoId))) {
      vaultGetOrCreateContact(msg.senderNexoId, msg.senderName || 'NEXO');
      if (bi && typeof bi._applyFxKnown === 'function') bi._applyFxKnown(msg.senderNexoId); // 3176: su primer mensaje fue un texto largo
    }
    // 3175 (prueba de ciudad 17-11): quien lo mandó ya lo ELIMINÓ PARA TODOS (su acción llegó antes que el mensaje): queda «Se eliminó
    // este mensaje», sin su texto ni su adjunto, sin aviso, sin «no leído» y sin vista previa en la lista (vault_early_acts.js)
    var earlyId = msg.messageId || msg.msgId || '';
    if (!msg._own && earlyId && vaultBorradoPorMi(msg.groupId || senderUUID, earlyId)) return; // S-29: lo borré yo y vuelve a llegar (se perdió su ✓✓): ni burbuja ni vista previa
    if (!msg._own && senderUUID && earlyId && vaultEarlyTombstoned(msg.groupId || senderUUID, earlyId, senderUUID)) { // SEG-M6: también en un grupo
      console.log('[CHAT] Llegó ' + earlyId + ', que ' + _normId(senderUUID) + ' ya había eliminado para todos: en blanco y sin aviso');
      if (bi && typeof bi._noteSeen === 'function' && msg.msgId) { try { bi._noteSeen(msg.msgId, senderUUID); } catch (e) {} }
      _renderMessage(Object.assign({}, msg, { deleted: true, content: '', text: '', attachmentType: null, attachmentPayload: null, attachmentRef: null, attachmentMeta: null }));
      return;
    }
    // 3010 (dueño 11-11: «la lista no se ordena desde el último de conversación»): un texto LARGO (> 180 letras, llega troceado
    // por este camino) no subía al contacto arriba ni cambiaba su último mensaje; solo lo hacían los cortos (ble_messages).
    // Ahora todo mensaje 1-a-1 recibido lo anota. Si ya se anotó con la misma hora (los cortos, los archivos), no hace nada.
    if (!msg.groupId && senderUUID && bi && typeof bi.noteContactMessage === 'function') {
      var npv = _vista(msg, 50);
      try { bi.noteContactMessage(senderUUID, npv, msg.timestamp || Date.now(), msg.messageId || msg.msgId); } catch (e) {} // 3183: con su id
    }
    // 3012 (dueño 11-11: avisos sin mensaje): el nativo sabe que ESTE mensaje ya está en el teléfono (también los largos y los
    // archivos, que no pasan por ble_messages): si el otro lo reenvía con esta app cerrada, no sale «Mensaje nuevo»
    if (bi && typeof bi._noteSeen === 'function' && msg.msgId) { try { bi._noteSeen(msg.msgId, senderUUID); } catch (e) {} }
    _renderMessage(msg);
    var suenaLatigo = latigoLlega(senderUUID, msg) === true; // D-9
    if (window.NEXO.app && typeof window.NEXO.app.onMessage === 'function') {
      try { window.NEXO.app.onMessage(msg); } catch (omErr) {}
    }
    // v9.9.52: no leídos, notificación y confirmación de leído (solo con el chat abierto y la app a la vista)
    var senderId = msg.senderNexoId || msg.sender || '';
    var msgId = msg.messageId || msg.msgId || '';
    if (senderId) {
      var sc = vaultFindContactByNexoId(senderId);
      var who = (sc && (sc.name || sc.displayName)) || msg.senderName || 'NEXO';
      var pvw = _vista(msg, 80);
      var grpN = msg.groupId && bgs ? bgs.get(msg.groupId) : null;
      if (grpN) who = bgs.memberName(senderId); // SEG-R 8: como la lista y el chat; el nombre que diga quien no es contacto no vale
      // 3004 (investigación 11-11): la tarjeta de CITA («📦 … esperando que los dos estén en línea») lleva el MISMO id que el archivo
      // que vendrá. Su «leído» marcaba el ARCHIVO como leído en el que lo manda sin haberse entregado (y podía perderse). Para el
      // aviso y el «leído» se usa un id propio (#cita) que no se confirma; cuando llega el archivo de verdad, se confirma él.
      var nId = (msg.attachmentMeta && msg.attachmentMeta.cita && !msg.attachmentPayload && !msg.attachmentRef) ? msgId + '#cita' : msgId;
      // 26-11: el aviso «✅ Se unió al grupo» (gj) es informativo: se ve en el chat pero no suma no-leídos ni suena (el contador variaba 1–3)
      var quiet = !!grpN && /"gj"\s*:\s*1/.test(String(msg.content || ''));
      // 02-12 (dueño, S24↔S23 3204: «veo el aviso y en la lista el mensaje nuevo, pero en el chat no hay nada»): lo que la sincronía
      // recupera es VIEJO y se coloca en su fecha (arriba en el chat): ni aviso ni no-leído, que no parezca un mensaje nuevo
      if (msg._syncOld) quiet = true;
      _notifier.incoming(grpN ? { cid: grpN.id, msgId: nId, name: grpN.name, preview: (esOculto(senderId) ? '' : who + ': ') + pvw, quiet: quiet, mencion: mencionesOn(grpN.id) && !isBlocked(senderId) && meMenciona(msg.content, localUUID) } // D-1
        : { cid: senderId, msgId: nId, name: who, preview: pvw, quiet: quiet, yaSuena: suenaLatigo });
    }
  } catch (err) {
    console.warn('[MAIN] _handleIncomingMessage error:', err && err.message);
  }
}

function _registerCriticalListeners() {
  try {
    window.addEventListener('nexo:ble:deviceConnected', function(e) {
      if (e && e.detail && e.detail.deviceId) {
        if (_autoScan) _autoScan.unregisterDevice(e.detail.deviceId);
      }
    });
    window.addEventListener('nexo:ble:peerReady', function(e) {
      try {
        if (e && e.detail && e.detail.nexoId) {
          var nx = _normId(e.detail.nexoId);
          console.log('[MAIN] peerReady:', nx);
          if (window.NEXO.app && window.NEXO.app.bleInterface) {
            var biP = window.NEXO.app.bleInterface; (typeof biP._avisar === 'function' ? biP._avisar(nx, 'peer_listo') : biP._resendPendingMessages(nx));
          }
          // v9.9.30: vídeos HD que quedaron pendientes o a medias
          setTimeout(function() { _resumeHdTransfers(nx); }, 3000);
          _refreshLinkSubtitle();
        }
      } catch (err) {
        console.warn('[MAIN] peerReady handler error:', err.message);
      }
    });
    window.addEventListener('nexo:hd:reanuda', function(e) { var nx = _normId(e && e.detail && e.detail.nexoId); if (nx) setTimeout(function() { _resumeHdTransfers(nx); }, 1000); }); // F-82
    window.addEventListener('nexo:ble:deviceDisconnected', function(e) {
      if (e && e.detail && e.detail.deviceId) {
        var nid = e.detail.nexoId || e.detail.deviceId;
        if (_autoScan) {
          _autoScan.registerKnownDevice(e.detail.deviceId, nid);
          _autoScan.start();
        }
      }
    });
    // v9.9.34: al abrir un chat se dibuja solo la última página (ver _loadPersistedMessages)
    window.addEventListener('nexo:vault:messagesLoaded', function(e) {
      var d = (e && e.detail) || {};
      if (d.contactId && _normId(d.contactId) === _normId(_getCurrentContactId())) _loadPersistedMessages();
    });
    window.addEventListener('nexo:ble:messageReceived', function(e) {
      if (e && e.detail) {
        _handleIncomingMessage(e.detail);
      }
    });
    vaultSyncTombs('').catch(function() {}); // lo borrado por mí, leído ya (vaultBorradoPorMi mira sin esperar)
    window.addEventListener('nexo:ble:fileComplete', function(e) {
      try {
        var d = e.detail || {};
        if (!d.fileId || !d.data) {
          console.warn('[MAIN] fileComplete ignorado: falta fileId o data', d && d.fileId, !!(d && d.data));
          return;
        }
        var meta = d.meta || {};
        if (meta.hdFor) {
          _applyHdUpgrade(meta.senderNexoId || meta.fromNexoId || meta.fr || d.senderNexoId, meta.hdFor, d.data, meta, d.fileId, meta.fr || d.senderNexoId);
          return;
        }
        _removeIncomingPlaceholder(d.fileId);
        if (vaultBorradoPorMi(meta.g || meta.senderNexoId || meta.fromNexoId || meta.fr || d.senderNexoId, d.fileId)) return; // S-29
        _noteContactMessage(meta.senderNexoId || meta.fromNexoId || meta.fr || d.senderNexoId, meta.type || meta.tp || 'file', Date.now(), d.fileId); // 3183: con su id
        console.log('[MAIN] Archivo recibido via fileComplete:', d.fileId, 'type=', meta.type, 'fr=', meta.fr, 'len=', (d.data || '').length);
        var senderId = meta.senderNexoId || meta.fromNexoId || meta.fromId || meta.fr || d.senderNexoId || null;
        var recvMsg = {
          msgId: d.fileId,
          messageId: d.fileId,
          attachmentType: meta.type || meta.tp || 'file',
          attachmentPayload: d.data,
          attachmentMeta: meta,
          senderNexoId: senderId,
          senderName: meta.fromName || meta.f || 'NEXO',
          _own: false,
          status: 'delivered',
          timestamp: meta.rxTs || meta.ts || Date.now() // ronda 2767: la de llegada (ble_ack.js)
        };
        _handleIncomingMessage(recvMsg);
      } catch (err) {
        console.warn('[MAIN] Error en fileComplete handler:', err && err.message);
      }
    });
    window.addEventListener('nexo:ble:fileProgress', function(e) {
      try { _onFileProgress(e && e.detail); } catch (err) {}
    });
    // Ronda 2758: estado de un mensaje de grupo (el menor de los de cada miembro, groups.js)
    window.addEventListener('nexo:groups:status', function(e) {
      var d = (e && e.detail) || {};
      if (!d.msgId || !d.status) return;
      _updateMessageStatus(d.msgId, d.status);
      _updateMessageStorageStatus(d.msgId, d.status, d.gid);
    });
    window.addEventListener('nexo:ble:ackStatus', function(e) {
      try {
        if (e && e.detail && e.detail.msgId) {
          if (window._sentFallbackTimers && window._sentFallbackTimers[e.detail.msgId]) {
            clearTimeout(window._sentFallbackTimers[e.detail.msgId]);
            delete window._sentFallbackTimers[e.detail.msgId];
          }
          var sid = e.detail.msgId, st = e.detail.status;
          if (/_hd$/.test(sid)) {
            // (el HD de un vídeo de grupo lo lleva group_media.js)
            if ((st === 'delivered' || st === 'read') && !isGroupWire(sid.replace(/_hd$/, ''))) { var base = sid.replace(/_hd$/, ''); _onHdSent(_msgContactMap[base] || (_hdOutbox[base] && _hdOutbox[base].cid), base); }
            return;
          }
          _updateMessageStatus(sid, st);
          _updateMessageStorageStatus(sid, st);
          if (st === 'delivered' || st === 'read') {
            if (_videoTimes[sid] && !_videoTimes[sid].previewS) {
              _videoTimes[sid].previewS = Math.round((Date.now() - _videoTimes[sid].t0) / 1000);
              console.log('[VIDEO] Previa entregada en ' + _videoTimes[sid].previewS + ' s (' + _videoTimes[sid].previewKB + ' KB)');
            }
            if (_hdOutbox[sid]) _startHd(_hdOutbox[sid].cid, sid);
            else _resumeHdForMsg(sid, _msgContactMap[sid]);
          }
        }
      } catch (err) {
        console.warn('[MAIN] Error en ackStatus handler:', err.message);
      }
    });
    console.log('[MAIN] Critical listeners registered early');
  } catch (err) {
    console.warn('[MAIN] _registerCriticalListeners error:', err);
  }
}

async function initializeNexoApp() {
  arranquePaso('permisos');
  try {
    await initVault(); arranquePaso('contactos');
    installLatigo(); // D-9
    loadRemoved(); // F-90: a quién eliminé (también para la parte nativa)
    initSinSello();
    NEXO_CONFIG.assert(typeof NexoApp === 'function', 'NexoApp debe ser una clase valida');
    _registerCriticalListeners();
    var nexoConfig = {
      relayUrls: ['wss://relay.nexo.local:8080', 'wss://backup.nexo.local:8081'],
      bleTimeout: (NEXO_CONFIG && NEXO_CONFIG.TIMEOUTS && NEXO_CONFIG.TIMEOUTS.BLE) ? NEXO_CONFIG.TIMEOUTS.BLE : 30000,
      enableGestures: true,
      enableMesh: true,
      onMessage: function(msg) {
        console.log('[NEXO] Mensaje recibido:', msg.msgId || msg.messageId);
      },
      onStatusChange: function(mode) {
        console.log('Modo:', mode);
      },
      onError: function(err) {
        console.error('App error:', err);
      },
      onVaultStateChange: function(isOpen) { _toggleVaultUI(isOpen); },
      actionCallbacks: {
        onReact: function(id) { rem.success('Reaccion anadida', 'REACT_OK'); },
        onReply: function(id) { _focusInput(id ? ('@' + id.substr(0, 8) + ' ') : ''); },
        onForward: function(id) { rem.info('Listo para reenviar', 'FORWARD_READY'); }
      }
    };
    window.NEXO.app = new NexoApp(nexoConfig);
    try {
      if (!window.bleInterface) {
        initBLEInterface();
      }
    } catch (bleInitErr) {
      console.warn('[MAIN] initBLEInterface error:', bleInitErr);
    }
    try {
      // FIX v9.9.26: NEXO.app.bleInterface se asigna en NEXO.app.init() (más abajo), así que aquí
      // seguía en null y el AckSystem nunca se vinculaba (sin entregado/leído, sendFile rechazado).
      var biEarly = (window.NEXO.app && window.NEXO.app.bleInterface) || window.bleInterface;
      if (biEarly) {
        var ackEarly = createAckSystem(biEarly);
        biEarly.setAckSystem(ackEarly);
        console.log('[MAIN] BleAckSystem vinculado EARLY');
        installProgramadosUi(); // D-5
        avisoBotonesInstala(programadosInstala(ackEarly._whenMyNx().then(function() { var g = biEarly.groups; return !g || g.loaded !== false ? null : new Promise(function(si) { g.whenLoaded('programados', si); }); }))); // F-196: después, con contactos y grupos leídos
      } else {
        console.warn('[MAIN] BleAckSystem NO vinculado: bleInterface no disponible');
      }
    } catch (ackEarlyErr) {
      console.warn('[MAIN] AckSystem early vinculo fallo:', ackEarlyErr);
    }
    setTimeout(function() {
      var bi = window.NEXO.app && window.NEXO.app.bleInterface;
      var ack = bi && bi.ackSystem;
      if (ack && typeof ack.resumeOutgoingTransfers === 'function') {
        ack.resumeOutgoingTransfers();
      }
    }, 3000);
    try {
      if (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) {
        window.Capacitor.Plugins.NexoBLE.addListener('onNotificationOpened', function(event) {
          if (event && event.deviceId === 'nexo_requests') {
            // 3190 (dueño 17-11): aviso «… quiere agregarte» → «Agregar» en «Solicitudes para ti» (no es un chat)
            setTimeout(function() { _openRequestsWhenReady(0); }, 500);
          } else if (event && event.deviceId) {
            setTimeout(function() {
              _openChatWhenReady(event.deviceId, 0);
            }, 500);
          } else if (event && event.source === 'wake') {
            // El aviso genérico «Mensaje nuevo» (despertar por FCM) no sabe quién escribió: al tocarlo se abre el chat SOLO si
            // hay un único chat con mensajes sin leer (si hay varios, se queda en la lista)
            setTimeout(function() { _openSoleUnreadWhenReady(0); }, 500);
          }
        });
      }
    } catch (notifErr) {
      console.log('[MAIN] Notificacion listener no disponible:', notifErr);
    }
    // 3161: un texto o enlace compartido con NEXO desde otra app (el nativo lo retiene hasta aquí; la hoja sale con la app lista)
    shareInInit();
    // Al arrancar, los contadores de la app mandan sobre las notificaciones que hubiera en el teléfono
    // La PRIMERA vez (vino de la portada): los permisos en fila y, si llegó por la invitación de un amigo, «X te está esperando» (primeros.js).
    try { navidadArrancar(); } catch (e) { console.warn('[NAVIDAD] ' + (e && e.message)); }
    primerosInstall(); cercanosInstall(); estadosLineaInstall(); pistaOpcionesInstall(); guiaInstall(); // dueño 05-12: la guía interactiva salta lo que el usuario ya hizo de verdad
    // Fénix fase 3 (06-12): copia de la cuenta (teléfono con contraseña y Google Block Store), al día sola; la oferta, fuera de un chat
    // y pasada la bienvenida; Fénix si se pidió en la portada («Ya tengo cuenta» sin copia)
    copiaInstalar(window.bleInterface); cuentaTrasArrancar(window.bleInterface);
    // 05-12 (dueño, bienvenida ≤ 40 s, ESTANDAR §1.9 l): identidad AUTOMÁTICA, sin «¿Cómo te llamas?» al arrancar (el nombre fijo, si ya lo
    // eligió, se aplica; si no, sus contactos ven el del teléfono hasta que se ponga el suyo en Perfil); la pregunta del diagnóstico,
    // después del primer chat (autodiag.js mira bienvenidaEnCurso).
    // F-132 (dueño 23-12): los permisos se piden UNA sola vez, en fila (permisos_fila.js); en un teléfono nuevo, nada más pasar la portada.
    // Todo lo demás que pueda salir encima espera a que terminen.
    var _nuevo = primeraVez(), _permisos = new Promise(function(res) { setTimeout(function() { permisosEnFila().then(res, res); }, _nuevo ? 1200 : 4000); });
    setTimeout(function() {
      _notifier.syncNative();
      loadDisplayName().then(function() { applyDisplayName(window.bleInterface); return _permisos; }).then(function() {
        notifBannerInit(); buscaTarjeta(); // F-165 (apagado)
        if (_nuevo) { primeraVezHecha(); _finBienvenida(); }
        var sigue = function() { trasElNombre(); _guiaVista(); };
        if (bienvenidaEnCurso() || !autoDiagAskOnce(sigue)) sigue();
      }).catch(function() {});
    }, 4000);
    // 05-12 (bienvenida ≤ 40 s): la guía larga de 10 pantallas ya NO sale sola (la portada dice lo que ofrecemos en una); se ve en
    // Ajustes → Diagnóstico y ayuda → Guía de bienvenida
    function _guiaVista() { try { if (!welcomeSeen()) localStorage.setItem('nexo_welcome_done', '1'); } catch (e) {} }
    // La bienvenida termina con la PRIMERA respuesta, ya fuera del chat
    function _finBienvenida() {
      var onMsg = function(e) {
        var d = (e && e.detail) || {}; if (d.groupId) return;
        window.removeEventListener('nexo:ble:messageReceived', onMsg);
        var tries = 0, wait = function() { if (_getCurrentContactId() && tries++ < 900) { setTimeout(wait, 2000); return; } bienvenidaTermina(); };
        setTimeout(wait, 2500);
      };
      window.addEventListener('nexo:ble:messageReceived', onMsg);
    }
    var initPromise = window.NEXO.app.init();
    var timeoutPromise = new Promise(function(resolve, reject) {
      setTimeout(function() { reject(new Error('INIT_TIMEOUT')); }, (NEXO_CONFIG && NEXO_CONFIG.TIMEOUTS && NEXO_CONFIG.TIMEOUTS.CONNECT) ? NEXO_CONFIG.TIMEOUTS.CONNECT + 3000 : 13000);
    });
    try {
      await Promise.race([initPromise, timeoutPromise]);
    } catch (timeoutErr) {}
    // F-ROTID (21-12): «listo» se marca cuando el NEXO ID propio ya está (lo lee ble_startup._initNexoId del almacén, aparte); antes se
    // marcaba sin él y quien esperaba «listo» (abrir desde un aviso, compartir) encontraba localNexoId = null. Sin await: lo demás del
    // arranque sigue. Tope 5 s: con el almacén sin poder leerse la app se da por lista igual. `initDone` evita el doble arranque (main.js).
    window.NEXO.initDone = true;
    (function() {
      var bi = (window.NEXO.app && window.NEXO.app.bleInterface) || window.bleInterface, hecho = false;
      var marcar = function() { if (hecho) return; hecho = true; window.NEXO.initialized = true; buscaTratoPon(bi); };
      if (!bi || bi.localNexoId || bi.isDummyMode || typeof bi._whenLocalId !== 'function') { marcar(); return; } // sin nativo no hay ID que esperar
      setTimeout(marcar, 5000);
      bi._whenLocalId().then(marcar, marcar);
    })();
    startGroupMedia(); // ronda 2764: HD y archivos grandes en grupos (reanudar lo pendiente)
    avatarInit(); // ronda 2765: foto de perfil
    adornoInit(); // D-22: adornos de Navidad
    updaterInit(); // 2986: avisa de una versión nueva (solo compilaciones con número; consulta GitHub, público)
    usageInit(); // 2989: contadores de uso y resumen diario al desarrollador
    autoDiagInit(); // 2974: diagnóstico automático al desarrollador (síntomas → mensaje oculto nexo_diag)
    profileInit(); // ronda 2910: datos de mi perfil (nombre y apellido, teléfono, correo — opcionales)
    loadDisplayName().then(function() { applyDisplayName(window.bleInterface); }); // #dueño 06-11: el nombre fijo elegido pisa el del teléfono (lo ven los contactos)
    nombreCorrigeInit(); // D-12
    profileShareInit(); // #dueño 04-11: compartir mis datos COMPLETOS con los contactos por E2E + guardar los suyos (perfil 2b/3)
    presenciaInit(); // D-10
    tecladoInit(); // D-3
    psiInit(); // #dueño 04-11 paso 3: «contactos en común» por PSI (psi.js) — al conectar, el ID menor inicia el cálculo
    gameStatsInit(); // #dueño 05-11: ranking cabeza a cabeza de los juegos (Fase A)
    wallpaperInit(); // ronda 2889: fondo de pantalla (lista + chats)
    estadosInit(); // ronda 2799: Estados (Stream fase 1)
    estadosScreenInit(); // 3169 (dueño 17-11): los estados en su propia pantalla, deslizando Contactos hacia la izquierda
    window.addEventListener('nexo:avatar', function() { var b = window.bleInterface; if (b) { try { b.renderContactsList(); } catch (e) {} } });
    try {
      if (window.NEXO.app && window.NEXO.app.bleInterface) {
        var bi = window.NEXO.app.bleInterface;
        console.log('[MAIN] BLE Interface estado:', {
          localUUID: bi.localDeviceUUID,
          activeChatId: bi._activeChatDeviceId,
          contacts: bi.getBLEContacts ? bi.getBLEContacts().length : 0
        });
      }
    } catch (logErr) { console.warn('[MAIN] Log BLE error:', logErr); }
    _setupMessageInput();
    _setupMessageActions();
    _setupVaultToggle();
    _setupChatHeader();
    _setupKeyboardShortcuts();
    _setupJumpButton();
    _setupBackButton();
    arranquePaso('interfaz');
    await _loadPersistedMessages();
    console.log('[MAIN] Fase 4 hooks OK');
    NEXO_DIAG.hideSplash();
    _forceHideSplash(); arranquePaso('montada'); arranqueSinPulpo();
    console.log('NEXO ' + window.NEXO.version + ' Inicializado');
    try {
      var status = window.NEXO.app.getStatus ? window.NEXO.app.getStatus() : null;
      if (status) console.log('[NEXO STATUS]', status);
    } catch (statusErr) {}
  } catch (error) {
    console.error('Error en NexoApp:', error);
    arranqueSinPulpo();
    try {
      NEXO_DIAG.error('APP_INIT_ERROR', error.message || 'unknown');
      NEXO_DIAG.hideSplash();
    } catch (diagErr) {}
    _forceHideSplash();
    _enableFallbackMode();
    arranqueFalla('montar la app', error); // F-156
  }
}

export { _openChatWhenReady, _openRequestsWhenReady, _latestUnreadChat, _openSoleUnreadWhenReady, _closeSheetsForChat, _openChatFromNotification, _handleIncomingMessage, _registerCriticalListeners, initializeNexoApp };
