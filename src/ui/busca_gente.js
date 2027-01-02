/**
 * busca_gente.js — F-165/F-166: «Con su correo o su número» en «Agregar contactos». Apagado (busca_puerto.js). Boceto aprobado por el dueño el 25-12.
 * Se ve quién es ANTES de mandar la solicitud; encontrar no agrega. Sin respuesta no se dice que no exista: la búsqueda sigue abierta y,
 * cuando esa persona se conecte, sus datos salen aquí. «Cerrar» en alguien encontrado deja de buscarlo.
 */
import { t, nombreO } from './i18n.js';
import { conNombre, limpiaNombre } from './display_name.js';
import { personAvatar } from './person_avatar.js';
import { buscaOn, buscaPide, buscaOye, buscaLee, buscaHaz } from './busca_puerto.js';
import { buscaManda } from './busca_trato.js';
import { parseInvite } from './invite.js';
import { ofreceDesbloquear } from './bloqueo_ui.js';
import { isBlocked } from './bloqueo.js';
import { myProfile } from './profile_data.js';
import { presenciaOn } from './presencia_viva.js';
import { buscaFoto } from './busca_mio.js';
import { fichaDe, fichaGuarda, fichaPuente, FICHA_FOTO_MAX, FICHA_REPITE } from '../net/net_req.js'; // F-222

var MUESTRA = 5; // como mucho por búsqueda
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }

export function buscaGenteHtml() {
  return !buscaOn() ? '' : '<div class="nx-add-card" id="nx-bg"><label class="nx-add-h" for="nx-bg-in">' + t('bg_tit', 'Con su correo o su número') + '</label>' +
    '<div class="nx-add-idrow"><input id="nx-bg-in" type="text" inputmode="email" placeholder="' + t('bg_ph', 'Su correo o su número') + '" autocomplete="off" autocapitalize="none" spellcheck="false" maxlength="254"></div>' +
    '<div id="nx-bg-nota" class="nx-add-s nx-bg-nota" role="status"></div><button id="nx-bg-ir" class="nx-bg-b g">' + t('bg_buscar', 'Buscar') + '</button></div><div id="nx-bg-sale"></div>';
}

/** La foto llega de otro teléfono: se vuelve a dibujar y solo se enseña lo dibujado. */
export function fotoPon(b64, av) {
  if (typeof b64 !== 'string' || !b64 || b64.length > 11000 || !/^[A-Za-z0-9+/]+=*$/.test(b64)) return;
  var im = new Image();
  im.onload = function() { try {
    var c = document.createElement('canvas'); c.width = c.height = 128; var l = Math.min(im.naturalWidth, im.naturalHeight); if (!l) return;
    c.getContext('2d').drawImage(im, (im.naturalWidth - l) / 2, (im.naturalHeight - l) / 2, l, l, 0, 0, 128, 128);
    var v = _el('img'); v.alt = ''; v.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;'; v.src = c.toDataURL('image/jpeg', 0.9); av.textContent = ''; av.appendChild(v);
  } catch (e) {} };
  im.src = 'data:' + (b64.slice(0, 4) === '/9j/' ? 'image/jpeg' : 'image/avif') + ';base64,' + b64;
}

/** Dueño 27-12: una PARTE del número o del correo, para saber que sí es. Sale de lo que yo escribí completo: su teléfono no manda nada de más. */
export function buscaParte(b) {
  var v = String((b && b.valor) || ''), d = _el('div', 'nx-add-s nx-bg-parte');
  if (b.clase === 'correo') { var i = v.lastIndexOf('@'); if (i < 1) return null; d.append(_el('bdi', '', v.slice(0, i > 2 ? 2 : 1) + '…' + v.slice(i))); return d; }
  var n = v.replace(/\D/g, '').slice(-4); return n.length < 4 ? null : parteNumero(n);
}
function parteNumero(n) { var d = _el('div', 'nx-add-s nx-bg-parte'), x = t('bg_termina', 'Termina en {n}').split('{n}'); d.append(x[0], _el('bdi', '', n.slice(0, 2) + ' ' + n.slice(2)), x[1] || ''); return d; }
function partePon(txt) { var d = _el('div', 'nx-add-s nx-bg-parte'); d.append(_el('bdi', '', txt)); return d; }

