/**
 * busca_ajustes.js — F-165/F-166: «Que me encuentren» (Ajustes), las tarjetas de Chats y el aviso «Tu correo y tu número». Apagado (busca_puerto.js).
 * Diseño aprobado por el dueño el 26-12: todos aparecen desde el principio, sin interruptores; al encontrar a alguien se ven solo su nombre y su foto. PORQUÉ:
 * quien apaga un interruptor sin querer deja de ser encontrable y no se entera. Dejar de aparecer se confirma y queda a la vista en Chats mientras dure.
 */
import { t } from './i18n.js';
import { limpiaNombre } from './display_name.js';
import { personAvatar } from './person_avatar.js';
import { myAvatar } from './avatar.js';
import { _showToast } from './ble_helpers.js';
import { buscaOn, buscaPide } from './busca_puerto.js';
import { buscaAparezco, buscaAparecer, buscaMioElegido } from './busca_mio.js';

var CERRADA = 'nexo_busca_tarjeta';
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

/** La fila de Ajustes: [título, descripción]; null = apagado. */
export function buscaAjusteSec() { return buscaOn() ? [t('bg_aj', 'Que me encuentren'), t('bg_tar_t', 'Que te encuentren por tu correo o tu número')] : null; }
export function buscaAjusteHtml() { return buscaOn() ? '<div class="nx-set-pane" data-sec="busca"><div id="nx-bg-aj"></div></div>' : ''; }
export function buscaAjustePon(sheet) { if (buscaOn()) _panel(sheet.querySelector('#nx-bg-aj')); }

function _panel(host) {
  if (!host) return;
  host.textContent = ''; var av = _el('button', 'nx-bg-l', t('bg_av_t', 'Tu correo y tu número')); av.id = 'nx-bg-aviso'; av.onclick = buscaAviso;
  if (!buscaAparezco()) { host.append(_nadie('nx-card'), av); return; }
  var hueco = _el('div'), si = _el('div', 'nx-card nx-bg-tar'), ven = _el('div', 'nx-card nx-bg-tar'), yo = _el('div', 'nx-bg-yo'), d = _el('div', 'nx-bg-d'), x = _el('button', 'nx-bg-l', t('bg_dejar_l', 'Dejar de aparecer en las búsquedas'));
  si.append(_el('div', 'nx-bg-th', t('bg_si_t', 'Te pueden encontrar')), _el('p', '', t('bg_si', 'Quien ya tenga tu correo o tu número puede buscarte y mandarte una solicitud. Tú decides si la aceptas.')));
  d.append(_el('div', '', t('bg_ven_si', 'Tu nombre y tu foto')), _el('div', 'nx-bg-no', t('bg_ven_no', 'Nunca tu correo ni tu número')));
  yo.append(_yo(), d); ven.append(_el('div', 'nx-bg-th', t('bg_ven_t', 'Lo que ven al encontrarte')), yo);
  x.id = 'nx-bg-dejar-l'; x.onclick = _confirma; host.append(hueco, si, ven, x, av);
  var falta = function() { return _falta().then(function(l) { hueco.textContent = ''; si.hidden = l.length === 2; if (l.length) hueco.append(_tarjeta('nx-card', l, falta)); }); }; // sin haber elegido nada aún no se le puede encontrar
  falta();
}
/** Mi círculo, como lo ve quien me encuentra (busca_gente.js). */
function _yo() {
  var av = personAvatar('', limpiaNombre((window.bleInterface || {}).localDeviceName) || t('bg_sin_nombre', 'Sin nombre'), 40), f = myAvatar(); if (!f) return av;
  var i = _el('img'); i.alt = ''; i.src = f; av.textContent = ''; av.append(i); return av;
}
/** Cambia el ajuste y lo que se ve de él. Si no quedó guardado se dice y todo sigue como estaba. */
function _cambia(si, b) {
  b.disabled = true;
  return buscaAparecer(si).then(function(ok) { b.disabled = false; if (!ok) return _showToast(t('bg_no_ahora', 'Ahora no se pudo. Prueba otra vez en un momento.'), 'info'); _panel(document.getElementById('nx-bg-aj')); buscaTarjeta(); });
}
function _confirma() {
  if (document.getElementById('nx-bg-dejar')) return;
  var ov = _el('div'), h = _el('div', 'nx-bg-hoja'), tt = _el('div', 'nx-bg-th', t('bg_dejar_t', '¿Dejar de aparecer?')), si = _el('button', 'nx-bg-b g nx-bg-seguir', t('bg_seguir', 'Seguir apareciendo')), no = _el('button', 'nx-bg-b nx-bg-dejar', t('bg_dejar', 'Dejar de aparecer'));
  ov.id = 'nx-bg-dejar'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'nx-bg-dejar-t'); tt.id = 'nx-bg-dejar-t';
  si.onclick = function() { ov.remove(); }; ov.onclick = function(e) { if (e.target === ov) ov.remove(); }; no.onclick = function() { _cambia(false, no).then(function() { ov.remove(); }); };
  h.append(tt, _el('p', '', t('bg_dejar_d', 'Tus amigos ya no podrán encontrarte por tu correo ni por tu número. Tus contactos de ahora no cambian.')), si, no); ov.append(h); document.body.appendChild(ov);
}
/** Mientras no aparezca: en Ajustes y, fija, en Chats. */
function _nadie(cls) {
  var c = _el('div', cls + ' nx-bg-tar nx-bg-nadie'), b = _el('button', 'nx-bg-b g nx-bg-volver', t('bg_volver', 'Volver a aparecer')); b.onclick = function() { _cambia(true, b); };
  c.append(_el('div', 'nx-bg-th', t('bg_nadie_t', 'Nadie puede encontrarte')), _el('p', '', t('bg_nadie', 'No apareces al buscar tu correo ni tu número.')), b); return c;
}

