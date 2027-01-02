/**
 * F-132 (dueño 23-12): los permisos sin los que no llegan bien los mensajes y las llamadas se piden UNA sola vez, en fila y con su explicación
 * corta: al instalar (tras la portada y el Bluetooth) y, a quien ya tenía Nexbeat, una vez al abrir la versión nueva. Solo lo que falte de
 * verdad, mirado en el momento (alertSettings). No son ajustes de Nexbeat y no se vuelve a insistir: lo contestado queda apuntado; si la
 * app se cierra a medias, sigue por donde iba. Sustituye a los avisos sueltos (avisos con el primer contacto, batería cada 7 días, pantalla
 * completa en otro arranque). El de «te llegaron mensajes tarde» (bg_limit.js) sigue: ese sale por un hecho, no por insistir.
 */
import { t } from './i18n.js';
import { pistaTapada } from './pistas.js';
import { vendorKey, vendorLabel, vendorHint } from './battery_prompt.js';
import { isStoreBuild } from './store_flag.js';

var KEY = 'nexbeat_permisos_fila'; // { paso: 1 } = ya contestado
// Dueño 27-12: quien aceptó la pantalla única de inicio (primeros.js) ya leyó para qué es cada uno: lo de Android sale seguido, sin otra pantalla
// que contestar. Solo se para en «sobre otras aplicaciones» si salió en gris: ahí hay que decir cómo quitarlo.
var K_TERM = 'nexbeat_terminos', TERMINOS = '2026-12-27', DIALOGO_MS = 3000;
export function terminosAcepta() { try { localStorage.setItem(K_TERM, TERMINOS); } catch (e) {} }
function _seguido() { try { return !!localStorage.getItem(K_TERM); } catch (e) { return false; } }
var RAPIDO_MS = 400;               // «denegado» antes de esto: Android ya no deja preguntar, se abren sus ajustes
var ORDEN = ['notifications', 'fullScreen', 'overlay', 'battery'];

function _plugin() { try { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; } catch (e) { return null; } }
function _hechos() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { return {}; } }
function _apunta(k) { var h = _hechos(); h[k] = 1; try { localStorage.setItem(KEY, JSON.stringify(h)); } catch (e) {} }
function _enLlamada() { var b = window.bleInterface; return !!(b && ((b.calls && b.calls.call) || (b.calls2 && b.calls2.call) || (b.gcall && b.gcall.gc))); }
function _mira(pl) { return Promise.resolve(pl.alertSettings()).catch(function() { return null; }); }

function _paso(k, vendor) {
  if (k === 'notifications') return { ic: '🔔', t: t('prof_alert_notif', 'Notificaciones'), p: t('perm_avisos_p', 'Para avisarte de tus mensajes y llamadas aunque Nexbeat esté cerrada.') };
  if (k === 'fullScreen') return { ic: '📞', t: t('prof_alert_fullscreen', 'Llamadas a pantalla completa'), p: t('perm_full_p', 'Con el teléfono bloqueado, la llamada ocupa toda la pantalla, como cualquier llamada.') };
  if (k === 'overlay') return { ic: '📲', t: t('perm_sobre_t', 'Mostrar sobre otras aplicaciones'), p: t('perm_sobre_p', 'Si estás en otra aplicación, la llamada se abre sola a toda la pantalla. Solo se usa para eso.'), como: t('perm_sobre_como', 'En la lista, busca Nexbeat y actívalo.') };
  if (k === 'battery') return { ic: '🔋', t: t('prof_alert_bg', 'Funcionar en segundo plano'), p: t('perm_bat_p', 'Sin esto, el ahorro de batería congela Nexbeat y tus mensajes y llamadas llegan tarde o no llegan.'),
    como: isStoreBuild() ? t('prof_bat_store_hint', 'Se abre la lista de ahorro de batería: elige «Todas las apps», busca Nexbeat y marca «No optimizar».') : '' };
  return { ic: '📱', t: t('prof_bat_last_step', 'Un último ajuste en tu ') + vendorLabel(vendor), p: vendorHint(vendor), si: t('prof_bat_open_settings', 'Abrir ajustes de ') + vendorLabel(vendor), no: t('prof_bat_done', 'Listo') };
}

