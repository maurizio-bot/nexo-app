/**
 * gcall_stage.js (#224, dueño 16-11: «cuando hago una videollamada con otro contacto y luego agrego un contacto a la videollamada, no
 * debería quitarse toda la parte de video»). La videollamada de GRUPO de 2 o 3 personas se ve como la 1-a-1:
 *  - con uno: su imagen a toda la pantalla y la mía pequeña flotando (arriba a la derecha);
 *  - con dos: la pantalla partida en dos mitades (arriba el que ya estaba —el de la 1-a-1—, abajo el otro) y la mía pequeña;
 *  - el que todavía suena: en su mitad, su círculo, su nombre, «Llamando…» y «Cancelar» (deja de sonarle; la llamada sigue);
 *  - dos toques (≤ 300 ms, en la misma persona): esa persona a toda la pantalla y la otra pequeña flotando; dos toques otra vez,
 *    mitades. Un toque solo muestra / oculta los botones (se espera a ver si hay un segundo toque: nunca hace las dos cosas).
 *  - (dueño 01-12, opción A) con tres: la pantalla en CUATRO cuadros iguales y uno soy yo (sin miniatura); con cuatro (el tope de
 *    5): los cuatro en cuadros y yo pequeña. Mismos toques: dos toques = esa persona a toda la pantalla y los demás pequeños en
 *    columna a la izquierda; dos toques otra vez = cuadros. PORQUÉ: «media pantalla arriba y dos abajo se ve raro»; y los toques
 *    iguales con 2, 3 o 4 para que «colgar» siempre salga con un toque en cualquier parte (también en mi cuadro).
 * Las imágenes son los MISMOS elementos de la llamada (no se recrean: sin parpadeo ni corte); groupcall_ui.js pone los botones.
 */
import { t } from './i18n.js';
import { personAvatar } from './person_avatar.js';
import { callButton, mirrorPeerPref } from './calls_ui.js';

var DBL_MS = 300;
var _st = { gid: '', focus: '', tap: null, single: null };

function _norm(x) { return String(x || '').toLowerCase().trim(); }
function _fmt(s) { return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2); }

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

// F-10: qué se dice de una persona de la llamada, igual en la lista (groupcall_ui.js) y en su baldosa: si no se le oye, por qué
export function legTexto(l, nx, nameOf) {
  if (l && l.oldvia && l.state !== 'active') return t('grp_leg_oldbridge', 'Sin conexión segura: que actualice Nexbeat') + ' ' + nameOf(_norm(l.oldvia)); // 08:42: el puente es versión vieja
  if (l && l.nomark) return t('grp_leg_nomark', 'Sin marca: que actualice Nexbeat'); // CAMBIOS 07:10: tengo su llave y su voz llega sin su marca
  if (l && l.state === 'relay' && l.via) return t('grp_leg_via', 'A través de') + ' ' + nameOf(_norm(l.via)) + (l.unv ? ' · ' + t('grp_leg_unverified', 'sin verificar') : ''); // cola 13-12: puente (etapa 2: sin marca verificable)
  if (l && l.state === 'noroute') return t('grp_leg_noroute', 'Sin conexión con') + ' ' + nameOf(nx); // puente v2: lo oyen otros, pero nadie puede pasármelo
  return _legLabel(l && l.state === 'active' && l.peerHeld ? 'held' : l && l.state, l && l.reconnecting);
}
// En la baldosa, sin contestar aún: «Llamando…»; lo demás, su motivo
function _espera(l, nx, nameOf) {
  return !l.oldvia && !l.nomark && (!l.state || /^(new|inviting|offering|waiting)$/.test(l.state)) ? t('call_calling', 'Llamando…') : legTexto(l, nx, nameOf);
}

// Los demás (sin mí), el de la 1-a-1 primero
function _others(st, me) {
  var list = (st.members || []).map(_norm).filter(function(nx) { return nx && nx !== me; });
  var a = _norm(st.adopt);
  if (a && list.indexOf(a) > 0) { list.splice(list.indexOf(a), 1); list.unshift(a); }
  return list;
}

