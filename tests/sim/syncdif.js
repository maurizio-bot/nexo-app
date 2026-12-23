// F-80 (diag. 3693/3695 S23↔S24, 22-12): el chat difería siempre en los mismos ~34 mensajes («le reenvío 0; me faltan 0») y el diagnóstico no
// decía qué eran, ni si se había perdido algo. Aquí cada teléfono tiene que DECIR, sin contenido, qué mensajes no tiene el otro y por qué
// no se arregla solo (tipo, fecha, motivo y la huella que casa los dos diagnósticos), y qué le falta a él.
// Camino real: _syncStart → «sd» m/d/i → _syncApply en los dos lados, con el almacén y las marcas de borrado de verdad; el transporte entre
// los dos es de la prueba. A = el S24 (chat NB), B = el S23 (chat NA), en el mismo proceso.
//  D1 A dice: 3 borrados aquí, 6 que escribió B y B ya no cuenta (5 perdidos y el «failed»), 1 foto suya sin el archivo, 1 eliminado para todos; cada uno con su día;
//  D2 B dice: 1 suyo en «failed» que A sí tiene (demostrado: pasa a ✓✓ y deja de diferir), 1 que recibió en esta sesión y no está guardado, y el resto «no está en este teléfono»;
//  D3 las huellas que A da como suyas de más son justo las que B dice que le faltan (se pueden casar);
//  D4 nada de contenido; el chat NO se da por igual; otra vuelta y un reinicio no suman otra vez los mismos «me faltaban»;
//  D5 al quedar iguales, la línea desaparece; D7 al cambiar de día con la app abierta, «me faltaban» se vuelve a decir.
// Uso: node syncdif.js [dir_build]   (en local, sin argumento, carga src/ del repositorio)
'use strict';
const path = require('path');
const { pathToFileURL } = require('url');
const { JSDOM } = require('jsdom');
const base = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(__dirname, '..', '..');
const importSrc = (rel) => import(pathToFileURL(path.join(base, 'src', rel)).href);
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) {} }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (f, ms) => { for (let t = 0; t < ms; t += 20) { if (f()) return true; await sleep(20); } return false; };
const logs = []; const ol = console.log; console.log = (...a) => { logs.push(a.join(' ')); }; console.warn = console.log;

