/**
 * MODO CONCIERTO — lo que se ve (la lógica y las reglas: concierto.js; buscar a una persona: find_ui.js). docs/MODO_CONCIERTO.md.
 *  - El INTERRUPTOR con su descripción y el AVISO AMARILLO (dueño 25-11: «quien no leyó la descripción, lee esto»): en «Nuevo grupo»
 *    (groups_ui.js) y en «Ajustes del grupo» (group_panel.js); la invitación lleva el mismo aviso (aquí y en «Solicitudes para ti»).
 *  - En el chat del grupo, una franja: con el modo, «🎵 Modo concierto · ¿Dónde están todos?»; con una invitación, el aviso con
 *    «Entrar» / «Ahora no».
 *  - «¿Dónde están todos?»: cada integrante en el modo con su ESFERA de color (nada de metros: 🔵 juntos, 🟢 cerca, 🟡 intermedio,
 *    🔴 lejos, ⚪ no se le alcanza; sin búsqueda, solo por Bluetooth: no gasta); tocar a uno lo busca. «Pídeles que te busquen»,
 *    «Pantalla de luz» y «Salir del modo concierto» (sin salir del grupo).
 *  - Al buscado: aviso FIJO y SILENCIOSO «Ana te está buscando» con «Estoy cerca de …», «Te veo en …» y la barra para escribir
 *    (dueño 25-11: nada de «Ya voy» ni «Ya no me busques»). Lo escrito va al chat del grupo.
 *  - 03-12 (dueño: «como cuando estás en una llamada… una barra arriba»): con el modo activo en algún grupo, una BARRA ÁMBAR arriba en
 *    toda la app («🎵 Modo concierto activo · Grupo · quedan 11 h», o quién te busca); tocarla abre el chat del grupo. No sale dentro
 *    del chat de ese grupo (ya tiene su franja), con la barra de una llamada ni en la miniatura del sistema. Y en la lista de chats el
 *    grupo con el modo activo va en ÁMBAR (fila .nx-cc-row) para distinguirlo de los demás.
 *  - 15 min antes de las 12 h: «¿Sigues en modo concierto?»; sin respuesta, se apaga solo a esa persona (concierto.js).
 */
import { ocultoMudo, aLaVista } from './chats_ocultos.js'; // D-11
import { t } from './i18n.js';
import { _normId } from './ble_helpers.js';
import { _getCurrentContactId } from './chat_format.js';
import { _pickAvatar } from './share_contacts.js';
import { haptic } from './haptics.js';
import { ccOn, ccUntil, ccInvite, ccMembersOn, ccAccept, ccDecline, ccStart, ccRenew, ccLeave, ccSoughtBy, ccCallAll, ccColor, ccLeft, CC_COLORS, installConcierto, ccGroups } from './concierto.js';
import { openFind, openLight, findName, scanHold, scanRelease } from './find_ui.js';

function _bi() { return (typeof window !== 'undefined' && window.bleInterface) || null; }
function _gs() { var b = _bi(); return b && b.groups; }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
function _btn(cls, label, fn) { var b = _el('button', 'nx-cc-btn ' + cls, label); b.type = 'button'; b.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); fn(e); }); return b; }
function _toast(s) { try { if (window.NEXO_toast) window.NEXO_toast(s); } catch (e) {} }
function _gname(gid) { var gs = _gs(), g = gs && gs.get(gid); return (g && g.name) || t('grp_default_name', 'Grupo'); }