// ¿Esta llamada de grupo se ve así? Videollamada en curso (o recién heredada de la 1-a-1) con 1 o 2 personas más
export function stageWanted(st, me) {
  if (!st || !st.video) return false;
  if (!(st.state === 'active' || (st.state === 'calling' && st.adopt))) return false;
  var n = _others(st, _norm(me)).length;
  return n >= 1 && n <= 4;
}

export function stageCss() { _css(); }
function _css() {
  if (document.getElementById('nexo-gcs-style')) return;
  var s = document.createElement('style');
  s.id = 'nexo-gcs-style';
  s.textContent = [
    '#nexo-gcall-screen.gc-stagemode>.gc-pill,#nexo-gcall-screen.gc-stagemode>.gc-title,#nexo-gcall-screen.gc-stagemode>.gc-status,#nexo-gcall-screen.gc-stagemode>.gc-video,#nexo-gcall-screen.gc-stagemode>.gc-members{display:none !important}',
    '#nexo-gcall-screen.gc-stagemode>.gc-buttons.nc-row{position:absolute;left:8px;right:8px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:7;width:auto !important;margin:0 auto !important;transition:opacity .3s,transform .3s}',
    '#nexo-gcall-screen.gc-stagemode .gc-scrbar{z-index:9 !important}#nexo-gcall-screen.gc-stagemode #nexo-gscr-ask{z-index:10 !important}',
    '#nexo-gcall-screen.gcs-hide>.gc-buttons.nc-row,#nexo-gcall-screen.gcs-hide .gcs-top{opacity:0;pointer-events:none}',
    '#nexo-gcall-screen.gcs-hide>.gc-buttons.nc-row{transform:translateY(40%)}',
    '.gcs-stage{position:absolute;inset:0;z-index:1;background:#000;overflow:hidden;user-select:none;-webkit-user-select:none}',
    '.gcs-top{position:absolute;top:0;left:0;right:0;z-index:6;padding:calc(12px + env(safe-area-inset-top,0px)) 16px 30px;display:flex;flex-direction:column;align-items:center;gap:5px;background:linear-gradient(rgba(0,0,0,.6),transparent);pointer-events:none;transition:opacity .3s}',
    '.gcs-pill{display:inline-flex;align-items:center;gap:6px;padding:4px 11px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.08);font-size:11.5px;opacity:.85}',
    '.gcs-names{font-size:16px;font-weight:700;text-align:center;max-width:90%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;text-shadow:0 1px 8px rgba(0,0,0,.6)}',
    '.gcs-time{font-size:13px;opacity:.85;font-variant-numeric:tabular-nums;text-shadow:0 1px 8px rgba(0,0,0,.6)}',
    '.gcs-tile{position:absolute;overflow:hidden;background:#0b0c18;transition:top .22s,left .22s,width .22s,height .22s,border-radius .22s}',
    '.gcs-tile.gcs-full{top:0;left:0;width:100%;height:100%;z-index:1}',
    '.gcs-tile.gcs-up{top:0;left:0;width:100%;height:50%;z-index:1}',
    '.gcs-tile.gcs-down{top:50%;left:0;width:100%;height:50%;z-index:1;box-shadow:0 -1px 0 2px rgba(255,255,255,.16)}',
    '.gcs-tile.gcs-q0{top:0;left:0;width:50%;height:50%;z-index:1}.gcs-tile.gcs-q1{top:0;left:50%;width:50%;height:50%;z-index:1}',
    '.gcs-tile.gcs-q2{top:50%;left:0;width:50%;height:50%;z-index:1}.gcs-tile.gcs-q3{top:50%;left:50%;width:50%;height:50%;z-index:1}',
    '.gcs-tile.gcs-q0,.gcs-tile.gcs-q1,.gcs-tile.gcs-q2,.gcs-tile.gcs-q3{box-shadow:0 0 0 1px rgba(255,255,255,.16)}',
    '.gcs-tile.gcs-q0>.gcs-ph,.gcs-tile.gcs-q1>.gcs-ph{padding-top:96px}.gcs-tile.gcs-q2>.gcs-ph,.gcs-tile.gcs-q3>.gcs-ph{padding-bottom:128px}',
    '.gcs-tile[class*=gcs-q]>.gcs-ph{gap:5px}.gcs-tile[class*=gcs-q] .gcs-pname{font-size:15px}',
    '.gcs-tile[class*=gcs-q] .gcs-avw,.gcs-tile[class*=gcs-q] .gcs-avw .nx-person-av{width:60px !important;height:60px !important;min-width:60px !important;font-size:22px !important}',
    '.gcs-tile.gcs-q2 .gcs-lab,.gcs-tile.gcs-q3 .gcs-lab{top:10px;bottom:auto}',
    // con tres: mi imagen es el cuarto cuadro (abajo a la derecha); con la cámara apagada, el cuadro queda con «Tú»
    '.gcs-n3:not(.gcs-focus) .gcs-self{top:50%;left:50%;right:auto;width:50%;height:50%;border-radius:0;border:none;box-shadow:0 0 0 1px rgba(255,255,255,.16);z-index:1}',
    '.gcs-n3:not(.gcs-focus) .gcs-self.gcs-off{display:block}.gcs-self.gcs-off>video{display:none}.gcs-self>.gcs-melab{display:none}',
    '.gcs-n3:not(.gcs-focus) .gcs-self>.gcs-melab{display:block;position:absolute;left:10px;top:10px;z-index:2;font-size:12px;background:rgba(0,0,0,.55);padding:2px 8px;border-radius:8px}',
    '.gcs-tile.gcs-mini{top:84px;left:14px;width:104px;height:148px;z-index:4;border-radius:16px;border:2px solid rgba(255,255,255,.75);box-shadow:0 8px 26px rgba(0,0,0,.5)}',
    '.gcs-tile>.gcs-v{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block;background:#000}',
    '.gcs-tile.gcs-screen>.gcs-v{object-fit:contain}',
    '.gcs-ph{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:8px;background:var(--nx-bg);text-align:center;padding:0 12px}',
    '.gcs-tile.gcs-novideo>.gcs-ph,.gcs-tile.gcs-wait>.gcs-ph{display:flex}',
    // lo de cada mitad, entre la cabecera de arriba y la fila de botones de abajo (que quedan encima)
    '.gcs-tile.gcs-full>.gcs-ph{padding:110px 12px 150px}.gcs-tile.gcs-up>.gcs-ph{padding-top:96px}.gcs-tile.gcs-down>.gcs-ph{padding-bottom:128px;justify-content:center}',
    '.gcs-tile.gcs-down>.gcs-ph .gcs-avw,.gcs-tile.gcs-down>.gcs-ph .gcs-avw .nx-person-av{width:72px !important;height:72px !important;min-width:72px !important;font-size:26px !important}',
    '.gcs-tile.gcs-down>.gcs-ph{gap:5px}',
    '.gcs-avw{position:relative;width:88px;height:88px}',
    '.gcs-avw .nx-person-av{position:relative;z-index:1;width:88px !important;height:88px !important;min-width:88px !important;font-size:32px !important;border-radius:50%}',
    '.gcs-ring{position:absolute;inset:0;border-radius:50%;border:2px solid rgba(0,200,255,.6);opacity:0}',
    '.gcs-wait .gcs-ring{animation:gcsPulse 2.4s ease-out infinite}.gcs-wait .gcs-ring.r2{animation-delay:1.2s;border-color:rgba(168,85,247,.6)}',
    '@keyframes gcsPulse{0%{transform:scale(1);opacity:.9}100%{transform:scale(1.7);opacity:0}}',
    '.gcs-pname{font-size:18px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.gcs-pst{font-size:13px;opacity:.8}',
    '#nexo-gcall-screen .gcs-ph .nc-btn.gcs-cancel{flex:none;width:76px;margin-top:6px}',
    '#nexo-gcall-screen .nc-btn.gcs-cancel .nc-ic svg{transform:rotate(135deg)}',
    '.gcs-lab{position:absolute;left:10px;bottom:8px;z-index:2;font-size:12px;background:rgba(0,0,0,.55);padding:2px 8px;border-radius:8px;max-width:70%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.gcs-n1 .gcs-lab,.gcs-tile.gcs-wait .gcs-lab,.gcs-tile.gcs-novideo .gcs-lab{display:none}',
    '.gcs-n1 .gcs-tile.gcs-screen:not(.gcs-novideo):not(.gcs-wait) .gcs-lab{display:block}',
    '.gcs-tile.gcs-down .gcs-lab{top:10px;bottom:auto}.gcs-tile.gcs-full .gcs-lab{bottom:150px}', // (no debajo de los botones)
    '.gcs-tile.gcs-mini .gcs-avw,.gcs-tile.gcs-mini .gcs-avw .nx-person-av{width:48px !important;height:48px !important;min-width:48px !important;font-size:18px !important}',
    '.gcs-tile.gcs-mini .gcs-pname{font-size:12px}.gcs-tile.gcs-mini .gcs-pst,.gcs-tile.gcs-mini .gcs-cancel,.gcs-tile.gcs-mini .gcs-lab{display:none !important}',
    '.gcs-self{position:absolute;z-index:5;top:84px;right:14px;width:104px;height:148px;border-radius:16px;overflow:hidden;border:2px solid rgba(255,255,255,.75);box-shadow:0 8px 26px rgba(0,0,0,.5);background:#1a1b2e}',
    '.gcs-n2:not(.gcs-focus) .gcs-self{width:92px;height:130px}',
    '.gcs-self.gcs-off{display:none}',
    '.gcs-self>video{width:100%;height:100%;object-fit:cover;display:block}',
    // 3155: flecha para minimizar (barra arriba, call_bar.js), también con el gesto «atrás»
    '#nexo-gcall-screen .gc-min{position:absolute;top:calc(12px + env(safe-area-inset-top,0px));left:12px;z-index:8;width:40px;height:40px;border-radius:50%;border:none;padding:0;display:none;align-items:center;justify-content:center;color:#fff;background:rgba(255,255,255,.1);cursor:pointer}',
    '#nexo-gcall-screen.gc-canmin .gc-min{display:flex}#nexo-gcall-screen.gcs-hide .gc-min{opacity:0;pointer-events:none}html.nc-split #nexo-gcall-screen .gc-min{display:none !important}',
    // 3155 (dueño 16-11: «minimizada salen todos los botones apretados»): en la ventanita (miniatura del sistema o ventana ≤ 300 de
    // ancho) solo las imágenes de los demás: sin botones, cabecera, mi imagen, nombres ni «Cancelar»
    'html.nx-pip #nexo-gcall-screen>.gc-buttons,html.nx-pip #nexo-gcall-screen .gcs-top,html.nx-pip #nexo-gcall-screen .gcs-self,html.nx-pip #nexo-gcall-screen .gcs-lab,html.nx-pip #nexo-gcall-screen .gcs-cancel,html.nx-pip #nexo-gcall-screen .gcs-pst,html.nx-pip #nexo-gcall-screen .gc-min,html.nx-pip #nexo-gcall-screen .gc-pill,html.nx-pip #nexo-gcall-screen .gc-scrbar{display:none !important}',
    'html.nx-pip #nexo-gcall-screen .gcs-tile>.gcs-ph{padding:4px !important}',
    '@media (max-width:300px){#nexo-gcall-screen>.gc-buttons,#nexo-gcall-screen .gcs-top,#nexo-gcall-screen .gcs-self,#nexo-gcall-screen .gcs-lab,#nexo-gcall-screen .gcs-cancel,#nexo-gcall-screen .gcs-pst,#nexo-gcall-screen .gc-min,#nexo-gcall-screen .gc-pill,#nexo-gcall-screen .gc-scrbar{display:none !important}#nexo-gcall-screen .gcs-tile>.gcs-ph{padding:4px !important}}',
    'html.nx-pip .gcs-avw,html.nx-pip .gcs-avw .nx-person-av{width:44px !important;height:44px !important;min-width:44px !important;font-size:16px !important}'
  ].join('\n');
  document.head.appendChild(s);
}

