// Genera tests/vectores/link_fsm.json (los vectores comunes de la máquina del enlace: LinkFsm.kt ↔ tests/sim/link_fsm.js).
// Aquí se escriben los CASOS (qué eventos, a qué hora y qué campos de la foto se miran); lo esperado lo calcula el gemelo del simulador.
// OJO: lo esperado se REVISA a mano antes de subirlo (git diff del .json): el generador no demuestra que la máquina haga lo debido,
// solo fija lo que hace para que el Kotlin (LinkFsmTest) y el gemelo (linkvec.js) no puedan separarse sin que se note.
// Uso: node tests/sim/linkvec_gen.js   (reescribe tests/vectores/link_fsm.json)
'use strict';
const fs = require('fs');
const path = require('path');
const { LinkFsm, CONF, dialTxt, actTxt } = require('./link_fsm.js');

const casos = [];
// paso = [evento, { contacto: [campos de la foto] }, hora de la foto (si no es el último argumento)]
function caso(nombre, my, pasos) { casos.push({ nombre, my, pasos }); }

const A1 = 'AA:BB:CC:DD:EE:01', B = 'nxbbbbbbbb', C = 'nxcccccccc', D = 'nxdddddddd';
const cli = (mac, nx, mtu, o) => Object.assign({ mac, connected: true, subscribed: true, mtu: mtu || 247, coded: false, nx: nx || '' }, o || {});

