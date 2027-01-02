/**
 * NEXO — Perfil, Ajustes y Fénix. Ronda 2807 (pedido del dueño «organizar bien mi perfil con el menú ajustes»):
 * se separan en DOS pantallas — «Perfil» (identidad: NEXO ID, foto, compartir, cómo te ven) y «Ajustes» (todo lo
 * configurable: tu cuenta Fénix/cambiar de teléfono, seguridad, avisos, llamadas/tono, internet, diagnóstico). El
 * gesto secreto (dibujar la «N») vive ahora en AJUSTES. Lo que usa del resto de la app se lo da main.js con profileUse().
 */
import { nombreO } from './i18n.js'; // F-222
import { sinOcultos } from './chats_ocultos.js'; // D-11
import { haptic, hapticMode, setHapticMode } from './haptics.js'; // NEXO Touch (2968): ajuste «Vibración al tocar»
import { securitySectionHtml, renderSecuritySection } from './app_lock.js';
import { _diagnosticText } from './diag.js';
import { updaterInnerHtml, renderUpdaterSection, updaterAvailable, updaterEnabled } from './updater.js'; // 2986: actualizador automático
import { alTocar } from './ui_bits.js';
import { isStoreBuild, apoyoOn } from './store_flag.js'; // COLA 26: la versión de Google Play oculta «Actualizaciones»
import { autoDiagInnerHtml, renderAutoDiagSection, autoDiagNewCount } from './autodiag.js'; // 2974: diagnóstico automático al desarrollador
import { AVATAR_MAX_BYTES, avatarClash, avatarOf, claimAvatarMine, clearMyAvatar, makeAvatar, myAvatar, paintAvatar, setMyAvatar } from './avatar.js';
import { myProfile, setMyProfile } from './profile_data.js';
import { getContactProfile } from './profile_share.js';
import { getCommonContacts, psiEnsure } from './psi.js'; // #dueño 04-11 paso 3: contactos en común (PSI)
import { _getBLEContacts, _normId, _getGradientForUUID, _getInitials } from './ble_helpers.js';
import { ponerBotonAdorno } from './adornos.js'; // D-22: «+» sobre mi foto en Navidad
import { personAvatar, personAvatarHtml, paintPersonAvatars } from './person_avatar.js'; // 3140: el círculo de color de Contactos
import { hasListWallpaper, hasChatWallpaper, setListWallpaper, clearListWallpaper, setChatWallpaper, clearChatWallpaper, makeWallpaper } from './wallpaper.js';
import { mirrorPeerPref, setMirrorPeerPref } from './calls_ui.js';
import { readReceiptsOn, setReadReceiptsOn } from './chat_state.js'; import { presenciaOn, setPresencia } from './presencia_viva.js'; // D-10
import { tecladoAjusteHtml, tecladoAjuste } from './teclado_privado.js'; // D-3
import { buscaAjusteSec, buscaAjusteHtml, buscaAjustePon } from './busca_ajustes.js'; // F-165 (apagado)
import { t, getLang, setLang, LANGS, langName } from './i18n.js'; import { NOTAS_ICONO, notasNombre, abrirNotas } from './notas.js'; // D-2
function _photoQ() { try { var m = localStorage.getItem('nexo_photo_quality'); return m === 'alta' || m === 'ahorro' ? m : 'auto'; } catch (e) { return 'auto'; } } // G1: igual que camera.js photoQualityMode
import { perfSectionHtml, renderPerfSection } from './perf.js';
import { aparienciaCardHtml, aparienciaWire } from './apariencia.js'; // cola 33: Ajustes → Apariencia
import { blockMenuLabel, openBlockSheet, blockedListHtml, paintBlockedList } from './bloqueo_ui.js'; // bloquear contacto (24-11)
import { blockedIds } from './bloqueo.js';
import { copiaAjustes } from './cuenta_inicio.js'; // Fénix fase 3 (06-12)
import { nameGate, displayNameLocked, nombreQueda, myDisplayName } from './display_name.js'; import { avisaNombre } from './nombre_corrige.js'; // D-12 // 05-12: sin nombre elegido, se pone aquí (una vez)
import { fenixPinSetup, fenixAvisosRender as _renderFenixAvisos, fenixPinEsperaTexto } from './fenix_aviso_ui.js'; // Fénix fase 3: PIN, aviso tras recuperar y «No fue él»
import { fenixPreguntaAjustes } from './fenix_pregunta_ui.js';

// 3218: la ruedita de Ajustes, la de la muestra aprobada por el dueño (SVG de línea, sin colores propios: toma el trazo del botón
// donde va —cabecera o atajo de Perfil—)
var _GEAR_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>';

// [pegamento] Lo que usa del resto de la app (main.js lo da al arrancar)
// F-237: lo de Perfil y Ajustes que solo se usa al entrar o al tocarlo se lee entonces, no al abrir la app
function _enHueco(sheet, sel, carga, html, pon) { // la tarjeta ocupa el sitio de su hueco, en cuanto está leída
  carga().catch(carga).then(function(m) { var h = sheet.querySelector(sel); if (!h) return; h.outerHTML = html(m); pon(m); }).catch(function(e) { console.warn('[PANTALLA] No cargó ' + sel + ': ' + ((e && e.message) || e)); });
}
function _pasarCuenta(que, x) { return alTocar('move_account', function() { return import('./move_account.js'); }, function(m) { return m[que](x); }); }
function _juego() { return import('./nexo_game.js'); }
function _guia(o) { return alTocar('welcome_guide', function() { return import('./welcome_guide.js'); }, function(m) { return m.welcomeGuide(o); }); }
if (typeof window !== 'undefined') { window.NEXO_welcome = _guia; window.__nexoOpenGame = function() { return alTocar('nexo_game', _juego, function(m) { return m.openNexoGame(); }); }; } // pruebas
function _devBuild() { var b = typeof window !== 'undefined' ? window.NEXO_BUILD : ''; return !/^\d+$/.test(String(b || '')); } // solo en desarrollo: C-N6: en una APK (NEXO_BUILD con número) no quedan ganchos que pasen o traigan la cuenta sin pasar por la pantalla (movelock.js)
if (typeof window !== 'undefined' && _devBuild()) { window.NEXO_moveReceive = function() { return _pasarCuenta('startReceiveAccount'); }; window.NEXO_moveSendTo = function(q) { return _pasarCuenta('sendAccountTo', q); }; }

var _showInfoToast;
export function profileUse(d) { _showInfoToast = d._showInfoToast; } // [/pegamento]

// 3140: el mismo círculo de color con el que me ven mis contactos (degradado según mi NEXO ID, iniciales como en Contactos) y, si la
// hay, mi foto. Reasignar la clase quita también el nx-has-photo que dejaba la inicial invisible tras «Quitar». 3218: lo comparten la
// hoja de Perfil y la cabecera de Contactos (base = las clases de cada sitio).
function _paintMyCircle(el, base, name, nexoId) {
  if (!el) return;
  el.className = base + ' ' + _getGradientForUUID(_normId(nexoId || 'me'));
  el.style.backgroundImage = '';
  el.textContent = (name && _getInitials(name)) || String(nexoId || '?').replace(/^NX/i, '').charAt(0).toUpperCase() || 'N';
  paintAvatar(el, 'me');
}