function _tileOf(stage, nx) { return stage.querySelector('.gcs-tile[data-nx="' + nx + '"]'); }

function _makeTile(stage, nx, name) {
  var tl = document.createElement('div');
  tl.className = 'gcs-tile'; tl.setAttribute('data-nx', nx);
  var ph = document.createElement('div'); ph.className = 'gcs-ph';
  var avw = document.createElement('div'); avw.className = 'gcs-avw';
  avw.innerHTML = '<div class="gcs-ring"></div><div class="gcs-ring r2"></div>';
  avw.appendChild(personAvatar(nx, name));
  var pn = document.createElement('div'); pn.className = 'gcs-pname'; pn.textContent = name;
  var ps = document.createElement('div'); ps.className = 'gcs-pst';
  ph.appendChild(avw); ph.appendChild(pn); ph.appendChild(ps);
  var lab = document.createElement('span'); lab.className = 'gcs-lab'; lab.textContent = name;
  tl.appendChild(ph); tl.appendChild(lab);
  stage.insertBefore(tl, stage.querySelector('.gcs-self'));
  return tl;
}

// Un toque: botones sí / no; dos toques en la misma persona: a toda la pantalla ↔ mitades o cuadros (con dos o más personas).
// Mi imagen: un toque también muestra / oculta los botones (con tres es un cuadro grande); dos toques en ella no amplían nada.
function _onTap(el, stage, e) {
  if (e.target && e.target.closest && e.target.closest('.nc-btn')) return;
  var tile = e.target && e.target.closest ? e.target.closest('.gcs-tile') : null;
  var nx = tile ? tile.getAttribute('data-nx') : '', now = Date.now(), last = _st.tap;
  clearTimeout(_st.single); _st.single = null;
  if (tile && last && last.nx === nx && now - last.at <= DBL_MS) {
    _st.tap = null;
    if (stage.querySelectorAll('.gcs-tile').length < 2) return;
    _st.focus = _st.focus === nx ? '' : nx;
    _layout(stage);
    return;
  }
  _st.tap = { nx: nx, at: now };
  _st.single = setTimeout(function() { _st.single = null; _st.tap = null; el.classList.toggle('gcs-hide'); }, DBL_MS);
}

