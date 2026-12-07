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
import { t } from './i18n.js';
import { shareInvite } from './invite.js';
import { displayNameLocked, conNombre } from './display_name.js';
import { vaultLoadContacts } from '../vault/vault_manager.js';
import { pistasChat } from './pistas.js';
import { guiaEmpieza, guiaAbrir, guiaAviso } from './guia_chat.js'; // dueño 05-12: la guía interactiva (chat «Nexbeat» fijo arriba)
import { cuentaPortada } from './cuenta_inicio.js'; // Fénix fase 3 (06-12): «Crear cuenta» / «Ya tengo cuenta»
import { copiaNativa } from '../fenix/copia_cuenta.js';

var K_FIRST = 'nexbeat_primera_vez';   // '1' desde la portada hasta que se pidieron los avisos
var K_PORTADA = 'nexbeat_portada';     // '1' = ya se vio la portada
var K_MAGIA_CERCA = 'nexbeat_magia_cerca', K_MAGIA_LLEGO = 'nexbeat_magia_llego', K_PISTA_LLAMADA = 'nexbeat_pista_llamada';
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
    var old = document.getElementById('nx-pri-toast'); if (old && old.parentNode) old.parentNode.removeChild(old);
    var d = _el('div', '', txt); d.id = 'nx-pri-toast'; d.setAttribute('role', 'status');
    document.body.appendChild(d);
    setTimeout(function() { if (d.parentNode) d.parentNode.removeChild(d); }, ms || 6000);
    d.onclick = function() { if (d.parentNode) d.parentNode.removeChild(d); };
  } catch (e) {}
}

/** ¿Sigue la bienvenida (de la portada al primer chat, 3 días como mucho)? Mientras, nada de preguntas que no hagan falta ya. */
export function bienvenidaEnCurso() { var v = Number(_get(K_BIEN) || 0); return v > 0 && Date.now() - v < BIEN_MAX_MS; }
export function bienvenidaTermina() { if (_get(K_BIEN) && _get(K_BIEN) !== '0') { _set(K_BIEN, '0'); console.log('[PRIMEROS] Bienvenida terminada (primer chat)'); } }
/** ¿Es la primera vez (pasó por la portada y aún no se pidieron los avisos)? */
export function primeraVez() { return _get(K_FIRST) === '1'; }
/** Lógica PURA: ¿sale la portada? Solo si nunca se vio (ni la portada ni la guía vieja) y falta el permiso del Bluetooth. */
export function portadaNeeded(granted, portadaSeen, welcomeSeen) { return !granted && !portadaSeen && !welcomeSeen; }

