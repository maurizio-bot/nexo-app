/**
 * Nexbeat — ADORNOS DE NAVIDAD en la foto de perfil (D-22, dueño 22-12: «botón + sobre mi foto»: gorro, cuernos de reno, copos, barba).
 * - Se DIBUJA encima del círculo en cada teléfono: la foto no cambia ni se manda otra. Solo viaja QUÉ adorno llevo, como acción oculta
 *   del chat ({type:'nexo_act', act:'ad', a, t}; cifrada como todo, por cualquier camino). Una versión vieja no la conoce y no hace nada.
 * - El mío: nexo_my_adorno.json { a, t, sent }. El de cada contacto: en su ficha (ad, adt = cuándo se lo puso, ads = temporada).
 * - Temporada: del 1-12 al 6-1 (hora del teléfono). El 7-1 cada teléfono deja de pintarlos solo, sin mandar nada.
 * El selector está en adorno_ui.js. Prueba: tests/sim/adornos.js.
 */
import { t } from './i18n.js';
import { alTocar } from './ui_bits.js';
import { _getBLEContacts, _normId, _saveBLEContacts } from './ble_helpers.js';
import { _sendTextTo } from './send.js';
import { isBlocked } from './bloqueo.js';
import { vaultDeleteMessage } from '../vault/vault_manager.js';

export var ADORNOS = ['gorro', 'reno', 'copos', 'barba_verde', 'barba_blanca'];
var FILE = 'nexo_my_adorno.json', NX_RE = /^nx[0-9a-z]{8}$/, PIDE_MS = 15000, MIRA_MS = 6 * 3600000;
var _mio = { a: '', t: 0, sent: {} };
var _outIds = new Map();      // id de la copia oculta → NEXO ID (se borra al entregarse)
var _pedido = new Map();      // NEXO ID → última vez que se lo reenvié porque me lo pidió
var _started = false, _temp = null, _timer = null;

function _hoy() { return window.NEXO_adornoHoy ? new Date(window.NEXO_adornoHoy) : new Date(); } // NEXO_adornoHoy: solo las pruebas
/** Temporada de la fecha ('2026' = 1-12-2026 a 6-1-2027) o '' si no es época. */
export function adornoTemporada(d) {
  d = d || _hoy();
  if (d.getMonth() === 11) return String(d.getFullYear());
  if (d.getMonth() === 0 && d.getDate() <= 6) return String(d.getFullYear() - 1);
  return '';
}
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _guardar() { var pl = _pl(); if (pl && typeof pl.saveToFile === 'function') pl.saveToFile({ filename: FILE, content: JSON.stringify(_mio) }).catch(function() {}); }
function _repinta(nx) { try { window.dispatchEvent(new CustomEvent('nexo:avatar', { detail: { nx: nx } })); } catch (e) {} } // el mismo aviso que un cambio de foto
function _idDe(c) { return _normId(c.nexoId || c.deviceUUID); }
function _contacto(nx) { return _getBLEContacts().find(function(c) { return _idDe(c) === nx; }); }

/** Adorno que se pinta hoy sobre la foto de alguien ('me' = yo) o ''. */
export function adornoDe(nx) {
  var s = adornoTemporada();
  if (!s) return '';
  if (nx === 'me') return _mio.a && _mio.s === s ? _mio.a : '';
  var c = _contacto(_normId(nx));
  return c && c.ads === s && ADORNOS.indexOf(c.ad) >= 0 ? c.ad : '';
}

