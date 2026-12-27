/**
 * enviadas.js — F-94 (dueño 23-12): la solicitud que mandé y aún no me aceptan SE VE en la lista de chats («Ana · Esperando que acepte»).
 * Antes la lista decía «Eres de los primeros en Nexbeat», como si no hubiera salido nada. Al aceptar, la fila deja paso al chat normal y,
 * si la solicitud fue por la invitación de un amigo, ese chat se abre con el saludo sugerido, una sola vez (primeros.js).
 * Los datos son los de siempre (nexo_req_out, ble_links.js): aquí solo se dibujan. El nombre es el que traía el enlace: sin comprobar.
 */
import { t } from './i18n.js';
import { personAvatar } from './person_avatar.js';
import { _showInfoToast } from './ui_bits.js';
import { _tarjeta } from './fenix_pregunta_ui.js';
import { cancelaSolicitud } from './req_cancela.js';
import { isBlocked } from './bloqueo.js';
import { solicitudCaducada, solicitudOlvidada } from '../core/solicitud_dias.js';

var MAX = 3; // las 3 más recientes: no empujan los chats fuera de la pantalla. A los 3 días la solicitud caduca, la fila lo dice otros 3 y se quita (F-176)
var K_SALUDO = 'nexbeat_saludo';

/** Las que siguen esperando: ni contactos, ni bloqueados, ni olvidadas (6 días). */
export function enviadasVivas(out, esContacto, ahora) {
  return (out || []).filter(function(o) { return o && /^nx[0-9a-z]{8}$/.test(o.id) && !esContacto(o.id) && !isBlocked(o.id) && !!o.at && !solicitudOlvidada(o.at, ahora); });
}

/** Las filas, debajo de la guía y encima de los chats. Con la lista vacía, quita «Eres de los primeros» (invitar sigue). */
export function enviadasFilas(self, list, contactos, norm) {
  var ids = {};
  contactos.forEach(function(c) { ids[norm(c.nexoId || c.deviceUUID)] = 1; });
  var vivas = enviadasVivas(self._reqStore('nexo_req_out'), function(id) { return !!ids[id]; }, Date.now());
  document.querySelectorAll('#main-contacts-empty-msg .eh, #main-contacts-empty-msg .eb').forEach(function(e) { e.style.display = vivas.length ? 'none' : ''; });
  if (!list) return;
  vivas.slice(0, MAX).forEach(function(o) {
    var vencida = solicitudCaducada(o.at, Date.now()), quien = o.name || o.id.toUpperCase();
    var row = document.createElement('div');
    row.className = 'nx-enviada'; row.dataset.id = o.id; row.setAttribute('role', 'button');
    row.style.cssText = 'display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;opacity:.85;';
    var info = document.createElement('div'); info.style.cssText = 'flex:1;min-width:0;';
    var nm = document.createElement('div'); nm.className = 'ble-contact-name'; nm.style.cssText = 'overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    nm.textContent = quien;
    var sub = document.createElement('div'); sub.style.cssText = 'font-size:13px;color:var(--nx-muted);margin-top:2px;';
    sub.textContent = vencida ? t('env_caduco', 'Caducó sin respuesta. Toca para mandarla otra vez') : t('env_espera', 'Esperando que acepte');
    info.append(nm, sub);
    var no = document.createElement('button'); no.type = 'button'; no.className = 'nx-env-canc'; no.textContent = t('cancel');
    no.style.cssText = 'flex-shrink:0;min-height:44px;padding:0 14px;border-radius:12px;border:1px solid var(--nx-line);background:transparent;color:var(--nx-text);font:inherit;font-size:14px;cursor:pointer;';
    no.setAttribute('aria-label', t('env_canc_si', 'Cancelar solicitud') + ': ' + quien);
    no.onclick = function(e) { e.stopPropagation(); _pregunta(self, o.id, quien); };
    row.append(personAvatar(o.id, quien), info, no);
    if (vencida) row.onclick = function() {
      if (row.dataset.va) return; row.dataset.va = '1';
      self.reqOtraVez(o.id).then(function() { _showInfoToast(t('env_otra', 'Solicitud enviada otra vez a {name}.').replace('{name}', function() { return quien; })); self.renderContactsList(); }, function(e) { delete row.dataset.va; _showInfoToast((e && e.message) || t('env_fallo', 'No se pudo enviar. Prueba otra vez.')); });
    }; else row.onclick = function() { _showInfoToast(t('env_nota', 'Cuando {name} acepte tu solicitud, su chat aparece aquí.').replace('{name}', function() { return quien; })); };
    list.appendChild(row);
  });
}

// Dueño 27-12: me equivoqué de persona: se cancela, con una confirmación corta
function _pregunta(self, id, quien) {
  var pon = function(s) { return s.replace('{name}', function() { return quien; }); };
  _tarjeta('nx-env-aviso', pon(t('env_canc_q', '¿Cancelar la solicitud a {name}?')), [t('env_canc_s', 'Si aún no la contesta, también desaparece de su teléfono.')], [
    { label: t('ci_volver', 'Volver'), cls: 'env-no' },
    { label: t('env_canc_si', 'Cancelar solicitud'), primary: true, cls: 'env-si', go: function() {
      document.getElementById('nx-env-aviso').remove();
      if (cancelaSolicitud(self, id)) _showInfoToast(t('env_canc_ok', 'Solicitud cancelada.'));
      self.renderContactsList();
    } }
  ]);
}

function _ids() { try { var a = JSON.parse(localStorage.getItem(K_SALUDO) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
function _guarda(a) { try { if (a.length) localStorage.setItem(K_SALUDO, JSON.stringify(a.slice(0, 20))); else localStorage.removeItem(K_SALUDO); } catch (e) {} }
/** Salió la solicitud por la invitación de un amigo: su chat, la primera vez que se abra, lleva el saludo listo. */
export function saludoPendiente(id) { _guarda([id].concat(_ids().filter(function(x) { return x !== id; }))); }
/** ¿Le toca el saludo a este chat que se abre? Solo la primera vez. */
export function saludoToca(id) {
  var a = _ids(); if (a.indexOf(id) < 0) return false;
  _guarda(a.filter(function(x) { return x !== id; }));
  return true;
}
