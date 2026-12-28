/**
 * BUSCAR A ALGUIEN ENTRE LA GENTE — solo dentro del MODO CONCIERTO (docs/MODO_CONCIERTO.md; la lógica y las reglas están en
 * concierto.js). Antes (3345) era «Buscar a X» en el menú de cualquier chat: el dueño lo escondió el 26-11 por rastreo sin
 * consentimiento; desde el 02-12 solo se abre desde «¿Dónde están todos?» de un grupo con el modo encendido para los dos.
 *  - COLOR (dueño 25-11): 🔵 juntos · 🟢 cerca · 🟡 intermedio (señal de Bluetooth) · 🔴 lejos (GPS; su teléfono manda su ubicación cada
 *    15 s mientras lo buscas) · ⚪ no se le alcanza. Mientras la pantalla está a la vista el escaneo no para (uno largo de 90 s, relanzado
 *    cada minuto); con la app detrás o el teléfono apagado, aquí no gasta nada: ni escaneo, ni GPS, ni brújula (F-250).
 *  - DIBUJO Y FRASE (F-250, visto por el dueño 28-12): find_dial.js pinta y find_guia.js decide; aquí solo se juntan.
 *  - «Muy cerca» sostenido 10 s (azul) → «¡Ya estás con X! ¿Quieres salir del modo concierto?».
 *  - La búsqueda dura 20 min; al cerrar o vencer, el otro deja de mandar su ubicación y aquí se olvida (sin historial).
 *  - «Pantalla de luz»: la pantalla parpadea en colores con tu nombre, para que te vean entre la gente.
 * Datos: find_near.js.
 */
import { nombreO } from './i18n.js'; // F-221
import { alVerse } from './freno_vista.js'; // F-191
import { t, getLang } from './i18n.js';
import { scanPedir, scanSoltar, scanRelanzar } from '../core/scan_usuario.js';
import { _normId, _getBLEContacts, _hasNativeMethod, _safeNativeCall, _getInitials } from './ble_helpers.js';
import { paintAvatar } from './avatar.js'; import { siluetaSi } from './person_avatar.js'; // F-221
import { _getAttachmentPlugins } from './ui_bits.js';
import { myDisplayName } from './display_name.js';
import { haptic } from './haptics.js';
import { nearInfo, nearMuestras, locOf, bearingWord } from './find_near.js';
import { guiaNueva, guiaRumbo, guiaPaso, guiaGira } from './find_guia.js';
import { dialNuevo, dialPon, dialFlecha } from './find_dial.js';
import { ccSeek, ccUnseek, ccLeave, ccSetGeo, CC_COLORS, FOUND_MS } from './concierto.js';
import { uwbTick, uwbNow } from './uwb_cerca.js';

export var FIND_SCAN_MS = 90000;        // escaneo largo que pide la pantalla
export var FIND_RESCAN_MS = 60000;      // y se relanza cada minuto (Android degrada un escaneo largo)

var Z = 'z-index:2147483640;';
var BTN = 'display:block;width:100%;max-width:420px;margin:6px auto;padding:14px;border:none;border-radius:14px;font-size:16px;color:#fff;background:rgba(255,255,255,0.10);';
var _st = null;            // pantalla de buscar abierta

function _tapada() { return document.visibilityState === 'hidden'; }
function _bi() { return (typeof window !== 'undefined' && window.bleInterface) || null; }
export function findName(nx) {
  var c = _getBLEContacts().find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
  if (c && nombreO(c.name) === c.name) return c.name;
  var gs = _bi() && _bi().groups; // alguien del grupo que no es mi contacto (dueño 25-11, punto 19)
  return (gs && typeof gs.memberName === 'function' && gs.memberName(nx)) || nombreO();
}
function _el(tag, css, txt) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (txt) e.textContent = txt; return e; }
function _btn(label, fn, cls) { var b = _el('button', BTN, label); b.type = 'button'; if (cls) b.className = cls; b.addEventListener('click', function(e) { e.stopPropagation(); fn(); }); return b; }
function _age(ms) { var s = Math.max(0, Math.round(ms / 1000)); return s < 90 ? t('find_age_s', '{n} s').replace('{n}', s) : t('find_age_m', '{n} min').replace('{n}', Math.round(s / 60)); }