// ===================== Perfil (identidad) =====================
function _openProfileSheet() {
  var old = document.getElementById('nexo-profile-sheet');
  if (old) old.remove();
  var old2 = document.getElementById('nexo-settings-sheet');
  if (old2) old2.remove();
  var bi = window.bleInterface || {};
  var sheet = document.createElement('div');
  sheet.id = 'nexo-profile-sheet';
  sheet.style.cssText = 'position:fixed;inset:0;z-index:2147483646;color:#fff;box-sizing:border-box;font-family:inherit;overflow-y:auto;';
  sheet.innerHTML = '<div class="nx-profile-in">' +
    '<div style="display:flex;align-items:center;justify-content:space-between;margin:4px 0 14px;">' +
    '<div class="nx-page-title">' + t('prof_title', 'Perfil') + '</div><button id="nexo-profile-close" class="nx-btn" style="width:auto;margin:0;padding:9px 16px;">' + t('close') + '</button></div>' +
    '<div class="nx-card nx-id-card"><div class="nx-av-caja"><div class="nx-av" id="nexo-profile-av" role="button" title="' + t('prof_change_photo', 'Cambiar foto') + '" style="cursor:pointer;"></div></div><div style="flex:1;min-width:0;"><div class="nx-idtxt">' + t('prof_my_id', 'Mi Nexbeat ID') + '</div><b id="nexo-profile-id"></b>' +
    '<div id="nexo-profile-seen" class="nx-idtxt" style="margin-top:2px;"></div>' +
    '<div><button id="nexo-av-pick" class="nx-link">' + t('prof_change_photo', 'Cambiar foto') + '</button> <button id="nexo-av-clear" class="nx-link" style="display:none;">' + t('prof_remove', 'Quitar') + '</button> <button id="nexo-id-share" class="nx-link">' + t('prof_share_my_id', 'Compartir mi ID') + '</button></div></div></div>' +
    // Ronda 2910 (pedido del dueño): mis datos OPCIONALES (teléfono, correo). Se guardan cifrados; más adelante se podrán
    // compartir (enmascarados) al agregar un contacto. Cada uno se llena o se deja vacío. #dueño 06-11: el NOMBRE ya NO
    // está aquí — es el FIJO del install (bi.localDeviceName), el MISMO en todos lados y NO se edita (ver la línea «Tus
    // contactos te ven como…» de arriba y display_name.js).
    '<div class="nx-card"><div class="nx-h"><span class="nx-ico">📇</span>' + t('prof_my_data', 'Mis datos') + '</div>' +
    '<div class="nx-sub" style="margin-bottom:8px;">' + t('prof_my_data_sub', 'Opcional. Lo que llenes lo podrás compartir al agregar un contacto (tú eliges qué mostrar).') + '</div>' +
    '<input id="nexo-prof-phone" type="tel" autocomplete="off" maxlength="24" placeholder="' + t('prof_field_phone', 'Teléfono') + '" style="width:100%;box-sizing:border-box;padding:12px;margin-bottom:8px;border-radius:10px;font-size:16px;background:#111;color:#fff;border:1px solid #2a2a2a;">' +
    '<input id="nexo-prof-email" type="email" autocomplete="off" maxlength="80" placeholder="' + t('prof_field_email', 'Correo') + '" style="width:100%;box-sizing:border-box;padding:12px;border-radius:10px;font-size:16px;background:#111;color:#fff;border:1px solid #2a2a2a;"></div>' +
    // Ronda 2807: el resto (seguridad, avisos, llamadas, internet, diagnóstico, cuenta) se abre en Ajustes. 3218 (dueño 17-11: «separar
    // ajustes de perfil»): Ajustes ya se abre DIRECTO con la ruedita de la cabecera; aquí queda solo como atajo discreto (una fila como
    // las de la lista de Ajustes, no el botón de degradado: lo principal de Perfil es tu identidad). Abierto desde aquí, su «atrás» vuelve aquí.
    '<button id="nexo-open-notas" class="nx-set-row" style="margin-top:4px;"><span class="nx-set-ico">' + NOTAS_ICONO + '</span><span class="nx-set-txt"><span class="nx-set-t">' + notasNombre() + '</span><span class="nx-set-d">' + t('notas_d', 'Guarda aquí ideas, listas, fotos o archivos. No se mandan a nadie.') + '</span></span><svg class="nx-set-go" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>' + // D-2
    '<button id="nexo-open-settings" class="nx-set-row" style="margin-top:4px;"><span class="nx-set-ico">' + _GEAR_SVG + '</span>' +
    '<span class="nx-set-txt"><span class="nx-set-t">' + t('settings_title', 'Ajustes') + '</span><span class="nx-set-d">' + t('prof_settings_sub', 'Seguridad, avisos, llamadas, internet, diagnóstico y tu cuenta (Fénix, cambiar de teléfono).') + '</span></span>' +
    '<svg class="nx-set-go" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>' +
    // Ronda 2810 (pedido del dueño): el gesto secreto de la «N» vive en el espacio negro de ABAJO de Perfil, no en
    // Ajustes (donde el scroll se comía el trazo). touch-action:none → aquí el dedo dibuja, no hace scroll.
    '<div id="nexo-gesture-zone" style="flex:1;min-height:220px;touch-action:none;"></div>' +
    '</div>';
  document.body.appendChild(sheet);
  sheet.querySelector('#nexo-profile-id').textContent = bi.localNexoId || '?';
  // #dueño 06-11: cómo te ven tus contactos — el NOMBRE FIJO que elegiste al instalar (bi.localDeviceName, ya pisado por
  // display_name.js). Es el MISMO en todos lados (lista, ficha, al agregar por ID, al compartir) y NO se puede cambiar.
  var myName = String(bi.localDeviceName || '').trim();
  var seenEl = sheet.querySelector('#nexo-profile-seen');
  var paintSeen = function() {
    myName = String(bi.localDeviceName || '').trim();
    var queda = nombreQueda();
    if (queda) { // D-12: una corrección en los primeros 7 días
      var dias = Math.ceil(queda / 86400000), fx = document.createElement('button'); fx.id = 'nexo-name-fix'; fx.className = 'nx-link'; fx.textContent = t('prof_name_fix', 'Corregir mi nombre');
      seenEl.textContent = t('prof_seen_fix', 'Tus contactos te ven como «{name}». Puedes corregirlo una vez; días que quedan: {n}.').replace(/\{name\}|\{n\}/g, function(k) { return k === '{n}' ? String(dias) : myName; }) + ' ';
      fx.onclick = function() { nameGate(bi, { corrige: true, prefill: myName, onCancel: function() {}, onDone: function(antes) { avisaNombre(antes, myDisplayName(), Date.now()); paintSeen(); try { paintMine(); } catch (e) {} } }); };
      seenEl.appendChild(fx);
      return;
    }
    if (displayNameLocked()) { seenEl.textContent = myName ? t('prof_seen_pre', 'Tus contactos te ven como «') + myName + t('prof_seen_post', '» (no se puede cambiar)') : ''; return; }
    // 05-12 (bienvenida ≤ 40 s: identidad automática): sin nombre elegido, lo ven con el del teléfono; aquí se pone el suyo (una vez, fijo)
    seenEl.textContent = myName ? t('prof_seen_auto', 'Tus contactos te ven como «{name}» (el nombre de tu teléfono).').replace(/\{name\}/g, function() { return myName; }) + ' ' : '';
    var b = document.createElement('button'); b.id = 'nexo-name-set'; b.className = 'nx-link'; b.textContent = t('prof_name_set', 'Ponerte tu nombre');
    b.onclick = function() { nameGate(bi, { onDone: function() { paintSeen(); try { paintMine(); } catch (e) {} } }); };
    seenEl.appendChild(b);
  };
  paintSeen();
  // Ronda 2765: foto de perfil (avatar.js): tocar el círculo o "Cambiar foto"
  var avEl = sheet.querySelector('#nexo-profile-av'), clr = sheet.querySelector('#nexo-av-clear');
  var paintMine = function() { _paintMyCircle(avEl, 'nx-av', myName, bi.localNexoId); clr.style.display = myAvatar() ? '' : 'none'; };
  paintMine();
  ponerBotonAdorno(avEl.parentNode, function(el) { _paintMyCircle(el, 'nx-av', myName, bi.localNexoId); }, function() { paintMine(); });
  var pick = function() {
    var inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
    inp.onchange = function() {
      var f = inp.files && inp.files[0];
      inp.remove();
      if (!f) return;
      // 3066 (dueño 13-11: «revisa el tamaño de la foto que se puede subir y pon un tope a 5 MB»): antes no había tope (se leía
      // entera, pesara lo que pesara)
      if (f.size > AVATAR_MAX_BYTES) {
        console.warn('[AVATAR] Foto de Perfil rechazada: pesa ' + (f.size / 1048576).toFixed(1) + ' MB (tope 5 MB)');
        if (_showInfoToast) _showInfoToast(t('prof_photo_big', 'La foto pesa más de 5 MB: elige una más pequeña'), 3500);
        return;
      }
      // 3028 (dueño 12-11): la foto de perfil de un contacto no se puede poner como propia
      makeAvatar(f).then(function(url) { return avatarClash(url).then(function(who) { return { url: url, who: who }; }); }).then(function(r) {
        var url = r.url;
        if (r.who) { console.warn('[AVATAR] Foto de Perfil rechazada: es la foto de perfil de ' + r.who); throw new Error(t('prof_photo_theirs', 'es la foto de perfil de ') + r.who + t('prof_photo_theirs2', '; elige una tuya')); }
        if (!setMyAvatar(url)) throw new Error(t('prof_photo_invalid', 'foto no válida'));
        paintMine();
        if (_showInfoToast) _showInfoToast(t('prof_photo_ready', 'Foto de perfil lista: tus contactos la verán al conectar'), 3000);
      }).catch(function(e) { if (e && e.code === 'CANCEL') return; if (_showInfoToast) _showInfoToast(t('prof_photo_fail', 'No se pudo usar esa foto: ') + ((e && e.message) || t('prof_error', 'error')), 3500); });
    };
    document.body.appendChild(inp);
    inp.click();
  };
  avEl.onclick = pick;
  sheet.querySelector('#nexo-av-pick').onclick = pick;
  // Ronda 2779 (pedido del dueño): compartir mi NEXO ID para que un amigo lejano me agregue (por WhatsApp, etc.)
  var shareBtn = sheet.querySelector('#nexo-id-share');
  if (shareBtn) shareBtn.onclick = function() {
    var id = String(bi.localNexoId || '').toUpperCase();
    if (!id || id === '?') return;
    var msg = t('prof_share_msg', 'Agrégame en Nexbeat con mi ID: ') + id;
    try { if (navigator.share) { navigator.share({ text: msg }).catch(function() {}); return; } } catch (e) {}
    var done = function() { shareBtn.textContent = t('prof_id_copied', 'ID copiado ✓'); setTimeout(function() { shareBtn.textContent = t('prof_share_my_id', 'Compartir mi ID'); }, 2000); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(id).then(done).catch(function() { if (_showInfoToast) _showInfoToast(t('prof_your_id', 'Tu Nexbeat ID: ') + id, 5000); });
    else if (_showInfoToast) _showInfoToast(t('prof_your_id', 'Tu Nexbeat ID: ') + id, 5000);
  };
  clr.onclick = function() { clearMyAvatar(); paintMine(); };
  sheet.querySelector('#nexo-profile-close').onclick = function() { sheet.remove(); };
  sheet.querySelector('#nexo-open-notas').onclick = function() { sheet.remove(); abrirNotas(); }; // D-2
  sheet.querySelector('#nexo-open-settings').onclick = function() { _openSettings(true); }; // 3218: atajo; su «atrás» vuelve a Perfil
  // Juego secreto (pedido del dueño): dibujar la «N» de NEXO en el espacio negro de abajo abre el mini-arcade oculto.
  var gz = sheet.querySelector('#nexo-gesture-zone');
  if (gz) alTocar('nexo_game', _juego, function(m) { m.attachNexoUnlockGesture(gz); });
  // Ronda 2910: mis datos — cargo lo guardado y guardo al salir de cada campo (change = al perder el foco, no en cada tecla).
  // #dueño 06-11: el nombre NO se edita acá (es el fijo del install); solo teléfono y correo.
  (function () {
    var mp = myProfile();
    var fPhone = sheet.querySelector('#nexo-prof-phone'), fEmail = sheet.querySelector('#nexo-prof-email');
    if (fPhone) fPhone.value = mp.phone; if (fEmail) fEmail.value = mp.email;
    var save = function () {
      var r = setMyProfile({ phone: fPhone ? fPhone.value : '', email: fEmail ? fEmail.value : '' });
      if (r && r.email_bad && _showInfoToast) _showInfoToast(t('prof_email_bad', 'Ese correo no parece un correo (se guardó igual).'), 2600);
    };
    [fPhone, fEmail].forEach(function (el) { if (el) el.addEventListener('change', save); });
  })();
}
window.addEventListener('nexo:ui:profile', _openProfileSheet);

// ===================== Perfil de un CONTACTO (ronda 2910) =====================
// El ⋮ de cada contacto tiene «Perfil»; antes disparaba 'nexo:ble:goToProfile' y NADIE lo escuchaba (no hacía nada).
// Ahora abre la ficha del contacto: foto, nombre, NEXO ID y estado. (Los datos que comparta —tel/correo enmascarados,
// contactos en común— se suman en el paso 2.)
function _openContactProfile(uuid) {
  var nx = _normId(uuid);
  var c = _getBLEContacts().find(function (x) { return _normId(x.nexoId || x.deviceUUID) === nx; }) || {};
  var name = nombreO(c.name);
  var online = !!(c.connected || c.online || c.isOnline);
  // Dueño 27-12: ni teléfono ni correo en la ficha (profile_share.js); solo el nombre que se puso, si no es el que tengo
  var prof = null; try { prof = getContactProfile(nx); } catch (e) {}
  var datosHtml = '';
  if (prof && prof.name && prof.name !== name) {
    datosHtml = '<div class="nx-card" style="margin-top:10px;display:flex;flex-direction:column;gap:4px;text-align:left;">';
    datosHtml += '<div class="nx-idtxt">' + t('prof_cp_name', 'Nombre') + '</div><b>' + _esc(prof.name) + '</b>';
    datosHtml += '</div>';
  }
  // #dueño 04-11 paso 3: contactos en común (PSI). Tarjeta con su propio id para refrescar en vivo cuando llegue el cálculo.
  var commonHtml = '<div class="nx-card"><div class="nx-h"><span class="nx-ico">🤝</span>' + t('psi_title', 'Contactos en común') + '</div>' +
    '<div id="nexo-cp-common">' + _commonInner(nx, online) + '</div></div>';
  var old = document.getElementById('nexo-contact-profile'); if (old) old.remove();
  var sheet = document.createElement('div');
  sheet.id = 'nexo-contact-profile';
  sheet.style.cssText = 'position:fixed;inset:0;z-index:2147483646;color:#fff;box-sizing:border-box;font-family:inherit;overflow-y:auto;';
  // #dueño 05-11: sin botón de regreso — se cierra con el gesto/atrás (estándar de la app, chat_nav.js), como el resto.
  sheet.innerHTML = '<div class="nx-profile-in">' +
    '<div style="display:flex;align-items:center;margin:4px 0 14px;">' +
    '<div class="nx-page-title">' + t('prof_contact_title', 'Perfil') + '</div></div>' +
    '<div class="nx-card" style="display:flex;flex-direction:column;align-items:center;text-align:center;gap:10px;">' +
    '<div id="nexo-cp-av"></div>' + // 3140: aquí va el círculo de color de Contactos (personAvatar, abajo)
    // 3065 (dueño 13-11): si la foto de este contacto es TUYA (una copia), un toque (y otro para confirmar) la deja de mostrar aquí
    '<button id="nexo-cp-mine" class="nx-link" style="display:none;font-size:13px;">' + t('prof_cp_mine', 'Es mi foto') + '</button>' +
    '<div style="font-size:21px;font-weight:800;word-break:break-word;">' + _esc(name) + '</div>' +
    '<div class="nx-idtxt">' + t('prof_cp_nexoid', 'Nexbeat ID') + '</div><b style="letter-spacing:0.5px;">' + _esc(nx.toUpperCase()) + '</b>' +
    '<div class="nx-sub"' + (online ? ' style="color:var(--nx-cyan);"' : '') + '>' + (online ? t('prof_cp_online', 'En línea') : t('prof_cp_offline', 'Desconectado')) + '</div>' +
    '</div>' +
    datosHtml +
    commonHtml +
    '<div style="display:flex;gap:8px;margin-top:10px;">' +
    '<button id="nexo-cp-chat" class="nx-btn nx-btn-primary" style="flex:1;display:flex;align-items:center;justify-content:center;gap:8px;"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.9A8 8 0 1 1 21 12z"/></svg>' + t('prof_cp_chat', 'Abrir chat') + '</button></div>' +
    '<button id="nexo-cp-block" class="nx-link" style="display:block;margin:14px auto 0;color:#ff6b6b;">' + _esc(blockMenuLabel(nx)) + '</button>' + // bloqueo (24-11)
    '</div>';
  document.body.appendChild(sheet);
  (function () {   // 3140: el círculo de color de Contactos (con su foto si la hay), 92 px; en línea = aro celeste
    var ph = sheet.querySelector('#nexo-cp-av');
    var av = personAvatar(nx, name, 92);
    av.id = 'nexo-cp-av';
    if (online) av.style.boxShadow = '0 0 0 3px var(--nx-bg), 0 0 0 5px var(--nx-cyan), 0 6px 18px rgba(0,0,0,.35)';
    if (ph) ph.replaceWith(av);
  })();
  try { paintPersonAvatars(sheet.querySelector('#nexo-cp-common')); } catch (e) {}
  (function () {
    var mineBtn = sheet.querySelector('#nexo-cp-mine');
    if (!mineBtn || !avatarOf(nx)) return;
    mineBtn.style.display = '';
    var armed = 0;
    mineBtn.onclick = function () {
      if (Date.now() - armed > 5000) { armed = Date.now(); mineBtn.textContent = t('prof_cp_mine_sure', '¿Es tuya? Toca otra vez para confirmar'); return; }
      claimAvatarMine(nx).then(function (ok) {
        if (!ok) return;
        mineBtn.style.display = 'none';
        var av = sheet.querySelector('#nexo-cp-av');
        if (av) { av.style.backgroundImage = ''; av.classList.remove('nx-has-photo'); av.textContent = _getInitials(name); }
        if (_showInfoToast) _showInfoToast(t('prof_cp_mine_done', 'Listo: esa foto ya no se verá en ') + name, 3500);
      });
    };
  })();
  // #dueño 04-11 paso 3: si está en línea, (re)calcular contactos en común al abrir la ficha y refrescar la tarjeta en vivo.
  if (online) { try { psiEnsure(nx); } catch (e) {} }
  (function () {
    var onPsi = function (e) {
      var box = document.getElementById('nexo-cp-common');
      if (!box) { window.removeEventListener('nexo:psi', onPsi); return; }   // ficha cerrada → soltar el listener
      if (e && e.detail && _normId(e.detail.nx) === nx) { box.innerHTML = _commonInner(nx, online); paintPersonAvatars(box); }
    };
    window.addEventListener('nexo:psi', onPsi);
  })();
  var blkBtn = sheet.querySelector('#nexo-cp-block');
  if (blkBtn) blkBtn.onclick = function () { openBlockSheet(nx, name, function () { blkBtn.textContent = blockMenuLabel(nx); }); };
  var chatBtn = sheet.querySelector('#nexo-cp-chat');
  if (chatBtn) chatBtn.onclick = function () {
    sheet.remove();
    var bi = window.bleInterface;   // el camino real de abrir un chat (no un evento suelto)
    if (bi && typeof bi.openChat === 'function') { try { var p = bi.openChat(nx); if (p && p.catch) p.catch(function () {}); } catch (e) {} }
  };
}
function _esc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (ch) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]; }); }
// #dueño 04-11 paso 3: cuerpo de la tarjeta «contactos en común» (PSI). ids=null → aún no calculado; []=calculado, ninguno.
function _commonInner(nx, online) {
  var ids = null; try { ids = getCommonContacts(nx); } catch (e) {}
  if (ids == null) return '<div class="nx-sub">' + (online ? t('psi_calc', 'Calculando contactos en común…') : t('psi_offline', 'Se calculará cuando se conecten.')) + '</div>';
  ids = sinOcultos(ids, _normId);
  if (!ids.length) return '<div class="nx-sub">' + t('psi_none', 'Ningún contacto en común.') + '</div>';
  var all = _getBLEContacts();
  return ids.map(function (id) {
    var cnx = _normId(id);
    var c = all.find(function (x) { return _normId(x.nexoId || x.deviceUUID) === cnx; }) || {};
    var name = nombreO(c.name);
    // 3140: fila como las de Contactos (círculo de color + nombre), sin línea
    return '<div class="nx-common-row" style="display:flex;align-items:center;gap:12px;padding:6px 0;">' + personAvatarHtml(cnx, name, 40) +
      '<span class="ble-contact-name" style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">' + _esc(name) + '</span></div>';
  }).join('');
}
window.addEventListener('nexo:ble:goToProfile', function (e) { var d = (e && e.detail) || {}; if (d.deviceUUID) _openContactProfile(d.deviceUUID); });
try { if (typeof window !== 'undefined') window.NEXO_openContactProfile = _openContactProfile; } catch (e) {}