function _estilo() {
  if (document.getElementById('nexo-permisos-css')) return;
  var s = document.createElement('style'); s.id = 'nexo-permisos-css';
  s.textContent = '#nexo-permisos{position:fixed;inset:0;z-index:2147483646;background:var(--nx-bg,#000);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;box-sizing:border-box;overflow-y:auto;padding:calc(24px + env(safe-area-inset-top,0px)) 24px calc(24px + env(safe-area-inset-bottom,0px));text-align:center;}' +
    '#nexo-permisos .pf{width:100%;max-width:380px;margin:auto;}' +
    '#nexo-permisos .pf-n{font-size:13px;color:var(--nx-muted);margin-bottom:10px;}#nexo-permisos .pf-b{display:flex;gap:6px;justify-content:center;margin-bottom:34px;}' +
    '#nexo-permisos .pf-b i{width:26px;height:4px;border-radius:2px;background:var(--nx-surface-2,#222);}#nexo-permisos .pf-b i.on{background:var(--nx-grad);}' +
    '#nexo-permisos .pf-i{width:96px;height:96px;margin:0 auto 22px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:46px;background:var(--nx-surface);border:1px solid var(--nx-line);}' +
    '#nexo-permisos h2{margin:0 0 12px;font-size:23px;line-height:1.25;font-weight:800;letter-spacing:-.3px;color:#fff;}#nexo-permisos p{margin:0 0 10px;font-size:15.5px;line-height:1.5;color:var(--nx-text);}' +
    '#nexo-permisos .pf-c{font-size:14px;color:var(--nx-muted);}#nexo-permisos .pf-g{background:var(--nx-surface);border:1px solid var(--nx-line);border-radius:14px;padding:12px 14px;margin-top:14px;font-size:14px;line-height:1.5;text-align:left;}' +
    '#nexo-permisos button{display:block;width:100%;min-height:50px;border:0;border-radius:14px;font-size:16px;font-weight:700;color:#fff;cursor:pointer;}' +
    '#nexo-perm-si{margin:28px 0 6px;background:var(--nx-grad);}#nexo-permisos #nexo-perm-no{background:transparent;color:var(--nx-muted);font-weight:600;font-size:15px;}' +
    '#nexo-permisos #nexo-perm-ficha{min-height:44px;margin-top:10px;background:var(--nx-surface-2);border:1px solid var(--nx-line);font-size:14px;}';
  document.head.appendChild(s);
}
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; }