function _styles() {
  if (document.getElementById('nx-pri-styles')) return;
  var s = document.createElement('style'); s.id = 'nx-pri-styles';
  s.textContent = [
    '#nx-portada{position:fixed;inset:0;z-index:2147483647;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px 18px calc(24px + env(safe-area-inset-bottom,0px));box-sizing:border-box;}',
    '#nx-portada .pi{width:100%;max-width:380px;display:flex;flex-direction:column;align-items:center;text-align:center;}',
    '#nx-portada .pm{width:92px;height:92px;border-radius:26px;background:#fff url(assets/nexo_logo.png) center/cover no-repeat;margin-bottom:18px;}',
    '#nx-portada .pn{font-size:34px;font-weight:800;letter-spacing:-.5px;}',
    '#nx-portada .pf{font-size:18px;color:rgba(255,255,255,.8);margin:4px 0 22px;}',
    '#nx-portada .pf b{background:linear-gradient(90deg,#5fd8ff,#c58bff);-webkit-background-clip:text;background-clip:text;color:transparent;}',
    '#nx-portada ul{list-style:none;padding:0;margin:0 0 18px;text-align:left;width:100%;}',
    '#nx-portada li{display:flex;gap:10px;align-items:flex-start;font-size:14.5px;line-height:1.45;color:rgba(255,255,255,.86);margin:0 0 10px;}',
    '#nx-portada li span:first-child{font-size:18px;line-height:1.2;}',
    '#nx-portada .pp{font-size:13px;line-height:1.5;color:rgba(255,255,255,.62);margin:0 0 16px;}',
    '.nx-pri-btn{display:block;width:100%;padding:15px;border:none;border-radius:16px;font-size:17px;font-weight:700;color:#fff;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);box-shadow:0 10px 30px rgba(0,200,255,.3),0 4px 14px rgba(168,85,247,.32);font-family:inherit;}',
    '.nx-pri-ghost{display:block;width:100%;margin-top:10px;padding:11px;border:none;background:transparent;color:rgba(255,255,255,.66);font-size:14px;cursor:pointer;font-family:inherit;}',
    '#nx-espera{position:fixed;inset:0;z-index:2147483647;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px 18px;box-sizing:border-box;}',
    '#nx-espera .ei{width:100%;max-width:370px;text-align:center;}',
    '#nx-espera .ea{width:84px;height:84px;margin:0 auto 16px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:36px;font-weight:800;background:linear-gradient(135deg,#00c8ff,#a855f7);box-shadow:0 0 0 8px rgba(0,200,255,.15),0 0 40px rgba(168,85,247,.45);}',
    '#nx-espera .et{font-size:26px;font-weight:800;margin:0 0 8px;}',
    '#nx-espera .es{font-size:14.5px;line-height:1.5;color:rgba(255,255,255,.7);margin:0 0 20px;min-height:22px;}',
    '#nx-pri-ask{position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom,0px));z-index:2147483646;background:var(--nx-sheet,#141526);border:1px solid var(--nx-line,#2a2b40);border-radius:18px;padding:16px;color:#fff;box-shadow:0 10px 40px rgba(0,0,0,.5);max-width:440px;margin:0 auto;}',
    '#nx-pri-ask .at{font-size:16px;font-weight:700;margin:0 0 4px;}',
    '#nx-pri-ask .as{font-size:13.5px;line-height:1.45;color:var(--nx-muted,#aab);margin:0 0 12px;}',
    '#nx-pri-toast .nx-pri-undo{margin-left:8px;padding:4px 12px;border-radius:10px;border:1px solid rgba(255,255,255,.7);background:rgba(0,0,0,.25);color:#fff;font:inherit;font-weight:600;cursor:pointer;}',
    '#nx-pri-toast{position:fixed;left:14px;right:14px;top:calc(12px + env(safe-area-inset-top,0px));z-index:2147483646;max-width:440px;margin:0 auto;padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,rgba(0,200,255,.95),rgba(168,85,247,.95));color:#fff;font-size:14px;line-height:1.45;box-shadow:0 8px 30px rgba(0,0,0,.4);}',
    '.nx-pri-empty{padding:18px 16px;display:flex;flex-direction:column;gap:10px;text-align:left;}',
    '.nx-pri-empty .eh{font-size:18px;font-weight:800;color:var(--nx-text,#fff);margin:0 0 2px;}',
    '.nx-pri-empty .eb{font-size:13.5px;color:var(--nx-muted,#aab);line-height:1.45;margin:0 0 6px;}',
    '.nx-pri-card{display:flex;align-items:center;gap:14px;width:100%;padding:16px;border-radius:18px;border:1px solid var(--nx-line,#2a2b40);background:var(--nx-surface,#16172a);color:var(--nx-text,#fff);font-family:inherit;text-align:left;cursor:pointer;}',
    '.nx-pri-card .ci{width:46px;height:46px;flex-shrink:0;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:24px;background:linear-gradient(135deg,#00c8ff,#a855f7);}',
    '.nx-pri-card.wa .ci{background:#25d366;}',
    '.nx-pri-card .ct{font-size:16px;font-weight:700;display:block;}',
    '.nx-pri-card .cs{font-size:12.5px;color:var(--nx-muted,#aab);display:block;margin-top:2px;line-height:1.35;}',
    '.nx-pri-card .cn{display:flex;flex-direction:column;gap:6px;margin-top:8px;}',
    '.nx-pri-card .cn .ble-found-row{padding:6px 0;}'
  ].join('\n');
  document.head.appendChild(s);
}

