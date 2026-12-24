/**
 * groupcall_ui.js (#128, build 2846+): pantalla y botón de las LLAMADAS EN GRUPO (la lógica, en group_call.js).
 * Fase 1 = audio (malla). Incremento 1: cableado + pantalla; el audio real llega con call_group_media (incremento 2),
 * así que por ahora la pantalla muestra el estado de la malla (quién está, conectando, etc.) sin sonido.
 *
 * Botón «Llamar al grupo» en la cabecera del chat (solo cuando el chat es un grupo; los botones 1-a-1 de calls_ui se
 * ocultan ahí). La pantalla escucha nexo:gcall (estado), nexo:gcallRing (entrante) y nexo:gcallEnded (fin).
 */
import { trasDesbloquear } from './call_full.js';
import { callEndedBg } from './call_bg.js';
import { t } from './i18n.js';
import { _pickContact } from './ui_bits.js';
import { _getCurrentContactId, _normId } from './chat_format.js';
import { callButton, ensureCallStyle, fitCallLabels, syncCallSplit, callCount, holdButton, replyButton, dropHandedOffScreen } from './calls_ui.js';
import { callToast } from './call_join_ui.js';
import { stageWanted, renderStage, clearStage, stageCss } from './gcall_stage.js';
import { registerCallBar, minimizeCall, canMinimize, callInfo } from './call_bar.js';
import { closeCallReply } from './call_reply.js';
import { personAvatar } from './person_avatar.js';

function _bi() { return window.bleInterface || (window.NEXO && window.NEXO.app && window.NEXO.app.bleInterface) || null; }
function _gcall() { var b = _bi(); return b && b.gcall; }
function _groups() { var b = _bi(); return b && b.groups; }
function _me() { return _normId(_bi() && _bi().localNexoId); }
function _memberName(nx) { var gs = _groups(); return (gs && typeof gs.memberName === 'function' && gs.memberName(nx)) || (nx || '').toUpperCase(); }

// Texto del estado de un tramo (participante) de la malla. #130 (dueño 31-10): un tramo activo que pierde la voz muestra
// «Reconectando…» (como la 1-a-1); a los 15 s pasa a «Sin señal» (la llamada sigue con los demás).
function _legLabel(state, reconnecting) {
  if (state === 'active') return reconnecting ? t('call_reconnecting', 'Reconectando…') : t('grp_leg_active', 'En la llamada');
  if (state === 'offering' || state === 'waiting' || state === 'inviting' || state === 'new') return t('grp_leg_connecting', 'Conectando…');
  if (state === 'lost') return t('grp_leg_lost', 'Sin señal');
  if (state === 'gone') return t('grp_leg_gone', 'Salió');
  if (state === 'noanswer') return t('grp_leg_noanswer', 'No contestó'); // 3100
  if (state === 'held') return t('call_peer_hold', 'Te puso en espera'); // #222
  return t('grp_leg_connecting', 'Conectando…');
}

var _GC_BTNS_CSS = 'display:flex;gap:16px;justify-content:center;flex-wrap:wrap;padding:14px 0 6px;';
function _screen() {
  var el = document.getElementById('nexo-gcall-screen');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'nexo-gcall-screen';
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483600;display:flex;flex-direction:column;align-items:center;' +
    'background:var(--nx-bg);' +
    'color:#fff;font-family:inherit;padding:32px 20px;box-sizing:border-box;';
  el.innerHTML =
    '<div class="gc-pill" style="display:flex;align-items:center;gap:6px;background:var(--nx-surface-2);padding:5px 12px;border-radius:14px;font-size:12px;">' +
    '<span>🔒</span><span class="gc-e2e"></span></div>' +
    '<div class="gc-title" style="margin-top:18px;font-size:22px;font-weight:800;letter-spacing:-0.3px;text-align:center;"></div>' +
    '<div class="gc-status" style="margin-top:6px;font-size:14px;opacity:0.8;"></div>' +
    // #138: rejilla de vídeo (mi vista + imagen de cada tramo). Vacía/oculta hasta que alguien enciende la cámara.
    '<div class="gc-video" style="margin-top:16px;width:100%;max-width:360px;display:none;flex-wrap:wrap;gap:8px;justify-content:center;"></div>' +
    '<div class="gc-members" style="margin-top:18px;width:100%;max-width:340px;display:flex;flex-direction:column;gap:10px;flex:1;overflow:auto;"></div>' +
    '<div class="gc-buttons" style="' + _GC_BTNS_CSS + '"></div>' +
    '<button class="gc-min" aria-label="' + t('call_minimize', 'Minimizar') + '"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>';
  el.querySelector('.gc-min').addEventListener('click', function(e) { e.stopPropagation(); minimizeCall('g'); }); // 3155
  (document.body || document.documentElement).appendChild(el);
  return el;
}