var _css = false;
function _styles() {
  if (_css || typeof document === 'undefined') return;
  _css = true;
  var s = document.createElement('style');
  s.id = 'nexo-cc-css';
  s.textContent =
    '.nx-cc-note{background:#ffd54a;color:#3a2a00;border-radius:14px;padding:12px 14px;font-size:14px;line-height:1.45;margin:8px 0;font-weight:500}' +
    '.nx-cc-note b{font-weight:700}' +
    '.nx-cc-sw{display:flex;align-items:center;gap:12px;padding:12px 12px;border-radius:var(--nx-radius,14px);background:var(--nx-surface,rgba(255,255,255,0.06));margin:4px 0 8px;cursor:pointer}' +
    '.nx-cc-sw-txt{flex:1;min-width:0}.nx-cc-sw-t{font-size:16px;font-weight:700;color:#fff}.nx-cc-sw-d{font-size:13px;color:var(--nx-muted,#aab);margin-top:3px;line-height:1.4}' +
    '.nx-cc-tog{position:relative;width:48px;height:28px;border-radius:14px;background:rgba(255,255,255,0.18);flex-shrink:0;transition:background .2s}' +
    '.nx-cc-tog::after{content:"";position:absolute;top:3px;left:3px;width:22px;height:22px;border-radius:50%;background:#fff;transition:transform .2s}' +
    '.nx-cc-sw[aria-checked="true"] .nx-cc-tog{background:var(--nx-grad,#00c8ff)}.nx-cc-sw[aria-checked="true"] .nx-cc-tog::after{transform:translateX(20px)}' +
    '#nexo-cc-bar{display:flex;align-items:center;gap:10px;flex-shrink:0;margin:0 12px 4px;padding:8px 12px;min-height:44px;border-radius:14px;background:var(--nx-surface,rgba(255,255,255,0.06));color:#fff;font-size:14px;cursor:pointer}' +
    '#nexo-cc-bar.cc-inv{display:block;background:#ffd54a;color:#3a2a00;cursor:default}' +
    '#nexo-cc-bar .cc-bar-t{flex:1;min-width:0}#nexo-cc-bar .cc-bar-s{font-size:12px;opacity:.7}' +
    '#nexo-cc-bar .cc-bar-go{font-weight:700;color:#7fdcff;white-space:nowrap}' +
    '#nexo-cc-bar .cc-inv-btns{display:flex;gap:8px;margin-top:8px}#nexo-cc-bar .cc-inv-btns button{flex:1;padding:9px;border-radius:12px;border:none;font-size:15px;font-weight:600}' +
    '#nexo-cc-bar .cc-inv-yes{background:#3a2a00;color:#ffd54a}#nexo-cc-bar .cc-inv-no{background:rgba(0,0,0,0.12);color:#3a2a00}' +
    'body:not(.chat-view-active) #nexo-cc-bar,body.vault-visible #nexo-cc-bar{display:none}' +
    '.nx-cc-dot{width:16px;height:16px;border-radius:50%;flex-shrink:0;box-shadow:0 0 10px currentColor}' +
    '#nexo-cc-all,#nexo-cc-ask{position:fixed;inset:0;z-index:2147483639;background:var(--nx-bg,#0b0c1a);color:#fff;display:flex;flex-direction:column;padding:16px;box-sizing:border-box}' +
    '#nexo-cc-ask{inset:auto 0 0 0;background:#16182c;border-radius:20px 20px 0 0;box-shadow:0 -10px 40px rgba(0,0,0,.5);z-index:2147483641}' +
    '.cc-all-head{display:flex;align-items:center;gap:12px;margin-bottom:4px}.cc-all-title{flex:1;font-size:19px;font-weight:700}' +
    '.cc-all-x{width:40px;height:40px;border:none;border-radius:50%;background:rgba(255,255,255,0.10);color:#fff;font-size:18px}' +
    '.cc-all-sub{font-size:13px;color:var(--nx-muted,#aab);margin-bottom:8px}.cc-all-list{flex:1;overflow-y:auto}' +
    '.cc-row{display:flex;align-items:center;gap:12px;width:100%;padding:10px;border:none;border-radius:var(--nx-radius,14px);background:none;color:#fff;text-align:left;font-size:16px}' +
    '.cc-row .nx-pick-name{flex:1}.cc-row-s{font-size:12px;color:var(--nx-muted,#aab)}.cc-row.cc-off{opacity:.5}' +
    '.cc-legend{display:flex;flex-wrap:wrap;gap:10px;font-size:12px;color:var(--nx-muted,#aab);margin:8px 2px}.cc-legend span{display:flex;align-items:center;gap:5px}.cc-legend i{width:10px;height:10px;border-radius:50%;display:inline-block}' +
    '.nx-cc-btn{display:block;width:100%;margin:6px 0;padding:13px;border:none;border-radius:14px;font-size:15px;color:#fff;background:rgba(255,255,255,0.10)}' +
    '.nx-cc-btn.cc-danger{color:#ff8a8a}.nx-cc-btn.cc-main{background:var(--nx-grad,#00c8ff);font-weight:700}' +
    '#nexo-cc-sought{position:fixed;left:10px;right:10px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:2147483638;background:#16182c;color:#fff;border:1px solid rgba(127,220,255,.35);border-radius:16px;padding:10px 12px;box-shadow:0 10px 30px rgba(0,0,0,.45);font-size:15px}' +
    '#nexo-cc-sought .cc-s-head{display:flex;align-items:center;gap:8px;cursor:pointer}#nexo-cc-sought .cc-s-t{flex:1;font-weight:700}' +
    '#nexo-cc-sought .cc-s-more{display:none;margin-top:8px}#nexo-cc-sought.open .cc-s-more{display:block}' +
    '#nexo-cc-sought .cc-s-quick{display:flex;gap:8px}#nexo-cc-sought .cc-s-quick button{flex:1;padding:9px 6px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:none;color:#fff;font-size:14px}' +
    '#nexo-cc-sought .cc-s-bar{display:flex;gap:8px;margin-top:8px}#nexo-cc-sought input{flex:1;min-width:0;padding:10px 12px;border-radius:12px;border:1px solid rgba(255,255,255,.18);background:rgba(255,255,255,.06);color:#fff;font-size:15px}' +
    '#nexo-cc-sought .cc-s-send{padding:0 14px;border:none;border-radius:12px;background:var(--nx-grad,#00c8ff);color:#fff;font-weight:700}';
  document.head.appendChild(s);
}