/** PORTADA (#4/#8). Resuelve al tocar «Empezar». Marca la primera vez y da la guía larga por vista (queda en Ajustes). */
export function portada() {
  return new Promise(function(resolve) {
    if (typeof document === 'undefined') { resolve(); return; }
    _styles();
    var ov = _el('div'); ov.id = 'nx-portada'; ov.setAttribute('role', 'dialog');
    var box = _el('div', 'pi'); ov.appendChild(box);
    box.appendChild(_el('div', 'pm'));
    box.appendChild(_el('div', 'pn', 'Nexbeat'));
    var f = _el('div', 'pf'); f.innerHTML = t('pri_frase', 'Una app, <b>todos los caminos.</b>'); box.appendChild(f); // texto fijo de la app
    var ul = _el('ul');
    [['📶', t('pri_p1', 'Con internet, Wi-Fi o sin señal: tus mensajes buscan siempre un camino.')],
     ['🔒', t('pri_p2', 'Solo tú y con quien hablas pueden leerlos.')],
     ['🙅', t('pri_p3', 'Sin número de teléfono.')]].forEach(function(p) { var li = _el('li'); li.append(_el('span', '', p[0]), _el('span', '', p[1])); ul.appendChild(li); });
    box.appendChild(ul);
    box.appendChild(_el('div', 'pp', t('pri_perm', 'Para hablar aunque no haya internet, Nexbeat usa el Bluetooth. Android te va a preguntar por «Dispositivos cercanos»: toca «Permitir».')));
    // Fénix fase 3 (06-12): «Crear cuenta» (el botón de siempre) y «Ya tengo cuenta» (cuenta_inicio.js). Con un Kotlin sin la copia
    // de la cuenta solo sale «Empezar», como antes.
    var nat = copiaNativa();
    var go = _el('button', 'nx-pri-btn', (nat.abrir || nat.bs) ? t('ci_crear', 'Crear cuenta') : t('pri_empezar', 'Empezar')); go.id = 'nx-portada-ok';
    box.appendChild(go);
    var fin = function(modo) {
      _set(K_PORTADA, '1'); _set(WELCOME_DONE, '1');
      // una cuenta recuperada (o que se está recuperando con Fénix) no es «la primera vez»: ni guía ni bienvenida
      if (modo === 'nueva') { _set(K_FIRST, '1'); _set(K_BIEN, String(Date.now())); guiaEmpieza(); }
      console.log('[PRIMEROS] Portada vista (' + modo + '): ahora el permiso del Bluetooth');
      // La cuenta recuperada ya está escrita, pero la identidad y el protocolo 2 se cargan al abrir la app (main.js, antes de la
      // portada) con una llave nueva: se reinicia para arrancar con las suyas (como Fénix)
      if (modo === 'recuperada') { try { window.location.reload(); } catch (e) {} return; }
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      resolve();
    };
    cuentaPortada(box, go, fin);
    document.body.appendChild(ov);
  });
}

/** Al arrancar (main.js): si hace falta, la portada antes del diálogo del Bluetooth. */
export function portadaGate(checkGranted) {
  if (typeof document === 'undefined') return Promise.resolve();
  var welcome = _get(WELCOME_DONE) === '1', seen = _get(K_PORTADA) === '1';
  if (seen || welcome) return Promise.resolve();
  return Promise.resolve(typeof checkGranted === 'function' ? checkGranted() : false).catch(function() { return false; }).then(function(granted) {
    if (!portadaNeeded(!!granted, seen, welcome)) return;
    return portada();
  });
}

