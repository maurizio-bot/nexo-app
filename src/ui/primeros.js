/**
 * Nexbeat — LOS PRIMEROS 10 MINUTOS (DOC2 del privado, `negocio/DOC2_PRIMEROS_10_MINUTOS.md`; dueño 29-11: «el momento más
 * importante… fluido, fácil y rápido»; aprobó el recorrido y los 12 cambios). Aquí vive lo del primer arranque que no es de otra pantalla:
 *  - PORTADA (#4/#8): antes de cualquier diálogo de Android, la portada (logo, «Una app, todos los caminos.») dice para qué es el
 *    Bluetooth y que Android va a preguntar; el diálogo sale al tocar «Empezar». Reemplaza la guía de 10 pantallas en la primera vez
 *    (la guía sigue en Ajustes → Diagnóstico y ayuda). Solo en una instalación nueva sin el permiso: quien ya usa la app no la ve.
 *  - BIENVENIDA ≤ 40 s (dueño 05-12, ESTANDAR §1.9 l): identidad automática (el NEXO ID y, hasta que se ponga su nombre en Perfil,
 *    el del teléfono: ya no hay «¿Cómo te llamas?» al arrancar); al abrir solo «Dispositivos cercanos»; los AVISOS con el PRIMER
 *    contacto («¿Te aviso cuando X te escriba?»); la batería y la pregunta del diagnóstico, después del primer chat.
 *  - INVITACIÓN (#2/#3/#7): llegó por el enlace de un amigo (tocado o desde Google Play): «Ana te está esperando» → [Hablar con Ana]
 *    → un toque y quedan conectados (el enlace es el «sí» de Ana) → se abre el chat con un saludo listo para mandar. Al que invitó:
 *    «Luis ya está en Nexbeat».
 *  - LISTA VACÍA (#6; 05-12): invitar con un enlace, «Tengo su ID o su enlace» y «Cerca de ti», que muestra aquí a quien está cerca
 *    + «Eres de los primeros». El chat de prueba pasó a ser la guía interactiva, el chat «Nexbeat» fijo arriba (guia_chat.js).
 *  - MOMENTO MÁGICO (#9, una vez): «Ana está cerca. Apaga tu internet y escríbele» y «Llegó sin internet ✨».
 *  - PISTA (#8): la primera vez que se abre un chat, sus gestos; desde 01-12 en pistas.js (archivo común de pistas de primer uso).
 * Prueba: tests/sim/primeros.js (recorrido completo, #12).
 */
import { abreLegal } from './legal.js';
import { nombreO } from './i18n.js'; // F-222
import { isBlocked } from './bloqueo.js'; import { openBlockSheet } from './bloqueo_ui.js'; // F-104
import { esOculto } from './chats_ocultos.js'; // D-11
import { t } from './i18n.js';
import { shareInvite } from './invite.js';
import { displayNameLocked, conNombre } from './display_name.js';
import { vaultLoadContacts } from '../vault/vault_manager.js';
import { pistasChat } from './pistas.js';
import { guiaEmpieza, guiaAbrir, guiaAviso } from './guia_chat.js'; // dueño 05-12: la guía interactiva (chat «Nexbeat» fijo arriba)
import { saludoPendiente, saludoToca } from './enviadas.js'; // F-94
import { _vaultLoadMessages } from './ble_helpers.js';
import { cuentaPortada } from './cuenta_inicio.js'; // Fénix fase 3 (06-12): «Crear cuenta» / «Ya tengo cuenta»
import { permisosPorMomentos, terminosAcepta } from './permisos_fila.js';
import { ponLetrero } from './toast.js';
import { btIcono } from './bt_icono.js';

var K_FIRST = 'nexbeat_primera_vez';   // '1' desde la portada hasta que se pidieron los permisos
var K_PORTADA = 'nexbeat_portada';     // '1' = ya se vio la portada
var K_MAGIA_LLEGO = 'nexbeat_magia_llego', K_PISTA_LLAMADA = 'nexbeat_pista_llamada';
var WELCOME_DONE = 'nexo_welcome_done'; // el de welcome_guide.js: la guía larga ya no sale sola
// 05-12 (§1.9 l): desde la portada hasta el primer chat (o 3 días) no se pide nada que no haga falta aún (p. ej. el diagnóstico)
var K_BIEN = 'nexbeat_bienvenida', BIEN_MAX_MS = 3 * 86400000;

function _get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function _set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function _bi() { try { return window.bleInterface || (window.NEXO && window.NEXO.app && window.NEXO.app.bleInterface) || null; } catch (e) { return null; } }
function _nid(x) { return String(x || '').trim().toLowerCase(); }
function _el(tag, cls, txt) { var e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; }
function _nameOf(nx) {
  try { var c = (vaultLoadContacts() || []).find(function(x) { return _nid(x.nexoId || x.deviceUUID) === _nid(nx); }); return (c && (c.name || c.displayName)) || ''; } catch (e) { return ''; }
}
function _toast(txt, ms) {
  try {
    var d = _el('div', '', txt); d.id = 'nx-pri-toast'; d.setAttribute('role', 'status');
    ponLetrero(d, ms); return d;
  } catch (e) {}
  return null;
}