function _fila(pl, pasos, vendor, seguido, fin) {
  _estilo();
  var o = _el('div'); o.id = 'nexo-permisos'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true');
  document.body.appendChild(o);
  var i = -1, enGris = false, esperando = false, abiertoEn = 0, reloj = null, turno = 0;
  function cierra() { clearInterval(reloj); document.removeEventListener('visibilitychange', alVolver); document.removeEventListener('resume', alVolver); o.remove(); fin(); }
  function sigue() {
    if (i >= 0) _apunta(pasos[i]);
    esperando = false; enGris = false; turno++; i++;
    if (i >= pasos.length) { cierra(); return; }
    pinta();
  }
  function pinta() {
    var k = pasos[i], d = _paso(k, vendor), c = _el('div', 'pf');
    o.setAttribute('data-paso', k); o.innerHTML = '';
    if (seguido && !enGris) { // detrás de lo que pregunta Android: qué es, sin botones
      c.appendChild(_el('div', 'pf-i', d.ic)); c.appendChild(_el('h2', '', d.t)); if (d.como) c.appendChild(_el('p', 'pf-c', d.como));
      o.appendChild(c); pide(); return;
    }
    if (pasos.length > 1) { // uno solo no se cuenta
      c.appendChild(_el('div', 'pf-n', t('perm_paso', 'Permiso {n} de {m}').replace('{n}', i + 1).replace('{m}', pasos.length)));
      var b = _el('div', 'pf-b'); pasos.forEach(function(x, j) { b.appendChild(_el('i', j <= i ? 'on' : '')); }); c.appendChild(b);
    }
    c.appendChild(_el('div', 'pf-i', d.ic)); c.appendChild(_el('h2', '', d.t)); c.appendChild(_el('p', '', d.p));
    if (d.como) c.appendChild(_el('p', 'pf-c', d.como));
    var si = _el('button', '', d.si || t('perm_si', 'Permitir')); si.id = 'nexo-perm-si'; si.onclick = pide;
    var no = _el('button', '', d.no || t('prof_bat_later', 'Ahora no')); no.id = 'nexo-perm-no'; no.onclick = sigue;
    c.append(si, no); o.appendChild(c);
  }
  function abre(what) { esperando = true; abiertoEn = Date.now(); try { Promise.resolve(pl.openAlertSetting({ what: what })).catch(function() {}); } catch (e) {} }
  function pide() {
    var k = pasos[i], n = turno;
    if (k !== 'notifications' || typeof pl.ensureNotificationPermission !== 'function') { abre(k); return; }
    var t0 = Date.now();
    Promise.resolve(pl.ensureNotificationPermission()).then(function(r) {
      if (n !== turno) return;
      var lento = Date.now() - t0 >= RAPIDO_MS; // contestado en el diálogo de Android, sí o no
      if (!(r && r.granted === true)) { if (lento || seguido) sigue(); else abre(k); return; }
      // Permiso dado, pero los avisos de la app pueden estar apagados en el sistema (o Android 12 y anteriores, que no pregunta)
      _mira(pl).then(function(r2) { if (n !== turno) return; if (r2 && r2.notifications === false) abre(k); else sigue(); });
    }).catch(function() { if (n === turno) abre(k); });
  }
  // Al volver del ajuste: concedido → el siguiente. El diálogo de la batería no siempre avisa de que se volvió: también cada segundo
  function comprueba(vuelta) {
    if (!esperando || pasos[i] === 'vendor' || document.visibilityState === 'hidden') return;
    var n = turno;
    _mira(pl).then(function(r) {
      if (n !== turno || !r) return;
      var pasado = Date.now() - abiertoEn;
      if (r[pasos[i]] === true) sigue();
      else if (seguido && !enGris) { // volvió sin permitirlo. El diálogo de la batería no avisa al cerrarse: cuando la pantalla vuelve a ser de Nexbeat
        if (!(vuelta && pasado > 200) && !(pasado > DIALOGO_MS && (pasos[i] === 'battery' ? document.hasFocus() || pasado > 10000 : document.hasFocus()))) return;
        if (pasos[i] !== 'overlay') { sigue(); return; }
        enGris = true; pinta(); gris();
      }
      else if (vuelta && pasos[i] === 'overlay' && Date.now() - abiertoEn > 200) gris();
    });
  }
  function alVolver() { if (document.visibilityState !== 'hidden') comprueba(true); }
  // Una APK de fuera de la tienda: Android puede dejar este ajuste en gris hasta permitir los «ajustes restringidos» en su ficha
  function gris() {
    if (document.getElementById('nexo-perm-ficha')) return;
    var g = _el('div', 'pf-g', t('perm_gris', '¿Sale en gris? Abre la ficha de Nexbeat, toca ⋮ arriba, «Permitir ajustes restringidos», y vuelve a intentarlo.'));
    var f = _el('button', '', t('perm_ficha', 'Abrir la ficha de Nexbeat')); f.id = 'nexo-perm-ficha'; f.onclick = function() { abre('app'); };
    g.appendChild(f); o.firstChild.insertBefore(g, document.getElementById('nexo-perm-si'));
  }
  document.addEventListener('visibilitychange', alVolver); document.addEventListener('resume', alVolver);
  reloj = setInterval(function() { comprueba(false); }, 1000);
  sigue();
}

