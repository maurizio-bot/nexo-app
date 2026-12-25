/**
 * NEXO — D-17: cuánta gente con Nexbeat hay cerca, y saludarla si se quiere.
 *  - La pastilla de encima de la lista de chats dice cuántos hay por Bluetooth AHORA. Solo lee lo que la app ya sabe (enlaces, avisos
 *    oídos y teléfonos encontrados): no escanea ni pregunta nada, y sin nadie cerca no sale.
 *  - Al tocarla: quiénes son. A un contacto, «Saludar» le manda un 👋 como un mensaje suyo cualquiera (cifrado). A quien no lo es solo se
 *    le puede pedir agregarlo, como en «Agregar»: nadie recibe nada de un desconocido. El 👋 a él es opcional, viene apagado y sale
 *    cuando acepta.
 */
import { t } from './i18n.js';
import { _getBLEContacts, _normId, _niceName, _isBLEContact } from './ble_helpers.js';
import { nearInfo } from './find_near.js';
import { isBlocked } from './bloqueo.js';
import { conNombre } from './display_name.js';
import { openSheet } from './chat_sheet.js';
import { personAvatar } from './person_avatar.js';
import { _sendTextTo } from './send.js';

export var CERCA_VISTO_MS = 60000;            // a un desconocido se le cuenta hasta 1 min después de oírlo
var REPASO_MS = 5000, OTRA_VEZ_MS = 10 * 60000; // un saludo por persona cada 10 min
var DEBO_MS = 7 * 86400000, K_DEBO = 'nexbeat_saludo_debo', HOLA = '👋', ID = 'nx-cerca-hoja';
var _ya = new Map(), _conHola = false, _tick = null;

function _bi() { return window.bleInterface || null; }
function _debo() { try { var o = JSON.parse(localStorage.getItem(K_DEBO) || '{}'); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; } }
function _guarda(o) { try { localStorage.setItem(K_DEBO, JSON.stringify(o)); } catch (e) {} }

/** Quién hay cerca ahora: [{ nx, name, contacto, id }], los contactos primero. */
export function cercanos(now) {
  var bi = _bi(), out = [], hay = {}; now = now || Date.now();
  if (!bi) return out;
  _getBLEContacts().forEach(function(c) {
    var nx = _normId(c.nexoId || c.deviceUUID);
    if (!nx || hay[nx]) return;
    hay[nx] = 1;
    if (isBlocked(nx)) return;
    var v = nearInfo(nx, now).rssi !== null;
    try { v = v || bi.viasOf(nx).indexOf('bluetooth') >= 0; } catch (e) {}
    if (v) out.push({ nx: nx, name: c.name || nx.toUpperCase(), contacto: true });
  });
  if (bi.foundDevices) bi.foundDevices.forEach(function(d, id) {
    var nx = _normId(d && d.deviceUUID);
    if (!nx || hay[nx] || isBlocked(nx) || now - (d.lastSeen || 0) > CERCA_VISTO_MS) return;
    hay[nx] = 1;
    out.push({ nx: nx, name: _niceName(d.name, d.deviceUUID), contacto: false, id: id });
  });
  return out;
}
function _cuantos(n) { return n === 1 ? t('pri_cerca_uno', '1 persona con Nexbeat cerca de ti') : t('pri_cerca_n', '{n} personas con Nexbeat cerca de ti').replace('{n}', String(n)); }

/** Un 👋 a un contacto. false = no se mandó (no es contacto, o se le saludó hace menos de 10 min). */
export function saluda(nx) {
  nx = _normId(nx);
  if (!_isBLEContact(nx) || isBlocked(nx) || Date.now() - (_ya.get(nx) || 0) < OTRA_VEZ_MS || !_sendTextTo(nx, HOLA, HOLA)) return false;
  _ya.set(nx, Date.now());
  return true;
}
function _agrega(p) {
  var bi = _bi(), hola = _conHola;
  conNombre(bi).then(function(ok) {
    if (!ok || !bi) return;
    if (hola) { var o = _debo(); o[p.nx] = Date.now(); _guarda(o); }
    bi._addNewDevice(p.id);
    _pintaHoja();
  }).catch(function() {});
}