// ───────────── paso 1 (con la verificación del paso 2 donde toca) ─────────────
caso('cliente: visto, llamar, conectar, MTU, suscripción = VERIFICANDO y sale la pregunta; con la respuesta, listo; cae y sigue cerca 60 s', 'nxaaaaaaaa', [
  [['seen', B, A1, -60, false, 1000], { [B]: ['state', 'near', 'ready', 'link', 'mac', 'rssi', 'links'] }],
  [['dial', A1, B, false, 2000], { [B]: ['state', 'link', 'role', 'ready', 'mtu'] }],
  [['connected', 'c', A1, 2500], { [B]: ['state', 'ready'] }],
  [['services', A1, true, 2700], {}],
  [['mtu', 'c', A1, 247, 2900], { [B]: ['state', 'mtu'] }],
  [['subscribed', 'c', A1, true, 3000], { [B]: ['state', 'ready', 'link', 'mtu', 'readySince', 'links', 'all'] }],
  [['subscribed', 'c', A1, true, 3500], { [B]: ['state'] }],
  [['lpTarget', A1, '00000001'], {}],
  [['lpTarget', A1, '0000000f'], {}],
  [['lpAck', A1, '00000001', 'ok', true, 3580], { [B]: ['state', 'ready', 'link', 'mtu', 'mtuExplicit', 'readySince', 'links', 'awake', 'awakeAt', 'rttMs', 'all'] }],
  [['lpAck', A1, '00000001', 'ok', true, 3600], { [B]: ['readySince'] }],
  [['heard', 'c', 'aabbccddee01', 4000], { [B]: ['heardAt'] }],
  [['dropped', 'c', A1, 130000], { [B]: ['state', 'ready', 'near', 'links', 'mtu', 'lostWhy'] }],
  [['clock', 189999], { [B]: ['near'] }],
  [['clock', 190000], { [B]: ['state', 'near', 'seenAt'] }],
]);
caso('servidor: entra un anónimo sin negociar MTU (23 dicho en claro) y espera T_ANON antes de darse por listo; se identifica (otra prueba), llega el MTU tarde, apaga la suscripción', 'nxaaaaaaaa', [
  [['connected', 's', '11:22:33:44:55:66', 1000], { 'a:112233445566': ['state', 'link', 'role'] }],
  [['subscribed', 's', '11:22:33:44:55:66', true, 1500], { 'a:112233445566': ['state', 'ready', 'mtu'] }],
  [['tick', 1899], { 'a:112233445566': ['state'] }],
  [['tick', 1900], { 'a:112233445566': ['state', 'ready', 'mtu', 'mtuExplicit', 'readySince'] }],
  [['identified', '11:22:33:44:55:66', 'NXCCCCCCCC', 2000], { [C]: ['state', 'link', 'mtu', 'links'], 'a:112233445566': ['state', 'links'] }],
  [['identified', '112233445566', C, 2050], {}],
  [['lpAck', '112233445566', '00000001', 'sinclave', false, 2060], { [C]: ['state', 'mtu', 'mtuExplicit', 'readySince', 'awake'] }],
  [['mtu', 's', '11:22:33:44:55:66', 185, 2100], { [C]: ['mtu', 'mtuExplicit'] }],
  [['mtu', 's', '11:22:33:44:55:66', 5, 2200], { [C]: ['mtu'] }],
  [['subscribed', 's', '11:22:33:44:55:66', false, 3000], { [C]: ['state', 'ready', 'mtu'] }],
]);
// S4 (seguridad 3341, condición 5 del CONFIRMADO): «probado» (5.º campo de `all`) depende SOLO de un lpa «ok» con el id de la pregunta hecha
// por ESA dirección: una respuesta con el id de la pregunta de OTRA dirección, o repetida, no prueba nada
caso('S4: lpa con el id de la pregunta de otra dirección o repetido no prueba esa dirección; el suyo sí', 'nxaaaaaaaa', [
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 1000], {}],
  [['connected', 'c', 'AA:AA:AA:AA:AA:01', 1100], {}],
  [['mtu', 'c', 'AA:AA:AA:AA:AA:01', 247, 1200], {}],
  [['subscribed', 'c', 'AA:AA:AA:AA:AA:01', true, 1300], { [B]: ['all'] }],
  [['connected', 's', 'BB:BB:BB:BB:BB:02', 1400], {}],
  [['mtu', 's', 'BB:BB:BB:BB:BB:02', 247, 1500], {}],
  [['subscribed', 's', 'BB:BB:BB:BB:BB:02', true, 1600], {}],
  [['lpIn', 's', 'BB:BB:BB:BB:BB:02', B, false, 1650], { [B]: ['all'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:02', '00000001', 'ok', true, 1700], { [B]: ['all'] }],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', true, 1750], { [B]: ['all'] }],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', true, 1800], { [B]: ['all'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:02', '00000001', 'ok', true, 1850], { [B]: ['all'] }],
]);
caso('dos enlaces listos del mismo contacto con el mismo MTU: manda aquel cuyo cliente es el NEXO ID menor (yo soy el menor: el mío)', 'nxaaaaaaaa', [
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 1000], {}],
  [['connected', 'c', 'AA:AA:AA:AA:AA:01', 1100], {}],
  [['mtu', 'c', 'AA:AA:AA:AA:AA:01', 247, 1200], {}],
  [['subscribed', 'c', 'AA:AA:AA:AA:AA:01', true, 1300], {}],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', true, 1350], {}],
  [['connected', 's', 'BB:BB:BB:BB:BB:02', 1400], {}],
  [['mtu', 's', 'BB:BB:BB:BB:BB:02', 247, 1500], {}],
  [['subscribed', 's', 'BB:BB:BB:BB:BB:02', true, 1600], {}],
  [['lpIn', 's', 'BB:BB:BB:BB:BB:02', B, true, 1650], { [B]: ['state', 'link', 'links', 'all'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:02', '00000002', 'ok', true, 1700], { [B]: ['state', 'link', 'links', 'all'] }],
  [['mtu', 's', 'BB:BB:BB:BB:BB:02', 517, 1800], { [B]: ['link', 'mtu'] }],
  [['dropped', 's', 'BB:BB:BB:BB:BB:02', 1900], { [B]: ['state', 'link', 'mtu', 'links'] }],
]);
caso('S8 (traspaso 30-11): llega un enlace repetido del contacto mientras el viejo está listo y CALLADO: se pregunta YA al viejo (3 s, no 15) y a la primera pregunta sin respuesta se corta; se queda el nuevo', 'nxaaaaaaaa', [
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 1000], {}],
  [['connected', 'c', 'AA:AA:AA:AA:AA:01', 1100], {}],
  [['mtu', 'c', 'AA:AA:AA:AA:AA:01', 247, 1200], {}],
  [['subscribed', 'c', 'AA:AA:AA:AA:AA:01', true, 1300], {}],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', true, 1350], {}],
  [['connected', 's', 'BB:BB:BB:BB:BB:02', 1400], {}],
  [['mtu', 's', 'BB:BB:BB:BB:BB:02', 247, 1500], {}],
  [['subscribed', 's', 'BB:BB:BB:BB:BB:02', true, 1600], {}],
  [['lpIn', 's', 'BB:BB:BB:BB:BB:02', B, true, 1650], {}],
  [['lpAck', 'BB:BB:BB:BB:BB:02', '00000002', 'ok', true, 1700], { [B]: ['state', 'links'] }],
  [['tick', 4400], {}],
  [['tick', 4800], {}],
  [['heard', 's', 'BB:BB:BB:BB:BB:02', 5000], {}],
  [['tick', 10400], { [B]: ['state', 'link', 'links', 'lostWhy', 'lostAt'] }],
]);
caso('vaivén c283↔c95d (APROBACIONES 13-12 10:38): con el viejo listo (517) y CALLADO llega un 2.º del contacto SIN probar y con MTU 23: S8 no aplica (no se pregunta a los 3 s); si el 2.º prueba pero con MTU 23 (peor), tampoco; con 517 probado, S8 sí', 'nxaaaaaaaa', [
  [['seen', B, 'AA:AA:AA:AA:AA:01', -55, false, 900], {}],
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 1000], {}],
  [['connected', 'c', 'AA:AA:AA:AA:AA:01', 1100], {}],
  [['mtu', 'c', 'AA:AA:AA:AA:AA:01', 517, 1200], {}],
  [['subscribed', 'c', 'AA:AA:AA:AA:AA:01', true, 1300], {}],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', false, 1350], { [B]: ['state', 'link', 'mtu'] }],
  [['seen', B, 'BB:BB:BB:BB:BB:02', -58, false, 1390], {}],
  [['connected', 's', 'BB:BB:BB:BB:BB:02', 1400], {}],
  [['mtu', 's', 'BB:BB:BB:BB:BB:02', 23, 1500], {}],
  [['subscribed', 's', 'BB:BB:BB:BB:BB:02', true, 1600], {}],
  [['identified', 'BB:BB:BB:BB:BB:02', B, 1650], { [B]: ['state', 'link', 'mtu', 'links'] }],
  [['tick', 4400], { [B]: ['state', 'link'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:02', '00000002', 'ok', false, 4500], { [B]: ['state', 'link', 'mtu', 'links'] }],
  [['tick', 8000], { [B]: ['state', 'link', 'mtu'] }],
  [['mtu', 's', 'BB:BB:BB:BB:BB:02', 517, 8100], {}],
  [['tick', 8200], { [B]: ['state', 'link', 'links'] }],
]);
caso('lo mismo siendo yo el NEXO ID mayor: manda el enlace que abrió el otro', 'nxzzzzzzzz', [
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 1000], {}],
  [['connected', 'c', 'AA:AA:AA:AA:AA:01', 1100], {}],
  [['mtu', 'c', 'AA:AA:AA:AA:AA:01', 247, 1200], {}],
  [['subscribed', 'c', 'AA:AA:AA:AA:AA:01', true, 1300], {}],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', true, 1350], {}],
  [['connected', 's', 'BB:BB:BB:BB:BB:02', 1400], {}],
  [['mtu', 's', 'BB:BB:BB:BB:BB:02', 247, 1500], {}],
  [['subscribed', 's', 'BB:BB:BB:BB:BB:02', true, 1600], {}],
  [['identified', 'BB:BB:BB:BB:BB:02', B, 1700], { [B]: ['state', 'link', 'role', 'links'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:02', '00000002', 'ok', true, 1750], { [B]: ['state', 'link', 'role', 'links'] }],
]);
caso('los dos papeles de UNA dirección: el eco de mi propia llamada en el servidor (sin suscripción) nunca es «listo»; la pregunta es de la dirección', 'nxaaaaaaaa', [
  [['dial', 'CC:CC:CC:CC:CC:03', D, true, 1000], { [D]: ['coded'] }],
  [['connected', 'c', 'CC:CC:CC:CC:CC:03', 1100], {}],
  [['connected', 's', 'CC:CC:CC:CC:CC:03', 1150], { [D]: ['state', 'links', 'all'] }],
  [['subscribed', 'c', 'CC:CC:CC:CC:CC:03', true, 1300], { [D]: ['state', 'link', 'all'] }],
  [['lpAck', 'CC:CC:CC:CC:CC:03', '00000001', 'ok', false, 1340], { [D]: ['state', 'link', 'mtu', 'mtuExplicit', 'all'] }],
  [['subscribed', 's', 'CC:CC:CC:CC:CC:03', true, 2000], { [D]: ['state', 'link', 'all'] }],
  [['lpAck', 'CC:CC:CC:CC:CC:03', '00000002', 'ok', false, 2030], { [D]: ['state', 'link', 'all'] }],
  [['dropped', 'c', 'CC:CC:CC:CC:CC:03', 5000], { [D]: ['state', 'ready', 'link', 'links'] }],
  [['dropped', 's', 'CC:CC:CC:CC:CC:03', 5100], { [D]: ['state', 'near'] }],
  [['dropped', 's', 'CC:CC:CC:CC:CC:03', 5200], {}],
]);
caso('Bluetooth apagado: todo a «sin enlace», nadie cerca, ninguna pregunta en vuelo y no se apunta ninguna llamada hasta que vuelve', 'nxaaaaaaaa', [
  [['seen', B, 'AA:AA:AA:AA:AA:01', -70, false, 900], {}],
  [['dial', 'AA:AA:AA:AA:AA:01', '', false, 1000], {}],
  [['connected', 'c', 'AA:AA:AA:AA:AA:01', 1100], {}],
  [['subscribed', 'c', 'AA:AA:AA:AA:AA:01', true, 1200], {}],
  [['connected', 's', 'EE:EE:EE:EE:EE:05', 1300], {}],
  [['btOff', 2000], { [B]: ['state', 'near', 'links'] }],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', true, 2050], { [B]: ['state'] }],
  [['tick', 30000], {}],
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 2100], {}],
  [['connected', 's', 'EE:EE:EE:EE:EE:05', 2200], {}],
  [['btOn', 3000], {}],
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 3100], { [B]: ['state'] }],
]);
caso('una llamada que falla no deja al contacto «cerca»; un anónimo que se va se olvida con el reloj', 'nxaaaaaaaa', [
  [['dial', 'AA:AA:AA:AA:AA:01', B, false, 1000], {}],
  [['dropped', 'c', 'AA:AA:AA:AA:AA:01', 13000], { [B]: ['state', 'near'] }],
  [['connected', 's', 'FF:FF:FF:FF:FF:06', 14000], {}],
  [['dropped', 's', 'FF:FF:FF:FF:FF:06', 15000], { 'a:ffffffffff06': ['near'] }],
  [['clock', 80000], { 'a:ffffffffff06': ['near', 'links'] }],
  [['mtu', 's', 'FF:FF:FF:FF:FF:06', 247, 81000], {}],
  [['subscribed', 's', 'FF:FF:FF:FF:FF:06', true, 81000], {}],
]);
caso('la clave es UNA: la dirección con dos puntos, en mayúsculas o ya normalizada es el mismo enlace (el fallo del paso 0)', 'nxaaaaaaaa', [
  [['dial', 'aa:bb:cc:dd:ee:07', 'NxBbBbBbBb', false, 1000], {}],
  [['connected', 'c', 'AABBCCDDEE07', 1100], {}],
  [['mtu', 'c', 'AA:BB:CC:DD:EE:07', 100, 1200], {}],
  [['subscribed', 'c', 'aabbccddee07', true, 1300], { [B]: ['state', 'link', 'mac', 'links'] }],
  [['lpAck', 'AA-BB-CC-DD-EE-07', '00000001', 'ok', true, 1350], { [B]: ['state', 'link', 'mac', 'mtu', 'links'] }],
]);
caso('sync: las tablas del plugin de una vez (llamando, conectado, MTU, suscrito = sale la pregunta, reconexión invisible, lo que no viene cayó)', 'nxaaaaaaaa', [
  [['sync', [cli('AA:AA:AA:AA:AA:01', B, 0, { connected: false, subscribed: false, coded: true })], [], 1000], { [B]: ['state', 'coded', 'link'] }],
  [['sync', [cli('AA:AA:AA:AA:AA:01', '', 0, { connected: false, subscribed: false, coded: true })], [], 1500], {}],
  [['sync', [cli('AA:AA:AA:AA:AA:01', '', 0, { subscribed: false, coded: true })], [cli('BB:BB:BB:BB:BB:02', '', 0, { subscribed: false })], 2000], { [B]: ['state'], 'a:bbbbbbbbbb02': ['state'] }],
  [['sync', [cli('AA:AA:AA:AA:AA:01', '', 247, { coded: true })], [cli('BB:BB:BB:BB:BB:02', '', 0)], 3000], { [B]: ['state', 'mtu'], 'a:bbbbbbbbbb02': ['state', 'mtu'] }],
  [['lpAck', 'AA:AA:AA:AA:AA:01', '00000001', 'ok', true, 3100], { [B]: ['state', 'mtu', 'readySince'] }],
  [['tick', 3400], { 'a:bbbbbbbbbb02': ['state', 'mtu', 'mtuExplicit', 'readySince'] }],
  [['sync', [cli('AA:AA:AA:AA:AA:01', '', 247, { coded: true })], [cli('BB:BB:BB:BB:BB:02', '', 0)], 3500], { [B]: ['readySince'] }],
  [['sync', [cli('AA:AA:AA:AA:AA:01', '', 0, { subscribed: false, coded: true })], [cli('BB:BB:BB:BB:BB:02', '', 185)], 4000], { [B]: ['state', 'ready', 'mtu'], 'a:bbbbbbbbbb02': ['mtu', 'mtuExplicit'] }],
  [['sync', [cli('AA:AA:AA:AA:AA:01', '', 0, { connected: false, subscribed: false })], [], 5000], { [B]: ['state', 'near', 'coded'], 'a:bbbbbbbbbb02': ['state', 'near', 'links'] }],
  [['sync', [], [], 6000], { [B]: ['state', 'links'] }],
  [['setMy', 'nxzzzzzzzz', 6100], {}],
]);

