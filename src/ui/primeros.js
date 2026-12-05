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
 *  - LISTA VACÍA (#6; 05-12): invitar con un enlace, mostrar mi QR, «Cerca de ti» en positivo y un chat de prueba (solo en el
 *    teléfono) + «Eres de los primeros».
 *  - MOMENTO MÁGICO (#9, una vez): «Ana está cerca. Apaga tu internet y escríbele» y «Llegó sin internet ✨».
 *  - PISTA (#8): la primera vez que se abre un chat, sus gestos; desde 01-12 en pistas.js (archivo común de pistas de primer uso).
 * Prueba: tests/sim/primeros.js (recorrido completo, #12).
 */
import { t } from './i18n.js';
import { shareInvite, createInvite } from './invite.js';
import { displayNameLocked } from './display_name.js';
import { vaultLoadContacts } from '../vault/vault_manager.js';
import { pistasChat } from './pistas.js';
import { qrSvg } from './qr_verify.js';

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
    '#nx-portada{position:fixed;inset:0;z-index:2147483647;background:radial-gradient(60vmax 60vmax at -10% -10%,rgba(0,200,255,.30),transparent 60%),radial-gradient(60vmax 60vmax at 110% 110%,rgba(168,85,247,.32),transparent 60%),#000;color:#fff;display:flex;align-items:center;justify-content:center;padding:24px 18px calc(24px + env(safe-area-inset-bottom,0px));box-sizing:border-box;}',
    '#nx-portada .pi{width:100%;max-width:380px;display:flex;flex-direction:column;align-items:center;text-align:center;}',
    '#nx-portada .pm{width:92px;height:92px;border-radius:26px;background:#fff url(assets/nexo_logo.png) center/cover no-repeat;box-shadow:0 0 40px rgba(0,200,255,.5);margin-bottom:18px;}',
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
    '#nx-pri-toast{position:fixed;left:14px;right:14px;top:calc(12px + env(safe-area-inset-top,0px));z-index:2147483646;max-width:440px;margin:0 auto;padding:12px 14px;border-radius:14px;background:linear-gradient(135deg,rgba(0,200,255,.95),rgba(168,85,247,.95));color:#fff;font-size:14px;line-height:1.45;box-shadow:0 8px 30px rgba(0,0,0,.4);}',
    '.nx-pri-empty{padding:18px 16px;display:flex;flex-direction:column;gap:10px;text-align:left;}',
    '.nx-pri-empty .eh{font-size:18px;font-weight:800;color:var(--nx-text,#fff);margin:0 0 2px;}',
    '.nx-pri-empty .eb{font-size:13.5px;color:var(--nx-muted,#aab);line-height:1.45;margin:0 0 6px;}',
    '.nx-pri-card{display:flex;align-items:center;gap:14px;width:100%;padding:16px;border-radius:18px;border:1px solid var(--nx-line,#2a2b40);background:var(--nx-surface,#16172a);color:var(--nx-text,#fff);font-family:inherit;text-align:left;cursor:pointer;}',
    '.nx-pri-card .ci{width:46px;height:46px;flex-shrink:0;border-radius:14px;display:flex;align-items:center;justify-content:center;font-size:24px;background:linear-gradient(135deg,#00c8ff,#a855f7);}',
    '.nx-pri-card.wa .ci{background:#25d366;}',
    '.nx-pri-card .ct{font-size:16px;font-weight:700;display:block;}',
    '.nx-pri-card .cs{font-size:12.5px;color:var(--nx-muted,#aab);display:block;margin-top:2px;line-height:1.35;}',
    '#nx-pri-qr-ov{position:fixed;inset:0;z-index:2147483646;background:var(--nx-bg,#000);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:20px;box-sizing:border-box;text-align:center;}',
    '#nx-pri-qr-ov .qb{background:#fff;padding:10px;border-radius:18px;width:min(78vw,320px);height:min(78vw,320px);box-sizing:border-box;}',
    '#nx-pri-qr-ov .qc{max-width:340px;font-size:14px;line-height:1.5;color:rgba(255,255,255,.8);}',
    '#nx-pri-qr-ov .nx-pri-btn{max-width:340px;}',
    '#nx-prueba{position:fixed;inset:0;z-index:2147483645;background:var(--nx-bg,#000);color:var(--nx-text,#fff);display:flex;flex-direction:column;padding-top:env(safe-area-inset-top,0px);box-sizing:border-box;}',
    '#nx-prueba .ph{display:flex;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--nx-line,#2a2b40);}',
    '#nx-prueba .pb{background:none;border:none;color:inherit;font-size:30px;line-height:1;padding:0 6px;cursor:pointer;font-family:inherit;}',
    '#nx-prueba .pa{width:38px;height:38px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:800;background:linear-gradient(135deg,#00c8ff,#a855f7);}',
    '#nx-prueba .pn{font-size:16px;font-weight:700;}',
    '#nx-prueba .ps{font-size:12px;color:var(--nx-muted,#aab);}',
    '#nx-prueba .pl{flex:1;overflow-y:auto;padding:14px 12px;display:flex;flex-direction:column;gap:8px;}',
    '#nx-prueba .pm{max-width:80%;padding:9px 12px;border-radius:16px;font-size:15px;line-height:1.4;word-wrap:break-word;}',
    '#nx-prueba .pm.it{align-self:flex-start;background:var(--nx-surface,#16172a);border-bottom-left-radius:4px;}',
    '#nx-prueba .pm.me{align-self:flex-end;background:linear-gradient(135deg,#0090c0,#7a3fd0);border-bottom-right-radius:4px;}',
    '#nx-prueba .pk{margin-left:8px;font-size:12px;opacity:.75;}',
    '#nx-prueba .pk.ok{color:#5fd8ff;opacity:1;}',
    '#nx-prueba .pl .nx-pri-btn{align-self:center;max-width:300px;margin-top:6px;}',
    '#nx-prueba .pf{display:flex;gap:8px;padding:10px 12px calc(10px + env(safe-area-inset-bottom,0px));border-top:1px solid var(--nx-line,#2a2b40);}',
    '#nx-prueba .pf input{flex:1;min-width:0;padding:12px 14px;border-radius:22px;border:1px solid var(--nx-line,#2a2b40);background:var(--nx-surface,#16172a);color:inherit;font-size:16px;outline:none;font-family:inherit;}',
    '#nx-prueba .pe{width:46px;height:46px;border-radius:50%;border:none;color:#fff;font-size:18px;cursor:pointer;background:linear-gradient(135deg,#00c8ff,#a855f7);}'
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
    var go = _el('button', 'nx-pri-btn', t('pri_empezar', 'Empezar')); go.id = 'nx-portada-ok';
    box.appendChild(go);
    go.onclick = function() {
      _set(K_PORTADA, '1'); _set(K_FIRST, '1'); _set(WELCOME_DONE, '1'); _set(K_BIEN, String(Date.now()));
      console.log('[PRIMEROS] Portada vista: ahora el permiso del Bluetooth');
      if (ov.parentNode) ov.parentNode.removeChild(ov);
      resolve();
    };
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
  _pending = { id: id, code: String((d && d.code) || ''), name: String((d && d.name) || '').replace(/[<>]/g, '').slice(0, 30) };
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
  go.onclick = function() {
    if (!bi || typeof bi.addByNexoId !== 'function') { sub.textContent = t('pri_espera_err', 'No se pudo conectar ahora. Inténtalo desde «Agregar contactos».'); return; }
    go.disabled = true; later.style.display = 'none';
    sub.textContent = t('pri_conectando', 'Conectando con {name}…').replace(/\{name\}/g, put);
    window.addEventListener('nexo:ble:reqAccepted', onAcc);
    // Recién instalada, el internet de Nexbeat tarda unos segundos en conectar: si aún no hay, se reintenta solo (hasta ~1 min)
    var tries = 0;
    var attempt = function() {
      return Promise.resolve(bi.addByNexoId(inv.id, inv.code)).catch(function(err) {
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
  card('nx-pri-qr', '', '▦', t('pri_c_qr', 'Mostrar mi QR'), t('pri_c_qr_s', 'Si está contigo: que lo escanee con la cámara de su teléfono.'), function() { miQr(); });
  card('nx-pri-near', '', '📡', t('pri_c_cerca2', 'Cerca de ti'), t('pri_c_cerca2_s', 'Todavía no hay nadie con Nexbeat a tu lado. En cuanto llegue alguien lo verás aquí, aunque no haya internet.'), function() { _openAgregar(true); });
  card('nx-pri-test', '', '💬', t('pri_c_test', 'Chat de prueba'), t('pri_c_test_s', 'Escribe algo y mira cómo funciona, sin molestar a nadie.'), function() { chatPrueba(); });
  el.appendChild(w);
  return true;
}

/** Mi QR de invitación (el mismo enlace, un uso y 7 días): con la cámara del teléfono del otro se abre Nexbeat y quedan conectados. */
export function miQr() {
  if (typeof document === 'undefined') return false;
  var bi = _bi(), inv = createInvite(bi && bi.localNexoId, bi && bi.localDeviceName);
  if (!inv) { _toast(t('invite_share_fail', 'No se pudo compartir la invitación'), 4000); return false; }
  _styles();
  var old = document.getElementById('nx-pri-qr-ov'); if (old && old.parentNode) old.parentNode.removeChild(old);
  var ov = _el('div'); ov.id = 'nx-pri-qr-ov'; ov.setAttribute('role', 'dialog');
  var box = _el('div', 'qb'); box.dataset.link = inv.link; box.innerHTML = qrSvg(inv.link);
  var svg = box.querySelector('svg'); if (svg) { svg.style.width = '100%'; svg.style.height = '100%'; }
  var cap = _el('div', 'qc', t('pri_qr_cap', 'Que lo escanee con la cámara de su teléfono: se abre Nexbeat y quedan conectados. Sirve para una persona, 7 días.'));
  var ok = _el('button', 'nx-pri-btn', t('pri_listo', 'Listo')); ok.id = 'nx-pri-qr-ok';
  ok.onclick = function() { if (ov.parentNode) ov.parentNode.removeChild(ov); };
  ov.append(box, cap, ok);
  document.body.appendChild(ov);
  console.log('[PRIMEROS] QR de invitación a la vista');
  return true;
}

// CHAT DE PRUEBA (05-12): solo en este teléfono, no viaja ni se guarda; enseña ✓/✓✓, los caminos y el cifrado, y termina en «invitar».
function _pruebaR(i) {
  if (i === 0) return t('pri_test_r1', '¡Llegó! ✓✓ quiere decir que tu mensaje llegó. Con tus contactos viaja por internet, Wi-Fi o Bluetooth: el camino que haya, aunque no tengas señal.');
  if (i === 1) return t('pri_test_r2', 'Tus mensajes van cifrados: solo tú y con quien hablas pueden leerlos.');
  return t('pri_test_r3', 'Ya lo tienes 🙌 Para hablar con alguien de verdad, invítalo con un enlace o tu QR.');
}
var _PRUEBA_N = 3;
export function chatPrueba() {
  if (typeof document === 'undefined' || document.getElementById('nx-prueba')) return false;
  _styles();
  var ov = _el('div'); ov.id = 'nx-prueba'; ov.setAttribute('role', 'dialog');
  var head = _el('div', 'ph'), back = _el('button', 'pb', '‹'); back.id = 'nx-prueba-back'; back.setAttribute('aria-label', t('nav_back', 'Atrás'));
  var ht = _el('div', 'pt'); ht.append(_el('div', 'pn', t('pri_test_title', 'Chat de prueba')), _el('div', 'ps', t('pri_test_sub', 'Solo en tu teléfono')));
  head.append(back, _el('div', 'pa', 'N'), ht);
  var list = _el('div', 'pl'); list.id = 'nx-prueba-list';
  var bar = _el('div', 'pf'), inp = _el('input'); inp.id = 'nx-prueba-input'; inp.type = 'text'; inp.maxLength = 500; inp.autocomplete = 'off';
  inp.placeholder = t('pri_test_ph', 'Escribe un mensaje');
  var send = _el('button', 'pe', '➤'); send.id = 'nx-prueba-send'; send.setAttribute('aria-label', t('media_send', 'Enviar'));
  bar.append(inp, send);
  ov.append(head, list, bar);
  var n = 0, timers = [];
  var later = function(fn, ms) { timers.push(setTimeout(fn, ms)); };
  var bubble = function(txt, mine) {
    var b = _el('div', 'pm ' + (mine ? 'me' : 'it')); b.appendChild(_el('span', '', txt));
    var st = null; if (mine) { st = _el('span', 'pk', '✓'); b.appendChild(st); }
    list.appendChild(b); list.scrollTop = list.scrollHeight;
    return st;
  };
  var close = function() { timers.forEach(clearTimeout); if (ov.parentNode) ov.parentNode.removeChild(ov); };
  back.onclick = close;
  var go = function() {
    var v = String(inp.value || '').trim(); if (!v) return;
    inp.value = '';
    var st = bubble(v, true), i = Math.min(n++, _PRUEBA_N - 1);
    later(function() { st.textContent = '✓✓'; st.className = 'pk ok'; }, 700);
    later(function() {
      bubble(_pruebaR(i), false);
      if (i === _PRUEBA_N - 1 && !document.getElementById('nx-prueba-inv')) {
        var inv = _el('button', 'nx-pri-btn', t('pri_test_salir', 'Invitar a alguien')); inv.id = 'nx-prueba-inv';
        inv.onclick = function() { close(); var bi = _bi(); shareInvite('more', bi && bi.localNexoId, bi && bi.localDeviceName).catch(function() {}); };
        list.appendChild(inv); list.scrollTop = list.scrollHeight;
      }
    }, 1500);
  };
  send.onclick = go;
  inp.addEventListener('keydown', function(e) { if (e.key === 'Enter') go(); });
  document.body.appendChild(ov);
  later(function() { bubble(t('pri_test_hola', '¡Hola! 👋 Este es un chat de prueba. Escríbeme algo y mira cómo llega.'), false); }, 300);
  console.log('[PRIMEROS] Chat de prueba abierto (solo en este teléfono)');
  return true;
}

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
    _toast(t('pri_unio', '🎉 {name} ya está en Nexbeat: escríbele.').replace(/\{name\}/g, put), 7000);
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
    _toast(t('pri_magia_llego', 'Llegó sin internet ✨ Esto solo lo hace Nexbeat.'), 7000);
  });
  window.addEventListener('nexo:ble:openChat', function(e) {
    var d = (e && e.detail) || {};
    if (d.transport === 'group') return;
    pistasChat(); // dueño 01-12 (pistas, opción A): gestos del mensaje y, en otra ocasión, deslizar abajo para actualizar (pistas.js)
  });
}

try { if (typeof window !== 'undefined') window.__nexbeatPri = { pistaLlamada: pistaLlamada, portada: portada, portadaNeeded: portadaNeeded, invitacion: invitacionLlego, trasElNombre: trasElNombre, listaVacia: listaVacia, saludo: saludoSugerido, primeraVez: primeraVez, miQr: miQr, chatPrueba: chatPrueba, bienvenidaEnCurso: bienvenidaEnCurso }; } catch (e) {}
