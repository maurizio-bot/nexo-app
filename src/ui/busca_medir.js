/**
 * busca_medir.js — «Medir para la búsqueda» (F-165/F-166; TEMPORAL: se quita al tener la medida). Ajustes → Diagnóstico y ayuda; no sale en la tienda.
 * Dice en pantalla (a) si el chip de este teléfono da el comprobante de app oficial y, si no, por qué, y (b) qué hace la hoja de números de Google.
 * Reglas (dueño): el número no se guarda, no se manda y no se escribe; el nativo solo dice si hubo uno y si trae país. Nada sale solo ni va al registro:
 * el resultado vive en esta tarjeta y se pierde al cerrar Ajustes, salvo que la persona lo copie.
 * Cuántos números enseñó la hoja lo contesta la persona: Google solo le da a la app el que se elige.
 */
import { isStoreBuild } from './store_flag.js';
import { t } from './i18n.js';
import { buscaPrueba, buscaPruebaPon } from './busca_puerto.js';

function _nativo() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

export function buscaMedirHtml(card) {
  return isStoreBuild() ? '' : card('🔎', t('bmd_t', 'Medir para la búsqueda'), '<div class="nx-sub" style="margin-bottom:8px;">' + t('bmd_d', 'Prueba técnica para buscar por correo o por número. Google te enseñará tus números: elige uno. El número no se guarda ni se manda.') + '</div>' +
    '<button id="nexo-busca-medir" class="nx-btn">' + t('bmd_medir', 'Medir') + '</button><div id="nexo-busca-res"></div>' +
    '<div class="nx-sub" style="margin:12px 0 8px;">Prueba en este teléfono de buscar y que te encuentren por correo o por número. Enciéndela en los dos teléfonos.</div>' + // i18n-ok: prueba del desarrollador
    '<button id="nexo-busca-prueba" class="nx-btn">' + (buscaPrueba() ? 'Apagar la prueba' : 'Encender la prueba') + '</button>'); // i18n-ok
}

// Lo que se ve y se copia: texto técnico, solo en español, como el diagnóstico
function _texto(m) {
  var c = m.chip, l = ['Medida para la búsqueda' + (c && c.tel ? ' · ' + c.tel : '')], n = m.nums, u = m.ult; // i18n-ok
  l.push('Chip: ' + (c === undefined ? 'midiendo…' : !c ? 'no se pudo medir' : (c.vale === true ? 'sirve' : 'no sirve (' + (c.motivo || 'sin motivo') + ')') + ', tardó ' + (Math.round((+c.ms || 0) / 100) / 10).toFixed(1).replace('.', ',') + ' s')); // i18n-ok
  if (u === undefined) return l.join('\n');
  l.push('Hoja de Google: ' + (n.length ? n.map(function(p, i) { return (n.length > 1 ? (i + 1) + '.º ' : 'número ') + (p ? 'con país' : 'sin país'); }).join(', ') // i18n-ok
    : !u ? 'no se pudo medir' : u.hoja === 'cerrada' ? 'no se eligió ninguno' : (u.hoja === 'ninguno' ? 'Google no enseñó números' : 'la hoja no se abrió') + (u.motivo ? ' (' + u.motivo + ')' : ''))); // i18n-ok
  if (m.cuantos) l.push('Números en la hoja: ' + m.cuantos); // i18n-ok
  if (u) l.push('SIM puestas: ' + (+u.sims || 0)); // i18n-ok
  return l.join('\n');
}

// Una medida a la vez en toda la app, aunque se cierre y se vuelva a abrir Ajustes: Capacitor solo guarda una respuesta pendiente
var _enCurso = false;
function _suelta() { _enCurso = false; var b = document.getElementById('nexo-busca-medir'); if (b) b.disabled = false; }

export function buscaMedirPon(sheet) {
  var pr = sheet.querySelector('#nexo-busca-prueba');
  if (pr) pr.onclick = function() { pr.disabled = true; buscaPruebaPon(!buscaPrueba()).then(function(ok) { if (ok) location.reload(); else { pr.disabled = false; pr.textContent = 'No se pudo. Toca para intentar otra vez'; } }); }; // i18n-ok
  var btn = sheet.querySelector('#nexo-busca-medir'), res = sheet.querySelector('#nexo-busca-res'); if (!btn || !res) return;
  var m = null; btn.disabled = _enCurso;
  var pide = function(que) { // un fallo se dice en la pantalla y no va al registro: su texto podría traer el número
    var pl = _nativo(); if (!pl || typeof pl.medirBusca !== 'function') return Promise.resolve(null);
    return Promise.resolve().then(function() { return pl.medirBusca({ que: que }); }).then(function(o) { return o || null; }, function() { return null; });
  };
  var boton = function(id, txt, fn, caja) { var b = document.createElement('button'); b.id = 'nexo-busca-' + id; b.className = 'nx-btn'; b.textContent = txt; b.style.marginTop = '8px'; b.disabled = !!m.va; b.onclick = fn; caja.appendChild(b); return b; };
  var pinta = function() {
    res.textContent = ''; btn.disabled = !!m.va;
    var s = document.createElement('div'); s.id = 'nexo-busca-sale'; s.className = 'nx-sub'; s.setAttribute('role', 'status'); s.style.cssText = 'white-space:pre-line;margin-top:10px;color:var(--nx-text);user-select:text;'; s.textContent = _texto(m); res.appendChild(s);
    if (m.ult === undefined) return;
    if (m.ult && (m.ult.hoja === 'elegido' || m.ult.hoja === 'cerrada')) {
      if (!m.cuantos) {
        var q = document.createElement('div'); q.className = 'nx-sub'; q.style.marginTop = '10px'; q.textContent = t('bmd_cuantos', '¿Cuántos números te enseñó Google?'); res.appendChild(q);
        var f = document.createElement('div'); f.style.cssText = 'display:flex;gap:8px;'; res.appendChild(f);
        [['0', t('bmd_ninguno', 'Ninguno'), 'ninguno'], ['1', '1', '1'], ['2', t('bmd_dos', '2 o más'), '2 o más']].forEach(function(x) { boton('n' + x[0], x[1], function() { m.cuantos = x[2]; pinta(); }, f); });
      }
      if (m.nums.length < 2) boton('otro', t('bmd_otro', 'Probar con otro número'), function() { if (!_enCurso) numero(); }, res);
    }
    var cp = boton('copiar', t('bmd_copiar', 'Copiar el resultado'), function() {
      var ok = function() { cp.textContent = t('prof_copied', 'Copiado ✓'); }, mal = function() { cp.textContent = t('prof_select_copy', 'Selecciona el texto y cópialo'); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s.textContent).then(ok, mal); else mal();
    }, res);
  };
  var numero = function() {
    m.va = _enCurso = true; pinta();
    return pide('numero').then(function(o) {
      m.va = false; _suelta(); m.ult = o ? { hoja: String(o.hoja || ''), motivo: String(o.motivo || '').slice(0, 60), sims: +o.sims || 0 } : null;
      if (o && o.hoja === 'elegido') m.nums.push(o.prefijo === true);
      if (o && o.hoja === 'ninguno') m.cuantos = 'ninguno'; // i18n-ok: texto del diagnóstico
      pinta();
    });
  };
  btn.onclick = function() {
    if (_enCurso) return; _enCurso = true;
    m = { va: true, chip: undefined, nums: [], cuantos: '', ult: undefined }; pinta();
    pide('chip').then(function(o) { m.chip = o; if (!res.isConnected) { _suelta(); return; } return numero(); }); // cerró Ajustes: la hoja no salta encima de otra cosa
  };
}