// ---- Dibujo: el círculo de la foto es el cuadro de 0 a 100; lo que sobresale (gorro, cuernos) se ve fuera de él ----
function _copo(x, y, r) {
  var h = '';
  for (var i = 0; i < 3; i++) h += '<path transform="translate(' + x + ' ' + y + ') rotate(' + (i * 60) + ')" d="M0 ' + (-r) + 'V' + r + 'M' + (-r * 0.35) + ' ' + (-r * 0.85) + 'L0 ' + (-r * 0.5) + 'L' + (r * 0.35) + ' ' + (-r * 0.85) + 'M' + (-r * 0.35) + ' ' + (r * 0.85) + 'L0 ' + (r * 0.5) + 'L' + (r * 0.35) + ' ' + (r * 0.85) + '"/>';
  return h;
}
function _barba(c, sombra) { // barba por el borde de abajo y bigote; la boca queda libre
  return '<path fill="' + c + '" stroke="' + sombra + '" stroke-width="1.5" d="M4 50C7 56 13 60 19 60C24 64 33 63 38 66C44 73 56 73 62 66C67 63 76 64 81 60C87 60 93 56 96 50C100 66 96 80 88 87C87 95 78 99 72 98C67 106 58 107 50 112C42 107 33 106 28 98C22 99 13 95 12 87C4 80 0 66 4 50Z"/>' +
    '<path fill="none" stroke="' + sombra + '" stroke-width="2" stroke-linecap="round" d="M22 72C23 80 28 86 34 89M78 72C77 80 72 86 66 89M43 82C44 91 47 98 50 101M59 82C58 88 57 92 55 95"/>' +
    '<path fill="' + c + '" stroke="' + sombra + '" stroke-width="1.5" d="M50 58C43 51 33 53 28 59C25 63 20 63 17 60C19 69 29 72 37 69C43 67 48 64 50 61C52 64 57 67 63 69C71 72 81 69 83 60C80 63 75 63 72 59C67 53 57 51 50 58Z"/>';
}
var DIBUJO = {
  gorro: '<g transform="rotate(-14 50 10)"><path fill="#e5383b" d="M12 12C14 -10 32 -27 56 -26C78 -25 92 -12 96 8L84 12Z"/><path fill="#b9252b" d="M70 -23C84 -18 93 -7 96 8L84 12C84 -2 80 -14 70 -23Z"/>' +
    '<circle cx="97" cy="14" r="9" fill="#fff" stroke="#d5dbe6" stroke-width="1"/><rect x="5" y="5" width="84" height="17" rx="8.5" fill="#fff" stroke="#d5dbe6" stroke-width="1"/></g>',
  reno: '<g fill="none" stroke="#5b3517" stroke-width="9" stroke-linecap="round" stroke-linejoin="round"><path d="M34 8C32 -4 26 -12 14 -20M27 -9C20 -8 13 -9 7 -13M31 -3C33 -12 33 -18 30 -25"/><path d="M66 8C68 -4 74 -12 86 -20M73 -9C80 -8 87 -9 93 -13M69 -3C67 -12 67 -18 70 -25"/></g>' +
    '<g fill="none" stroke="#a9713c" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"><path d="M34 8C32 -4 26 -12 14 -20M27 -9C20 -8 13 -9 7 -13M31 -3C33 -12 33 -18 30 -25"/><path d="M66 8C68 -4 74 -12 86 -20M73 -9C80 -8 87 -9 93 -13M69 -3C67 -12 67 -18 70 -25"/></g>' +
    '<path fill="#a9713c" stroke="#5b3517" stroke-width="2" d="M24 14C14 4 4 6 -2 13C4 23 15 25 24 20ZM76 14C86 4 96 6 102 13C96 23 85 25 76 20Z"/><path fill="#f2b8a0" d="M18 15C12 10 6 11 2 14C7 19 13 20 18 18ZM82 15C88 10 94 11 98 14C93 19 87 20 82 18Z"/>',
  copos: '<path fill="#fff" stroke="#c9dcf0" stroke-width="1.5" d="M9 78C16 73 22 79 28 78C35 73 41 80 48 79C55 74 62 80 69 78C76 73 84 78 91 78C83 92 68 101 50 101C32 101 17 92 9 78Z"/>' +
    '<g fill="none" stroke="#1c5f9e" stroke-opacity=".55" stroke-width="4.6" stroke-linecap="round">' + _copo(12, 13, 14) + _copo(87, 8, 12) + _copo(97, 48, 10) + _copo(3, 52, 10) + '</g>' +
    '<g fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round">' + _copo(12, 13, 14) + _copo(87, 8, 12) + _copo(97, 48, 10) + _copo(3, 52, 10) + '</g>',
  barba_verde: _barba('#3fae49', '#23752c'),
  barba_blanca: _barba('#ffffff', '#c3ccd9')
};
/** Pone (o quita, con '') un adorno concreto sobre un círculo; siempre hay como mucho uno. */
export function ponerAdorno(el, a) {
  var old = el.querySelector('.nx-adorno');
  if (old) { if (old.getAttribute('data-ad') === a) return; old.remove(); }
  if (!DIBUJO[a] || ADORNOS.indexOf(a) < 0) return;
  var s = document.createElement('span');
  s.className = 'nx-adorno'; s.setAttribute('data-ad', a); s.setAttribute('aria-hidden', 'true');
  s.innerHTML = '<svg viewBox="0 0 100 100">' + DIBUJO[a] + '</svg>';
  el.appendChild(s);
}
export function pintarAdorno(el, nx) { ponerAdorno(el, adornoDe(nx)); }

