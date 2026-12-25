/**
 * NEXO — D-17: cuánta gente con Nexbeat hay cerca, y saludarla si se quiere.
 *  - La pastilla de encima de la lista de chats dice cuántos hay por Bluetooth AHORA. Solo lee lo que la app ya sabe (enlaces, avisos
 *    oídos y teléfonos encontrados): no escanea ni pregunta nada, y sin nadie cerca no sale.
 *  - Al tocarla: mis contactos que están cerca. De quien no es contacto, solo cuántos son: ni nombre ni foto (coordinación 25-12); para
 *    agregarlos, «Agregar» abre el panel de siempre.
 *  - Saludo: apagado de fábrica y solo entre contactos que lo tengan encendido LOS DOS. Es una acción oculta ('hola'), cifrada como todas: quien
 *    lo tiene apagado no ve nada ni contesta, y quien lo ve lo confirma («Saludado»).
 */
import { t } from './i18n.js';
import { _getBLEContacts, _normId, _isBLEContact, _showToast } from './ble_helpers.js';
import { nearInfo } from './find_near.js';
import { isBlocked } from './bloqueo.js';
import { openSheet } from './chat_sheet.js';
import { personAvatar } from './person_avatar.js';
import { _sendTextTo } from './send.js';

export var CERCA_VISTO_MS = 6 * 60000;        // sin enlace se le cuenta hasta 6 min después de oírlo: sin internet se busca cada 5 (scan_cal.js)
var REPASO_MS = 5000, OTRA_VEZ_MS = 10 * 60000; // un saludo por persona cada 10 min, al mandarlo y al verlo
var VIEJO_MS = 10 * 60000;                    // uno que llega tarde ya no se enseña; es también lo que se aguanta de reloj desajustado, como en las solicitudes
var K_SI = 'nexbeat_saludos', HOLA = '👋', ID = 'nx-cerca-hoja';
var _ya = new Map(), _visto = new Map(), _tick = null, _prisa = null; // _ya: contacto → { at, ok }; _visto: contacto → cuándo se enseñó el suyo
var _oido = new Map(), _espera = new Map();   // _oido: desconocido → última vez oído (cada búsqueda vacía foundDevices); _espera: saludos con la app oculta o bloqueada

function _ventana() { return typeof window.NEXO_CERCA_MS === 'number' ? window.NEXO_CERCA_MS : CERCA_VISTO_MS; } // pruebas
function _aLaVista() { return document.visibilityState !== 'hidden' && !document.getElementById('nexo-lock'); }
function _bi() { return window.bleInterface || null; }
export function saludosSi() { try { return localStorage.getItem(K_SI) === '1'; } catch (e) { return false; } }
export function ponSaludos(si) { try { localStorage.setItem(K_SI, si ? '1' : '0'); } catch (e) {} }

function _oye(bi) {
  [bi.foundDevices, bi._recentFound].forEach(function(m) { if (m) m.forEach(function(d) {
    var nx = _normId(d && d.deviceUUID), at = (d && d.lastSeen) || 0;
    if (nx && at > (_oido.get(nx) || 0) && nx !== _normId(bi.localNexoId)) _oido.set(nx, at);
  }); });
}
/** Quién hay cerca ahora: { amigos: [{ nx, name }], otros: cuántos no son contactos }. */
export function cercanos(now) {
  var bi = _bi(), out = { amigos: [], otros: 0 }, hay = {}; now = now || Date.now();
  if (!bi) return out;
  _getBLEContacts().forEach(function(c) {
    var nx = _normId(c.nexoId || c.deviceUUID);
    if (!nx || hay[nx]) return;
    hay[nx] = 1;
    if (isBlocked(nx)) return;
    var v = now - nearInfo(nx, now).lastAt < _ventana();
    try { v = v || !!bi._bleReadyFor(nx); } catch (e) {} // el enlace Bluetooth, aunque se hable por otro camino
    if (v) out.amigos.push({ nx: nx, name: c.name || nx.toUpperCase() });
  });
  _oye(bi);
  _oido.forEach(function(at, nx) {
    if (now - at > _ventana()) { _oido.delete(nx); return; }
    if (!hay[nx] && !isBlocked(nx)) out.otros++;
  });
  return out;
}
function _cuantos(n) { return n === 1 ? t('pri_cerca_uno', '1 persona con Nexbeat cerca de ti') : t('pri_cerca_n', '{n} personas con Nexbeat cerca de ti').replace('{n}', String(n)); }

function _manda(nx, ok) { return _sendTextTo(nx, JSON.stringify(ok ? { type: 'nexo_act', act: 'hola', ok: 1 } : { type: 'nexo_act', act: 'hola', ts: Date.now() }), '', true); }
function _reciente(nx) { var y = _ya.get(nx); return y && Date.now() - y.at < OTRA_VEZ_MS ? y : null; }
/** Un 👋 a un contacto. false = no se mandó (lo tengo apagado, no es contacto o se le saludó hace menos de 10 min). */
export function saluda(nx) {
  nx = _normId(nx);
  if (!saludosSi() || !_isBLEContact(nx) || isBlocked(nx) || _reciente(nx) || !_manda(nx)) return false;
  _ya.set(nx, { at: Date.now(), ok: false });
  return true;
}
/** Llegó un saludo, o la confirmación del mío (chat_actions._applyChatAction). */
export function saludoLlega(sender, act) {
  var nx = _normId(sender), c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; }), now = Date.now();
  if (!c || isBlocked(nx)) return;
  if (act.ok) { var y = _reciente(nx); if (y) { y.ok = true; _pintaHoja(); } return; }
  if (!saludosSi() || !(Math.abs(now - Number(act.ts)) < VIEJO_MS)) return;
  if (!_aLaVista()) { _espera.set(nx, act); return; } // se enseña, y se confirma, cuando lo pueda ver
  if (now - (_visto.get(nx) || 0) < OTRA_VEZ_MS) { _manda(nx, true); return; } // repetido (reinició la app): ya lo vio
  _visto.set(nx, now);
  _showToast(t('cer_te_saluda', '👋 {name} te saluda').replace('{name}', function() { return c.name || nx.toUpperCase(); }), 'info');
  _manda(nx, true);
}