function _btn(label, cls, fn) {
  var b = document.createElement('button');
  b.className = 'gc-btn ' + cls;
  b.textContent = label;
  var base = 'min-width:120px;padding:14px 18px;border:none;border-radius:16px;font-size:15px;font-weight:600;color:#fff;cursor:pointer;';
  var bg = cls === 'gc-red' ? 'background:linear-gradient(135deg,#ff4d4f,#c1121f);' : cls === 'gc-green' ? 'background:var(--nx-grad);box-shadow:0 10px 30px rgba(0,200,255,.35),0 4px 12px rgba(168,85,247,.35);' : 'background:var(--nx-surface-2);border:1px solid var(--nx-line);';
  b.style.cssText = base + bg;
  b.addEventListener('click', function(e) { e.stopPropagation(); fn(); });
  return b;
}

function _remove() { var el = document.getElementById('nexo-gcall-screen'); if (el) el.remove(); if (_gcAudioFor) { _gcAudioFor = null; _gAudioMode(false); } syncCallSplit(); }

// #130 (dueño 31-10): al cortarse la llamada de grupo, volver al chat del grupo donde se hizo (como la 1-a-1)
function _openChatOf(cid) { try { var b = _bi(); cid = _normId(cid); if (b && typeof b.openChat === 'function' && cid) b.openChat(cid).catch(function() {}); } catch (e) {} }

// Pantalla de FIN cuando la llamada se cortó por quedarse sin nadie (análogo al corte 'lost' de la 1-a-1): 5 s con
// «Volver a llamar» y luego se cierra y vuelve al chat del grupo. Cualquier otro final (colgar, rechazar) se quita sin más.
var _endTimer = null;
function _removeEnded() { clearTimeout(_endTimer); _endTimer = null; var el = document.getElementById('nexo-gcall-ended'); if (el) el.remove(); }
function _showEnded(detail) {
  _remove(); _removeEnded();
  var chatId = _normId(detail && detail.chatId);
  var el = document.createElement('div');
  el.id = 'nexo-gcall-ended';
  el.style.cssText = 'position:fixed;inset:0;z-index:2147483600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;' +
    'background:var(--nx-bg);' +
    'color:#fff;font-family:inherit;padding:32px 20px;box-sizing:border-box;';
  var title = document.createElement('div'); title.style.cssText = 'font-size:22px;font-weight:800;letter-spacing:-0.3px;text-align:center;'; title.textContent = t('grp_call_title', 'Llamada de grupo');
  var sub = document.createElement('div'); sub.style.cssText = 'font-size:15px;opacity:0.85;'; sub.textContent = t('call_end_lost', 'Se cortó');
  var bar = document.createElement('div'); bar.style.cssText = 'margin-top:20px;';
  bar.appendChild(_btn(t('call_call_again', 'Volver a llamar'), 'gc-green', function() {
    _removeEnded();
    var gcall = _gcall(), gs = _groups();
    if (!gcall) return;
    var g = (gs && chatId) ? gs.get(chatId) : null;
    var members = (g && g.members) || (detail && detail.members) || [];
    gcall.start(members, !!(detail && detail.video), chatId).catch(function(err) { callToast((err && err.message) || 'Error', 3500); });
  }));
  el.appendChild(title); el.appendChild(sub); el.appendChild(bar);
  (document.body || document.documentElement).appendChild(el);
  _endTimer = setTimeout(function() { _removeEnded(); _openChatOf(chatId); }, 5000);
}

// #dueño 31-10: modo de audio del teléfono en la llamada de GRUPO (Kotlin callAudio), igual que la 1-a-1: pone el modo de
// comunicación (mejor cancelación de eco) y el altavoz/auricular. Sin esto, el audio del grupo iba por el flujo multimedia
// (peor eco) y no había altavoz/auricular. En grupo el altavoz arranca encendido (manos libres); el botón lo cambia.
// F-27: de voz, al oído pasa al auricular, como en la de dos («ear»); con vídeo o mi cámara encendida, no
var _gcSpeaker = true, _gcAudioFor = null, _gcOido = false;
function _alOido(s) { return !(s && (s.video || s.cameraOn)); }
function _gAudioMode(on) {
  // #220: al colgar la de grupo, si sigue una 1-a-1, el teléfono sigue en modo llamada
  if (!on) { var bo = window.bleInterface; if (bo && ((bo.calls && bo.calls.call) || (bo.calls2 && bo.calls2.call))) return; }
  var inf = on ? callInfo('g') : null, gs0 = on && _gcall() && _gcall().state ? _gcall().state() : null; // 03-12: para el aviso «En llamada» fuera de la app
  try { var pl = _plugin(); if (pl && typeof pl.callAudio === 'function') pl.callAudio({ on: !!on, speaker: !!on && _gcSpeaker, who: (inf && inf.name) || '', since: (inf && inf.since) || 0, video: !!(gs0 && gs0.video), ear: !!on && _alOido(gs0), group: true }).then(function() { if (!on) callEndedBg(window.bleInterface); }).catch(function() {}); } catch (e) {} // 3318
}

