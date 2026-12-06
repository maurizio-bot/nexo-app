// 01-12 (diag. S24 y S23 3190 30-11 21:11 / 21:36: «Cambió dónde leo: se lo digo a todos» y a los 100–200 ms relay.damus.io
// «rate-limited» + «banned» 10 min): al volver a la app se saludaba dos veces a los 27 contactos en el mismo instante.
//  R1  volver a la app con «dónde leo» cambiado (latido + saludo de volver): a cada contacto en línea o reciente UN saludo, ya;
//  R2  a los dormidos (> 30 min sin verlos ni oírlos) nada de golpe; 06-12 (PRESENCIA_RELES.md): ni en fila: ya no se les saluda (su
//      app, al volver, me saluda y le contesto; la fila crecía con la lista: 465 saludos/h en el diag. S24 3229);
//  R3  nadie recibe dos saludos y a los 3,2 s no salió ninguno más.
// Uso: node saludoreparto.js
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'saludoreparto' };
  global.window = { NEXO_NET_RELAYS: ['wss://a.example'], NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const now = Date.now();
  const contactos = [];
  for (let i = 0; i < 27; i++) contactos.push({ nexoId: 'nxb00000' + String(i).padStart(2, '0'), nt: 1, lastSeen: i < 2 ? now - 60000 : now - 2 * 86400000 });
  const net = new NetLink({ localNexoId: 'nxa0000001', getBLEContacts: () => contactos });
  net._saveState = () => {};
  let mias = ['wss://a.example'], saludos = [];
  net.myReads = () => mias.slice();
  net.online = () => true;
  net._netContacts = () => contactos;
  net.send = (nx) => { saludos.push(nx); return Promise.resolve(); };
  net._greeted = false; net._helloAll(true); // al abrir
  net._presPublish = () => Promise.resolve(false); // (el aviso de presencia lo cuenta traficoreles.js)
  r.alAbrir = saludos.length;
  saludos = [];
  // vuelve a la app con otro «dónde leo»: el latido lo ve y saluda a todos; luego el saludo de volver
  for (const c of contactos) { const p = net.peers.get(c.nexoId) || {}; net.peers.set(c.nexoId, p); p.helloAt = now - 600000; }
  mias = ['wss://a.example', 'wss://b.example']; net._leeSaid = 'wss://a.example';
  net._readsChanged(); net._readsChanged(); net._helloAll(true);
  const ya = saludos.slice();
  r.inmediatos = ya.length;
  r.R1 = ya.length === 2 && ya.every((nx) => /0[01]$/.test(nx));
  r.R2 = !net._helloQ;
  await new Promise((res) => setTimeout(res, 3200));
  r.tras3s = saludos.length;
  r.R3 = saludos.length === 2 && new Set(saludos).size === saludos.length;
  r.resultado = ['R1', 'R2', 'R3'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('SALUDOREPARTO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('SALUDOREPARTO {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