// ─── pantalla de luz ───
export function openLight() {
  var old = document.getElementById('nexo-find-light'); if (old) old.remove();
  var ov = _el('div', 'position:fixed;inset:0;z-index:2147483645;display:flex;flex-direction:column;justify-content:center;align-items:center;text-align:center;color:#000;transition:background 0.15s;');
  ov.id = 'nexo-find-light';
  ov.appendChild(_el('div', 'font-size:44px;font-weight:800;padding:0 16px;word-break:break-word;', myDisplayName() || 'Nexbeat'));
  ov.appendChild(_el('div', 'font-size:14px;margin-top:12px;opacity:0.7;padding:0 24px;', t('find_light_hint', 'Levanta el teléfono para que te vean. Toca para cerrar.')));
  var cs = ['#ffffff', '#00e5ff', '#ff2bd6', '#ffe600'], i = 0;
  ov.style.background = cs[0];
  var ve = true, tm = setInterval(function() { if (!ov.isConnected) { clearInterval(tm); return; } if (!ve) return; i = (i + 1) % cs.length; ov.style.background = cs[i]; }, 450);
  ov.addEventListener('click', function() { clearInterval(tm); ov.remove(); });
  document.body.appendChild(ov); alVerse(ov, function(x) { ve = x; });
  return ov;
}

