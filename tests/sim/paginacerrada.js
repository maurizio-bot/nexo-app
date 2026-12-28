// F-242 (28-12): grupomiembro.js salió roja en una vuelta y verde al repetirla, sin decir por qué. PORQUÉ: al «cerrar y abrir la app» la prueba
// cierra la ventana, pero lo que esa página dejó a medias (una respuesta del teléfono) todavía corre y puede abrir otra conexión a un relé;
// en una ventana cerrada jsdom revienta («reading '_cookieJar'») y se lleva la prueba entera. En el teléfono, una página cerrada ya no corre.
//  P1  con la ventana abierta, la conexión abre como siempre (y con sus constantes);
//  P2  pedida tras cerrar la ventana, ni abre ni tumba la prueba.
// Uso: node paginacerrada.js
'use strict';
const { JSDOM } = require('jsdom');
const { WebSocketServer } = require('ws');
const { installWebCrypto } = require('./native_mock');
const r = {};
let caida = '';
process.on('unhandledRejection', (e) => { caida = String((e && e.message) || e); });
process.on('uncaughtException', (e) => { caida = String((e && e.message) || e); });
const srv = new WebSocketServer({ port: 0, host: '127.0.0.1' }, async () => {
  let abiertas = 0; srv.on('connection', () => { abiertas++; });
  const win = new JSDOM('', { url: 'https://a.nexo.test/', runScripts: 'dangerously', beforeParse(w) { installWebCrypto(w); } }).window;
  const u = 'ws://127.0.0.1:' + srv.address().port, WS = win.WebSocket;
  const a = new WS(u);
  await new Promise((ok) => { a.onopen = ok; a.onclose = ok; });
  r.P1_abre = a.readyState === 1 && abiertas === 1 && WS.OPEN === 1 && a instanceof WS;
  win.close();
  let b = null; try { b = new WS(u); } catch (e) { caida = String(e.message); }
  // lo que rompía salta en la misma vuelta (una promesa); la segunda conexión, de abrir, llegaría antes que esta tercera
  await new Promise((ok) => { const c = new (require('ws'))(u); c.on('open', ok); c.on('error', ok); });
  r.P2_no_tumba = !caida; r.P2_no_abre = abiertas === 2; if (caida) r.caida = caida;
  r.resultado = r.P1_abre && r.P2_no_tumba && r.P2_no_abre ? 'OK' : 'FALLO';
  console.log('RESULT_PAGINACERRADA ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
});