// ───────────── paso 2: prueba de vida y «listo» verificado ─────────────
const M2 = 'AA:AA:AA:AA:AA:02', m2 = 'aaaaaaaaaa02';
// un enlace de cliente con B ya verificado a los 1100 ms (la pregunta es la 00000001)
const listo = (aw) => [
  [['sync', [cli(M2, B)], [], 1000], { [B]: ['state'] }],
  [['lpAck', M2, '00000001', 'ok', aw !== false, 1100], { [B]: ['state', 'awake', 'rttMs'] }],
];
// S2: la app del otro dormida 30 min: su nativo contesta con aw:0 cada vez que el enlace lleva 15 s callado. Ni un corte.
(function () {
  const pasos = listo(true), F = ['state', 'ready', 'awake', 'lostWhy'];
  let t = 1100, n = 1;   // t = última vez que se le oyó
  for (let i = 0; i < 120; i++) {
    n++;
    const id = n.toString(16).padStart(8, '0');
    pasos.push([['tick', t + 14999], {}]);
    pasos.push([['tick', t + 15000], i === 0 || i === 119 ? { [B]: F } : {}]);
    t += 15060;
    pasos.push([['lpAck', M2, id, 'ok', false, t], i === 0 || i === 119 ? { [B]: F.concat(['awakeAt', 'rttMs', 'readySince']) } : {}]);
  }
  caso('S2: la app del otro dormida 30 min (su nativo contesta aw:0): listo todo el rato, una pregunta cada 15 s callados, ni un corte', 'nxaaaaaaaa', pasos);
})();
caso('S3/S20: el otro se congela (lo que cuenta es OÍR, haya o no transferencia): callado 15 s → pregunta; 6 s → otra; 6 s → medio muerto: corte de los dos papeles y aviso con motivo (27 s)', 'nxaaaaaaaa', listo().concat([
  [['heard', 'c', M2, 5000], {}],
  [['heard', 'c', M2, 12000], {}],
  [['tick', 16100], {}],
  [['tick', 26999], {}],
  [['tick', 27000], { [B]: ['state'] }],
  [['tick', 32999], {}],
  [['tick', 33000], { [B]: ['state'] }],
  [['tick', 38999], { [B]: ['state', 'ready'] }],
  [['tick', 39000], { [B]: ['state', 'ready', 'link', 'links', 'near', 'lostWhy', 'lostAt', 'all'] }],
  [['lpAck', M2, '00000003', 'ok', true, 39100], { [B]: ['state'] }],
  [['tick', 43000], { [B]: ['state'] }],
  [['sync', [], [], 43500], { [B]: ['state', 'near', 'lostWhy'] }],
  [['sync', [cli(M2, B)], [], 60000], { [B]: ['state', 'lostWhy'] }],
  [['lpAck', M2, '00000004', 'ok', true, 60050], { [B]: ['state', 'ready', 'lostWhy', 'lostAt'] }],
]));
caso('medio muerto solo con DOS preguntas seguidas sin oír nada entre medias: si se oye algo, la cuenta vuelve a cero', 'nxaaaaaaaa', listo().concat([
  [['tick', 16100], {}],
  [['tick', 22100], {}],
  [['heard', 'c', M2, 25000], {}],
  [['tick', 28100], { [B]: ['state', 'ready'] }],
  [['tick', 40000], {}],
  [['tick', 46000], {}],
  [['lpAck', M2, '00000005', 'ok', true, 46500], { [B]: ['state', 'rttMs'] }],
  [['tick', 61500], {}],
  [['tick', 67500], {}],
  [['tick', 73500], { [B]: ['state', 'lostWhy'] }],
]));
caso('S11: servidor zombi (el enlace lo abrió el otro): se detecta igual por la pregunta, sin depender de ser cliente', 'nxaaaaaaaa', [
  [['sync', [], [cli('BB:BB:BB:BB:BB:09', '', 185)], 1000], { 'a:bbbbbbbbbb09': ['state'] }],
  [['lpIn', 's', 'BB:BB:BB:BB:BB:09', B, true, 1200], { [B]: ['state', 'link'], 'a:bbbbbbbbbb09': ['state', 'links'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:09', '00000001', 'ok', true, 1300], { [B]: ['state', 'link', 'role', 'mtu'] }],
  [['tick', 16300], {}],
  [['tick', 22300], {}],
  [['tick', 28300], { [B]: ['state', 'lostWhy', 'near'] }],
]);
caso('S23: reloj que salta (3340). Con una pregunta en vuelo el proceso se congela 1 h: al volver ese plazo no cuenta y se pregunta otra vez; ni un corte', 'nxaaaaaaaa', listo().concat([
  [['tick', 16100], {}],
  [['tick', 3616100], { [B]: ['state', 'ready'] }],
  [['lpAck', M2, '00000003', 'ok', true, 3616180], { [B]: ['state', 'ready', 'rttMs', 'lostWhy'] }],
  [['tick', 3631180], {}],
  [['tick', 3637180], {}],
  [['tick', 3653181], { [B]: ['state', 'ready'] }],
  [['tick', 3659181], { [B]: ['state', 'ready'] }],
  [['tick', 3665181], { [B]: ['state', 'lostWhy'] }],
]));
caso('S14 y build vieja: un enlace que NO llega a verificarse. Sin oír nada en 6 s: se corta («sin_respuesta», p. ej. la copia LE Coded); si se le oye otra cosa pero no contesta la pregunta, se sigue preguntando sin cortar', 'nxaaaaaaaa', [
  [['sync', [cli('C0:DE:AA:AA:AA:03', B, 0, { coded: true })], [], 1000], { [B]: ['state', 'coded', 'ready'] }],
  [['tick', 6999], { [B]: ['state'] }],
  [['tick', 7000], { [B]: ['state', 'ready', 'lostWhy', 'near'] }],
  [['sync', [], [], 7100], {}],
  [['sync', [cli('AA:AA:AA:AA:AA:03', B)], [], 8000], { [B]: ['state'] }],
  [['heard', 'c', 'AA:AA:AA:AA:AA:03', 9000], {}],
  [['tick', 14000], { [B]: ['state'] }],
  [['heard', 'c', 'AA:AA:AA:AA:AA:03', 15000], {}],
  [['tick', 20000], { [B]: ['state'] }],
  [['tick', 26000], { [B]: ['state', 'lostWhy'] }],
]);
caso('identidad: la respuesta no prueba ser del contacto (firma mala o ausente habiendo clave). El enlace deja de ser SUYO (anónimo, listo: sirve para rehacer las claves) y NO se corta; esa identidad no se vuelve a creer en 30 s salvo prueba firmada o claves nuevas', 'nxaaaaaaaa', [
  [['sync', [cli(M2, B)], [], 1000], { [B]: ['state'] }],
  [['lpAck', M2, '00000001', 'mala', true, 1100], { [B]: ['state', 'links', 'lostWhy', 'lostAt', 'awake'], ['a:' + m2]: ['state', 'ready', 'idFail', 'link', 'readySince', 'awake'] }],
  [['identified', M2, B, 1200], { [B]: ['state'], ['a:' + m2]: ['state', 'idFail'] }],
  [['sync', [cli(M2, B)], [], 1300], { ['a:' + m2]: ['state'] }],
  [['seen', B, M2, -50, false, 15000], { [B]: ['state', 'near'], ['a:' + m2]: ['state'] }],
  [['tick', 16100], {}],
  [['lpAck', M2, '00000002', 'ok', false, 16150], { ['a:' + m2]: ['state', 'idFail'] }],
  [['identified', M2, B, 31100], { [B]: ['state'], ['a:' + m2]: ['state', 'links', 'idFail'] }],
  [['lpAck', M2, '00000003', 'mala', false, 31200], { [B]: ['state'], ['a:' + m2]: ['state', 'idFail'] }],
  [['keys', 32000], { [B]: ['state'], ['a:' + m2]: ['state', 'links'] }],
  [['lpAck', M2, '00000004', 'mala', false, 32100], { ['a:' + m2]: ['state', 'idFail'] }],
  [['lpIn', 'c', M2, B, true, 33000], { [B]: ['state'], ['a:' + m2]: ['links', 'idFail'] }],
  [['lpAck', M2, '00000005', 'ok', true, 33080], { [B]: ['state', 'ready', 'awake'] }],
]);
caso('diag. 04-12 13:07 (esperas eternas, punto 5): un SEGUNDO enlace del contacto (MTU 23, al agregar) que no prueba ser suyo mientras el primero ya lo probó: sobra y se corta AL MOMENTO (motivo identidad); el bueno sigue listo', 'nxaaaaaaaa', listo().concat([
  [['sync', [cli(M2, B), cli('AA:AA:AA:AA:AA:07', B, 23)], [], 2000], { [B]: ['state', 'ready', 'links'] }],
  [['lpAck', 'AA:AA:AA:AA:AA:07', '00000002', 'mala', true, 2100], { [B]: ['state', 'ready', 'links', 'mtu'], 'a:aaaaaaaaaa07': ['state', 'links'] }],
  [['sync', [cli(M2, B)], [], 2200], { [B]: ['state', 'ready', 'links'] }],
]));
caso('anónimo («Agregar», de paso): listo tras T_ANON; callado se le pregunta sin decir quién soy; si antes de T_ANON se sabe quién es, pasa directo a verificarse (nunca se avisa un «anónimo listo» que al instante deja de serlo)', 'nxaaaaaaaa', [
  [['sync', [cli('DD:DD:DD:DD:DD:04', '')], [cli('EE:EE:EE:EE:EE:05', '', 0)], 1000], { 'a:dddddddddd04': ['state', 'ready'], 'a:eeeeeeeeee05': ['state'] }],
  [['lpIn', 's', 'EE:EE:EE:EE:EE:05', C, true, 1150], { [C]: ['state', 'link'], 'a:eeeeeeeeee05': ['state', 'links'] }],
  [['tick', 1400], { 'a:dddddddddd04': ['state', 'ready', 'readySince', 'mtu'], [C]: ['state'] }],
  [['lpAck', 'EE:EE:EE:EE:EE:05', '00000001', 'ok', true, 1450], { [C]: ['state', 'ready', 'mtu', 'mtuExplicit'] }],
  [['heard', 'c', 'DD:DD:DD:DD:DD:04', 2000], {}],
  [['tick', 16999], {}],
  [['tick', 17000], {}],
  [['lpAck', 'DD:DD:DD:DD:DD:04', '00000003', 'ok', false, 17040], { 'a:dddddddddd04': ['state', 'awake', 'rttMs'] }],
  [['identified', 'DD:DD:DD:DD:DD:04', D, 18000], { [D]: ['state', 'ready'], 'a:dddddddddd04': ['state', 'links'] }],
  [['lpAck', 'DD:DD:DD:DD:DD:04', '00000004', 'sinclave', true, 18050], { [D]: ['state', 'ready', 'readySince'] }],
]);
caso('sin clave de pareja todavía: basta la ida y vuelta; al llegar las claves se pregunta otra vez (ya firmado) SIN dejar de estar listo; si entonces no lo prueba, deja de ser suyo', 'nxaaaaaaaa', [
  [['sync', [cli(M2, B)], [cli('BB:BB:BB:BB:BB:06', C, 185)], 1000], {}],
  [['lpAck', M2, '00000001', 'sinclave', true, 1080], { [B]: ['state', 'awake'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:06', '00000002', 'sinclave', false, 1090], { [C]: ['state'] }],
  [['keys', 5000], { [B]: ['state', 'ready'], [C]: ['state', 'ready'] }],
  [['lpAck', M2, '00000003', 'ok', true, 5060], { [B]: ['state', 'readySince'] }],
  [['lpAck', 'BB:BB:BB:BB:BB:06', '00000004', 'mala', false, 5070], { [C]: ['state', 'lostWhy'], 'a:bbbbbbbbbb06': ['state', 'idFail'] }],
  [['keys', 6000], { [B]: ['state'] }],
]);
caso('un corte que no llega (el enlace sigue en las tablas del plugin): a los 5 s se vuelve a comprobar desde cero; y una dirección con sus dos papeles se corta y se verifica entera', 'nxaaaaaaaa', [
  [['sync', [cli(M2, B)], [cli(M2, '', 247)], 1000], { [B]: ['state', 'links', 'all'] }],
  [['lpAck', M2, '00000001', 'ok', true, 1050], { [B]: ['state', 'link', 'all'] }],
  [['tick', 16050], {}],
  [['tick', 22050], {}],
  [['tick', 28050], { [B]: ['state', 'links', 'lostWhy'] }],
  [['sync', [cli(M2, B)], [cli(M2, '', 247)], 28200], { [B]: ['state', 'links'] }],
  [['tick', 33049], { [B]: ['state'] }],
  [['tick', 33050], { [B]: ['state', 'links', 'all'] }],
  [['lpAck', M2, '00000004', 'ok', true, 33100], { [B]: ['state', 'ready', 'all'] }],
  [['tick', 48100], {}],
  [['tick', 54100], {}],
  [['tick', 60100], { [B]: ['state'] }],
  [['sync', [cli(M2, B, 0, { connected: false, subscribed: false })], [], 60300], { [B]: ['state', 'link'] }],
  [['sync', [cli(M2, B)], [], 62000], { [B]: ['state'] }],
]);

caso('«despierta» al día: la PREGUNTA firmada del otro también lo dice (se enteran los dos en cada ida y vuelta) y, si el enlace nunca se calla (el nativo del otro confirma lo que le mando con su app dormida), se pregunta igual cuando el dato tiene más de 60 s', 'nxaaaaaaaa', listo(true).concat([
  [['lpIn', 'c', M2, B, false, 9000], { [B]: ['state', 'awake', 'awakeAt', 'readySince'] }],
  [['lpIn', 'c', M2, B, false, 24000], { [B]: ['awake', 'awakeAt'] }],
  [['lpIn', 'c', M2, B, true, 39000], { [B]: ['state', 'awake', 'awakeAt'] }],
  [['heard', 'c', M2, 50000], {}],
  [['heard', 'c', M2, 62000], {}],
  [['heard', 'c', M2, 74000], {}],
  [['heard', 'c', M2, 86000], {}],
  [['heard', 'c', M2, 98000], {}],
  [['tick', 98999], {}],
  [['tick', 99000], { [B]: ['state', 'awake'] }],
  [['heard', 'c', M2, 99500], {}],
  [['tick', 105000], { [B]: ['state', 'ready'] }],
  [['heard', 'c', M2, 110000], {}],
  [['tick', 120000], {}],
  [['heard', 'c', M2, 122000], {}],
  [['heard', 'c', M2, 134000], {}],
  [['heard', 'c', M2, 146000], {}],
  [['heard', 'c', M2, 158000], {}],
  [['tick', 158999], {}],
  [['tick', 159000], {}],
  [['lpAck', M2, '00000003', 'ok', false, 159040], { [B]: ['state', 'awake', 'awakeAt'] }],
]));

caso('aún no sé quién soy (la app acaba de reabrirse): la pregunta no pudo ir firmada, así que la ida y vuelta solo prueba que el otro vive; en cuanto se sabe mi NEXO ID se vuelve a preguntar, sin dejar de estar listo', '', [
  [['sync', [cli(M2, B)], [], 1000], { [B]: ['state'] }],
  [['lpAck', M2, '00000001', 'sinclave', true, 1060], { [B]: ['state', 'ready'] }],
  [['setMy', 'nxaaaaaaaa', 1500], { [B]: ['state'] }],
  [['tick', 1600], { [B]: ['state', 'ready'] }],
  [['lpAck', M2, '00000002', 'ok', true, 1650], { [B]: ['state', 'ready', 'readySince'] }],
  [['setMy', 'nxaaaaaaaa', 2000], {}],
  [['tick', 2100], {}],
]);

// ───────────── paso 3: lo que se APUNTA para la memoria del reconector, el corte a petición suya y lo que él ve ─────────────
(function () {
  const M = 'AA:BB:CC:DD:EE:31', m = 'aabbccddee31', M4 = 'AA:BB:CC:DD:EE:32';
  caso('P3 notas: intento que no conecta = «conexion»; conectado sin servicio = «sin_servicio»; conectado sin acabar = «a_medias»; listo que cae antes de 1 min = «vida_corta», después = «caida»', 'nxaaaaaaaa', [
    [['seen', B, M, -50, false, 1000], {}],
    [['dial', M, B, false, 1100], {}],
    [['dialView', 1150], {}],
    [['dropped', 'c', M, 1300], { [B]: ['state', 'near'] }],
    [['dial', M, B, false, 2000], {}],
    [['connected', 'c', M, 2100], {}],
    [['services', M, false, 2200], {}],
    [['dropped', 'c', M, 2300], { [B]: ['state'] }],
    [['dial', M, B, false, 3000], {}],
    [['connected', 'c', M, 3100], {}],
    [['dropped', 'c', M, 3300], {}],
    [['sync', [cli(M, B)], [], 4000], {}],
    [['lpAck', M, '00000001', 'ok', true, 4050], { [B]: ['state'] }],
    [['dialView', 4060], {}],
    [['sync', [], [], 30000], { [B]: ['state', 'near'] }],
    [['sync', [cli(M, B)], [], 40000], {}],
    [['lpAck', M, '00000002', 'ok', true, 40050], {}],
    [['sync', [], [], 140000], { [B]: ['state'] }],
    [['dialView', 140001], {}],
  ]);
  caso('P3 notas: el enlace que abrió el OTRO y no llega a listo no se apunta (el intento era suyo); con otro enlace listo del contacto, perder uno no es una pérdida', 'nxaaaaaaaa', [
    [['connected', 's', M, 1000], {}],
    [['identified', M, B, 1050], {}],
    [['dropped', 's', M, 1200], {}],
    [['sync', [cli(M, B)], [{ mac: M4, connected: true, subscribed: true, mtu: 247, nx: B }], 2000], {}],
    [['lpAck', M, '00000001', 'ok', true, 2050], {}],
    [['lpAck', M4, '00000002', 'ok', true, 2060], { [B]: ['links'] }],
    [['dropped', 's', M4, 3000], { [B]: ['state', 'links'] }],
  ]);
  caso('P3 cutReq: el reconector corta un intento en el aire (cede el paso) y un enlace listo (tope): sale el corte, deja de contar al momento y lo que cae después NO se apunta; un corte repetido no hace nada; si no llega, se reintenta', 'nxaaaaaaaa', [
    [['dial', M, B, false, 1000], {}],
    [['cutReq', M, 'cede', 1500], { [B]: ['state', 'links'] }],
    [['cutReq', M, 'cede', 1510], {}],
    [['dialView', 1520], {}],
    [['dropped', 'c', M, 1600], { [B]: ['state'] }],
    [['sync', [cli(M, B)], [], 2000], {}],
    [['lpAck', M, '00000001', 'ok', true, 2050], { [B]: ['state'] }],
    [['cutReq', M, 'tope', 3000], { [B]: ['state', 'ready', 'lostWhy'] }],
    [['tick', 7999], {}],
    [['tick', 8000], { [B]: ['state'] }],
    [['cutReq', M, 'tope', 9000], {}],
    [['sync', [], [], 9100], { [B]: ['state', 'near'] }],
    [['cutReq', '00:00:00:00:00:77', 'tope', 9200], {}],
  ]);
  caso('P3 la copia de largo alcance (LE Coded) de alguien visto por la dirección normal hace < 20 s no cambia por dónde se le llama; si SOLO se le ve por largo alcance (o la normal ya es vieja), sí', 'nxaaaaaaaa', [
    [['seen', B, 'C0:DE:CC:DD:EE:31', -70, true, 1000], { [B]: ['mac', 'coded', 'near'] }],
    [['seen', B, M, -50, false, 2000], { [B]: ['mac', 'coded'] }],
    [['seen', B, 'C0:DE:CC:DD:EE:31', -70, true, 3000], { [B]: ['mac', 'coded', 'seenAt'] }],
    [['dialView', 3001], {}],
    [['seen', B, 'C0:DE:CC:DD:EE:31', -70, true, 22000], { [B]: ['mac', 'coded'] }],
  ]);
  caso('P3 notas: medio muerto y sin respuesta se apuntan al cortar (y lo que cae después ya no); la identidad que falla, también; el listo de un contacto, «listo»', 'nxaaaaaaaa', [
    [['sync', [cli(M, B)], [], 1000], {}],
    [['tick', 7000], { [B]: ['state', 'lostWhy'] }],
    [['sync', [], [], 7100], {}],
    [['sync', [cli(M, B)], [], 8000], {}],
    [['lpAck', M, '00000002', 'ok', true, 8050], {}],
    [['tick', 23050], {}],
    [['tick', 29050], {}],
    [['tick', 35050], { [B]: ['state', 'lostWhy'] }],
    [['sync', [], [], 35100], {}],
    [['sync', [cli(M, B)], [], 40000], {}],
    [['lpAck', M, '00000005', 'mala', false, 40050], { [B]: ['state', 'lostWhy'], ['a:' + m]: ['state', 'idFail'] }],
  ]);
})();

// ───────────── se calcula lo esperado ─────────────
const outCasos = casos.map((c) => {
  const f = new LinkFsm(c.my, 0);
  const pasos = c.pasos.map(([ev, campos, at]) => {
    const [name, ...args] = ev;
    const p = { ev };
    if (name === 'lpTarget') { p.ret = f.lpTarget(...args); return p; }
    if (name === 'dialView') { p.ret = dialTxt(f.dialView(...args)); return p; }
    const res = f[name](...(name === 'setMy' ? args.slice(0, 1) : args));
    p.emit = res.filter((a) => a.t === 'emit').map((a) => a.nx);
    p.acts = res.filter((a) => a.t !== 'emit').map(actTxt);
    p.wake = f.nextWake();
    if (at != null) p.at = at;
    const now = at != null ? at : args[args.length - 1];
    const snap = {};
    for (const nx of Object.keys(campos || {})) { const s = f.snap(nx, now); s.all = s.all.join(','); snap[nx] = {}; for (const k of campos[nx]) snap[nx][k] = s[k]; }
    if (Object.keys(snap).length) p.snap = snap;
    return p;
  });
  return { nombre: c.nombre, my: c.my, pasos };
});

const cab = 'Fase 2 de Bluetooth: vectores comunes de la máquina del enlace por contacto. Los corren LinkFsmTest.kt (LinkFsm.kt) y tests/sim/linkvec.js (tests/sim/link_fsm.js). Cada paso: ev = [evento, argumentos…] (el último es la hora), emit = contactos avisados (en orden), acts = lo demás que la máquina manda hacer («lp <dirección> <contacto o -> <id>», «cut <dirección> <motivo>»), wake = cuándo quiere que la despierten (0 = nunca), snap = campos de la foto de cada contacto a esa hora (o a «at»); en «lpTarget», ret = lo que devuelve. Se generan con tests/sim/linkvec_gen.js (semilla 0: los id de las preguntas son 00000001, 00000002…).';
// los campos de la foto que cruzan a la app (los del gemelo: LinkHost.snapMap del nativo tiene que llevar los mismos)
const campos = Object.keys(new LinkFsm('nxaaaaaaaa', 0).snap('nxbbbbbbbb', 0));
let txt = '{\n "_": ' + JSON.stringify(cab) + ',\n "conf": ' + JSON.stringify(CONF) + ',\n "campos": ' + JSON.stringify(campos) + ',\n "casos": [\n';
txt += outCasos.map((c) => '  {\n   "nombre": ' + JSON.stringify(c.nombre) + ',\n   "my": ' + JSON.stringify(c.my) + ',\n   "pasos": [\n' + c.pasos.map((p) => '    ' + JSON.stringify(p)).join(',\n') + '\n   ]\n  }').join(',\n');
txt += '\n ]\n}\n';
fs.writeFileSync(path.join(__dirname, '../vectores/link_fsm.json'), txt);
console.log('link_fsm.json: ' + outCasos.length + ' casos, ' + outCasos.reduce((n, c) => n + c.pasos.length, 0) + ' pasos');

// ───────────── la prueba de vida (LinkLp.kt ↔ tests/sim/link_lp.js): tests/vectores/link_lp.json ─────────────
// Cada caso: op + argumentos + «out» (lo que debe salir). «llaves» = quién tiene qué claves de pareja (nombre → { contacto: clave en base64 }).
// La firma es la de siempre del ✓✓ (ackTag): HMAC-SHA256(clave, «nexo-ack|» + campos), 12 bytes, en base64.
(function () {
  const crypto = require('crypto');
  const Lp = require('./link_lp.js');
  const A = 'nxaaaaaaaa', Bb = 'nxbbbbbbbb', Cc = 'nxcccccccc';
  const kAB = crypto.createHash('sha256').update('pareja A-B').digest().toString('base64');
  const kAC = crypto.createHash('sha256').update('pareja A-C').digest().toString('base64');
  const llaves = { deA: { [Bb]: kAB, [Cc]: kAC }, deB: { [A]: kAB }, deC: { [A]: kAC }, nadie: {}, deAsinB: { [Cc]: kAC } };
  const sign = (set) => (nx, fields) => { const k = llaves[set][nx]; return k ? crypto.createHmac('sha256', Buffer.from(k, 'base64')).update('nexo-ack|' + fields).digest().subarray(0, 12).toString('base64') : null; };
  const out = [];
  const build = (nota, id, me, to, set, awake) => { const r = Lp.build(id, me, to, awake !== false, sign(set)); out.push({ nota, op: 'build', id, me, to, awake: awake !== false, llaves: set, out: r }); return r; };
  const read = (nota, json) => { const r = Lp.read(json); out.push({ nota, op: 'read', json, out: r }); return r; };
  const proof = (nota, json, me, set) => { out.push({ nota, op: 'proof', json, me, llaves: set, out: Lp.proofOf(Lp.read(json), me, sign(set)) }); };
  const answer = (nota, json, me, awake, keysLoaded, set) => { const r = Lp.answer(Lp.read(json), me, awake, keysLoaded, sign(set)); out.push({ nota, op: 'answer', json, me, awake, keysLoaded, llaves: set, out: r }); return r; };
  const check = (nota, json, me, to, set) => { out.push({ nota, op: 'check', json, me, to, llaves: set, out: Lp.check(Lp.read(json), me, to, sign(set)) }); };

  const q1 = build('A pregunta a su contacto B (hay clave): con fr, si su app está despierta y firmada', '0000a001', A, Bb, 'deA');
  read('se lee tal cual', q1);
  proof('B comprueba: es A', q1, Bb, 'deB');
  const q1d = build('lo mismo con la app de A dormida: aw 0, otra firma', '0000a001', A, Bb, 'deA', false);
  proof('vale', q1d, Bb, 'deB');
  proof('una pregunta con el aw cambiado no cuadra con la firma', q1d.replace('"aw":0', '"aw":1'), Bb, 'deB');
  proof('ni sin el aw', q1.replace(',"aw":1', ''), Bb, 'deB');
  const r1 = answer('B contesta a quien probó ser su contacto: fr, aw y firma (app despierta)', q1, Bb, true, true, 'deB');
  check('A comprueba la respuesta: es B', r1, A, Bb, 'deA');
  const r1d = answer('lo mismo con la app de B dormida: aw 0, otra firma', q1, Bb, false, true, 'deB');
  check('vale', r1d, A, Bb, 'deA');
  check('una respuesta con el aw cambiado no cuadra con la firma', r1d.replace('"aw":0', '"aw":1'), A, Bb, 'deA');
  check('ni con otro id', r1.replace('0000a001', '0000a002'), A, Bb, 'deA');
  check('la respuesta de B no sirve como si fuera de C', r1, A, Cc, 'deA');
  proof('la pregunta de A para B, entregada a C (dirección mal apuntada): para C no está firmada para él', q1, Cc, 'deC');
  const rC = answer('C contesta sin decir quién es (12A)', q1, Cc, true, true, 'deC');
  check('A (que preguntaba a B) ve que no lo prueba', rC, A, Bb, 'deA');
  const q2 = build('A pregunta a B sin tener aún su clave: con fr, sin firma y sin aw (ese dato solo va firmado)', '0000a003', A, Bb, 'deAsinB');
  proof('B (con clave de A) no la da por buena', q2, Bb, 'deB');
  const r2 = answer('y contesta sin fr ni aw', q2, Bb, true, true, 'deB');
  check('A sin clave de B: basta la ida y vuelta', r2, A, Bb, 'deAsinB');
  check('A con clave de B: una respuesta sin firma no prueba nada', r2, A, Bb, 'deA');
  proof('B con sus claves cargadas pero ninguna de A: no sabe si es contacto', q1, Bb, 'nadie');
  const r3 = answer('…contesta sin decir quién es', q1, Bb, true, true, 'nadie');
  check('A sin clave: vale', r3, A, Bb, 'deAsinB');
  const r4 = answer('B recién arrancado, SIN claves cargadas todavía: contesta como antes (fr y aw, sin firma)', q1, Bb, true, false, 'nadie');
  check('A con clave: no lo prueba', r4, A, Bb, 'deA');
  check('A sin clave: vale', r4, A, Bb, 'deAsinB');
  check('A sin clave pero la respuesta dice ser de OTRO: no vale', r4, A, Cc, 'nadie');
  const q5 = build('por un enlace sin identificar se pregunta sin fr', '0000a005', A, '', 'deA');
  build('y si aún no sé mi propio NEXO ID, también', '0000a006', '', Bb, 'deA');
  proof('no dice quién es', q5, Bb, 'deB');
  const r5 = answer('se le contesta que el proceso vive y nada más', q5, Bb, true, true, 'deB');
  check('a un enlace sin identificar le basta cualquier respuesta con su id', r5, A, '', 'deA');
  check('una PREGUNTA no vale como respuesta', q1, A, Bb, 'deA');
  answer('mayúsculas y espacios en mi NEXO ID no cambian nada', q1, ' NXBBBBBBBB ', true, true, 'deB');
  read('fr en mayúsculas se normaliza', '{"v":1,"type":"lp","id":"0000a007","fr":"NXAAAAAAAA"}');
  read('id que no son 8 hexadecimales: no es', '{"v":1,"type":"lp","id":"xyz"}');
  read('id numérico: no es', '{"v":1,"type":"lp","id":12345678}');
  read('otro tipo: no es', '{"v":1,"type":"lpx","id":"0000a001"}');
  read('fr que no es un NEXO ID se ignora', '{"v":1,"type":"lpa","id":"0000a001","fr":"alguien","aw":1}');
  read('aw raro cuenta como 0; firma con forma rara se ignora', '{"v":1,"type":"lpa","id":"0000a001","fr":"nxbbbbbbbb","aw":"si","t":"<script>"}');
  read('aw como texto «1»', '{"v":1,"type":"lpa","id":"0000a001","aw":"1"}');
  read('demasiado largo: ni se mira', '{"v":1,"type":"lp","id":"0000a001","x":"' + 'y'.repeat(240) + '"}');
  read('JSON roto', '{"v":1,"type":"lp","id":"0000a001"');
  read('el tipo dentro de un texto no engaña', '{"v":1,"type":"chat","payload":"\\"type\\":\\"lp\\""}');
  const cab = 'Fase 2 de Bluetooth, paso 2: vectores comunes de la prueba de vida del enlace (lp → lpa). Los corren LinkLpTest.kt (LinkLp.kt) y tests/sim/linkvec.js (tests/sim/link_lp.js). Se generan con tests/sim/linkvec_gen.js.';
  fs.writeFileSync(path.join(__dirname, '../vectores/link_lp.json'), '{\n "_": ' + JSON.stringify(cab) + ',\n "llaves": ' + JSON.stringify(llaves) + ',\n "casos": [\n' + out.map((c) => '  ' + JSON.stringify(c)).join(',\n') + '\n ]\n}\n');
  console.log('link_lp.json: ' + out.length + ' casos');
})();