// ─── escaneo sin parar mientras se busca (pantalla de una persona o «¿Dónde están todos?») ───
var _sc = { want: 0, mine: false, at: 0, tryAt: 0, timer: null };
function _scanTick() {
  var bi = _bi();
  if (!_sc.want || _tapada() || !bi || !bi.nativePlugin || !_hasNativeMethod(bi.nativePlugin, 'startScan')) return;
  if ((bi._btIsOff && bi._btIsOff()) || bi._cameraBlePaused || bi._scanUnsupported) return;
  var now = Date.now();
  if (_sc.mine && now - _sc.at < FIND_RESCAN_MS) { if (!bi.isScanning) bi.isScanning = true; return; } // el mío sigue (aunque otro temporizador lo diera por parado)
  if (now - _sc.tryAt < 5000) return;
  _sc.tryAt = now;
  // M1c paso B (06-12): se PIDE al único escáner del proceso (who 'usuario', con su duración larga). Si hay uno en marcha entra en él y
  // lo alarga (no se para y se rearranca: antes cada relanzamiento gastaba un arranque del cupo de Android); si no cabe aún, el nativo lo
  // arranca solo en cuanto quepa. Ya no se mira aquí la ventana de 5/30 s: la cuenta el nativo, de todo el proceso.
  // s21-fx-dueños: la petición es la misma de «Agregar» y de la recuperación de Fénix (scan_usuario.js): el relanzado no para el
  // escaneo si otro lo tiene pedido (solo lo alarga) y al soltar solo se para si esta pantalla era la última
  var que = { filtered: true, durationMs: FIND_SCAN_MS, who: 'usuario' };
  var pide = function() { return _safeNativeCall(bi.nativePlugin, 'startScan', que); };
  // el mío lleva ya un minuto: se relanza (Android degrada un escaneo largo), como antes; el plan lo cuenta en el cupo como cualquiera
  var go = _sc.mine && _hasNativeMethod(bi.nativePlugin, 'stopScan') ? scanRelanzar('buscar', FIND_SCAN_MS, function() { return _safeNativeCall(bi.nativePlugin, 'stopScan', { who: 'usuario' }); }, pide) : scanPedir('buscar', FIND_SCAN_MS, pide);
  go.then(function(r) {
    if (!_sc.want) { scanSoltar('buscar', function() { return _safeNativeCall(bi.nativePlugin, 'stopScan', { who: 'usuario' }); }).catch(function() {}); return; }
    if (r && r.started === false) { _sc.tryAt = now + Math.max(0, Math.min(25000, Number(r.retryInMs) || 0)); return; } // ya está pedido: el nativo lo arranca
    _sc.mine = true; _sc.at = Date.now();
    bi.isScanning = true; bi._autoScanActive = false;
    if (typeof bi.updateScanButton === 'function') bi.updateScanButton();
  }).catch(function(e) { console.warn('[FIND] No se pudo buscar por Bluetooth: ' + (e && e.message)); });
}
// el nativo paró el escaneo por su cuenta (se acabó su tiempo): el siguiente repaso lo relanza
if (typeof window !== 'undefined') window.NEXO_findScanStopped = function() { if (_sc.mine) { _sc.mine = false; _sc.tryAt = 0; } };
// Con la app detrás o el teléfono apagado nadie mira: se para, y sigue al volver (F-250)
function _scanVista() { if (!_sc.want) return; if (_tapada()) { clearInterval(_sc.timer); _sc.timer = null; _scanPara(); } else { if (!_sc.timer) _sc.timer = setInterval(_scanTick, 1000); _sc.tryAt = 0; _scanTick(); } }
export function scanHold() {
  if (!_sc.want++) document.addEventListener('visibilitychange', _scanVista);
  if (_tapada()) return;
  if (!_sc.timer) _sc.timer = setInterval(_scanTick, 1000);
  _scanTick();
}
export function scanRelease() {
  if (_sc.want > 0) _sc.want--;
  if (_sc.want) return;
  document.removeEventListener('visibilitychange', _scanVista);
  clearInterval(_sc.timer); _sc.timer = null;
  _scanPara();
}
function _scanPara() {
  var bi = _bi(), was = _sc.mine;
  _sc.mine = false; _sc.at = 0;
  if (!was || !bi || !bi.nativePlugin || !_hasNativeMethod(bi.nativePlugin, 'stopScan')) scanSoltar('buscar', function() {}).catch(function() {}); // nada suyo en marcha: solo deja de contar
  if (!was || !bi || !bi.nativePlugin) return;
  if (_hasNativeMethod(bi.nativePlugin, 'stopScan')) scanSoltar('buscar', function() { return _safeNativeCall(bi.nativePlugin, 'stopScan', { who: 'usuario' }); }).catch(function() {});
  bi.isScanning = false;
  if (typeof bi.updateScanButton === 'function') bi.updateScanButton();
}

// ─── ubicación (la mía: para la distancia al buscado; y la del buscado, para quien lo busca: concierto.js) ───
/** Sigue mi ubicación: onPos({la, lo, ac, ts}), onErr('perm'|'gps'). Devuelve la función que la para. */
export function geoWatch(onPos, onErr) {
  var live = true, cap = null, web = null;
  var G = _getAttachmentPlugins().Geolocation;
  var ok = function(pos) { if (live && pos && pos.coords) onPos({ la: pos.coords.latitude, lo: pos.coords.longitude, ac: pos.coords.accuracy || 0, ts: Date.now() }); };
  var bad = function(e) { if (live) onErr(/denied|permission|permiso/i.test((e && e.message) || '') ? 'perm' : 'gps'); };
  if (G && typeof G.watchPosition === 'function') {
    var ask = (typeof G.checkPermissions === 'function' && typeof G.requestPermissions === 'function')
      ? G.checkPermissions().then(function(p) { return (p.location === 'granted' || p.coarseLocation === 'granted') ? p : G.requestPermissions(); })
        .then(function(p) { if (p.location !== 'granted' && p.coarseLocation !== 'granted') throw new Error('permiso denegado'); })
      : Promise.resolve();
    ask.then(function() {
      return G.watchPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 }, function(pos, err) { if (err) bad(err); else ok(pos); });
    }).then(function(id) { if (!live) { try { G.clearWatch({ id: id }); } catch (e) {} return; } cap = id; }).catch(bad);
  } else if (typeof navigator !== 'undefined' && navigator.geolocation) web = navigator.geolocation.watchPosition(ok, bad, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
  else setTimeout(function() { bad(null); }, 0);
  return function stop() {
    live = false;
    try {
      if (cap !== null && G && G.clearWatch) G.clearWatch({ id: cap });
      if (web !== null && navigator.geolocation) navigator.geolocation.clearWatch(web);
    } catch (e) {}
  };
}
/** Concierto (opción B del dueño): el permiso de ubicación «mientras se usa» se pide al ENTRAR al modo, con la app abierta; así el
 *  servicio puede llevar el tipo «ubicación» y el nativo mandar la ubicación si la app se duerme durante una búsqueda. */
