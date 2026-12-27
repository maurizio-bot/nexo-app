/**
 * ficha_id.js — F-222 (dueño 27-12): «Con su Nexbeat ID» en «Agregar contactos». Al escribir el ID (o su enlace) se ve quién es, con la MISMA tarjeta que
 * al buscar por correo o número (busca_gente.js), ANTES de mandar nada. Lo contesta el teléfono de esa persona (net_ficha.js), sin Google. Si no contesta
 * se dice y se puede mandar igual; cuando conteste, la tarjeta y la fila «Esperando que acepte» cambian solas (enviadas.js).
 */
import { t } from './i18n.js';
import { parseInvite } from './invite.js';
import { conNombre, limpiaNombre } from './display_name.js';
import { ofreceDesbloquear } from './bloqueo_ui.js';
import { isBlocked } from './bloqueo.js';
import { myProfile } from './profile_data.js';
import { presenciaOn } from './presencia_viva.js';
import { buscaFoto } from './busca_mio.js';
import { tarjetaPersona, tarjetaNada, parteNumero, partePon } from './busca_gente.js';
import { nombreO } from './sin_nombre.js';
import { fichaDe, fichaGuarda } from '../core/ficha_guardada.js';
import { fichaPuente, FICHA_FOTO_MAX, FICHA_REPITE } from '../net/net_ficha.js';

var ESPERA_MS = 8000; // lo normal es 1 o 2 s; pasado esto se dice que no contesta, y se sigue esperando

/** Lo mío que se contesta: mi nombre, mi foto, las 4 últimas cifras del número y las 2 primeras letras del correo. Lo vacío no va. */
export async function fichaMia() {
  var p = myProfile(), cifras = String(p.phone || '').replace(/\D/g, ''), c = String(p.email || ''), i = c.indexOf('@');
  return { nombre: limpiaNombre(p.name), tel: cifras.length >= 8 ? cifras.slice(-4) : '', co: i > 0 ? c.slice(0, i > 2 ? 2 : 1) : '', foto: await buscaFoto(FICHA_FOTO_MAX) };
}
// ---------- con la app detrás o cerrada (NetBgFicha.kt) ----------
function _nativo(que, mas) {
  var pl = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE; if (!pl || typeof pl.ficha !== 'function') return Promise.resolve(null);
  return Promise.resolve().then(function() { return pl.ficha(Object.assign({ que: que }, mas || {})); }).then(function(r) { return r || null; }, function() { return null; });
}
var _reloj = null, _dia = '', _ya = '';
async function _alNativo() {
  var net = (window.bleInterface || {}).net, r = net && typeof net.fichaPermite === 'function' ? await _nativo('llave') : null; if (!r || !r.rk) return;
  var f = await fichaMia(), hoy = new Date().toISOString().slice(0, 10), s = JSON.stringify([f, r.rk, presenciaOn(), net.me()]); if (_dia === hoy && _ya === s) return;
  var p = await net.fichaPermite(r.rk); if (!p) return;
  var ok = await _nativo('pon', Object.assign(p, { en: presenciaOn() ? 1 : 0, nm: _b64u(f.nombre), tel: f.tel, co: _b64u(f.co), foto: f.foto }));
  if (ok && ok.ok) { _dia = hoy; _ya = s; } else _dia = '';
}
function _b64u(s) { return btoa(Array.from(new TextEncoder().encode(s || ''), function(c) { return String.fromCharCode(c); }).join('')); }
/** Lo mío y su permiso, a la parte nativa: al arrancar, con cada cambio y un día sí y otro también (el permiso dura 30). Varios seguidos = uno. */
function _pronto() { clearTimeout(_reloj); _reloj = setTimeout(function() { _alNativo().catch(function(e) { console.warn('[FICHA] sin pasar a la parte nativa: ' + ((e && e.name) || 'error')); }); }, 600); }
if (typeof window !== 'undefined' && window.addEventListener) {
  ['nexo:me', 'nexo:presencia', 'nexo:perfil'].forEach(function(n) { window.addEventListener(n, _pronto); });
  window.addEventListener('nexo:avatar', function(e) { if (e && e.detail && e.detail.nx === 'me') _pronto(); });
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'visible') _pronto(); });
}

fichaPuente({
  mia: fichaMia, no: isBlocked, enLinea: presenciaOn,
  encola: function(o) { return _nativo('encola', o).then(function(r) { return !!r && r.ok === true; }); },
  llega: function(f) {
    var nombre = limpiaNombre(f.nombre), b = window.bleInterface;
    fichaGuarda({ id: f.id, pk: f.pk, nombre: nombre, tel: f.tel, co: limpiaNombre(f.co).slice(0, 2), foto: f.foto });
    if (b && typeof b._reqStore === 'function') { // la solicitud que ya mandé: su nombre, y su clave si no la trajo el enlace
      var l = b._reqStore('nexo_req_out'), o = l.find(function(x) { return x.id === f.id && !x.near; });
      if (o) { if (nombre) o.name = nombre; if (!o.k) o.k = f.pk; b._reqSave('nexo_req_out', l); }
      if (typeof b.renderContactsList === 'function') b.renderContactsList();
    }
    window.dispatchEvent(new CustomEvent('nexo:ficha', { detail: { id: f.id } }));
  }
});

