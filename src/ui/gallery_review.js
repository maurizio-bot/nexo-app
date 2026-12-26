/**
 * NEXO — Revisión de lo elegido en la galería antes de mandarlo (3160, dueño 16-11: «cuando subo varias fotos, tienen el puntito
 * para palomear varias, quiero que apliques ese concepto en la esquina puesta con el "ojo", o sea que al mandar varias también
 * puedes elegir cuáles de una sola vista»). Al volver del selector del sistema (pickers.js, con `multiple`) sale una cuadrícula con
 * las miniaturas de lo elegido y, en la ESQUINA de cada FOTO, un círculo con el ojo (el mismo concepto que el puntito del selector):
 * tocarlo marca o desmarca esa foto como «ver una vez» (#94, como el 👁 de la revisión de la cámara). 3163 (dueño 16-11: «hay que
 * aplicar lo de una sola vista a vídeos también»): los VÍDEOS también llevan su ojo (además de su indicador de vídeo) y la revisión
 * sale aunque solo se elijan vídeos. «Enviar (N)» devuelve cuáles van de una vez y
 * pickers.js manda todo como siempre (mismo orden, de a una, mismos topes); la ✕ «Cancelar» o el atrás de Android (chat_nav.js,
 * por __nexoClose) cierran sin mandar nada. Las miniaturas son URL de objeto del archivo (3199: de la copia en memoria que pickers.js
 * hace al elegirlo; el original de Android puede dejar de leerse a los pocos segundos) y se liberan al cerrar. 03-12: tocar una FOTO
 * la abre en el editor (photo_edit.js: dibujar, texto, girar, recortar); «Listo» la cambia en `files` (pickers.js manda ese arreglo). El aspecto vive en nexo_theme.css (.nx-grev…).
 */
import { corta } from './corta.js'; // F-167
import { t } from './i18n.js';
import { _releaseMedia } from './ui_bits.js';
import { SHEET_CLOSE_SVG } from './share_contacts.js';
import { openPhotoEditor } from './photo_edit.js';

var EYE_SVG = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/></svg>';
var PLAY_SVG = '<svg viewBox="0 0 24 24" width="14" height="14" fill="#fff" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>';

function _isVideo(f) { return !!f && String(f.type || '').indexOf('video') === 0; }
function _objUrl(f) { try { return URL.createObjectURL(f); } catch (e) { return ''; } }

