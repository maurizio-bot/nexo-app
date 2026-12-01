// Diagnóstico S24 01-12 05:38 (3193): «Relé relay.snort.social no contesta (sin respuesta a un envío): conexión muerta, reconecto»
// cada ~13 s junto a offchain.pub, con buen Wi-Fi. snort es de SOLO ESCUCHA (no se le publica) y estaba sano (390/390 OK): callaba
// porque no le llegaba nada nuevo. Al no contestar el sobre mandado a offchain.pub, `_dropSilent` miraba TODOS los relés abiertos y
// reconectaba también a snort (43 de 47 KB bajados de él, repetidos; la presencia de todos se caía a la vez). Deseado: solo se dan
// por muertos los relés a los que se mandó ese sobre. Uso: node silenciorele.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'silenciorele' };
  const { NetLink } = await importSrc('net/net_link.js');
  const net = new NetLink({ localNexoId: 'nxa0000001' });
  net.relays = new Map();
  const mk = (url, lo) => { const x = { url, open: true, ws: {}, lo, waits: new Map(), rxAt: 0, backoff: 2000 }; net.relays.set(url, x); return x; };
  mk('wss://publica.test', false);
  mk('wss://escucha.test', true);
  const caidos = [];
  net._dropDead = (u) => caidos.push(u);
  net._send = () => true;
  net._sendProbe = (open, t, cb) => cb(false);
  const ev = { id: 'e1', kind: 1059, tags: [], content: 'x' };
  try { await net._publishNow(ev, null, null); } catch (e) { r.rechazo = e.code; }
  r.caidos = caidos;
  r.publica_reconecta = caidos.indexOf('wss://publica.test') >= 0;
  r.escucha_intacto = caidos.indexOf('wss://escucha.test') < 0;
  r.resultado = r.publica_reconecta && r.escucha_intacto ? 'OK' : 'FALLA';
  console.log('SILENCIORELE ' + JSON.stringify(r));
  process.exit(0);
})().catch((e) => { console.error('SILENCIORELE FALLO:', e && e.stack); process.exit(1); });