// ─── piezas comunes ───
/** El aviso amarillo. */
export function ccNote(text) { _styles(); var n = _el('div', 'nx-cc-note', text); n.setAttribute('role', 'note'); return n; }
export function ccNoteText() { return t('cc_note', 'Estás activando el modo concierto: las personas del grupo que acepten podrán buscarte entre la gente y tú a ellas durante 12 horas. Mientras alguien te busca, tu teléfono le muestra hacia dónde estás, y tú siempre sabes quién te busca.'); }
export function ccInviteText(by, gname) { return t('cc_inv_note', '{name} activó el modo concierto en «{group}». Si entras, quienes también estén podrán buscarte entre la gente y tú a ellos durante 12 horas. Mientras alguien te busca, tu teléfono le muestra hacia dónde estás, y tú siempre sabes quién te busca.').replace('{name}', by).replace('{group}', gname); }
/**
 * El interruptor «Modo concierto» con su descripción. onChange(on) al tocarlo; al encenderlo aparece debajo el aviso amarillo (en
 * `noteHost`, o justo después del interruptor). Devuelve { el, on(), set(on) }.
 */
export function ccSwitch(on, onChange, noteHost) {
  _styles();
  var sw = _el('div', 'nx-cc-sw'); sw.setAttribute('role', 'switch'); sw.tabIndex = 0;
  var tx = _el('div', 'nx-cc-sw-txt');
  tx.appendChild(_el('div', 'nx-cc-sw-t', '🎵 ' + t('cc_title', 'Modo concierto')));
  tx.appendChild(_el('div', 'nx-cc-sw-d', t('cc_desc', 'Tú y los integrantes del grupo podrán buscarse entre la gente durante 12 horas (se puede renovar). Cada quien acepta o no.')));
  sw.appendChild(tx); sw.appendChild(_el('div', 'nx-cc-tog'));
  var note = null, state = !!on;
  function paint() {
    sw.setAttribute('aria-checked', state ? 'true' : 'false');
    if (state && !note) { note = ccNote(ccNoteText()); note.classList.add('cc-sw-note'); if (noteHost) noteHost.appendChild(note); else if (sw.parentNode) sw.parentNode.insertBefore(note, sw.nextSibling); }
    else if (!state && note) { note.remove(); note = null; }
  }
  sw.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); state = !state; paint(); try { haptic('tick'); } catch (x) {} if (onChange) onChange(state); });
  setTimeout(paint, 0);
  return { el: sw, on: function() { return state; }, set: function(v) { state = !!v; paint(); } };
}

// ─── Ajustes del grupo: la sección del modo (group_panel.js) ───
export function ccSettingsSection(gid) {
  _styles();
  var box = _el('div', 'gset-cc');
  var inv = ccInvite(gid);
  if (ccOn(gid)) {
    box.appendChild(_el('div', 'gset-sec nx-sec-label', '🎵 ' + t('cc_title', 'Modo concierto')));
    box.appendChild(_el('div', 'nx-note gset-cc-left', t('cc_on_left', 'Estás en el modo concierto · quedan {t}').replace('{t}', ccLeft(ccUntil(gid) - Date.now()))));
    box.appendChild(_btn('gset-cc-all', t('cc_all', '¿Dónde están todos?'), function() { openCcAll(gid); }));
    box.appendChild(_btn('gset-cc-off cc-danger', t('cc_leave', 'Salir del modo concierto'), function() { ccLeave(gid); }));
  } else if (inv) {
    box.appendChild(ccNote(ccInviteText(findName(inv.by), _gname(gid))));
    box.appendChild(_btn('gset-cc-accept cc-main', t('cc_enter', 'Entrar al modo concierto'), function() { ccAccept(gid); }));
    box.appendChild(_btn('gset-cc-decline', t('cc_not_now', 'Ahora no'), function() { ccDecline(gid); }));
  } else {
    var host = _el('div');
    var go = _btn('gset-cc-start cc-main', t('cc_start', 'Encender e invitar al grupo'), function() { ccStart(gid); });
    go.style.display = 'none';
    var sw = ccSwitch(false, function(on) { go.style.display = on ? 'block' : 'none'; }, host);
    sw.el.classList.add('gset-cc-sw');
    box.appendChild(sw.el); box.appendChild(host); box.appendChild(go);
  }
  return box;
}