function _fila(p) {
  var row = document.createElement('div'); row.className = 'nx-cerca-fila';
  var n = document.createElement('span'); n.className = 'nx-cerca-nom'; n.textContent = p.name;
  var b = document.createElement('button'); b.type = 'button'; b.className = 'nx-cerca-btn';
  if (p.contacto) {
    var ya = Date.now() - (_ya.get(p.nx) || 0) < OTRA_VEZ_MS;
    b.textContent = ya ? t('cer_saludado', 'Saludado') : t('cer_saludar', 'Saludar') + ' ' + HOLA; b.disabled = ya;
    b.onclick = function() { saluda(p.nx); _pintaHoja(); };
  } else { b.textContent = t('pri_cerca_add', 'Agregar'); b.onclick = function() { _agrega(p); }; }
  row.append(personAvatar(p.nx, p.name, 40), n, b);
  return row;
}
function _pintaHoja() {
  var box = document.getElementById(ID), l = box && box.querySelector('.nx-cerca-lista');
  if (!l) return;
  var ps = cercanos(), firma = JSON.stringify(ps.map(function(p) { return [p.nx, p.name, p.contacto, p.id, Date.now() - (_ya.get(p.nx) || 0) < OTRA_VEZ_MS]; }));
  if (l._firma === firma) return; // sin cambios no se rehace: un botón no se va debajo del dedo
  l._firma = firma; l.textContent = '';
  ps.forEach(function(p) { l.appendChild(_fila(p)); });
  if (!ps.length) { var v = document.createElement('div'); v.className = 'nx-sheet-note'; v.textContent = t('pri_c_cerca2_s', 'Todavía no hay nadie con Nexbeat a tu lado. En cuanto llegue alguien lo verás aquí, aunque no haya internet.'); l.appendChild(v); }
  box.querySelector('.nx-cerca-hola').hidden = !ps.some(function(p) { return !p.contacto; });
}
export function abreCercanos() {
  _conHola = false;
  var box = openSheet(ID, t('pri_c_cerca2', 'Cerca de ti'), '', []), s = box.querySelector('.nx-chat-sheet-body');
  s.classList.add('nx-sheet-tall');
  var l = document.createElement('div'); l.className = 'nx-cerca-lista';
  var op = document.createElement('label'); op.className = 'nx-cerca-hola';
  var c = document.createElement('input'); c.type = 'checkbox'; c.onchange = function() { _conHola = c.checked; };
  var tx = document.createElement('span'); tx.textContent = t('cer_al_aceptar', 'Al agregar, mandarle un 👋 cuando acepte');
  op.append(c, tx); s.append(l, op);
  _pintaHoja();
  return box;
}

function _pinta() {
  if (document.visibilityState === 'hidden') return;
  _pintaHoja();
  var list = document.getElementById('main-contacts-list'), host = list && list.parentNode, p = document.getElementById('nx-cerca');
  if (!host) return;
  // con la lista vacía ya lo dice su tarjeta «Cerca de ti» (primeros.js); buscando en la lista, estorba
  var n = list.classList.contains('nx-vacia') || host.classList.contains('nx-cs-filtering') ? 0 : cercanos().length;
  if (!n) { if (p) p.remove(); return; }
  if (!p) {
    p = document.createElement('button'); p.id = 'nx-cerca'; p.type = 'button'; p.className = 'nx-cerca-pill';
    p.onclick = abreCercanos;
    host.insertBefore(p, list);
  }
  var s = _cuantos(n); if (p.textContent !== s) p.textContent = s;
}

export function cercanosInstall() {
  if (_tick) return;
  _tick = setInterval(_pinta, REPASO_MS);
  ['nexo:ble:linkChange', 'nexo:ble:contactAdded', 'nexo:ble:closeChat', 'visibilitychange'].forEach(function(e) { (e === 'visibilitychange' ? document : window).addEventListener(e, function() { setTimeout(_pinta, 0); }); });
  window.addEventListener('nexo:ble:reqAccepted', function(e) {
    var nx = _normId((e && e.detail && e.detail.id) || ''), o = _debo(), at = nx && o[nx];
    if (!at) return;
    delete o[nx]; _guarda(o);
    if (Date.now() - at < DEBO_MS) setTimeout(function() { saluda(nx); }, 0); // ya es contacto: se agregó antes de este aviso
  });
  _pinta();
}