// F-269 (dueño 29-12: «que no salgan todos de golpe»): en una cuenta nueva, al arrancar solo sale el del Bluetooth; cada uno de los demás, en el momento
// en que se entiende para qué es, y una sola vez. A quien ya tenía la app no le cambia nada.
//   avisos: al invitar (avisosAntesDeInvitar), al mandar la primera solicitud o el primer mensaje, o si alguien escribe antes; si no pasó nada, al abrir la app por segunda vez
//   segundo plano: cuando ya hubo mensajes de ida y vuelta
//   pantalla completa y sobre otras apps: después de la primera llamada que se contestó
var K_MOMENTOS = 'nexbeat_permisos_momentos', CUANDO = { avisos: ['notifications'], fondo: ['battery'], llamada: ['fullScreen', 'overlay'] }, TRAS_MS = 1500;
function _momentos() { try { return JSON.parse(localStorage.getItem(K_MOMENTOS)) || null; } catch (e) { return null; } } // null = cuenta de antes: todo en fila
function _momPon(o) { try { localStorage.setItem(K_MOMENTOS, JSON.stringify(o)); } catch (e) {} }
export function permisosPorMomentos() { if (!_momentos()) _momPon({ abierta: 0 }); }
var _pidiendo = null;
/** Llegó el momento de pedir [cual] (avisos, fondo o llamada). Uno a la vez, nunca dentro de un chat ni encima de otra pantalla. */
export function permisoMomento(cual) {
  var m = _momentos(); if (!m || m[cual]) return Promise.resolve(false);
  m[cual] = 1; _momPon(m);
  _pidiendo = (_pidiendo || Promise.resolve()).then(function() { return _enFila(CUANDO[cual], false); }).catch(function() {});
  return _pidiendo;
}
/** Antes de irse a otra app a mandar su primera invitación: los avisos. Sin ellos, la solicitud de su amigo llega callada y nadie la acepta. Si no hay
 *  nada que pedir, o algo tapa la pantalla, no se espera. */
export function avisosAntesDeInvitar() {
  var p = permisoMomento('avisos');
  return Promise.race([p, new Promise(function(si) { setTimeout(function() { if (!document.getElementById('nexo-permisos')) si(); }, 700); })]);
}
var _puestos = false;
export function permisosMomentosInstall() {
  if (_puestos || typeof window === 'undefined' || !_momentos()) return; _puestos = true;
  var on = function(ev, f) { window.addEventListener(ev, function(e) { try { f((e && e.detail) || {}); } catch (er) {} }); }, luego = function(c) { setTimeout(function() { permisoMomento(c); }, TRAS_MS); };
  var vio = function(que) { var m = _momentos(); if (!m || m[que]) return; m[que] = 1; _momPon(m); if (m.escribi && m.meEscribieron) luego('fondo'); };
  on('nexo:ble:reqSent', function() { luego('avisos'); }); on('nexo:ble:reqIncoming', function() { luego('avisos'); }); on('nexo:ble:contactAdded', function() { luego('avisos'); });
  on('nexo:ble:messageReceived', function(d) { if (d.groupId) return; luego('avisos'); vio('meEscribieron'); });
  on('nexo:ble:ackStatus', function(d) { if (/^msg/.test(String(d.msgId || '')) && (d.status === 'sent' || d.status === 'delivered')) { luego('avisos'); vio('escribi'); } });
  on('nexo:call', function() { var c = window.bleInterface && window.bleInterface.calls; if (c && !c.call && c.lastEnded && c.lastEnded.active) luego('llamada'); });
}

/** Pide lo que falte y no se haya pedido ya. Se resuelve al terminar (al momento si no falta nada). */
export function permisosEnFila() {
  var m = _momentos(); if (!m) return _enFila(ORDEN, _seguido());
  permisosMomentosInstall(); m.abierta = (m.abierta || 0) + 1; _momPon(m);
  if (m.abierta > 1) permisoMomento('avisos'); // no pasó nada en la primera vez
  return Promise.resolve(); // nada que esperar: la bienvenida sigue
}
function _enFila(cuales, seguido) {
  var pl = _plugin();
  if (!pl || typeof pl.alertSettings !== 'function') return Promise.resolve();
  var faltan = function(r) { var h = _hechos(); return r ? cuales.filter(function(k) { return r[k] === false && !h[k]; }) : []; };
  return _mira(pl).then(function(r0) {
    if (!faltan(r0).length) return;
    return new Promise(function(res) {
      // Nunca encima de otra pantalla, con la app detrás, bloqueada o en una llamada: espera
      (function espera() {
        if (_enLlamada() || pistaTapada() || document.getElementById('nexo-lock') || (_momentos() && document.body.classList.contains('chat-view-active'))) { setTimeout(espera, _momentos() ? 2000 : 700); return; }
        _mira(pl).then(function(r) {
          var p = faltan(r); if (!p.length) { res(); return; }
          var v = vendorKey(r.vendor); if (v && p.indexOf('battery') >= 0 && !_seguido()) p.push('vendor'); // lo que el fabricante esconde aparte
          console.log('[PERMISOS] Se piden una sola vez: ' + p.join(', ')); // i18n-ok: registro
          _fila(pl, p, v, seguido, res);
        });
      })();
    });
  });
}