function _fila(p, si) {
  var row = document.createElement('div'); row.className = 'nx-cerca-fila';
  var n = document.createElement('span'); n.className = 'nx-cerca-nom'; n.textContent = p.name;
  row.append(personAvatar(p.nx, p.name, 40), n);
  if (si) {
    var y = _reciente(p.nx), b = _boton(!y ? t('cer_saludar', 'Saludar') + ' ' + HOLA : y.ok ? t('cer_saludado', 'Saludado') : t('cer_mandado', 'Enviado'), function() { saluda(p.nx); _pintaHoja(); });
    b.disabled = !!y; row.appendChild(b);
  }
  return row;
}
function _boton(txt, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = 'nx-cerca-btn'; b.textContent = txt; b.onclick = fn; return b; }
function _pintaHoja() {
  var box = document.getElementById(ID), l = box && box.querySelector('.nx-cerca-lista');
  if (!l) return;
  var c = cercanos(), si = saludosSi(), firma = JSON.stringify([si, c.otros, c.amigos.map(function(p) { return [p.nx, p.name, _reciente(p.nx)]; })]);
  if (l._firma === firma) return; // sin cambios no se rehace: un botón no se va debajo del dedo
  l._firma = firma; l.textContent = '';
  c.amigos.forEach(function(p) { l.appendChild(_fila(p, si)); });
  if (c.otros) {
    var row = document.createElement('div'); row.className = 'nx-cerca-fila nx-cerca-otros';
    var n = document.createElement('span'); n.className = 'nx-cerca-nom'; n.textContent = t('cer_otros', 'Sin agregar: {n}').replace('{n}', String(c.otros));
    row.append(n, _boton(t('pri_cerca_add', 'Agregar'), function() {
      box.remove();
      var bi = _bi(); if (bi && bi.elements && bi.elements.panel && !bi.elements.panel.classList.contains('active')) bi.togglePanel();
    }));
    l.appendChild(row);
  }
  if (!l.firstChild) { var v = document.createElement('div'); v.className = 'nx-sheet-note'; v.textContent = t('pri_c_cerca2_s', 'Todavía no hay nadie con Nexbeat a tu lado. En cuanto llegue alguien lo verás aquí, aunque no haya internet.'); l.appendChild(v); }
}
export function abreCercanos() {
  var box = openSheet(ID, t('pri_c_cerca2', 'Cerca de ti'), '', []), s = box.querySelector('.nx-chat-sheet-body');
  s.classList.add('nx-sheet-tall');
  var l = document.createElement('div'); l.className = 'nx-cerca-lista';
  var op = document.createElement('label'); op.className = 'nx-cerca-hola';
  var c = document.createElement('input'); c.type = 'checkbox'; c.checked = saludosSi(); c.onchange = function() { ponSaludos(c.checked); _pintaHoja(); };
  var tx = document.createElement('span'), sb = document.createElement('span'); tx.textContent = t('cer_opcion', 'Saludos entre contactos');
  sb.className = 'nx-sheet-sub'; sb.textContent = t('cer_opcion_s', 'Solo se ven si los dos los tienen encendidos.'); tx.appendChild(sb);
  op.append(c, tx); s.append(l, op);
  _pintaHoja();
  return box;
}

function _total(c) { return c.amigos.length + c.otros; }
function _pinta() {
  if (_espera.size && _aLaVista()) { var l0 = Array.from(_espera); _espera.clear(); l0.forEach(function(x) { saludoLlega(x[0], x[1]); }); }
  if (document.visibilityState === 'hidden' || document.body.classList.contains('chat-view-active')) return;
  _pintaHoja();
  var list = document.getElementById('main-contacts-list'), host = list && list.parentNode, p = document.getElementById('nx-cerca');
  if (!host) return;
  // con la lista vacía ya lo dice su tarjeta «Cerca de ti» (primeros.js); buscando en la lista, estorba
  var n = list.classList.contains('nx-vacia') || host.classList.contains('nx-cs-filtering') ? 0 : _total(cercanos());
  if (!n) { if (p) p.remove(); return; }
  if (!p) {
    p = document.createElement('button'); p.id = 'nx-cerca'; p.type = 'button'; p.className = 'nx-cerca-pill';
    p.onclick = abreCercanos;
    host.insertBefore(p, list);
  }
  var s = _cuantos(n); if (p.textContent !== s) p.textContent = s;
}

function _pronto() { if (!_prisa) _prisa = setTimeout(function() { _prisa = null; _pinta(); }, 100); }
export function cercanosInstall() {
  if (_tick) return;
  _tick = setInterval(_pinta, REPASO_MS);
  window.NEXO_saludoLlega = saludoLlega; // pruebas (tests/sim/cercanos.js)
  ['nexo:ble:linkChange', 'nexo:ble:contactAdded', 'nexo:ble:closeChat', 'visibilitychange'].forEach(function(e) { (e === 'visibilitychange' ? document : window).addEventListener(e, _pronto); });
  _pinta();
}