export function fichaPon(self, panel) {
  var inp = panel.querySelector('#ble-addid-input'), ir = panel.querySelector('#ble-addid-btn'), nota = panel.querySelector('#ble-addid-note'), sale = panel.querySelector('#nx-id-sale');
  if (!inp || !ir || !sale) return null;
  var va = null, turno = 0; // va: { id (nx), code, x, reloj, env } lo que está en pantalla
  var di = function(txt, color) { nota.style.color = color || ''; nota.textContent = txt || ''; };
  var quita = function() { if (va) clearTimeout(va.reloj); va = null; sale.textContent = ''; };
  var aLaVista = function() { var v = sale.querySelector('.nx-bg-manda'); if (v && v.scrollIntoView) v.scrollIntoView({ block: 'nearest' }); };

  function manda(m) {
    var q = va; if (!q || q.env) return; q.env = 1; m.disabled = true; di(t('add_sending', 'Enviando solicitud…'));
    conNombre(self).then(function(ok) { if (!ok) return Promise.reject(null); return self.addByNexoId(q.id, q.code, q.x); }).then(function(res) {
      q.env = 2; if (va !== q) return; inp.value = ''; m.textContent = t('bg_enviada', 'Solicitud enviada'); var f = fichaDe(q.id) || {};
      di((res && res.cerca === 'falta' ? t('vieja_req', 'Solicitud enviada a {id}, pero puede que no le llegue: tu cuenta es de una versión anterior. Acércate a esa persona y abran «Agregar» en los dos teléfonos: le llegará sola.') : t('ble_req_sent', 'Solicitud enviada a {id}. Aparecerás cuando la acepte.')).replace(/\{id\}/g, function() { return nombreO(f.nombre); }), 'var(--nx-cyan)');
    }, function(e) {
      q.env = 0; if (va !== q) return; m.disabled = false; di(''); if (e === null) return;
      if (e && e.bloqueado) { ofreceDesbloquear(e.bloqueado); return; }
      di((e && e.message) || t('ble_req_fail', 'No se pudo enviar la solicitud.'), '#ff8a80');
    });
  }
  function boton() {
    var m = document.createElement('button'), ya = va.env === 2; m.className = 'nx-bg-b g nx-bg-manda'; m.disabled = !!va.env; m.textContent = ya ? t('bg_enviada', 'Solicitud enviada') : t('bg_enviar', 'Enviar solicitud');
    m.onclick = function() { manda(m); }; return m;
  }
  function pinta(f) {
    if (!va.env) di(''); sale.textContent = '';
    var c = tarjetaPersona(limpiaNombre(f.nombre) || t('bg_sin_nombre', 'Sin nombre'), f.foto, [f.tel && parteNumero(f.tel), f.co && partePon(f.co + '…@…'), t('req_name_unv', 'Nombre sin comprobar')]);
    c.append(boton(), cierra()); sale.append(c); aLaVista();
  }
  function cierra() { var z = document.createElement('button'); z.className = 'nx-bg-b nx-bg-cierra'; z.textContent = t('close', 'Cerrar'); z.onclick = function() { quita(); di(''); }; return z; }
  function noContesta() {
    if (!va || sale.querySelector('.nx-bg-p')) return; var f = fichaDe(va.id); if (f) { pinta(f); return; } // lo que contestó hace unos días
    if (!va.env) di(''); sale.textContent = '';
    var c = tarjetaNada([t('bg_nada_1', 'Si su teléfono está sin internet, sus datos saldrán aquí cuando se conecte.'), t('idf_igual', 'Puedes mandarle la solicitud igual.')]); c.append(boton(), cierra()); sale.append(c); aLaVista();
  }

  var busca = function() {
    var v = String(inp.value || '').trim().toUpperCase(), code = '', x = '', n = ++turno; if (!v) return;
    // si pegó un mensaje entero ("Agrégame… ID: NX…") o un enlace de invitación (3129), saca el ID y el código
    var inv = parseInvite(v); if (inv) { v = inv.id.toUpperCase(); code = inv.code; x = inv.x || ''; }
    // seguridad 07-12: lo del enlace que abrió la app (su clave y el secreto) si es el mismo ID y código
    if (!x && code && self._invX && self._invX.id === v && self._invX.code === code) x = self._invX.x;
    quita(); var no = self.addNoVale(v);
    if (no) { if (no.bloqueado) { di(''); ofreceDesbloquear(no.bloqueado); } else di(no.message, '#ff8a80'); return; }
    var q = va = { id: v.toLowerCase(), code: code, x: x, reloj: 0, env: 0 }, f = fichaDe(q.id);
    if (f && Date.now() - f.at < FICHA_REPITE) { pinta(f); return; }
    di(t('bg_buscando', 'Buscando…')); q.reloj = setTimeout(function() { if (va === q) noContesta(); }, (window.NEXO_FICHA_MS || ESPERA_MS));
    self.net.fichaPide(q.id).catch(function() { return 'no'; }).then(function(como) {
      if (va !== q || n !== turno || como === 'va' || sale.firstChild) return;
      clearTimeout(q.reloj); noContesta(); if (como === 'mañana') di(t('bg_manana', 'Mañana puedes buscar más'));
    });
  };
  ir.addEventListener('click', busca); inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); busca(); } });
  window.addEventListener('nexo:ficha', function(e) { if (va && e.detail && e.detail.id === va.id) { clearTimeout(va.reloj); var f = fichaDe(va.id); if (f) pinta(f); } });
  return busca;
}
