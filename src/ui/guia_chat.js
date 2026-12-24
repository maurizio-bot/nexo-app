/**
 * Nexbeat — GUÍA INTERACTIVA: el chat «Nexbeat» fijo arriba de la lista (dueño 05-12, aprobado con el letrero a los 2–3 s).
 * PORQUÉ: NN/g: un tutorial de diapositivas o vídeo no ayuda y hace sentir la app más difícil; se aprende HACIENDO, en un chat que
 * se comporta como uno de verdad (ESTANDAR §1.9 l: bienvenida ≤ 40 s, pantalla vacía con acción, nada que exija a otra persona).
 *  - Solo en una instalación nueva (la que pasó por la portada, `nexbeat_guia` = '1'): quien ya usa la app no la ve.
 *  - Pasos: escribir → ✓✓, reaccionar (dos toques = ❤️, como en un chat de verdad), nota de voz (mantener el micrófono), cerca
 *    (buscar por Bluetooth) e invitar (enlace). Todo pasa SOLO en este teléfono: nada viaja ni se guarda como mensaje.
 *  - SALTA LO YA HECHO: lo que el usuario ya hizo de verdad en un chat (mandó un mensaje, reaccionó, mandó una nota de voz, buscó
 *    cerca, invitó) se da por aprendido (evento `nexo:guia` y `nexo:msg:sent`). Cada paso se puede saltar; se sale cuando se quiere.
 *  - LETRERO: si en un paso se queda quieto GUIA_IDLE_MS (2,5 s), un letrero animado señala qué tocar; desaparece al tocar algo.
 *  - Al terminar los cinco pasos, o con la ✕ de la fila, la fila se va.
 * Prueba: tests/sim/guia.js.
 */
import { t } from './i18n.js';
import { shareInvite } from './invite.js';

var K_ON = 'nexbeat_guia', K_OCULTA = 'nexbeat_guia_oculta', PRE = 'nexbeat_guia_';
export var PASOS = ['escribir', 'reaccionar', 'voz', 'cerca', 'invitar'];
export var GUIA_IDLE_MS = 2500; // dueño 05-12: «2–3 s, no 4–5»
var HOLD_MS = 450;

function _get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function _bi() { try { return window.bleInterface || (window.NEXO && window.NEXO.app && window.NEXO.app.bleInterface) || null; } catch (e) { return null; } }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _idle() { try { var v = window.NEXO_GUIA_IDLE_MS; return typeof v === 'number' ? v : GUIA_IDLE_MS; } catch (e) { return GUIA_IDLE_MS; } } // las pruebas lo pueden cambiar

/** La portada la enciende (solo instalaciones nuevas). */
export function guiaEmpieza() { if (!_get(K_ON)) _set(K_ON, '1'); }
export function pasoHecho(p) { return _get(PRE + p) === '1'; }
/** Lógica PURA: el primer paso pendiente (o null si ya están todos). */
export function siguientePaso(hechos) { for (var i = 0; i < PASOS.length; i++) if (!hechos[PASOS[i]]) return PASOS[i]; return null; }
function _hechos() { var h = {}; PASOS.forEach(function(p) { h[p] = pasoHecho(p); }); return h; }
export function guiaPendiente() { return siguientePaso(_hechos()); }
/** ¿Sale la fila? Encendida, no quitada y con algún paso pendiente. */
export function guiaActiva() { return _get(K_ON) === '1' && _get(K_OCULTA) !== '1' && !!guiaPendiente(); }

var _redraw = null;
function _repaint() {
  clearTimeout(_redraw);
  _redraw = setTimeout(function() { var bi = _bi(); try { if (bi && typeof bi.renderContactsList === 'function') bi.renderContactsList(); } catch (e) {} }, 50);
}
/** Marca un paso como aprendido (de la guía o de lo que el usuario hizo de verdad). */
export function marcarPaso(p) {
  if (PASOS.indexOf(p) < 0 || pasoHecho(p)) return false;
  _set(PRE + p, '1');
  console.log('[GUIA] Paso aprendido: ' + p + (guiaPendiente() ? '' : ' (guía completa)'));
  if (_get(K_ON) === '1') _repaint();
  return true;
}