// ─── franja en el chat del grupo ───
export function renderCcBar() {
  if (typeof document === 'undefined') return null;
  var gid = _normId(_getCurrentContactId()), gs = _gs();
  var bar = document.getElementById('nexo-cc-bar');
  var isG = gs && gs.isGroup && gs.isGroup(gid), on = isG && ccOn(gid), inv = isG && !on && ccInvite(gid);
  if (!on && !inv) { if (bar) bar.remove(); return null; }
  var header = document.getElementById('chat-header');
  if (!header || !header.parentNode) return null;
  _styles();
  if (!bar) { bar = _el('div'); bar.id = 'nexo-cc-bar'; }
  var after = document.getElementById('nexo-pin-bar') || header;
  if (bar.previousSibling !== after) after.parentNode.insertBefore(bar, after.nextSibling);
  bar.innerHTML = ''; bar.onclick = null;
  bar.dataset.g = gid;
  if (on) {
    bar.className = 'cc-on';
    var n = ccMembersOn(gid).length;
    bar.appendChild(_el('span', '', '🎵'));
    var tx = _el('div', 'cc-bar-t');
    tx.appendChild(_el('div', '', t('cc_title', 'Modo concierto')));
    tx.appendChild(_el('div', 'cc-bar-s', (n ? t('cc_n_on', '{n} del grupo en el modo').replace('{n}', n) : t('cc_none_yet', 'Esperando a que acepten')) + ' · ' + ccLeft(ccUntil(gid) - Date.now())));
    bar.appendChild(tx);
    bar.appendChild(_el('span', 'cc-bar-go', t('cc_all', '¿Dónde están todos?')));
    bar.setAttribute('role', 'button');
    bar.onclick = function() { openCcAll(gid); };
  } else {
    bar.className = 'cc-inv'; bar.removeAttribute('role');
    bar.appendChild(_el('div', '', '🎵 ' + ccInviteText(findName(inv.by), _gname(gid))));
    var bs = _el('div', 'cc-inv-btns');
    var y = _el('button', 'cc-inv-yes', t('cc_enter_short', 'Entrar')); y.type = 'button';
    var no = _el('button', 'cc-inv-no', t('cc_not_now', 'Ahora no')); no.type = 'button';
    y.onclick = function(e) { e.stopPropagation(); ccAccept(gid); };
    no.onclick = function(e) { e.stopPropagation(); ccDecline(gid); };
    bs.appendChild(y); bs.appendChild(no); bar.appendChild(bs);
  }
  return bar;
}