// 3216 («Unir», dueño 17-11: «A y B ven al momento quién entró»): «B se unió a la llamada» cuando alguien entra a una llamada en la
// que yo ya estaba. No en los primeros segundos de la mía (se conectan todos a la vez: los veo en la lista), salvo que yo viniera
// hablando con el que me invitó (#221/«Unir»: la llamada ya era nuestra y el otro llega a ella).
var _joins = { gid: '', at: 0, seen: null };
function _joinNotice(st, live) {
  if (!live) return;
  if (_joins.gid !== st.gid) _joins = { gid: st.gid, at: Date.now(), seen: new Set() };
  var me = _me(), host = _normId(st.host), fresh = !st.up && Date.now() - _joins.at < 2500;
  (st.legs || []).forEach(function(l) {
    var nx = _normId(l.nx);
    if (l.state !== 'active' || _joins.seen.has(nx)) return;
    _joins.seen.add(nx);
    if (fresh || nx === me || (st.up && nx === host)) return;
    callToast(t('grp_joined', '{name} se unió a la llamada').replace('{name}', _memberName(nx)), 3000);
  });
}

function _render(st) {
  var gcall = _gcall();
  if (!st) { _remove(); return; }
  // #224: la que hereda una videollamada 1-a-1 («Agregar») ya está en llamada aunque todavía no haya contestado nadie
  var live = st.state === 'active' || (st.state === 'calling' && !!st.adopt);
  // Al entrar en activa (una vez por llamada): arrancar el modo de audio de comunicación; al cambiar de llamada, reiniciar.
  if (live && _gcAudioFor !== st.gid) { _gcAudioFor = st.gid; _gcSpeaker = true; _gcOido = _alOido(st); _gAudioMode(true); }
  else if (live && _gcOido !== _alOido(st)) { _gcOido = !_gcOido; _gAudioMode(true); } // encendí o apagué mi cámara
  _joinNotice(st, live);
  var el = _screen();
  ensureCallStyle(); stageCss(); syncCallSplit(); // #220: con la 1-a-1 también abierta, pantalla dividida
  el.classList.toggle('gc-canmin', canMinimize('g')); // 3155: flecha para minimizar
  var me = _me();
  el.querySelector('.gc-e2e').textContent = t('call_e2e', 'Cifrada de extremo a extremo');
  // El gid de la llamada es propio (gc…), no el id del chat de grupo, así que el título es genérico.
  el.querySelector('.gc-title').textContent = t('grp_call_title', 'Llamada de grupo');
  var status = el.querySelector('.gc-status');
  if (st.state === 'ringing') status.textContent = t('grp_ring_in', 'Llamada de grupo entrante');
  else if (st.state === 'calling') status.textContent = t('grp_calling', 'Llamando…');
  else status.textContent = st.held ? t('call_on_hold', 'En espera') // #222
    : (st.bridging && st.bridging.length ? t('grp_bridging', 'Haces de puente: se oyen a través de ti') + ' (' + st.bridging.map(function(p) { return _memberName(_normId(p[0])); }).filter(function(v, i, a) { return a.indexOf(v) === i; }).join(', ') + ')' : ''); // cola 13-12
  if (st.state !== 'ringing' && st.host) closeCallReply(st.host);

  // Lista de participantes: yo + cada miembro con el estado de su tramo
  var legByNx = {};
  (st.legs || []).forEach(function(l) { legByNx[_normId(l.nx)] = l; });
  var box = el.querySelector('.gc-members');
  box.innerHTML = '';
  (st.members || []).forEach(function(nx) {
    nx = _normId(nx);
    var lg = legByNx[nx];
    var row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:12px;padding:10px;border-radius:var(--nx-radius);';
    var name = document.createElement('span');
    name.style.cssText = 'flex:1;min-width:0;font-size:15.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    name.textContent = nx === me ? t('chat_you', 'Tú') : _memberName(nx);
    var sub = document.createElement('span');
    // «Reconectando…» en ámbar, «Sin señal» en rojo (como los avisos de mala conexión de la 1-a-1); el resto, tenue
    sub.style.cssText = 'font-size:12px;opacity:0.8;color:' + (lg && (lg.state === 'lost' || lg.state === 'noroute' || lg.nomark || lg.oldvia) ? '#ff8a80' : (lg && lg.reconnecting ? '#ffc23d' : 'rgba(255,255,255,0.7)')) + ';';
    sub.textContent = nx === me ? '' : (lg && lg.oldvia && lg.state !== 'active') ? t('grp_leg_oldbridge', 'Sin ruta segura: que actualice Nexbeat') + ' ' + _memberName(_normId(lg.oldvia)) // 08:42: el puente es versión vieja
      : (lg && lg.nomark) ? t('grp_leg_nomark', 'Sin marca: que actualice Nexbeat') // CAMBIOS 07:10: tengo su llave y su voz llega sin su marca
      : (lg && lg.state === 'relay' && lg.via) ? t('grp_leg_via', 'A través de') + ' ' + _memberName(_normId(lg.via)) + (lg.unv ? ' · ' + t('grp_leg_unverified', 'sin verificar') : '') // cola 13-12: puente (etapa 2: sin marca verificable)
      : (lg && lg.state === 'noroute') ? t('grp_leg_noroute', 'Sin ruta con') + ' ' + _memberName(nx) // puente v2: lo oyen otros, pero nadie puede pasármelo
      : _legLabel(lg && lg.state === 'active' && lg.peerHeld ? 'held' : lg && lg.state, lg && lg.reconnecting);
    row.appendChild(personAvatar(nx, name.textContent)); row.appendChild(name); row.appendChild(sub);
    box.appendChild(row);
  });

  var bt = el.querySelector('.gc-buttons');
  bt.innerHTML = '';
  if (st.state === 'ringing') {
    bt.className = 'gc-buttons';
    bt.style.cssText = _GC_BTNS_CSS;
    bt.appendChild(_btn(t('call_reject', 'Rechazar'), 'gc-red', function() { if (_gcall()) _gcall().reject(); }));
    // #222: entra estando en otra llamada → «Mensaje» al que invita (rechaza y le manda el texto)
    if (callCount() > 1 && st.host) { var hnx = st.host, gid0 = st.gid; ensureCallStyle(); bt.appendChild(replyButton(hnx, function() { var g = _gcall(); if (g && g.gc && g.gc.gid === gid0 && g.gc.state === 'ringing') g.reject(); })); }
    bt.appendChild(_btn(t('grp_join', 'Entrar'), 'gc-green', function() { if (_gcall()) _gcall().accept(); }));
  } else {
    // 14-11 (tras el pedido del dueño de la 1-a-1: «los botones de abajo quedan muy anchos»): la misma fila de círculos con
    // nombre que la videollamada 1-a-1 (antes, botones de texto de 120 px: con vídeo, 4 filas en un teléfono de 360–412)
    ensureCallStyle();
    bt.style.cssText = '';
    var B = function(icon, label, cls, fn, extra) { bt.appendChild(callButton(icon, label, cls, fn, extra)); };
    // #dueño 31-10: SILENCIAR mi micrófono (como en la 1-a-1); el hub comparte una captura, así deja de mandar mi voz.
    if (live) B(st.muted ? 'micOff' : 'mic', st.muted ? t('call_muted', 'Silenciado') : t('call_mute', 'Silenciar'), 'gc-add gc-k-mute', function() { var g = _gcall(); if (g) g.mute(!st.muted); }, st.muted ? 'nc-on' : '');
    // #130 (dueño 31-10): AGREGAR un contacto a la llamada de grupo en curso (selector de contactos → gcall.addMember).
    if (live) B('addp', t('call_add', 'Agregar'), 'gc-add gc-k-addp', function() {
      var gcall = _gcall(); if (!gcall) return;
      var cur = gcall.state ? gcall.state() : null;
      var ex = ((cur && cur.members) || []).concat([_me()]);
      trasDesbloquear(function() { _pickContact({ title: t('call_add_pick', 'Agregar a la llamada'), exclude: ex, onPick: function(nx) {
        gcall.addMember(nx).catch(function(err) { callToast((err && err.message) || 'Error', 3500); });
      } }); });
    });
    // #138 (dueño 31-10): CÁMARA on/off (sin re-llamar: activar la cámara pasa la llamada a vídeo) y GIRAR (delante/detrás).
    if (live) B(st.cameraOn ? 'cam' : 'camOff', st.cameraOn ? t('call_camera_off', 'Cámara no') : t('call_camera', 'Cámara'), 'gc-add gc-k-cam', function() { var g = _gcall(); if (g) g.camera(!st.cameraOn); });
    if (live && st.cameraOn) B('flip', t('call_flip', 'Girar'), 'gc-add gc-k-flip', function() { var g = _gcall(); if (g && g.flip) g.flip(); });
    // Dueño 13-11, compartir pantalla parte 2: en la llamada de grupo (aviso antes, como la 1-a-1; si ya comparto, «Detener»)
    if (live && gcall && typeof gcall.shareScreen === 'function') B('screen', st.screen ? t('call_screen_stop', 'Detener') : t('call_screen', 'Pantalla'), (st.screen ? 'gc-red' : 'gc-add') + ' gc-k-screen', function() {
      var g = _gcall(); if (!g) return;
      if (st.screen) { g.shareScreen(false); return; }
      _gScreenAsk(el, function() {
        g.shareScreen(true).then(function(ok) { if (!ok) callToast(t('call_screen_no', 'No se compartió la pantalla'), 2500); })
          .catch(function(err) { callToast((err && err.message) || t('call_screen_no', 'No se compartió la pantalla'), 3500); });
      });
    }, st.screen ? 'nc-red' : '');
    // #dueño 31-10: ALTAVOZ/AURICULAR (como la 1-a-1); en grupo arranca en altavoz (manos libres).
    if (live) B(_gcSpeaker ? 'speaker' : 'ear', _gcSpeaker ? t('call_speaker', 'Altavoz') : t('call_earpiece', 'Auricular'), 'gc-add gc-k-spk', function() { _gcSpeaker = !_gcSpeaker; _gAudioMode(true); _render(st); }, _gcSpeaker ? 'nc-on' : '');
    if (st.state === 'active' && (st.held || callCount() > 1) && gcall) bt.appendChild(holdButton(gcall, st)); // #222: en espera / reanudar
    B('phone', t('call_hangup', 'Colgar'), 'gc-red', function() { if (_gcall()) _gcall().hangup(); }, 'nc-red call-hangup');
    // #224: con la pantalla como la 1-a-1, los botones en el mismo orden que en la 1-a-1 (Girar, Pantalla, Cámara, Silenciar, Altavoz,
    // En espera, Agregar, Colgar): al «Agregar», la barra no cambia
    if (stageWanted(st, me)) ['gc-k-flip', 'gc-k-screen', 'gc-k-cam', 'gc-k-mute', 'gc-k-spk', 'call-hold', 'gc-k-addp', 'call-hangup'].forEach(function(k) { var b = bt.querySelector('.' + k); if (b) bt.appendChild(b); });
    bt.className = 'gc-buttons nc-row' + (bt.children.length >= 6 ? ' nc-many' : '');
    fitCallLabels(bt);
  }
  _gScreenBar(el, st);
  // #224: videollamada de 2 o 3 personas → como la 1-a-1 (mitades, la mía pequeña); con más, la rejilla de siempre. Las imágenes
  // pasan de un sitio a otro sin recrearse (primero se colocan en el nuevo y luego se quita el viejo)
  var stg = stageWanted(st, me);
  el.classList.toggle('gc-stagemode', stg);
  if (stg) { renderStage(el, st, gcall, { me: me, name: _memberName }); var gv = el.querySelector('.gc-video'); if (gv) { gv.innerHTML = ''; gv.style.display = 'none'; } }
  else { _renderVideo(st); clearStage(el); } // #138: rejilla de vídeo (reconciliada, sin recrear los <canvas>/<video> → sin parpadeo)
  dropHandedOffScreen(); // #224: la pantalla de la 1-a-1 que pasó a grupo se quita cuando ésta ya tiene sus imágenes
}