/** AVISOS (#4; 05-12 §1.9 l: con el PRIMER CONTACTO, antes tras el primer mensaje): «¿Te aviso cuando X te escriba?» → diálogo de Android. */
export function avisosConPrimerContacto(ask) {
  if (!primeraVez()) return false;
  var on = function(e) {
    var nx = _nid(e && e.detail && e.detail.nexoId);
    if (!/^nx[0-9a-z]{8}$/.test(nx)) return; // solo una persona (no un grupo)
    window.removeEventListener('nexo:ble:contactAdded', on);
    // un momento para que el nombre del contacto ya esté guardado y el chat (si se abre) ya esté a la vista
    setTimeout(function() { _askCard(_nameOf(nx) || t('pri_alguien', 'tu contacto'), ask); }, 1500);
  };
  window.addEventListener('nexo:ble:contactAdded', on);
  return true;
}
function _askCard(name, ask) {
  if (document.getElementById('nx-pri-ask')) return;
  _styles();
  var c = _el('div'); c.id = 'nx-pri-ask'; c.setAttribute('role', 'dialog');
  var put = function() { return name; };
  c.appendChild(_el('div', 'at', t('pri_avisos_t2', '¿Te aviso cuando {name} te escriba?').replace(/\{name\}/g, put)));
  c.appendChild(_el('div', 'as', t('pri_avisos_s', 'Así te enteras aunque tengas Nexbeat cerrada. Android te va a preguntar.')));
  var yes = _el('button', 'nx-pri-btn', t('pri_avisos_si', 'Sí, avísame')); yes.id = 'nx-pri-ask-ok';
  var no = _el('button', 'nx-pri-ghost', t('pri_ahora_no', 'Ahora no')); no.id = 'nx-pri-ask-no';
  c.append(yes, no);
  var close = function() { _set(K_FIRST, '0'); if (c.parentNode) c.parentNode.removeChild(c); };
  yes.onclick = function() { close(); try { Promise.resolve(ask && ask()).catch(function() {}); } catch (e) {} };
  no.onclick = close; // al siguiente arranque se piden como siempre (K_FIRST ya no está)
  document.body.appendChild(c);
}