// ─── 03-12: barra arriba en toda la app con el modo activo ───
var _topCss = false;
function _topStyles() {
  if (_topCss || typeof document === 'undefined') return;
  _topCss = true;
  var s = document.createElement('style'); s.id = 'nexo-cctop-css';
  s.textContent = [
    '#nexo-cc-top{position:fixed;top:0;left:0;right:0;z-index:2147483643;display:flex;align-items:center;gap:10px;box-sizing:border-box;padding:calc(6px + env(safe-area-inset-top,0px)) 14px 6px;min-height:46px;background:linear-gradient(135deg,#f59e0b,#facc15);color:#1a1300;box-shadow:0 4px 16px rgba(0,0,0,.3);cursor:pointer;-webkit-tap-highlight-color:transparent;font-family:inherit}',
    '#nexo-cc-top .cct-ic{font-size:20px;flex:none}#nexo-cc-top .cct-t{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.2}',
    '#nexo-cc-top .cct-n{font-size:14.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#nexo-cc-top .cct-s{font-size:12px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
    '#nexo-cc-top .cct-dot{width:9px;height:9px;border-radius:50%;background:#1a1300;flex:none;animation:cctPulse 1.6s ease-in-out infinite}@keyframes cctPulse{0%,100%{opacity:1}50%{opacity:.3}}',
    'html.nx-cctop #app{padding-top:var(--nx-cct-h,46px);box-sizing:border-box}',
    // 03-12 (dueño): con llamada y concierto a la vez, las dos barras NO se tapan: la de la llamada arriba y la de concierto justo
    // debajo (sea cual sea el orden en que empezaron); la app baja lo de las dos. En la miniatura (PiP) no va ninguna.
    'html.nx-callbar #nexo-cc-top{top:var(--nx-cb-h,52px);padding-top:6px;min-height:44px}',
    'html.nx-callbar.nx-cctop #app{padding-top:calc(var(--nx-cb-h,52px) + var(--nx-cct-h,44px))}',
    'html.nx-pip #nexo-cc-top{display:none !important}',
    // la fila del grupo con el modo activo en la lista de chats
    '.ble-contact-row.nx-cc-row{background:linear-gradient(90deg,rgba(250,204,21,.26),rgba(245,158,11,.10));box-shadow:inset 4px 0 0 #f59e0b;border-radius:14px}',
    'html.nx-sol .ble-contact-row.nx-cc-row{background:linear-gradient(90deg,rgba(250,204,21,.5),rgba(250,204,21,.18)) !important;box-shadow:inset 4px 0 0 #b45309 !important}',
    '.ble-contact-row.nx-cc-row .nx-cc-tag{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:9px;background:#f59e0b;color:#1a1300;font-size:11px;font-weight:700;vertical-align:middle}'
  ].join('\n');
  document.head.appendChild(s);
}
export function renderCcTop() {
  if (typeof document === 'undefined') return null;
  var gs = aLaVista(ccGroups(), function(g) { return g.id; }), top = document.getElementById('nexo-cc-top'), root = document.documentElement;
  // chat abierto = hay contacto activo (chat_nav lo pone a null al cerrar, justo después del evento: por eso el setTimeout de abajo)
  var cur = _normId(_getCurrentContactId());
  var show = gs.filter(function(g) { return !(cur && _normId(g.id) === cur); });
  if (!show.length) { if (top) top.remove(); root.classList.remove('nx-cctop'); return null; }
  _topStyles();
  if (!top) {
    top = _el('div'); top.id = 'nexo-cc-top'; top.setAttribute('role', 'button');
    top.innerHTML = '<span class="cct-ic">🎵</span><div class="cct-t"><div class="cct-n"></div><div class="cct-s"></div></div><span class="cct-dot"></span>';
    top.addEventListener('click', function() { var g = top.dataset.g, b = _bi(); if (g && b && typeof b.openChat === 'function') b.openChat(g); });
    document.body.appendChild(top);
  }
  var g0 = show[0], sb = _meBuscan();
  top.dataset.g = g0.id;
  top.querySelector('.cct-n').textContent = t('cc_top', 'Modo concierto activo') + ' · ' + (show.length > 1 ? t('cc_top_n', '{n} grupos').replace('{n}', show.length) : (g0.name || _gname(g0.id)));
  top.querySelector('.cct-s').textContent = sb.con.length || sb.sin ? _meBuscanTxt(sb)
    : t('cc_top_left', 'Quedan {t} · toca para abrir el grupo').replace('{t}', ccLeft(ccUntil(g0.id) - Date.now()));
  root.classList.add('nx-cctop');
  root.style.setProperty('--nx-cct-h', top.offsetHeight + 'px');
  return top;
}
// La fila de un grupo en la lista de chats (ble_ui.js): ámbar con la etiqueta «Concierto» si el modo está activo
export function markCcRow(row, gid) {
  if (!row || !ccOn(gid)) return;
  _topStyles();
  row.classList.add('nx-cc-row');
  var nm = row.querySelector('.ble-contact-name');
  if (nm) { var tg = _el('span', 'nx-cc-tag', '🎵 ' + t('cc_tag', 'Concierto')); nm.appendChild(tg); }
}

