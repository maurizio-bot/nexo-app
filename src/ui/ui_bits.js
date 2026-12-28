/**
 * NEXO — Piezas pequeñas de la interfaz (sacadas de main.js en la ronda 2752, sin cambios): avisos en pantalla
 * (error de permiso, información), menú de adjuntar, plugins de cámara/archivos, liberar un vídeo/imagen y si el
 * contacto tiene Wi-Fi Direct.
 */

import { nombreO } from './i18n.js'; // F-222
import { sinOcultos } from './chats_ocultos.js'; // D-11
import { t } from './i18n.js';
import { vaultLoadContacts } from '../vault/vault_manager.js';
import { personAvatar } from './person_avatar.js';
import { sheetRow } from './chat_sheet.js'; // B-EST (26-11): filas de hoja comunes
import { ponLetrero } from './toast.js';

// #130 (dueño 31-10): selector de contactos (hoja inferior) para AGREGAR a alguien a una llamada/videollamada en curso.
// opts: { title, exclude:[nexoId…], onPick:fn(nexoId) }. Lista los contactos del vault menos los excluidos (los que ya
// están en la llamada y uno mismo). Estilo NEXO; por encima de la pantalla de llamada.
export function _pickContact(opts) {
  opts = opts || {};
  var exclude = {};
  (opts.exclude || []).forEach(function(x) { if (x) exclude[String(x).toLowerCase()] = 1; });
  var old = document.getElementById('nexo-contact-picker'); if (old) old.remove();
  var ov = document.createElement('div');
  ov.id = 'nexo-contact-picker';
  // B-EST (26-11): la hoja común (como las opciones del chat): asa, título de hoja, filas de Contactos y «Cancelar» como fila
  ov.className = 'nx-chat-sheet';
  ov.style.zIndex = '2147483646'; // por encima de la pantalla de llamada
  var sheet = document.createElement('div');
  sheet.className = 'nx-chat-sheet-body nx-sheet-tall';
  var h = document.createElement('div'); h.className = 'nx-sheet-title'; h.textContent = opts.title || t('call_add_pick', 'Agregar a la llamada');
  var list = document.createElement('div'); list.className = 'nx-sheet-scroll nx-sheet-list';
  var contacts = sinOcultos(vaultLoadContacts()).filter(function(c) { var id = (c && c.nexoId || '').toLowerCase(); return id && !exclude[id]; });
  if (!contacts.length) { var em = document.createElement('div'); em.className = 'nx-sheet-note'; em.textContent = t('call_add_none', 'No hay contactos para agregar'); list.appendChild(em); }
  contacts.forEach(function(c) {
    // 3140 (zona hojas): fila como las de Contactos (círculo de color de la persona + nombre)
    var row = document.createElement('button');
    row.className = 'nx-person-row';
    row.style.cssText = 'width:100%;text-align:left;background:transparent;border:none;color:#fff;font-size:15px;cursor:pointer;';
    var nmTxt = nombreO(c.name, c.displayName);
    var nm = document.createElement('span'); nm.className = 'ble-contact-name'; nm.textContent = nmTxt;
    nm.style.cssText = 'flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;';
    row.appendChild(personAvatar(c.nexoId || '', nmTxt)); row.appendChild(nm);
    row.addEventListener('click', function(e) { e.stopPropagation(); ov.remove(); if (opts.onPick) opts.onPick((c.nexoId || '').toLowerCase()); });
    list.appendChild(row);
  });
  var cancel = sheetRow(t('misc_cancel', 'Cancelar'), 'mm-cancel', 'nexo-pick-cancel');
  cancel.addEventListener('click', function(e) { e.stopPropagation(); ov.remove(); });
  sheet.appendChild(h); sheet.appendChild(list); sheet.appendChild(cancel);
  ov.appendChild(sheet);
  ov.addEventListener('click', function(e) { if (e.target === ov) ov.remove(); });
  (document.body || document.documentElement).appendChild(ov);
  return ov;
}

// v9.9.48: "camino rápido": Wi-Fi Direct o la misma red Wi-Fi (lan.js); por ellos fotos, vídeos y archivos grandes
export function _wdReach(contactId) {
  var bi = window.bleInterface;
  if (!bi || !contactId) return false;
  return !!((bi.lan && bi.lan.canReach(contactId)) || (bi.wifiDirect && bi.wifiDirect.canReach(contactId)));
}