export function geoAsk() {
  var G = _getAttachmentPlugins().Geolocation;
  if (!G || typeof G.checkPermissions !== 'function' || typeof G.requestPermissions !== 'function') return Promise.resolve(false);
  return G.checkPermissions().then(function(p) { return (p.location === 'granted' || p.coarseLocation === 'granted') ? p : G.requestPermissions(); })
    .then(function(p) { return p.location === 'granted' || p.coarseLocation === 'granted'; }, function() { return false; });
}
ccSetGeo(geoWatch, geoAsk);

// ─── brújula y pasos ───
// Hacia dónde apunta: acostado, el borde de arriba; de pie (como para una foto), la espalda del teléfono. Con alpha solo, de pie salta.
function _rumboDe(e) {
  if (typeof e.webkitCompassHeading === 'number') return e.webkitCompassHeading;
  if (!e.absolute || typeof e.alpha !== 'number') return null;
  var r = Math.PI / 180, a = e.alpha * r, b = (Number(e.beta) || 0) * r, g = (Number(e.gamma) || 0) * r, w = Math.abs(Math.sin(b));
  var x = -Math.cos(b) * Math.sin(a) - w * (Math.cos(a) * Math.sin(g) + Math.sin(a) * Math.sin(b) * Math.cos(g));
  var y = Math.cos(b) * Math.cos(a) - w * (Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.sin(b) * Math.cos(g));
  return Math.atan2(x, y) / r;
}
function _onOrient(e) {
  var st = _st, h = st && e ? _rumboDe(e) : null, now = Date.now();
  if (h === null || !isFinite(h)) return;
  var so = (typeof window !== 'undefined' && window.screen && window.screen.orientation && window.screen.orientation.angle) || 0;
  st.heading = ((h + so) % 360 + 360) % 360; st.headingAt = now;
  guiaRumbo(st.guia, st.heading, now);
  if (now - st.giraAt < 100) return;
  st.giraAt = now;
  var g = guiaGira(st.guia, st.heading); // la flecha y la palabra giran con el teléfono
  if (g) { dialFlecha(st.dial, g.dir); _frase(st, g); }
}
// ¿Voy caminando? El tirón de cada paso: cuánto se aparta la fuerza de su media, en el último segundo
function _onMotion(e) {
  var st = _st, a = st && e && e.accelerationIncludingGravity;
  if (!a || typeof a.x !== 'number') return;
  var now = Date.now(), f = Math.hypot(a.x, a.y || 0, a.z || 0), P = st.paso, k = Math.min(1, Math.max(1, now - (P.at || now)) / 1000);
  if (!P.at) P.m = f;
  P.at = now; P.v += k * ((f - P.m) * (f - P.m) - P.v); P.m += k * (f - P.m);
  if (P.v < 0.8) P.desde = 0; else { if (!P.desde) P.desde = now; if (now - P.desde > 1500) P.si = now; }
}