function _layout(stage) {
  var tiles = Array.prototype.slice.call(stage.querySelectorAll('.gcs-tile'));
  var n = tiles.length, two = n === 2;
  if (n < 2 || !_tileOf(stage, _st.focus)) _st.focus = '';
  stage.classList.toggle('gcs-n1', n === 1); stage.classList.toggle('gcs-n2', two);
  stage.classList.toggle('gcs-n3', n === 3); stage.classList.toggle('gcs-n4', n >= 4);
  stage.classList.toggle('gcs-focus', !!_st.focus);
  stage.setAttribute('data-focus', _st.focus);
  var k = 0;
  tiles.forEach(function(tl, i) {
    var nx = tl.getAttribute('data-nx');
    var pos = n === 1 ? 'gcs-full' : _st.focus ? (nx === _st.focus ? 'gcs-full' : 'gcs-mini') : two ? (i === 0 ? 'gcs-up' : 'gcs-down') : 'gcs-q' + Math.min(i, 3);
    ['gcs-full', 'gcs-up', 'gcs-down', 'gcs-mini', 'gcs-q0', 'gcs-q1', 'gcs-q2', 'gcs-q3'].forEach(function(c) { tl.classList.toggle(c, c === pos); });
    // los pequeños, en columna a la izquierda (con dos, uno solo: en su sitio de siempre)
    tl.style.top = pos === 'gcs-mini' ? (84 + 160 * k++) + 'px' : '';
  });
}