// Ronda 2780 (pedido del dueño): el contacto puede ir por internet (anunció nt y tiene clave aceptada). Vale aunque no
// esté en línea ahora: por internet las fotos y archivos medianos pueden ir por Tor directo o al buzón de los relés (y
// llegan cuando el otro abre). No depende de que los relés estén conectados en este instante.
export function _netReach(contactId) {
  var bi = window.bleInterface;
  if (!bi || !contactId || !bi.net || typeof bi.net._netContacts !== 'function') return false;
  var nx = (contactId || '').toString().toLowerCase();
  try { return bi.net._netContacts().some(function(c) { return (c.nexoId || c.deviceUUID || '').toLowerCase() === nx; }); } catch (e) { return false; }
}

// 3170 (usuarios 17-11: «las fotos se ven mal»): ¿una foto a este contacto sale AHORA por un camino rápido? Wi-Fi Direct o la misma
// red Wi-Fi (_wdReach); internet con él en línea (va antes que el Bluetooth: _resolveDeviceIdForNexoId); o, sin Bluetooth listo con
// él, el buzón de archivos de los relés (mailboxFilesOk). No: solo Bluetooth (~12-16 KB/s), Jump, sin ningún camino ahora, o un
// puente a internet sin Wi-Fi Direct (el internet de otro teléfono por Bluetooth: ahí solo caben fotos chicas, GW_FILE_MAX_B64).
var PHOTO_HD_B64 = 800000; // lo que puede ocupar en base64 una foto de 1600 px (~600 KB): con un puente, ¿cabe?
export function _fastReach(contactId) {
  if (_wdReach(contactId)) return true;
  var bi = window.bleInterface, net = bi && bi.net, nx = (contactId || '').toString().toLowerCase();
  if (!net || !nx || typeof net.canReach !== 'function') return false;
  try {
    var bridged = typeof net.viaBridge === 'function' && net.viaBridge(nx);
    if (!bridged && (typeof bi._netLlego === 'function' ? bi._netLlego(nx) : net.canReach(nx))) return true;
    if (typeof bi._bleReadyFor === 'function' && bi._bleReadyFor(nx)) return false;
    return typeof net.mailboxFilesOk === 'function' && net.mailboxFilesOk(nx, PHOTO_HD_B64);
  } catch (e) { return false; }
}

// Ronda 2780: ¿hay un camino LOCAL para archivos grandes con el contacto (misma red Wi-Fi, Wi-Fi Direct o Bluetooth
// L2CAP)? Si lo hay, el archivo grande va por ahí (rápido, gratis y lo primero según la regla del dueño) con big_file.js;
// no se sube el tope del sobre para que no salga por internet en su lugar ni se quede en trozos lentos por Bluetooth.
export function _bigLocalRoute(contactId) {
  var bi = window.bleInterface;
  if (!bi || !contactId || !bi.bigFiles || typeof bi.bigFiles.route !== 'function') return false;
  try { return !!bi.bigFiles.route(contactId); } catch (e) { return false; }
}

export function _getAttachmentPlugins() {
  var Plugins = window.Capacitor ? window.Capacitor.Plugins : null;
  return {
    Camera: Plugins ? Plugins.Camera : null,
    Filesystem: Plugins ? Plugins.Filesystem : null,
    Geolocation: Plugins ? Plugins.Geolocation : null
  };
}

export function _toggleAttachMenu() {
  var menu = document.getElementById('attach-menu');
  if (menu) {
    menu.classList.toggle('hidden');
    menu.classList.toggle('visible');
    if (!menu.classList.contains('visible')) menu.classList.remove('expanded');
    // 3073: al abrir «adjuntar», despertar al otro mientras se elige la foto/archivo
    if (menu.classList.contains('visible')) { try { if (typeof window.NEXO_prewake === 'function') window.NEXO_prewake('al abrir adjuntar'); window.dispatchEvent(new CustomEvent('nexo:adjuntar')); } catch (e) {} } // F-30: wd_listo.js
  }
}

export function _closeAttachMenu() {
  var menu = document.getElementById('attach-menu');
  if (menu) {
    menu.classList.add('hidden');
    menu.classList.remove('visible');
    menu.classList.remove('expanded'); // dueño 23-11: la próxima vez abre otra vez con los 4 más usados
  }
}

