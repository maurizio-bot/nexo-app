// ocultos_ui.js — D-11 (dueño 25-12, segundo boceto): «Ocultar chat» (dónde y qué se dibuja, dos veces), el dibujo que los abre y la pantalla
// «Solo tú». La de ocultar es siempre igual, haya o no ocultos. Al abrir, el trazo no se ve y uno malo no dice nada: el toque hace lo de siempre
// (aquí solo se mira pasar el dedo, nunca se detiene). «Solo tú» se cierra al salir de ella o de la app.
import { nombreO } from './sin_nombre.js'; // F-222
import { t } from './i18n.js';
import { trazoCodigo } from '../core/trazo_codigo.js';
import { ocultarChat, abrirOcultos, cambiarDibujo, cerrarOcultos, ocultosAbiertos, mostrarChat, olvidarOcultos, vibrarAvisos, ocultoVibra, esOculto, quitarOculto, salidaPropia, fueSalidaPropia } from './chats_ocultos.js';
import { _getBLEContacts, _normId, _formatTime } from './ble_helpers.js';
import { _sinCodigo } from './chat_format.js';
import { personAvatarHtml } from './person_avatar.js';
import { _doChatBack } from './chat_nav.js';
import { cierraEncima } from './capas.js';
import { closeEstadosScreen } from './estados_screen.js';
var MAX_PUNTOS = 3000;
// Dónde se dibuja: [clave, dónde empieza el dedo, etiqueta]. Son sitios de la lista que se ven en todos los teléfonos.
function _lugares() {
  return [['foto', '#nexo-profile-btn', t('oc_en_foto', 'Mi foto')], ['titulo', '#main-title', t('oc_en_titulo', 'El título «Chats»')],
    ['fondo', '#contacts-view', t('oc_en_fondo', 'El fondo de la lista, donde no hay chats')], ['ajustes', '#nexo-settings-btn', t('oc_en_ajustes', 'La rueda de Ajustes')]];
}
function _lugarDe(e) {
  var g = e.target; if (!g || !g.closest || document.body.classList.contains('chat-view-active')) return '';
  if (g.closest('.ble-contact-row, input, textarea, #nx-busca')) return ''; // sobre un chat el dedo ya hace otra cosa (quitarlo de la lista)
  var l = _lugares().find(function(x) { return g.closest(x[1]); }); return l ? l[0] : '';
}
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }
function _pag(id, titulo, cerrar) {
  var v = document.getElementById(id); if (v) v.remove();
  var o = _el('div'); o.id = id; o.style.cssText = 'position:fixed;inset:0;z-index:5900;background:var(--nx-bg);color:#fff;display:flex;flex-direction:column;padding:0 16px 16px;box-sizing:border-box;overflow-y:auto;';
  var h = _el('div', 'nx-page-head nx-sheet-head'); h.appendChild(_el('div', 'nx-page-title', titulo));
  var b = _el('button', 'nx-btn oc-cerrar', t('oc_cerrar', 'Cerrar')); b.type = 'button'; b.style.cssText = 'min-height:44px;flex-shrink:0;width:auto;'; b.onclick = cerrar; h.appendChild(b);
  o.appendChild(h); return o;
}

