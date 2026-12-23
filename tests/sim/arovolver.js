// F-87 (dueño 23-12): al abrir o volver a la app, el aro de cada contacto dice por dónde se le alcanza AHORA. La app real (dist) en dos
// teléfonos (sim_base.js); lo que se mueve es la red y la visibilidad, nunca una función interna.
//  V1  B estaba por Wi-Fi local y se fue de esa red con la app de A detrás (sin aviso: la conexión sigue «abierta»). Al volver: aro neutro al
//      momento, nunca el verde de antes, y el de internet en cuanto se sabe. V2 vuelve al mismo Wi-Fi: neutro y verde. V3 se acerca por Bluetooth: el escaneo de abrir lo
//      encuentra (azul); a la vuelta siguiente, neutro y azul.
//  V4  quien no contesta (5 h sin oírlo, sin red) se queda en gris (dueño 23-12: ya no se quita el aro) y la app deja de esperarlo a los ≤ 6 s.
//  V5  abrir y cerrar 5 veces en 30 s: un solo aviso de presencia y un solo escaneo, y B sigue viendo a A en línea; el aro no vuelve a neutro.
//  V6  al irse después de una visita corta, el «me voy» sale igual (≤ 35 s). V7 app abierta de cero: neutro en quien tenía aro, y su color.
//  V9  tras rato abierta y recién salido su aviso de cada 100 s: irse lo dice al momento, y al volver internet se confirma.
//  V8  el gris no es el color de ningún camino.
// Uso: node arovolver.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('./sim_base');
const buildDir = path.resolve(process.argv[2]);
const { sleep } = S;
(async () => {
  const r = { prueba: 'arovolver', ms: {} }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300)); };
  const m = await S.mundo(buildDir), { A, B } = await m.pareja(), waitFor = m.waitFor;
  const av = () => { const f = Array.from(A.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === 'B'); return f && f.querySelector('.ble-contact-avatar'); };
  const via = () => { const a = av(); return (a && a.getAttribute('data-aro')) || ''; };
  // Como Android: al volver, el aviso nativo llega un poco ANTES de que la página pase a visible
  const abre = async () => { A.native.emit('onAppStateChange', { isActive: true }); await sleep(30); A.setVis('visible'); };
  const oculta = () => { A.setVis('hidden'); A.native.emit('onAppStateChange', { isActive: false }); };
  // Vuelve a la app y apunta cada aro que se ve (con su ms) hasta que sale `fin` o vence el plazo
  const vuelve = async (fin, ms) => {
    const t0 = performance.now(), hist = []; await abre();
    for (;;) {
      const v = via(), t = Math.round(performance.now() - t0);
      if (!hist.length || hist[hist.length - 1][0] !== v) hist.push([v, t]);
      if (v === fin || t > ms) return { hist, vio: hist.map((x) => x[0]), t: v === fin ? t : null };
      await sleep(10);
    }
  };
  // Detrás el rato que haga falta para que cuente como otra apertura
  const detras = async (salto) => { oculta(); await sleep(400); m.reloj.saltar(salto || 45000); };

  // V1
  B.native.opts.lanSilent = true; A.native.opts.lanSilent = true;
  B.native.setWifi('casa'); setTimeout(() => { A.native.emit('onLanNet', { wifi: true }); B.native.emit('onLanNet', { wifi: true }); }, 300);
  ok('V0_wifi', (await waitFor(() => via() === 'wifi', 60000)) !== null, via());
  await waitFor(() => A.net.canReach(B.id), 20000);
  await detras(); B.native.setWifi('oficina'); await sleep(300);
  const v1 = await vuelve('internet', 5000); r.ms.internet = v1.t;
  ok('V1_neutro_y_nunca_el_viejo', v1.vio[0] === 'neutro' && v1.vio.indexOf('wifi') < 0 && v1.t !== null, v1.hist);
  // V2
  await detras(); B.native.setWifi('casa'); setTimeout(() => B.native.emit('onLanNet', { wifi: true }), 50);
  await waitFor(() => A.bi.lan.llego(B.id), 60000); await sleep(500);
  const v2 = await vuelve('wifi', 5000); r.ms.wifi = v2.t;
  ok('V2_wifi', v2.vio[0] === 'neutro' && v2.t !== null, v2.hist);
  // V3: sin Wi-Fi común, por Bluetooth
  B.native.setWifi('oficina'); m.radio.unblock(A.native, B.native); await detras();
  await abre(); ok('V3_lo_ve_cerca', (await waitFor(() => via() === 'bluetooth', 15000)) !== null, via()); // el escaneo de abrir lo encuentra
  await detras(); const v3 = await vuelve('bluetooth', 5000); r.ms.bluetooth = v3.t;
  // el aviso nativo va por delante: la foto nueva puede llegar antes que la pantalla, y entonces ya sale azul (es de ahora)
  ok('V3_bluetooth', v3.vio.every((x) => x === 'neutro' || x === 'bluetooth') && v3.t !== null, v3.hist);
  await detras(); m.radio.block(A.native, B.native); await waitFor(() => !A.bi._bleReadyFor(B.id), 40000); // se aleja con la app detrás
  const v3b = await vuelve('internet', 5000);
  ok('V3_se_alejo_sin_azul', v3b.vio[0] === 'neutro' && v3b.vio.indexOf('bluetooth') < 0 && v3b.t !== null, v3b.hist);

  // V5: abrir y cerrar 5 veces en 30 s
  await detras();
  let escaneos = 0; const pl = A.bi.nativePlugin, sc = pl.startScan; pl.startScan = function (o) { if (o && o.who === 'presencia') escaneos++; return sc.apply(this, arguments); };
  const pres = () => m.logs.filter((l) => l.indexOf('[A] ') >= 0 && l.indexOf('Aviso de presencia (') >= 0).length; // un sobre (va a varios relés)
  const p0 = pres(); const vistos = [];
  for (let i = 0; i < 5; i++) {
    await abre(); await sleep(20); vistos.push(via()); await sleep(2500);
    if (i < 4) { oculta(); await sleep(1500); }
  }
  ok('V5_un_solo_aviso', pres() - p0 === 1, { avisos: pres() - p0 });
  ok('V5_un_solo_escaneo', escaneos === 1, { escaneos });
  ok('V5_reutiliza', vistos[0] === 'neutro' && vistos.slice(1).every((x) => x === 'internet'), vistos);
  B.net.tick(); await sleep(300); const pA = B.net.peers.get(A.id);
  ok('V5_B_lo_ve_en_linea', !!(pA && pA.up && pA.presV), pA && { up: pA.up, presV: pA.presV });
  // V6
  oculta();
  const v6 = await waitFor(() => { B.net.tick(); const p = B.net.peers.get(A.id); return p && p.presV === false; }, 35000);
  ok('V6_me_voy_sale', v6 !== null && pres() - p0 === 2, { v6, avisos: pres() - p0 });
  pl.startScan = sc;
  // V9: lleva rato abierta, acaba de salir su aviso de cada 100 s, se oculta un segundo y vuelve: internet se confirma igual
  await detras(); await vuelve('internet', 5000); m.reloj.saltar(101000); const p9 = pres();
  await waitFor(() => pres() > p9, 20000); await waitFor(() => via() === 'internet', 15000); await sleep(300);
  const a9 = pres(); oculta(); await sleep(1000); ok('V9_me_voy_al_momento', pres() === a9 + 1, { avisos: pres() - a9 }); const v9 = await vuelve('internet', 5000);
  ok('V9_tras_el_latido', v9.vio[0] === 'neutro' && v9.t !== null, v9.hist);

  // V7: la app se abre de cero (Android la cerró detrás)
  await sleep(3000); A.win.close(); m.offline(A); await sleep(300); // la red tarda en estar lista
  const viejo = []; let ob = null; const arr = m.boot(A); // la lista sale durante el arranque
  const t7 = Date.now(); while (Date.now() - t7 < 25000) { try { const v = via(); if (av() && viejo[viejo.length - 1] !== v) viejo.push(v); if (v === 'neutro' && A.noNet) m.online(A); if (v === 'internet') break; } catch (e) {} await sleep(20); }
  await arr; ob = viejo.filter(Boolean);
  ok('V7_de_cero', ob[0] === 'neutro' && ob[ob.length - 1] === 'internet', viejo);

  // V4: 5 h sin oírlo y sin red
  m.offline(B); await detras(5 * 3600000);
  const l4 = m.logs.length, dejo = () => m.logs.slice(l4).some((l) => l.indexOf('[A] ') >= 0 && /\[ARO\].*sin contestar/.test(l));
  const v4 = await vuelve('nunca', 6000), soltado = dejo();
  await sleep(2000);
  ok('V4_no_contesta_queda_gris', v4.vio.join() === 'neutro' && soltado && via() === 'neutro' && !av().title, { h: v4.hist, soltado, via: via(), t: av().title });

  const css = Array.from(A.win.document.querySelectorAll('style')).map((s) => s.textContent).join('\n') + fs.readdirSync(path.join(buildDir, 'dist'), { recursive: true }).filter((f) => /\.css$/.test(f)).map((f) => fs.readFileSync(path.join(buildDir, 'dist', f), 'utf8')).join('\n');
  const col = ['neutro', 'bluetooth', 'wifi', 'internet'].map((v) => (new RegExp('\\[data-aro="?' + v + '"?\\]\\s*\\{[^}]*--aro:\\s*(#[0-9a-f]{3,8})', 'i').exec(css) || [])[1]);
  ok('V8_color_propio', col.every(Boolean) && col.slice(1).every((c) => c.toLowerCase() !== col[0].toLowerCase()), col);

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('AROVOLVER ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_arovolver.txt'), m.logs.join('\n'));
  await m.fin(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('AROVOLVER ' + JSON.stringify({ prueba: 'arovolver', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