// ─── «¿Dónde están todos?» ───
export function openCcAll(gid) {
  var gs = _gs(), g = gs && gs.get(gid);
  if (!g || !ccOn(gid)) return null;
  _styles();
  var old = document.getElementById('nexo-cc-all'); if (old && old._nxShut) old._nxShut();
  var ov = _el('div'); ov.id = 'nexo-cc-all';
  var head = _el('div', 'cc-all-head');
  head.appendChild(_el('div', 'cc-all-title', t('cc_all', '¿Dónde están todos?')));
  var shut = function() { if (!ov._nxOpen) return; ov._nxOpen = false; clearInterval(tm); window.removeEventListener('nexo:cc', onCc); ov.remove(); scanRelease(); };
  ov._nxShut = shut;
  var x = _el('button', 'cc-all-x find-close', '✕'); x.type = 'button'; x.setAttribute('aria-label', t('find_close', 'Cerrar')); x.onclick = shut;
  head.appendChild(x); ov.appendChild(head);
  var sub = _el('div', 'cc-all-sub'); ov.appendChild(sub);
  var lg = _el('div', 'cc-legend');
  [['blue', t('cc_c_blue', 'juntos')], ['green', t('cc_c_green', 'cerca')], ['yellow', t('cc_c_yellow', 'intermedio')], ['red', t('cc_c_red', 'lejos')], ['grey', t('cc_c_grey', 'no se le alcanza')]].forEach(function(c) {
    var s = _el('span'); var i = _el('i', 'nx-sem'); i.style.background = CC_COLORS[c[0]]; s.appendChild(i); s.appendChild(document.createTextNode(c[1])); lg.appendChild(s);
  });
  ov.appendChild(lg);
  var list = _el('div', 'cc-all-list'); ov.appendChild(list);
  ov.appendChild(_btn('cc-call', '📣 ' + t('cc_call', 'Pídeles que te busquen'), function() {
    var n = ccCallAll(gid);
    _toast(n ? t('cc_call_sent', 'Les avisé: verán que pides que te busquen.') : t('cc_call_none', 'Nadie más del grupo está en el modo todavía.'));
  }));
  ov.appendChild(_btn('cc-light', '💡 ' + t('find_light', 'Pantalla de luz'), openLight));
  ov.appendChild(_btn('cc-leave cc-danger', t('cc_leave', 'Salir del modo concierto'), function() { shut(); ccLeave(gid); }));
  var draw = function() {
    if (!ov.isConnected) { shut(); return; }
    if (!ccOn(gid)) { shut(); return; }
    sub.textContent = t('cc_all_sub', 'Toca a alguien para buscarlo · el modo termina en {t}').replace('{t}', ccLeft(ccUntil(gid) - Date.now()));
    list.innerHTML = '';
    var on = ccMembersOn(gid), rank = { blue: 0, green: 1, yellow: 2, red: 3, grey: 4 };
    var rows = on.map(function(nx) { return { nx: nx, c: ccColor(nx, null) }; }).sort(function(a, b) { return rank[a.c] - rank[b.c]; });
    if (!rows.length) list.appendChild(_el('div', 'cc-row-s', t('cc_none_yet_long', 'Aún nadie más del grupo entró al modo. Les llegó la invitación: aparecerán aquí al aceptar.')));
    rows.forEach(function(r) {
      var nm = findName(r.nx);
      var row = _el('button', 'cc-row'); row.type = 'button'; row.dataset.nx = r.nx; row.dataset.color = r.c;
      row.appendChild(_pickAvatar(r.nx, nm));
      row.appendChild(_el('div', 'nx-pick-name', nm));
      var d = _el('span', 'nx-cc-dot nx-sem'); d.style.background = CC_COLORS[r.c]; d.style.color = CC_COLORS[r.c]; row.appendChild(d);
      row.onclick = function() { shut(); openFind(r.nx, nm, gid); };
      list.appendChild(row);
    });
    var me = _normId(_bi() && _bi().localNexoId);
    var off = (g.members || []).filter(function(nx) { return nx !== me && on.indexOf(nx) < 0; });
    if (off.length) {
      list.appendChild(_el('div', 'cc-row-s', t('cc_not_in', 'No están en el modo')));
      off.forEach(function(nx) { var row = _el('div', 'cc-row cc-off'); row.dataset.nx = nx; row.appendChild(_pickAvatar(nx, findName(nx))); row.appendChild(_el('div', 'nx-pick-name', findName(nx))); list.appendChild(row); });
    }
  };
  var onCc = function(e) { if (e && e.detail && e.detail.g === gid) draw(); };
  window.addEventListener('nexo:cc', onCc);
  var tm = setInterval(draw, 1500);
  ov._nxOpen = true;
  document.body.appendChild(ov);
  scanHold();
  draw();
  return ov;
}

