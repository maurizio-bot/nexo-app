/**
 * F-91: la pantalla de «Guardar como evidencia»: la casilla de la hoja de bloquear y la lista (Ajustes → Seguridad → Privacidad →
 * «Evidencia»). El botón está siempre, haya algo o no: verlo en Ajustes no dice nada a quien revise el teléfono. Abrirla pide SIEMPRE la huella,
 * la cara o el PIN del teléfono; sin ninguno no se abre. Se cierra al salir de la app.
 */
import { nombreO } from './sin_nombre.js'; // F-222
import { sinOcultos } from './chats_ocultos.js'; // D-11
import { t, getLang } from './i18n.js';
import { openSheet, sheetRow } from './chat_sheet.js';
import { _showInfoToast } from './ui_bits.js';
import { appLockConfirm } from './app_lock.js';
import { isBlocked, blockedIds } from './bloqueo.js';
import { _getContactByUUID } from './ble_helpers.js';
import { evidMensaje, evidOn, evidSet, evidLoad, evidList, evidDe, evidBorra, evidAdjunto, evidLlena, evidCierre, evidClaves } from './evidencia.js';

function _el(n, c, x) { var e = document.createElement(n); if (c) e.className = c; if (x != null) e.textContent = x; return e; }
function _nombre(nx) { var c = _getContactByUUID(nx); return nombreO(c && c.name); }

// Casilla con su aviso; → elemento. fn(marcada)
export function evidCasilla(on, fn, corta) {
  var box = _el('div', 'nx-evid-op'), l = _el('label', 'nx-evid-label'), c = document.createElement('input'), n = _el('div', 'nx-sheet-note', t('evid_note', 'Lo que te mande se guarda aparte en este teléfono, sin avisarte ni salir en el chat. No se le avisa. Quien revise tu teléfono podría encontrarlo. Se guardan los textos y los archivos que lleguen por internet; los muy grandes o enviados de cerca, no.'));
  c.type = 'checkbox'; c.id = 'nx-evid-on'; c.checked = !!on; n.id = 'nx-evid-note'; n.hidden = !on;
  c.onchange = function() { n.hidden = !c.checked; if (fn) fn(c.checked); };
  l.appendChild(c); l.appendChild(_el('span', '', t('evid_on', 'Guardar como evidencia')));
  box.appendChild(l); if (!corta) box.appendChild(n); // corta: ya se leyó al encenderla
  return box;
}

function _textos() {
  return { title: t('evid_title', 'Evidencia'), prove: t('evid_prove', 'Sirve para ver si algo cambió desde que se guardó. No prueba quién lo escribió ni asegura validez legal. «Recibido» es la hora de este teléfono.'),
    got: t('evid_got', 'Recibido'), sent: t('evid_sent', 'Enviado, según su teléfono'), call: t('evid_call', 'Te llamó'), vcall: t('evid_vcall', 'Te hizo una videollamada'),
    k_image: t('evid_k_image', 'Foto'), k_video: t('evid_k_video', 'Vídeo'), k_audio: t('evid_k_audio', 'Nota de voz'), k_file: t('evid_k_file', 'Archivo'),
    later: t('evid_later', 'Si se pudo bajar, aparece aparte; si no, no se guardó.'), nofile: t('evid_nofile', 'El archivo no se guardó.'),
    ok: t('evid_ok', 'Comprobado: nada cambió desde que se guardó.'), bad: t('evid_bad', 'Atención: algo cambió después de guardarse.'), nosig: t('evid_nosig', 'Los datos cuadran, pero la firma no se pudo comprobar aquí.'), key: t('evid_key', 'Clave del teléfono que lo guardó'), cmp: t('evid_cmp', 'Debe ser la misma que se ve en la app.'), lost: t('evid_lost', 'Llegó un mensaje que no se pudo guardar.') };
}

function _cierra() { var s = document.getElementById('nexo-evid'); if (s) s.remove(); }

