// Saludo de Navidad (dueño 05-12 y 22-12: el pulpito con gorro de Santa y «Feliz Navidad y próspero Año Nuevo» para todos, como aviso
// DENTRO de la app). Sale UNA vez por teléfono, del 24-12 al 6-1 (hora del teléfono), nunca encima de otra cosa, y sin mandar nada.
//  N1 fechas: 23-12 no; 24-12, 31-12 y 6-1 sí; 7-1 y julio no. Cada año es otro (la marca lleva la temporada).
//  N2 sale con el pulpito, el gorro, el título y el botón; se cierra con el botón y no vuelve a salir.
//  N3 con algo encima (bienvenida) espera y no se da por visto; con la app oculta, tampoco.
//  N4 los textos están en los 18 idiomas y sin textos en otro idioma repetidos de español.
//  N5 no usa red, mensajes ni permisos (solo i18n, pistas y el trazo del pulpo, que es un texto).
// Uso: node navidad.js
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'navidad' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const fin = () => { r.resultado = fallos.length ? 'FALLO' : 'OK'; r.fallos = fallos; console.log('NAVIDAD ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0); };
  const SRC = path.join(__dirname, '..', '..', 'src');
  if (!fs.existsSync(path.join(SRC, 'ui/navidad.js'))) { ok('N0_existe', false); return fin(); }
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><body><div id="contacts-view"></div></body>', { url: 'https://localhost/', pretendToBeVisual: true });
  global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage; global.CustomEvent = dom.window.CustomEvent;
  let oculta = false; Object.defineProperty(document, 'visibilityState', { get: () => (oculta ? 'hidden' : 'visible') });
  const M = await importSrc('ui/navidad.js');
  const d = (y, m, dia) => new Date(y, m - 1, dia, 12);
  ok('N1_dentro', [d(2026, 12, 24), d(2026, 12, 31), d(2027, 1, 1), d(2027, 1, 6)].every((x) => M.navidadTemporada(x) === '2026'));
  ok('N1_fuera', [d(2026, 12, 23), d(2027, 1, 7), d(2026, 7, 1)].every((x) => M.navidadTemporada(x) === ''));
  ok('N1_otro_anio', M.navidadTemporada(d(2027, 12, 25)) === '2027');
  const caja = () => document.getElementById('nx-navidad');
  // N3: tapada u oculta → no sale ni se marca
  const w = document.createElement('div'); w.id = 'nexo-welcome-overlay'; document.body.appendChild(w);
  ok('N3_tapada', M.navidadIntentar(d(2026, 12, 24)) === false && !caja());
  w.remove(); oculta = true;
  ok('N3_oculta', M.navidadIntentar(d(2026, 12, 24)) === false && !caja());
  oculta = false;
  // N3 (24-12-2026): con «Agregar» o Estados abiertos salía DEBAJO y se daba por visto: nadie lo veía
  const pan = document.createElement('div'); pan.id = 'ble-panel'; pan.className = 'active'; document.body.appendChild(pan);
  ok('N3_agregar_abierto', M.navidadIntentar(d(2026, 12, 24)) === false && !caja());
  pan.className = ''; pan.id = 'estados-screen'; pan.className = 'nx-est-scr nx-est-vis';
  ok('N3_estados_abierto', M.navidadIntentar(d(2026, 12, 24)) === false && !caja());
  if (caja()) { caja().remove(); } localStorage.clear(); pan.className = 'nx-est-scr';
  // N3 (24-12-2026, rojo de rev/58ae51e): con una llamada en curso, aunque esté minimizada en la barra o en la miniatura, la tapaba entera
  for (const [k, bi] of [['llamada', { calls: { call: { state: 'active' } } }], ['segunda', { calls: {}, calls2: { call: { state: 'active' } } }], ['grupo', { calls: {}, gcall: { gc: { state: 'active' } } }]]) {
    window.bleInterface = bi; ok('N3_en_' + k, M.navidadIntentar(d(2026, 12, 24)) === false && !caja());
    if (caja()) caja().remove(); localStorage.clear();
  }
  window.bleInterface = { calls: { call: null }, calls2: { call: null }, gcall: { gc: null } }; // ya sin llamada: sale (N2)
  ok('N2_fuera_de_fecha', M.navidadIntentar(d(2026, 12, 23)) === false && !caja());
  ok('N2_sale', M.navidadIntentar(d(2026, 12, 24)) === true && !!caja());
  ok('N2_pulpito_gorro', !!caja() && !!caja().querySelector('.nx-pulpo-svg .nx-gorro') && caja().getAttribute('aria-modal') === 'true');
  ok('N2_texto', !!caja() && /Navidad/.test(caja().textContent) && !!caja().querySelector('button'));
  if (caja()) caja().querySelector('button').click();
  await new Promise((res) => setTimeout(res, 350));
  ok('N2_se_cierra', !caja());
  ok('N2_una_vez', M.navidadIntentar(d(2026, 12, 25)) === false && !caja());
  ok('N2_otro_anio_si', M.navidadIntentar(d(2027, 12, 25)) === true);
  const I = path.join(SRC, 'ui/i18n'), langs = fs.readdirSync(I).filter((f) => /_b\.js$/.test(f)), faltan = [], vistos = {};
  langs.forEach((f) => { const s = fs.readFileSync(path.join(I, f), 'utf8'); ['nav_titulo', 'nav_texto', 'nav_ok'].forEach((k) => { const m = new RegExp('\\n  ' + k + ': "([^"]+)"').exec(s); if (!m) faltan.push(f + ':' + k); else if (k === 'nav_texto') vistos[m[1]] = 1; }); });
  ok('N4_18_idiomas', langs.length === 18 && !faltan.length && Object.keys(vistos).length === 18, faltan.join(' '));
  const src = fs.readFileSync(path.join(SRC, 'ui/navidad.js'), 'utf8');
  const imps = (src.match(/from '([^']+)'/g) || []).join(' ');
  ok('N5_sin_red', /^from '\.\/i18n\.js' from '\.\/pistas\.js' from '\.\/pulpo_trazo\.js'$/.test(imps) && /^(\/\/[^\n]*\n)+export var PULPO = '[MCLZ\d ]+';\n$/.test(require('fs').readFileSync(require('path').join(__dirname, '../../src/ui/pulpo_trazo.js'), 'utf8')) && !/fetch|WebSocket|send[A-Z(]|Capacitor/.test(src), imps);
  ok('N5_arranque', /navidadArrancar\(\)/.test(fs.readFileSync(path.join(SRC, 'main_chats.js'), 'utf8')));
  fin();
})().catch((e) => { console.log('NAVIDAD ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 500) })); process.exit(1); });
