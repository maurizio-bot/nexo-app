/**
 * F-104 — la señal en pantalla: los renglones de la solicitud (aviso, desde cuándo tiene cuenta y contactos en común) y lo que se dice al
 * bloquear y al desbloquear. Avisa, nunca bloquea; lo que no se sabe no se pone. Lo de dentro está en src/core/senal/.
 */
import { t } from './i18n.js';
import { fechaDe } from '../core/senal/servicio.js';
import { puedeSenalar, senala, senalada, senalado } from '../core/senal/senalar.js';
import { _getBLEContacts, _vaultLoadMessages } from './ble_helpers.js';

function _n(id) { return String(id || '').toLowerCase().trim(); }
function _num(n, k0, d0, k1, d1, k, d) { return n === 0 ? t(k0, d0) : n === 1 ? t(k1, d1) : t(k, d).replace('{n}', String(n)); }

function _fecha(f) { return f === null ? '' : f === 'nose' ? t('senal_nose', 'No se sabe desde cuándo tiene cuenta') : _num(f, 'senal_hoy', 'Cuenta creada hoy', 'senal_dia', 'Cuenta creada hace 1 día', 'senal_dias', 'Cuenta creada hace {n} días'); }
function _comun(n) { return n === null ? '' : _num(n, 'senal_com0', 'Sin contactos en común', 'senal_com1', '1 contacto en común', 'senal_com', '{n} contactos en común'); }

function _linea(caja, cls, color, texto) {
  if (!texto) return;
  var d = document.createElement('div'); d.className = cls; d.style.cssText = 'font-size:12px;margin-top:3px;white-space:normal;color:' + color + ';';
  d.textContent = texto; caja.appendChild(d);
}
var _hablado = new Map(); // nx → ¿hay mensajes suyos guardados? (se mira una vez; mientras no se sabe, no se pone la fecha)
/** A quien ya es contacto o ya habló conmigo no se le pone desde cuándo tiene cuenta. */
function _conocido(id, alSaber) {
  if (_getBLEContacts().some(function(c) { return _n(c.nexoId || c.deviceUUID) === id; })) return true;
  if (!_hablado.has(id)) {
    if (_hablado.size > 200) _hablado.clear();
    _hablado.set(id, true);
    Promise.resolve(_vaultLoadMessages(id)).then(function(l) { return !!(l && l.length); }, function() { return false; }).then(function(si) { _hablado.set(id, si); if (!si) alSaber(); });
  }
  return _hablado.get(id);
}
function _pinta(caja, net, req, alSaber) {
  caja.textContent = '';
  if (senalada(net, req, alSaber)) _linea(caja, 'ble-req-senal', '#ffb74d', t('senal_aviso', 'Tres personas o más señalaron esta cuenta. Confirma quién es antes de aceptar.'));
  _linea(caja, 'ble-req-datos', 'var(--nx-muted)', [_conocido(_n(req.id), alSaber) ? '' : _fecha(fechaDe(req, alSaber)), _comun(net.comunDe(req))].filter(Boolean).join(' · '));
}

/** Los renglones de la solicitud. Al saberse algo se cambian solo ellos, en la lista y en el panel: no se repinta nada más. */
export function senalRenglones(self, req, info) {
  var net = self.net; if (!net || typeof net.comunDe !== 'function' || req.acc || req.msg) return;
  var caja = document.createElement('div'), id = _n(req.id); caja.className = 'ble-req-info'; caja.dataset.nx = id;
  _pinta(caja, net, req, function _supo() {
    if (!document) return; // la respuesta llegó con la página ya cerrada: no hay renglones que cambiar
    document.querySelectorAll('.ble-req-info').forEach(function(c) { if (c.dataset.nx === id) _pinta(c, net, req, _supo); });
  });
  info.appendChild(caja);
}

/** Antes de bloquear a `nx`: su vale, si se le puede señalar (el de su solicitud, que al bloquear se va, o el que se quedó con el contacto). */
export function senalVale(nx) {
  var bi = typeof window !== 'undefined' && window.bleInterface, id = _n(nx); if (!bi || !bi.net || typeof bi.net.me !== 'function') return null;
  var de = function(l, k) { return ((l || []).find(function(x) { return _n(x[k] || x.deviceUUID) === id; }) || {}).va; };
  return [typeof bi._reqStore === 'function' && de(bi._reqStore('nexo_req_in'), 'id'), de(_getBLEContacts(), 'nexoId')].find(function(va) { return va && puedeSenalar(va); }) || null;
}
export function senalPon(nx, va) { senala(nx, va).catch(function(e) { console.warn('[SENAL] ' + ((e && e.message) || e)); }); } // i18n-ok: registro
export function senalNota() { return '\n\n' + t('senal_nota', 'Si además señalas y lo hacen tres personas, quien reciba una solicitud suya verá un aviso. No se dice quién señaló. Solo tú puedes quitar tu señal.'); }
/** Al desbloquear, solo si la señalé: '' si no. */
export function senalQuitara(nx) { return senalado(nx) ? '\n\n' + t('senal_quitara', 'También se quitará tu señal.') : ''; }
export function senalQuito(nx) { return senalado(nx) ? '. ' + t('senal_quito', 'Se quitó tu señal.') : ''; }
