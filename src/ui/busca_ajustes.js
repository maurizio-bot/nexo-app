/**
 * busca_ajustes.js — F-165/F-166: «Tu correo y tu número» (Ajustes), la tarjeta de Chats y el aviso. Apagado (busca_puerto.js).
 * Dueño 27-12: sin opción de ocultarse («no es una cuestión que el usuario pueda decidir»: a quien se quita nadie lo encuentra). Al encontrar a
 * alguien se ven su nombre, su foto y una parte del número o del correo con que se le buscó.
 */
import { nombreO } from './i18n.js'; // F-222
import { t } from './i18n.js';
import { limpiaNombre } from './display_name.js';
import { personAvatar } from './person_avatar.js';
import { myAvatar } from './avatar.js';
import { buscaOn, buscaPide } from './busca_puerto.js';
import { buscaMioElegido } from './busca_mio.js';

var CERRADA = 'nexo_busca_tarjeta', _dominio = false; // _dominio: el último correo elegido no es de los que Google responde
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

/** La fila de Ajustes: [título, descripción]; null = apagado. */
export function buscaAjusteSec() { return buscaOn() ? [t('bg_av_t', 'Tu correo y tu número'), t('bg_tar_t', 'Que te encuentren por tu correo o tu número')] : null; }
export function buscaAjusteHtml() { return buscaOn() ? '<div class="nx-set-pane" data-sec="busca"><div id="nx-bg-aj"></div></div>' : ''; }
export function buscaAjustePon(sheet) { if (buscaOn()) _panel(sheet.querySelector('#nx-bg-aj')); }

function _panel(host) {
  if (!host) return;
  host.textContent = ''; var av = _el('button', 'nx-bg-l', t('bg_av_t', 'Tu correo y tu número')); av.id = 'nx-bg-aviso'; av.onclick = buscaAviso;
  var hueco = _el('div'), si = _el('div', 'nx-card nx-bg-tar'), ven = _el('div', 'nx-card nx-bg-tar'), yo = _el('div', 'nx-bg-yo'), d = _el('div', 'nx-bg-d');
  si.append(_el('div', 'nx-bg-th', t('bg_si_t', 'Te pueden encontrar')), _el('p', '', t('bg_si', 'Quien ya tenga tu correo o tu número puede buscarte y mandarte una solicitud. Tú decides si la aceptas.')));
  d.append(_el('div', '', t('bg_ven_si', 'Tu nombre y tu foto')), _el('div', 'nx-bg-no', t('bg_ven_no', 'Solo una parte de tu correo o tu número')));
  yo.append(_yo(), d); ven.append(_el('div', 'nx-bg-th', t('bg_ven_t', 'Lo que ven al encontrarte')), yo);
  host.append(hueco, si, ven, av);
  var falta = function() { return _falta().then(function(l) { hueco.textContent = ''; si.hidden = l.length === 2; if (l.length) hueco.append(_tarjeta('nx-card', l, falta)); }); }; // sin haber elegido nada aún no se le puede encontrar
  falta();
}
/** Mi círculo, como lo ve quien me encuentra (busca_gente.js). */
function _yo() {
  var av = personAvatar('', limpiaNombre((window.bleInterface || {}).localDeviceName) || t('bg_sin_nombre', 'Sin nombre'), 40), f = myAvatar(); if (!f) return av;
  var i = _el('img'); i.alt = ''; i.src = f; av.textContent = ''; av.append(i); return av;
}
/** Las clases para las que aún no se eligió con qué; [] si no se sabe o este teléfono no puede. */
function _falta() {
  return buscaPide('estado').then(function(e) { if (!e || !e.chip) return []; return ['correo', 'numero'].filter(function(x) { return !e[x]; }); });
}
function _tarjeta(cls, l, luego, cerrar) {
  var c = _el('div', cls + ' nx-bg-tar'), go = _el('button', 'nx-bg-b g nx-bg-elige', t('bg_elegir', 'Elegir'));
  c.append(_el('div', 'nx-bg-th', t('bg_tar_t', 'Que te encuentren por tu correo o tu número')), _el('p', '', t('bg_tar_1', 'Falta un paso: elegir tu cuenta de Google y tu número.')), _el('p', '', t('bg_tar_2', 'Se verán tu nombre, tu foto y solo una parte de tu correo o tu número.')), go);
  if (_dominio && l.indexOf('correo') >= 0) go.before(_el('p', 'nx-bg-dominio', t('bg_dominio', 'Con ese correo no se puede: por ahora solo sirve Gmail o el correo de una empresa con Google.')));
  go.onclick = async function() { go.disabled = true; for (var i = 0; i < l.length; i++) { var r = await buscaPide('elige', { clase: l[i] }); if (l[i] === 'correo') _dominio = !!r && r.por === 'dominio'; } go.disabled = false; buscaMioElegido(); luego(); };
  if (cerrar) { var z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = cerrar; c.append(z); }
  return c;
}