// ---------- Ocultar un chat / cambiar el dibujo ----------
export function openOcultar(id) { _openDibujo(t('oc_titulo', 'Ocultar chat'), t('oc_boton', 'Ocultar'), function(c) { return ocultarChat(id, c); }); }
function _openDibujo(titulo, boton, guarda) {
  var o = _pag('nx-ocultar', titulo, function() { o.remove(); }), lugar = 'foto', uno = '', listo = '';
  o.className = 'nx-panel';
  o.appendChild(_el('div', 'nx-sub', t('oc_donde', '¿Dónde vas a dibujar?')));
  var ops = _lugares().map(function(l) {
    var b = _el('button', 'nx-btn oc-lugar', l[2]); b.type = 'button'; b.dataset.lugar = l[0]; b.style.cssText = 'width:100%;text-align:left;min-height:46px;margin-top:8px;flex-shrink:0;';
    b.onclick = function() { lugar = l[0]; pinta(); otra(''); }; o.appendChild(b); return b;
  });
  var pinta = function() { ops.forEach(function(b) { var s = b.dataset.lugar === lugar; b.setAttribute('aria-pressed', s ? 'true' : 'false'); b.style.outline = s ? '1px solid #5b9bff' : 'none'; b.style.background = s ? '#152047' : ''; }); };
  var dice = _el('div', 'nx-sub oc-dice'); dice.style.marginTop = '14px'; dice.setAttribute('aria-live', 'polite'); o.appendChild(dice);
  var cv = _el('canvas', 'oc-lienzo'); cv.style.cssText = 'width:100%;height:190px;flex-shrink:0;margin-top:8px;border:1px solid var(--nx-line);border-radius:14px;touch-action:none;box-sizing:border-box;'; o.appendChild(cv);
  o.appendChild(_el('div', 'nx-sub', t('oc_olvido', 'Si lo olvidas, solo se recuperan con Fénix.')));
  o.appendChild(_el('div', 'nx-sub', t('oc_calla', 'Mientras esté oculto, sus mensajes no avisan y sus llamadas no suenan.')));
  var ok = _el('button', 'nx-btn nx-btn-primary oc-ok', boton); ok.type = 'button'; ok.style.cssText = 'width:100%;min-height:48px;margin-top:14px;flex-shrink:0;'; o.appendChild(ok);
  var otra = function(m) { uno = listo = ''; ok.disabled = true; ok.style.opacity = '0.5'; dice.textContent = m || t('oc_haz', 'Haz tu dibujo, dos veces, sin levantar el dedo.'); limpia(); };
  var limpia = function() { cv.width = cv.clientWidth * 2; cv.height = cv.clientHeight * 2; };
  var ps = null, at = function(e) { var b = cv.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
  cv.addEventListener('pointerdown', function(e) { if (listo) otra(''); limpia(); ps = [at(e)]; try { cv.setPointerCapture(e.pointerId); } catch (er) {} });
  cv.addEventListener('pointermove', function(e) {
    if (!ps || ps.length > MAX_PUNTOS) return; var a = ps[ps.length - 1], b = at(e), x = cv.getContext('2d'); ps.push(b);
    if (x) { x.strokeStyle = '#7aa8ff'; x.lineWidth = 8; x.lineCap = 'round'; x.beginPath(); x.moveTo(a.x * 2, a.y * 2); x.lineTo(b.x * 2, b.y * 2); x.stroke(); }
  });
  cv.addEventListener('pointercancel', function() { ps = null; });
  cv.addEventListener('pointerup', function() {
    if (!ps) return; var c = trazoCodigo(lugar, [ps]); ps = null;
    if (!c) return otra(t('oc_simple', 'Muy sencillo. Haz uno con al menos tres vueltas.'));
    if (!uno) { uno = c; dice.textContent = t('oc_repite', 'Bien. Hazlo otra vez, igual.'); return; }
    if (c !== uno) return otra(t('oc_distinto', 'No salió igual. Empieza otra vez.'));
    listo = c; dice.textContent = t('oc_igual', 'Listo: los dos son iguales.'); ok.disabled = false; ok.style.opacity = '';
  });
  ok.onclick = function() {
    if (!listo) return; ok.disabled = true;
    guarda(listo).then(function(bien) { if (bien) o.remove(); else otra(t('oc_nose', 'No se pudo guardar. Prueba otra vez.')); });
  };
  document.body.appendChild(o); pinta(); otra('');
}

// ---------- «Solo tú» ----------
function _filas() {
  var ids = ocultosAbiertos() || [], bi = window.bleInterface, gs = bi && bi.groups, cs = _getBLEContacts();
  return ids.map(function(id) {
    var g = gs && gs.isGroup(id) ? gs.get(id) : null, c = g || cs.find(function(x) { return _normId(x.nexoId || x.deviceUUID) === id; });
    return c ? { id: id, name: nombreO(c.name), txt: _sinCodigo(c.lastMessage) || '', at: c.lastMessageAt || 0, n: c.unreadCount || 0 } : null;
  }).filter(Boolean).sort(function(a, b) { return b.at - a.at; });
}
function _pintaSolo() {
  var o = document.getElementById('nx-solotu'), l = o && o.querySelector('.oc-lista'); if (!l) return;
  l.textContent = '';
  _filas().forEach(function(f) {
    var r = _el('div', 'ble-contact-row'), av = _el('div'), i = _el('div', 'ble-contact-info'), m = _el('div', 'ble-contact-meta'); r.dataset.nx = f.id;
    av.innerHTML = personAvatarHtml(f.id, f.name, 48); i.appendChild(_el('div', 'ble-contact-name', f.name)); i.appendChild(_el('div', 'ble-contact-msg', f.txt));
    m.appendChild(_el('span', 'ble-contact-time', f.at ? _formatTime(f.at) : '')); if (f.n) m.appendChild(_el('div', 'ble-unread-badge', f.n > 99 ? '99+' : String(f.n)));
    var q = _el('button', 'oc-mostrar', t('oc_mostrar', 'Mostrar en la lista')); q.type = 'button'; q.style.cssText = 'align-self:flex-start;width:auto;min-height:40px;font-size:13px;padding:0;margin:0;background:none;border:none;color:#7aa8ff;';
    q.onclick = function(e) { e.stopPropagation(); mostrarChat(f.id); };
    r.onclick = function() { window.bleInterface.openChat(f.id); };
    r.appendChild(av); r.appendChild(i); r.appendChild(m); i.appendChild(q); l.appendChild(r);
  });
  var v = o.querySelector('.oc-vibra'), on = ocultoVibra((ocultosAbiertos() || [])[0]); v.setAttribute('aria-pressed', on ? 'true' : 'false');
  v.textContent = on ? t('oc_av_vibra', 'Avisos: un toque de vibración') : t('oc_av_nada', 'Avisos: ninguno');
}
function _openSolo() {
  try { closeEstadosScreen(); } catch (e) {}
  var o = _pag('nx-solotu', t('oc_solotu', 'Solo tú'), closeSoloTu); o.__nexoClose = closeSoloTu;
  var l = _el('div', 'oc-lista'); l.style.cssText = 'flex:1;'; o.appendChild(l);
  var p = _el('div', 'nx-sub', t('oc_solos', 'Se cierran solos al salir.')); p.style.textAlign = 'center'; o.appendChild(p);
  var f = _el('div'); f.style.cssText = 'display:flex;gap:10px;margin-top:8px;';
  var c = _el('button', 'nx-btn oc-cambia', t('oc_cambia', 'Cambiar dibujo')), v = _el('button', 'nx-btn oc-vibra'); [c, v].forEach(function(b) { b.type = 'button'; b.style.cssText = 'flex:1;min-height:46px;'; f.appendChild(b); });
  c.onclick = function() { _openDibujo(t('oc_cambia', 'Cambiar dibujo'), t('oc_guardar', 'Guardar'), cambiarDibujo); };
  v.onclick = function() { vibrarAvisos(!ocultoVibra((ocultosAbiertos() || [])[0])); };
  o.appendChild(f); document.body.appendChild(o); _pintaSolo();
}
export function closeSoloTu() { ['nx-solotu', 'nx-ocultar'].forEach(function(i) { var o = document.getElementById(i); if (o) o.remove(); }); cerrarOcultos(); }
// Al salir de la app: se cierra también el chat oculto que estuviera abierto, con lo que tenga encima (ficha, foto, revisión, juego)
// Lo elegido en un oculto, revisándose encima de otro chat (también si los ocultos ya se cerraron)
function _cierraRevision() {
  var rv = document.getElementById('nexo-gallery-review');
  if (rv && rv.dataset.chat && esOculto(rv.dataset.chat)) { if (typeof rv.__nexoClose === 'function') rv.__nexoClose(); else rv.remove(); }
}
function _alSalir() {
  if (!ocultosAbiertos()) return;
  var bi = window.bleInterface, id = bi && bi._activeChatDeviceId, dentro = id && esOculto(id) && document.body.classList.contains('chat-view-active'); closeSoloTu();
  if (dentro) { cierraEncima(); _doChatBack(); return; }
  _cierraRevision();
}
// El selector de fotos o archivos y la cámara del teléfono también tapan la app: si los abrió ella, no es salir. Hasta 5 minutos: más, se cierra
var FUERA_MAX = 5 * 60000, _desde = 0, _tFuera = null;
function _alTapar() {
  if (!ocultosAbiertos()) { if (!fueSalidaPropia()) _cierraRevision(); return; }
  if (!fueSalidaPropia()) { _alSalir(); return; }
  _desde = Date.now(); clearTimeout(_tFuera); _tFuera = setTimeout(function() { if (_desde) { _desde = 0; _alSalir(); } }, FUERA_MAX);
}
function _alVolver() { if (!_desde) return; var x = Date.now() - _desde; _desde = 0; clearTimeout(_tFuera); if (x < 0 || x > FUERA_MAX) _alSalir(); }

// ---------- El dibujo que los abre ----------
export function installOcultos() {
  if (document._nxOcultos) return; document._nxOcultos = true;
  var st = _el('style'); st.textContent = '#main-header, #main-header * { touch-action: none; } body.chat-view-active #nx-solotu { display: none !important; } body:has(#nx-solotu, #nx-ocultar) #ble-fab-btn { display: none !important; }'; document.head.appendChild(st);
  var lugar = '', ps = null, o = { passive: true, capture: true };
  var suma = function(e) { var p = e.touches && e.touches[0]; if (ps && p && ps.length < MAX_PUNTOS) ps.push({ x: p.clientX, y: p.clientY }); };
  document.addEventListener('touchstart', function(e) { ps = null; if (!e.touches || e.touches.length !== 1 || !(lugar = _lugarDe(e))) return; ps = []; suma(e); }, o);
  document.addEventListener('touchmove', suma, o);
  document.addEventListener('touchcancel', function() { ps = null; }, o);
  document.addEventListener('touchend', function() { var c = ps ? trazoCodigo(lugar, [ps]) : ''; ps = null; if (c) abrirOcultos(c).then(function(si) { if (si) _openSolo(); }); }, o);
  document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') _alTapar(); else _alVolver(); });
  document.addEventListener('click', function(e) { if (e.target && e.target.tagName === 'INPUT' && e.target.type === 'file') salidaPropia(); }, true);
  window.addEventListener('nexo:ocultos', function() { if (ocultosAbiertos()) _pintaSolo(); else if (document.getElementById('nx-solotu')) closeSoloTu(); });
  window.addEventListener('nexo:fenix:restored', function() { olvidarOcultos(); }); // la única salida de un dibujo olvidado
  window.addEventListener('nexo:groups', function(e) { // al dejar un grupo oculto, su marca se va con él
    var id = e && e.detail && e.detail.id, gs = window.bleInterface && window.bleInterface.groups, g = id && gs && gs.get(id); if (g && g.left && esOculto(id)) quitarOculto(id);
  });
  window.addEventListener('nexo:unread', function() { if (ocultosAbiertos()) _pintaSolo(); });
}
