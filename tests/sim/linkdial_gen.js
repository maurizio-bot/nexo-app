// Genera tests/vectores/link_dial.json: los vectores comunes del RECONECTOR con la máquina del enlace (LinkCore.kt = LinkFsm + LinkDial
// ↔ tests/sim/link_core.js). Aquí se escriben los CASOS (qué eventos y a qué hora); lo esperado lo calcula el gemelo del simulador.
// OJO: lo esperado se REVISA a mano antes de subirlo (node tests/sim/linkdial_gen.js --ver): el generador solo fija lo que hace para
// que el Kotlin (LinkDialTest) y el gemelo (linkdialvec.js) no puedan separarse sin que se note.
// Uso: node tests/sim/linkdial_gen.js   (reescribe tests/vectores/link_dial.json)
'use strict';
const fs = require('fs');
const path = require('path');
const { LinkCore } = require('./link_core.js');
const { CONF } = require('./link_dial.js');

const casos = [];
function caso(nombre, my, azar, pasos) { casos.push({ nombre, my, azar, pasos }); }
const outTxt = (a) => (a.t === 'emit' ? 'emit ' + a.nx : a.t === 'lp' ? 'lp ' + a.mac + ' ' + (a.nx || '-') + ' ' + a.id : a.t === 'cut' ? 'cut ' + a.mac + ' ' + a.why : 'connect ' + a.mac + ' ' + a.nx + ' ' + (a.coded ? 1 : 0));
const azarDe = (lista) => { let i = 0; return () => lista[i++ % lista.length]; };

const YO = 'nxaaaaaaaa', B = 'nxbbbbbbbb', C = 'nxcccccccc', D = 'nxdddddddd', MAYOR = 'nxzzzzzzzz';
const MB = 'aabbccddee01', MB2 = 'aabbccddee02', MC = 'aabbccddee03', MD = 'aabbccddee04';
const F = ['state', 'ready', 'near', 'pausedUntil', 'frozenUntil', 'why', 'fails', 'want'];
const dialing = (mac, nx) => ({ mac, connected: false, subscribed: false, mtu: 0, coded: false, nx: nx || '' });
const conn = (mac, nx) => ({ mac, connected: true, subscribed: false, mtu: 0, coded: false, nx: nx || '' });
const up = (mac, nx, mtu) => ({ mac, connected: true, subscribed: true, mtu: mtu || 247, coded: false, nx: nx || '' });
const want = (nx, prio, o) => Object.assign({ nx, prio }, o || {});

