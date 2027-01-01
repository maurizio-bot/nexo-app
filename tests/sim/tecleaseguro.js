// Al escribir un PIN o una contraseña, ninguna otra app dibuja encima (hideOverlays); en lo demás no se pide nada.
//  T1 al entrar en un campo de contraseña se pide una vez; T2 de ese campo a otro igual no se apaga; T3 al salir, o si el campo se quita, se suelta;
//  T4 un campo normal no lo pide; T5 un teléfono sin esa función no falla
// Uso: node tecleaseguro.js
'use strict';
const { importSrc } = require('./srcmod'), { JSDOM } = require('jsdom');
(async () => {
  const win = new JSDOM('<body><input id="a" type="password"><input id="b" type="password"><input id="n" type="text"></body>', { pretendToBeVisual: true, url: 'https://localhost/' }).window;
  global.window = win; global.document = win.document; const L = [], espera = (ms) => new Promise((f) => setTimeout(f, ms)), q = (i) => win.document.getElementById(i), r = { prueba: 'tecleaseguro' }, mal = [];
  const ok = (k, v) => { r[k] = L.slice(); if (!v) mal.push(k); L.length = 0; };
  win.Capacitor = { Plugins: { NexoBLE: { hideOverlays: async (x) => { L.push(x.on); } } } };
  (await importSrc('ui/teclea_seguro.js')).tecleaSeguroInstall();
  q('n').focus(); await espera(250); ok('T4_normal', !L.length);
  q('a').focus(); await espera(250); ok('T1_contrasena', L.join() === 'true');
  q('b').focus(); await espera(300); ok('T2_al_siguiente', !L.length);
  q('n').focus(); await espera(300); ok('T3_al_salir', L.join() === 'false');
  q('a').focus(); await espera(50); q('a').remove(); await espera(1300); ok('T3_si_se_quita', L.join() === 'true,false');
  win.Capacitor.Plugins.NexoBLE = {}; let falla = false; try { q('b').focus(); await espera(250); q('n').focus(); await espera(250); } catch (e) { falla = true; } ok('T5_sin_funcion', !falla);
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log('TECLEASEGURO ' + JSON.stringify(r)); process.exit(mal.length ? 1 : 0);
})();
