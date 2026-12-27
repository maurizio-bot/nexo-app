// F-200 (dueño 26-12, S23: un audio a los 9 s de salir del chat, «Este no me llegó notificación… me metí y ya estaba»). Con el chat de quien escribe
// abierto, lo que llega en un parpadeo a segundo plano se calla, pero callar es esperar: si al acabar el margen la app sigue detrás, avisa, una
// vez. El reloj lo mueve la prueba. La parte de Android: BgNotifyPolicyTest.kt.
//  S1 a la vista: nada, y se confirma leído · S2 a los 2 s de salir: callado, y avisa al acabar el margen · S3 vuelve antes: nada · S4 vuelve y sale
//  otra vez: lo leído no avisa · S5 a los 9 s: al momento · S6 otro chat: al momento · S7 silenciado: nunca · S8 el mismo mensaje dos veces: un aviso
//  F-196: S9 su aviso lo puso el teléfono y se contestó ahí mientras aquí esperaba: ni avisa ni suma · S10 se contesta otro aviso de ese chat
//  mientras espera: lo que nadie ha visto no se da por leído, y avisa · S11 silenciado desde el aviso mientras espera: no avisa · S12 al teléfono se le dice si me menciona
// Uso: node zona.js avisosalir.js
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
let ahora = 1798268686000, timers = [], oyen = [];
Date.now = () => ahora;
const setReal = global.setTimeout;
global.setTimeout = (f, ms) => { const t = { f, a: ahora + (ms || 0) }; timers.push(t); return t; }; global.clearTimeout = (t) => { timers = timers.filter((x) => x !== t); };
const pasan = (ms) => { const fin = ahora + ms; for (;;) { const t = timers.filter((x) => x.a <= fin).sort((x, y) => x.a - y.a)[0]; if (!t) break; timers = timers.filter((x) => x !== t); ahora = Math.max(ahora, t.a); t.f(); } ahora = fin; };
const avisos = [], enviado = {}, leidos = [];
// F-223: lo leído es lo que está dibujado en el chat abierto; aquí, todo lo que ha llegado a ese chat (sin medidas: no hay maqueta)
const dibujado = [];
const caja = { querySelectorAll: () => dibujado, children: dibujado };
global.document = { visibilityState: 'visible', documentElement: { clientHeight: 0 }, getElementById: (id) => (id === 'messages-container' ? caja : null), addEventListener(n, f) { if (n === 'visibilitychange') oyen.push(f); } };
global.window = { addEventListener() {}, Capacitor: { Plugins: { NexoBLE: { notifyMessage: async (o) => { avisos.push(o.msgId); enviado[o.msgId] = o; return { count: 1 }; } } } } };
const ver = (si) => { document.visibilityState = si ? 'visible' : 'hidden'; oyen.forEach((f) => f()); };
(async () => {
  const { createNotifier } = await importSrc('ui/notify.js');
  let mudo = false;
  const n = createNotifier({ ble: () => null, currentChat: () => 'nx1e50c95d', muted: () => mudo, sendRead: (c, ids) => leidos.push(...[].concat(ids)) });
  const llega = (id, cid, mas) => { if (!cid) dibujado.push({ dataset: { msgId: id }, classList: { contains: () => false } }); return n.incoming({ ...mas, cid: cid || 'nx1e50c95d', name: 'Beto', msgId: id, preview: 'hola' }); }, hay = (id) => avisos.filter((x) => x === id).length;
  const r = { prueba: 'avisosalir', build: path.basename(buildDir) };
  llega('s1'); pasan(60000); r.S1 = hay('s1') === 0 && leidos.includes('s1');
  ver(false); pasan(2000); llega('s2'); const antes = hay('s2'); pasan(20000); r.S2 = antes === 0 && hay('s2') === 1;
  ver(true); ver(false); pasan(1000); llega('s3'); pasan(1000); ver(true); pasan(60000); r.S3 = hay('s3') === 0;
  ver(false); pasan(500); llega('s4'); pasan(500); ver(true); pasan(300); ver(false); pasan(60000); r.S4 = hay('s4') === 0;
  ver(true); ver(false); pasan(9000); llega('s5'); r.S5 = hay('s5') === 1;
  ver(true); ver(false); pasan(500); llega('s6', 'nx0000otro'); r.S6 = hay('s6') === 1;
  ver(true); ver(false); mudo = true; llega('s7'); pasan(60000); mudo = false; r.S7 = hay('s7') === 0;
  ver(true); ver(false); llega('s8'); pasan(1000); llega('s8'); pasan(60000); llega('s8'); r.S8 = hay('s8') === 1;
  ver(true); ver(false); llega('s9'); pasan(1000); n.contestado('nx1e50c95d', ['s9'], ahora); pasan(60000); r.S9 = hay('s9') === 0 && leidos.filter((x) => x === 's9').length === 1;
  ver(true); ver(false); llega('s10'); pasan(1000); n.contestado('nx1e50c95d', ['viejo'], ahora); const pronto = leidos.includes('s10'); pasan(60000); r.S10 = !pronto && !leidos.includes('s10') && hay('s10') === 1;
  ver(true); ver(false); llega('s11'); pasan(1000); mudo = true; pasan(60000); mudo = false; r.S11 = hay('s11') === 0;
  ver(true); ver(false); pasan(60000); llega('s12', 'nx0000otro', { mencion: true }); llega('s13', 'nx0000otro'); r.S12 = enviado.s12.mencion === true && enviado.s13.mencion === false;
  const ok = ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12'].every((k) => r[k] === true); r.resultado = ok ? 'OK' : 'FALLO';
  console.log('AVISOSALIR ' + JSON.stringify(r)); setReal(() => process.exit(ok ? 0 : 1), 10);
})().catch((e) => { console.log('AVISOSALIR ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.message) })); process.exit(1); });