/** ¿Sigue la bienvenida (de la portada al primer chat, 3 días como mucho)? Mientras, nada de preguntas que no hagan falta ya. */
export function bienvenidaEnCurso() { var v = Number(_get(K_BIEN) || 0); return v > 0 && Date.now() - v < BIEN_MAX_MS; }
export function bienvenidaTermina() { if (_get(K_BIEN) && _get(K_BIEN) !== '0') { _set(K_BIEN, '0'); console.log('[PRIMEROS] Bienvenida terminada (primer chat)'); } }
/** ¿Es la primera vez (pasó por la portada y aún no se pidieron los avisos)? */
export function primeraVez() { return _get(K_FIRST) === '1'; }
export function primeraVezHecha() { _set(K_FIRST, '0'); } // F-132: tras los permisos en fila
/** Lógica PURA: ¿sale la portada? Solo si nunca se vio (ni la portada ni la guía vieja) y falta el permiso del Bluetooth. */
export function portadaNeeded(granted, portadaSeen, welcomeSeen) { return !granted && !portadaSeen && !welcomeSeen; }

function _styles() {
  if (document.getElementById('nx-pri-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-pri-styles';
  s.textContent = [
    '.nx-pri-p{position:fixed;inset:0;z-index:2147483647;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px 18px calc(24px + env(safe-area-inset-bottom,0px));box-sizing:border-box;}',
    '.nx-pri-p .pi{width:100%;max-width:380px;display:flex;flex-direction:column;align-items:center;text-align:center;}',
    '.nx-pri-p .pm{width:92px;height:92px;border-radius:26px;background:#fff url(assets/nexo_logo.png) center/cover no-repeat;margin-bottom:18px;}',
    '.nx-pri-p .pn{font-size:34px;font-weight:800;letter-spacing:-.5px;}',
    '.nx-pri-p .pf{font-size:18px;color:rgba(255,255,255,.8);margin:4px 0 22px;}',
    '.nx-pri-p .pf b{background:linear-gradient(90deg,#5fd8ff,#c58bff);-webkit-background-clip:text;background-clip:text;color:transparent;}',
    '.nx-pri-p ul{list-style:none;padding:0;margin:0 0 18px;text-align:left;width:100%;}',
    '.nx-pri-p li{display:flex;gap:10px;align-items:flex-start;font-size:14.5px;line-height:1.45;color:rgba(255,255,255,.86);margin:0 0 10px;}',
    '.nx-pri-p li span:first-child{font-size:18px;line-height:1.2;}',
    '.nx-pri-p{align-items:flex-start;overflow-y:auto;}.nx-pri-p .pi{margin:auto;}.nx-pri-p .pm{width:64px;height:64px;border-radius:18px;margin-bottom:10px;}.nx-pri-p .pn{font-size:28px;}.nx-pri-p .pf{font-size:16px;margin:2px 0 14px;}',
    '.nx-pri-p .pp{font-size:13px;line-height:1.5;color:rgba(255,255,255,.72);margin:0 0 12px;}.nx-pri-p .pp.pq{align-self:flex-start;text-align:left;font-size:15px;font-weight:700;color:#fff;margin:0 0 8px;}',
    '.nx-pri-p li b{display:block;font-size:14.5px;color:#fff;}.nx-pri-p li small{display:block;font-size:12.5px;line-height:1.4;color:rgba(255,255,255,.72);}.nx-pri-p ul{margin:0 0 6px;}',
    '@media (max-height:760px){.nx-pri-p{padding-top:14px;padding-bottom:10px;}.nx-pri-p .pm{width:44px;height:44px;border-radius:12px;margin-bottom:6px;}.nx-pri-p .pn{font-size:22px;}.nx-pri-p .pf{font-size:14px;margin-bottom:8px;}.nx-pri-p li{margin-bottom:6px;}.nx-pri-p li b{font-size:14px;}.nx-pri-p li small{font-size:12px;line-height:1.3;}.nx-pri-p .pp{font-size:12px;line-height:1.4;margin-bottom:8px;}.nx-pri-p .nx-pri-btn{padding:12px;}.nx-pri-p .nx-pri-ghost{margin-top:4px;}}',
    '.nx-pri-p .pp a{color:#5fd8ff;text-decoration:underline;padding:15px 0 14px;position:relative;}',
    '.nx-pri-p .pc{width:92px;height:92px;border-radius:50%;margin-bottom:20px;display:flex;align-items:center;justify-content:center;background:linear-gradient(135deg,#00c8ff,#a855f7);}.nx-pri-p .nx-pri-btn{margin-top:26px;}.nx-pri-p .pp{margin-top:20px;}.nx-pri-p .pf{text-wrap:balance;}',
    '.nx-pri-btn{display:block;width:100%;padding:15px;border:none;border-radius:16px;font-size:17px;font-weight:700;color:#fff;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);box-shadow:0 10px 30px rgba(0,200,255,.3),0 4px 14px rgba(168,85,247,.32);font-family:inherit;}',
    '.nx-pri-ghost{display:block;width:100%;margin-top:10px;padding:11px;border:none;background:transparent;color:rgba(255,255,255,.66);font-size:14px;cursor:pointer;font-family:inherit;}',
    '#nx-espera{position:fixed;inset:0;z-index:2147483647;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px 18px;box-sizing:border-box;}',
    '#nx-espera .ei{width:100%;max-width:370px;text-align:center;}',
    '#nx-espera .ea{width:84px;height:84px;margin:0 auto 16px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:36px;font-weight:800;background:linear-gradient(135deg,#00c8ff,#a855f7);box-shadow:0 0 0 8px rgba(0,200,255,.15),0 0 40px rgba(168,85,247,.45);}',
    '#nx-espera .et{font-size:26px;font-weight:800;margin:0 0 8px;}',
    '#nx-espera .es{font-size:14.5px;line-height:1.5;color:rgba(255,255,255,.7);margin:0 0 20px;min-height:22px;}',
    '#nx-pri-toast{position:fixed;left:14px;right:14px;top:calc(12px + env(safe-area-inset-top,0px));z-index:2147483646;max-width:440px;margin:0 auto;padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,rgba(0,200,255,.95),rgba(168,85,247,.95));color:#fff;font-size:14px;line-height:1.45;box-shadow:0 8px 30px rgba(0,0,0,.4);}',
    '.nx-pri-empty{box-sizing:border-box;width:100%;min-width:0;padding:18px 16px;display:flex;flex-direction:column;gap:10px;text-align:left;}',
    '.nx-pri-empty .eh{font-size:18px;font-weight:800;color:var(--nx-text,#fff);margin:0 0 2px;}',
    '.nx-pri-empty .eb{font-size:13.5px;color:var(--nx-muted,#aab);line-height:1.45;margin:0 0 6px;}',
    '.nx-pri-card{display:flex;align-items:center;gap:14px;width:100%;padding:16px;border-radius:18px;border:1px solid var(--nx-line,#2a2b40);background:var(--nx-surface,#16172a);color:var(--nx-text,#fff);font-family:inherit;text-align:left;cursor:pointer;}',
    '.nx-pri-card .ci{width:46px;height:46px;flex-shrink:0;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:24px;background:linear-gradient(135deg,#00c8ff,#a855f7);}',
    // F-95 (dueño 24-12): la franja del «+» (56 de ancho, a 16 del borde) queda sin texto en las tarjetas y en quien sale cerca: esté donde esté la lista, no tapa nada (y arriba, ancho fijo: un nombre largo cerca corría las tarjetas debajo del «+»)
    '.nx-pri-empty .nx-pri-card{padding-right:50px;}.nx-pri-empty #nx-pri-near-list{margin-right:50px;}',
    '.nx-pri-card.wa .ci{background:#25d366;}',
    '.nx-pri-card .ct{font-size:16px;font-weight:700;display:block;}',
    '.nx-pri-card .cs{font-size:12.5px;color:var(--nx-muted,#aab);display:block;margin-top:2px;line-height:1.35;}',
    '.nx-pri-card .cn{display:flex;flex-direction:column;gap:6px;margin-top:8px;}',
    '.nx-pri-card .cn .ble-found-row{padding:6px 0;}'
  ].join('\n');
  document.head.appendChild(s);
}

// «Al continuar aceptas los Términos de uso y la Política de privacidad», con los dos enlaces, y la edad, que es una recomendación (dueño 27-12)
function _legal() {
  var d = _el('div', 'pp'), W = 'https://maurizio-bot.github.io/nexo-app/', hay = { '{t}': [t('in_terminos', 'Términos de uso'), 'terminos.html'], '{p}': [t('about_privacy', 'Política de privacidad'), 'privacidad.html'] };
  t('in_legal', 'Al continuar aceptas los {t} y la {p}.').split(/(\{[tp]\})/).forEach(function(x) {
    if (!hay[x]) { d.append(x); return; }
    var a = _el('a', '', hay[x][0]); a.setAttribute('role', 'button'); a.href = W + hay[x][1]; a.onclick = function(e) { e.preventDefault(); abreLegal(hay[x][1].slice(0, -5)); }; d.append(a);
  });
  d.append(' ' + t('in_edad', 'Edad recomendada: 16 años o más.'));
  return d;
}
/** PORTADA (#4/#8). Resuelve al tocar «Empezar». Marca la primera vez y da la guía larga por vista (queda en Ajustes). */
export function portada() {
  return new Promise(function(resolve) {
    if (typeof document === 'undefined') { resolve(); return; }
    _styles();
    var ov = _el('div'); ov.id = 'nx-portada'; ov.className = 'nx-pri-p'; ov.setAttribute('role', 'dialog');
    var box = _el('div', 'pi'); ov.appendChild(box);
    box.appendChild(_el('div', 'pm'));
    box.appendChild(_el('div', 'pn', 'Nexbeat'));
    var f = _el('div', 'pf'); f.innerHTML = t('pri_frase2', 'Habla con los tuyos, <b>con internet o sin internet.</b>'); box.appendChild(f); // texto fijo de la app
    // F-269 (dueño 29-12): una frase y un botón; el único permiso antes de la lista es el del Bluetooth, y los demás salen cuando hacen falta (permisos_fila.js)
    // «Aceptar y continuar» crea la cuenta, como antes «Crear cuenta»; debajo, «Ya tengo cuenta» (cuenta_inicio.js)
    var go = _el('button', 'nx-pri-btn', t('in_empezar', 'Empezar')); go.id = 'nx-portada-ok';
    box.appendChild(go);
    var fin = function(modo) {
      _set(K_PORTADA, '1'); _set(WELCOME_DONE, '1'); terminosAcepta();
      // una cuenta recuperada (o que se está recuperando con Fénix) no es «la primera vez»: ni guía ni bienvenida
      if (modo === 'nueva') { _set(K_FIRST, '1'); _set(K_BIEN, String(Date.now())); permisosPorMomentos(); guiaEmpieza(); }
      console.log('[PRIMEROS] Portada vista (' + modo + '): ahora el permiso del Bluetooth');
      // La cuenta recuperada ya está escrita, pero la identidad y el protocolo 2 se cargan al abrir la app (main.js, antes de la
      // portada) con una llave nueva: se reinicia para arrancar con las suyas (como Fénix)
      if (modo === 'recuperada') { try { window.location.reload(); } catch (e) {} return; }
      _cerca(box, ov); resolve();
    };
    cuentaPortada(box, go, fin); box.appendChild(_legal());
    document.body.appendChild(ov);
  });
}

// Detrás de lo que pregunta Android, para qué es. Se quita al contestar (permiso dado, o la pantalla vuelve a ser de Nexbeat)
var _dado = null, CERCA_MIN_MS = 900, CERCA_MAX_MS = 15000;
function _cerca(box, ov) {
  var viejo = /Android (?:[5-9]|1[01])(?!\d)/.test(navigator.userAgent || ''), t0 = Date.now(), perdio = false, reloj = null, fuera = function() { clearInterval(reloj); ov.remove(); }; // hasta Android 11, el Bluetooth pide la ubicación
  ov.id = 'nx-pide-bt'; box.textContent = '';
  var ico = _el('div', 'pc'); ico.innerHTML = btIcono(44); // dibujo fijo
  box.append(ico, _el('div', 'pn', viejo ? t('in_ubic_t', 'Ubicación') : t('in_cerca_t', 'Dispositivos cercanos')),
    _el('div', 'pf', viejo ? t('in_ubic_p', 'Tu versión de Android la exige para usar el Bluetooth y hablar sin internet.') : t('in_cerca_p', 'Para hablar por Bluetooth aunque no haya internet.')));
  ov.onclick = function() { if (Date.now() - t0 > CERCA_MIN_MS) fuera(); }; // un toque aquí solo llega si Android ya no pregunta
  reloj = setInterval(function() {
    if (!document.hasFocus()) perdio = true;
    var ms = Date.now() - t0; if (ms < CERCA_MIN_MS) return;
    if (perdio ? document.hasFocus() : ms > CERCA_MAX_MS) { fuera(); return; } // mientras Android pregunta, se queda: quien lo piensa más de 15 s veía cambiar lo de atrás (dueño 2-01)
    Promise.resolve(_dado ? _dado() : true).then(function(si) { if (si) fuera(); }, fuera);
  }, 300);
}

/** Al arrancar (main.js): si hace falta, la portada antes del diálogo del Bluetooth. */
export function portadaGate(checkGranted) {
  _dado = typeof checkGranted === 'function' ? checkGranted : null;
  if (typeof document === 'undefined') return Promise.resolve();
  var welcome = _get(WELCOME_DONE) === '1', seen = _get(K_PORTADA) === '1';
  if (seen || welcome) return Promise.resolve();
  return Promise.resolve(typeof checkGranted === 'function' ? checkGranted() : false).catch(function() { return false; }).then(function(granted) {
    if (!portadaNeeded(!!granted, seen, welcome)) return;
    return portada();
  });
}

// ── INVITACIÓN (#2/#3/#7) ──────────────────────────────────────────────────────────────────────────────────────────────────
var _pending = null, _nameReady = false;
// F-269: la solicitud que espera internet. Si cierran la app antes de que vuelva, al abrirla sale otra vez «Ana te está esperando» (el enlace vale 7 días)
var K_INV = 'nexbeat_invitacion_espera', INV_MS = 7 * 86400000, SIN_NET_MS = 4000;
function _guardaInv(inv, luego) { try { if (inv) localStorage.setItem(K_INV, JSON.stringify({ i: inv, at: Date.now(), luego: luego ? 1 : 0 })); else localStorage.removeItem(K_INV); } catch (e) {} _invLuego(); }
/** Dejó la invitación para luego (dueño 2-01): arriba de sus chats queda «Ana te invitó a Nexbeat» con «Aceptar»; antes se perdía y había que buscar el enlace. */
function _invLuego() {
  var ya = document.getElementById('nx-inv-luego'), host = document.getElementById('contacts-view'), g = null; if (ya) ya.remove();
  try { g = JSON.parse(localStorage.getItem(K_INV) || 'null'); } catch (e) {}
  if (!g || !g.i || !g.luego || !host || Date.now() - g.at > INV_MS) return;
  _styles(); var quien = nombreO(g.i.name), c = _el('div'), si = _el('button', '', t('req_btn_accept', 'Aceptar')), no = _el('button', '', '✕'); c.id = 'nx-inv-luego';
  c.style.cssText = 'display:flex;align-items:center;gap:10px;margin:8px 14px;padding:12px 14px;border-radius:16px;border:1px solid var(--nx-line,#2a2b40);background:var(--nx-surface,#16172a);color:var(--nx-text,#fff);';
  var tx = _el('div', '', t('pri_espera_t', '{name} te invitó a Nexbeat').replace(/\{name\}/g, function() { return quien; })); tx.style.cssText = 'flex:1;min-width:0;font-size:15px;font-weight:700;line-height:1.3;';
  si.id = 'nx-inv-si'; si.style.cssText = 'min-height:44px;border:none;border-radius:12px;padding:8px 16px;font-weight:700;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);font-family:inherit;';
  no.id = 'nx-inv-no'; no.setAttribute('aria-label', t('close', 'Cerrar')); no.style.cssText = 'min-width:44px;min-height:44px;border:none;background:transparent;color:var(--nx-muted,#aab);font-size:16px;';
  si.onclick = function() { var i = g.i; _guardaInv(null); _pending = i; _showEspera(true); }; no.onclick = function() { _guardaInv(null); };
  c.append(tx, si, no); host.insertBefore(c, host.firstChild);
}
export function invitacionEnEspera() {
  var g = null; try { g = JSON.parse(localStorage.getItem(K_INV) || 'null'); } catch (e) {}
  if (!g || !g.i) return false; if (g.luego) { _invLuego(); return false; } _guardaInv(null);
  return Date.now() - g.at < INV_MS && !_pending ? invitacionLlego(g.i) : false;
}
/** Llegó una invitación (enlace tocado o desde Play). Si el nombre ya está, la pantalla sale ya; si no, al confirmarlo. */
export function invitacionLlego(d) {
  var id = _nid(d && d.id);
  if (!/^nx[0-9a-z]{8}$/.test(id)) return false;
  _pending = { id: id, code: String((d && d.code) || ''), name: String((d && d.name) || '').replace(/[<>]/g, '').slice(0, 30), x: /^\d{80}\.\d{39}$/.test(String((d && d.x) || '')) ? d.x : '' }; // x: seguridad 07-12 (su clave y el secreto del enlace)
  if (_nameReady || displayNameLocked()) _showEspera();
  return true;
}
/** El nombre ya está (tras «¿Cómo te llamas?»): si había una invitación esperando, sale ahora. Devuelve true si la mostró. */
export function trasElNombre() {
  _nameReady = true;
  if (!_pending) return false;
  _showEspera();
  return true;
}
function _openChat(nx) {
  var bi = _bi();
  try { if (bi && typeof bi.openChat === 'function') return Promise.resolve(bi.openChat(nx)).catch(function() {}); } catch (e) {}
  return Promise.resolve();
}
/** Saludo sugerido (#7): en un chat sin mensajes, el texto listo en la caja para mandarlo con un toque. */
export function saludoSugerido() {
  try {
    var inp = document.getElementById('message-input'); if (!inp || String(inp.value || '').trim()) return false;
    inp.value = t('pri_saludo', '¡Hola! Ya estoy en Nexbeat 👋');
    try { inp.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) {}
    return true;
  } catch (e) { return false; }
}
function _showEspera(ya) { // ya: viene de tocar «Aceptar» en la que dejó para luego
  var inv = _pending; _pending = null;
  if (!inv || typeof document === 'undefined' || document.getElementById('nx-espera')) return;
  var bi = _bi();
  var known = (vaultLoadContacts() || []).some(function(c) { return _nid(c.nexoId || c.deviceUUID) === inv.id; });
  if (known) { _openChat(inv.id); return; } // ya es contacto: directo a su chat
  _styles();
  var who = nombreO(inv.name), put = function() { return who; };
  var ov = _el('div'); ov.id = 'nx-espera'; ov.setAttribute('role', 'dialog');
  var box = _el('div', 'ei'); ov.appendChild(box);
  box.appendChild(_el('div', 'ea', (inv.name || 'N').charAt(0).toUpperCase()));
  var tit = _el('div', 'et', t('pri_espera_t', '{name} te invitó a Nexbeat').replace(/\{name\}/g, put)); box.appendChild(tit);
  // C2 (dueño 08-12): tocar el enlace MANDA UNA SOLICITUD; ya no «Toca y ya están conectados» (era falso: {name} la acepta a mano)
  var sub = _el('div', 'es', ''); box.appendChild(sub);
  var go = _el('button', 'nx-pri-btn', t('req_btn_accept', 'Aceptar')); go.id = 'nx-espera-ok'; // dueño 2-01: es una invitación: se acepta o no
  var later = _el('button', 'nx-pri-ghost', t('pri_ahora_no', 'Ahora no')); later.id = 'nx-espera-no';
  box.append(go, later);
  var done = false, sigue = false, salio = false, timer = null; // sigue: se fue a sus chats sin internet; la solicitud sale sola al volver
  function close() { done = true; clearTimeout(timer); window.removeEventListener('nexo:ble:reqAccepted', onAcc); if (ov.parentNode) ov.parentNode.removeChild(ov); }
  function onAcc(e) {
    var d = (e && e.detail) || {};
    if (done || _nid(d.id) !== inv.id) return;
    console.log('[PRIMEROS] Conectado con quien invitó: abro su chat');
    close();
    _openChat(inv.id).then(function() { setTimeout(saludoSugerido, 350); });
  }
  later.onclick = ov.__nexoClose = function() { close(); if (!salio) _guardaInv(inv, true); }; // F-95: «atrás» la cierra, no saca de la app (chat_nav.js)
  // 05-12 (dueño, seguro del nombre): antes de aceptar la invitación, su nombre («Ahora no» → no se conecta todavía)
  go.onclick = function() { conNombre(bi, t('name_gate_aceptar', 'Antes de hablar con {name}, pon tu nombre: así sabe que eres tú.').replace(/\{name\}/g, put)).then(function(ok) { if (ok) conectar(); }); };
  var conectar = function() {
    if (!bi || typeof bi.addByNexoId !== 'function') { sub.textContent = t('pri_espera_err', 'No se pudo conectar ahora. Inténtalo desde «Agregar contactos».'); return; }
    salio = true; go.disabled = true; later.style.display = 'none';
    sub.textContent = t('pri_conectando', 'Conectando con {name}…').replace(/\{name\}/g, put);
    window.addEventListener('nexo:ble:reqAccepted', onAcc);
    // Recién instalada, el internet de Nexbeat tarda unos segundos en conectar: si aún no hay, se reintenta solo (hasta ~1 min)
    var tries = 0, sinRed = function() { return !(bi.net && bi.net.online()); };
    timer = setTimeout(function() {
      if (done || !sinRed()) return;
      _guardaInv(inv); sub.textContent = t('pri_sin_net', 'No hay internet. En cuanto vuelva, le avisamos a {name}.').replace(/\{name\}/g, put);
      later.textContent = t('pri_ir_chats', 'Ir a mis chats'); later.style.display = ''; later.className = 'nx-pri-btn'; go.style.display = 'none'; later.onclick = function() { sigue = true; close(); }; // «Hablar con…» no hacía nada sin internet
    }, SIN_NET_MS);
    var attempt = function() {
      return Promise.resolve(bi.addByNexoId(inv.id, inv.code, inv.x, inv.name)).catch(function(err) {
        if ((done && !sigue) || !(err && err.code === 'NET_DOWN') || (!sinRed() && ++tries > 20)) throw err; // sin internet se espera lo que haga falta
        return new Promise(function(res) { var t0 = Date.now(); (function mira() { if ((done && !sigue) || Date.now() - t0 >= 3000 || (bi.net && bi.net.online())) res(); else setTimeout(mira, 200); })(); }).then(attempt); // F-269: en cuanto hay internet, no a los 3 s
      });
    };
    attempt().then(function(res) {
      clearTimeout(timer); _guardaInv(null); later.style.display = 'none'; go.style.display = '';
      saludoPendiente(inv.id); // F-94: el saludo, también si la acepta con esta pantalla ya cerrada
      // C2: la solicitud salió; {name} la acepta a mano. Si la acepta con la pantalla abierta, se abre su chat (onAcc); si no, a mis chats
      if (done) { if (sigue) _toast(t('pri_abra', 'En cuanto {name} abra Nexbeat, quedan conectados.').replace(/\{name\}/g, put), 6000); return; }
      sub.textContent = res && res.cerca === 'falta' ? t('vieja_req', 'Solicitud enviada a {id}, pero puede que no le llegue: tu cuenta es de una versión anterior. Acércate a esa persona y abran «Agregar» en los dos teléfonos: le llegará sola.').replace(/\{id\}/g, put) : t('pri_abra', 'En cuanto {name} abra Nexbeat, quedan conectados.').replace(/\{name\}/g, put);
      if (!(res && res.cerca === 'falta')) tit.textContent = t('pri_avisado_t', 'Listo, ya le avisamos a {name}').replace(/\{name\}/g, put); // F-269: ya es uno quien espera
      go.disabled = false; go.textContent = t('pri_ir_chats', 'Ir a mis chats');
      go.onclick = function() { close(); };
    }).catch(function(err) {
      clearTimeout(timer); _guardaInv(null); go.style.display = ''; later.className = 'nx-pri-ghost'; window.removeEventListener('nexo:ble:reqAccepted', onAcc);
      sub.textContent = (err && err.message) || t('pri_espera_err', 'No se pudo conectar ahora. Inténtalo desde «Agregar contactos».');
      salio = false; go.disabled = false; later.style.display = ''; go.textContent = t('pri_reintentar', 'Reintentar');
      if (err && err.bloqueado) { // F-104: esta pantalla tapa las hojas: se desbloquea con su propio botón, y ya se puede volver a tocar
        var otra = go.onclick; sub.textContent = err.message + '. ' + t('unblock_ask_n', 'Para mandarle una solicitud, desbloquea primero este contacto.'); go.textContent = t('block_off', 'Desbloquear');
        go.onclick = function() { if (isBlocked(inv.id)) openBlockSheet(inv.id, inv.name); sub.textContent = ''; go.textContent = t('req_btn_accept', 'Aceptar'); go.onclick = otra; };
      }
    });
  };
  document.body.appendChild(ov); if (ya) go.onclick();
}

// ── LISTA VACÍA (#6; 05-12, §1.9 l: «0 usuarios cerca» no puede dejar la app vacía) ──────────────────────────────────────────
function _openAgregar(scan) {
  var bi = _bi(); if (!bi) return;
  if (scan) guiaAviso('cerca'); // ya sabe buscar cerca: la guía se salta ese paso
  try { if (bi.elements && bi.elements.panel && !bi.elements.panel.classList.contains('active')) bi.togglePanel(); if (scan && !bi.isScanning && typeof bi.toggleScan === 'function') bi.toggleScan(); } catch (e) {}
}
export function listaVacia(el) {
  el = el || (typeof document !== 'undefined' && document.getElementById('main-contacts-empty-msg'));
  if (!el || el.getAttribute('data-pri') === '1') return false;
  _styles();
  el.setAttribute('data-pri', '1');
  el.textContent = '';
  var w = _el('div', 'nx-pri-empty');
  w.appendChild(_el('div', 'eh', t('pri_vacia_t2', 'Empieza por alguien cercano a ti')));
  var card = function(id, cls, ico, tt, ts, fn) {
    var b = _el('button', 'nx-pri-card' + (cls ? ' ' + cls : '')); b.id = id;
    var ci = _el('span', 'ci', ico), tx = _el('span');
    tx.append(_el('span', 'ct', tt), _el('span', 'cs', ts));
    b.append(ci, tx); b.onclick = fn; w.appendChild(b);
  };
  card('nx-pri-link', '', '🔗', t('pri_c_link', 'Invitar con mi enlace'), t('pri_c_link_s', 'Mándaselo a quien quieras agregar.'), function() {
    var bi = _bi(); shareInvite('more', bi && bi.localNexoId, bi && bi.localDeviceName).then(function(via) { if (via === 'copiado') _toast(t('invite_copied', 'Invitación copiada: pégala donde quieras.'), 4000); }).catch(function() {});
  });
  card('nx-pri-id', '', '🔑', t('pri_c_id', 'Tengo el enlace o ID de alguien'), t('pri_c_id_s', 'Pégalo aquí para agregarlo.'), function() {
    _openAgregar(false); var i = document.getElementById('ble-addid-input'); if (i) setTimeout(function() { try { i.focus(); } catch (e) {} }, 300);
  });
  card('nx-pri-near', '', '', t('pri_c_cerca2', 'Cerca de ti'), t('pri_c_cerca2_s', 'Nadie por ahora. Aquí aparecerá.'), function() { _openAgregar(true); }); w.lastChild.querySelector('.ci').innerHTML = btIcono(24);
  var near = _el('div', 'cn'); near.id = 'nx-pri-near-list'; w.appendChild(near);
  // dueño 2-01: quien bajó la app por su cuenta y no desde el enlace: la app no sabe quién lo invitó
  var inv = _el('div', 'eb', t('pri_te_invitaron', '¿Te invitaron? Toca otra vez el enlace que te mandaron.')); inv.id = 'nx-pri-reenlace'; w.appendChild(inv);
  el.appendChild(w);
  _cercaVivo(el, near);
  return true;
}

// «CERCA DE TI» QUE MUESTRA SOLO A QUIEN ESTÁ CERCA (dueño 05-12): con la lista vacía, lo que encuentra la MIRADA que la app ya hace al
// abrir (escalón 3, DECISIONES_30-11 §3: con la lista vacía no se escanea por su cuenta; 83 escaneos/h en el S23) sale aquí mismo, con
// «Agregar»; tocar la tarjeta busca otra vez. Nada de escaneos extra desde aquí.
var CERCA_MAX = 3;
function _cercaVivo(el, box) {
  var timer = null;
  var sub = function() { var c = document.getElementById('nx-pri-near'); return c && c.querySelector('.cs'); };
  var paint = function() {
    if (!el.isConnected) { clearInterval(timer); return; }
    if (!el.classList.contains('visible') || document.visibilityState === 'hidden') return;
    var bi = _bi(); if (!bi || !bi.foundDevices) return;
    var book = {}; (vaultLoadContacts() || []).forEach(function(c) { book[_nid(c.nexoId || c.deviceUUID)] = 1; });
    var found = [];
    bi.foundDevices.forEach(function(d, id) { var u = _nid(d && d.deviceUUID); if (u && !book[u]) found.push({ id: id, d: d }); });
    var s = sub();
    box.textContent = '';
    if (found.length) {
      if (s) s.textContent = (found.length === 1 ? t('pri_cerca_uno', '1 persona con Nexbeat cerca de ti') : t('pri_cerca_n', '{n} personas con Nexbeat cerca de ti').replace('{n}', String(found.length)));
      found.slice(0, CERCA_MAX).forEach(function(f) {
        var nm = nombreO(f.d && f.d.name);
        var row = _el('div', 'nx-pri-near-row'); row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:14px;background:var(--nx-surface,#16172a);border:1px solid var(--nx-line,#2a2b40);';
        var n = _el('span', '', nm); n.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;';
        var add = _el('button', 'nx-pri-near-add', t('pri_cerca_add', 'Agregar')); add.style.cssText = 'border:none;border-radius:12px;padding:8px 14px;font-weight:700;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);font-family:inherit;cursor:pointer;';
        add.onclick = function() { guiaAviso('cerca'); conNombre(bi).then(function(ok) { if (ok && typeof bi._addNewDevice === 'function') bi._addNewDevice(f.id); }).catch(function() {}); }; // 05-12: seguro del nombre
        row.append(n, add); box.appendChild(row);
      });
    } else if (s) {
      s.textContent = bi.isScanning ? t('bg_buscando', 'Buscando…')
        : t('pri_c_cerca2_s', 'Nadie por ahora. Aquí aparecerá.');
    }
  };
  paint();
  timer = setInterval(paint, 2000);
}

// CHAT DE PRUEBA → GUÍA (dueño 05-12): el chat de prueba pasó a ser el chat «Nexbeat» fijo arriba, una guía interactiva (guia_chat.js).
export function chatPrueba() { return guiaAbrir(); }

// ── QUIEN INVITÓ, MOMENTO MÁGICO Y PISTA (#7/#9/#8) ────────────────────────────────────────────────────────────────────────
// 30-11 (DOC2 §5 punto 8: faltaban las pistas de llamada): la PRIMERA llamada que se conecta, una sola vez, qué se puede hacer en ella
export function pistaLlamada() {
  if (_get(K_PISTA_LLAMADA) === '1') return false;
  _set(K_PISTA_LLAMADA, '1');
  setTimeout(function() { _toast(t('pri_pista_llamada', 'Consejo: con la flecha de arriba minimizas la llamada y sigues usando Nexbeat; con «Agregar» sumas a otra persona.'), 7000); }, 1500);
  return true;
}

export function primerosInstall() {
  if (typeof window === 'undefined' || window.__nexbeatPrimeros) return;
  window.__nexbeatPrimeros = true;
  // C2 (dueño 08-12): ya nadie se agrega solo con mi enlace → sin aviso «X se agregó con tu enlace · Deshacer» (llega a Solicitudes)
  // F-227: la prueba guiada sin internet (antes, un aviso de 9 s). Sale una vez, dentro del chat de quien está cerca; se carga al usarla
  var prueba = null, abierto = function() { var ax = window.NEXO && window.NEXO.app && window.NEXO.app.activeContact, app = document.getElementById('app'); return ax && !(app && app.classList.contains('hidden')) ? _nid(ax.nexoId || ax.id) : null; };
  var miraPrueba = function() {
    var nx = abierto(); if (prueba) prueba.pruebaChat(nx);
    if (!nx || _get('nexbeat_prueba_sin_net') === '1' || esOculto(nx) || isBlocked(nx)) return;
    var bi = _bi(), nm = _nameOf(nx); if (!nm || !bi || typeof bi._bleReadyFor !== 'function' || !bi._bleReadyFor(nx)) return;
    import('./prueba_sin_net.js').then(function(m) { prueba = m; if (abierto() === nx) m.pruebaSinNet(nx, nm); }).catch(function() {});
  };
  // F-269: lo aceptaron con su lista a la vista: se dice, y tocando el letrero se abre su chat (con «X te está esperando» abierta, se abre solo)
  var aceptado = function(d) {
    if (!d.id || document.getElementById('nx-espera') || abierto()) return;
    if (document.getElementById('nexo-permisos')) { setTimeout(function() { aceptado(d); }, 500); return; } // nunca encima de una pregunta
    var quien = function() { return nombreO(d.name || _nameOf(d.id)); }, x = _toast(t('add_accepted', '{name} te aceptó. Ya están conectados.').replace(/\{name\}/g, quien), 8000); if (!x) return;
    x.onclick = function() { x.remove(); _openChat(_nid(d.id)); };
  };
  window.addEventListener('nexo:ble:reqAccepted', function(e) { aceptado((e && e.detail) || {}); });
  // Dueño 2-01: alguien aceptó mi enlace y ya quedó agregado: se dice, y tocándolo entra a su chat
  var entro = function(d) {
    if (!d.id) return; if (document.visibilityState === 'hidden' || document.getElementById('nexo-permisos') || document.getElementById('nx-espera')) { setTimeout(function() { entro(d); }, 700); return; }
    var nx = _nid(d.id), quien = nombreO(d.name || _nameOf(nx)), x = _toast(t('pri_entro', '{name} aceptó tu invitación.').replace(/\{name\}/g, function() { return quien; }), 12000); if (!x) return;
    x.onclick = function() { x.remove(); _openChat(nx); }; // dueño 2-01: sin botones: se toca y entra al chat, como con la notificación
  };
  window.addEventListener('nexo:ble:entroConEnlace', function(e) { entro((e && e.detail) || {}); });
  window.addEventListener('nexo:ble:linkChange', miraPrueba); window.addEventListener('nexo:ble:peerReady', miraPrueba);
  window.addEventListener('nexo:ble:openChat', function() { setTimeout(miraPrueba, 600); }); window.addEventListener('nexo:ble:closeChat', function() { setTimeout(miraPrueba, 0); });
  window.addEventListener('nexo:ble:messageReceived', function(e) {
    var d = (e && e.detail) || {};
    if (d.groupId || _get(K_MAGIA_LLEGO) === '1') return;
    if (typeof navigator === 'undefined' || navigator.onLine !== false) return;
    _set(K_MAGIA_LLEGO, '1');
    _toast(t('pri_magia_llego', 'Llegó sin internet ✨'), 7000);
  });
  window.addEventListener('nexo:ble:openChat', function(e) {
    var d = (e && e.detail) || {};
    if (d.transport === 'group') return;
    var ax = window.NEXO && window.NEXO.app && window.NEXO.app.activeContact, nx = _nid(ax && (ax.nexoId || ax.id));
    if (nx && saludoToca(nx)) Promise.resolve(_vaultLoadMessages(nx)).then(function(ms) { if (!ms || !ms.length) setTimeout(saludoSugerido, 350); }).catch(function() {}); // F-94
    pistasChat(); // dueño 01-12 (pistas, opción A): gestos del mensaje y, en otra ocasión, deslizar abajo para actualizar (pistas.js)
  });
}

try { if (typeof window !== 'undefined') window.__nexbeatPri = { pistaLlamada: pistaLlamada, portada: portada, portadaNeeded: portadaNeeded, invitacion: invitacionLlego, trasElNombre: trasElNombre, listaVacia: listaVacia, saludo: saludoSugerido, primeraVez: primeraVez, chatPrueba: chatPrueba, bienvenidaEnCurso: bienvenidaEnCurso }; } catch (e) {}