// ===================== Ajustes (todo lo configurable) =====================
// 3218 (dueño 17-11: «separar ajustes de perfil»): Ajustes se abre DIRECTO con la ruedita de la cabecera de Contactos y su «atrás»
// (gesto o botón) vuelve a donde estabas: a la lista si se abrió desde la cabecera, a Perfil solo si se abrió con el atajo de Perfil
// (fromProfile). Antes siempre volvía a Perfil, porque solo se llegaba desde allí.
function _openSettingsSheet() { _openSettings(false); }
function _openSettings(fromProfile) {
  var old = document.getElementById('nexo-settings-sheet');
  if (old) old.remove();
  var perfil = document.getElementById('nexo-profile-sheet');
  if (perfil) perfil.remove(); // una sola hoja a la vez: Ajustes reemplaza a Perfil (desde el atajo, «atrás» la vuelve a abrir)
  var bi = window.bleInterface || {};
  var sheet = document.createElement('div');
  sheet.id = 'nexo-settings-sheet';
  sheet.__nexoFrom = fromProfile ? 'profile' : 'main';
  sheet.style.cssText = 'position:fixed;inset:0;z-index:2147483646;color:#fff;box-sizing:border-box;font-family:inherit;overflow-y:auto;';
  // una tarjeta por sección (estilo NEXO, nexo_theme.css)
  var card = function(ico, title, body) { return '<div class="nx-card"><div class="nx-h"><span class="nx-ico">' + ico + '</span>' + title + '</div>' + body + '</div>'; };
  // 3142 (dueño 16-11: «Ajustes es un menú enorme: por partes»): Ajustes abre una lista corta de secciones y cada una tiene su pantalla.
  // Todos los controles se montan igual (ids intactos); cada sección solo muestra/oculta su panel.
  var SECS = {
    // F-249 (dueño 28-12): sin sección «Aplicación»: las actualizaciones van en Seguridad y privacidad; idioma y fondos, en Apariencia
    sec: [t('set_sec_sec', 'Seguridad y privacidad'), (isStoreBuild() ? '' : t('upd_title', 'Actualizaciones') + ' · ') + t('set_sec_sec_d', 'Bloqueo, capturas y confirmaciones de lectura')],
    look: [t('set_sec_look', 'Apariencia'), t('set_sec_app_d_store', 'Idioma y fondo de pantalla') + ' · ' + t('set_sec_look_d', 'Color de tus burbujas, estilo y tipo de letra')],
    // 3290 (dueño 23-11): «Avisos y vibración» + «Llamadas» en una sola sección, «Notificaciones»
    notif: [t('set_sec_notif', 'Notificaciones'), t('set_sec_notif_d', 'Avisos con la pantalla apagada, vibración y llamadas')],
    net: [t('set_sec_net', 'Conexión e internet'), t('set_sec_net_d', 'Relés públicos, Tor y rendimiento en vivo')],
    backup: [t('set_sec_backup', 'Respaldo y cambio de teléfono'), t('set_sec_backup_d', 'Fénix y pasar tu cuenta a otro teléfono')],
    diag: [t('set_sec_diag', 'Diagnóstico y ayuda'), (isStoreBuild() ? t('set_sec_diag_d_store', 'Envío automático de diagnósticos y guía de bienvenida') : t('set_sec_diag_d', 'Copiar diagnóstico, envío automático y guía de bienvenida'))]
  };
  if (buscaAjusteSec()) SECS.busca = buscaAjusteSec();
  if (apoyoOn()) SECS.apoyo = [t('ap_t', 'Apoya a Nexbeat'), t('ap_d', 'Ayuda a mantenerla, si quieres')]; // D-20 (apagado)
  var setRow = function(k, d) {
    return '<button class="nx-set-row" data-sec="' + k + '"><span class="nx-set-ico"><svg viewBox="0 0 24 24"><path d="' + d + '"/></svg></span>' +
      '<span class="nx-set-txt"><span class="nx-set-t">' + SECS[k][0] + '</span><span class="nx-set-d">' + SECS[k][1] + '</span></span>' +
      '<svg class="nx-set-go" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg></button>';
  };
  var backLbl = fromProfile ? t('settings_back') : t('nav_back', 'Atrás');
  sheet.innerHTML = '<div class="nx-profile-in">' +
    '<div class="nx-page-head" style="margin:0 -16px;"><button id="nexo-settings-back" class="nx-round-btn" aria-label="' + backLbl + '" title="' + backLbl + '"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg></button>' +
    '<div id="nexo-settings-title" class="nx-page-title">' + t('settings_title') + '</div>' +
    '<button id="nexo-settings-close" class="nx-round-btn" aria-label="' + t('close') + '" title="' + t('close') + '"><svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>' +
    '<div class="nx-set-list">' + [
      ['sec', 'M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z'],
      ['busca', 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M20 20l-4-4'],
      ['look', 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 1.4-2.2-.6-1.2.2-2.3 1.6-2.3H17a4 4 0 0 0 4-4c0-5-4-9.5-9-9.5M7.5 11h.01M10 7.5h.01M14.5 7.5h.01'],
      ['notif', 'M6 9a6 6 0 0 1 12 0c0 6 2.5 7.5 2.5 7.5h-17S6 15 6 9M10 20a2 2 0 0 0 4 0'],
      ['net', 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9s1.3-6.3 3.8-9'],
      ['backup', 'M3 12a9 9 0 0 1 15.5-6.2L21 8M21 3v5h-5M21 12a9 9 0 0 1-15.5 6.2L3 16M3 21v-5h5'],
      ['apoyo', 'M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z'],
      ['diag', 'M4 12h4l2-6 4 12 2-6h4']
    ].filter(function(r) { return SECS[r[0]]; }).map(function(r) { return setRow(r[0], r[1]); }).join('') + '</div>' +
    '<div class="nx-set-pane" data-sec="look">' + aparienciaCardHtml() +
    // #132 (pedido del dueño): selección de idioma (es/it/en). Por defecto el del teléfono; al cambiarlo se guarda y la app recarga para aplicarlo en todas las pantallas.
    card('🗣️', t('language'), '<div class="nx-sub" style="margin-bottom:8px;">' + t('language_hint') + '</div>' +
      '<select id="nexo-lang-select" style="width:100%;box-sizing:border-box;padding:12px;border-radius:10px;font-size:16px;background:#111;color:#fff;border:1px solid #2a2a2a;">' +
      LANGS.map(function(l) { return '<option value="' + l + '"' + (l === getLang() ? ' selected' : '') + '>' + langName(l) + '</option>'; }).join('') + '</select>') +
    // Ronda 2889 (pedido del dueño): fondo de pantalla para la lista de contactos y para los chats (local a este teléfono)
    card('🖼️', t('prof_wallpaper_title', 'Fondo de pantalla'), '<div class="nx-sub">' + t('prof_wallpaper_sub', 'Elige una foto de fondo para la lista de contactos y para los chats. Se guarda solo en este teléfono.') + '</div>' +
      '<button id="nexo-wp-list" class="nx-btn">' + t('prof_wallpaper_list', 'Fondo de la lista de contactos…') + '</button>' +
      '<button id="nexo-wp-list-clear" class="nx-link" style="display:none;">' + t('prof_wallpaper_remove', 'Quitar este fondo') + '</button>' +
      '<button id="nexo-wp-chat" class="nx-btn">' + t('prof_wallpaper_chat', 'Fondo de los chats…') + '</button>' +
      '<button id="nexo-wp-chat-clear" class="nx-link" style="display:none;">' + t('prof_wallpaper_remove', 'Quitar este fondo') + '</button>') +
    '</div>' +
    buscaAjusteHtml() +
    '<div class="nx-set-pane" data-sec="sec">' +
    // 2986: actualizaciones (interruptor + «Buscar ahora»), la PRIMERA de su sección (dueño 13-11: «porque entrando uno actualiza»)
    (isStoreBuild() ? '' : card('⬆️', t('upd_title', 'Actualizaciones'), updaterInnerHtml())) +
    '<div class="nx-card">' + securitySectionHtml() + '</div>' +
    // Build 2835 (pedido del dueño): encender/apagar las confirmaciones de lectura (el ✓✓ azul que mandás)
    card('🔏', t('privacy'), '<label style="display:flex;align-items:center;gap:10px;font-size:14px;"><input type="checkbox" id="nexo-read-receipts"> ' + t('read_receipts') + '</label>' +
      '<div class="nx-sub" style="margin-top:6px;">' + t('prof_read_receipts_sub', 'Si lo apagas, tus contactos no ven el ✓✓ azul cuando lees sus mensajes. El «entregado» (dos palomitas grises) sigue igual.') + '</div>' +
      '<label style="display:flex;align-items:center;gap:10px;font-size:14px;margin-top:14px;"><input type="checkbox" id="nexo-presencia"> ' + t('viva_ajuste', 'Escribiendo, en línea y última vez') + '</label>' + // D-10
      '<div class="nx-sub" style="margin-top:6px;">' + t('viva_ajuste_sub', 'Si lo apagas, tus contactos no ven cuándo escribes ni cuándo estás, y tú tampoco ves lo suyo. Solo en los chats de dos.') + '</div>' + tecladoAjusteHtml() +
      blockedListHtml()) +
    '<div id="nexo-about-hueco"></div>' +   // dueño 28-11: «Más sobre Nexbeat» (versión, web, política, agradecimientos)
    '</div>' +
    '<div class="nx-set-pane" data-sec="notif">' +
    // Ronda 2765 (pedido del dueño): que los avisos y las llamadas lleguen con la pantalla apagada y la enciendan
    card('🔔', t('prof_alerts_title', 'Avisos con la pantalla apagada'), '<div class="nx-sub">' + t('prof_alerts_sub', 'Para que los mensajes y las llamadas lleguen con la app cerrada o la pantalla apagada.') + '</div>' +
      '<div id="nexo-alert-rows"></div>' +
      '<label style="display:flex;align-items:center;gap:10px;font-size:14px;margin-top:6px;"><input type="checkbox" id="nexo-wake-msg"> ' + t('prof_wake_msg', 'Encender la pantalla con un mensaje nuevo') + '</label>') +
    // NEXO Touch (build 2968, dueño 09-11): vibración al tocar — como el sistema (por defecto) / siempre / nunca
    card('📳', t('prof_haptics_title', 'Vibración al tocar'), '<div class="nx-sub" style="margin-bottom:8px;">' + t('prof_haptics_sub', 'Un toque corto y nítido al presionar un botón y al enviar. Por defecto sigue el ajuste «Vibración al tocar» de tu teléfono.') + '</div>' +
      '<select id="nexo-haptics-mode" style="width:100%;box-sizing:border-box;padding:12px;border-radius:10px;font-size:16px;background:#111;color:#fff;border:1px solid #2a2a2a;">' +
      [['system', t('prof_haptics_system', 'Como el sistema (recomendado)')], ['on', t('prof_haptics_on', 'Siempre')], ['off', t('prof_haptics_off', 'Nunca')]].map(function(o) { return '<option value="' + o[0] + '"' + (o[0] === hapticMode() ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>') +
    // G1 (F-29): calidad de las fotos que mando (camera.js _photoTarget lee 'nexo_photo_quality'); por el puente siempre la que cabe
    card('📷', t('prof_photoq_title', 'Calidad de fotos'), '<div class="nx-sub" style="margin-bottom:8px;">' + t('prof_photoq_sub', 'Automática: la mejor que aguanta el camino. Alta gasta más datos; Ahorro, menos.') + '</div>' +
      '<select id="nexo-photo-quality" style="width:100%;box-sizing:border-box;padding:12px;border-radius:10px;font-size:16px;background:#111;color:#fff;border:1px solid #2a2a2a;">' +
      [['auto', t('prof_photoq_auto', 'Automática (recomendada)')], ['alta', t('prof_photoq_alta', 'Alta')], ['ahorro', t('prof_photoq_ahorro', 'Ahorro de datos')]].map(function(o) { return '<option value="' + o[0] + '"' + (o[0] === _photoQ() ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>') +
    // Ronda 2772 (pedido del dueño): ver al otro como en un espejo (con su cámara de delante)
    card('🎥', t('prof_video_calls', 'Videollamadas'), '<label style="display:flex;align-items:center;gap:10px;font-size:14px;"><input type="checkbox" id="nexo-call-mirror"> ' + t('prof_mirror_label', 'Ver al otro como en un espejo (su cámara de delante)') + '</label>' +
      '<div class="nx-sub" style="margin-top:6px;">' + t('prof_mirror_sub', 'Sin espejo lo ves como te vería en persona: un papel con letras se lee bien.') + '</div>') +
    // Ronda 2774 (pedido del dueño): elegir el tono de las llamadas y videollamadas; por defecto, el del teléfono.
    card('📞', t('prof_tone_title', 'Tono de llamada y videollamada'), '<div class="nx-sub">' + t('prof_tone_sub', 'Suena igual en llamadas y videollamadas. Por defecto usa el tono de llamada de tu teléfono.') + '</div>' +
      '<button id="nexo-ringtone-btn" class="nx-btn" style="margin-top:6px;">' + t('prof_choose_tone', 'Elegir tono…') + '</button>') +
    '</div>' +
    '<div class="nx-set-pane" data-sec="net">' +
    // v9.9.51: internet (relés públicos y Tor, src/net/net_link.js)
    card('🌐', t('internet'), '<div id="nexo-net-status" class="nx-sub"></div>' +
      '<label style="display:flex;align-items:flex-start;gap:10px;font-size:14px;margin-bottom:4px;"><input type="checkbox" id="nexo-net-tor" style="margin-top:2px;flex-shrink:0;"> ' + t('prof_tor_label', 'Usar Tor siempre (oculta tu IP; va más lento). Sin esto, las llamadas por internet van directas entre los dos teléfonos: el otro puede ver tu IP.') + '</label>') +
    // Ronda 2808 (pedido del dueño «rendimiento api de nexo»): medición en vivo del rendimiento de NEXO
    perfSectionHtml() +
    '</div>' +
    '<div class="nx-set-pane" data-sec="backup">' +
    // Cuenta (Fénix + cambiar de teléfono)
    card('🔥', t('prof_fenix_title', 'Fénix (respaldo de tu cuenta)'), '<div id="nexo-fenix-status" class="nx-sub"></div>' +
      '<div id="nexo-fenix-avisos"></div><div id="nexo-fenix-preg-box"></div><button id="nexo-fenix-pin" class="nx-btn" style="display:none"></button>' +
      '<button id="nexo-fenix-rehacer" class="nx-btn" style="display:none">' + t('fx3_rehacer', 'Volver a proteger mi cuenta') + '</button>' +
      '<button id="nexo-fenix-recover" class="nx-btn">' + t('prof_fenix_recover', 'Recuperar mi cuenta (teléfono nuevo)') + '</button>') +
    // Fénix fase 3 (06-12): copia de la cuenta con contraseña en el teléfono (cuenta_inicio.js). Dueño 07-12: interruptor, apagado por defecto
    card('💾', t('ci_aj_t', 'Copia de tu cuenta en el teléfono'), '<label style="display:flex;align-items:center;gap:10px;font-size:14px;"><input type="checkbox" id="nexo-copia-on"> ' + t('ci_aj_toggle', 'Copia en este teléfono') + '</label>' +
      '<div id="nexo-copia-status" class="nx-sub" style="margin-top:6px;"></div>') +
    // Ronda 2759: pasar la cuenta de un teléfono a otro (move_account.js)
    card('📲', t('prof_change_phone', 'Cambiar de teléfono'), '<div class="nx-sub">' + t('prof_change_phone_sub', 'Con los dos teléfonos en el mismo Wi-Fi: en el nuevo, «Traer mi cuenta»; en este, «Pasar mi cuenta» y lee su código. Pasa todo (contactos, chats, fotos, grupos) y este queda vacío.') + '</div>' +
      '<button id="nexo-move-send" class="nx-btn">' + t('prof_move_send', 'Pasar mi cuenta a un teléfono nuevo') + '</button>' +
      '<button id="nexo-move-receive" class="nx-btn">' + t('prof_move_receive', 'Traer mi cuenta de otro teléfono') + '</button>') +
    card('☁️', t('bi_t', 'Borrar mis datos de internet'), '<div id="nx-bi-st" class="nx-sub"></div><div id="nx-bi-bt"></div>') + // (borrar_internet.js, al abrir Ajustes: abreligero.js L6)
    '</div>' +
    (apoyoOn() ? '<div class="nx-set-pane" data-sec="apoyo"></div>' : '') +
    '<div class="nx-set-pane" data-sec="diag">' +
    // #dueño 05-11: volver a ver la guía de bienvenida (welcome_guide.js) cuando se quiera
    card('👋', t('welcome_settings_title', 'Guía de bienvenida'), '<div class="nx-sub" style="margin-bottom:8px;">' + t('welcome_settings_sub', 'Vuelve a ver la introducción: cómo agregar un contacto y mandar tu primer mensaje.') + '</div>' +
      '<button id="nexo-show-welcome" class="nx-btn">' + t('welcome_settings_btn', 'Ver la guía otra vez') + '</button>') +
    // Dueño 16-11: en la versión de Google Play «Copiar diagnóstico» se esconde, pero sigue vivo por detrás (el envío automático, que
    // en la tienda siempre pregunta y sale sin nombres: autodiag.js). En las APK de GitHub se queda: es la fuente de los probadores.
    (isStoreBuild() ? '' : card('🩺', t('diagnostics'), '<div class="nx-sub">' + t('prof_diag_sub', 'Registro de lo que hace la app (incluye la sesión anterior). Cópialo y pégalo para revisar un fallo.') + '</div>' +
      '<button id="nexo-diag-copy" class="nx-btn nx-btn-primary">' + t('prof_diag_copy', 'Copiar diagnóstico') + '</button>' +
      '<textarea id="nexo-diag-text" readonly style="min-height:220px;width:100%;box-sizing:border-box;color:var(--nx-muted);font-size:10px;font-family:monospace;padding:8px;"></textarea>')) +
    (isStoreBuild() ? '' : '<div id="nexo-medir-hueco"></div>') + // F-165: medir en teléfonos el chip y la hoja de números (temporal)
    // 2974: diagnóstico automático al desarrollador (interruptor, últimos envíos; en el teléfono del desarrollador, la bandeja)
    card('📡', t('autodiag_title', 'Diagnóstico automático'), autoDiagInnerHtml()) +
    '</div>' +
    '</div>';
  document.body.appendChild(sheet);
  // NEXO Touch (2968): guardar el modo y hacerlo SENTIR al elegirlo (un «confirm»)
  var hsel = sheet.querySelector('#nexo-haptics-mode');
  if (hsel) hsel.onchange = function() { setHapticMode(hsel.value); haptic('confirm'); };
  var pqsel = sheet.querySelector('#nexo-photo-quality');
  if (pqsel) pqsel.onchange = function() { try { if (pqsel.value === 'auto') localStorage.removeItem('nexo_photo_quality'); else localStorage.setItem('nexo_photo_quality', pqsel.value); } catch (e) {} };
  // (Ronda 2810) El gesto secreto de la «N» ya NO vive aquí: el scroll de Ajustes se comía el trazo. Está en Perfil.
  var ta = sheet.querySelector('#nexo-diag-text');
  if (ta) { ta.value = _diagnosticText(); ta.scrollTop = ta.scrollHeight; }
  sheet.querySelector('#nexo-settings-close').onclick = function() { sheet.remove(); };
  // 3142: navegación lista ⇄ sección. «Atrás» (botón redondo o gesto) cierra la sección y, desde la lista, vuelve a donde estabas
  // (3218: la lista de Contactos, o Perfil si se entró por su atajo). __nexoBack lo usa también el gesto atrás (chat_nav.js).
  var setList = sheet.querySelector('.nx-set-list'), setTitle = sheet.querySelector('#nexo-settings-title');
  var showSec = function(k) {
    sheet.__sec = k || null; sheet.classList.toggle('nx-in-sec', !!k);
    Array.prototype.forEach.call(sheet.querySelectorAll('.nx-set-pane'), function(pn) { pn.classList.toggle('on', pn.getAttribute('data-sec') === k); });
    setList.style.display = k ? 'none' : '';
    setTitle.textContent = k ? SECS[k][0] : t('settings_title');
    sheet.scrollTop = 0;
    if (k === 'apoyo') import('./apoyo.js').then(function(m) { m.apoyoPon(sheet.querySelector('.nx-set-pane[data-sec="apoyo"]'), function() { showSec(null); }); }).catch(function(e) { console.warn('[APOYO] ' + (e && e.message)); });
  };
  Array.prototype.forEach.call(sheet.querySelectorAll('.nx-set-row'), function(r) { r.onclick = function() { showSec(r.getAttribute('data-sec')); }; });
  sheet.__nexoSecBack = function() { if (!sheet.__sec) return false; showSec(null); return true; };
  sheet.__nexoBack = function() { if (sheet.__nexoSecBack()) return; sheet.remove(); if (sheet.__nexoFrom === 'profile') _openProfileSheet(); };
  sheet.querySelector('#nexo-settings-back').onclick = function() { sheet.__nexoBack(); };
  // #132: cambiar el idioma → se guarda y la app recarga para aplicarlo en todas las pantallas (como al reabrir la app)
  var langSel = sheet.querySelector('#nexo-lang-select');
  if (langSel) langSel.onchange = function() {
    var v = langSel.value;
    if (v && v !== getLang()) { setLang(v); try { window.location.reload(); } catch (e) {} }
  };
  // Ronda 2889: fondo de pantalla. makeWallpaper reduce la foto elegida; set* la guarda (cifrada) y la pinta en #app.
  (function() {
    var listClr = sheet.querySelector('#nexo-wp-list-clear'), chatClr = sheet.querySelector('#nexo-wp-chat-clear');
    var sync = function() {
      if (listClr) listClr.style.display = hasListWallpaper() ? '' : 'none';
      if (chatClr) chatClr.style.display = hasChatWallpaper() ? '' : 'none';
    };
    sync();
    var pick = function(apply, okMsg) {
      var inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*'; inp.style.display = 'none';
      inp.onchange = function() {
        var f = inp.files && inp.files[0]; inp.remove();
        if (!f) return;
        makeWallpaper(f).then(function(url) {
          if (!apply(url)) throw new Error(t('prof_photo_invalid', 'foto no válida'));
          sync();
          if (_showInfoToast) _showInfoToast(okMsg, 2500);
        }).catch(function(e) { if (_showInfoToast) _showInfoToast(t('prof_photo_fail', 'No se pudo usar esa foto: ') + ((e && e.message) || t('prof_error', 'error')), 3500); });
      };
      document.body.appendChild(inp); inp.click();
    };
    var bL = sheet.querySelector('#nexo-wp-list'); if (bL) bL.onclick = function() { pick(setListWallpaper, t('prof_wallpaper_list_ok', 'Fondo de la lista puesto ✓')); };
    var bC = sheet.querySelector('#nexo-wp-chat'); if (bC) bC.onclick = function() { pick(setChatWallpaper, t('prof_wallpaper_chat_ok', 'Fondo de los chats puesto ✓')); };
    if (listClr) listClr.onclick = function() { clearListWallpaper(); sync(); };
    if (chatClr) chatClr.onclick = function() { clearChatWallpaper(); sync(); };
  })();
  aparienciaWire(sheet);
  _renderFenixStatus();
  renderSecuritySection();
  _renderNetStatus();
  _renderAlertSettings();
  renderPerfSection(); // ronda 2808: rendimiento en vivo
  { var pr = sheet.querySelector('#nexo-perf-refresh'); if (pr) pr.onclick = function () { renderPerfSection(); }; }
  var rrBox = sheet.querySelector('#nexo-read-receipts');
  if (rrBox) { rrBox.checked = readReceiptsOn(); rrBox.onchange = function() { setReadReceiptsOn(rrBox.checked); }; }
  var pvBox = sheet.querySelector('#nexo-presencia'); // D-10
  if (pvBox) { pvBox.checked = presenciaOn(); pvBox.onchange = function() { setPresencia(pvBox.checked); }; }
  tecladoAjuste(sheet); buscaAjustePon(sheet); // D-3; F-165
  // Bloqueo (24-11): la lista de contactos bloqueados, con «Desbloquear» en cada uno
  paintBlockedList(sheet.querySelector('#nexo-blocked-list'), sinOcultos(blockedIds(), _normId), function (nx) {
    var c = _getBLEContacts().find(function (x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
    return (c && String(c.name || '').trim()) || '';
  });
  var mirBox = sheet.querySelector('#nexo-call-mirror');
  if (mirBox) { mirBox.checked = mirrorPeerPref(); mirBox.onchange = function() { setMirrorPeerPref(mirBox.checked); }; }
  // Tono de llamada/videollamada (ronda 2774): enseña el actual y abre el selector del teléfono al tocarlo
  var ringBtn = sheet.querySelector('#nexo-ringtone-btn');
  if (ringBtn) {
    var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
    var showTone = function(tone) { ringBtn.textContent = '🔔 ' + (tone || t('prof_phone_tone', 'Tono del teléfono')); };
    if (pl && typeof pl.getCallRingtone === 'function') pl.getCallRingtone().then(function(r) { showTone(r && r.title); }).catch(function() { showTone(''); });
    else { ringBtn.style.display = 'none'; }
    ringBtn.onclick = function() {
      if (!pl || typeof pl.pickCallRingtone !== 'function') return;
      pl.pickCallRingtone().then(function(r) { if (r && r.changed) showTone(r.title); }).catch(function() {});
    };
  }
  var torBox = sheet.querySelector('#nexo-net-tor');
  if (torBox) {
    torBox.checked = !!(bi.net && (bi.net.torManual ? bi.net.torManual() : bi.net.torWanted()));
    torBox.onchange = function() { if (bi.net) { bi.net.setTor(torBox.checked); setTimeout(_renderNetStatus, 300); } };
  }
  sheet.querySelector('#nexo-move-send').onclick = function() { sheet.remove(); _pasarCuenta('startSendAccount'); };
  sheet.querySelector('#nexo-move-receive').onclick = function() {
    if (!window.confirm(t('prof_move_receive_confirm', 'Traer tu cuenta de otro teléfono: lo que haya en ESTE teléfono se sustituye por tu cuenta. ¿Seguir?'))) return;
    sheet.remove(); _pasarCuenta('startReceiveAccount');
  };
  sheet.querySelector('#nexo-fenix-pin').onclick = function() { fenixPinSetup(function() { _renderFenixStatus(); }); };
  sheet.querySelector('#nexo-fenix-rehacer').onclick = function() { if (bi.fenix && bi.fenix.fenixRehacer()) _renderFenixStatus(); }; // 07-12 (A3)
  sheet.querySelector('#nexo-fenix-recover').onclick = function() {
    var fx = bi.fenix;
    if (!fx) return;
    if (fx.recovery) { fx.cancelRecovery(); _renderFenixStatus(); return; }
    if (!window.confirm(t('fx3_recover_confirm', 'Recuperar tu cuenta: ve a ver a UNO de tus contactos con Nexbeat abierto (en persona, por Bluetooth). Después, los demás (hasta 4 en total) confirman desde donde estén, también por internet. A cada uno le sale un aviso para confirmar que eres tú. ¿Empezar?'))) return;
    fx.startRecovery(bi.localDeviceName || '');
    _renderFenixStatus();
  };
  _enHueco(sheet, '#nexo-about-hueco', function() { return import('./about.js'); }, function(m) { return m.aboutCardHtml(); }, function(m) { m.aboutBind(sheet); });
  try { copiaAjustes(sheet); } catch (eCo) {}
  import('./borrar_internet.js').then(function(m) { m.borrarInternetPon(sheet); }).catch(function() {});
  { var wB = sheet.querySelector('#nexo-show-welcome'); if (wB) wB.onclick = function() { sheet.remove(); _guia({ force: true }); }; }
  var dcB = sheet.querySelector('#nexo-diag-copy');
  if (dcB) dcB.onclick = function() {
    var btn = this, txt = ta.value;
    var ok = function() { btn.textContent = t('prof_copied', 'Copiado ✓'); setTimeout(function() { btn.textContent = t('prof_diag_copy', 'Copiar diagnóstico'); }, 2000); };
    var fallback = function() { try { ta.focus(); ta.select(); document.execCommand('copy'); ok(); } catch (e) { btn.textContent = t('prof_select_copy', 'Selecciona el texto y cópialo'); } };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(ok).catch(fallback);
    else fallback();
  };
  _enHueco(sheet, '#nexo-medir-hueco', function() { return import('./busca_medir.js'); }, function(m) { return m.buscaMedirHtml(card); }, function(m) { m.buscaMedirPon(sheet); });
  renderAutoDiagSection(sheet); // 2974
  renderUpdaterSection(sheet); // 2986
  _refreshProfileBadge(); // dueño 07-12: el puntito también en la fila y la tarjeta de lo nuevo
}
window.addEventListener('nexo:ui:settings', function(e) { _openSettings(!!(e && e.detail && e.detail.from === 'profile')); });
try { if (typeof window !== 'undefined') window.__nexoOpenSettings = _openSettingsSheet; } catch (e) {}

// Ronda 2759: Perfil en la cabecera (la barra de abajo —Chats · Gente · Mapa · Perfil— queda fuera de la pantalla en los teléfonos).
// 3218 (dueño 17-11: «separar ajustes de perfil», eligió el diseño clásico): la cabecera de Contactos lleva
//   · a la IZQUIERDA, donde decía «Contactos», MI foto (el círculo de color con el que me ven mis contactos) y MI nombre, en una
//     franja que abre MI Perfil (#nexo-profile-btn, el id de siempre: lo usan las pruebas). Solo abre Perfil: el gesto secreto que
//     irá sobre la foto vivirá en la hoja de Perfil, no aquí;
//   · arriba a la DERECHA la ruedita, que abre Ajustes DIRECTO (#nexo-settings-btn; su «atrás» vuelve a la lista), junto a la lupa y a
//     «nuevo grupo»: los tres círculos iguales, el estilo único SECUNDARIO aprobado por el dueño (.nx-btn-s, nexo_theme.css);
//   · «Contactos» pasa a título, centrado, en su propia fila debajo (como en la muestra aprobada: a 360 px no cabe en la misma fila
//     sin cortar el nombre o el título en algún idioma). La rejilla está en nexo_theme.css.
// Si cambia mi foto (nexo:avatar 'me') o mi nombre/NEXO ID (nexo:me: el nombre fijo al aplicarse o al elegirlo la primera vez, el
// NEXO ID al cargarse), «yo» se repinta al momento.
export function installProfileButton() {
  var header = document.getElementById('main-header');
  if (!header || document.getElementById('nexo-profile-btn')) return;
  if (getComputedStyle(header).position === 'static') header.style.position = 'relative';
  var b = document.createElement('button');
  b.id = 'nexo-profile-btn';
  b.type = 'button';
  b.className = 'nx-me-chip'; // press.js: se presiona como una fila (se vela entera la franja foto + nombre)
  b.innerHTML = '<span id="nexo-hdr-av" aria-hidden="true"></span><span id="nexo-hdr-name"></span>';
  b.addEventListener('click', function(e) { e.stopPropagation(); _openProfileSheet(); });
  var g = document.createElement('button');
  g.id = 'nexo-settings-btn';
  g.type = 'button';
  g.className = 'nx-btn-s'; // estilo único, nivel SECUNDARIO (nexo_theme.css)
  g.title = t('settings_title', 'Ajustes');
  g.setAttribute('aria-label', t('settings_title', 'Ajustes'));
  g.innerHTML = _GEAR_SVG;
  g.addEventListener('click', function(e) { e.stopPropagation(); _openSettings(false); });
  // «yo», lo primero de la cabecera (orden de lectura: yo → título → lupa, grupo, ruedita); la ruedita, lo último
  header.insertBefore(b, header.firstChild);
  header.appendChild(g);
  refreshMyHeader();
  window.addEventListener('nexo:me', refreshMyHeader);
  window.addEventListener('nexo:avatar', function(e) { var nx = e && e.detail && e.detail.nx; if (!nx || nx === 'me') refreshMyHeader(); });
  // 2982 (A3): puntito cuando hay diagnósticos recibidos sin leer (solo le pasa al desarrollador). 3218: va en la ruedita, porque
  // el diagnóstico vive en Ajustes (antes en el botón de Perfil, que era el camino a Ajustes).
  window.addEventListener('nexo:autodiag:changed', _refreshProfileBadge);
  window.addEventListener('nexo:updater:changed', _refreshProfileBadge); // dueño 07-12: la versión nueva también lleva puntito
  _refreshProfileBadge();
}

// 3218: mi foto y mi nombre en la cabecera (el nombre fijo con el que me ven: bi.localDeviceName, el mismo de Perfil)
export function refreshMyHeader() {
  var b = document.getElementById('nexo-profile-btn'); if (!b) return;
  var bi = window.bleInterface || {};
  var name = String(bi.localDeviceName || '').trim();
  // dueño 2-01: recién instalada salía arriba el nombre del teléfono y parecía un contacto: «yo» aparece al poner el nombre
  var nueva = false; try { nueva = !!localStorage.getItem('nexbeat_bienvenida') && !displayNameLocked(); } catch (e) {}
  b.style.display = nueva ? 'none' : '';
  var nm = document.getElementById('nexo-hdr-name');
  var ver = name || (bi.localNexoId ? t('hdr_pon_nombre', 'Pon tu nombre') : ''); // F-269: una letra suelta no decía nada
  if (nm && nm.textContent !== ver) nm.textContent = ver;
  b.classList.toggle('nx-me-noname', !name);
  var av = document.getElementById('nexo-hdr-av');
  _paintMyCircle(av, 'ble-contact-avatar nx-person-av', name, bi.localNexoId);
  if (av && !name && !bi.localNexoId && !av.classList.contains('nx-has-photo')) av.textContent = ''; // al arrancar, sin «?»
  var lbl = t('hdr_my_profile', 'Mi perfil') + (name ? ': ' + name : '');
  b.setAttribute('aria-label', lbl);
  b.title = lbl;
}
try { if (typeof window !== 'undefined') window.NEXO_refreshMyHeader = refreshMyHeader; } catch (e) {}

// Dueño 07-12: «aparece el puntito en la ruedita y al entrar a Ajustes ya no hay ninguno: no sé dónde tocar». El MISMO puntito va
// también en la fila de Ajustes que lleva a lo nuevo y en su tarjeta: «Seguridad y privacidad» → «Actualizaciones» (versión nueva) y «Diagnóstico
// y ayuda» → «Diagnóstico automático» (diagnósticos sin leer). Todo sale de aquí, así ruedita, fila y tarjeta van siempre a la par.
var _DOT_CSS = 'min-width:10px;height:10px;border-radius:5px;background:#ff4d6d;box-shadow:0 0 0 2px rgba(10,12,24,0.95);pointer-events:none;';
function _settingsNews() {
  var n = 0, upd = false;
  try { n = autoDiagNewCount(); } catch (e) {}
  try { upd = !!(updaterAvailable() && updaterEnabled() && localStorage.getItem('nexbeat_primera_vez') !== '1'); } catch (e) {} // DOC2 #11: nada en el primer arranque
  return { diag: n, upd: upd };
}
function _paintDot(host, on, inline) {
  if (!host) return;
  var dot = host.querySelector(':scope > .nx-news-dot');
  if (!on) { if (dot) dot.remove(); return; }
  if (dot) return;
  dot = document.createElement('span'); dot.className = 'nx-news-dot';
  if (inline) dot.style.cssText = 'display:inline-block;width:10px;margin-left:2px;' + _DOT_CSS;
  else { dot.style.cssText = 'position:absolute;top:0;right:0;' + _DOT_CSS; if (!host.style.position) host.style.position = 'relative'; }
  host.appendChild(dot);
}
function _cardHead(sheet, sel) { var el = sheet.querySelector(sel), c = el && el.closest('.nx-card'); return c ? c.querySelector('.nx-h') : null; }
function _refreshSettingsDots(news) {
  var sheet = document.getElementById('nexo-settings-sheet'); if (!sheet) return;
  var row = function(k) { return sheet.querySelector('.nx-set-row[data-sec="' + k + '"] .nx-set-ico'); };
  _paintDot(row('sec'), news.upd);
  _paintDot(row('diag'), news.diag > 0);
  _paintDot(_cardHead(sheet, '#nexo-updater-now'), news.upd, true);
  _paintDot(_cardHead(sheet, '#nexo-autodiag-on'), news.diag > 0, true);
}
export function _refreshProfileBadge() {
  var news = _settingsNews();
  _refreshSettingsDots(news);
  var b = document.getElementById('nexo-settings-btn'); if (!b) return;
  var n = news.diag + (news.upd ? 1 : 0);
  var dot = document.getElementById('nexo-settings-badge');
  if (!n) { if (dot) dot.remove(); b.removeAttribute('data-badge'); b.title = t('settings_title', 'Ajustes'); return; }
  if (!dot) {
    dot = document.createElement('span'); dot.id = 'nexo-settings-badge';
    dot.style.cssText = 'position:absolute;top:4px;right:4px;' + _DOT_CSS;
    b.appendChild(dot);
  }
  b.setAttribute('data-badge', String(n));
  b.title = t('settings_title', 'Ajustes') + (news.diag ? ' · ' + news.diag + ' ' + t('autodiag_new', 'nuevos') : '');
}

// Ronda 2765: lo que Android no deja comprobar (inicio automático del fabricante) y ocultar el aviso fijo, cada cosa con su botón
function _renderAlertSettings() {
  var box = document.getElementById('nexo-alert-rows'), wake = document.getElementById('nexo-wake-msg');
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE;
  if (!box || !pl || typeof pl.alertSettings !== 'function') { if (box) box.textContent = t('prof_not_supported', 'Esta versión no lo permite.'); return; }
  pl.alertSettings().then(function(r) {
    var rows = []; // F-132 (dueño 23-12): los permisos no van aquí; se piden una sola vez, en fila (permisos_fila.js)
    // Ronda 2772: lo que cada fabricante esconde aparte y Android no deja comprobar (con su pantalla, si se encuentra)
    var VEND = { vivo: t('prof_vend_vivo', 'Vivo: activa «Inicio automático» y «Alto consumo en segundo plano» para Nexbeat'), iqoo: t('prof_vend_iqoo', 'iQOO: activa «Inicio automático» y «Alto consumo en segundo plano» para Nexbeat'),
      samsung: t('prof_vend_samsung', 'Samsung: batería de Nexbeat «Sin restricciones» y que no esté en «Apps en suspensión»'), xiaomi: t('prof_vend_xiaomi', 'Xiaomi: activa «Inicio automático» y, en Otros permisos, «Ventanas emergentes en segundo plano» para Nexbeat'),
      redmi: t('prof_vend_redmi', 'Redmi: activa «Inicio automático» y, en Otros permisos, «Ventanas emergentes en segundo plano» para Nexbeat'), poco: t('prof_vend_poco', 'Poco: activa «Inicio automático» y, en Otros permisos, «Ventanas emergentes en segundo plano» para Nexbeat'), oppo: t('prof_vend_oppo', 'Oppo: permite el inicio automático de Nexbeat'),
      realme: t('prof_vend_realme', 'Realme: permite el inicio automático de Nexbeat'), oneplus: t('prof_vend_oneplus', 'OnePlus: permite el inicio automático de Nexbeat'), huawei: t('prof_vend_huawei', 'Huawei: en «Inicio de apps», Nexbeat a mano y todo activado'),
      honor: t('prof_vend_honor', 'Honor: en «Inicio de apps», Nexbeat a mano y todo activado') };
    var vk = Object.keys(VEND).filter(function(k) { return String(r.vendor || '').indexOf(k) >= 0; })[0];
    if (vk) rows.push({ k: 'vendor', t: VEND[vk] });
    // 3225 (dueño 17-11, captura de Jhonnatan en Xiaomi): el aviso fijo del servicio no se puede quitar desde la app (Android lo exige
    // mientras NEXO recibe con la app cerrada), pero cada uno puede ocultar su categoría: un toque lleva directo a ella
    rows.push({ k: 'serviceNotice', icon: '🔕', t: t('prof_svc_notice', 'Aviso fijo «Listo para recibir mensajes y llamadas»: puedes ocultarlo; Nexbeat sigue recibiendo igual'), btn: t('prof_svc_notice_btn', 'Ocultar') });
    box.innerHTML = '';
    rows.forEach(function(x) {
      var row = document.createElement('div');
      row.className = 'nx-alert-row';
      row.style.cssText = 'display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;';
      var lbl = document.createElement('div');
      lbl.style.cssText = 'font-size:14px;';
      lbl.textContent = (x.icon || '📱') + ' ' + x.t;
      row.appendChild(lbl);
      var b = document.createElement('button');
      b.className = 'nx-btn'; b.style.cssText = 'width:auto;margin:0;padding:8px 14px;flex-shrink:0;';
      b.textContent = x.btn || t('prof_open', 'Abrir'); b.dataset.what = x.k;
      b.onclick = function() { pl.openAlertSetting({ what: x.k }).catch(function() {}); };
      row.appendChild(b);
      box.appendChild(row);
    });
    if (wake) { wake.checked = r.wakeOnMessage !== false; wake.onchange = function() { pl.setWakeOnMessage({ on: wake.checked }).catch(function() {}); }; }
  }).catch(function() { box.textContent = t('prof_check_fail', 'No se pudo comprobar.'); });
}

// ===================== v9.9.44: Protocolo Fénix (src/fenix/fenix.js, docs/FENIX.md) =====================
var _fenixRecoveryText = '';
function _renderNetStatus() {
  var el = document.getElementById('nexo-net-status');
  var net = window.bleInterface && window.bleInterface.net;
  if (!el || !net) return;
  var open = net._openCount ? net._openCount() : 0, total = net.relayUrls ? net.relayUrls().length : 0;
  var on = 0, tor = 0;
  net.peers.forEach(function(p) { if (p.up) on++; if (p.torOk) tor++; });
  var tr = net.tor || {};
  el.textContent = t('prof_net_relays', 'Relés públicos: ') + open + t('prof_net_of', ' de ') + total + t('prof_net_connected', ' conectados') + (open ? '' : t('prof_net_no_conn', ' (sin internet o sin contactos con Nexbeat actualizado)')) +
    t('prof_net_online', '\nContactos en línea por internet: ') + on +
    t('prof_net_tor', '\nTor: ') + (!net.torWanted() ? t('prof_net_off', 'apagado') : tr.ready ? t('prof_net_ready', 'listo') + (tor ? ' · ' + tor + t('prof_net_direct', ' contacto(s) directo por Tor') : '') : tr.starting ? t('prof_net_starting', 'arrancando…') : (net.wifi ? (tr.error ? t('prof_net_unavail', 'no disponible (') + tr.error + ')' : t('prof_net_waiting', 'en espera')) : t('prof_net_wifi_only', 'solo con Wi-Fi')));
}
function _renderFenixStatus() {
  var el = document.getElementById('nexo-fenix-status');
  var btn = document.getElementById('nexo-fenix-recover');
  var fx = window.bleInterface && window.bleInterface.fenix;
  if (!el || !fx) return;
  var st = fx.status();
  var txt;
  if (fx.recovery) txt = _fenixRecoveryText || t('prof_fenix_searching', 'Buscando contactos cerca…');
  else if (!st.active && st.needPin) txt = t('fx3_need_pin', 'Tienes 1 contacto: pon un PIN de Fénix y tu cuenta quedará protegida (ese contacto en persona + tu PIN).');
  else if (!st.active) txt = t('prof_fenix_will_pre', 'Tu cuenta se protegerá sola cuando tengas ') + st.min + t('prof_fenix_will_mid', ' contactos con Nexbeat actualizado (tienes ') + st.eligible + ').';
  else txt = t('prof_fenix_protected', '🔥 Cuenta protegida: ') + st.delivered + t('prof_net_of', ' de ') + (st.n * st.copies) + t('prof_fenix_frags', ' fragmentos entregados (') + st.copies + (st.copies > 1 ? t('prof_fenix_copies', ' copias') : t('prof_fenix_copy', ' copia')) + t('prof_fenix_recover_with', '). Se recupera con ') + st.t + t('prof_fenix_contacts', ' contactos.') + (st.lost ? ' ' + st.lost + t('prof_fenix_lost', ' contacto(s) perdidos: sus fragmentos pasan a otros.') : '');
  // 3137: los guardianes los elige la app por cómo te conectas (nadie los elige a mano)
  if (st.active && !fx.recovery && (st.near || st.far)) txt += t('prof_fenix_close', '\nGuardianes elegidos por la app según cómo te conectas: {near} cercanos (te ves con ellos por Bluetooth: se recupera en persona) y {far} por internet o Wi-Fi.').replace('{near}', st.near || 0).replace('{far}', st.far || 0);
  // v9.9.50: Fénix fase 2 (mensajes de texto en segmentos, 2 copias)
  if (st.active && st.segs) txt += t('prof_fenix_msgs', '\n💬 Mensajes protegidos: ') + st.msgs + ' (' + st.segsSafe + t('prof_net_of', ' de ') + st.segs + t('prof_fenix_segs', ' segmentos ya en 2 contactos).');
  if (st.guarding) txt += t('prof_fenix_guard_pre', '\nGuardas fragmentos de ') + st.guarding + t('prof_fenix_guard_post', ' contacto(s) (no puedes leerlos).');
  if (st.active && !fx.recovery && st.rule >= 2) txt += '\n' + t('fx3_rule', 'Para recuperarla: {t} confirmaciones, 1 de ellas en persona (Bluetooth); las demás desde donde estén.').replace('{t}', st.t) + (st.pin ? ' ' + t('fx3_rule_pin', 'Y tu PIN de Fénix.') : '');
  if (st.needPin && st.active) txt += '\n' + t('fx3_need_pin2', '⚠️ Queda 1 contacto: pon un PIN de Fénix para seguir protegido.');
  // 07-12: PIN de antes (más fácil de adivinar) y Fénix en pausa porque su archivo no se lee (no se empieza de cero)
  if (st.pin && st.pinOld && !fx.recovery) txt += '\n' + t('fx3_pin_old', '⚠️ Tu PIN de Fénix es de la versión anterior y ya no basta por sí solo: cámbialo por uno de 8 cifras o más.');
  if (st.roto && !fx.recovery) txt = (st.roto === 'roto' ? t('fx3_roto', '⚠️ Fénix en pausa: su archivo está dañado y su copia también. Tus guardianes conservan tu protección anterior; para rehacerla, toca «Volver a proteger mi cuenta».')
    : t('fx3_fallo', '⚠️ Fénix en pausa: no se pudo leer su archivo. No se rehace nada para no perder tu protección; se vuelve a intentar solo.')) + '\n' + txt;
  el.textContent = txt;
  var rh = document.getElementById('nexo-fenix-rehacer');
  if (rh) rh.style.display = st.roto === 'roto' && !fx.recovery ? '' : 'none';
  _renderFenixAvisos(st.avisos || []); fenixPreguntaAjustes(document.getElementById('nexo-fenix-preg-box'));
  var pb = document.getElementById('nexo-fenix-pin');
  if (pb) { pb.style.display = (st.needPin || st.pin || st.pinSet) && !fx.recovery ? '' : 'none'; pb.textContent = st.pinSet ? t('fx3_pin_change', 'Cambiar el PIN de Fénix') : t('fx3_pin_set', 'Poner PIN de Fénix'); }
  if (btn) btn.textContent = fx.recovery ? t('prof_cancel_recovery', 'Cancelar la recuperación') : t('prof_fenix_recover', 'Recuperar mi cuenta (teléfono nuevo)');
}
window.addEventListener('nexo:fenix:recovery', function(e) {
  var d = (e && e.detail) || {};
  if (d.state === 'need_bt') { _fenixRecoveryText = t('fx3_need_bt', 'Ya tienes {got} confirmaciones, pero falta una EN PERSONA: acércate a uno de tus contactos con Nexbeat abierto (Bluetooth).').replace('{got}', d.got); _renderFenixStatus(); return; }
  var espera = fenixPinEsperaTexto(d); // 07-12: tras un PIN equivocado, a qué hora se puede volver a probar
  if (espera) { _fenixRecoveryText = espera; _renderFenixStatus(); return; }
  if (d.state === 'need_pin' || d.state === 'pin_bad') { _fenixRecoveryText = t('fx3_pin_need', 'Esta cuenta tiene un solo contacto: escribe tu PIN de Fénix para terminar.'); _renderFenixStatus(); return; }
  _fenixRecoveryText = d.state === 'cancelled' ? '' : t('prof_fenix_recovering', 'Recuperando: ') + d.got + t('prof_net_of', ' de ') + d.need + t('prof_fenix_frags_asked', ' fragmentos (preguntados ') + d.asked + t('prof_fenix_confirm_screen', ' teléfonos cerca). Tus contactos deben confirmar en su pantalla.');
  _renderFenixStatus();
});
window.addEventListener('nexo:fenix:messages', function(e) {
  var d = (e && e.detail) || {};
  _showInfoToast(t('prof_fenix_toast', '🔥 Fénix: ') + (d.added || 0) + t('prof_fenix_msgs_recovered', ' mensaje(s) recuperados'), 3500);
  if (window.bleInterface && typeof window.bleInterface.renderContactsList === 'function') window.bleInterface.renderContactsList();
  _renderFenixStatus();
});
window.addEventListener('nexo:fenix:restored', function(e) {
  var d = (e && e.detail) || {};
  _fenixRecoveryText = t('prof_fenix_account', '✅ Cuenta ') + (d.nexoId || '') + t('prof_fenix_recovered_with', ' recuperada con ') + (d.contacts || 0) + t('prof_fenix_contacts_restart', ' contactos. Reiniciando…');
  _renderFenixStatus();
  _showInfoToast(t('prof_fenix_restored_toast', '✅ Cuenta recuperada. Reiniciando Nexbeat…'), 3000);
  setTimeout(function() { try { window.location.reload(); } catch (err) {} }, 2500);
});
// (la tarjeta «un teléfono nuevo pide recuperar…» con su código está en fenix_aviso_ui.js desde S7a)
// D-20: un pago que se quedó a medias (pendiente de efectivo, o la app se cerró) se confirma al abrir; sin confirmar, Google lo devuelve a los 3 días
try { if (apoyoOn() && localStorage.getItem('nexo_apoyo_medias') === '1') setTimeout(function() { import('./apoyo.js').then(function(m) { m.apoyoRecoge(); }).catch(function() {}); }, 12000); } catch (e) {}