// ---- Envío ----
function _ids() { return _getBLEContacts().map(_idDe).filter(function(nx) { return NX_RE.test(nx) && !isBlocked(nx); }); }
function _manda(nx, force) {
  if (!adornoTemporada() || !_mio.t || _ids().indexOf(nx) < 0) return;
  if (!_mio.a && !_mio.sent[nx]) return;                       // nunca vio ninguno: no hay nada que quitar
  if (_mio.a && _mio.s !== adornoTemporada()) return;          // era de otro año
  if (_mio.sent[nx] === _mio.t && !force) return;
  var id = _sendTextTo(nx, JSON.stringify({ type: 'nexo_act', act: 'ad', a: _mio.a, t: _mio.t }), '', true);
  if (!id) return;
  _outIds.set(id, nx);
  _mio.sent[nx] = _mio.t; _guardar();
  console.log('[ADORNO] ' + (_mio.a || 'ninguno') + ' → ' + nx); // i18n-ok: registro
}
/** El usuario elige su adorno ('' = ninguno). */
export function setMiAdorno(a) {
  var s = adornoTemporada();
  if (!s || (a && ADORNOS.indexOf(a) < 0) || a === adornoDe('me')) return false;
  _mio.a = a; _mio.s = s; _mio.t = Math.max(Date.now(), _mio.t + 1);
  _guardar();
  _repinta('me');
  _ids().forEach(function(nx) { _manda(nx); });
  return true;
}
/** Un contacto que me (re)agregó pide lo mío (acción «sq» con av): también el adorno. */
export function adornoPedido(nx) {
  nx = _normId(nx);
  var now = Date.now();
  if (!_mio.a || now - (_pedido.get(nx) || 0) < PIDE_MS) return;
  _pedido.set(nx, now);
  _manda(nx, true);
}
/** Llegó el adorno de un contacto (chat_actions._applyChatAction). */
export function aplicarAdorno(sender, act) {
  var nx = _normId(sender), a = act && act.a, t = Number(act && act.t), s = adornoTemporada();
  if (!NX_RE.test(nx) || typeof a !== 'string' || (a && ADORNOS.indexOf(a) < 0) || !(t > 0) || !s) return;
  t = Math.min(t, Date.now() + 60000);                         // con el reloj adelantado no bloquea los siguientes
  var l = _getBLEContacts(), c = l.find(function(x) { return _idDe(x) === nx; });
  if (!c || Number(c.adt) > t) return;                         // uno más viejo que el último no gana
  if (c.ad === a && c.adt === t && c.ads === s) return;
  c.ad = a; c.adt = t; c.ads = s;
  _saveBLEContacts(l);
  _repinta(nx);
}

// ---- Fecha: al acabar (o empezar) la temporada se repinta todo; nada se manda ----
function _mira() {
  var s = adornoTemporada();
  if (_temp !== null && s !== _temp) {
    _temp = s;
    _repinta('me');
    _getBLEContacts().forEach(function(c) { if (c.ad) _repinta(_idDe(c)); });
  }
  _temp = s;
  if (_timer) clearTimeout(_timer);
  var h = _hoy(), manana = new Date(h.getFullYear(), h.getMonth(), h.getDate() + 1);
  _timer = setTimeout(_mira, Math.max(1000, Math.min(manana - h + 500, MIRA_MS)));
}

export function adornoInit() {
  if (_started) return;
  _started = true;
  var pl = _pl();
  if (pl && typeof pl.loadFromFile === 'function') pl.loadFromFile({ filename: FILE }).then(function(r) {
    var o = r && r.exists && r.content ? JSON.parse(r.content) : null;
    if (!o || _mio.t || (o.a && ADORNOS.indexOf(o.a) < 0)) return;
    _mio = { a: o.a || '', s: String(o.s || ''), t: Number(o.t) || 0, sent: (o.sent && typeof o.sent === 'object') ? o.sent : {} };
    if (adornoDe('me')) _repinta('me');
  }).catch(function() {});
  _mira();
  document.addEventListener('visibilitychange', function() { if (document.visibilityState !== 'hidden') _mira(); });
  window.addEventListener('nexo:ble:peerReady', function(e) { var nx = _normId(e && e.detail && e.detail.nexoId); if (NX_RE.test(nx)) setTimeout(function() { _manda(nx); }, 4500); });
  window.addEventListener('nexo:ble:contactRemoved', function(e) { var nx = _normId(e && e.detail && e.detail.nexoId); if (_mio.sent[nx]) { delete _mio.sent[nx]; _guardar(); } });
  window.addEventListener('nexo:ble:contactAdded', function(e) { var nx = _normId(e && e.detail && e.detail.nexoId); if (_mio.sent[nx]) delete _mio.sent[nx]; setTimeout(function() { _manda(nx); }, 6000); });
  window.addEventListener('nexo:ble:ackStatus', function(e) {
    var d = e && e.detail, nx = d && _outIds.get(d.msgId);
    if (nx && (d.status === 'delivered' || d.status === 'read')) { _outIds.delete(d.msgId); vaultDeleteMessage(nx, d.msgId).catch(function() {}); }
  });
}

/** El «+» junto al círculo de Perfil (solo en temporada). circulo(el): pinta mi círculo en el; alCambiar(): se eligió otro. */
export function ponerBotonAdorno(caja, circulo, alCambiar) {
  if (!caja || !adornoTemporada()) return;
  var b = document.createElement('button');
  b.type = 'button'; b.id = 'nexo-ad-mas'; b.textContent = '+';
  b.setAttribute('aria-label', t('ad_titulo', 'Adorno de Navidad'));
  b.onclick = function(e) { e.stopPropagation(); alTocar('adorno_ui', function() { return import('./adorno_ui.js'); }, function(m) { if (caja.isConnected) m.abrirAdornos(circulo, alCambiar); }); };
  caja.appendChild(b);
}