// Dueño 13-11, compartir pantalla parte 2: barra roja arriba mientras comparto (tocarla detiene) y aviso antes de empezar
function _gScreenBar(el, st) {
  var bar = el.querySelector('.gc-scrbar');
  if (!st || !st.screen || st.state !== 'active') { if (bar) bar.remove(); return; }
  if (bar) return;
  bar = document.createElement('div');
  bar.className = 'gc-scrbar';
  bar.style.cssText = 'position:absolute;top:0;left:0;right:0;z-index:5;padding:calc(8px + env(safe-area-inset-top,0px)) 12px 8px;background:#dc2626;color:#fff;font-size:14px;font-weight:600;text-align:center;cursor:pointer;';
  bar.textContent = t('call_screen_on', 'Compartiendo tu pantalla · Detener');
  bar.addEventListener('click', function(e) { e.stopPropagation(); var g = _gcall(); if (g && g.shareScreen) g.shareScreen(false); });
  el.appendChild(bar);
}
function _gScreenAsk(el, onYes) {
  if (document.getElementById('nexo-gscr-ask')) return;
  var ov = document.createElement('div');
  ov.id = 'nexo-gscr-ask';
  // B-EST (26-11): el aviso común (.nx-ask, nexo_theme.css), el mismo que en la llamada de dos; dentro de la pantalla de llamada
  ov.className = 'nx-ask';
  ov.style.cssText = 'position:absolute;z-index:6;';
  var box = document.createElement('div');
  box.className = 'nx-ask-card';
  var txt = document.createElement('div'); txt.className = 'nx-ask-text'; txt.textContent = t('call_screen_ask', 'Se verá TODO lo que haya en tu pantalla, también las notificaciones que lleguen. Android te pedirá permiso.');
  var row = document.createElement('div'); row.className = 'nx-ask-actions';
  var no = document.createElement('button'); no.className = 'gc-ask-no nx-btn'; no.textContent = t('cancel', 'Cancelar');
  var yes = document.createElement('button'); yes.className = 'gc-ask-yes nx-btn nx-btn-primary'; yes.textContent = t('call_screen_go', 'Compartir');
  row.appendChild(no); row.appendChild(yes); box.appendChild(txt); box.appendChild(row); ov.appendChild(box);
  ov.addEventListener('click', function(e) { e.stopPropagation(); if (e.target === ov) ov.remove(); });
  no.addEventListener('click', function(e) { e.stopPropagation(); ov.remove(); });
  yes.addEventListener('click', function(e) { e.stopPropagation(); ov.remove(); onYes(); });
  el.appendChild(ov);
}