// Pide la huella y abre la de ese contacto o, sin él, la lista
export async function openEvid(nx) {
  var r = await appLockConfirm(t('evid_title', 'Evidencia'));
  if (!r || !r.ok) { if (r && r.none) _showInfoToast(t('evid_need_lock', 'Para verla, pon antes un bloqueo de pantalla (huella, cara o PIN) en tu teléfono.'), 4500); return false; }
  await evidLoad();
  await (nx ? _uno(nx) : _lista());
  return true;
}
async function _lista() {
  var ids = await evidDe(); blockedIds().forEach(function(x) { if (ids.indexOf(x) < 0) ids.push(x); }); ids = sinOcultos(ids, function(x) { return x; });
  openSheet('nexo-evid', t('evid_title', 'Evidencia'), ids.length ? '' : t('evid_empty', 'No hay nada guardado.'), ids.map(function(x) {
    return { label: _nombre(x), cls: 'nx-evid-de', icon: 'nx-history', fn: function() { _uno(x).catch(function() {}); } };
  }).concat([{ label: t('chat_cancel', 'Cancelar'), cls: 'mm-cancel', fn: function() {} }]));
}
async function _uno(nx) {
  var l = await evidList(nx), T = _textos(), llena = await evidLlena(nx);
  openSheet('nexo-evid', T.title + ' · ' + ((l[l.length - 1] || {}).name || _nombre(nx)), T.prove, []);
  var b = document.querySelector('#nexo-evid .nx-chat-sheet-body'); if (!b) return;
  b.classList.add('nx-sheet-tall');
  // fijos, el título y los botones; lo demás se desplaza junto
  var s = _el('div', 'nx-sheet-scroll'); s.appendChild(b.querySelector('.nx-sheet-note')); b.appendChild(s);
  if (isBlocked(nx)) s.appendChild(evidCasilla(evidOn(nx), function(v) { evidSet(nx, v).catch(function() {}); }, true));
  var claves = l.length ? await evidClaves(l) : []; if (claves.length) s.appendChild(_el('div', 'nx-sheet-note', T.key + ': ' + claves.join(', ')));
  if (llena) s.appendChild(_el('div', 'nx-sheet-note nx-evid-llena', t('evid_full', 'El espacio para evidencia de este contacto está lleno: lo nuevo no se guarda.')));
  if (!l.length) s.appendChild(_el('div', 'nx-sheet-note', t('evid_empty', 'No hay nada guardado.')));
  l.slice(-300).reverse().forEach(function(e) {
    var f = _el('div', 'nx-evid-fila'), a = e.att;
    f.appendChild(_el('div', 'nx-evid-hora', T.got + ': ' + new Date(e.ts).toLocaleString(getLang())));
    f.appendChild(_el('div', 'nx-evid-txt', (e.kind === 'call' ? (e.text === 'video' ? T.vcall : T.call) : e.kind === 'lost' ? T.lost : '') || [a ? (T['k_' + a.t] || T.k_file) + (a.name ? ' · ' + a.name : '') : '', e.kind === 'call' ? '' : e.text].filter(Boolean).join('\n')));
    if (a && a.no) f.appendChild(_el('div', 'nx-evid-hora', a.no === 'red' ? T.later : T.nofile));
    if (a && a.f && a.t === 'image') evidAdjunto(e).then(function(d) { if (!d || !/^image\/(png|jpeg|webp|gif)$/i.test(a.mime || 'image/jpeg')) return; var i = _el('img', 'nx-evid-img'); i.alt = ''; i.src = 'data:' + (a.mime || 'image/jpeg') + ';base64,' + d; f.appendChild(i); }).catch(function() {});
    s.appendChild(f);
  });
  var boton = function(txt, ic, id, peligro, fn) { var x = sheetRow(txt, ic, '', peligro); x.id = id; x.onclick = fn; b.appendChild(x); return x; };
  if (l.length) {
    boton(t('evid_export', 'Exportar'), 'nx-share', 'nx-evid-export', false, function() { _exporta(nx).catch(function() { _showInfoToast(t('evid_export_fail', 'No se pudo exportar.'), 3000); }); });
    boton(t('evid_del', 'Borrar todo'), 'nx-trash', 'nx-evid-del', true, function() {
      var si = false; try { si = window.confirm(t('evid_del_ask', '¿Borrar toda la evidencia de este contacto? No se puede deshacer.')) === true; } catch (e) {}
      if (si) evidBorra(nx).then(_cierra, function() { _showInfoToast(t('evid_del_fail', 'No se pudo borrar. Inténtalo otra vez.'), 3000); });
    });
  }
  boton(t('chat_cancel', 'Cancelar'), 'mm-cancel', 'nx-evid-x', false, _cierra);
}

// Aviso antes de sacarlo: fuera de la app el archivo no va cifrado
async function _exporta(nx) {
  if (window.confirm(t('evid_export_ask', 'El archivo se guarda en Descargas y no va cifrado: cualquiera que lo abra podrá leerlo. ¿Exportar?')) !== true) return;
  var l = await evidList(nx), att = {}, enc = new TextEncoder();
  for (var i = 0; i < l.length; i++) if (l[i].att && l[i].att.f) att[i] = await evidAdjunto(l[i]);
  var { evidHtml } = await import('./evidencia_html.js'); // al exportar, no al abrir la app (abreligero.js L6)
  var h = enc.encode(evidHtml(l, att, _textos(), getLang(), await evidCierre(l))), s = [];
  for (var j = 0; j < h.length; j += 0x8000) s.push(String.fromCharCode.apply(null, h.subarray(j, j + 0x8000)));
  var r = await window.Capacitor.Plugins.NexoBLE.saveToGallery({ base64: btoa(s.join('')), name: 'Nexbeat-' + nx + '-' + new Date().toISOString().slice(0, 16).replace(/[^0-9]/g, '') + '.html', mime: 'text/html' });
  if (!r || !r.saved) throw new Error('no');
  _showInfoToast(t('evid_exported', 'Guardado en Descargas/Nexbeat.'), 3500);
}

try { document.addEventListener('visibilitychange', function() { if (document.visibilityState === 'hidden') _cierra(); }); window.__nexoEvid = { list: evidList, on: evidOn, open: openEvid, prueba: function(nx, id, x, ts, sent, k) { var c = _getContactByUUID(nx); return evidMensaje(nx, id, x, ts, sent, '', k || (c && c.publicKey)); } }; } catch (e) {} // gancho de pruebas (evidencia.js)
