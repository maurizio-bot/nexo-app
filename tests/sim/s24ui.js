// S24 (P-33c, 3341): la fila del chat arma hora y «no leídos» con textContent y el número forzado: ni el tiempo ni unreadCount inyectan nodos.
//  U1 unreadCount '<img onerror>' no crea nodos ni badge · U2 la hora con HTML sale como texto · U3 unreadCount 3 → badge «3» · U4 NaN/negativo/Infinity → sin badge
//  U7 el nativo usa AddKeysTtl (TTL probado en JVM: AddKeysTtlTest; aquí solo que está cableado) · U8 la app las re-da cada 10 min
//  U5 ble_ui.js ya no arma la meta con innerHTML · U6 crypto_vault.js (legado con Math.random, muerto) ya no existe ni se importa
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
(async () => {
  const r = { prueba: 's24ui' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const M = await importSrc('ui/contact_meta.js');
  const doc = new JSDOM('<!doctype html><body></body>').window.document;
  let m = M.metaRow(doc, '10:00', '<img src=x onerror=alert(1)>');
  ok('U1_unread_html_sin_nodos', m.querySelectorAll('img,.ble-unread-badge').length === 0, m.innerHTML);
  m = M.metaRow(doc, '<b>x</b>', 0);
  ok('U2_hora_como_texto', m.querySelector('b') === null && m.textContent === '<b>x</b>', m.innerHTML);
  m = M.metaRow(doc, '1', 3);
  ok('U3_badge_3', m.querySelector('.ble-unread-badge') && m.querySelector('.ble-unread-badge').textContent === '3');
  ok('U4_basura_sin_badge', [NaN, -4, Infinity, null, undefined, 'x', {}].every((v) => !M.metaRow(doc, '1', v).querySelector('.ble-unread-badge')));
  const root = path.resolve(__dirname, '..', '..', 'src');
  const ui = fs.readFileSync(path.join(root, 'ui', 'ble_ui.js'), 'utf8');
  ok('U5_sin_innerHTML_en_meta', !/meta\.innerHTML|metaHtml/.test(ui));
  const todos = []; (function w(d) { fs.readdirSync(d, { withFileTypes: true }).forEach((e) => { const f = path.join(d, e.name); if (e.isDirectory()) w(f); else if (/\.(js|html)$/.test(e.name)) todos.push(f); }); })(root);
  ok('U6_crypto_vault_borrado', !fs.existsSync(path.join(root, 'vault', 'crypto_vault.js')) && !todos.some((f) => /crypto_vault/.test(fs.readFileSync(f, 'utf8'))));
  const kd = path.resolve(__dirname, '..', '..', 'plugins', 'nexo-ble', 'android', 'src', 'main', 'java', 'com', 'nexo', 'ble');
  const kt = (f) => fs.readFileSync(path.join(kd, f), 'utf8');
  ok('U7_addKeys_nativo_usa_AddKeysTtl_sin_leer_el_mapa_directo', /AddKeysTtl\(\)/.test(kt('NexoBlePlugin.kt')) && /addKeys\.get\(nx/.test(kt('PluginLinks.kt')) && /addKeys\.replace\(/.test(kt('PluginBackground.kt')) && fs.existsSync(path.join(root, '..', 'tests', 'kotlin', 'src', 'test', 'kotlin', 'AddKeysTtlTest.kt')));
  ok('U8_la_app_re_da_las_claves_cada_10_min', /600000\)\s*:\s*''\)/.test(fs.readFileSync(path.join(root, 'ui', 'ble_startup.js'), 'utf8')));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('S24UI ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
