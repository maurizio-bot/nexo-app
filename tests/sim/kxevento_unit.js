// F24 (16-12) — PRUEBA DE UNIDAD «roja antes»: agregar de cerca, la aceptación que llega ANTES que su kx se decide EN CUANTO llega el kx
// no espera un kx aparte (sondeo 300 ms, tope ~12 s): trae su llave probada. Casos: kx presente, sin kx (agregado < 50 ms), otra llave, sin prueba, otro NEXO ID, sin setInterval.
// Uso: node kxevento_unit.js
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) { /* */ } }
global.requestAnimationFrame = (f) => setTimeout(f, 0); global.cancelAnimationFrame = (i) => clearTimeout(i);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const M = await importSrc('ui/ble_near_req.js');
  const fallos = [], chk = (c, m) => { if (!c) fallos.push(m); };
  const intervalos = [];
  const sI = global.setInterval; global.setInterval = function (f, ms, ...a) { intervalos.push(ms); return sI.call(this, f, ms, ...a); };
  const mk = (nx) => {
    const self = Object.assign({}, M.BLE_NEARREQ_METHODS);
    self.localNexoId = 'nxmeme0001'; self._kxPeers = new Map(); self._macToNexoId = new Map(); self.adds = []; self.bandeja = []; self.asks = 0;
    self._nearOut = () => ({ id: nx, near: 1, pk: '', name: 'X' });
    self._sendKx = () => { self.asks++; };
    self._nearAddContact = (n, nm, pk) => { self.adds.push({ n, pk, t: Date.now() }); };
    self._onNetRequest = (o) => { self.bandeja.push(o); };
    self._reqStore = () => []; self._reqSave = () => {};
    return self;
  };
  const acc = (nx, pk) => ({ k: 'acc', from: nx, pk, nm: 'X' });
  // 1) kx ya presente con la misma llave: agregado sin espera
  let nx = 'nxamigoa01', a = mk(nx); a._kxPeers.set(nx, { pk: 'PKA' });
  a._onNearReq('AA:00:00:00:00:01', acc(nx, 'PKA'), false, true);
  await sleep(30); chk(a.adds.length === 1, '1: kx presente → agregado sin espera');
  // 2) aceptación con prueba y con el nonce de MI solicitud (rn) y SIN kx: agregado ya, con su llave, sin pedir/esperar el kx
  nx = 'nxamigob02'; a = mk(nx); a._nearNn = { [nx]: ['N0', 'N1'] };
  const tk = Date.now(); a._onNearReq('AA:00:00:00:00:02', Object.assign(acc(nx, 'PKB'), { rn: 'N1', rnSig: true }), false, true);
  await sleep(60);
  chk(a.adds.length === 1 && a.adds[0].pk === 'PKB' && a.adds[0].t - tk < 50, '2: acc con prueba+rn y sin kx → agregado < 50 ms (fue ' + (a.adds[0] ? a.adds[0].t - tk : 'nunca') + ' ms)');
  chk(a.asks === 0 && a.bandeja.length === 0, '2: sin re-pedir kx ni bandeja');
  // 2b) c1: rn ajeno (no es de ninguna solicitud mía) o ausente → NO se agrega solo con esa llave: espera su kx por el HECHO
  nx = 'nxamigob22'; a = mk(nx); a._nearNn = { [nx]: ['N1'] };
  a._onNearReq('AA:00:00:00:00:22', Object.assign(acc(nx, 'PKB'), { rn: 'AJENO' }), false, true);
  await sleep(1100); chk(a.adds.length === 0, '2b: rn ajeno → no se agrega sin kx');
  const tk2 = Date.now(); a._kxPeers.set(nx, { pk: 'PKB' }); a._nearKxArrived(nx); await sleep(60);
  chk(a.adds.length === 1 && a.adds[0].t - tk2 < 50, '2b: agregado < 50 ms tras llegar su kx (fue ' + (a.adds[0] ? a.adds[0].t - tk2 : 'nunca') + ' ms)');
  // 3) llave distinta a la de mi solicitud (out.pk) o a la que dijo de cerca (kxp): no se agrega
  nx = 'nxamigoc03'; a = mk(nx); a._nearNn = { [nx]: ['N1'] }; a._nearOut = () => ({ id: nx, near: 1, pk: 'MIA', name: 'X' });
  a._onNearReq('AA:00:00:00:00:03', Object.assign(acc(nx, 'OTRA'), { rn: 'N1', rnSig: true }), false, true); await sleep(60);
  chk(a.adds.length === 0, '3a: otra llave que la de mi solicitud → NO se agrega');
  nx = 'nxamigoc33'; a = mk(nx); a._nearNn = { [nx]: ['N1'] }; a._kxPeers.set(nx, { pk: 'DICHA' });
  a._onNearReq('AA:00:00:00:00:33', Object.assign(acc(nx, 'OTRA'), { rn: 'N1', rnSig: true }), false, true); await sleep(60);
  chk(a.adds.length === 0, '3b: otra llave que la que dijo de cerca → NO se agrega');
  // 4) sin prueba y kx que nunca llega: espera (c3, no cierra el camino) y a los 12 s → bandeja, no agregado
  nx = 'nxamigod04'; a = mk(nx);
  a._onNearReq('AA:00:00:00:00:04', acc(nx, 'PKD'), false, false); await sleep(11000);
  chk(a.bandeja.length === 0 && a.adds.length === 0, '4: sin prueba sigue esperando su kx antes del tope');
  await sleep(1800); chk(a.adds.length === 0 && a.bandeja.length === 1, '4: sin kx a los 12 s → bandeja, no agregado');
  // 5) la conexión es de otro NEXO ID: descartada
  nx = 'nxamigoe05'; a = mk(nx); a._nearNn = { [nx]: ['N1'] }; a._macToNexoId.set('aa0000000005', 'nxotroxx99');
  a._onNearReq('AA:00:00:00:00:05', Object.assign(acc(nx, 'PKE'), { rn: 'N1', rnSig: true }), false, true); await sleep(60);
  chk(a.adds.length === 0 && a.bandeja.length === 0, '5: enlace de otro NEXO ID → descartada');
  // 7) c1 + compatibilidad: dos firmas. `qs` con el texto de SIEMPRE (un peer viejo la verifica igual); `qs2` cubre rn y solo la nueva la usa
  const H = await importSrc('ui/ble_helpers.js'), W = require('crypto').webcrypto, b64 = (u) => Buffer.from(u).toString('base64');
  try { Object.defineProperty(global.window, 'crypto', { value: W, configurable: true }); } catch (e) { /* */ } try { Object.defineProperty(globalThis, 'crypto', { value: W, configurable: true }); } catch (e) { /* */ }
  const kp = await W.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pkR = b64(new Uint8Array(await W.subtle.exportKey('raw', kp.publicKey)));
  nx = (await H.nexoIdFromPk(pkR)).toLowerCase(); a = mk(nx);
  const P = { k: 'acc', from: nx, to: 'nxmeme0001', pk: pkR, ts: Date.now(), nn: 'nonceAAA', nm: 'X', rn: 'N1' };
  const base = 'nexo-nq-1|acc|' + nx + '|nxmeme0001|' + pkR + '|' + P.ts + '|nonceAAA|X||';
  const sg = async (t) => b64(new Uint8Array(await W.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, kp.privateKey, new TextEncoder().encode(t))));
  P.qs = await sg(base); P.qs2 = await sg(base.replace('nexo-nq-1|', 'nexo-nq-2|') + '|rn=N1'); // m1: prefijo propio (separación de dominio)
  const viejo = await W.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, Buffer.from(P.qs, 'base64'), new TextEncoder().encode(base));
  chk(viejo === true, '7: el verificador VIEJO (texto sin rn) acepta la aceptación nueva');
  chk((await a._nqProof(Object.assign({}, P))) === true, '7: la nueva acepta la prueba (qs)');
  const Q = Object.assign({}, P); await a._nqProof(Q); chk(Q.rnSig === true, '7: qs2 válida → rnSig');
  const R = Object.assign({}, P, { rn: 'OTRO' }); await a._nqProof(R); chk(R.rnSig !== true, '7: rn cambiado → sin rnSig (qs2 no coincide)');
  const D = Object.assign({}, P, { qs2: P.qs }); await a._nqProof(D); chk(D.rnSig !== true, '7: m1 una firma qs (dominio nq-1) NO sirve como qs2 (dominio nq-2)');
  const T = Object.assign({}, P, { rnSig: true, qs2: undefined }); await a._nqProof(T); chk(T.rnSig !== true, '7: un rnSig puesto por el paquete se ignora');
  // 6) ningún sondeo de 300 ms
  chk(!intervalos.includes(300), '6: ningún setInterval de 300 ms (' + intervalos.join(',') + ')');
  console.log('KXEVENTO ' + JSON.stringify({ prueba: 'kxevento_unit', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