// ─── al buscado: «Ana te está buscando» (fijo y silencioso) ───
// D-11: si quien te busca es un oculto, o es en un grupo oculto, el letrero sale igual pero sin nombres: tu ubicación nunca se comparte sin que lo veas.
function _meBuscan() {
  var todos = ccSoughtBy(), grupos = aLaVista(todos, function(s) { return s.g; }), con = aLaVista(grupos, function(s) { return s.nx; });
  return { con: con, sin: todos.length - con.length, g: (con[0] || grupos[0] || {}).g || '' }; // g: el grupo a la vista al que se puede escribir
}
function _meBuscanTxt(b) {
  if (!b.con.length) return t('cc_sought_x', 'Te están buscando');
  var n = b.con.map(function(s) { return findName(s.nx); }).join(', ');
  return (b.con.length > 1 ? t('cc_sought_n', '{names} te están buscando') : t('cc_sought', '{names} te está buscando')).replace('{names}', n) + (b.sin ? ' · ' + t('cc_sought_y', 'Alguien más te busca') : '');
}
export function renderSought() {
  if (typeof document === 'undefined') return null;
  var who = _meBuscan(), box = document.getElementById('nexo-cc-sought');
  if (!who.con.length && !who.sin) { if (box) box.remove(); return null; }
  _styles();
  var key = who.con.map(function(s) { return s.nx; }).sort().join(',') + '|' + (who.sin ? 1 : 0) + '|' + who.g;
  if (box && box.dataset.k === key) return box;
  var wasOpen = !!(box && box.classList.contains('open'));
  if (box) box.remove();
  box = _el('div'); box.id = 'nexo-cc-sought'; box.dataset.k = key; box.setAttribute('role', 'status');
  var gid = who.g;
  var head = _el('div', 'cc-s-head');
  head.appendChild(_el('span', '', '📡'));
  head.appendChild(_el('div', 'cc-s-t', _meBuscanTxt(who)));
  if (!gid) { box.appendChild(head); document.body.appendChild(box); return box; } // solo en un grupo oculto: ni se abre ni deja escribirle
  head.appendChild(_el('span', 'cc-s-chev', '▾'));
  head.onclick = function() { box.classList.toggle('open'); };
  box.appendChild(head);
  var more = _el('div', 'cc-s-more');
  var quick = _el('div', 'cc-s-quick'), bar = _el('div', 'cc-s-bar');
  var inp = _el('input', 'cc-s-input'); inp.maxLength = 300; inp.placeholder = t('cc_sought_ph', 'Escribe al grupo…');
  var put = function(s) { inp.value = s; try { inp.focus(); inp.setSelectionRange(s.length, s.length); } catch (e) {} };
  var q1 = _el('button', 'cc-s-near', t('cc_q_near', 'Estoy cerca de …')); q1.type = 'button'; q1.onclick = function() { put(t('cc_q_near_txt', 'Estoy cerca de ')); };
  var q2 = _el('button', 'cc-s-meet', t('cc_q_meet', 'Te veo en …')); q2.type = 'button'; q2.onclick = function() { put(t('cc_q_meet_txt', 'Te veo en ')); };
  quick.appendChild(q1); quick.appendChild(q2);
  var send = _el('button', 'cc-s-send', t('cc_send', 'Enviar')); send.type = 'button';
  send.onclick = function() {
    var v = String(inp.value || '').trim();
    if (!v || typeof window.NEXO_sendGroupText !== 'function') return;
    window.NEXO_sendGroupText(gid, v, v);
    inp.value = ''; box.classList.remove('open');
    _toast(t('cc_sent_grp', 'Enviado al grupo'));
  };
  bar.appendChild(inp); bar.appendChild(send);
  more.appendChild(quick); more.appendChild(bar); box.appendChild(more);
  if (wasOpen) box.classList.add('open');
  document.body.appendChild(box);
  return box;
}

// ─── «¿Sigues en modo concierto?» ───
function _askRenew(gid) {
  if (!ccOn(gid) || ocultoMudo(gid) || document.getElementById('nexo-cc-ask')) return;
  _styles();
  var ov = _el('div'); ov.id = 'nexo-cc-ask'; ov.dataset.g = gid;
  ov.appendChild(_el('div', 'cc-all-title', '🎵 ' + t('cc_ask', '¿Sigues en modo concierto?')));
  ov.appendChild(_el('div', 'cc-all-sub', t('cc_ask_sub', 'En «{group}» se apaga en {t}. Si no contestas, se apaga solo (solo para ti).').replace('{group}', _gname(gid)).replace('{t}', ccLeft(ccUntil(gid) - Date.now()))));
  ov.appendChild(_btn('cc-ask-yes cc-main', t('cc_ask_yes', 'Sí, 12 horas más'), function() { ov.remove(); ccRenew(gid); }));
  ov.appendChild(_btn('cc-ask-no cc-danger', t('cc_leave', 'Salir del modo concierto'), function() { ov.remove(); ccLeave(gid); }));
  document.body.appendChild(ov);
}