/** Las clases para las que aún no se eligió con qué; [] si no se sabe o este teléfono no puede. */
function _falta() {
  return buscaPide('estado').then(function(e) { if (!e || !e.chip) return []; return ['correo', 'numero'].filter(function(x) { return !e[x]; }); });
}
function _tarjeta(cls, l, luego, cerrar) {
  var c = _el('div', cls + ' nx-bg-tar'), go = _el('button', 'nx-bg-b g nx-bg-elige', t('bg_elegir', 'Elegir'));
  c.append(_el('div', 'nx-bg-th', t('bg_tar_t', 'Que te encuentren por tu correo o tu número')), _el('p', '', t('bg_tar_1', 'Falta un paso: elegir tu cuenta de Google y tu número.')), _el('p', '', t('bg_tar_2', 'Se verán tu nombre y tu foto, nunca tu correo ni tu número.')), go);
  go.onclick = async function() { go.disabled = true; for (var i = 0; i < l.length; i++) await buscaPide('elige', { clase: l[i] }); go.disabled = false; buscaMioElegido(); luego(); };
  if (cerrar) { var z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = cerrar; c.append(z); }
  return c;
}

/** En Chats, arriba de la lista: que no aparezco (no se cierra) o el paso que falta (se cierra una vez y no vuelve: sigue en Ajustes). */
export function buscaTarjeta() {
  var ya = document.getElementById('nx-bg-tarjeta'), q = function() { var x = document.getElementById('nx-bg-tarjeta'); if (x) x.remove(); };
  var cerrada = false; try { cerrada = localStorage.getItem(CERRADA) === '1'; } catch (e) {}
  if (buscaOn() && !buscaAparezco()) { var v = document.getElementById('contacts-view'); q(); if (!v) return Promise.resolve(false); var n = _nadie('nx-bg-chats'); n.id = 'nx-bg-tarjeta'; v.insertBefore(n, v.firstChild); return Promise.resolve(true); }
  if (!buscaOn() || cerrada) { if (ya) q(); return Promise.resolve(false); }
  return _falta().then(function(l) {
    if (!buscaAparezco()) return true; // cambió mientras se miraba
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
    _el('p', '', t('bg_av_3', 'Quien ya tenga tu correo o tu número puede buscarte y ver solo tu nombre y tu foto. Puedes dejar de aparecer cuando quieras en Ajustes.')));
  var z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = function() { ov.remove(); }; c.append(z); ov.append(h, c); document.body.appendChild(ov);
}
/** En la solicitud: por dónde me buscó. */
export function buscaReq(req, info) {
  if (!buscaOn() || (req.bc !== 'correo' && req.bc !== 'numero')) return;
  var d = _el('div', 'ble-req-busca', req.bc === 'correo' ? t('bg_te_correo', 'Te buscó por tu correo') : t('bg_te_numero', 'Te buscó por tu número')); d.style.cssText = 'font-size:12px;color:var(--nx-muted);margin-top:2px;';
  var r = _el('div', 'ble-req-rech', t('bg_rech', 'Rechazar no avisa a {name}.').replace('{name}', function() { return req.name || String(req.id || '').toUpperCase(); })); r.style.cssText = d.style.cssText + 'white-space:normal;';
  info.append(d, r);
}
