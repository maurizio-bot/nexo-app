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
    const peers = new Map([[NX, { up: true, lastRx: Date.now() }]]), pairs = new Set([NX]);
    const base = { peers, pairs, _oidaAun: () => false /* F-212: en la app viene de net_oida */, online: () => false };
    ok('O4_en_gracia_cuenta', g.call(Object.assign({ _downT: 1 }, base), NX) === true);
    ok('O4_sin_gracia_no', g.call(Object.assign({ _downT: null }, base), NX) === false);
    ok('O4_sin_par_no_sube', g.call(Object.assign({ _downT: 1 }, base, { pairs: new Set() }), NX) === false);
  }
  // O5 (fuente)
  const cl = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'calidad_live.js'), 'utf8');
  const st = fs.readFileSync(path.join(buildDir, 'src', 'ui', 'ble_startup.js'), 'utf8');
  ok('O5_lan_caido_con_espera', /LAN_CAIDO_HOLD_MS/.test(cl));
  ok('O4_rutaHechos_usa_gracia', /net\.enGracia\(nx\)/.test(st));
  // O6 (u2 validador 01:40, (ii) revisora 01:30): relés caídos en gracia + Bluetooth LISTO → internet no cuenta para lo nuevo (el texto
  // sale por BT, el decisor no elige NET sin relés); en gracia y SIN otro carril, internet sigue contando (lo de NET no se suelta)
  const { bleStartup } = await importSrc('ui/ble_startup.js');
  const { elegir } = await importSrc('core/ruta/elegir.js');
  const mk = (bt) => Object.assign({}, bleStartup, { lan: { canReach: () => false }, _internetCuenta: () => true, _deviceStates: new Map(),
    net: { canReach: () => false, enGracia: () => true }, _bleReadyFor: () => (bt ? 'AA:BB:CC:DD:EE:01' : null) });
  let h1 = null, h2 = null; try { h1 = mk(true)._rutaHechos(NX); h2 = mk(false)._rutaHechos(NX); } catch (e) { fallos.push('O6_error ' + e.message); }
  ok('O6_gracia_con_bt_texto_por_bt', !!h1 && !h1.net && elegir(h1, 'text').carril === 'ble' && elegir(h1, 'archivo').carril !== 'net', h1 && JSON.stringify({ net: h1.net, ble: h1.ble }));
  // btonoff 3082 (CI rev/ed1058a): en gracia y SOLO, internet no atrae lo NUEVO (h.net falso; el texto no espera la gracia sin relés)
  // pero no se suelta lo que ya iba: h.netGracia y _caminoListo('net') (acuses, recibos, reanudar) siguen; ENL- no sale en la gracia
  let cl2 = null; try { const o2 = mk(false); cl2 = o2._caminoListo(NX, 'net'); } catch (e) { fallos.push('O6_cl_error ' + e.message); }
  ok('O6_gracia_sola_no_atrae_nuevo', !!h2 && h2.net === false && elegir(h2, 'text').carril !== 'net', h2 && JSON.stringify({ net: h2.net, c: elegir(h2, 'text').carril }));
  ok('O6_gracia_sola_no_suelta_net', !!h2 && h2.netGracia === true && cl2 === true, JSON.stringify({ g: h2 && h2.netGracia, cl2 }));
  ok('O6_gracia_con_bt_sin_gracia', !!h1 && !h1.netGracia);
  ok('O6_fuente_enl_ve_gracia', /h\.netGracia \? Object\.assign/.test(st));
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('OSCILA ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('OSCILA ' + JSON.stringify({ prueba: 'oscila', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