/** En Chats, arriba de la lista: el paso que falta (se cierra una vez y no vuelve: sigue en Ajustes). */
export function buscaTarjeta() {
  var ya = document.getElementById('nx-bg-tarjeta'), q = function() { var x = document.getElementById('nx-bg-tarjeta'); if (x) x.remove(); };
  var cerrada = false; try { cerrada = localStorage.getItem(CERRADA) === '1'; } catch (e) {}
  if (!buscaOn() || cerrada) { if (ya) q(); return Promise.resolve(false); }
  return _falta().then(function(l) {
    var host = document.getElementById('contacts-view'); q(); if (!l.length || !host) return false;
    var c = _tarjeta('nx-bg-chats', l, buscaTarjeta, function() { try { localStorage.setItem(CERRADA, '1'); } catch (e) {} q(); }); c.id = 'nx-bg-tarjeta';
    host.insertBefore(c, host.firstChild); return true;
  });
}

export function buscaAviso() {
  if (!buscaOn() || document.getElementById('nx-bg-av')) return;
  var ov = _el('div'); ov.id = 'nx-bg-av'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-labelledby', 'nx-bg-av-t');
  var h = _el('div', 'nx-page-title', t('bg_av_t', 'Tu correo y tu número')); h.id = 'nx-bg-av-t'; var c = _el('div', 'nx-bg-chats');
  c.append(_el('p', '', t('bg_av_1', 'Tu correo y tu número no son tu cuenta: tu cuenta vive en tu teléfono y puedes usar Nexbeat sin ellos. Tampoco pedimos ni subimos tu lista de contactos.')),
    _el('p', '', t('bg_av_2', 'Tu correo sirve para comprobar, con Google, que eres tú. Tu número sirve para que tus amigos y personas cercanas te encuentren.')),
    _el('p', '', t('bg_av_3', 'Para encontrarte hay que escribir tu correo o tu número completo. Verán tu nombre, tu foto y solo una parte de ese dato.')));
  var z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = function() { ov.remove(); }; c.append(z); ov.append(h, c); document.body.appendChild(ov);
}
/** En la solicitud: por dónde me buscó. */
export function buscaReq(req, info) {
  if (!buscaOn() || (req.bc !== 'correo' && req.bc !== 'numero')) return;
  var d = _el('div', 'ble-req-busca', req.bc === 'correo' ? t('bg_te_correo', 'Te buscó por tu correo') : t('bg_te_numero', 'Te buscó por tu número')); d.style.cssText = 'font-size:12px;color:var(--nx-muted);margin-top:2px;';
  var r = _el('div', 'ble-req-rech', t('bg_rech', 'Rechazar no avisa a {name}.').replace('{name}', function() { return nombreO(req.name); })); r.style.cssText = d.style.cssText + 'white-space:normal;';
  info.append(d, r);
}