// opts: { me, name(nx) }
export function renderStage(el, st, gcall, opts) {
  _css();
  var me = _norm(opts && opts.me), nameOf = (opts && opts.name) || function(nx) { return String(nx || '').toUpperCase(); };
  if (_st.gid !== st.gid) { _st = { gid: st.gid, focus: '', tap: null, single: null }; el.classList.remove('gcs-hide'); }
  var stage = el.querySelector('.gcs-stage');
  if (!stage) {
    stage = document.createElement('div'); stage.className = 'gcs-stage';
    stage.innerHTML = '<div class="gcs-top"><div class="gcs-pill"><span>🔒</span><span class="gcs-e2e"></span></div><div class="gcs-names"></div><div class="gcs-time"></div></div><div class="gcs-self"><span class="gcs-melab"></span></div>';
    stage.addEventListener('click', function(e) { _onTap(el, stage, e); });
    el.insertBefore(stage, el.firstChild);
  }
  var others = _others(st, me), legBy = {};
  (st.legs || []).forEach(function(l) { legBy[_norm(l.nx)] = l; });
  // Arriba: cifrada, con quién y cuánto lleva (desde que empezó la 1-a-1)
  stage.querySelector('.gcs-e2e').textContent = t('call_e2e', 'Cifrada de extremo a extremo');
  stage.querySelector('.gcs-names').textContent = others.map(nameOf).join(' · ');
  var since = st.since || 0;
  stage.querySelector('.gcs-time').textContent = st.held ? t('call_on_hold', 'En espera') : since ? _fmt(Math.max(0, Math.round((Date.now() - since) / 1000))) : '';
  // Una baldosa por persona (las mismas siempre: la imagen no se recrea)
  var keep = {};
  others.forEach(function(nx) {
    keep[nx] = 1;
    var l = legBy[nx] || {}, name = nameOf(nx);
    var tl = _tileOf(stage, nx) || _makeTile(stage, nx, name);
    stage.insertBefore(tl, stage.querySelector('.gcs-self')); // en el orden de la lista (arriba el de la 1-a-1)
    var inCall = l.state === 'active' || nx === _norm(st.adopt);
    var ce = inCall && gcall && gcall.remoteVideoEl ? gcall.remoteVideoEl(nx) : null;
    if (ce && ce.parentNode !== tl) { ce.classList.add('gcs-v'); tl.insertBefore(ce, tl.firstChild); }
    if (ce) {
      ce.style.cssText = '';
      ce.style.transform = !l.peerScreen && l.peerFront !== false && mirrorPeerPref() ? 'scaleX(-1)' : 'none';
    }
    var live = !!ce && !!(gcall && gcall.remoteLive && gcall.remoteLive(nx));
    tl.classList.toggle('gcs-wait', !inCall);
    tl.classList.toggle('gcs-novideo', inCall && !live);
    tl.classList.toggle('gcs-screen', !!l.peerScreen);
    // 3157: compartiendo su pantalla, el letrero lo dice (también con una sola persona, donde si no va oculto)
    tl.querySelector('.gcs-lab').textContent = l.peerScreen ? t('call_screen_of', 'Pantalla de') + ' ' + name : name;
    var ps = tl.querySelector('.gcs-pst');
    ps.textContent = !inCall ? _espera(l, nx, nameOf) : l.nomark ? legTexto(l, nx, nameOf) : l.peerCam === false ? t('call_peer_cam_off', 'Cámara apagada') : l.reconnecting ? t('call_reconnecting', 'Reconectando…') : t('call_waiting_image', 'Esperando imagen…');
    // «Cancelar»: solo quien invitó, mientras le suena
    var cb = tl.querySelector('.gcs-cancel');
    if (!inCall && l.state === 'inviting') {
      if (!cb) {
        cb = callButton('phone', t('cancel', 'Cancelar'), 'gcs-cancel', function() { var g = gcall; if (g && g.cancelInvite) g.cancelInvite(nx); }, 'nc-red');
        tl.querySelector('.gcs-ph').appendChild(cb);
      }
    } else if (cb) cb.remove();
  });
  Array.prototype.slice.call(stage.querySelectorAll('.gcs-tile')).forEach(function(tl) { if (!keep[tl.getAttribute('data-nx')]) tl.remove(); });
  // Mi imagen, pequeña (como en la 1-a-1); oculta con la cámara apagada o compartiendo la pantalla
  var self = stage.querySelector('.gcs-self'), lv = gcall && gcall.localVideoEl ? gcall.localVideoEl() : null;
  if (lv && lv.parentNode !== self) { lv.classList.remove('nc-pip', 'nc-full', 'nc-preview'); lv.style.cssText = ''; self.insertBefore(lv, self.firstChild); }
  var ml = self.querySelector('.gcs-melab'); if (ml) ml.textContent = t('chat_you', 'Tú');
  if (lv) lv.style.transform = st.front !== false ? 'scaleX(-1)' : 'none';
  self.classList.toggle('gcs-off', !lv || !st.cameraOn || !!st.screen);
  _layout(stage);
}

export function clearStage(el) {
  var stage = el && el.querySelector('.gcs-stage');
  if (stage) stage.remove();
  if (el) el.classList.remove('gcs-hide');
  clearTimeout(_st.single); _st.single = null; _st.tap = null;
}
