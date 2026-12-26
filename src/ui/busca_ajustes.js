/**
 * busca_ajustes.js — F-165/F-166: «Que me encuentren» (Ajustes), la tarjeta de Chats para quien aún no eligió, y el aviso «Tu correo y tu número».
 * Apagado (busca_puerto.js). Poder buscarme y lo que se ve de mí son cosas separadas (dueño 24-12). Textos aprobados el 25-12.
 */
import { t } from './i18n.js';
import { buscaOn, buscaPide, buscaAjustes, buscaAjusta } from './busca_puerto.js';

var CERRADA = 'nexo_busca_tarjeta';
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

/** La fila de Ajustes: [título, descripción]; null = apagado. */
export function buscaAjusteSec() { return buscaOn() ? [t('bg_aj', 'Que me encuentren'), t('bg_tar_t', 'Que te encuentren por tu correo o tu número')] : null; }
export function buscaAjusteHtml() {
  if (!buscaOn()) return '';
  var f = function(k, txt) { return '<label class="nx-bg-sw"><span>' + txt + '</span><input type="checkbox" role="switch" data-bg="' + k + '"></label>'; };
  var c = function(h, x) { return '<div class="nx-card">' + (h ? '<div class="nx-h">' + h + '</div>' : '') + x + '</div>'; };
  return '<div class="nx-set-pane" data-sec="busca"><div id="nx-bg-falta"></div>' +
    c(t('bg_por', 'Pueden buscarme por'), f('porCorreo', t('bg_mi_correo', 'Mi correo')) + f('porNumero', t('bg_mi_numero', 'Mi número'))) +
    c(t('bg_se_ve', 'Al buscarme se ve'), f('nombre', t('bg_mi_nombre', 'Mi nombre')) + f('foto', t('bg_mi_foto', 'Mi foto')) + f('correo', t('bg_correo_m', 'Mi correo (a medias)')) + f('numero', t('bg_numero_m', 'Mi número (a medias)'))) +
    c('', '<div class="nx-sub">' + t('bg_aj_nota', 'Quien ya tenga tu correo o tu número puede buscarte y ver solo lo que esté encendido aquí. Para hablar contigo, tienes que aceptar su solicitud.') + '</div>' +
      '<button id="nx-bg-aviso" class="nx-btn" style="margin-top:12px;">' + t('bg_av_t', 'Tu correo y tu número') + '</button>') + '</div>';
}
export function buscaAjustePon(sheet) {
  if (!buscaOn()) return;
  var a = buscaAjustes(); sheet.querySelectorAll('[data-bg]').forEach(function(i) { var k = i.getAttribute('data-bg'); i.checked = !!a[k]; i.onchange = function() { buscaAjusta(k, i.checked); if (/^por/.test(k)) falta(); }; });
  var av = sheet.querySelector('#nx-bg-aviso'); if (av) av.onclick = buscaAviso;
  var hueco = sheet.querySelector('#nx-bg-falta');
  var falta = function() { return _falta().then(function(l) { if (!hueco) return; hueco.textContent = ''; if (l.length) hueco.append(_tarjeta('nx-card', l, falta)); }); };
  falta();
}

/** Las clases encendidas para las que aún no se eligió con qué; [] si no se sabe o este teléfono no puede. */
function _falta() {
  return buscaPide('estado').then(function(e) { if (!e || !e.chip) return []; var a = buscaAjustes(); return [['correo', a.porCorreo], ['numero', a.porNumero]].filter(function(x) { return x[1] && !e[x[0]]; }).map(function(x) { return x[0]; }); });
}
function _tarjeta(cls, l, luego, cerrar) {
  var c = _el('div', cls + ' nx-bg-tar'), go = _el('button', 'nx-bg-b g nx-bg-elige', t('bg_elegir', 'Elegir'));
  c.append(_el('div', 'nx-bg-th', t('bg_tar_t', 'Que te encuentren por tu correo o tu número')), _el('p', '', t('bg_tar_1', 'Falta un paso: elegir tu cuenta de Google y tu número.')), _el('p', '', t('bg_tar_2', 'Se verán tu nombre y tu foto. Lo cambias en Ajustes.')), go);
  go.onclick = async function() { go.disabled = true; for (var i = 0; i < l.length; i++) await buscaPide('elige', { clase: l[i] }); go.disabled = false; await buscaPide('ajustes', { a: buscaAjustes() }); luego(); };
  if (cerrar) { var z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = cerrar; c.append(z); }
  return c;
}

/** En Chats, arriba de la lista. Se cierra una vez y no vuelve: sigue en Ajustes. */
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
    _el('p', '', t('bg_av_3', 'Quien ya tenga tu correo o tu número puede buscarte y ver solo los datos que tú elijas. Puedes apagarlo cuando quieras en Ajustes.')));
  var z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = function() { ov.remove(); }; c.append(z); ov.append(h, c); document.body.appendChild(ov);
}
/** En la solicitud: por dónde me buscó. */
export function buscaReq(req, info) {
  if (!buscaOn() || (req.bc !== 'correo' && req.bc !== 'numero')) return;
  var d = _el('div', 'ble-req-busca', req.bc === 'correo' ? t('bg_te_correo', 'Te buscó por tu correo') : t('bg_te_numero', 'Te buscó por tu número')); d.style.cssText = 'font-size:12px;color:var(--nx-muted);margin-top:2px;';
  var r = _el('div', 'ble-req-rech', t('bg_rech', 'Rechazar no avisa a {name}.').replace('{name}', function() { return req.name || String(req.id || '').toUpperCase(); })); r.style.cssText = d.style.cssText + 'white-space:normal;';
  info.append(d, r);
}
