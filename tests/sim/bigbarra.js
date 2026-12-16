// F13a (L3, F3.2): UNA sola barra al enviar un archivo grande: «Preparando» 0–40 %, «Enviando» 40–100 %; al pasar de preparar a enviar el número NO baja
// (antes «Enviando» empezaba otra vez en 0 % → dos pasadas). Recibir no cambia. La tarjeta usa esa función.
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'bigbarra' }, fallos = [];
  const ok = (k, v) => { r[k] = v; if (v !== true) fallos.push(k); };
  global.window = { crypto: globalThis.crypto, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const { bigPctOut } = await importSrc('ui/big_pct.js');
  const T = 1000;
  const P = (b) => bigPctOut({ dir: 'out', state: 'preparing', bytes: b, total: T }), S = (b) => bigPctOut({ dir: 'out', state: 'sending', bytes: b, total: T });
  ok('B1_preparar_0_a_40', P(0) === 0 && P(T) === 40 && P(500) === 20);
  ok('B2_enviar_40_a_100', S(0) === 40 && S(T) === 100 && S(500) === 70);
  ok('B3_no_baja_al_pasar_de_preparar_a_enviar', S(0) >= P(T));
  let prev = -1, mono = true; for (let b = 0; b <= T; b += 50) { const v = P(b); if (v < prev) mono = false; prev = v; } for (let b = 0; b <= T; b += 50) { const v = S(b); if (v < prev) mono = false; prev = v; }
  ok('B4_monotona_en_todo_el_recorrido', mono);
  ok('B5_esperando_wifi_no_vuelve_a_cero', bigPctOut({ dir: 'out', state: 'waitwifi', bytes: 0, total: T }) === 40);
  ok('B6_recibir_igual_que_antes', bigPctOut({ dir: 'in', state: 'receiving', bytes: 250, total: T }) === 25);
  ok('B7_sin_total_0', bigPctOut({ dir: 'out', state: 'sending', bytes: 5, total: 0 }) === 0 && bigPctOut(null) === 0);
  ok('B8_la_tarjeta_usa_la_funcion', /bigPctOut\(s\)/.test(require('fs').readFileSync(require('path').join(__dirname, '../../src/ui/file_card.js'), 'utf8')));
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('BIGBARRA ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('BIGBARRA FALLO ' + (e && e.stack)); process.exit(1); });
