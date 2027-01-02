// F-279 (diag. S24 29-12 y 30-12: videollamadas de 5 y 12 min en 180x240 a 12 por segundo con la conexión buena). Pura: call_escala.js con reloj de prueba.
// La ida y vuelta se mide cada ~5 s; un tropiezo de un segundo cada medio minuto bajaba un escalón, la espera para subir se doblaba y ya no volvía.
//  E1  con tropiezos sueltos (cada 30, 45 o 60 s) sigue en 480 o más el 90 % del rato, y acaba arriba
//  E2  una conexión que de verdad se pone mal (dos medidas seguidas) sí baja, en menos de 20 s, hasta donde haga falta; y al arreglarse vuelve a 480 en menos de 45 s
//  E3  la cola llena baja al momento;  E4  si 640 no cabe y 480 sí, no va y viene: 12 cambios o menos en 5 min, y nunca por debajo de 480 más del 10 %
//  E5  trozos perdidos una vez, no; dos veces seguidas, sí
// F-279, parte 2 (diag. S24 y Vivo 1-01, 4051: 22 min en 180x240 a 12 por segundo «el otro no puede con más», por el mismo Wi-Fi):
//  E6  quien recibe contesta con la app detrás: lo que se amontona ahí no cuenta, y no pide bajar
//  E7  pidió bajar de verdad y ya no le cuesta (25 ms por imagen, sin cola): en menos de 3 min vuelve a dejar 24 por segundo o más; no se queda abajo toda la llamada
//  E8  imágenes que el decodificador o el codificador se saltan no inflan la medida de las demás;  E9  uno que de verdad no puede no va y viene: 6 pruebas o menos en 15 min
// F-279, parte 3 (S24 y S23 1-01, 4059, 25 min por el mismo Wi-Fi: 8 min con menos detalle sin que faltara teléfono ni conexión):
//  E10  la conexión se para y lo atrasado llega junto: no se pide bajar;  E11  tras bajar de verdad, con tropiezos sueltos, vuelve arriba en unos 2 min
// Uso: node escalared.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'escalared' }, mal = [], ok = (k, v, i) => { r[k] = i === undefined ? v : i; if (!v) mal.push(k); };
  const M = await importSrc('ui/call_escala.js');
  // red(s, escalon) → { rtt, lleno: suma, pedidas: suma }; una medida cada 5 s
  const corre = (seg, red) => {
    let t = 1e9, nx = 0, rtt = 12, n = 0, lleno = 0, pedidas = 0; const t0 = t, cambios = [], puntos = [], e = M.crearEscala({ cambia: (c) => { if (c) cambios.push([(t - t0) / 1000, c.lado, c.fps]); }, avisa: () => {} });
    for (let k = 0; k < seg * 10; k++) {
      t += 100; const s = (t - t0) / 1000, a = e.activa() ? e.ahora() : { fps: 24, cuesta: 0.55, lado: 360 }; nx += a.fps / 10;
      while (nx >= 1) { nx--; e.tx.entra(t); e.tx.sale(t + 6 * a.cuesta); } // comprime de sobra
      const x = red(s, a) || {}; if (k % 50 === 0) { rtt = x.rtt || 12; n++; } lleno += x.lleno || 0; pedidas += x.pedidas || 0;
      e.tick(t, { rtt, n, lleno, pedidas, datos: false }, { cola: false, quieta: false }); puntos.push([s, e.activa() ? e.ahora().lado : 360]);
    }
    return { cambios, lado: (s) => (puntos.find((p) => p[0] >= s) || puntos[puntos.length - 1])[1], alto: (a, b) => { const l = puntos.filter((p) => p[0] > a && p[0] <= b); return Math.round(100 * l.filter((p) => p[1] >= 480).length / l.length); } };
  };
  const e1 = [30, 45, 60].map((c) => { const x = corre(300, (s) => (Math.floor(s) % c >= c - 5 ? { rtt: 350 } : null)); return [x.alto(20, 300), x.lado(299)]; });
  ok('E1_tropiezos', e1.every((x) => x[0] >= 90 && x[1] >= 480), e1);
  const x2 = corre(200, (s) => (s >= 60 && s < 120 ? { rtt: 900 } : null)), baja = (x2.cambios.find((c) => c[0] > 60 && c[1] < 640) || [999])[0] - 60, abajo = Math.min(...[75, 90, 105, 119].map(x2.lado)), sube = (x2.cambios.find((c) => c[0] > 120 && c[1] >= 480) || [999])[0] - 120;
  ok('E2_de_verdad', baja <= 20 && abajo <= 360 && sube <= 45, [Math.round(baja), abajo, Math.round(sube)]);
  const x3 = corre(80, (s) => (Math.abs(s - 60) < 0.05 ? { lleno: 1 } : null)), c3 = (x3.cambios.find((c) => c[0] > 59.9) || [999])[0] - 60; ok('E3_cola_llena', c3 <= 0.3, Math.round(c3 * 10) / 10);
  const x4 = corre(300, (s, a) => (a.lado >= 640 && Math.round(s * 10) % 10 === 0 ? { lleno: 1 } : null)); ok('E4_sin_vaiven', x4.cambios.length <= 12 && x4.alto(20, 300) >= 90, [x4.cambios.length, x4.alto(20, 300)]);
  const p = (v) => { const x = corre(80, (s) => (v.some((z) => Math.abs(s - z) < 0.05) ? { pedidas: 8 } : null)); return x.cambios.filter((c) => c[0] > 39 && c[1] < 640).length; };
  ok('E5_perdidos', p([40]) === 0 && p([40, 43]) >= 1, [p([40]), p([40, 43])]);
  // recibe: costo(s, tope) → { ms, cola, oculta, salta }; las imágenes llegan al ritmo que deja el tope
  const llega = (seg, costo) => {
    let t = 1e9, tope = 0, id = 0; const t0 = t, avisos = [], e = M.crearEscala({ cambia: () => {}, avisa: (i) => { tope = i; avisos.push([Math.round((t - t0) / 1000), i]); } });
    while (t - t0 < seg * 1000) {
      const a = M.ESCALA[Math.max(3, tope)], x = costo((t - t0) / 1000, tope, a); t += 1000 / a.fps; id++;
      e.rx.entra(t, id); if (x.salta) continue;
      e.rx.sale(t + x.ms, id); e.recibe(t + x.ms, a.lado, x.cola || 0, !!x.oculta);
    }
    return { avisos, tope };
  };
  const x6 = llega(60, (s) => (s < 9 ? { ms: 400, cola: 6, oculta: true } : { ms: 25 })); ok('E6_detras_no_cuenta', x6.avisos.length === 0, x6.avisos);
  const x7 = llega(400, (s) => (s < 9 ? { ms: 400, cola: 6 } : { ms: 25 })), v7 = x7.avisos.find((a) => a[0] > 9 && a[1] < 4);
  ok('E7_vuelve', x7.avisos[0] && x7.avisos[0][1] === 4 && !!v7 && v7[0] <= 180 && x7.tope < 4, x7.avisos);
  let k8 = 0; const x8 = llega(120, () => (++k8 % 50 === 0 ? { salta: true } : { ms: 8 })); ok('E8_saltadas_al_recibir', x8.avisos.length === 0, x8.avisos);
  const e8 = M.crearReloj(); let t8 = 1e9; for (let k = 0; k < 200; k++) { t8 += 42; e8.entra(t8, k); if (k % 40 !== 39) e8.sale(t8 + 8, k); } const c8 = e8.carga(t8 + 8, 24); ok('E8_saltadas_al_mandar', c8 > 0 && c8 < 0.3, Math.round(c8 * 100) / 100);
  const x9 = llega(900, (s, tope) => (tope >= 4 ? { ms: 40 } : { ms: 60, cola: 5 })); ok('E9_sin_vaiven', x9.avisos.filter((a) => a[1] < 4).length <= 6, x9.avisos.length);
  // Una ráfaga: la conexión se para y lo atrasado llega junto; cada imagen se abre en 10 ms, pero las últimas esperaron su turno. corre(seg, paradas: [[segundo, dura s]], lento(s) → ms por imagen)
  const rafagas = (seg, paradas, lento) => {
    let t = 1e9, tope = 0, id = 0, libre = 0; const t0 = t, avisos = [], cola = [], e = M.crearEscala({ cambia: () => {}, avisa: (i) => { tope = i; avisos.push([Math.round((t - t0) / 100) / 10, i]); } });
    let sig = t, llegan = [];
    for (; t - t0 < seg * 1000; t += 2) {
      const s = (t - t0) / 1000; if (t >= sig) { sig += 1000 / M.ESCALA[tope].fps; llegan.push(++id); }
      if (!paradas.some((p) => s >= p[0] && s < p[0] + p[1])) { llegan.forEach((i) => { e.rx.entra(t, i); cola.push(i); }); llegan = []; }
      if (cola.length && t >= libre) { if (libre && cola.enCurso) { const i = cola.shift(); cola.enCurso = false; e.rx.sale(t, i); e.recibe(t, M.ESCALA[tope].lado, cola.length, false); } if (cola.length) { cola.enCurso = true; libre = t + (lento ? lento(s, tope) : 10); } }
    }
    return { avisos, tope };
  };
  const x10 = [1, 3, 6].map((d) => rafagas(60, [[20, d]]).avisos); ok('E10_rafaga_no_baja', x10.every((a) => a.length === 0), x10);
  // pidió bajar de verdad y ya puede; cada 15 s, un tropiezo de medio segundo: en menos de 2 min por escalón ya no pide nada (S24 y S23 1-01: 6 min 22 s en 360)
  const x11 = rafagas(400, Array.from({ length: 25 }, (_, k) => [22 + k * 15, 0.5]), (s) => (s < 9 ? 55 : 10)), v11 = x11.avisos.find((a) => a[1] === 0);
  ok('E11_vuelve_con_tropiezos', x11.avisos.length > 0 && !!v11 && v11[0] <= 140, x11.avisos);
  r.mal = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; console.log('ESCALARED ' + JSON.stringify(r)); process.exit(mal.length ? 1 : 0);
})();