// #138: coloca/actualiza las baldosas de vídeo SIN recrearlas (si se recrearan en cada evento, la imagen parpadearía).
// Mi vista propia (si mi cámara está encendida) + la imagen de cada tramo que esté mandando vídeo. Vacía = rejilla oculta.
function _renderVideo(st) {
  var grid = document.querySelector('#nexo-gcall-screen .gc-video');
  var gcall = _gcall();
  if (!grid) return;
  if (!gcall || !st || st.state !== 'active') { grid.innerHTML = ''; grid.style.display = 'none'; return; }
  var me = _me(), want = [], seen = {};
  if (st.cameraOn && gcall.localVideoEl) { var lv = gcall.localVideoEl(); if (lv) want.push({ key: me, el: lv, label: t('chat_you', 'Tú'), mirror: true }); }
  (st.legs || []).forEach(function(l) {
    if (!l || l.state !== 'active') return;
    var nx = _normId(l.nx);
    var ce = gcall.remoteVideoEl ? gcall.remoteVideoEl(nx) : null;
    // compartir pantalla (parte 2): la pantalla de un participante se ve grande, ENTERA (sin recortar) y con su nombre
    if (ce) want.push({ key: nx, el: ce, label: l.peerScreen ? t('call_screen_of', 'Pantalla de') + ' ' + _memberName(nx) : _memberName(nx), mirror: false, screen: !!l.peerScreen });
  });
  want.forEach(function(w) {
    seen[w.key] = 1;
    var tile = grid.querySelector('.gc-tile[data-nx="' + w.key + '"]');
    if (!tile) {
      tile = document.createElement('div'); tile.className = 'gc-tile'; tile.setAttribute('data-nx', w.key);
      tile.style.cssText = 'position:relative;width:150px;height:112px;border-radius:12px;overflow:hidden;background:#000;';
      var lab = document.createElement('span'); lab.className = 'gc-tile-lab';
      lab.style.cssText = 'position:absolute;left:6px;bottom:4px;font-size:11px;background:rgba(0,0,0,0.55);padding:1px 7px;border-radius:8px;';
      tile.appendChild(lab); grid.appendChild(tile);
    }
    var fit = 'width:100%;height:100%;object-fit:' + (w.screen ? 'contain' : 'cover') + ';' + (w.mirror ? 'transform:scaleX(-1);' : '');
    if (w.el.parentNode !== tile) tile.insertBefore(w.el, tile.firstChild);
    if (w.el.style.cssText !== fit) w.el.style.cssText = fit;
    tile.style.width = w.screen ? '100%' : '150px'; tile.style.height = w.screen ? '55vh' : '112px';
    tile.classList.toggle('gc-tile-screen', !!w.screen);
    var lb = tile.querySelector('.gc-tile-lab'); if (lb) lb.textContent = w.label;
  });
  Array.prototype.slice.call(grid.querySelectorAll('.gc-tile')).forEach(function(tl) { if (!seen[tl.getAttribute('data-nx')]) tl.remove(); });
  grid.style.display = want.length ? 'flex' : 'none';
}

