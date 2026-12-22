// F-33 (lectura en frío): el ÚNICO relé cierra la suscripción con «rate-limited: too many auth attempts» sin haber dado ningún reto NIP-42.
// La espera por ese límite solo terminaba volviendo a firmar el reto: sin reto, esa conexión se quedaba sorda hasta que se cayera.
//  L4  pasado el límite se vuelve a pedir en la misma conexión y lo guardado entra; mientras dura, no se insiste.
// Uso: node authsinreto.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await new Promise((x) => setTimeout(x, 50)); } return null; };

(async () => {
  const r = { prueba: 'authsinreto' }, logs = [], T0 = Date.now(), olog = console.log;
  console.log = console.warn = (...a) => { logs.push(((Date.now() - T0) / 1000).toFixed(1) + ' ' + a.join(' ').slice(0, 220)); };
  const rele = new NostrRelay({ limitaReq: true }), url = await rele.start();
  global.window = { NEXO_NET_RELAYS: [url], NEXO_SPARE_RELAYS: [] };
  const { NetLink } = await importSrc('net/net_link.js');
  const A = 'nxa0000001', B = 'nxb0000002', llegados = new Set(), kraw = crypto.getRandomValues(new Uint8Array(32));
  const par = { pub: 'clave-ab', kraw, aes: await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  const crea = (yo, otro) => {
    const n = new NetLink({ localNexoId: yo, getBLEContacts: () => [{ nexoId: otro, nt: 1, publicKey: par.pub, lastSeen: Date.now() }], _onNetPayload: (nx, p) => llegados.add(p) });
    n._saveState = () => {}; n._hello = () => {}; n._helloAll = () => {}; n._presPublish = () => Promise.resolve(false); n.pairs.set(otro, par); return n;
  };
  const nA = crea(A, B), nB = crea(B, A);
  nB._connect(url); await hasta(() => nB.openRelayUrls().length === 1, 5000);
  rele.castigaAuth(3600000);
  const reloj = setInterval(() => nA.tick(), 3000); await nA.tick();
  r.limitado = (await hasta(() => (rele.stats.reqLimited || 0) > 0, 10000)) !== null;
  const antes = rele.stats.reqLimited; await new Promise((x) => setTimeout(x, 7000));
  r.insiste = rele.stats.reqLimited - antes; // en 7 s de los 20 de la pausa
  rele._authNo = null;
  r.envio = await nB.send(A, 'G1', { solo: true, noWake: true }).then(() => 'ok', (e) => String((e && e.message) || e));
  r.llega_ms = await hasta(() => llegados.has('G1'), 30000);
  r.conexiones = rele.stats.conns;
  clearInterval(reloj);
  r.L4 = r.limitado && r.insiste === 0 && r.envio === 'ok' && r.llega_ms !== null;
  r.resultado = r.L4 ? 'OK' : 'FALLO';
  console.log = olog;
  if (!r.L4) console.log(logs.slice(-40).join('\n'));
  console.log('AUTHSINRETO ' + JSON.stringify(r));
  process.exit(r.L4 ? 0 : 1);
})().catch((e) => { process.stdout.write('AUTHSINRETO {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}\n'); process.exit(1); });
