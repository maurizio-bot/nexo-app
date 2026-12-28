// D-15b (dueño 24-12: «y luego que tengan todos los botones completos»). Chromium real a 360×640. Recorre la app pantalla a pantalla
// (lista, menús, chat y sus hojas, grupo, Perfil, cada sección de Ajustes, estados, cámara, llamadas, juegos, avisos de arranque) y de CADA
// cosa que se toca y se ve comprueba (botones_mide.js): que alguien responda al toque, que el lector de pantalla tenga algo que leer, que
// reciba el efecto del motor (press.js: hundido, onda y vibración; que se vea bien lo mira pressall.js), que no esté cortada, que no se pise
// con otra y que el área de toque real llegue a 44 px (tocando a 21 px del centro).
// Una pantalla que no se abre también es un fallo (si no, dejaría de mirarse sin que nadie lo note).
// BOTONES_SOLO=<pantallas separadas por coma>. BOTONES_SHOTS=<carpeta>: una captura de cada pantalla.
// BOTONES_LISTA=<archivo>: añade ahí la lista (la repetición de una roja no la pisa).
// Uso: node botones.js <dir_build>. Imprime BOTONES {json}; la lista entera, en last_logs_botones.txt
'use strict';
process.env.SHOTS_VIEWPORT = '360x640';
const fs = require('fs'), path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { instala, ayuda } = require('./botones_mide');
const buildDir = path.resolve(process.argv[2]), dist = path.join(buildDir, 'dist');
const SOLO = (process.env.BOTONES_SOLO || '').split(',').filter(Boolean), shots = process.env.BOTONES_SHOTS || '';
const SEL = (/PRESS_SELECTOR\s*=\s*'([^']+)'/.exec(fs.readFileSync(path.join(buildDir, 'src', 'ui', 'press.js'), 'utf8')) || [])[1];
const o = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true };
const logs = [], lista = [];
const r = { prueba: 'botones', pantallas: 0, vistos: 0, sin_abrir: [], fallos: {}, mal: [] };