// #dueño 31-10: el chat de grupo tiene los MISMOS botones que un chat de contacto: llamar y VIDEOLLAMAR (mismos iconos y
// estilo que calls_ui.js). El de vídeo arranca la videollamada de grupo (cámara encendida desde el inicio, como la 1-a-1).
var _GBTN_STYLE = 'width:38px;height:38px;border-radius:50%;background:rgba(255,255,255,0.1);color:#fff;border:none;font-size:18px;cursor:pointer;flex-shrink:0;margin-left:6px;display:none;';
function _startGroupCall(video) {
  var gcall = _gcall(), gs = _groups(), cid = _getCurrentContactId();
  if (!gcall || !gs || !cid) return;
  // #222 (dueño 15-11: «tampoco se puede habilitar llamadas del grupo si ya hay dos llamadas corriendo, al igual que si estás en una
  // llamada de grupo»)
  if (gcall.gc) { callToast(t('grp_call_busy', 'Ya hay una llamada en curso'), 3000); return; }
  if (callCount() >= 2) { callToast(t('call_max_two', 'Ya tienes dos llamadas a la vez. Cuelga una para llamar a alguien más'), 3500); return; }
  var g = gs.get(cid);
  if (!g || !g.members) return;
  gcall.start(g.members, !!video, cid).catch(function(err) { callToast((err && err.message) || 'Error', 3500); });
}
function _installGroupButton() {
  var header = document.getElementById('chat-header');
  if (!header || document.getElementById('nexo-gcall-btn')) return;
  // #dueño 05-11: mismo contenedor derecho que la 1-a-1 (calls_ui) para que el nombre quede centrado también en grupos.
  var actions = document.getElementById('chat-head-actions');
  if (!actions) { actions = document.createElement('div'); actions.id = 'chat-head-actions'; header.appendChild(actions); }
  var b = document.createElement('button');
  b.id = 'nexo-gcall-btn';
  b.title = t('grp_call_group_btn', 'Llamar al grupo');
  b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/></svg>';
  b.style.cssText = _GBTN_STYLE;
  b.addEventListener('click', function(e) { e.stopPropagation(); _startGroupCall(false); });
  actions.appendChild(b);
  // Videollamada de grupo (mismo botón que la 1-a-1): la cámara arranca encendida
  var v = document.createElement('button');
  v.id = 'nexo-gvideo-btn';
  v.title = t('call_btn_video_title', 'Videollamada');
  v.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="12" height="10" rx="2"/><path d="M15 11l6-3v8l-6-3z"/></svg>';
  v.style.cssText = _GBTN_STYLE;
  v.addEventListener('click', function(e) { e.stopPropagation(); _startGroupCall(true); });
  actions.appendChild(v);
}

