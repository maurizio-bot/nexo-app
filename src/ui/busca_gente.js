/**
 * busca_gente.js — F-165/F-166: «Con su correo o su número» en «Agregar contactos». Apagado (busca_puerto.js). Boceto aprobado por el dueño el 25-12.
 * Se ve quién es ANTES de mandar la solicitud; encontrar no agrega. Sin respuesta no se dice que no exista: la búsqueda sigue abierta y,
 * cuando esa persona se conecte, sus datos salen aquí. «Cerrar» en alguien encontrado deja de buscarlo.
 */
import { t } from './i18n.js';
import { conNombre, limpiaNombre } from './display_name.js';
import { personAvatar } from './person_avatar.js';
import { buscaOn, buscaPide, buscaOye, buscaLee, buscaHaz } from './busca_puerto.js';
import { buscaManda } from './busca_trato.js';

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
export function parteNumero(n) { var d = _el('div', 'nx-add-s nx-bg-parte'), x = t('bg_termina', 'Termina en {n}').split('{n}'); d.append(x[0], _el('bdi', '', n.slice(0, 2) + ' ' + n.slice(2)), x[1] || ''); return d; }
export function partePon(txt) { var d = _el('div', 'nx-add-s nx-bg-parte'); d.append(_el('bdi', '', txt)); return d; }

/** La tarjeta de alguien encontrado: la misma por correo, por número y por ID (ficha_id.js). lineas: texto o elemento; lo vacío no sale. */
export function tarjetaPersona(nombre, foto, lineas) {
  var c = _el('div', 'nx-add-card nx-bg-p'), f = _el('div', 'nx-bg-f'), d = _el('div', 'nx-bg-d'), av = personAvatar('', nombre, 56); fotoPon(foto, av);
  f.append(av, d); d.append(_el('div', 'nx-bg-n', nombre)); lineas.forEach(function(x) { if (x) d.append(typeof x === 'string' ? _el('div', 'nx-add-s', x) : x); }); c.append(f); return c;
}
export function tarjetaNada(lineas) {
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
  inp.addEventListener('input', function() {
    var n = ++turno; if (chip) ir.style.display = ''; if (!inp.value.trim()) return di('');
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
  panel.classList.add('nx-bg-on'); buscaOye(lista); self._buscaGenteMira = mira; mira();
}