// Lo que se usa para abrir (en la página)
function base() {
  window.c = (s) => { const e = document.querySelector(s); if (e) e.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); return !!e; };
  window.z = (ms) => new Promise((s) => setTimeout(s, ms));
  window.fila = (n) => Array.from(document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent.includes(n));
  window.at = (t) => c('.attach-menu-item[data-type="' + t + '"]');
  window.CC = () => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} }));
  window.escribe = (t) => { const i = document.getElementById('message-input'); i.value = t; try { i.setSelectionRange(t.length, t.length); } catch (e) {} i.dispatchEvent(new Event('input', { bubbles: true })); };
  window.fuera = (...ids) => ids.forEach((i) => document.querySelectorAll(i).forEach((e) => e.remove()));
  window.menuMsg = async (n) => { const l = Array.from(document.querySelectorAll('#messages-container .message.own')).filter((m) => m.querySelector('.msg-content')), m = l[l.length - 1 - (n || 0)]; m.querySelector('.msg-content').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 300 })); await z(500); };
  window.chat = async (id) => { await window.bleInterface.openChat(id); await z(900); };
  window.info = async (b) => { window.NEXO_openChatInfo(window.idB); await z(400); if (b) { c('#nexo-chat-info ' + b); await z(400); } };
  window.conFotos = async () => { // D-13: tres fotos y un documento de hace días, de 120 MB cada uno en el disco. Los dos más viejos son míos y entregados: lo recibido no se quita sin constar que se vio
    if (window.__fotos) return; window.__fotos = 1; const pl = window.Capacitor.Plugins.NexoBLE, lf = pl.listFiles.bind(pl), D = 86400000, cv = document.createElement('canvas'); cv.width = 320; cv.height = 240; const g = cv.getContext('2d');
    pl.listFiles = async (x) => { const l = await lf(x); return { files: l.files, sizes: l.files.map((f) => (/^nexo_att_/.test(f) ? 120 * 1048576 : 0)) }; };
    for (let i = 0; i < 4; i++) { for (let k = 0; k < 400; k++) { g.fillStyle = 'hsl(' + (i * 90 + k % 60) + ',60%,' + (30 + k % 40) + '%)'; g.fillRect((k * 37) % 320, (k * 53) % 240, 40, 30); }
      const reloj = Date.now, cuando = reloj() - (9 - i) * D; Date.now = () => cuando; // (llegaron entonces)
      await window.vaultAppendMessage(window.idB, { msgId: 'msgviejo' + i, messageId: 'msgviejo' + i, _own: i < 2, senderNexoId: window.idB, status: 'delivered', timestamp: cuando, content: '[adjunto]', attachmentType: i === 1 ? 'file' : 'image', attachmentPayload: cv.toDataURL('image/jpeg', 0.9).split(',')[1], attachmentMeta: Object.assign({ format: 'jpeg', size: 120 * 1048576 }, i === 1 ? { name: 'contrato.pdf', mime: 'application/pdf' } : { caption: 'Foto del viaje ' + (i + 1) }) }); Date.now = reloj; }
  };
  window.sec = async (k) => { if (!document.getElementById('nexo-settings-sheet')) { c('#nexo-settings-btn'); await z(700); } c('.nx-set-row[data-sec="' + k + '"]'); await z(500); };
  window.llamada = (st) => {
    const bi = window.bleInterface; if (!window.__cReal) window.__cReal = bi.calls; st.startedAt = Date.now(); const nada = () => {};
    bi.calls = { call: { state: st.state, nx: st.nx, id: st.id }, state: () => st, videoViews: () => ({}), remoteVideoLive: () => false, btVista: () => false, _link: () => 'lan:1', flipCamera: nada, shareScreen: () => Promise.resolve(false), camera: nada, mute: nada, hangup: nada, accept: nada, reject: nada, toVideo: () => Promise.resolve(false), start: () => Promise.resolve(), askCamPermission: nada, handoff: () => null };
    window.dispatchEvent(new CustomEvent('nexo:call', { detail: st }));
  };
  window.cuelga = async (id) => { window.dispatchEvent(new CustomEvent('nexo:call', { detail: { state: 'ended', nx: window.idB, id, reason: 'hangup' } })); if (window.__cReal) window.bleInterface.calls = window.__cReal; await z(1900); };
  window.grupal = (st) => {
    const bi = window.bleInterface, nada = () => {}; if (!('__gReal' in window)) window.__gReal = bi.gcall || null;
    bi.gcall = { gc: st, state: () => st, shareScreen: () => Promise.resolve(false), mute: nada, camera: nada, flip: nada, hangup: nada, accept: nada, reject: nada, cancelInvite: nada, addMember: () => Promise.resolve(), videoViews: () => ({}) };
    window.dispatchEvent(new CustomEvent('nexo:gcall', { detail: st }));
  };
  window.cuelgaG = async () => { window.dispatchEvent(new CustomEvent('nexo:gcall', { detail: null })); window.bleInterface.gcall = window.__gReal; await z(600); };
  new MutationObserver(() => { const s = document.getElementById('nexo-call-screen'); if (s && s.classList.contains('nc-hide')) s.classList.remove('nc-hide'); }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
}