function _refreshGroupButton() {
  var cid = _getCurrentContactId(), gs = _groups();
  var show = cid && gs && typeof gs.isGroup === 'function' && gs.isGroup(cid) ? '' : 'none';
  var g = _gcall(), off = !!(g && g.gc) || callCount() >= 2; // #222: apagados con dos llamadas o ya en una de grupo
  ['nexo-gcall-btn', 'nexo-gvideo-btn'].forEach(function(id) { var b = document.getElementById(id); if (!b) return; b.style.display = show; b.style.opacity = off ? '0.35' : ''; b.setAttribute('aria-disabled', off ? 'true' : 'false'); });
}

function _plugin() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
// F-29: si a la vez suena una 1-a-1, solo se quita el aviso de la de grupo (el de quien la hizo sonar)
var _avisoDe = '';
function _suena1a1() { var b = _bi(); return [b && b.calls, b && b.calls2].some(function(c) { return c && c.call && c.call.state === 'ringing'; }); }
function _clearCallNotif() {
  var pl = _plugin(), otra = _suena1a1(), nx = _avisoDe; _avisoDe = '';
  if (!pl || typeof pl.clearCall !== 'function' || (otra && !nx)) return;
  pl.clearCall(otra ? { chatId: nx } : {}).catch(function() {});
}

// #dueño 31-10: una llamada de grupo entrante con la app en segundo plano/pantalla apagada tiene que SONAR y salir a
// pantalla completa (contestar/rechazar), igual que la 1-a-1. Antes la pantalla de grupo solo aparecía con la app abierta.
// Con la app oculta, se posta el aviso nativo de LLAMADA (CallStyle, full-screen intent que enciende la pantalla).
function _notifyGroupIncoming(ring) {
  if (typeof document === 'undefined' || document.visibilityState !== 'hidden') return;
  var pl = _plugin(), gc = _gcall(), st = gc && gc.state ? gc.state() : null;
  if (!pl || !st || st.state !== 'ringing' || typeof pl.notifyCall !== 'function') return;
  var host = (ring && ring.from) || st.host || '';
  pl.notifyCall({ chatId: host, name: _memberName(host), video: !!st.video, offerId: (ring && ring.gid) || st.gid || '' }).catch(function() {});
}