(async () => {
  const r = { prueba: 'syncdif', build: path.basename(base) };
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  const { syncFp } = await importSrc('ui/ble_sync.js');
  const V = await importSrc('vault/vault_manager.js');
  const C = await importSrc('ui/diag_cuadre.js');
  C.cuadreInit();
  window.vaultLoadMessages = V.vaultLoadMessages;
  const NA = 'nxaaaaaaa1', NB = 'nxbbbbbbb2', DEVA = 'AA:AA:AA:AA:AA:01', DEVB = 'BB:BB:BB:BB:BB:02', SECRETO = 'contenidosecreto';
  const DAY = 86400000, hoy = Math.floor(Date.now() / DAY) * DAY;
  let k = 0;
  const id = (dias) => 'msg_' + (hoy - dias * DAY + 3600000 + (++k) * 1000) + '_' + k.toString(36).padStart(6, '0');
  const enA = (i, deA, x) => V.vaultAppendMessage(NB, Object.assign({ msgId: i, content: SECRETO + ' ' + k, timestamp: Number(i.slice(4, 17)), _own: deA, status: deA ? 'delivered' : 'received', senderNexoId: deA ? NA : NB }, x));
  const enB = (i, deA, x) => V.vaultAppendMessage(NA, Object.assign({ msgId: i, content: SECRETO + ' ' + k, timestamp: Number(i.slice(4, 17)), _own: !deA, status: deA ? 'received' : 'delivered', senderNexoId: deA ? NA : NB }, x));
  for (let j = 0; j < 40; j++) { const i = id(2 + (j % 5)); await enA(i, j % 2 === 0); await enB(i, j % 2 === 0); }
  const borrados = [id(3), id(3), id(4)], perdidosB = [id(5), id(5), id(5), id(6), id(6)], foto = id(3), paraTodos = id(4), fallido = id(2), fugaz = id(2);
  for (const i of borrados) { await enA(i, true, { status: 'failed' }); await V.vaultDeleteMessage(NB, i); }
  for (const i of perdidosB) await enA(i, false);
  await enA(foto, true, { attachmentType: 'image', attachmentMeta: { name: 'x.jpg' }, attMissing: true });
  await V.vaultSetMessageFields(NB, foto, { attMissing: true });
  await enA(paraTodos, true); await V.vaultBlankMessage(NB, paraTodos);
  await enA(fallido, false); await enB(fallido, false, { status: 'failed' });
  await enA(fugaz, true);

  const sides = {}, cambios = { A: [], B: [] };
  const cu = window.__nexoCuadre;
  const mkSide = (who) => {
    const me = who === 'A' ? NA : NB, peer = who === 'A' ? NB : NA, other = who === 'A' ? 'B' : 'A';
    const s = new BleAckSystem({ localNexoId: me, groups: null, _isMsgInFlight: () => false, _receivedMessageIds: new Set() });
    s._contactOf = () => ({ nexoId: peer, proto: 2, publicKey: 'PK' });
    s._syncFromLinkOwner = () => true; s._dispatchStatus = (i, st) => { cambios[who].push(i + ':' + st); V.vaultSetMessageFields(peer, i, { status: st }); }; s._syncLater = () => {};
    s._syncSend = (d, nx, sess, st, rr, body) => { const p = JSON.parse(JSON.stringify({ v: 1, t: 'sd', fr: me, s: st, r: rr, b: body, _n: sess.n })); setTimeout(() => sides[other]._handleSyncDiff(who === 'A' ? DEVA : DEVB, p), 1); return Promise.resolve(true); };
    s._syncVerify = (nx, sess, msg) => Promise.resolve(sess.n === msg._n);
    s.sendWithRetry = s.sendChunkedMessage = () => Promise.resolve(true); // lo que se reenvía no llega: sigue faltando
    sides[who] = s;
  };
  mkSide('A'); mkSide('B');
  sides.B.completedMessages.set(fugaz, { de: NA, at: Date.now() });
  let nn = 1000;
  const vuelta = async () => {
    [sides.A, sides.B].forEach((s) => { if (s._syncS) s._syncS.clear(); }); // (la vuelta anterior ya acabó: sin esperar sus 20 s)
    const n = ++nn, desde = logs.length;
    const S1 = await sides.A._syncSummary(NB, 0), S = await sides.B._syncSummary(NA, 0, S1.own, 2);
    sides.B._syncAnswered(DEVA, NA, n, S.floor, 2);
    sides.A._syncStart(DEVB, NB, n, { z: S.z, o: S.own, x: 2 });
    const fin = (nx) => logs.slice(desde).some((l) => l.includes('[SYNC] ' + nx) && (/día\(s\) distintos/.test(l) || /chat igual/.test(l)));
    return hasta(() => fin(NB) && (fin(NA) || logs.slice(desde).some((l) => /chat igual/.test(l))), 5000);
  };
  const linea = (nx) => cu.lines().lines.filter((l) => l.includes(nx)).join('\n');
  r.vuelta = await vuelta();
  const a1 = linea(NB), b1 = linea(NA);
  r.A = a1; r.B = b1;
  const dd = (i) => { const d = new Date(Number(i.slice(4, 17))); return ('0' + d.getUTCDate()).slice(-2) + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2); };
  const D = (dias) => dd('msg_' + (hoy - dias * DAY + 3600000));
  r.D1 = a1.includes('3 borrados en este teléfono (' + D(3) + ' ×2, ' + D(4) + ' ×1 UTC)') && a1.includes('6 texto que escribió el otro y ya no tiene (' + D(2) + ' ×1, ' + D(5) + ' ×3, ' + D(6) + ' ×2 UTC)')
    && /1 foto mío.*el archivo ya no está/.test(a1) && /1 texto mío.*eliminado para todos/.test(a1);
  r.D2 = /1 texto mío sin ✓✓ aquí \(failed\)/.test(b1) && cambios.B.join() === fallido + ':delivered' && /1 lo recibí en esta sesión y no está guardado/.test(b1) && /\d+ no est(á|án) en este teléfono/.test(b1);
  const hs = (t) => new Set((t.match(/\b[0-9a-f]{8}\b/g) || []));
  const ha = hs(a1), hb = hs(b1), deMas = borrados.concat(perdidosB, [foto, paraTodos, fugaz, fallido]).map(syncFp);
  r.D3 = deMas.every((f) => ha.has(f) && hb.has(f));
  const falt = (t) => { const m = /me faltaban (\d+)/.exec(t); return m ? Number(m[1]) : 0; };
  const f1 = falt(b1);
  r.otras = await vuelta(); mkSide('A'); mkSide('B'); r.otras = (await vuelta()) && r.otras;
  const f2 = falt(linea(NA)); r.D4_datos = [f1, f2];
  // D6 (lectura en frío 23-12): lo mío «failed» no es «suyo que me falta»; una comparación a medias (ningún día entero) no borra la
  // explicación; la misma explicación no se repite en el registro en cada vuelta; la línea dice su día y caduca
  const cuenta = () => logs.filter((l) => l.includes('[SYNC] ' + NB + ': aquí ')).length, n0 = cuenta(); await vuelta(); await vuelta();
  const nDif = cuenta() - n0, antes = linea(NB);
  const Sx = await sides.A._syncSummary(NB, 0, null, 2);
  sides.A._syncApply(DEVB, NB, Sx, [], {});
  const media = linea(NB), rn = Date.now; Date.now = () => rn() + 4 * DAY;
  r.D6_datos = [f1, nDif, media === antes, linea(NB)];
  r.D6 = f1 === 11 && nDif <= 1 && media === antes && /≠ \d\d-\d\d \d\d:\d\d /.test(antes) && /UTC/.test(antes) && !/≠/.test(r.D6_datos[3]);
  Date.now = rn;
  // D7 (2.ª lectura en frío 23-12): con la app abierta al pasar la medianoche, el cuadre del día nuevo también dice los que siguen faltando
  Date.now = () => rn() + DAY; r.D7_vuelta = await vuelta(); r.D7_datos = falt(linea(NA)); r.D7 = r.D7_vuelta && r.D7_datos === f1; Date.now = rn;
  r.D4 = f1 > 0 && f2 === f1 && !logs.concat(a1, b1).join('\n').includes(SECRETO) && !logs.some((l) => /chat igual/.test(l));
  // iguales: B recupera lo que le falta y las marcas de A ya no cuentan de más
  for (const i of perdidosB.concat(foto, paraTodos, fugaz, borrados)) await enB(i, !perdidosB.includes(i));
  await vuelta();

  r.igual = logs.some((l) => /chat igual/.test(l));
  r.D5 = r.igual && !/borrados en este teléfono/.test(linea(NB));
  // D8 (lectura en frío 23-12): adjuntos en ✓ cuyo mensaje tiene el otro (_syncHasIt): uno que no sale espera antes de repetirse y no tapa a los
  // demás; el que no se puede volver a mandar o ya se confirmó en esta sesión pasa a ✓✓; en llamada no borra la comparación pendiente
  {
    const NC = 'nxccccccc3', dado = [], sale = []; let llamada = false;
    const bi = { localNexoId: NA, groups: null, _isMsgInFlight: () => false, _receivedMessageIds: new Set(), _callRadioHold: () => llamada, sendFile: (nx, i) => { sale.push(i); return Promise.reject(new Error('no cabe')); } };
    const s = new BleAckSystem(bi); s._dispatchStatus = (i, st) => { dado.push(i + ':' + st); }; s._syncLater = () => { dado.push('luego'); };
    window.vaultHydrateAttachments = (l) => Promise.resolve(l.map((m) => Object.assign({}, m, { attachmentPayload: 'QUJD' })));
    const pon = async (horas, x) => { const i = 'msg_' + (Date.now() - horas * 3600000 + (++k) * 1000) + '_' + k.toString(36).padStart(6, '0'); await V.vaultAppendMessage(NC, Object.assign({ msgId: i, content: '', timestamp: Number(i.slice(4, 17)), _own: true, status: 'sent', senderNexoId: NA, attachmentType: 'image', attachmentPayload: 'QUJD', attachmentMeta: {} }, x)); return i; };
    // F-80b (regla 5, dueño 23-12): un archivo solo se vuelve a ofrecer en sus primeras 24 h; el de 30 h no sale ni se da por entregado
    const viejo = await pon(30), sinEl = await pon(6), una = await pon(6, { attachmentMeta: { once: true } }), hecho = await pon(6);
    await V.vaultSetMessageFields(NC, sinEl, { attMissing: true }); s._done.set(hecho, Date.now());
    const seis = []; for (let j = 5; j >= 0; j--) seis.push(await pon(j === 0 ? 1 : 3));
    const compara = async () => { const l = (await V.vaultLoadMessages(NC)).map((m) => ({ id: m.msgId, ts: m.timestamp, m })); s._syncHasIt(NC, l, DEVB); await sleep(300); };
    llamada = true; const f0 = () => {}; bi._callHeldSync = new Map([[NC, f0]]); await compara(); const respeta = bi._callHeldSync.get(NC) === f0; bi._callHeldSync.clear();
    await compara(); const fn = bi._callHeldSync.get(NC), dl = dado.length; if (fn) fn(DEVB); const vuelve = dado.slice(dl).includes('luego'); llamada = false;
    r.D8_confirmados = [sinEl, una, hecho].map((i) => dado.includes(i + ':delivered')); r.D8_sin_falso = !seis.some((i) => dado.includes(i + ':delivered'));
    await compara(); const v1 = sale.length; await compara(); await compara();
    r.D8_salen = [v1, sale.length, new Set(sale).size]; r.D8_llamada = [respeta, vuelve];
    r.D8_viejo = !sale.includes(viejo) && !dado.includes(viejo + ':delivered');
    r.D8 = r.D8_viejo && r.D8_confirmados.every(Boolean) && r.D8_sin_falso && r.D8_salen.join() === '5,6,6' && respeta && vuelve;
  }
  r.resultado = r.vuelta && r.otras && r.D1 && r.D2 && r.D3 && r.D4 && r.D5 && r.D6 && r.D7 && r.D8 ? 'OK' : 'FALLO';
  ol('SYNCDIF ' + JSON.stringify(r)); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { ol('SYNCDIF ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) })); process.exit(1); });