// ─── la pantalla ───
/** Abre «Buscar a …» (solo dentro del modo concierto: si no estamos los dos en el modo de un grupo, no abre). */
export function openFind(nx, name, gid) {
  nx = _normId(nx);
  if (!/^nx[0-9a-z]{8}$/.test(nx)) return null;
  closeFind();
  var seek = ccSeek(nx, gid);
  if (!seek) { console.warn('[FIND] ' + nx + ' no está en el modo concierto contigo'); return null; }
  var nm = name || findName(nx);
  var ov = _el('div', 'position:fixed;inset:0;' + Z + 'background:var(--nx-bg,#0b0c1a);color:#fff;display:flex;flex-direction:column;align-items:stretch;padding:calc(16px + var(--nx-arriba,0px)) 16px 16px;box-sizing:border-box;overflow-y:auto;text-align:center;');
  ov.id = 'nexo-find'; ov.__nexoClose = function() { closeFind(); }; // 03-12: sin ✕, el gesto de atrás (chat_nav.js)
  var head = _el('div', 'display:flex;align-items:center;gap:12px;text-align:left;margin-bottom:8px;');
  var av = _el('div', 'width:44px;height:44px;border-radius:50%;flex:none;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,0.12);font-weight:700;position:relative;');
  var avs = _el('span', '', _getInitials(nm)); siluetaSi(avs, nm); av.appendChild(avs);
  try { paintAvatar(av, nx, avs); } catch (e) {}
  head.appendChild(av);
  head.appendChild(_el('div', 'flex:1;min-width:0;font-size:18px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;', t('find_title', 'Buscar a {name}').replace('{name}', nm)));
  var x = _btn('✕', function() { closeFind(); }, 'find-close'); x.style.cssText = 'width:40px;height:40px;border:none;border-radius:50%;background:rgba(255,255,255,0.10);color:#fff;font-size:18px;flex:none;';
  x.setAttribute('aria-label', t('find_close', 'Cerrar'));
  head.appendChild(x); ov.appendChild(head);
  var dial = dialNuevo(); ov.appendChild(dial.el);
  var lv = _el('div', 'font-size:26px;font-weight:700;min-height:34px;line-height:1.25;'); lv.className = 'find-level'; lv.setAttribute('aria-live', 'polite'); ov.appendChild(lv);
  var geo = _el('div', 'font-size:15px;min-height:40px;margin:6px 8px 10px;opacity:0.8;'); geo.className = 'find-geo'; ov.appendChild(geo);
  var left = _el('div', 'font-size:12px;opacity:0.6;margin:auto 8px 8px;'); left.className = 'find-left'; ov.appendChild(left);
  ov.appendChild(_btn('💡 ' + t('find_light', 'Pantalla de luz'), openLight, 'find-light'));
  ov.appendChild(_btn(t('find_end', 'Terminar la búsqueda'), function() { closeFind(); }, 'find-end'));
  document.body.appendChild(ov);
  _st = { nx: nx, g: seek.g, until: seek.until, name: nm, el: ov, dial: dial, lv: lv, geoEl: geo, left: left, guia: guiaNueva(), paso: { m: 0, v: 0, at: 0, desde: 0, si: 0 }, stopGeo: null, me: null, geoErr: '', nota: '', nearSince: 0, askAt: 0, giraAt: 0, on: false };
  document.addEventListener('visibilitychange', _aLaVista);
  scanHold(); _aLaVista();
  console.log('[FIND] Buscar a ' + nx + ' abierto');
  return ov;
}

// Lo que gasta (escaneo, GPS, brújula, reloj) solo corre con la pantalla a la vista; al volver sigue la misma búsqueda (F-250)
function _enciende(st) {
  if (st.on) return;
  st.on = true;
  window.addEventListener('deviceorientationabsolute', _onOrient); window.addEventListener('deviceorientation', _onOrient); window.addEventListener('devicemotion', _onMotion);
  st.timer = setInterval(_paint, 1000);
}
function _apaga(st) {
  if (!st.on) return;
  st.on = false;
  clearInterval(st.timer);
  if (st.stopGeo) { try { st.stopGeo(); } catch (e) {} st.stopGeo = null; }
  window.removeEventListener('deviceorientationabsolute', _onOrient); window.removeEventListener('deviceorientation', _onOrient); window.removeEventListener('devicemotion', _onMotion);
  st.nearSince = 0;
}
function _aLaVista() { if (!_st) return; if (_tapada()) _apaga(_st); else { _enciende(_st); _paint(); } }