// «Contestar»/«Rechazar» tocados en el aviso nativo (pantalla de bloqueo): solo si hay una llamada de GRUPO sonando.
function _applyGroupCallAction(r) {
  var gc = _gcall(); var st = gc && gc.state ? gc.state() : null;
  if (!st || st.state !== 'ringing') return;
  // F-29: lo tocado puede ser de una 1-a-1 que suena a la vez (o que aún no llegó a la app): a la de grupo, solo lo suyo
  var nx = _normId(r && (r.answer || r.declined)), of = (r && (r.answerOffer || r.declinedOffer)) || '', b = _bi();
  if (nx && of !== st.gid && nx !== _avisoDe && nx !== _normId(st.host)) return;
  if (of && [b && b.calls, b && b.calls2].some(function(c) { return c && c.call && c.call.offerMid === of; })) return;
  if (r && (r.answer || r.answerOffer)) { try { gc.accept(); } catch (e) {} }
  else if (r && (r.declined || r.declinedOffer)) { try { gc.reject(); } catch (e) {} }
}

var _lastGKey = '';
function _onCountChange() { // #222: los botones de llamar al grupo dependen de cuántas llamadas hay
  var g = _gcall(), k = callCount() + '|' + !!(g && g.gc);
  if (k === _lastGKey) return; _lastGKey = k;
  _refreshGroupButton();
}

export function installGroupCallUi() {
  _installGroupButton();
  // 3155: la llamada de grupo minimizada (barra arriba, call_bar.js)
  registerCallBar('g', {
    el: function() { return document.getElementById('nexo-gcall-screen'); },
    can: function() { var g = _gcall(), s = g && g.state ? g.state() : null; return !!(s && (s.state === 'active' || s.state === 'calling')); },
    info: function() {
      var g = _gcall(), s = g && g.state ? g.state() : null, me = _me(); if (!s) return null;
      var others = (s.members || []).map(_normId).filter(function(nx) { return nx && nx !== me; }).map(_memberName);
      return { name: others.join(' · ') || t('grp_call_title', 'Llamada de grupo'), since: s.since || 0, muted: !!s.muted, live: s.state === 'active' || !!s.adopt };
    },
    mute: function(on) { var g = _gcall(); if (g) g.mute(on); },
    hangup: function() { var g = _gcall(); if (g) g.hangup(); }
  });
  window.addEventListener('nexo:gcall', function(e) {
    var st = e && e.detail;
    if (st) _removeEnded(); // una llamada nueva/en curso quita la pantalla de «Volver a llamar» si quedaba
    if (!st || st.state === 'active') _clearCallNotif(); // contestada/terminada: fuera el aviso de llamada entrante
    _render(st);
    _onCountChange();
  });
  window.addEventListener('nexo:call', _onCountChange);
  window.addEventListener('nexo:call2', _onCountChange);
  window.addEventListener('nexo:gcallRing', function(e) { _removeEnded(); var gc = _gcall(), s0 = gc && gc.state ? gc.state() : null; _avisoDe = _normId((e && e.detail && e.detail.from) || (s0 && s0.host)); _render(gc && gc.state ? gc.state() : null); _notifyGroupIncoming(e && e.detail); });
  // #130 (dueño 31-10): si se cortó por quedarse sin nadie (empty) y sabemos el chat del grupo, 5 s de «Volver a llamar» y
  // volver a ese chat (como la 1-a-1). Cualquier otro final (colgar, rechazar, no contesta) cierra la pantalla sin más.
  window.addEventListener('nexo:gcallEnded', function(e) {
    _clearCallNotif();
    var d = e && e.detail;
    _onCountChange();
    if (d && d.host) closeCallReply(_normId(d.host));
    if (d && d.why === 'empty' && _normId(d.chatId)) { _showEnded(d); return; }
    _remove();
    // #dueño 31-10: no contesté una llamada de grupo (perdida) → aviso «Llamada de grupo perdida». En segundo plano, como
    // aviso del teléfono; a la vista, como toast.
    if (d && d.why === 'missed') {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        var pl = _plugin();
        if (pl && typeof pl.notifyMessage === 'function') pl.notifyMessage({ chatId: _normId(d.host) || 'nexo_gcall', name: _memberName(d.host), msgId: 'gmiss_' + (d.gid || ''), text: t('grp_call_missed', 'Llamada de grupo perdida'), count: 1 }).catch(function() {});
      } else callToast(t('grp_call_missed', 'Llamada de grupo perdida'), 3500);
    }
  });
  window.addEventListener('nexo:ble:openChat', function() { setTimeout(_refreshGroupButton, 0); });
  // #dueño: contestar/rechazar la llamada de grupo desde el aviso nativo (también para grupos, como la 1-a-1)
  try { var pl = _plugin(); if (pl && typeof pl.addListener === 'function') pl.addListener('onCallAction', function(r) { setTimeout(function() { _applyGroupCallAction(r); }, 300); }); } catch (e) {}
}
