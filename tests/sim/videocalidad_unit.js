// F29 (dueño 16-12): (a) «Vídeo no disponible» cuando falta un vídeo (no «Archivo…»); (b) selector Original/Ahorro: solo se pregunta si
// Wi-Fi Direct es posible Y el original cabe; sin respuesta vale ORIGINAL (lo de hoy); (c) la tarjeta dice «Preparando Wi-Fi Direct…»
// mientras el grupo se monta y vuelve a «Enviando» con el 1.er progreso. Unidad.
// Uso: node videocalidad_unit.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
(async () => {
  const r = { prueba: 'videocalidad_unit', build: path.basename(buildDir) };
  const V = await importSrc('ui/video_calidad.js');
  const F = await importSrc('ui/file_card.js');
  r.A1_pregunta_solo_si_ambos = V.videoNeedsAsk({ wdReach: true, fits: true }) === true && V.videoNeedsAsk({ wdReach: false, fits: true }) === false && V.videoNeedsAsk({ wdReach: true, fits: false }) === false && V.videoNeedsAsk(null) === false;
  const click = (cls) => document.querySelector('.nx-vidq-' + cls).dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true }));
  let p = V.askVideoQuality({ ms: 5000 }); click('ahorro'); r.B1_ahorro = (await p) === 'ahorro' && !document.querySelector('.nx-vidq');
  p = V.askVideoQuality({ ms: 5000 }); click('original'); r.B2_original = (await p) === 'original';
  p = V.askVideoQuality({ ms: 50 }); r.B3_sin_respuesta_original = (await p) === 'original' && !document.querySelector('.nx-vidq');
  r.A2_video_no_disponible = /Vídeo no disponible/.test(F.fileGoneText('video/mp4')) && /ya no está/.test(F.fileGoneText('application/pdf'));
  // CAMBIOS 12:05 (1) prep: sending+prep → «Preparando Wi-Fi Direct…»; 1.er progreso → «Enviando»; fallo WD (waitwifi) → prep=false
  const B = await importSrc('ui/big_file.js');
  const bf = new B.BigFiles({}); window.bleInterface = { bigFiles: bf };
  const card = (id) => ({ dataset: { bigId: id, bigOwn: '1', bigSize: '' } });
  bf._set('v1', { dir: 'out', state: 'sending', bytes: 0, total: 100, via: 'wd', prep: true });
  const t1 = F._bigText(card('v1')); bf._progress({ id: 'v1', dir: 'out', bytes: 10, total: 100 }); const t2 = F._bigText(card('v1'));
  bf._set('v2', { dir: 'out', state: 'sending', bytes: 0, total: 100, via: 'wd', prep: true }); bf._set('v2', { dir: 'out', state: 'waitwifi', prep: false });
  r.C1_prep = /Preparando Wi-Fi Direct/.test(t1) && /Enviando/.test(t2) && !/Preparando/.test(t2) && bf.state('v2').prep === false && !/Preparando Wi-Fi Direct/.test(F._bigText(card('v2')));
  // (2) app cerrada/oculta: pagehide y visibilitychange resuelven ORIGINAL y quitan la caja
  p = V.askVideoQuality({ ms: 5000 }); window.dispatchEvent(new dom.window.Event('pagehide')); r.D1_pagehide = (await p) === 'original' && !document.querySelector('.nx-vidq');
  p = V.askVideoQuality({ ms: 5000 }); Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new dom.window.Event('visibilitychange'));
  r.D2_oculta = (await p) === 'original' && !document.querySelector('.nx-vidq'); delete document.visibilityState;
  // (3) una sola caja con dos vídeos seguidos
  const p1 = V.askVideoQuality({ ms: 5000 }); const p2 = V.askVideoQuality({ ms: 5000 });
  r.E1_una_caja = document.querySelectorAll('.nx-vidq').length === 1 && (await p1) === 'original'; click('ahorro'); r.E2_segunda = (await p2) === 'ahorro' && !document.querySelector('.nx-vidq');
  // (4) onerror del vídeo del visor → «Vídeo no disponible»
  const vid = F._viewerVideo('blob:x', false); vid.onerror();
  r.F1_onerror = /Vídeo no disponible/.test((document.getElementById('perm-error-toast') || { textContent: '' }).textContent);
  // G1 (c) F-29 foto: Ajustes «Calidad de fotos» Automática (por defecto, lo de hoy) / Alta / Ahorro. Alta solo por camino rápido;
  // por el puente SIEMPRE 800/65 (que quepa y llegue); Ahorro 1024/70.
  const C = await importSrc('ui/camera.js');
  const vias = { fast: false, bridge: false };
  C.cameraUse({ _photoFast: () => vias.fast, _photoBridgeOnly: () => vias.bridge });
  const pt = (modo, fast, bridge) => { if (modo) localStorage.setItem('nexo_photo_quality', modo); else localStorage.removeItem('nexo_photo_quality'); vias.fast = fast; vias.bridge = bridge; const o = C._photoTarget('nxb1'); return o.max + '/' + Math.round(o.q * 100); };
  r.H1_auto_igual = pt(null, true, false) === '1600/82' && pt('auto', false, false) === '1280/75' && pt(null, false, true) === '800/65' && pt('raro', true, false) === '1600/82';
  r.H2_alta = pt('alta', true, false) === '2560/88' && pt('alta', false, false) === '1280/75' && pt('alta', false, true) === '800/65';
  r.H3_ahorro = pt('ahorro', true, false) === '1024/70' && pt('ahorro', false, false) === '1024/70' && pt('ahorro', false, true) === '800/65';
  r.H4_modo = (localStorage.setItem('nexo_photo_quality', 'alta'), C.photoQualityMode()) === 'alta' && (localStorage.setItem('nexo_photo_quality', 'x'), C.photoQualityMode()) === 'auto';
  localStorage.removeItem('nexo_photo_quality');
  // G1 (a) F-3: «Preparando vídeo… N %» real mientras el respaldo en canvas recodifica (tarda lo que dura el vídeo)
  const T = await importSrc('ui/video_tools.js');
  r.I1_pct = T._prepPct(0, 10) === 0 && T._prepPct(5, 10) === 50 && T._prepPct(10, 10) === 99 && T._prepPct(3, 0) === -1 && T._prepPct(NaN, 10) === -1;
  const S = await importSrc('ui/video_send.js');
  const mc = document.createElement('div'); mc.id = 'messages-container'; document.body.appendChild(mc);
  S._showOwnPreparing(true); S._setOwnPreparingPct(42); const tx1 = document.getElementById('video-preparing').textContent;
  S._setOwnPreparingPct(-1); const tx2 = document.getElementById('video-preparing').textContent; S._showOwnPreparing(false);
  r.I2_texto = /Preparando vídeo/.test(tx1) && /42 %/.test(tx1) && !/%/.test(tx2) && !document.getElementById('video-preparing');
  r.resultado = ['H1_auto_igual', 'H2_alta', 'H3_ahorro', 'H4_modo', 'I1_pct', 'I2_texto', 'A1_pregunta_solo_si_ambos', 'B1_ahorro', 'B2_original', 'B3_sin_respuesta_original', 'A2_video_no_disponible', 'C1_prep', 'D1_pagehide', 'D2_oculta', 'E1_una_caja', 'E2_segunda', 'F1_onerror'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('VIDEOCALIDAD ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('VIDEOCALIDAD ' + JSON.stringify({ prueba: 'videocalidad_unit', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