/** Cierra la pantalla y termina la búsqueda (found: porque lo encontré). */
export function closeFind(found, luego) {
  var st = _st;
  if (!st) return;
  _st = null;
  _apaga(st); scanRelease();
  document.removeEventListener('visibilitychange', _aLaVista);
  ccUnseek(st.nx, !!found, luego);
  var fo = document.getElementById('nexo-find-found'); if (fo) fo.remove();
  if (st.el && st.el.parentNode) st.el.remove();
  console.log('[FIND] Buscar a ' + st.nx + ' cerrado' + (found ? ' (encontrado)' : ''));
}

// F-250 (dueño 28-12): el azul es el aviso de que ya están juntos; sostenido 10 s, pregunta si salir del modo. «Seguir»: no vuelve a preguntar hasta que se separen
function _foundAsk(st) {
  if (document.getElementById('nexo-find-found')) return;
  haptic('confirm');
  var ov = _el('div', 'position:fixed;left:16px;right:16px;bottom:24px;z-index:2147483642;background:#16182c;border:1px solid rgba(255,255,255,0.14);border-radius:18px;padding:18px;text-align:center;color:#fff;box-shadow:0 12px 40px rgba(0,0,0,0.5);');
  ov.id = 'nexo-find-found';
  ov.appendChild(_el('div', 'font-size:20px;font-weight:700;margin-bottom:4px;', t('find_found', '¡Ya estás con {name}!').split('{name}').join(st.name)));
  ov.appendChild(_el('div', 'font-size:14px;opacity:0.75;margin-bottom:10px;', t('find_found_q', '¿Quieres salir del modo concierto?')));
  var yes = _btn(t('find_found_end', 'Salir'), function() { closeFind(true, function() { ccLeave(st.g); }); }, 'find-found-end'); yes.style.background = 'var(--nx-grad,#00c8ff)';
  ov.appendChild(yes);
  ov.appendChild(_btn(t('find_found_more', 'Seguir'), function() { ov.remove(); st.askAt = Date.now(); st.dicho = true; }, 'find-found-more'));
  document.body.appendChild(ov);
}

// D-19 (dueño 26-12): los metros que mide UWB, en su idioma
function _metros(n) {
  var l = getLang(), u = { style: 'unit', unit: 'meter', maximumFractionDigits: 0 };
  try { if (Intl.NumberFormat.supportedLocalesOf([l]).length) return new Intl.NumberFormat(l, u).format(n); } catch (e) {}
  return n + ' m'; // Android no trae ese idioma
}
function _may(x) { return x.charAt(0).toLocaleUpperCase() + x.slice(1); }
var DIR = {
  frente: function() { return t('find_uwb_front', 'De frente'); }, detras: function() { return t('find_uwb_back', 'Detrás de ti'); },
  derecha: function() { return t('find_g_right', 'Hacia tu derecha'); }, izquierda: function() { return t('find_g_left', 'Hacia tu izquierda'); },
  frente_der: function() { return t('find_g_fright', 'Adelante, a tu derecha'); }, frente_izq: function() { return t('find_g_fleft', 'Adelante, a tu izquierda'); },
  juntos: function() { return t('find_c_blue', 'Juntos: a unos pasos'); }, vuelta: function() { return t('find_g_turn', 'Da una vuelta despacio'); }, camina: function() { return t('find_g_walk', 'Camina despacio'); }
};
function _pon(el, x) { if (el.textContent !== x) el.textContent = x; }
// La frase grande y la chica: salen las dos del mismo paso (find_guia.js)
function _frase(st, c) {
  if (DIR[c.frase]) _pon(st.lv, DIR[c.frase]());
  _pon(st.geoEl, c.chica === 'acercas' ? t('find_up', 'Te estás acercando') : c.chica === 'alejas' ? t('find_down', 'Te estás alejando') : c.chica === 'gira' && !st.nota ? t('find_g_turns', 'La flecha gira contigo') : st.nota);
}

