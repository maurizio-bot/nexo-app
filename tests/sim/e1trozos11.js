// #11 (20-12) — prueba de UNIDAD: un texto largo por trozos (_dispatchChunkedMessageComplete) o un archivo (_dispatchFileComplete) con un
// paquete del protocolo 1 (E1:…) que llega DESPUÉS del corte (NEXO_E1_CUTOFF ya pasó): el ✓✓ (done(true)) NO sale (el emisor lo creía
// entregado y nunca se mostraba), no se despacha nada y la huella anti-repetición NO se gasta (el mismo paquete antes del corte aún abre).
//  A1/A2 tras el corte: texto / archivo → done no es true, 0 eventos, el set de huellas (nexo_e1_seen) no crece.
//  B1/B2 contraprueba (los MISMOS paquetes, ahora antes del corte): done(true) y 1 evento cada uno (y la huella sí se anota).
// Uso: node e1trozos11.js [dir_build]
'use strict';
const path = require('path');
const { importSrc, buildDir } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
global.CustomEvent = dom.window.CustomEvent; global.Event = dom.window.Event; // los de Node no valen para el window de JSDOM
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const r = { prueba: 'e1trozos11', build: path.basename(buildDir) };
  if (!window.crypto || !window.crypto.subtle) Object.defineProperty(window, 'crypto', { value: require('crypto').webcrypto, configurable: true });
  const E = await importSrc('vault/e2e_crypto.js');
  await E.initE2E(); for (let i = 0; i < 50 && !E.e2eMyPublicKey(); i++) await sleep(20);
  const P = await importSrc('vault/e2e_proto.js');
  const { ackResume } = await importSrc('ui/ble_ack_resume.js');
  const yo = E.e2eMyPublicKey();
  const FROM = 'nxbbbbbbb2';
  const texto = 'texto largo ' + 'x'.repeat(300), archivo = Buffer.from('contenido del archivo ' + 'y'.repeat(200)).toString('base64');
  const pTexto = await E.e2eEncryptText(yo, texto), pArch = await E.e2eEncryptB64(yo, archivo);
  r.son_E1 = /^E1:/.test(pTexto) && /^E1:/.test(pArch);
  const ev = { texto: 0, archivo: 0 };
  window.addEventListener('nexo:ble:messageReceived', () => { ev.texto++; });
  window.addEventListener('nexo:ble:fileComplete', () => { ev.archivo++; });
  // self falso: _checkSender como el de ble_keys.js (protocolo ≠ 2 y e2eAllowsE1 falso → 'drop')
  const logs = []; const cw = console.warn; console.warn = (...a) => { logs.push(a.join(' ').slice(0, 150)); };
  const ble = { localNexoId: 'nxaaaaaaa1', _isKnownSender: () => false,
    _checkSender(nx, key, proto) { if (proto !== 2 && !P.e2eAllowsE1(undefined)) return 'drop'; return 'ok'; } };
  const mk = () => Object.assign(Object.create(ackResume), { ble, _whenMyNx: () => Promise.resolve(ble.localNexoId), _checkSender: (nx, r) => ble._checkSender(nx, r.senderKey, r.proto), _inAd: (from, id) => P.e2eOuterAd(from, ble.localNexoId, id) });
  const vistas = () => Object.keys(JSON.parse(localStorage.getItem('nexo_e1_seen') || '{}')).length;
  const corre = async (cual) => {
    const dones = []; const done = (v) => dones.push(v);
    if (cual === 'texto') mk()._dispatchChunkedMessageComplete(FROM, pTexto, { fr: FROM, msgId: 'mid11t' }, 'AA:BB', 'mid11t', done, true);
    else mk()._dispatchFileComplete('fid11a', pArch, { fr: FROM, type: 'file', name: 'a.txt' }, done, true);
    await sleep(300);
    return dones;
  };
  // A: tras el corte
  window.NEXO_E1_CUTOFF = Date.now() - 1000;
  r.retirado = P.e1Retired() === true;
  const v0 = vistas();
  const dT = await corre('texto'), dA = await corre('archivo');
  r.A1_texto_sin_check = !dT.includes(true) && ev.texto === 0;
  r.A2_archivo_sin_check = !dA.includes(true) && ev.archivo === 0;
  r.A_huella_intacta = vistas() === v0;
  r.A_dones = JSON.stringify([dT, dA]);
  // B: contraprueba, los mismos paquetes antes del corte
  window.NEXO_E1_CUTOFF = Date.now() + 30 * 86400000;
  const dT2 = await corre('texto'), dA2 = await corre('archivo');
  r.B1_texto_entra = dT2.includes(true) && ev.texto === 1;
  r.B2_archivo_entra = dA2.includes(true) && ev.archivo === 1;
  r.B_huella_anotada = vistas() === v0 + 2;
  r.B_dones = JSON.stringify([dT2, dA2, ev, logs.slice(-3)]);
  r.ok = r.son_E1 && r.retirado && r.A1_texto_sin_check && r.A2_archivo_sin_check && r.A_huella_intacta && r.B1_texto_entra && r.B2_archivo_entra && r.B_huella_anotada;
  r.resultado = r.ok ? 'OK' : 'FALLO';
  console.log('E1TROZOS11 ' + JSON.stringify(r));
  process.exit(r.ok ? 0 : 1);
})().catch((e) => { console.log('E1TROZOS11 ' + JSON.stringify({ prueba: 'e1trozos11', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 300) })); process.exit(1); });