// [nombre, dónde está, cómo se abre, cómo se cierra]. `chat`: dentro del chat con Beto; `grupo`: en el del grupo; `lista`: en Chats
const P = [
  ['lista', '#app, #contacts-view', 'lista', () => {}, () => {}],
  ['lista: menú de contacto', '.ble-contact-menu', 'lista', async () => { fila('Beto').querySelector('.ble-contact-avatar').click(); await z(300); }, () => document.body.click()],
  ['lista: menú de grupo', '#nexo-group-menu', 'lista', () => window.NEXO_openGroupMenu(window.__gid), () => c('.gm-cancel')],
  ['lista: buscar', '#nexo-contacts-search-bar, #nx-busca', 'lista', async () => { window.NEXO_contactSearch.open(); const i = document.getElementById('nexo-contacts-search-input'); i.value = 'hola'; i.dispatchEvent(new Event('input', { bubbles: true })); await z(900); }, () => c('#nexo-contacts-search-close')],
  ['lista: solicitudes', '#ble-req-banner', 'lista', async () => { localStorage.setItem('nexo_req_in', JSON.stringify([{ id: 'nx0solic01', name: 'Carla', at: Date.now() }])); window.bleInterface.renderContactsList(); await z(700); }, async () => { localStorage.removeItem('nexo_req_in'); window.bleInterface.renderContactsList(); await z(400); }],
  ['lista: archivar y deshacer', '#nx-lv-undo', 'lista', async () => { fila('Beto').querySelector('.ble-contact-avatar').click(); await z(300); c('.ble-contact-menu [data-action="archive"]'); await z(300); }, () => c('#nx-lv-undo button')],
  ['agregar', '#ble-panel', 'lista', async () => { c('#ble-fab-btn'); await z(700); }, () => window.__nexoHandleBack()],
  ['agregar: buscar por ID', '#ble-panel', 'lista', async () => { c('#ble-fab-btn'); await z(700); document.getElementById('ble-addid-input').value = 'NX0NADIE01'; c('#ble-addid-btn'); for (let i = 0; i < 150 && !document.querySelector('#nx-id-sale .nx-bg-manda'); i++) await z(100); await z(300); }, () => { c('#nx-id-sale .nx-bg-cierra'); window.__nexoHandleBack(); }],
  ['crear grupo', '#nexo-group-sheet', 'lista', () => window.NEXO_newGroupWith(), () => c('#nexo-group-cancel')],
  ['chat', '#chat-header, #input-area, #messages-container, #e2e-banner', 'chat', () => {}, () => {}],
  ['chat: aviso de cifrado', '#e2e-banner', 'chat', async () => { c('#e2e-banner'); await z(800); }, () => {}],
  // 25-12: un botón de 40 px con borde se quedaba en 42 de toque (el área se medía desde dentro del borde); según la letra del teléfono, «Cerrar» mide eso
  ['medida: botón con borde', '#prueba-borde', 'chat', () => { const d = document.createElement('div'); d.id = 'prueba-borde'; d.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:#000;display:flex;align-items:center;justify-content:center'; d.innerHTML = '<button type="button" style="box-sizing:border-box;height:40px;width:90px;padding:0;border:1px solid #fff">Cerrar</button>'; d.firstChild.onclick = () => {}; document.body.appendChild(d); }, () => fuera('#prueba-borde')],
  ['chat: mostrar QR', '#qr-show-overlay', 'chat', async () => { if (!document.querySelector('.e2e-qr-show')) { c('#e2e-banner'); await z(800); } c('.e2e-qr-show'); await z(400); }, () => fuera('#qr-show-overlay')],
  ['chat: foto del contacto', '#nexo-photo-view', 'chat', () => c('#chat-contact-avatar'), () => window.__nexoHandleBack()],
  ['chat: información', '#nexo-chat-info', 'chat', () => info(), () => window.__nexoHandleBack()],
  ['chat: temporales', '#nexo-dsp-sheet', 'chat', () => info('.chat-disappear'), () => fuera('#nexo-dsp-sheet', '#nexo-chat-info')],
  ['chat: espacio', '#nexo-tope-sheet', 'chat', async () => { await conFotos(); await info('.chat-tope'); await z(500); }, () => fuera('#nexo-tope-sheet', '#nexo-chat-info')],
  ['chat: espacio al confirmar', '#nexo-tope-ok', 'chat', async () => { await conFotos(); await info('.chat-tope'); await z(500); c('#nexo-tope-sheet .tope-250'); await z(500); }, () => fuera('#nexo-tope-ok', '#nexo-chat-info')],
  ['chat: archivo quitado', '#messages-container', 'chat', async () => { await conFotos(); window.NEXO_tope.pon(window.idB, 250 * 1048576); await window.NEXO_tope.aplica(window.idB); CC(); await z(300); await chat(window.idB); document.querySelector('.nx-quitado').scrollIntoView({ block: 'center' }); await z(300); }, () => window.NEXO_tope.pon(window.idB, 0)],
  ['chat: silenciar', '#nexo-mute-menu', 'chat', () => info('.chat-mute'), () => fuera('#nexo-mute-menu', '#nexo-chat-info')],
  ['chat: bloquear', '#nexo-block-menu', 'chat', () => info('.chat-block'), () => fuera('#nexo-block-menu', '#nexo-chat-info')],
  ['chat: menú de mensaje', '#nexo-select-bar, #nexo-msg-menu, #nexo-react-strip', 'chat', () => menuMsg(), () => c('#nexo-select-close')],
  ['chat: varios elegidos', '#nexo-select-bar, #nexo-select-actions', 'chat', async () => { await menuMsg(); await menuMsg(1); }, () => c('#nexo-select-close')],
  ['chat: reenviar', '#nexo-forward-sheet', 'chat', async () => { await menuMsg(); c('#nexo-msg-menu .mm-forward'); }, () => c('#nexo-forward-cancel')],
  ['chat: responder', '#reply-bar', 'chat', async () => { await menuMsg(); c('#nexo-msg-menu .mm-reply'); }, () => c('#reply-bar .reply-cancel')],
  ['chat: editar', '#edit-bar', 'chat', async () => { await menuMsg(); c('#nexo-msg-menu .mm-edit'); }, () => c('#edit-bar .edit-cancel')],
  ['chat: fijado', '#nexo-pin-bar', 'chat', async () => { await menuMsg(); c('#nexo-msg-menu .mm-pin'); await z(600); }, () => {}],
  ['chat: destacados', '#nexo-starred-sheet', 'chat', async () => { await menuMsg(); c('#nexo-msg-menu .mm-star'); await z(500); await info('.chat-starred'); }, () => { c('#nexo-starred-close'); fuera('#nexo-chat-info'); }],
  ['chat: buscar', '#nexo-search-bar', 'chat', async () => { at('search'); await z(300); const i = document.getElementById('nexo-search-input'); i.value = 'hola'; i.dispatchEvent(new Event('input', { bubbles: true })); }, () => c('#nexo-search-close')],
  ['chat: adjuntar', '#attach-menu', 'chat', async () => { c('#attach-btn'); await z(400); }, () => c('#attach-btn')],
  ['chat: adjuntar, todo', '#attach-menu', 'chat', async () => { c('#attach-btn'); await z(300); c('.attach-more'); await z(400); }, () => c('#attach-btn')],
  ['chat: stickers', '#sticker-sheet', 'chat', async () => { at('sticker'); await z(800); }, () => fuera('#sticker-sheet')],
  ['chat: crear sticker', '#sticker-editor', 'chat', async () => { at('sticker'); await z(700); c('.sticker-create'); await z(500); }, () => { c('#stedit-cancel'); fuera('#sticker-sheet', '#sticker-editor'); }],
  ['chat: encuesta', '#poll-sheet', 'chat', () => at('poll'), () => c('#poll-cancel')],
  ['chat: compartir contactos', '#nexo-share-sheet', 'chat', () => at('contact'), () => c('#nexo-share-cancel')],
  ['chat: programar', '#nexo-prog-sheet', 'chat', () => { escribe('hola'); at('programar'); }, () => { fuera('#nexo-prog-sheet'); escribe(''); }],
  ['chat: programar, día y hora', '#nexo-prog-sheet', 'chat', async () => { escribe('hola'); at('programar'); await z(300); c('.prog-otra'); }, () => { fuera('#nexo-prog-sheet'); escribe(''); }],
  ['chat: programados', '#nx-prog-bar, #nexo-prog-lista', 'chat', async () => { escribe('hola'); at('programar'); await z(300); c('.prog-1h'); await z(700); c('#nx-prog-bar'); }, async () => { c('#nexo-prog-lista .prog-borra'); await z(500); fuera('#nexo-prog-lista'); }],
  ['chat: grabando', '#voice-bar', 'chat', async () => { escribe(''); for (let k = 0; k < 3; k++) { document.getElementById('send-btn').click(); await z(1300); if (document.getElementById('voice-bar').style.display !== 'none') break; } }, async () => { c('#voice-cancel'); await z(800); }],
  ['grupo', '#chat-header, #input-area, #messages-container', 'grupo', () => {}, () => {}],
  ['grupo: mencionar', '#nx-mn-lista', 'grupo', () => escribe('@'), () => escribe('')],
  ['grupo: a quién llegó', '#nexo-gstatus-sheet', 'grupo', () => c('#messages-container .msg-status[data-msg-id]'), () => fuera('#nexo-gstatus-sheet')],
  ['grupo: ajustes', '#nexo-gset', 'grupo', () => window.NEXO_openGroupSettings(window.__gid), () => window.__nexoHandleBack()],
  ['grupo: agregar', '#nexo-gset-addl', 'grupo', async () => { window.NEXO_openGroupSettings(window.__gid); await z(400); c('.gset-add'); }, () => fuera('#nexo-gset-addl', '#nexo-gset')],
  ['grupo: tarjeta de miembro', '#nexo-member-card', 'grupo', async () => { window.NEXO_openGroupSettings(window.__gid); await z(400); c('.gset-member[data-nx="' + window.idB + '"]'); }, () => fuera('#nexo-member-card', '#nexo-gset')],
  ['perfil', '#nexo-profile-sheet', 'lista', async () => { c('#nexo-profile-btn'); await z(600); }, () => c('#nexo-profile-close')],
  ['perfil: adornos', '#nexo-adornos', 'lista', async () => { c('#nexo-profile-btn'); await z(600); c('#nexo-ad-mas'); await z(500); }, async () => { c('#nexo-ad-listo'); await z(300); fuera('#nexo-adornos'); c('#nexo-profile-close'); }],
  ['ajustes', '#nexo-settings-sheet', 'lista', async () => { c('#nexo-settings-btn'); await z(800); }, () => c('#nexo-settings-close')],
].concat(['app', 'sec', 'look', 'notif', 'net', 'backup', 'diag'].map((k) => ['ajustes: ' + k, '#nexo-settings-sheet', 'lista', new Function('return sec("' + k + '")'), () => { c('#nexo-settings-back'); c('#nexo-settings-close'); }])).concat([
  ['ajustes: gracias', '#nexo-thanks', 'lista', async () => { await sec('sec'); c('#nexo-about-thanks'); }, () => { c('#nexo-thanks-close'); fuera('#nexo-settings-sheet'); }],
  ['ajustes: internet prestado', '#nexo-gwhoja', 'lista', async () => { await sec('sec'); c('#nexo-about-gw'); }, () => { c('#nexo-gwhoja-close'); fuera('#nexo-settings-sheet'); }],
  ['aviso: internet prestado', '#nx-gwaviso', 'lista', () => { const x = window.bleInterface.net.gw.rec; x.recortado = true; window.dispatchEvent(new CustomEvent('nexo:gwlimite')); }, () => { c('#nx-gwaviso-ok'); window.bleInterface.net.gw.rec.recortado = false; }],
  ['ajustes: evidencia', '#nexo-evid', 'lista', async () => { await sec('sec'); c('#nexo-evid-btn'); await z(500); }, () => { fuera('#nexo-evid', '#nexo-settings-sheet'); }],
  ['traer mi cuenta', '#nexo-move-screen', 'lista', async () => { window.NEXO_moveReceive(); await z(1500); }, () => c('#nexo-move-screen .move-close')],
  ['notas', '#chat-header, #input-area', 'lista', async () => { c('#nexo-profile-btn'); await z(600); c('#nexo-open-notas'); await z(700); }, () => CC()],
  ['estados', '#estados-screen', 'lista', async () => { window.NEXO_addMyStatus('hola'); await z(400); window.__nexoEstadosOpen(window.yo); await z(800); }, () => window.__nexoEstadosBack()],
  ['estados: crear', '#estado-overlay', 'lista', () => window.NEXO_composeStatus(), () => window.__nexoHandleBack()],
  ['estados: los míos', '#estado-mios', 'lista', () => window.NEXO_openMyStatuses(), () => window.__nexoHandleBack()],
  ['estados: quién los ve', '#estado-priv', 'lista', async () => { window.NEXO_openMyStatuses(); await z(400); c('#estado-privacidad'); await z(300); }, () => fuera('#estado-priv', '#estado-overlay')],
  ['cámara', '#camera-preview-overlay', 'chat', async () => { at('camera'); await z(1500); }, () => {}],
  ['cámara: revisar', '#cam-review', 'chat', async () => { at('camera'); await z(1500); c('#camera-btn-capture'); await z(1200); }, () => c('#camera-btn-close')],
  ['visor de fotos', '#fullscreen-media-overlay', 'lista', () => { const k = document.createElement('canvas'); k.width = 300; k.height = 200; k.getContext('2d').fillRect(0, 0, 300, 200); window.__nexoOpenMedia(k.toDataURL('image/jpeg'), 'image'); }, () => window.__nexoCloseMedia()],
  ['llamando', '#nexo-call-screen', 'lista', () => llamada({ state: 'calling', nx: window.idB, id: 'b1', video: true }), () => cuelga('b1')],
  ['llamada entrante', '#nexo-call-screen', 'lista', () => llamada({ state: 'ringing', nx: window.idB, id: 'b2', video: true }), () => cuelga('b2')],
  ['llamada de voz', '#nexo-call-screen', 'lista', () => llamada({ state: 'active', nx: window.idB, id: 'b3', video: false }), () => cuelga('b3')],
  ['videollamada', '#nexo-call-screen', 'lista', () => llamada({ state: 'active', nx: window.idB, id: 'b4', video: true, camState: 'on' }), () => cuelga('b4')],
  ['llamada: compartir pantalla', '#nexo-scr-ask', 'lista', async () => { llamada({ state: 'active', nx: window.idB, id: 'b5', video: true, camState: 'on' }); await z(500); c('#nexo-call-screen .call-screen'); }, async () => { c('#nexo-scr-ask .nc-ask-no'); await cuelga('b5'); }],
  ['llamada: agregar', '#nexo-contact-picker', 'lista', async () => { llamada({ state: 'active', nx: window.idB, id: 'b6', video: true, camState: 'on' }); await z(500); c('#nexo-call-screen .call-add'); await z(400); }, async () => { fuera('#nexo-contact-picker'); await cuelga('b6'); }],
  ['llamada: minimizada', '#nexo-call-bar', 'lista', async () => { llamada({ state: 'active', nx: window.idB, id: 'b7', video: false }); await z(500); window.__nexoCallBack(); await z(400); }, () => cuelga('b7')],
  ['llamada de grupo entrante', '#nexo-gcall-screen', 'lista', () => grupal({ state: 'ringing', gid: 'gb1', host: window.idB, members: [window.yo, window.idB, 'nx22222222'], legs: [{ nx: window.idB, state: 'active' }] }), () => cuelgaG()],
  ['llamada de grupo', '#nexo-gcall-screen', 'lista', () => grupal({ state: 'active', gid: 'gb2', members: [window.yo, window.idB, 'nx22222222'], legs: [{ nx: window.idB, state: 'active' }, { nx: 'nx22222222', state: 'calling' }], muted: false, cameraOn: true, screen: false }), () => cuelgaG()],
  ['concierto', '#nexo-cc-bar', 'grupo', async () => { window.__nexoCC.start(window.__gid); await z(400); }, () => {}],
  ['concierto: todos', '#nexo-cc-all', 'grupo', () => c('#nexo-cc-bar'), () => window.__nexoHandleBack()],
  ['juegos: salón', '#game-picker-overlay', 'chat', () => at('games'), () => window.__nexoCloseGamePicker()],
  ['juegos: clasificación', '#game-rank-overlay', 'chat', () => window.__nexoOpenLeaderboard(), () => window.__nexoCloseGamePicker()],
  ['juegos: Tetris', '#tetris-overlay', 'chat', () => window.__nexoOpenTetris(), () => window.__nexoCloseTetris()],
  ['juegos: Tetris en pausa', '#tetris-overlay', 'chat', async () => { window.__nexoOpenTetris(); await z(200); window.__nexoPauseTetris(); }, () => window.__nexoCloseTetris()],
].concat([['Bloques versus', '#tvs-overlay', 'Tvs'], ['Tenis versus', '#duelo-overlay', 'Duelo'], ['Laberinto versus', '#duelo-overlay', 'Duelo']].map((j) => ['juegos: ' + j[0], j[1], 'chat',
  new Function('window.__nexoOpenGamePicker(window.idB); const b = Array.from(document.querySelectorAll(".game-pick-item")).find((x) => (x.querySelector(".game-pick-name") || {}).textContent === "' + j[0] + '"); if (b) b.click(); return z(400);'), new Function('window.__nexoClose' + j[2] + '()')]))).concat([
  ...[['🎾', 'Tenis'], ['🐙', 'Laberinto']].map((j) => ['juegos: ' + j[1] + ' jugando', '#duelo-overlay', 'chat', new Function('window.__nexoOpenGamePicker(window.idB); Array.from(document.querySelectorAll(".game-pick-item")).find((x) => x.textContent.indexOf("' + j[0] + '") >= 0).click(); const g = window.__nexoDuelo(window.idB); g.puede = true; g.J.arranca(g); g.fase = "juego"; window.__nexoDueloPinta(window.idB); return z(400);'), () => window.__nexoCloseDuelo()]),
  ['juegos: Tenis en pausa', '#duelo-overlay', 'chat', new Function('window.__nexoOpenGamePicker(window.idB); Array.from(document.querySelectorAll(".game-pick-item")).find((x) => x.textContent.indexOf("🎾") >= 0).click(); const g = window.__nexoDuelo(window.idB); g.puede = true; g.J.arranca(g); g.fase = "juego"; window.__nexoDueloPinta(window.idB); document.querySelector("#duelo-overlay .duelo-p").click(); return z(400);'), () => window.__nexoCloseDuelo()],
  ['juegos: Tenis pausado por el otro', '#duelo-overlay', 'chat', new Function('window.__nexoOpenGamePicker(window.idB); Array.from(document.querySelectorAll(".game-pick-item")).find((x) => x.textContent.indexOf("🎾") >= 0).click(); const g = window.__nexoDuelo(window.idB); g.puede = true; g.J.arranca(g); g.fase = "juego"; g.pausaEl = 2; window.__nexoDueloPinta(window.idB); return z(300);'), () => window.__nexoCloseDuelo()],
  ['juegos: Tenis 3-2-1', '#duelo-overlay', 'chat', new Function('window.__nexoOpenGamePicker(window.idB); Array.from(document.querySelectorAll(".game-pick-item")).find((x) => x.textContent.indexOf("🎾") >= 0).click(); const g = window.__nexoDuelo(window.idB); g.puede = true; g.J.arranca(g); g.fase = "juego"; window.__nexoDueloPinta(window.idB); const b = document.querySelector("#duelo-overlay .duelo-p"); b.click(); b.click(); return z(100);'), () => window.__nexoCloseDuelo()],
  ['juegos: Tetris versus en pausa', '#tvs-overlay', 'chat', async () => { window.__nexoTvsStart(window.idB); for (let i = 0; i < 40 && document.querySelector('#tvs-overlay .duelo-p').style.display === 'none'; i++) await z(250); document.querySelector('#tvs-overlay .duelo-p').click(); await z(400); }, () => window.__nexoCloseTvs()],
  ['juegos: Defensor', '#nexo-game-overlay', 'chat', async () => { window.__nexoOpenGame(); await z(500); }, () => window.__nexoHandleBack()],
  ['portada', '#nx-portada', 'lista', () => { window.__nexbeatPri.portada(); }, () => fuera('#nx-portada')],
  ['guía de bienvenida', '#nexo-welcome-overlay', 'lista', () => { window.NEXO_welcome({ force: true }); }, () => fuera('#nexo-welcome-overlay')],
  ['guía de bienvenida: sin internet', '#nexo-welcome-overlay', 'lista', async () => { window.NEXO_welcome({ force: true }); await z(300); document.querySelectorAll('#nexo-welcome-overlay .wel-dot').forEach((d) => { if (!document.querySelector('.wel-mas')) d.click(); }); await z(900); }, () => fuera('#nexo-welcome-overlay')],
  ['guía de chats', '#nx-guia', 'lista', () => { window.__nexbeatGuia.abrir(); }, () => window.__nexbeatGuia.cerrar()],
  ['batería', '#nexo-bat-overlay', 'lista', async () => { window.NEXO_batteryGuard({ plugin: { alertSettings: () => Promise.resolve({ battery: false, vendor: 'xiaomi' }) } }); await z(500); }, () => fuera('#nexo-bat-overlay')],
  ['diagnóstico: preguntar', '#nexo-diag-ask', 'lista', async () => { window.NEXO_DIAG_DEFAULT = 'ask'; localStorage.removeItem('nexo_autodiag'); localStorage.removeItem('nexbeat_bienvenida'); window.__nexoAutoDiag.ask(); await z(500); }, () => c('#nexo-diag-ask-no')],
]);

(async () => {
  const fin = (ok) => { if (process.env.BOTONES_LISTA) fs.appendFileSync(process.env.BOTONES_LISTA, lista.join('\n') + '\n=====\n'); r.resultado = ok ? 'OK' : 'FALLO'; fs.writeFileSync(path.join(__dirname, 'last_logs_botones.txt'), lista.join('\n') + '\n\n' + logs.slice(-300).join('\n')); console.log('BOTONES ' + JSON.stringify(Object.assign({}, r, { mal: r.mal.slice(0, 25) }))); process.exit(ok ? 0 : 1); };
  const browser = await PW.chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  const radio = new Radio(), N = ['A', 'B'].map((n, i) => new NativePhone(n, ['AA:AA:AA:AA:AA:01', 'BB:BB:BB:BB:BB:02'][i], o)); N.forEach((n) => { radio.add(n); n.load(); });
  const nueva = browser.newPage.bind(browser); browser.newPage = async (x) => { const p = await nueva(x); await p.addInitScript('(' + instala.toString() + ')()');
    // con otra letra (la del CI, la del teléfono) un botón que mide 44 solo por su texto se queda en 38-43 (rev/0a668f3): aquí la letra no suma alto
    await p.addInitScript(() => document.addEventListener('DOMContentLoaded', () => { const s = document.createElement('style'); s.textContent = 'button { line-height: 1 !important; }'; document.head.appendChild(s); })); return p; }; // antes que la app
  const [A, B] = (await Promise.all(N.map((n, i) => bootPhone(browser, 'AB'[i], n, dist, { phone: true, logs, seedName: ['Ana', 'Beto'][i], lang: 'es' })))).map((x) => x.page);
  A.on('dialog', (d) => d.dismiss().catch(() => {}));
  const ev = (f, x) => Promise.race([A.evaluate(f, x), sleep(30000).then(() => { throw new Error('no contesta en 30 s'); })]);
  await ev(base); await ev('(' + ayuda.toString() + ')(' + JSON.stringify(SEL) + ')');
  await ev(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 100 && !(await ev(() => (window.vaultLoadContacts() || []).length)); i++) { await ev(() => { const b = document.querySelector('#ble-new-device button'); if (b) b.click(); else if (!window.bleInterface.isScanning) document.getElementById('ble-scan-btn').click(); }); await sleep(500); }
  await sleep(1200); await ev(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const idB = await B.evaluate(() => window.bleInterface.localNexoId.toLowerCase());
  await ev(async (b) => {
    window.idB = b; window.yo = window.bleInterface.localNexoId.toLowerCase(); window.NEXO_WP_LONGPRESS_MS = 200;
    fuera('#nexo-bat-overlay', '#nexo-welcome-overlay', '#nx-navidad', '#nexo-permisos');
    await chat(b); for (const t of ['hola uno', 'hola dos']) { escribe(t); document.getElementById('send-btn').click(); await z(700); } CC(); await z(400);
    window.__gid = window.bleInterface.groups.create('Familia', [b]).id; window.NEXO_openGroupChat(window.__gid); await z(700); escribe('hola grupo'); document.getElementById('send-btn').click(); await z(700); CC(); await z(500);
  }, idB);
  await sleep(5000); // que se vayan los avisos de «ya es tu contacto»
  let donde = 'lista';
  for (const [nombre, sel, lugar, abre, cierra] of P) {
    if (SOLO.length && !SOLO.includes(nombre)) continue;
    let q = null, err = '';
    try {
      if (donde !== lugar) { await ev(async () => { CC(); await z(400); }); if (lugar === 'chat') await ev(() => chat(window.idB)); if (lugar === 'grupo') await ev(async () => { window.NEXO_openGroupChat(window.__gid); await z(800); }); donde = lugar; }
      await ev(() => fuera('#nexo-bat-overlay:not([data-x])', '#nx-navidad', '#nexo-permisos', '#nx-pista'));
      await ev(abre); await sleep(650);
      if (shots) { fs.mkdirSync(shots, { recursive: true }); await A.screenshot({ path: path.join(shots, String(r.pantallas).padStart(2, '0') + '_' + nombre.replace(/[^a-z0-9áéíóúñ]+/gi, '_') + '.png'), scale: 'css' }); }
      await ev(() => fuera('#perm-error-toast')); // un aviso que pasa y se va solo no es de la pantalla
      q = await ev((s) => window.__bt(s), sel);
    } catch (e) { err = String(e && e.message).split('\n')[0].slice(0, 160); }
    // (sin botones a la vista vale: hay hojas que se cierran con «atrás»)
    if (!q || q.falta) { r.sin_abrir.push(nombre + (err ? ': ' + err : '')); lista.push('— ' + nombre + (q && q.tapada ? ': TAPADA por otra ' : ': NO SE ABRE ') + err); }
    else {
      r.pantallas++; r.vistos += q.n; lista.push('— ' + nombre + ': ' + q.n + ' botones, ' + q.mal.length + ' con algo');
      q.mal.forEach((m) => { lista.push('   ' + m.b + ' → ' + m.f.join(' · ')); r.mal.push(nombre + ' | ' + m.b + ' | ' + m.f.join(' · ')); m.f.forEach((x) => { const k = x.replace(/ (<|\(|de ).*$/, ''); r.fallos[k] = (r.fallos[k] || 0) + 1; }); });
    }
    try { await ev(cierra); await sleep(250); } catch (e) {}
    if (/notas/.test(nombre)) donde = '?';
    fs.writeFileSync(path.join(__dirname, 'last_logs_botones.txt'), lista.join('\n')); // si algo la mata a medias, se ve hasta dónde llegó
  }
  r.errores = logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 5); r.con_fallo = r.mal.length;
  fin(!r.mal.length && !r.sin_abrir.length && !r.errores.length && r.pantallas > 0);
})().catch((e) => { console.log('BOTONES ' + JSON.stringify({ prueba: 'botones', resultado: 'FALLO', error: String(e && e.stack).replace(/"/g, "'").slice(0, 500) })); process.exit(1); });