/** La tarjeta de alguien encontrado: la misma por correo, por número y por ID (busca_gente.js). lineas: texto o elemento; lo vacío no sale. */
function tarjetaPersona(nombre, foto, lineas) {
  var c = _el('div', 'nx-add-card nx-bg-p'), f = _el('div', 'nx-bg-f'), d = _el('div', 'nx-bg-d'), av = personAvatar('', nombre, 56); fotoPon(foto, av);
  f.append(av, d); d.append(_el('div', 'nx-bg-n', nombre)); lineas.forEach(function(x) { if (x) d.append(typeof x === 'string' ? _el('div', 'nx-add-s', x) : x); }); c.append(f); return c;
}
function tarjetaNada(lineas) {
  var c = _el('div', 'nx-add-card nx-bg-nada'); c.append(_el('div', 'nx-add-h', t('bg_nada_t', 'Todavía no hay respuesta'))); lineas.forEach(function(x) { c.append(_el('div', 'nx-add-s', x)); }); return c;
}

export function buscaGentePon(self, panel) {
  if (!buscaOn()) return;
  var inp = panel.querySelector('#nx-bg-in'), nota = panel.querySelector('#nx-bg-nota'), ir = panel.querySelector('#nx-bg-ir'), sale = panel.querySelector('#nx-bg-sale'); if (!inp) return;
  var pais = '', chip = true, va = false, espera = '', turno = 0, mandando = {}; // espera: la búsqueda recién hecha, para decir que aún no hay respuesta
  var di = function(txt, num) { nota.textContent = ''; if (num) { var b = _el('bdi', 'nx-bg-num', num); nota.append(b, txt ? ' · ' : ''); } nota.append(txt); };
  var revisa = function(q) { di(t('bg_revisa', 'Revisa que esté bien escrito.'), q && q.clase === 'numero' ? q.valor : ''); };
  var pinta = function(o) { if (o && Array.isArray(o.l)) _pinta(o.l); };
  var lista = function() { return buscaPide('lista').then(pinta); };
  var cierra = function(rid) { if (espera === rid) espera = ''; return buscaPide('cierra', { rid: rid }).then(lista); };

  function _persona(b, x, ultima) {
    var c = tarjetaPersona(limpiaNombre(x.nombre) || t('bg_sin_nombre', 'Sin nombre'), x.foto, [buscaParte(b), b.clase === 'correo' ? t('bg_sub_correo', 'El correo se comprueba con Google cuando acepte') : t('bg_sub_numero', 'Número no comprobado')]);
    var k = b.rid + '/' + x.n, ya = !!x.enviada, m = _el('button', 'nx-bg-b g nx-bg-manda', ya ? t('bg_enviada', 'Solicitud enviada') : t('bg_enviar', 'Enviar solicitud')); m.disabled = ya || !!mandando[k];
    m.onclick = function() {
      if (mandando[k]) return; mandando[k] = 1; m.disabled = true;
      conNombre(self).then(function(ok) { return ok ? buscaManda(self, b.rid, x.n) : { no: 1 }; }).then(function(r) {
        delete mandando[k]; if (!r || (!r.ok && !r.no)) di(t('bg_no_ahora', 'Ahora no se pudo. Prueba otra vez en un momento.')); return lista(); });
    };
    c.append(m);
    if (ultima) { var z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = function() { cierra(b.rid); }; c.append(z); }
    return c;
  }
  function _pinta(l) {
    sale.textContent = '';
    l.forEach(function(b) {
      var hay = (Array.isArray(b.hay) ? b.hay : []).slice(0, MUESTRA);
      if (hay.length) {
        if (espera === b.rid) espera = '';
        if (l.length > 1 && typeof b.valor === 'string') { var v = _el('div', 'nx-add-s nx-bg-v'); v.append(_el('bdi', '', b.valor)); sale.append(v); }
        hay.forEach(function(x, i) { sale.append(_persona(b, x, i === hay.length - 1)); });
        if (b.clase === 'numero' && hay.length > 1) { var a = _el('div', 'nx-add-card nx-bg-dos'); a.append(_el('div', 'nx-add-s', hay.length === 2 ? t('bg_dos', 'Dos personas tienen este número en su teléfono. Confirma quién es antes de enviar.') : t('bg_varias', 'Varias personas tienen este número en su teléfono. Confirma quién es antes de enviar.'))); sale.append(a); }
      } else if (espera === b.rid) {
        var c = tarjetaNada([t('bg_nada_1', 'Si su teléfono está sin internet, sus datos saldrán aquí cuando se conecte.'), t('bg_nada_2', 'También puedes agregar a esa persona con su Nexbeat ID o su QR.')]), z = _el('button', 'nx-bg-b nx-bg-cierra', t('close', 'Cerrar')); z.onclick = function() { espera = ''; c.remove(); }; // solo se quita de la vista: la búsqueda sigue
        c.append(z); sale.prepend(c);
      }
    });
  }
  var mira = function() { return buscaPide('estado').then(function(e) { var antes = chip; chip = !(e && e.chip === false); pais = (e && e.pais) || ''; if (!va) ir.disabled = !chip; if (chip && !antes) di(''); if (!chip) { ir.style.display = ''; di(t('bg_no_aqui', 'En este teléfono no se puede buscar por correo ni número. Usa su Nexbeat ID o su QR.')); } return lista(); }); };
  // Dueño 2-01 (que sea instantáneo): al abrir esta pantalla, y al escribir, los servidores se abren ya; antes, al tocar «Buscar»
  var listo = 0, prepara = function() { if (chip && Date.now() - listo > 60000) { listo = Date.now(); buscaPide('prepara'); } };
  inp.addEventListener('input', function() {
    prepara(); var n = ++turno; if (chip) ir.style.display = ''; if (!inp.value.trim()) return di('');
    buscaLee(inp.value, pais).then(function(q) { if (n === turno && !va && chip) revisa(q); });
  });
  var busca = async function() {
    if (va || !chip || !inp.value.trim()) return;
    va = true; ir.disabled = true; turno++; var bien = false;
    try {
      var q = await buscaLee(inp.value, pais); if (!q) { di(t('bg_mal', 'Escribe un correo o un número. Si es de otro país, empieza por + y su prefijo.')); return; }
      di(t('bg_buscando', 'Buscando…'), q.clase === 'numero' ? q.valor : '');
      var r = await buscaHaz(q); // «pronto»: el freno de 3 segundos entre dos búsquedas, se espera y ya
      if (r && r.como === 'pronto') { await new Promise(function(s) { setTimeout(s, Math.max(0, Math.min(3000, +r.faltaMs || 0)) + 50); }); r = await buscaHaz(q); }
      if (r && (r.como === 'nueva' || r.como === 'ya')) { espera = r.rid; bien = true; di('', q.clase === 'numero' ? q.valor : ''); await lista(); }
      else di(r && r.como === 'mañana' ? t('bg_manana', 'Mañana puedes buscar más') : r && r.como === 'no aquí' ? t('bg_no_aqui', 'En este teléfono no se puede buscar por correo ni número. Usa su Nexbeat ID o su QR.') : t('bg_luego', 'Ahora no se pudo buscar. Prueba otra vez en un momento.'));
    } catch (e) { di(t('bg_luego', 'Ahora no se pudo buscar. Prueba otra vez en un momento.')); } finally { va = false; ir.disabled = false; if (bien) { ir.style.display = 'none'; var v = sale.querySelector('.nx-bg-manda, .nx-bg-nada'); if (v) v.scrollIntoView({ block: 'nearest' }); } }
  };
  ir.onclick = busca; inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') busca(); });
  buscaOye(lista); self._buscaGenteMira = function() { return mira().then(prepara); }; mira();
}

// ===== F-222 (dueño 27-12): «Con su Nexbeat ID» en «Agregar contactos». Al escribir el ID (o su enlace) se ve quién es, con la MISMA tarjeta que
// al buscar por correo o número (busca_gente.js), ANTES de mandar nada. Lo contesta el teléfono de esa persona (net_req.js), sin Google. Si no contesta
// se dice y se puede mandar igual; cuando conteste, la tarjeta y la fila «Esperando que acepte» cambian solas (enviadas.js).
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
    var c = tarjetaPersona(nombreO(limpiaNombre(f.nombre)), f.foto, [f.tel && parteNumero(f.tel), f.co && partePon(f.co + '…@…'), limpiaNombre(f.nombre) && t('req_name_unv', 'Nombre sin comprobar')]);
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
