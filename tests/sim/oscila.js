// (a)(5) 15-12 (diag 3448 17:17: «lan MALO↔bueno en 10 s; el cambio datos→Wi-Fi tira ENL- NET a todos aunque los relés vuelven en 0,4 s»).
// Histéresis con tiempo (amortiguación de rutas, RFC 2439; retención de NetworkCallback de Android): solo RETRASA bajar/soltar, con tope.
//  O1 lan: un hueco de ~5 s (2 lecturas «idle» malas a 5 s) NO baja a MALO; vuelve a bueno sin cambio
//  O2 lan: una mala racha que dura ≥ 8 s SÍ baja a MALO (tope: el hueco no lo esconde para siempre)
//  O3 subir no cambia: de MALO a bueno sigue con sus 8 lecturas (no se adelanta)
//  O4 net: durante la gracia de «Sin relés» un contacto que estaba en línea sigue contando (enGracia); sin gracia o sin par, no
//  O5 calidad_live: un enlace Wi-Fi ausente < 5 s no se anota «caído»
// Uso: node oscila.js [dir_build]   (roja antes: node oscila.js builds/<anterior>)
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');

(async () => {
  const r = { prueba: 'oscila' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  global.window = global.window || { addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  const C = await importSrc('core/ruta/calidad.js');
  const NX = 'nx1k1431cb', T = 1e6, bueno = { rtt: 50, idle: 1000 }, malo = { rtt: 50, idle: 13000 };
  // O1
  let c = new C.Calidad(), cambios = [];
  const an = (s, t) => { const x = c.anotar(NX, 'lan', s, t); if (x.cambio) cambios.push(x.rango); return x; };
  an(bueno, T); an(malo, T + 5000); an(malo, T + 10000 - 1); an(bueno, T + 15000);
  ok('O1_hueco_corto_no_es_malo', c.rango(NX, 'lan') === 'b' && !cambios.includes('m'), cambios.join(','));
  // O2
  c = new C.Calidad(); cambios = [];
  an(bueno, T); an(malo, T + 5000); an(malo, T + 10000); an(malo, T + 15000);
  ok('O2_racha_larga_si_es_malo', c.rango(NX, 'lan') === 'm', c.rango(NX, 'lan'));
  // O3
  let t = T + 15000, n = 0;
  while (c.rango(NX, 'lan') === 'm' && n < 20) { t += 5000; n++; an(bueno, t); }
  ok('O3_subir_igual_que_antes', n === C.HISTERESIS.SUBIR, 'lecturas=' + n);
  // O4
  const { NetLink } = await importSrc('net/net_link.js');
  const g = NetLink.prototype.enGracia;
  ok('O4_existe', typeof g === 'function');
  if (typeof g === 'function') {
    const peers = new Map([[NX, { up: true }]]), pairs = new Set([NX]);
    const base = { peers, pairs, online: () => false };
    ok('O4_en_gracia_cuenta', g.call(Object.assign({ _downT: 1 }, base), NX) === true);
    ok('O4_sin_gracia_no', g.call(Object.assign({ _downT: null }, base), NX) === false);
    ok('O4_sin_par_no_sube', g.call(Object.assign({ _downT: 1 }, base, { pairs: new Set() }), NX) === false);
  }
  // O5 (fuente)
  const cl = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'calidad_live.js'), 'utf8');
  const st = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'ble_startup.js'), 'utf8');
  ok('O5_lan_caido_con_espera', /LAN_CAIDO_HOLD_MS/.test(cl));
  ok('O4_rutaHechos_usa_gracia', /net\.enGracia\(nx\)/.test(st));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('OSCILA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('OSCILA ' + JSON.stringify({ prueba: 'oscila', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