function _paint() {
  var st = _st;
  if (!st) return;
  var now = Date.now();
  if (now >= st.until) { closeFind(); return; }
  var i = nearInfo(st.nx, now), rl = locOf(st.nx, now);
  uwbTick(st.nx, st.g, i.level >= 0); // D-19 (sin el chip o sin permiso, no hace nada)
  // su ubicación llegó: también hace falta la mía (distancia y flecha); sin ella, el GPS no se enciende
  if (rl && !st.stopGeo && st.on) st.stopGeo = geoWatch(function(me) { if (_st === st) { st.me = me; st.geoErr = ''; } }, function(e) { if (_st === st) st.geoErr = e; });
  var h = st.headingAt && now - st.headingAt < 3000 ? st.heading : null;
  var c = guiaPaso(st.guia, { now: now, s: i, p: nearMuestras(st.nx), u: uwbNow(st.nx), me: st.me, su: rl, h: h, anda: now - st.paso.si < 2500 });
  var txt = c.m !== null ? _metros(c.m) : c.gps && !c.gps.junto ? c.gps.txt : { blue: _may(t('cc_c_blue', 'juntos')), green: t('find_c_green', 'Cerca'), yellow: t('find_c_yellow', 'Intermedio'), red: t('find_c_red', 'Lejos'), grey: '?' }[c.col];
  dialPon(st.dial, CC_COLORS[c.col], c.col, txt, c.frase === 'vuelta');
  dialFlecha(st.dial, c.dir, c.sig);
  if (c.sube) haptic('confirm'); // mejoró: un toque
  st.lv.dataset.level = String(i.level); st.lv.dataset.color = c.col;
  // la nota: lo que hace falta saber cuando no se puede decir nada mejor
  st.nota = c.gps && c.gps.edad > 45000 ? t('find_geo_age', 'su ubicación de hace {s}').replace('{s}', _age(c.gps.edad))
    : c.frase === 'vuelta' ? t('find_g_sure', 'La flecha sale cuando es segura')
    : c.gps && c.gps.junto ? t('find_geo_close', 'Los GPS dicen que están muy cerca: sigue la señal de Bluetooth.')
    : c.frase === 'espera' ? (st.geoErr === 'perm' ? t('find_geo_noperm', 'Activa la ubicación del teléfono para ver a qué distancia está.') : t('find_geo_wait', 'Buscando tu ubicación para ver la distancia…'))
    : c.frase === 'nada' ? t('find_wait_loc', 'Esperando su ubicación… (su teléfono la manda mientras lo buscas)') : '';
  if (c.frase === 'gps') { var w = bearingWord(c.gps.rumbo); _pon(st.lv, t('find_geo', 'A unos {d} hacia el {dir}').replace('{d}', c.gps.txt).replace('{dir}', t(w[0], w[1]))); }
  else if (c.frase === 'nada') _pon(st.lv, i.lastAt ? t('find_lost', 'Dejé de verlo hace {s}').replace('{s}', _age(now - i.lastAt)) : t('find_c_grey', 'Aún no se le alcanza'));
  else if (c.frase === 'espera') _pon(st.lv, t('find_c_red', 'Lejos'));
  _frase(st, c);
  st.left.textContent = t('find_left', 'La búsqueda termina sola en {t}').replace('{t}', Math.max(1, Math.ceil((st.until - now) / 60000)) + ' min');
  // encontrado: «juntos» (azul) sostenido 10 s
  if (c.col === 'blue') { if (!st.nearSince) st.nearSince = now; } else { st.nearSince = 0; st.dicho = false; }
  if (st.nearSince && now - st.nearSince >= FOUND_MS && !st.dicho && now - st.askAt > 60000) _foundAsk(st);
}

/** [pruebas] estado de la pantalla abierta */
export function _findState() { return _st; }
if (typeof window !== 'undefined') window.__nexoFind = _findState;
