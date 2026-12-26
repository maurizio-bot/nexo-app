/**
 * D-5: lo que se ve de los mensajes programados (programados.js): la hoja para elegir cuándo (manteniendo pulsado el botón de enviar, o en
 * el clip → «Programar mensaje»), la barra del chat que dice que hay uno esperando y la hoja con todos: enviar ahora, cambiar la hora,
 * borrar.
 */
import { t, getLang } from './i18n.js';
import { openSheet } from './chat_sheet.js';
import { _getCurrentContactId, _normId } from './chat_format.js';
import { _showInfoToast } from './ui_bits.js';
import { _mountInputBar, _inputBarSpace } from './chat_actions.js';
import { programadosDe, programadoTarde, programadoPuede, programar, moverProgramado, quitarProgramado, enviarProgramadoYa } from './programados.js';

function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
function _fecha(at, o) { var l = getLang(); try { return new Date(at).toLocaleString(l === 'pt' ? 'pt-BR' : l, o); } catch (e) { return new Date(at).toLocaleString(); } }
function _hora(at) { return _fecha(at, { hour: '2-digit', minute: '2-digit' }); }
function _dia(at) { var d = new Date(at), h = new Date(); h.setHours(0, 0, 0, 0); return Math.floor((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - h) / 86400000 + 0.5); }
/** «hoy a las 20:00», «mañana a las 9:00» o la fecha con su hora. */
export function cuando(at) {
  var n = _dia(at);
  if (n === 0) return t('prog_hoy', 'hoy a las {h}').replace('{h}', _hora(at));
  if (n === 1) return t('prog_man', 'mañana a las {h}').replace('{h}', _hora(at));
  return _fecha(at, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}
function _may(s) { return s.charAt(0).toLocaleUpperCase() + s.slice(1); }
function _a(h, dias) { var d = new Date(); d.setDate(d.getDate() + dias); d.setHours(h, 0, 0, 0); return d.getTime(); }
function _local(at) { var d = new Date(at - new Date(at).getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }

/** Elegir cuándo; pon(at) al decidir. */
export function openCuando(pon) {
  var ahora = Date.now(), ops = [], noche = _a(20, 0);
  var elige = function(at) { return function() { pon(at); }; };
  ops.push({ label: t('prog_1h', 'En 1 hora') , sub: _hora(ahora + 3600000), cls: 'prog-1h', icon: 'mute-8h', fn: elige(ahora + 3600000) });
  if (noche - ahora > 3600000) ops.push({ label: _may(cuando(noche)), cls: 'prog-noche', icon: 'mute-8h', fn: elige(noche) });
  ops.push({ label: _may(cuando(_a(9, 1))), cls: 'prog-man', icon: 'mute-8h', fn: elige(_a(9, 1)) });
  ops.push({ label: t('prog_otra', 'Elegir día y hora'), cls: 'prog-otra', icon: 'mute-week', fn: function() { setTimeout(function() { _otra(pon); }, 0); } });
  ops.push({ label: t('chat_cancel', 'Cancelar'), cls: 'mm-cancel', fn: function() {} });
  return openSheet('nexo-prog-sheet', t('prog_t', 'Programar mensaje'), t('prog_nota', 'Si Nexbeat está cerrada a esa hora, te avisa y sale al abrirla.'), ops);
}
function _otra(pon) {
  var box = openSheet('nexo-prog-sheet', t('prog_otra', 'Elegir día y hora'), '', []), b = box.querySelector('.nx-chat-sheet-body');
  var i = _el('input', 'nx-input prog-fecha'); i.type = 'datetime-local'; i.value = _local(Date.now() + 3600000); i.min = _local(Date.now());
  i.setAttribute('aria-label', t('prog_otra', 'Elegir día y hora'));
  var ok = _el('button', 'mm-item prog-ok', t('prog_ok', 'Programar')); ok.type = 'button';
  ok.addEventListener('click', function(e) {
    e.stopPropagation();
    var at = new Date(i.value).getTime();
    if (!(at > Date.now())) { _showInfoToast(t('prog_pasada', 'Elige una hora que aún no haya pasado'), 2500); return; }
    box.remove(); pon(at);
  });
  b.appendChild(i); b.appendChild(ok);
}

function _porque(x) { return x.no === 2 ? t('gst_failed', 'No se envió') : t('prog_tarde', 'No salió a su hora'); } // 2: escrita en un aviso (F-196)
function _no() { _showInfoToast(t('prog_no', 'Ahora no puedes escribir en este chat'), 3000); }
function _fallo() { _showInfoToast(t('prog_fallo', 'No se pudo guardar. Inténtalo otra vez.'), 3000); }

/** Desde la caja de escribir. toma() = { cid, wire, plain } de lo escrito, o null si no hay nada; hecho() la vacía. */
export function programarEscrito(toma, hecho) {
  var ya = toma();
  if (!ya) { _showInfoToast(t('prog_vacio', 'Escribe primero el mensaje'), 2500); return; }
  if (!programadoPuede(_normId(ya.cid))) { _no(); return; }
  openCuando(function(at) {
    var m = toma();
    if (!m) return;
    programar(m.cid, m.wire, m.plain, at).then(function(x) { // la caja se vacía solo si quedó guardado
      if (!x) { _fallo(); return; }
      var n = toma(); if (n && n.cid === m.cid && n.plain === m.plain) hecho();
      _showInfoToast(t('prog_hecho', 'Se enviará {c}').replace('{c}', cuando(at)), 3000);
    });
  });
}

function _lista(cid) {
  var box = openSheet('nexo-prog-lista', t('prog_varios', 'Mensajes programados'), '', []), b = box.querySelector('.nx-chat-sheet-body');
  programadosDe(cid).forEach(function(x) {
    var r = _el('div', 'nx-prog-uno'), tarde = programadoTarde(x);
    r.appendChild(_el('div', 'nx-prog-cuando' + (tarde ? ' tarde' : ''), (tarde ? _porque(x) + ' · ' : '') + _may(cuando(x.at))));
    r.appendChild(_el('div', 'nx-prog-txt', x.p));
    var f = _el('div', 'nx-prog-acc');
    var acc = function(cls, txt, fn) { var a = _el('button', 'nx-chip ' + cls, txt); a.type = 'button'; a.addEventListener('click', function(e) { e.stopPropagation(); box.remove(); fn(); }); f.appendChild(a); };
    acc('prog-ya', t('prog_ya', 'Enviar ahora'), function() { if (!programadoPuede(x.cid)) { _no(); return; } enviarProgramadoYa(x.id); });
    acc('prog-hora', t('prog_hora', 'Cambiar la hora'), function() { openCuando(function(at) { moverProgramado(x.id, at).then(function(y) { if (!y) _fallo(); }); }); });
    acc('prog-borra nx-chip-danger', t('prog_borra', 'Borrar'), function() { quitarProgramado(x.id); });
    r.appendChild(f); b.appendChild(r);
  });
  return box;
}

function _barra() {
  var cid = _normId(_getCurrentContactId()), l = cid ? programadosDe(cid) : [], old = document.getElementById('nx-prog-bar');
  if (old) old.remove();
  if (!l.length || document.getElementById('reply-bar') || document.getElementById('edit-bar')) { if (old) _inputBarSpace(); return; }
  var b = _el('div'), tarde = l.some(programadoTarde); b.id = 'nx-prog-bar'; b.setAttribute('role', 'button'); b.className = tarde ? 'tarde' : '';
  b.appendChild(_el('span', 'nx-prog-reloj', '⏰'));
  b.appendChild(_el('span', 'nx-prog-que', tarde ? _porque(l.filter(programadoTarde)[0]) : l.length > 1 ? t('prog_n', '{n} mensajes programados').replace('{n}', l.length) : t('prog_uno', 'Programado {c}').replace('{c}', cuando(l[0].at))));
  b.appendChild(_el('span', 'nx-prog-ve', l[0].p));
  b.addEventListener('click', function(e) { e.stopPropagation(); _lista(cid); });
  _mountInputBar(b);
}
export function installProgramadosUi() {
  if (window.__nexoProgUi) return; window.__nexoProgUi = true;
  ['nexo:ble:openChat', 'nexo:programados', 'nexo:barra'].forEach(function(ev) { window.addEventListener(ev, function() { setTimeout(_barra, 0); }); });
  window.addEventListener('nexo:ble:closeChat', function() { var o = document.getElementById('nx-prog-bar'); if (o) { o.remove(); _inputBarSpace(); } });
}