caso('D1 lo normal: quiero a un contacto «por estar cerca», no se le llama hasta verlo; visto → una llamada; mientras está en el aire o enlazado no hay otra; verificado = listo', YO, [0.5], [
  [['setWants', 'app', [want(B, 1)], 1000, 0], { [B]: F }],
  [['tick', 5000], {}],
  [['seen', B, MB, -60, false, 6000], { [B]: F }],
  [['tick', 6100], {}],
  [['sync', [dialing(MB, B)], [], 6200], { [B]: F }],
  [['seen', B, MB, -60, false, 6300], {}],
  [['sync', [up(MB, B)], [], 6500], {}],
  [['lpAck', MB, '00000001', 'ok', true, 6600], { [B]: F }],
  [['setWants', 'app', [want(B, 3)], 7000, 0], { [B]: ['want', 'state'] }],
  [['tick', 60000], {}],
]);
caso('D2 la llamada que no arranca (no sale en las tablas en 2 s) y la que no conecta en T_CONNECT (12 s): fallo de conexión, corte, espera sorteada (Full Jitter) y otro intento al acabar', YO, [0.5], [
  [['seen', B, MB, -60, false, 1000], {}],
  [['setWants', 'app', [want(B, 3)], 1000, 0], {}],
  [['tick', 2999], {}],
  [['tick', 3000], { [B]: F }],
  [['seen', B, MB, -60, false, 3900], {}],
  [['tick', 4000], { [B]: F }],
  [['sync', [dialing(MB, B)], [], 4100], {}],
  [['tick', 16099], {}],
  [['tick', 16100], { [B]: F }],
  [['sync', [], [], 16200], { [B]: F }],
  [['seen', B, MB, -60, false, 17000], {}],
  [['tick', 18099], {}],
  [['tick', 18100], { [B]: F }],
]);
// el proceso del otro congelado: la radio acepta la conexión y nadie contesta la suscripción
(function () {
  const pasos = [
    [['seen', B, MB, -60, false, 1000], {}],
    [['setWants', 'app', [want(B, 3)], 1000, 0], {}],
    [['sync', [up(MB, B)], [], 1300], {}],
    [['lpAck', MB, '00000001', 'ok', true, 1400], { [B]: F }],
    // se congela: dos preguntas sin respuesta → medio muerto (1)
    [['tick', 16400], {}], [['tick', 22400], {}], [['tick', 28400], { [B]: F }],
    [['sync', [], [], 28500], { [B]: F }],
  ];
  let t = 28500;
  // cada reintento: llama, conecta, y a los 6 s sin puesta en marcha se corta (cuenta como medio muerto)
  for (let i = 0; i < 2; i++) {
    pasos.push([['seen', B, MB, -60, false, t + 100], {}]);
    t += 30000;
    pasos.push([['seen', B, MB, -60, false, t - 10], {}]);
    pasos.push([['tick', t], { [B]: F }]);
    pasos.push([['sync', [dialing(MB, B)], [], t + 100], {}]);
    pasos.push([['sync', [conn(MB, B)], [], t + 300], {}]);
    pasos.push([['tick', t + 6299], {}]);
    pasos.push([['tick', t + 6300], { [B]: F }]);
    pasos.push([['sync', [], [], t + 6400], { [B]: F }]);
    t += 6400;
  }
  // congelado (2 min): aunque se le vea y se le quiera, ni una llamada
  for (let k = 1; k <= 5; k++) { pasos.push([['setWants', 'app', [want(B, 3)], t + k * 20000 - 10, 0], {}]); pasos.push([['seen', B, MB, -60, false, t + k * 20000], {}]); pasos.push([['tick', t + k * 20000 + 10], k === 3 ? { [B]: F } : {}]); }
  pasos.push([['setWants', 'app', [want(B, 3)], t + 110000, 0], {}]);
  pasos.push([['seen', B, MB, -60, false, t + 119000], {}]);
  pasos.push([['tick', t + 119899], { [B]: F }]);
  pasos.push([['tick', t + 119900], { [B]: F }]);
  caso('D3 (S3/S12) el proceso del otro congelado: medio muerto, dos reintentos que conectan y nadie termina (T_SETUP) = tercer medio muerto en 10 min → CONGELADO ~2 min (dueño 28-11: pausas de 2 a 10 min) sin una sola llamada; al salir, un intento', YO, [0.5], pasos);
})();
caso('D4 (S4) congelado y la app dice que se le oyó por otro camino (alive): sale del congelado; la espera sorteada del último fallo sigue valiendo; un sello repetido no cuenta dos veces', YO, [0.5], [
  [['seen', B, MB, -60, false, 1000], {}],
  [['setWants', 'app', [want(B, 3)], 1000, 0], {}],
  [['sync', [dialing(MB, B)], [], 1100], {}], [['sync', [conn(MB, B)], [], 1200], {}], [['tick', 7200], {}], [['sync', [], [], 7300], {}],
  [['tick', 9000], {}],
  [['sync', [dialing(MB, B)], [], 9100], {}], [['sync', [conn(MB, B)], [], 9200], {}], [['tick', 15200], {}], [['sync', [], [], 15300], {}],
  [['tick', 20000], {}],
  [['sync', [dialing(MB, B)], [], 20100], {}], [['sync', [conn(MB, B)], [], 20200], {}], [['tick', 26200], { [B]: F }], [['sync', [], [], 26300], { [B]: F }],
  [['seen', B, MB, -60, false, 60000], {}],
  [['setWants', 'app', [want(B, 3, { alive: 61000 })], 61000, 0], { [B]: F }],
  [['setWants', 'app', [want(B, 3, { alive: 61000 })], 62000, 0], {}],
  [['sync', [dialing(MB, B)], [], 61100], {}],
]);
caso('D5 (S21) «a mano» (Agregar, abrir el chat) con el contacto congelado: un intento ya, saltándose la congelación UNA vez; el mismo sello no vale otro', YO, [0.5], [
  [['seen', B, MB, -60, false, 1000], {}],
  [['setWants', 'app', [want(B, 1)], 1000, 0], {}],
  [['sync', [dialing(MB, B)], [], 1100], {}], [['sync', [conn(MB, B)], [], 1200], {}], [['tick', 7200], {}], [['sync', [], [], 7300], {}],
  [['seen', B, MB, -60, false, 9990], {}], [['tick', 10000], {}],
  [['sync', [dialing(MB, B)], [], 10100], {}], [['sync', [conn(MB, B)], [], 10200], {}], [['tick', 16200], {}], [['sync', [], [], 16300], {}],
  [['seen', B, MB, -60, false, 19990], {}], [['tick', 20000], {}],
  [['sync', [dialing(MB, B)], [], 20100], {}], [['sync', [conn(MB, B)], [], 20200], {}], [['tick', 26200], {}], [['sync', [], [], 26300], { [B]: F }],
  [['seen', B, MB, -60, false, 30000], {}],
  [['setWants', 'app', [want(B, 2, { manual: 30500 })], 30500, 0], { [B]: F }],
  [['sync', [dialing(MB, B)], [], 30600], {}], [['sync', [conn(MB, B)], [], 30700], {}], [['tick', 36700], {}], [['sync', [], [], 36800], { [B]: F }],
  [['setWants', 'app', [want(B, 2, { manual: 30500 })], 37000, 0], {}],
  [['setWants', 'app', [want(B, 2, { manual: 38000 })], 38000, 0], {}],
]);
caso('D6 (S7) no llamarse a la vez: soy el NEXO ID mayor → espero la llamada del menor (sin prisa: 3 × (3 s + azar); con el chat abierto: 3 s + azar) y si no entra llamo yo; si entra, no llamo', MAYOR, [0.5], [
  [['setWants', 'app', [want(B, 1), want(C, 2), want(D, 1)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 1000], {}],
  [['seen', D, MD, -60, false, 1000], {}],
  [['seen', C, MC, -60, false, 2000], {}],
  [['tick', 5499], {}],
  [['tick', 5500], {}],
  [['sync', [dialing(MC, C)], [], 5600], {}],
  [['sync', [up(MC, C)], [up(MD, D)], 6000], {}],
  [['lpAck', MC, '00000001', 'ok', true, 6100], {}],
  [['lpAck', MD, '00000002', 'ok', true, 6100], {}],
  [['tick', 11499], {}],
  [['tick', 11500], {}],
]);
caso('D7 (S7/S14/S15) un enlace por contacto: con dos direcciones se queda el que abrió el NEXO ID menor en cuanto está listo (mientras no lo esté no se corta ninguno); si los dos los abrí yo, me quedo el listo', YO, [0.5], [
  [['setWants', 'app', [want(B, 1), want(C, 1)], 1000, 0], {}],
  [['sync', [], [up(MB2, B)], 1100], {}],
  [['lpAck', MB2, '00000001', 'ok', true, 1200], { [B]: ['state', 'link'] }],
  [['sync', [conn(MB, B)], [up(MB2, B)], 1300], {}],
  [['sync', [up(MB, B)], [up(MB2, B)], 1400], {}],
  [['lpAck', MB, '00000002', 'ok', true, 1500], { [B]: ['state', 'link'] }],
  [['sync', [up(MB, B)], [], 1600], { [B]: ['state', 'link', 'fails'] }],
  [['sync', [up(MB, B), up(MC, C), up(MD, '')], [], 2000], {}],
  [['lpAck', MC, '00000003', 'ok', true, 2100], {}],
  [['identified', MD, C, 3000], {}],
]);
caso('D7c (30-11, resumeciego) sin clave de pareja no se corta por repetido: mi enlace quedó listo «sinclave» y él me llama por otra dirección → se dejan los dos; al llegar las claves se vuelve a preguntar y, probado, se queda uno', YO, [0.5], [
  [['setWants', 'app', [want(B, 3)], 1000, 0], {}],
  [['sync', [up(MB, B)], [], 1100], {}],
  [['lpAck', MB, '00000001', 'sinclave', true, 1200], { [B]: ['state', 'link'] }],
  [['sync', [up(MB, B)], [up(MB2, B)], 1300], {}],
  [['lpAck', MB2, '00000002', 'sinclave', true, 1400], { [B]: ['state', 'link', 'links'] }],
  [['tick', 5000], { [B]: ['state', 'link', 'links'] }],
  [['keys', 6000], {}],
  [['lpAck', MB, '00000003', 'ok', true, 6100], { [B]: ['state', 'link', 'links'] }],
  [['sync', [up(MB, B)], [], 6200], { [B]: ['state', 'link', 'links'] }],
]);
caso('F-189 (dueño 25-12: 22 min con dos) abrí yo las dos y mi NEXO ID es el mayor; Android repite cada una como «del otro» (el eco): pasado el plazo del eco se pregunta por la que se queda y, solo cuando contesta, se corta la otra', MAYOR, [0.5], [
  [['setWants', 'app', [want(B, 3)], 1000, 0], {}],
  [['sync', [up(MB, B)], [conn(MB, B)], 1100], {}],
  [['lpAck', MB, '00000001', 'ok', true, 1200], {}],
  [['sync', [up(MB, B), up(MB2, B)], [conn(MB, B), conn(MB2, B)], 1300], {}],
  [['lpAck', MB2, '00000002', 'ok', true, 1400], {}],
  [['heard', 'c', MB, 11200], {}],
  [['heard', 'c', MB2, 11250], {}],
  [['tick', 11300], { [B]: ['state', 'links'] }],
  [['lpAck', MB2, '00000003', 'ok', true, 11350], { [B]: ['state', 'link', 'links'] }],
  [['sync', [up(MB2, B)], [conn(MB2, B)], 11400], { [B]: ['state', 'link', 'links'] }],
]);
caso('D7b (S15) una conexión de paso que resulta ser de un contacto ya enlazado por otra dirección (que abrió ÉL): la app la suelta por su dirección y se corta esa, no el enlace bueno', MAYOR, [0.5], [
  [['setWants', 'app', [want(B, 1), want('a:' + MB2, 0)], 1000, 0], {}],
  [['sync', [], [up(MB, B)], 1100], {}],
  [['lpAck', MB, '00000001', 'ok', true, 1200], {}],
  [['sync', [up(MB2, '')], [up(MB, B)], 1500], {}],
  [['identified', MB2, B, 2000], { [B]: ['state', 'link'] }],
  [['drop', 'a:' + MB2, 'era un contacto ya enlazado', 2010], { [B]: ['state', 'link'] }],
  [['setWants', 'app', [want(B, 1)], 2020, 0], {}],
  [['sync', [], [up(MB, B)], 2100], { [B]: ['state', 'link', 'fails', 'pausedUntil'] }],
]);
caso('D7e (F-248) la conexión de paso que resultó ser de un contacto ya enlazado se corta por repetida y NO se vuelve a llamar mientras ese enlace siga (antes: ~10 llamadas por segundo mientras la app la pidiera); caído ese enlace, sí', MAYOR, [0.5], [
  [['setWants', 'app', [want(B, 1), want('a:' + MB2, 0)], 1000, 0], {}],
  [['sync', [], [up(MB, B)], 1100], {}],
  [['lpAck', MB, '00000001', 'ok', true, 1200], {}],
  [['sync', [up(MB2, '')], [up(MB, B)], 1500], {}],
  [['identified', MB2, B, 2000], { [B]: ['state', 'link'] }],
  [['sync', [], [up(MB, B)], 2100], { [B]: ['state', 'link', 'fails'] }],
  [['tick', 2200], {}],
  [['setWants', 'app', [want(B, 1), want('a:' + MB2, 0)], 3000, 0], {}],
  [['tick', 9000], { [B]: ['state', 'link'] }],
  [['sync', [], [], 90000], { [B]: ['state'] }],
  [['tick', 95000], {}],
]);
caso('D7d (diag. S24 04-12 19:13, esperas eternas) una conexión de paso que resultó ser el ÚNICO enlace de un contacto: si la app la suelta «de paso» (su repaso de transitorias, al volver) NO se corta: ya es SU enlace y lo llevan las reglas de siempre', MAYOR, [0.5], [
  [['setWants', 'app', [want('a:' + MB2, 0)], 1000, 0], {}],
  [['sync', [up(MB2, '')], [], 1500], {}],
  [['identified', MB2, B, 2000], { [B]: ['state', 'link'] }],
  [['lpAck', MB2, '00000001', 'ok', true, 2100], { [B]: ['state', 'link'] }],
  [['drop', 'a:' + MB2, 'transitoria sin uso', 62000], { [B]: ['state', 'link'] }],
  [['setWants', 'app', [want(B, 1)], 62010, 0], {}],
  [['sync', [up(MB2, B)], [], 62100], { [B]: ['state', 'link', 'fails'] }],
]);
(function () {
  const macs = ['bb0000000001', 'bb0000000002', 'bb0000000003', 'bb0000000004', 'bb0000000005', 'bb0000000006'];
  const nxs = ['nxc0000001', 'nxc0000002', 'nxc0000003', 'nxc0000004', 'nxc0000005', 'nxc0000006'];
  const todos = nxs.map((n) => want(n, 1));
  const pasos = [[['setWants', 'app', todos.concat([want(B, 1)]), 1000, 0], {}]];
  // cuatro contactos «por estar cerca» ya enlazados (los abrió el otro) y verificados
  pasos.push([['sync', [], macs.slice(0, 4).map((m, i) => up(m, nxs[i])), 1100], {}]);
  for (let i = 0; i < 4; i++) pasos.push([['lpAck', macs[i], '0000000' + (i + 1), 'ok', false, 1200 + i], {}]);
  // el quinto «por estar cerca» no entra (a demanda)
  pasos.push([['seen', nxs[4], macs[4], -60, false, 2000], { [nxs[4]]: ['state', 'want'] }]);
  pasos.push([['setWants', 'app', todos.concat([want(B, 1)]), 30000, 0], {}]);
  // con mensajes esperando sí entra
  pasos.push([['seen', nxs[4], macs[4], -60, false, 30500], {}]);
  pasos.push([['setWants', 'app', todos.slice(0, 4).concat([want(nxs[4], 3), want(nxs[5], 1), want(B, 1)]), 31000, 0], {}]);
  pasos.push([['sync', [up(macs[4], nxs[4])], macs.slice(0, 4).map((m, i) => up(m, nxs[i])), 31500], {}]);
  pasos.push([['lpAck', macs[4], '00000005', 'ok', false, 31600], {}]);
  pasos.push([['sync', [up(macs[4], nxs[4])], macs.slice(0, 4).map((m, i) => up(m, nxs[i])).concat([up(macs[5], nxs[5])]), 32000], {}]);
  pasos.push([['lpAck', macs[5], '00000006', 'ok', false, 32100], {}]);
  // lleno (6): llega B con mensajes esperando → desaloja al contacto que lleva más tiempo callado (no a los recién abiertos)
  pasos.push([['heard', 's', macs[0], 60000], {}]);
  pasos.push([['seen', B, MB, -60, false, 60000], {}]);
  pasos.push([['setWants', 'app', todos.slice(0, 4).concat([want(nxs[4], 3), want(nxs[5], 1), want(B, 3)]), 61000, 0], {}]);
  // y el repaso suelta a los «por estar cerca» de sobra que llevan > 2 min callados
  pasos.push([['sync', [up(macs[4], nxs[4]), up(MB, B)], [macs[0], macs[2], macs[3], macs[5]].map((m) => up(m, nxs[macs.indexOf(m)])), 61500], {}]);
  pasos.push([['lpAck', MB, '00000007', 'ok', false, 61600], {}]);
  pasos.push([['setWants', 'app', todos.concat([want(B, 1)]), 62000, 0], {}]);
  pasos.push([['setWants', 'app', todos.concat([want(B, 1)]), 200000, 0], {}]);
  pasos.push([['sync', [up(macs[4], nxs[4]), up(MB, B)], [macs[0], macs[5]].map((m) => up(m, nxs[macs.indexOf(m)])), 200100], {}]);
  pasos.push([['setWants', 'app', todos.concat([want(B, 1)]), 206100, 0], {}]);
  caso('D8 (S10) el tope: 4 contactos «por estar cerca» y el quinto queda a demanda; con mensajes esperando entra; con los 6 llenos, quien tiene prisa desaloja al más callado; pasada la urgencia el repaso suelta los de sobra', YO, [0.5], pasos);
})();
caso('D9 paso libre: un intento sin prisa que lleva > 1,5 s en el aire cede ante un contacto con mensajes esperando (no es un fallo) y no se repite sin prisa en 20 s', YO, [0.5], [
  [['setWants', 'app', [want(B, 1), want(C, 1)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 1000], {}],
  [['sync', [dialing(MB, B)], [], 1100], {}],
  [['seen', C, MC, -60, false, 1200], {}],
  [['setWants', 'app', [want(B, 1), want(C, 3)], 1500, 0], {}],
  [['tick', 2600], { [B]: F }],
  [['sync', [], [], 2700], {}],
  [['sync', [dialing(MC, C)], [], 2800], {}],
  [['sync', [up(MC, C)], [], 3000], {}],
  [['lpAck', MC, '00000001', 'ok', true, 3100], {}],
  [['seen', B, MB, -60, false, 22000], {}],
  [['tick', 22599], {}],
  [['tick', 22600], { [B]: F }],
]);
caso('D10 soltar (cámara, de paso sin uso): se cortan sus enlaces, no es un fallo y no se le llama en 20 s; luego sí', YO, [0.5], [
  [['setWants', 'app', [want(B, 1), want('a:' + MC, 0)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 1000], {}],
  [['sync', [up(MB, B)], [], 1300], {}],
  [['lpAck', MB, '00000001', 'ok', true, 1400], {}],
  [['sync', [up(MB, B), dialing(MC, '')], [], 1600], {}],
  [['drop', B, 'camara', 5000], { [B]: F }],
  [['drop', 'a:' + MC, 'sin uso', 5000], {}],
  [['setWants', 'app', [want(B, 1)], 5050, 0], {}],
  [['sync', [], [], 5100], { [B]: F }],
  [['seen', B, MB, -60, false, 24000], {}],
  [['tick', 24999], {}],
  [['tick', 25000], { [B]: F }],
]);
(function () {
  const pasos = [[['setWants', 'app', [want(B, 3)], 1000, 0], {}]];
  let t = 1000;
  for (let i = 0; i < 4; i++) {
    pasos.push([['seen', B, MB, -60, false, t], {}]);
    pasos.push([['sync', [dialing(MB, B)], [], t + 100], {}]);
    pasos.push([['sync', [conn(MB, B)], [], t + 200], {}]);
    pasos.push([['sync', [], [], t + 400], i === 3 ? { [B]: F } : {}]); // el plugin lo cierra al no ver el servicio (services(false) no llega por sync: se apunta «a_medias»)
    t += 20000;
  }
  caso('D11 fallos seguidos al conectar (el enlace se cae a medias): la espera crece con cada uno (Full Jitter, tope 60 s con prisa) y el contacto queda EN_PAUSA entre intentos', YO, [0.5], pasos);
})();
(function () {
  const pasos = [[['setWants', 'app', [want(B, 1)], 1000, 0], {}]];
  let t = 1000;
  for (let i = 0; i < 4; i++) {
    pasos.push([['seen', B, MB, -60, false, t], {}]);
    pasos.push([['sync', [dialing(MB, B)], [], t + 100], {}]);
    pasos.push([['sync', [conn(MB, B)], [], t + 200], {}]);
    pasos.push([['services', MB, false, t + 300], {}]);
    pasos.push([['sync', [], [], t + 400], i >= 2 ? { [B]: F } : {}]);
    t += 40000;
  }
  pasos.push([['seen', B, MB, -60, false, 150000], { [B]: F }]);
  pasos.push([['tick', 151399], {}]);
  pasos.push([['seen', B, MB, -60, false, 151400], { [B]: F }]);
  caso('D17 (S17) el otro tiene la app cerrada sin servidor (sin servicio): al 4.º seguido, pausa de 30 s que se dobla (B16), y así se ve en la foto', YO, [0.5], pasos);
})();
(function () {
  // F-81 (diag. 3695 del dueño: «no_service» ×26, reaparece el bucle de la 3033): su servicio no se ve cuando llamo YO, pero ÉL me llama y ese
  // enlace aguanta. Un enlace que abrió él no prueba que su servicio se vea: a los 2 min se olvidaba la racha y volvían los 4 intentos seguidos
  const pasos = [[['setWants', 'app', [want(B, 1)], 1000, 0], {}]];
  let t = 1000;
  const intento = (campos) => {
    pasos.push([['seen', B, MB, -60, false, t], {}]);
    pasos.push([['sync', [dialing(MB, B)], [], t + 100], {}]);
    pasos.push([['sync', [conn(MB, B)], [], t + 200], {}]);
    pasos.push([['services', MB, false, t + 300], {}]);
    pasos.push([['sync', [], [], t + 400], campos]);
  };
  for (let i = 0; i < 4; i++) { intento(i === 3 ? { [B]: F } : {}); t += 40000; }
  // me llama él: verificado y estable más de 2 min
  pasos.push([['sync', [], [up(MB, B)], 125000], {}]);
  pasos.push([['lpAck', MB, '00000001', 'ok', true, 125100], { [B]: F }]);
  pasos.push([['heard', 's', MB, 240000], {}]);
  pasos.push([['tick', 245200], { [B]: F }]);
  pasos.push([['sync', [], [], 246000], { [B]: F }]);
  // se corta: se le vuelve a llamar UNA vez y, si sigue sin servicio, la pausa sigue donde iba (60 s), no otros 4 intentos
  t = 260000; intento({ [B]: F });
  pasos.push([['seen', B, MB, -60, false, 300000], {}]);
  pasos.push([['seen', B, MB, -60, false, 320300], {}]);
  pasos.push([['seen', B, MB, -60, false, 320500], { [B]: F }]);
  caso('D17b (F-81) sin servicio al llamar yo, y un enlace estable que abrió ÉL en medio: la racha no se borra; al caer, un intento y la pausa sigue creciendo', YO, [0.5], pasos);
})();
caso('D18 (S6) solo se llama a quien está CERCA: visto hace más de 2 min no se le intenta por mucho que se le quiera; en cuanto se le vuelve a ver, sí', YO, [0.5], [
  [['seen', B, MB, -60, false, 1000], {}],
  [['setWants', 'app', [want(B, 3)], 130000, 0], { [B]: ['near', 'state'] }],
  [['tick', 140000], {}],
  [['seen', B, MB, -60, false, 150000], { [B]: ['near'] }],
]);
(function () {
  // cinco intentos que no conectan (se fue): la espera sorteada crece hasta ~29 s; se le ve otra vez con esa espera a medias
  const pasos = [[['setWants', 'app', [want(B, 1)], 1000, 0], {}], [['seen', B, MB, -60, false, 1000], {}]];
  let t = 1000;
  for (const espera of [1800, 3600, 7200, 14400, 28800]) {
    pasos.push([['sync', [dialing(MB, B)], [], t + 100], {}]);
    pasos.push([['sync', [], [], t + 300], {}]);
    if (espera < 28800) { pasos.push([['tick', t + 300 + espera - 1], {}]); pasos.push([['tick', t + 300 + espera], {}]); t = t + 300 + espera; }
  }
  pasos.push([['tick', t + 5000], { [B]: F }]);
  pasos.push([['seen', B, MB, -60, false, t + 12000], { [B]: F }]);
  pasos.push([['sync', [dialing(MB, B)], [], t + 12100], {}]);
  pasos.push([['sync', [], [], t + 12300], { [B]: F }]);
  pasos.push([['seen', B, MB, -60, false, t + 13000], {}]);
  caso('D19 (S6) se fue y volvió: los intentos mientras no está fallan (conexión) y la espera sorteada crece; al verle otra vez tras > 20 s sin verle se le llama YA, sin esperar lo que quedaba; si vuelve a fallar, un anuncio seguido no adelanta otro intento', YO, [0.9], pasos);
})();
caso('D12 los deseos de la app caducan a los 10 min sin renovarse (app congelada); los de la bandeja nativa siguen', YO, [0.5], [
  [['setWants', 'app', [want(B, 1)], 1000, 0], {}],
  [['setWants', 'tray', [want(C, 3)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 700000], { [B]: ['want'], [C]: ['want'] }],
  [['seen', C, MC, -60, false, 700100], {}],
  [['sync', [dialing(MC, C)], [], 700200], {}],
  [['setWants', 'tray', [], 700300, 0], { [C]: ['want'] }],
]);
caso('D13 Bluetooth apagado y encendido: nada de llamadas apagado; al encender la memoria vuelve a cero (el problema podía ser nuestra radio) y se llama en cuanto se le ve', YO, [0.9], [
  [['setWants', 'app', [want(B, 3)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 1000], {}],
  [['sync', [dialing(MB, B)], [], 1100], {}],
  [['sync', [], [], 1300], { [B]: F }],
  [['btOff', 2000], { [B]: F }],
  [['seen', B, MB, -60, false, 2100], {}],
  [['tick', 2500], {}],
  [['btOn', 3000], { [B]: F }],
  [['seen', B, MB, -60, false, 3100], {}],
]);
caso('D14 (S24) caída de un enlace que llevaba tiempo listo: no es un fallo, pero el primer reintento sale con un azar de hasta 2 s; un enlace que verificó y cae antes de 1 min («vida corta») es un fallo más (la espera crece) pero NO congela: es radio o distancia, no un proceso que no contesta', YO, [0.5], [
  [['setWants', 'app', [want(B, 1)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 1000], {}],
  [['sync', [up(MB, B)], [], 1300], {}],
  [['lpAck', MB, '00000001', 'ok', true, 1400], {}],
  [['seen', B, MB, -60, false, 99000], {}],
  [['sync', [], [], 100000], { [B]: F }],
  [['tick', 100999], {}],
  [['tick', 101000], {}],
  [['sync', [up(MB, B)], [], 101300], {}],
  [['lpAck', MB, '00000002', 'ok', true, 101400], {}],
  [['sync', [], [], 110000], { [B]: F }],
  [['seen', B, MB, -60, false, 111000], {}],
  [['tick', 112000], {}],
  [['sync', [up(MB, B)], [], 112300], {}],
  [['lpAck', MB, '00000003', 'ok', true, 112400], {}],
  [['sync', [], [], 120000], { [B]: F }],
  [['seen', B, MB, -60, false, 121000], {}],
  [['tick', 124000], {}],
  [['sync', [up(MB, B)], [], 124300], {}],
  [['lpAck', MB, '00000004', 'ok', true, 124400], {}],
  [['sync', [], [], 130000], { [B]: F }],
]);
caso('D15 listo y estable 2 min: se olvidan los fallos (no antes); una identidad que falla se apunta y a esa dirección, que sigue enlazada sin dueño, no se la vuelve a llamar', YO, [0.5], [
  [['setWants', 'app', [want(B, 1)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 1000], {}],
  [['sync', [dialing(MB, B)], [], 1100], {}],
  [['sync', [], [], 1300], { [B]: F }],
  [['seen', B, MB, -60, false, 2000], {}],
  [['tick', 3000], {}],
  [['sync', [up(MB, B)], [], 3100], {}],
  [['lpAck', MB, '00000001', 'ok', true, 3200], { [B]: F }],
  [['tick', 123199], { [B]: ['fails'] }],
  [['tick', 123200], { [B]: ['fails'] }],
  [['lpAck', MB, '00000002', 'mala', false, 123300], { [B]: F, ['a:' + MB]: ['state'] }],
  [['seen', B, MB, -60, false, 124000], { [B]: F }],
  [['setWants', 'app', [want(B, 3)], 125000, 0], {}],
  [['setWants', 'app', [want(B, 3)], 140000, 0], {}],
]);
caso('D16 conexiones de paso (a:<dirección>, prioridad PASO): se llama a la dirección pedida aunque no se haya «visto»; una llamada cada vez: la del contacto sale cuando la de paso ya está en las tablas', YO, [0.5], [
  [['setWants', 'app', [want('a:' + MC, 0), want(B, 3)], 1000, 0], {}],
  [['seen', B, MB, -60, false, 1100], {}],
  [['sync', [up(MC, '')], [], 1300], {}],
  [['tick', 1700], { ['a:' + MC]: ['state', 'want'] }],
  [['sync', [up(MC, ''), up(MB, B)], [], 3200], {}],
]);

// ───────────── S24 3909 (26-12): la espera de las conexiones de paso la lleva el nativo, por equipo ─────────────
const P1 = 'a:' + MC, P2 = 'a:' + MD, FP = ['state', 'pausedUntil', 'why', 'fails', 'want'];
const falla = (mac, at) => [[['sync', [dialing(mac, '')], [], at + 50], {}], [['sync', [], [], at + 10050], { ['a:' + mac]: FP }]];
caso('P1 de paso, la app se congela detrás con algo esperando: 1.er fallo → 1 min, 2.º → 2 min, 3.º → 4 min (no la espera sorteada); al volver, lo que lleva algo sigue con su espera', YO, [0.1], [
  [['setWants', 'app', [want(P1, 0, { why: 'paso', carga: true, eq: 'Rabc' })], 1000, 0], {}],
  [['visible', false, 1010], {}],
  ...falla(MC, 1000),
  [['tick', 71049], {}], [['tick', 71050], {}],
  ...falla(MC, 71050),
  [['tick', 201099], {}], [['tick', 201100], {}],
  ...falla(MC, 201100),
  [['tick', 451149], {}], [['visible', true, 451149], {}], [['tick', 451150], {}],
]);
caso('P2 de paso, app detrás y nada esperando: no se le llama, ni al volver por lo pedido antes; con la lista nueva, sí', YO, [0.1], [
  [['visible', false, 900], {}],
  [['setWants', 'app', [want(P1, 0, { why: 'paso', eq: 'Rabc' })], 1000, 0], { [P1]: FP }],
  [['tick', 60000], {}],
  [['visible', true, 70000], {}],
  [['tick', 70010], {}],
  [['setWants', 'app', [want(P1, 0, { why: 'paso', eq: 'Rabc' })], 70500, 0], {}],
]);
caso('P3 de paso, el mismo código con otra dirección sigue en su espera; «Agregar» a la vista no espera ni la alarga; otro código, tampoco espera', YO, [0.1], [
  [['setWants', 'app', [want(P1, 0, { why: 'paso', carga: true, eq: 'Rabc' })], 1000, 0], {}],
  ...falla(MC, 1000),
  [['setWants', 'app', [want(P2, 0, { why: 'paso', carga: true, eq: 'RABC' })], 12000, 0], { [P2]: FP }],
  [['setWants', 'app', [want(P2, 0, { why: 'agregar', carga: true, eq: 'Rabc' })], 13000, 0], { [P2]: FP }],
  ...falla(MD, 13000),
  [['setWants', 'app', [want(P2, 0, { why: 'paso', carga: true, eq: 'Rabc' })], 24000, 0], { [P2]: FP }],
  [['setWants', 'app', [want('a:' + MB, 0, { why: 'paso', eq: 'Rotro' })], 25000, 0], {}],
]);
const cae4 = (t) => [[['sync', [up(MC, '')], [], t + 300], {}], [['tick', t + 700], {}], [['sync', [], [], t + 5000], { [P1]: FP }]];
caso('P4 de paso, el que quedó listo y cae se vuelve a llamar a los 3 s, y también si esa vuelta no conecta (F-160: acababa de prestar internet); la siguiente, 1 min. Al 4.º corte corto en 10 min, espera creciente. Si vivió más de 1 min, se olvida', YO, [0.1], [
  [['setWants', 'app', [want(P1, 0, { why: 'paso', carga: true, eq: 'Rabc' })], 1000, 0], {}],
  ...cae4(1000), [['tick', 9000], {}],
  ...falla(MC, 9000), [['tick', 22050], {}],
  ...falla(MC, 22050), [['tick', 92100], {}],
  ...cae4(92100), [['tick', 100100], {}],
  ...cae4(100100), [['tick', 108300], {}],
  ...cae4(108300), [['tick', 233300], {}],
  [['sync', [up(MC, '')], [], 233400], {}], [['tick', 233800], {}],
  [['sync', [], [], 300000], { [P1]: FP }],
  [['tick', 302000], {}],
]);

// ───────────── se calcula lo esperado ─────────────
// Lectura en frío (F119, 26-12)
const pasoW = (p, o) => ['setWants', 'app', [want(p, 0, Object.assign({ why: 'paso', carga: true, eq: 'Rabc' }, o))]];
const llamaYFalla = (mac, at) => [[['tick', at], {}], ...falla(mac, at)];
caso('P5 de paso: volver a la app deja la espera en 1 min desde el último fallo sin borrar la cuenta; se oye de nuevo (sello en alive): igual, una vez por sello; conectar borra la cuenta', YO, [0.1], [
  [[...pasoW(P1), 1000, 0], {}], [['visible', false, 1010], {}],
  ...falla(MC, 1000), ...llamaYFalla(MC, 71050), ...llamaYFalla(MC, 201100),
  [['visible', true, 220000], { [P1]: FP }],   ...llamaYFalla(MC, 271150), [[...pasoW(P1, { alive: 300000 }), 300000, 0], { [P1]: FP }], [['tick', 341200], {}],
  ...falla(MC, 341200), [[...pasoW(P1, { alive: 300000 }), 400000, 0], { [P1]: FP }], [['tick', 420000], {}],
  [['sync', [up(MC, '')], [], 420100], {}], [['tick', 420500], {}],
  [['drop', P1, 'sin_uso', 440000], {}], [['sync', [], [], 440100], {}],
  [[...pasoW(P1), 1100000, 0], {}], ...falla(MC, 1100000), [['tick', 1170050], {}],
]);
caso('P6 de paso: al encender el Bluetooth se prueba ya y, con la app parada (nadie repite quién es quién), los fallos se siguen contando', YO, [0.1], [
  [['visible', false, 900], {}], [[...pasoW(P1), 1000, 0], {}],
  ...falla(MC, 1000), [['btOn', 20000], {}], [['tick', 20010], {}],
  ...falla(MC, 20010), [['tick', 90060], {}],
  ...falla(MC, 90060),
]);
caso('P7 de paso: quien acaba de contestar por otra dirección no hereda la espera de la de antes al saberse que es el mismo; un «Agregar» que falla no cuenta aunque antes se fuera de paso con él', YO, [0.1], [
  [[...pasoW(P1, { eq: B }), 1000, 0], {}], ...falla(MC, 1000), ...llamaYFalla(MC, 71050), ...llamaYFalla(MC, 201100),
  [[...pasoW(P2, { eq: 'Rnuevo' }), 212000, 0], {}], [['sync', [up(MD, '')], [], 212300], {}], [['tick', 212700], {}],
  [[...pasoW(P2, { eq: B }), 213000, 0], {}],
  [['drop', P2, 'sin_uso', 214000], {}], [['sync', [], [], 214100], {}],
  [[...pasoW(P2, { eq: B }), 240000, 0], { [P2]: FP }],
  [['sync', [up(MD, '')], [], 240300], {}], [['tick', 240700], {}], [['drop', P2, 'sin_uso', 241000], {}], [['sync', [], [], 241100], {}],
  [[...pasoW(P2, { why: 'agregar', eq: B }), 900000, 0], {}], ...falla(MD, 900000), [[...pasoW(P2, { eq: B }), 912000, 0], { [P2]: FP }],
]);

const ver = process.argv.includes('--ver');
const outCasos = casos.map((c) => {
  const f = new LinkCore(c.my, 0, azarDe(c.azar));
  if (ver) console.log('\n== ' + c.nombre);
  const pasos = c.pasos.map(([ev, campos]) => {
    const [name, ...args] = ev;
    const res = f[name](...args) || [];
    const now = name === 'setWants' ? args[2] : name === 'drop' ? args[2] : args[args.length - 1];
    const p = { ev, out: res.map(outTxt), wake: f.nextWake() };
    const snap = {};
    for (const nx of Object.keys(campos || {})) { const s = f.snap(nx, now); snap[nx] = {}; for (const k of campos[nx]) snap[nx][k] = s[k]; }
    if (Object.keys(snap).length) p.snap = snap;
    if (ver) console.log('  ' + (name + ' ' + args.map((a) => (typeof a === 'object' ? JSON.stringify(a).replace(/"/g, '').slice(0, 70) : a)).join(' ')).slice(0, 110).padEnd(112) + '→ ' + JSON.stringify(p.out) + ' w=' + p.wake + (p.snap ? ' ' + JSON.stringify(p.snap).replace(/"/g, '') : ''));
    return p;
  });
  return { nombre: c.nombre, my: c.my, azar: c.azar, pasos };
});
const cab = 'Fase 2 de Bluetooth, paso 3: vectores comunes del reconector con la máquina del enlace. Los corren LinkDialTest.kt (LinkCore.kt = LinkFsm + LinkDial) y tests/sim/linkdialvec.js (tests/sim/link_core.js). Cada paso: ev = [evento, argumentos…], out = lo que sale, en orden («emit <contacto>», «lp <dirección> <contacto o -> <id>», «cut <dirección> <motivo>», «connect <dirección> <contacto> <coded 0|1>»), wake = cuándo quiere que la despierten (0 = nunca), snap = campos de la foto del contacto tras el paso. azar = la lista de números (0–1) que se le da como azar, en bucle. Generado con tests/sim/linkdial_gen.js; no editar a mano.';
const campos = Object.keys(new LinkCore(YO, 0, () => 0).snap(B, 0));
let txt = '{\n "_": ' + JSON.stringify(cab) + ',\n "conf": ' + JSON.stringify(CONF) + ',\n "campos": ' + JSON.stringify(campos) + ',\n "casos": [\n';
txt += outCasos.map((c) => '  {\n   "nombre": ' + JSON.stringify(c.nombre) + ',\n   "my": ' + JSON.stringify(c.my) + ',\n   "azar": ' + JSON.stringify(c.azar) + ',\n   "pasos": [\n' + c.pasos.map((p) => '    ' + JSON.stringify(p)).join(',\n') + '\n   ]\n  }').join(',\n');
txt += '\n ]\n}\n';
fs.writeFileSync(path.join(__dirname, '../vectores/link_dial.json'), txt);
console.log('link_dial.json: ' + outCasos.length + ' casos, ' + outCasos.reduce((n, c) => n + c.pasos.length, 0) + ' pasos');