function _styles() {
  if (document.getElementById('nx-guia-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-guia-styles';
  s.textContent = [
    '#nx-guia-fila{display:flex;align-items:center;gap:12px;padding:10px 14px;cursor:pointer;border-bottom:1px solid var(--nx-line,#2a2b40);background:linear-gradient(90deg,rgba(0,200,255,.08),rgba(168,85,247,.08));}',
    '#nx-guia-fila .ga{width:48px;height:48px;flex-shrink:0;border-radius:50%;background:#fff url(assets/nexo_logo.png) center/cover no-repeat;box-shadow:0 0 0 2px rgba(0,200,255,.55);}',
    '#nx-guia-fila .gi{flex:1;min-width:0;}',
    '#nx-guia-fila .gn{font-size:16px;font-weight:700;color:var(--nx-text,#fff);display:flex;align-items:center;gap:6px;}',
    '#nx-guia-fila .gn span{font-size:12px;font-weight:700;padding:1px 7px;border-radius:9px;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);}',
    '#nx-guia-fila .gs{font-size:13.5px;color:var(--nx-muted,#aab);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:2px;}',
    '#nx-guia-fila .gx{background:none;border:none;color:var(--nx-muted,#aab);font-size:18px;padding:0;min-width:44px;height:44px;cursor:pointer;font-family:inherit;}',
    '#nx-guia{position:fixed;inset:0;z-index:2147483645;background:var(--nx-bg,#000);color:var(--nx-text,#fff);display:flex;flex-direction:column;padding-top:env(safe-area-inset-top,0px);box-sizing:border-box;}',
    '#nx-guia .ph{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--nx-line,#2a2b40);}',
    '#nx-guia .pb{background:none;border:none;color:inherit;font-size:30px;line-height:1;padding:0;min-width:44px;height:44px;cursor:pointer;font-family:inherit;}',
    '#nx-guia .pa{width:38px;height:38px;border-radius:50%;background:#fff url(assets/nexo_logo.png) center/cover no-repeat;}',
    '#nx-guia .pn{font-size:16px;font-weight:700;}',
    '#nx-guia .ps{font-size:12px;color:var(--nx-muted,#aab);}',
    '#nx-guia .pl{flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:8px;}',
    '#nx-guia .pm{position:relative;max-width:80%;padding:9px 12px;border-radius:16px;font-size:15px;line-height:1.4;word-wrap:break-word;user-select:none;-webkit-user-select:none;}',
    '#nx-guia .pm.it{align-self:flex-start;background:var(--nx-surface,#16172a);border-bottom-left-radius:4px;}',
    '#nx-guia .pm.me{align-self:flex-end;background:linear-gradient(135deg,#0090c0,#7a3fd0);border-bottom-right-radius:4px;}',
    '#nx-guia .pm.objetivo{box-shadow:0 0 0 2px rgba(0,200,255,.7);}',
    '#nx-guia .pk{margin-left:8px;font-size:12px;opacity:.75;}',
    '#nx-guia .pk.ok{color:#5fd8ff;opacity:1;}',
    '#nx-guia .pr{position:absolute;right:-6px;bottom:-12px;font-size:15px;background:var(--nx-sheet,#141526);border:1px solid var(--nx-line,#2a2b40);border-radius:12px;padding:0 5px;animation:nxGuiaPop .3s ease both;}',
    '#nx-guia .pv{display:flex;align-items:center;gap:8px;}',
    '#nx-guia .pv i{display:inline-block;width:90px;height:4px;border-radius:2px;background:rgba(255,255,255,.55);}',
    '#nx-guia .pacc{align-self:flex-start;display:flex;flex-direction:column;gap:6px;max-width:300px;width:80%;}',
    '#nx-guia .pacc .nx-pri-btn{margin:0;}',
    '#nx-guia .psk{align-self:flex-start;background:none;border:none;color:var(--nx-muted,#aab);font-size:13px;padding:2px 4px;min-height:44px;cursor:pointer;text-decoration:underline;font-family:inherit;}',
    '#nx-guia .pf{display:flex;gap:8px;align-items:center;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--nx-line,#2a2b40);}',
    '#nx-guia .pf input{flex:1;min-width:0;padding:12px 14px;border-radius:22px;border:1px solid var(--nx-line,#2a2b40);background:var(--nx-surface,#16172a);color:inherit;font-size:16px;outline:none;font-family:inherit;}',
    '#nx-guia .pf.rec input{visibility:hidden;}',
    '#nx-guia .prc{display:none;position:absolute;left:24px;font-size:15px;color:#ff6b6b;}',
    '#nx-guia .pf.rec .prc{display:block;}',
    '#nx-guia .pe{width:46px;height:46px;flex-shrink:0;border-radius:50%;border:none;color:#fff;font-size:18px;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);touch-action:none;}',
    '#nx-guia .pf.rec .pe{transform:scale(1.18);background:#ff4d4d;}',
    '#nx-guia-letrero{position:fixed;z-index:2147483646;pointer-events:none;padding:9px 14px;border-radius:14px;font-size:14px;font-weight:700;color:#fff;white-space:nowrap;',
    'background:linear-gradient(135deg,#00c8ff,#a855f7);box-shadow:0 8px 26px rgba(0,0,0,.45);transform:translateX(-50%);animation:nxGuiaIn .3s ease both,nxGuiaBote 1.1s ease-in-out .3s infinite;}',
    '#nx-guia-letrero:after{content:"";position:absolute;left:50%;bottom:-7px;margin-left:-7px;border:7px solid transparent;border-bottom:0;border-top-color:#7f6cf0;}',
    '@keyframes nxGuiaIn{from{opacity:0;}to{opacity:1;}}',
    '@keyframes nxGuiaBote{0%,100%{transform:translate(-50%,0);}50%{transform:translate(-50%,-7px);}}',
    '@keyframes nxGuiaPop{from{transform:scale(0);}to{transform:scale(1);}}',
    '@media (prefers-reduced-motion: reduce){#nx-guia-letrero{animation:nxGuiaIn .01s both;}#nx-guia .pr{animation:none;}}'
  ].join('\n');
  document.head.appendChild(s);
}

function _subtitulo(p) {
  if (p === 'escribir') return t('guia_fila_s1', 'Te enseño en un minuto: manda tu primer mensaje');
  if (p === 'reaccionar') return t('guia_fila_s2', 'Siguiente: reacciona a un mensaje');
  if (p === 'voz') return t('guia_fila_s3', 'Siguiente: manda una nota de voz');
  if (p === 'cerca') return t('guia_fila_s4', 'Siguiente: encuentra a quien está cerca');
  return t('guia_fila_s5', 'Último paso: invita a alguien');
}

/** La fila «Nexbeat» fija arriba de la lista de chats (ble_ui la pide en cada dibujo). */
export function guiaFila(list) {
  if (!list || typeof document === 'undefined' || !guiaActiva()) return false;
  _styles();
  var p = guiaPendiente(), n = PASOS.filter(pasoHecho).length;
  var row = _el('div'); row.id = 'nx-guia-fila'; row.setAttribute('role', 'button');
  var info = _el('div', 'gi'), nm = _el('div', 'gn', 'Nexbeat');
  nm.appendChild(_el('span', '', t('guia_fila_n', '{n} de {t}').replace('{n}', String(n)).replace('{t}', String(PASOS.length))));
  info.append(nm, _el('div', 'gs', _subtitulo(p)));
  var x = _el('button', 'gx', '✕'); x.id = 'nx-guia-quitar'; x.setAttribute('aria-label', t('guia_quitar', 'Quitar la guía'));
  x.onclick = function(e) { e.stopPropagation(); _set(K_OCULTA, '1'); console.log('[GUIA] Quitada por el usuario'); if (row.parentNode) row.parentNode.removeChild(row); };
  row.append(_el('div', 'ga'), info, x);
  row.onclick = function() { guiaAbrir(); };
  list.appendChild(row); // tras las solicitudes (lo urgente) y antes de los chats
  return true;
}

// ── El chat de la guía ─────────────────────────────────────────────────────────────────────────────────────────────────────
var _g = null; // estado del chat abierto

function _pide(p) {
  if (p === 'escribir') return t('guia_p1', 'Escríbeme algo y mándalo con ➤.');
  if (p === 'reaccionar') return t('guia_p2', 'Dale dos toques a este mensaje para ponerle ❤️.');
  if (p === 'voz') return t('guia_p3', 'Ahora una nota de voz: mantén presionado el micrófono 🎤 y suéltalo para enviarla.');
  if (p === 'cerca') return t('guia_p4', '¿Hay alguien con Nexbeat a tu lado? Lo encuentro por Bluetooth, aunque no haya internet.');
  return t('guia_p5', 'Invita a quien más te escribe: en cuanto toque el enlace te llega su solicitud. La aceptas y ya pueden hablar.');
}
function _letreroTxt(p) {
  if (p === 'escribir') return t('guia_l1', 'Escribe aquí');
  if (p === 'reaccionar') return t('guia_l2', 'Dos toques aquí');
  if (p === 'voz') return t('guia_l3', 'Mantén presionado');
  return t('guia_l4', 'Toca aquí');
}

function _cerrarLetrero() { var l = document.getElementById('nx-guia-letrero'); if (l && l.parentNode) l.parentNode.removeChild(l); }
function _armarLetrero() {
  if (!_g) return;
  clearTimeout(_g.idleT); _cerrarLetrero();
  var g = _g;
  g.idleT = setTimeout(function() {
    if (_g !== g || !g.paso || !g.obj || !document.body.contains(g.obj)) return;
    var r = g.obj.getBoundingClientRect ? g.obj.getBoundingClientRect() : { left: 0, top: 0, width: 0 };
    var l = _el('div', '', _letreroTxt(g.paso)); l.id = 'nx-guia-letrero'; l.setAttribute('role', 'status'); l.dataset.paso = g.paso;
    var x = r.left + r.width / 2, w = window.innerWidth || 360;
    l.style.left = Math.max(80, Math.min(w - 80, x)) + 'px';
    l.style.top = Math.max(8, r.top - 46) + 'px';
    document.body.appendChild(l);
    console.log('[GUIA] Letrero: ' + g.paso);
  }, _idle());
}

function _burbuja(txt, mine) {
  var b = _el('div', 'pm ' + (mine ? 'me' : 'it')); b.appendChild(_el('span', '', txt));
  var st = null; if (mine) { st = _el('span', 'pk', '✓'); b.appendChild(st); }
  _g.list.appendChild(b); _g.list.scrollTop = _g.list.scrollHeight;
  b._st = st;
  return b;
}
function _luego(fn, ms) { var g = _g; g.timers.push(setTimeout(function() { if (_g === g) fn(); }, ms)); }
function _leido(b) { _luego(function() { if (b._st) { b._st.textContent = '✓✓'; b._st.className = 'pk ok'; } }, 700); }

/** Pasa al siguiente paso pendiente (salta lo ya hecho). */
function _siguiente(delay) {
  var g = _g; if (!g) return;
  g.paso = null; g.obj = null; _cerrarLetrero(); clearTimeout(g.idleT);
  var old = g.list.querySelectorAll('.pacc, .psk'); for (var i = 0; i < old.length; i++) old[i].parentNode.removeChild(old[i]);
  var o = g.list.querySelector('.pm.objetivo'); if (o) o.classList.remove('objetivo');
  _luego(function() {
    var p = guiaPendiente();
    if (!p) {
      _burbuja(t('guia_fin', '¡Listo! Ya sabes lo básico 🙌 Cuando quieras, toca el botón + para sumar a más gente.'), false);
      console.log('[GUIA] Guía completa');
      return;
    }
    g.paso = p;
    var b = _burbuja(_pide(p), false);
    if (p === 'cerca') _burbuja(t('guia_p4b', 'Funciona mejor con alguien a tu lado: pídele que abra Nexbeat con el Bluetooth encendido.'), false); // dueño 05-12
    if (p === 'escribir') g.obj = g.inp;
    else if (p === 'reaccionar') { b.classList.add('objetivo'); b.id = 'nx-guia-reaccion'; g.obj = b; }
    else if (p === 'voz') g.obj = g.send;
    else {
      var acc = _el('div', 'pacc'), btn = _el('button', 'nx-pri-btn', p === 'cerca' ? t('guia_b_cerca', 'Buscar cerca de mí') : t('pri_test_salir', 'Invitar a alguien'));
      btn.id = p === 'cerca' ? 'nx-guia-cerca' : 'nx-guia-invitar';
      btn.onclick = function() { p === 'cerca' ? _cerca() : _invitar(); };
      acc.appendChild(btn); g.list.appendChild(acc); g.obj = btn;
    }
    var sk = _el('button', 'psk', t('guia_saltar', 'Saltar este paso')); sk.id = 'nx-guia-saltar';
    sk.onclick = function() { console.log('[GUIA] Paso saltado: ' + p); marcarPaso(p); _siguiente(200); };
    g.list.appendChild(sk); g.list.scrollTop = g.list.scrollHeight;
    _actualizaBoton();
    _armarLetrero();
  }, delay == null ? 900 : delay);
}

function _actualizaBoton() {
  if (!_g) return;
  var conTexto = !!String(_g.inp.value || '').trim();
  _g.send.textContent = conTexto ? '➤' : '🎤';
  _g.send.setAttribute('aria-label', conTexto ? t('media_send', 'Enviar') : t('guia_mic', 'Nota de voz'));
}

function _escribir() {
  var g = _g, v = String(g.inp.value || '').trim(); if (!v) return;
  g.inp.value = ''; _actualizaBoton();
  var b = _burbuja(v, true); _leido(b);
  if (g.paso === 'escribir') {
    g.paso = null; _cerrarLetrero();
    _luego(function() { _burbuja(t('pri_test_r1', '¡Llegó! ✓✓ quiere decir que tu mensaje llegó. Con tus contactos viaja por internet, Wi-Fi o Bluetooth: el camino que haya, aunque no tengas señal.'), false); marcarPaso('escribir'); _siguiente(); }, 1500);
  }
}

function _reaccionar(b) {
  var g = _g; if (!g || g.paso !== 'reaccionar' || b !== g.obj) return;
  g.paso = null; _cerrarLetrero();
  var r = _el('span', 'pr', '❤️'); b.appendChild(r);
  _luego(function() { _burbuja(t('guia_r2', '¡Eso! Y si mantienes presionado un mensaje, puedes responderlo, reenviarlo o elegir otra reacción.'), false); marcarPaso('reaccionar'); _siguiente(); }, 700);
}

function _voz(ms) {
  var g = _g;
  var b = _el('div', 'pm me'), pv = _el('span', 'pv');
  var s = Math.max(1, Math.round(ms / 1000));
  pv.append(_el('span', '', '▶'), _el('i'), _el('span', '', '0:' + (s < 10 ? '0' : '') + s));
  b.appendChild(pv); var st = _el('span', 'pk', '✓'); b.appendChild(st); b._st = st;
  g.list.appendChild(b); g.list.scrollTop = g.list.scrollHeight; _leido(b);
  if (g.paso === 'voz') {
    g.paso = null; _cerrarLetrero();
    _luego(function() { _burbuja(t('guia_r3', 'Así se manda una nota de voz. (Aquí es de prueba: no se grabó nada.)'), false); marcarPaso('voz'); _siguiente(); }, 1300);
  }
}

function _cerca() {
  marcarPaso('cerca');
  guiaCerrar();
  var bi = _bi(); if (!bi) return;
  try { if (bi.elements && bi.elements.panel && !bi.elements.panel.classList.contains('active')) bi.togglePanel(); if (!bi.isScanning && typeof bi.toggleScan === 'function') bi.toggleScan(); } catch (e) {}
}
function _invitar() {
  var g = _g, bi = _bi();
  shareInvite('more', bi && bi.localNexoId, bi && bi.localDeviceName).then(function(via) { if (!via) return; marcarPaso('invitar'); if (_g === g) _siguiente(); }).catch(function() {}); // sin nombre y «Ahora no»: null
}

function _micEventos(send) {
  var t0 = 0, recT = null, tick = null;
  var bar = function() { return _g && _g.bar; };
  var stop = function(enviar) {
    clearTimeout(recT); clearInterval(tick);
    var held = t0 ? Date.now() - t0 : 0; t0 = 0;
    var b = bar(); if (b) b.classList.remove('rec');
    if (!enviar) return;
    if (held >= HOLD_MS) _voz(held);
    else if (_g && !String(_g.inp.value || '').trim()) { var c = _g.rec; if (c) { c.textContent = t('guia_mantener', 'Mantenlo presionado para grabar'); } if (b) { b.classList.add('rec'); setTimeout(function() { if (bar()) bar().classList.remove('rec'); }, 1100); } }
  };
  send.addEventListener('pointerdown', function(e) {
    if (!_g || String(_g.inp.value || '').trim()) return;
    try { e.preventDefault(); } catch (er) {}
    t0 = Date.now();
    recT = setTimeout(function() {
      var b = bar(); if (!b) return; b.classList.add('rec'); _cerrarLetrero();
      var upd = function() { if (_g && _g.rec && t0) { var s = Math.floor((Date.now() - t0) / 1000); _g.rec.textContent = '● ' + t('guia_grabando', 'Grabando') + ' 0:' + (s < 10 ? '0' : '') + s; } };
      upd(); tick = setInterval(upd, 250);
    }, 150);
  });
  send.addEventListener('pointerup', function() { if (t0) stop(true); });
  send.addEventListener('pointercancel', function() { if (t0) stop(false); });
  send.addEventListener('pointerleave', function() { if (t0) stop(true); });
  send.addEventListener('click', function() { if (_g && String(_g.inp.value || '').trim()) _escribir(); });
}

/** Abre el chat de la guía (desde la fila «Nexbeat»). */
export function guiaAbrir() {
  if (typeof document === 'undefined' || document.getElementById('nx-guia')) return false;
  _styles();
  var ov = _el('div'); ov.id = 'nx-guia'; ov.setAttribute('role', 'dialog');
  var head = _el('div', 'ph'), back = _el('button', 'pb', '‹'); back.id = 'nx-guia-back'; back.setAttribute('aria-label', t('nav_back', 'Atrás'));
  var ht = _el('div', 'pt'); ht.append(_el('div', 'pn', 'Nexbeat'), _el('div', 'ps', t('guia_sub', 'Guía · solo en tu teléfono')));
  head.append(back, _el('div', 'pa'), ht);
  var list = _el('div', 'pl'); list.id = 'nx-guia-list';
  var bar = _el('div', 'pf'), inp = _el('input'); inp.id = 'nx-guia-input'; inp.type = 'text'; inp.maxLength = 500; inp.autocomplete = 'off';
  inp.placeholder = t('pri_test_ph', 'Escribe un mensaje');
  var rec = _el('span', 'prc'); bar.style.position = 'relative';
  var send = _el('button', 'pe', '🎤'); send.id = 'nx-guia-send'; send.setAttribute('aria-label', t('guia_mic', 'Nota de voz'));
  bar.append(inp, rec, send);
  ov.append(head, list, bar);
  _g = { ov: ov, list: list, inp: inp, send: send, bar: bar, rec: rec, timers: [], paso: null, obj: null, idleT: null, tap: 0 };
  back.onclick = guiaCerrar;
  inp.addEventListener('input', _actualizaBoton);
  inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') _escribir(); });
  _micEventos(send);
  // dos toques en la burbuja del paso (como en un chat de verdad, chat_actions._doubleTapBubble: 320 ms)
  list.addEventListener('click', function(e) {
    var b = e.target && e.target.closest ? e.target.closest('.pm.it') : null; if (!b) return;
    var now = Date.now(); if (_g.tapEl === b && now - _g.tap < 320) { _g.tap = 0; _reaccionar(b); } else { _g.tapEl = b; _g.tap = now; }
  });
  list.addEventListener('dblclick', function(e) { var b = e.target && e.target.closest ? e.target.closest('.pm.it') : null; if (b) _reaccionar(b); });
  // cualquier toque o tecla vuelve a contar los 2,5 s del letrero
  ['pointerdown', 'keydown', 'input', 'scroll'].forEach(function(ev) { ov.addEventListener(ev, function() { _armarLetrero(); }, true); });
  document.body.appendChild(ov);
  var hechos = PASOS.filter(pasoHecho).length;
  _luego(function() {
    _burbuja(hechos ? t('guia_hola2', '¡Hola de nuevo! 👋 Seguimos donde te quedaste; lo que ya hiciste me lo salto.')
      : t('guia_hola', '¡Hola! 👋 Soy Nexbeat. Te enseño lo básico en un minuto, aquí mismo. Sal cuando quieras.'), false);
    _siguiente(700);
  }, 300);
  console.log('[GUIA] Abierta (' + hechos + ' de ' + PASOS.length + ' pasos ya hechos)');
  return true;
}
export function guiaCerrar() {
  if (!_g) return;
  var g = _g; _g = null;
  g.timers.forEach(clearTimeout); clearTimeout(g.idleT); _cerrarLetrero();
  if (g.ov.parentNode) g.ov.parentNode.removeChild(g.ov);
}

/** Escucha lo que el usuario hace DE VERDAD para saltar esos pasos en la guía. */
export function guiaInstall() {
  if (typeof window === 'undefined' || window.__nexbeatGuia) return;
  window.__nexbeatGuia = { abrir: guiaAbrir, cerrar: guiaCerrar, marcar: marcarPaso, activa: guiaActiva, pendiente: guiaPendiente, siguiente: siguientePaso };
  window.addEventListener('nexo:msg:sent', function() { marcarPaso('escribir'); });
  window.addEventListener('nexo:guia', function(e) { var p = e && e.detail && e.detail.paso; if (p) marcarPaso(p); });
}

/** Para los demás módulos: avisar que el usuario hizo algo que la guía enseña. */
export function guiaAviso(paso) { try { window.dispatchEvent(new CustomEvent('nexo:guia', { detail: { paso: paso } })); } catch (e) {} }