// files: lo elegido (ya con el tope GALLERY_MAX). opts.eyes === false: sin ojos (solo revisar y mandar). onSend(once): once[i] es
// true si la foto o el vídeo i va «ver una vez». Cancelar no llama a nada.
export function _openGalleryReview(files, opts, onSend) {
  var old = document.getElementById('nexo-gallery-review');
  if (old) { if (typeof old.__nexoClose === 'function') old.__nexoClose(); else old.remove(); }
  var eyes = !(opts && opts.eyes === false);
  var once = files.map(function() { return false; });
  var urls = [], closed = false;
  var nPhotos = files.filter(function(f) { return !_isVideo(f); }).length;
  var ov = document.createElement('div');
  ov.id = 'nexo-gallery-review';
  if (opts && opts.chat) ov.dataset.chat = opts.chat; // D-11: de qué chat es (ocultos_ui.js la cierra al salir)
  ov.className = 'nx-grev' + (files.length === 1 ? ' nx-grev-one' : files.length === 2 ? ' nx-grev-two' : '');
  ov.setAttribute('role', 'dialog');
  var cancelTxt = t('media_cancel', 'Cancelar');
  ov.innerHTML = '<div class="nx-page-head"><div class="nx-page-title">' + t('grev_title', 'Antes de enviar') + '</div>' +
    '<button id="nexo-grev-cancel" class="nx-round-btn" type="button" aria-label="' + cancelTxt + '" title="' + cancelTxt + '">' + SHEET_CLOSE_SVG + '</button></div>' +
    (eyes ? '<div class="nx-grev-hint">' + EYE_SVG + '<span>' + t('grev_hint', 'Toca el ojo de una foto o un vídeo para que se vea una sola vez') + '. ' + t('pe_hint', 'Toca una foto para editarla.') + '</span></div>' : '') +
    '<div class="nx-grev-grid"></div>' +
    '<div class="nx-grev-bar"><input id="nexo-grev-cap" class="nx-grev-cap" type="text" maxlength="1000" enterkeyhint="send" placeholder="' + t('grev_caption', 'Añade un comentario…') + '"><button id="nexo-grev-send" class="nx-grev-send" type="button"></button></div>';
  var grid = ov.querySelector('.nx-grev-grid');
  files.forEach(function(f, i) {
    var video = _isVideo(f), url = _objUrl(f), m;
    if (url) urls.push(url);
    var cell = document.createElement('div');
    cell.className = 'nx-grev-item' + (video ? ' is-video' : '');
    cell.dataset.i = String(i);
    if (opts && opts.file) {
      // 3242: un archivo (no foto ni vídeo): su nombre y tamaño, para poder ponerle un comentario
      m = document.createElement('div');
      m.className = 'nx-grev-file';
      m.textContent = '📄 ' + (f.name || '') + (f.size ? ' · ' + (f.size >= 1048576 ? (f.size / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(f.size / 1024)) + ' KB') : '');
    } else if (video) {
      // Solo los metadatos (y el primer cuadro, #t=0.1): el vídeo no se carga entero
      m = document.createElement('video');
      m.muted = true; m.playsInline = true; m.preload = 'metadata';
      m.setAttribute('muted', ''); m.setAttribute('playsinline', '');
      if (url) m.src = url + '#t=0.1';
    } else {
      m = document.createElement('img');
      m.alt = ''; m.decoding = 'async';
      if (url) m.src = url;
      cell.title = t('pe_tap', 'Toca para editar');
      var pen = document.createElement('span'); // 03-12 (dueño: «no lo veo»): el lápiz a la vista en cada foto
      pen.className = 'nx-grev-pen'; pen.setAttribute('aria-hidden', 'true');
      pen.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
      cell.appendChild(pen);
      cell.addEventListener('click', function() {
        if (closed) return;
        // 03-12 (dueño): con música la foto vuelve como VIDEO (nf.__nxReady); se ve su foto con el ▶ y, al tocarla otra vez, se edita
        // esa foto (con lo ya puesto) y no el video
        openPhotoEditor(files[i].__nxPhoto || files[i], function(nf, extra) {
          if (closed) return;
          files[i] = nf;
          var isV = String(nf.type || '').indexOf('video') === 0, pv = isV && extra && extra.preview;
          if (pv) { try { nf.__nxPhoto = new File([pv], String(nf.name || 'foto').replace(/\.[a-z0-9]+$/i, '') + '.jpg', { type: 'image/jpeg' }); } catch (e) { nf.__nxPhoto = pv; } }
          var nu = _objUrl(pv || nf); if (nu) { urls.push(nu); cell.querySelector('img').src = nu; }
          cell.classList.add('is-edited');
          var vb0 = cell.querySelector('.nx-grev-vid');
          if (isV && !vb0) { vb0 = document.createElement('span'); vb0.className = 'nx-grev-vid'; vb0.setAttribute('aria-label', t('grev_video', 'Vídeo')); vb0.innerHTML = PLAY_SVG; cell.appendChild(vb0); }
          else if (!isV && vb0) vb0.remove();
        }, { music: true });
      });
    }
    m.className = (opts && opts.file) ? 'nx-grev-media nx-grev-file' : 'nx-grev-media';
    cell.appendChild(m);
    if (video) {
      var vb = document.createElement('span');
      vb.className = 'nx-grev-vid';
      vb.setAttribute('aria-label', t('grev_video', 'Vídeo'));
      vb.innerHTML = PLAY_SVG;
      cell.appendChild(vb);
    }
    if (eyes) {
      var eye = document.createElement('button');
      eye.type = 'button';
      eye.className = 'nx-grev-eye';
      eye.title = t('view_once', 'Ver una vez');
      eye.setAttribute('aria-label', eye.title);
      eye.setAttribute('aria-pressed', 'false');
      eye.innerHTML = '<span class="nx-grev-dot">' + EYE_SVG + '</span>';
      eye.addEventListener('click', function(e) {
        e.stopPropagation();
        once[i] = !once[i];
        eye.classList.toggle('active', once[i]);
        cell.classList.toggle('is-once', once[i]);
        eye.setAttribute('aria-pressed', once[i] ? 'true' : 'false');
        _onceNote(ov, once.some(Boolean));
      });
      cell.appendChild(eye);
    }
    grid.appendChild(cell);
  });
  var sendBtn = ov.querySelector('#nexo-grev-send');
  // 07-12 (AREAS «prometer solo lo garantizado», ESTANDAR §1.9 b): «ver una vez» se borra al abrirla y bloquea las capturas, pero no
  // impide que le tomen una foto con otro teléfono: se dice, en la misma pantalla, mientras haya alguna marcada.
  function _onceNote(root, on) {
    var n = root.querySelector('.nx-grev-once-note');
    if (!on) { if (n) n.remove(); return; }
    if (n) return;
    n = document.createElement('div');
    n.className = 'nx-grev-once-note';
    n.setAttribute('role', 'note');
    n.textContent = t('once_note', 'Ver una vez: se borra al abrirla y bloquea las capturas, pero no evita que le tomen una foto con otro teléfono.');
    var bar = root.querySelector('.nx-grev-bar');
    if (bar && bar.parentNode) bar.parentNode.insertBefore(n, bar); else root.appendChild(n);
  }
  sendBtn.textContent = t('media_send_count', 'Enviar (') + files.length + ')';
  function close() {
    if (closed) return;
    closed = true;
    var pe = document.getElementById('nexo-photo-edit');
    if (pe && typeof pe.__nexoClose === 'function') pe.__nexoClose();
    _releaseMedia(ov);
    urls.forEach(function(u) { try { URL.revokeObjectURL(u); } catch (e) {} });
    urls = [];
    if (ov.parentNode) ov.remove();
  }
  ov.__nexoClose = function() { if (!closed) console.log('[ATTACH] Galería: revisión cancelada, no se manda nada'); close(); };
  ov.querySelector('#nexo-grev-cancel').addEventListener('click', function(e) { e.stopPropagation(); ov.__nexoClose(); });
  sendBtn.addEventListener('click', function(e) {
    e.stopPropagation();
    if (closed) return;
    var res = once.slice();
    var capIn = ov.querySelector('#nexo-grev-cap'), cap = capIn ? corta(String(capIn.value || '').trim(), 1000) : '';
    close();
    console.log('[ATTACH] Galería: envío ' + files.length + ' (' + res.filter(Boolean).length + ' «ver una vez»)');
    try { onSend(res, cap); } catch (err) { console.warn('[ATTACH] Galería: ' + (err && err.message)); }
  });
  var capIn0 = ov.querySelector('#nexo-grev-cap');
  if (capIn0) capIn0.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); sendBtn.click(); } });
  document.body.appendChild(ov);
  console.log('[ATTACH] Galería: revisión de ' + files.length + ' (' + nPhotos + ' fotos)' + (eyes ? '' : ' sin «ver una vez»'));
  return ov;
}