// ── INVITACIÓN (#2/#3/#7) ──────────────────────────────────────────────────────────────────────────────────────────────────
var _pending = null, _nameReady = false;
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
function _showEspera() {
  var inv = _pending; _pending = null;
  if (!inv || typeof document === 'undefined' || document.getElementById('nx-espera')) return;
  var bi = _bi();
  var known = (vaultLoadContacts() || []).some(function(c) { return _nid(c.nexoId || c.deviceUUID) === inv.id; });
  if (known) { _openChat(inv.id); return; } // ya es contacto: directo a su chat
  _styles();
  var who = inv.name || inv.id.toUpperCase(), put = function() { return who; };
  var ov = _el('div'); ov.id = 'nx-espera'; ov.setAttribute('role', 'dialog');
  var box = _el('div', 'ei'); ov.appendChild(box);
  box.appendChild(_el('div', 'ea', (inv.name || 'N').charAt(0).toUpperCase()));
  box.appendChild(_el('div', 'et', t('pri_espera_t', '{name} te está esperando').replace(/\{name\}/g, put)));
  var sub = _el('div', 'es', t('pri_espera_s', 'Te invitó a Nexbeat. Toca y ya están conectados.')); box.appendChild(sub);
  var go = _el('button', 'nx-pri-btn', t('pri_hablar', 'Hablar con {name}').replace(/\{name\}/g, put)); go.id = 'nx-espera-ok';
  var later = _el('button', 'nx-pri-ghost', t('pri_luego', 'Luego')); later.id = 'nx-espera-no';
  box.append(go, later);
  var done = false, timer = null;
  function close() { done = true; clearTimeout(timer); window.removeEventListener('nexo:ble:reqAccepted', onAcc); if (ov.parentNode) ov.parentNode.removeChild(ov); }
  function onAcc(e) {
    var d = (e && e.detail) || {};
    if (done || _nid(d.id) !== inv.id) return;
    console.log('[PRIMEROS] Conectado con quien invitó: abro su chat');
    close();
    _openChat(inv.id).then(function() { setTimeout(saludoSugerido, 350); });
  }
  later.onclick = close;
  // 05-12 (dueño, seguro del nombre): antes de aceptar la invitación, su nombre («Ahora no» → no se conecta todavía)
  go.onclick = function() { conNombre(bi, t('name_gate_aceptar', 'Antes de hablar con {name}, pon tu nombre: así sabe que eres tú.').replace(/\{name\}/g, put)).then(function(ok) { if (ok) conectar(); }); };
  var conectar = function() {
    if (!bi || typeof bi.addByNexoId !== 'function') { sub.textContent = t('pri_espera_err', 'No se pudo conectar ahora. Inténtalo desde «Agregar contactos».'); return; }
    go.disabled = true; later.style.display = 'none';
    sub.textContent = t('pri_conectando', 'Conectando con {name}…').replace(/\{name\}/g, put);
    window.addEventListener('nexo:ble:reqAccepted', onAcc);
    // Recién instalada, el internet de Nexbeat tarda unos segundos en conectar: si aún no hay, se reintenta solo (hasta ~1 min)
    var tries = 0;
    var attempt = function() {
      return Promise.resolve(bi.addByNexoId(inv.id, inv.code, inv.x)).catch(function(err) {
        if (done || !(err && err.code === 'NET_DOWN') || ++tries > 20) throw err;
        return new Promise(function(res) { setTimeout(res, 3000); }).then(attempt);
      });
    };
    attempt().then(function() {
      // Si en un rato no contesta (su teléfono dormido o sin internet), no se le deja mirando la pantalla: quedan conectados solos
      timer = setTimeout(function() {
        if (done) return;
        sub.textContent = t('pri_espera_luego', 'Listo: en cuanto {name} abra Nexbeat quedan conectados y te avisamos.').replace(/\{name\}/g, put);
        go.disabled = false; go.textContent = t('pri_ir_chats', 'Ir a mis chats');
        go.onclick = function() { done = true; clearTimeout(timer); if (ov.parentNode) ov.parentNode.removeChild(ov); };
      }, 15000);
    }).catch(function(err) {
      window.removeEventListener('nexo:ble:reqAccepted', onAcc);
      sub.textContent = (err && err.message) || t('pri_espera_err', 'No se pudo conectar ahora. Inténtalo desde «Agregar contactos».');
      go.disabled = false; later.style.display = ''; go.textContent = t('pri_reintentar', 'Reintentar');
    });
  };
  document.body.appendChild(ov);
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
  w.appendChild(_el('div', 'eh', t('pri_vacia_t', 'Eres de los primeros en Nexbeat')));
  w.appendChild(_el('div', 'eb', t('pri_vacia_s', 'Invita a quien más te escribe: en cuanto toque el enlace, ya están conectados.')));
  var card = function(id, cls, ico, tt, ts, fn) {
    var b = _el('button', 'nx-pri-card' + (cls ? ' ' + cls : '')); b.id = id;
    var ci = _el('span', 'ci', ico), tx = _el('span');
    tx.append(_el('span', 'ct', tt), _el('span', 'cs', ts));
    b.append(ci, tx); b.onclick = fn; w.appendChild(b);
  };
  card('nx-pri-link', '', '🔗', t('pri_c_link', 'Invitar con un enlace'), t('pri_c_link_s', 'Por WhatsApp o la app que quieras: un toque y ya están hablando.'), function() {
    var bi = _bi(); shareInvite('more', bi && bi.localNexoId, bi && bi.localDeviceName).then(function(via) { if (via === 'copiado') _toast(t('invite_copied', 'Invitación copiada: pégala donde quieras.'), 4000); }).catch(function() {});
  });
  card('nx-pri-id', '', '🔑', t('pri_c_id', 'Tengo su ID o su enlace'), t('pri_c_id_s', 'Pégalo y le mandas tu solicitud.'), function() {
    _openAgregar(false); var i = document.getElementById('ble-addid-input'); if (i) setTimeout(function() { try { i.focus(); } catch (e) {} }, 300);
  });
  card('nx-pri-near', '', '📡', t('pri_c_cerca2', 'Cerca de ti'), t('pri_c_cerca2_s', 'Todavía no hay nadie con Nexbeat a tu lado. En cuanto llegue alguien lo verás aquí, aunque no haya internet.'), function() { _openAgregar(true); });
  var near = _el('div', 'cn'); near.id = 'nx-pri-near-list'; w.appendChild(near);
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
        var nm = String((f.d && f.d.name) || '').trim() || String(f.d.deviceUUID || '').toUpperCase();
        var row = _el('div', 'nx-pri-near-row'); row.style.cssText = 'display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:14px;background:var(--nx-surface,#16172a);border:1px solid var(--nx-line,#2a2b40);';
        var n = _el('span', '', nm); n.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:700;';
        var add = _el('button', 'nx-pri-near-add', t('pri_cerca_add', 'Agregar')); add.style.cssText = 'border:none;border-radius:12px;padding:8px 14px;font-weight:700;color:#fff;background:linear-gradient(135deg,#00c8ff,#a855f7);font-family:inherit;cursor:pointer;';
        add.onclick = function() { guiaAviso('cerca'); conNombre(bi).then(function(ok) { if (ok && typeof bi._addNewDevice === 'function') bi._addNewDevice(f.id); }).catch(function() {}); }; // 05-12: seguro del nombre
        row.append(n, add); box.appendChild(row);
      });
    } else if (s) {
      s.textContent = bi.isScanning ? t('pri_cerca_busca', 'Buscando a tu alrededor… En cuanto haya alguien con Nexbeat lo verás aquí, aunque no haya internet.')
        : t('pri_c_cerca2_s', 'Todavía no hay nadie con Nexbeat a tu lado. En cuanto llegue alguien lo verás aquí, aunque no haya internet.');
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
  window.addEventListener('nexo:invite:joined', function(e) {
    var d = (e && e.detail) || {}, nm = d.name || String(d.id || '').toUpperCase(), put = function() { return nm; };
    if (!d.undo) { _toast(t('pri_unio', '🎉 {name} ya está en Nexbeat: escríbele.').replace(/\{name\}/g, put), 7000); return; }
    // Seguridad 07-12 (punto 2d): ya no se agrega en silencio: «X se agregó con tu enlace. ¿Lo conoces?» con [Deshacer] (quita el contacto)
    _toast(t('pri_unio_enlace', '{name} se agregó con tu enlace. ¿Lo conoces?').replace(/\{name\}/g, put), 12000);
    try {
      var box = document.getElementById('nx-pri-toast'); if (!box) return;
      var un = _el('button', 'nx-pri-undo', t('pri_deshacer', 'Deshacer')); un.id = 'nx-pri-undo';
      un.onclick = function(ev) {
        if (ev && ev.stopPropagation) ev.stopPropagation();
        var bi = _bi(); var ok = !!(bi && typeof bi.undoInviteJoin === 'function' && bi.undoInviteJoin(d.id));
        box.textContent = ok ? t('pri_deshecho', 'Listo: {name} ya no está en tus contactos.').replace(/\{name\}/g, put) : '';
        setTimeout(function() { if (box.parentNode) box.parentNode.removeChild(box); }, 3000);
      };
      box.appendChild(document.createTextNode(' '));
      box.appendChild(un);
    } catch (e2) {}
  });
  window.addEventListener('nexo:ble:linkChange', function(e) {
    var d = (e && e.detail) || {};
    if (d.via !== 'bluetooth' || _get(K_MAGIA_CERCA) === '1') return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return; // sin internet ya: no hay nada que apagar
    var nm = _nameOf(d.nexoId); if (!nm) return;
    _set(K_MAGIA_CERCA, '1');
    var put = function() { return nm; };
    _toast(t('pri_magia_cerca', '✨ {name} está cerca. Apaga tu internet y escríbele: le llega por Bluetooth.').replace(/\{name\}/g, put), 9000);
  });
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
    pistasChat(); // dueño 01-12 (pistas, opción A): gestos del mensaje y, en otra ocasión, deslizar abajo para actualizar (pistas.js)
  });
}

try { if (typeof window !== 'undefined') window.__nexbeatPri = { pistaLlamada: pistaLlamada, portada: portada, portadaNeeded: portadaNeeded, invitacion: invitacionLlego, trasElNombre: trasElNombre, listaVacia: listaVacia, saludo: saludoSugerido, primeraVez: primeraVez, chatPrueba: chatPrueba, bienvenidaEnCurso: bienvenidaEnCurso }; } catch (e) {}