// «Ana pide que la busquen»
function _callShow(nx, gid) {
  var nm = findName(nx);
  var old = document.getElementById('nexo-cc-call'); if (old) old.remove();
  _styles();
  var ov = _el('div'); ov.id = 'nexo-cc-call';
  ov.style.cssText = 'position:fixed;left:12px;right:12px;bottom:20px;z-index:2147483641;background:#16182c;color:#fff;border-radius:18px;padding:14px;box-shadow:0 12px 40px rgba(0,0,0,.5);text-align:center;';
  ov.appendChild(_el('div', 'cc-all-title', '📣 ' + t('cc_called', '{name} pide que lo busquen').replace('{name}', nm)));
  ov.appendChild(_btn('cc-call-go cc-main', t('find_rang_go', 'Buscar a {name}').replace('{name}', nm), function() { ov.remove(); openFind(nx, nm, gid); }));
  ov.appendChild(_btn('cc-call-close', t('find_close', 'Cerrar'), function() { ov.remove(); }));
  document.body.appendChild(ov);
  setTimeout(function() { if (ov.isConnected) ov.remove(); }, 60000);
}

export function installCcUi() {
  if (typeof window === 'undefined' || window.__nexoCcUi) return;
  window.__nexoCcUi = true;
  installConcierto();
  window.addEventListener('nexo:ocultos', function() { renderSought(); renderCcTop(); var a = document.getElementById('nexo-cc-ask'); if (a && ocultoMudo(a.dataset.g)) a.remove(); }); // D-11
  window.addEventListener('nexo:cc', function(e) {
    var d = (e && e.detail) || {};
    renderCcBar(); renderSought(); renderCcTop();
    var bi = _bi(); if (bi && typeof bi.renderContactsList === 'function' && d.g && !d.seek && !d.unseek && !d.sought) { try { bi.renderContactsList(); } catch (er) {} }
    if (d.ask && d.g) _askRenew(d.g);
    // D-11: manda el grupo; en uno a la vista todo sigue normal aunque quien lo haga esté oculto (dueño 26-12)
    if (d.call && d.g && !ocultoMudo(d.g)) _callShow(d.call, d.g);
    if (d.sought && d.end && d.found && !ocultoMudo(d.g)) _toast(t('cc_found_you', '{name} te encontró 🎉').replace('{name}', findName(d.sought)));
    if (d.off && d.why === 'venció' && !ocultoMudo(d.g)) _toast(t('cc_expired', 'El modo concierto de «{group}» se apagó (12 h).').replace('{group}', _gname(d.g)));
    if (d.off) { var a = document.getElementById('nexo-cc-ask'); if (a && a.dataset.g === d.g) a.remove(); }
  });
  window.addEventListener('nexo:ble:openChat', function() { setTimeout(renderCcBar, 40); setTimeout(renderCcTop, 60); });
  window.addEventListener('nexo:ble:closeChat', function() { var b = document.getElementById('nexo-cc-bar'); if (b) b.remove(); setTimeout(renderCcTop, 0); });
  window.addEventListener('nexo:groups', function() { setTimeout(renderCcBar, 0); setTimeout(renderCcTop, 0); });
  // 03-12: al aparecer o irse la barra de la llamada, la de concierto cambia de sitio y de alto: se vuelve a medir (solo eso)
  try {
    var _cbOn = document.documentElement.classList.contains('nx-callbar');
    new MutationObserver(function() {
      var on = document.documentElement.classList.contains('nx-callbar'); if (on === _cbOn) return; _cbOn = on;
      var tp = document.getElementById('nexo-cc-top'); if (tp) document.documentElement.style.setProperty('--nx-cct-h', tp.offsetHeight + 'px');
    }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
  } catch (e) {}
  window.__nexoMarkCcRow = markCcRow;
  setTimeout(renderCcTop, 1500);
  setInterval(function() { if (document.getElementById('nexo-cc-bar')) renderCcBar(); renderCcTop(); }, 60000); // lo que queda
}