// v9.9.32: liberar el reproductor de verdad (en Android quitarlo del DOM no suelta el decodificador)
export function _releaseMedia(root) {
  if (!root) return;
  Array.prototype.forEach.call(root.querySelectorAll('video,audio'), function(m) {
    try { m.pause(); } catch (e) {}
    try { m.removeAttribute('src'); m.load(); } catch (e) {}
  });
}

export function _showPermissionError(permName, ms) {
  var toast = document.createElement('div');
  toast.id = 'perm-error-toast';
  toast.className = 'err-toast';   // 3140: el tema lo pinta como error (rojo suave), distinto de un aviso normal
  toast.style.cssText = 'position:fixed;top:calc(12px + env(safe-area-inset-top,0px));left:50%;transform:translateX(-50%);background:rgba(255,59,48,0.95);color:#fff;padding:12px 20px;border-radius:12px;font-size:13px;font-weight:600;z-index:2147483647;backdrop-filter:blur(4px);box-shadow:0 4px 20px rgba(0,0,0,0.4);max-width:90vw;text-align:center;';
  // Una palabra (micrófono, ubicación…): permiso denegado y dónde darlo; si no, el mensaje tal cual. Ronda 2771: antes
  // solo se reconocían algunos mensajes y salía "Permiso de Demasiado grande… denegado" o "Permiso de (micrófono) no
  // encontrado denegado"
  if (permName && /[\s:]/.test(String(permName).trim())) {
    toast.textContent = permName;
  } else {
    // X4 (auditoría 23-11): con nodos y textContent, sin HTML (permName puede traer texto de fuera)
    toast.textContent = t('misc_perm_of', 'Permiso de ') + String(permName == null ? '' : permName) + t('misc_perm_denied', ' denegado.');
    var sub = document.createElement('span');
    sub.style.cssText = 'display:block;margin-top:4px;font-size:11px;opacity:0.8;font-weight:400;';
    sub.textContent = t('misc_perm_goto', 'Ve a Ajustes > Aplicaciones > Nexbeat > Permisos');
    toast.appendChild(sub);
  }
  // Ronda 2792 (diagnóstico del dueño): un aviso largo (p. ej. «archivo demasiado grande para internet…») en 4 s, justo
  // al cerrarse el selector, se perdía («no avisa»). Se permite pasar una duración mayor para esos avisos.
  ponLetrero(toast, ms, function() {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.5s';
    setTimeout(function() { toast.remove(); }, 500);
  });
}

// v9.9.43: aviso informativo (no de error) arriba de la pantalla; ms = cuánto se ve
// 07-12 (CI 3237): el aviso pasó a toast.js (sin dependencias) para que el arranque del Bluetooth lo use sin cargar toda la pantalla
export { _showInfoToast, _hideInfoToast } from './toast.js';
/** Alto de pantalla libre para un juego: la ventana menos las barras fijas de arriba (concierto, llamada minimizada). */
export function _altoLibre() {
  var h = window.innerHeight || 720;
  ['nexo-cc-top', 'nexo-call-bar'].forEach(function(id) { var b = document.getElementById(id); if (b) h -= b.offsetHeight || 0; });
  return h;
}

// F-237: las pantallas que solo se usan al tocar algo no se cargan al abrir la app; van en la APK, en su propio archivo, y se leen al primer toque.
// carga: () => import(...); abre(módulo). Ya leída, abre en el acto y devuelve lo que devuelva abre; la primera vez, una promesa. Mientras se lee, otro toque de lo mismo no abre dos: vale el último. Si la lectura falla se repite una vez.
var _leyendo = {}, _leidas = {};
export function alTocar(clave, carga, abre) {
  if (_leidas[clave]) return abre(_leidas[clave]);
  var y = _leyendo[clave];
  if (y) { y.abre = abre; return y.p; }
  y = _leyendo[clave] = { abre: abre, p: null };
  y.p = carga().catch(carga).then(function(m) { delete _leyendo[clave]; _leidas[clave] = m; return y.abre(m); }, function(e) { delete _leyendo[clave]; console.warn('[PANTALLA] No cargó ' + clave + ': ' + ((e && e.message) || e)); return null; });
  return y.p;
}
