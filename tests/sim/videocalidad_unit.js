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
  r.resultado = ['A1_pregunta_solo_si_ambos', 'B1_ahorro', 'B2_original', 'B3_sin_respuesta_original', 'A2_video_no_disponible'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('VIDEOCALIDAD ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('VIDEOCALIDAD ' + JSON.stringify({ prueba: 'videocalidad_unit', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
