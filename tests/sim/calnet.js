// Fase 1b (29-11, contrato B.4 y D.3 1b): EL CALENDARIO MANDA EN LO QUE SALE POR INTERNET (src/net/net_cal.js).
// Caso real (23:33 del 27-11): 2 textos pendientes y volver a la app 8 veces = ~70 sobres; los relés contestaban «rate-limited: too many gift
// wraps» y luego «banned». Cada mecanismo que reintenta (acuse corto, vuelta de pendientes, red de seguridad…) subía OTRO sobre del mismo
// mensaje aunque un relé que el contacto lee ya lo tuviera. Ahora todos pasan por la compuerta de net.send:
//  C1  un mensaje que un relé aceptó (✓ GUARDADO) no se vuelve a subir aunque se pida 6 veces más (cada «envío» se resuelve sin mandar nada);
//  C2  lo que no es un mensaje (una confirmación ✓✓) no pasa por la compuerta; el mismo id a OTRO contacto (grupo) es otro mensaje;
//  C3  tras su ✓✓ tampoco se sube más;
//  C4  causa APP: aparece con su app abierta (saludo) y lleva ≥ 8 s guardado sin ✓✓: UN sobre nuevo, sin toque FCM (está despierto); con otro saludo, ninguno más;
//      el saludo de su parte nativa no cuenta;
//  C5  causa LISTA_NUEVA: anuncia que ya no lee donde quedó: se sube donde lee ahora;
//  C6  causa RELE_PERDIO (F3): a los 10 min se pide por id; si el relé lo tiene, nada; si lo perdió, sale otra vez;
//  C7  causa USUARIO: «Reintentar» a mano abre la compuerta una vez;
//  C8  si ningún relé lo guardó (rechazo), no está guardado: el reintento sí sale;
//  C9  sobrevive al reinicio de la app (se guarda con el estado de la red);
//  C10 lo que subió la parte nativa con la app oculta se une como guardado: la app no lo sube otra vez;
//  C12 testigo (escenario 21): mientras un sobre está en vuelo la app dice cuánto debe esperarla el nativo; al terminar, 0;
//  C11 el diagnóstico dice cuántos guardados sin ✓✓ hay, cuántos sobres repetidos se frenaron y las causas;
//  C13 (02-12, diag. S23 05:22) causa SINCRO: la sincronía demostró que el otro NO tiene un mensaje con ✓✓: sale UN sobre (antes «ya tiene
//      ✓✓: no se sube otro sobre» y la pérdida no se reparaba); otra sincronía enseguida no sube otro.
// Contraprueba (build anterior): C1 falla (7 sobres).
// Uso: node calnet.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const { NostrRelay } = require('./nostr_relay');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

(async () => {
  const r = { prueba: 'calnet' };
  let refuse = null;
  const seen = [];
  const mkRelay = () => new NostrRelay({ refuse: (ev) => { if (ev.kind !== 22242) seen.push(ev); return refuse; } });
  const rel0 = mkRelay(), rel1 = mkRelay();
  const R0 = await rel0.start(), R1 = await rel1.start();
  global.window = { NEXO_NET_RELAYS: [R0, R1], NEXO_SPARE_RELAYS: [], NEXO_NO_JOIN: true };
  const { NetLink } = await importSrc('net/net_link.js');
  const A = 'nxa0000001', B = 'nxb0000002', C = 'nxc0000003';
  const contacts = [B, C].map((id) => ({ nexoId: id, publicKey: 'PK-' + id, nt: 1 }));
  const kraw = new Uint8Array(32).fill(7);
  const aes = await crypto.subtle.importKey('raw', kraw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  const nuevo = async (state) => {
    const net = new NetLink({ localNexoId: A, getBLEContacts: () => contacts, _onNetPayload: () => {} });
    if (state) net.state = state;
    net._saveState = () => {}; net._wk = 0; net._wake = () => { net._wk++; }; net._hello = () => {}; net._helloAll = () => {}; net._presTick = () => {}; net._presPublish = async () => false; /* 06-12: el aviso de presencia no es del calendario (traficoreles/presenciae2e) */
    [B, C].forEach((id) => net.pairs.set(id, { pub: 'PK-' + id, kraw, aes }));
    net._connect(R0); net._connect(R1);
    for (let i = 0; i < 100 && [...net.relays.values()].filter((x) => x.open).length < 2; i++) await sleep(50);
    return net;
  };
  let net = await nuevo();
  let salt = 0;
  const chat = (id) => JSON.stringify({ v: 1, type: 'chat', msgId: id, from: A, content: 'cifrado-' + (++salt) }); // cada reintento se cifra de nuevo: otro texto, el mismo id
  const ack = (id) => JSON.stringify({ v: 1, type: 'ack', msgId: id, from: A, ts: ++salt });
  const send = (to, p, o) => net.send(to, p, o).then(() => true, (e) => String((e && e.message) || e));
  const ids = () => new Set(seen.map((e) => e.id)).size;   // sobres distintos (el mismo evento en 2 relés cuenta uno)
  const cuenta = async (fn) => { const n0 = ids(); const res = await fn(); await sleep(250); return { res, n: ids() - n0 }; };
  const estado = (nx, id) => { const x = net._cal().get(nx + '|' + id); return x ? x.estado : null; };
  const viejo = (nx, id, ms) => { net._cal().get(nx + '|' + id).guardadoAt -= ms; };

  // C1
  let x = await cuenta(async () => { const out = [await send(B, chat('m1'))]; for (let i = 0; i < 6; i++) out.push(await send(B, chat('m1'))); return out; });
  r.C1_sobres = x.n;
  if (process.env.CONTRA) { console.log('CALNET_CONTRA ' + JSON.stringify({ sobres: x.n })); process.exit(x.n === 1 ? 1 : 0); }
  r.C1 = x.n === 1 && x.res.every((v) => v === true) && estado(B, 'm1') === 'GUARDADO';

  // C2
  x = await cuenta(async () => [await send(B, ack('m9')), await send(B, ack('m9')), await send(C, chat('m1'))]);
  r.C2 = x.n === 3 && x.res.every((v) => v === true);

  // C3
  net.calAcuse('m1');
  x = await cuenta(() => send(B, chat('m1')));
  r.C3 = x.n === 0 && x.res === true && estado(B, 'm1') === 'ENTREGADO' && estado(C, 'm1') === 'ENTREGADO';

  // C4
  await send(B, chat('m2'));
  x = await cuenta(async () => { net._deliver(B, { h: 1, t: Date.now(), w: 1 }); await sleep(200); });
  const pronto = x.n;                                   // lleva < 8 s guardado: nada
  viejo(B, 'm2', 9000);
  x = await cuenta(async () => { net._deliver(B, { h: 1, r: 1, t: Date.now(), w: 0 }); await sleep(200); });
  const nativo = x.n;                                   // saludo de su parte nativa: nada
  const wk0 = net._wk;
  x = await cuenta(async () => { net._deliver(B, { h: 1, t: Date.now(), w: 1 }); await sleep(300); });
  const app = x.n;
  const toques = net._wk - wk0;                         // acaba de saludar: está despierto, el sobre nuevo va SIN toque FCM
  viejo(B, 'm2', 9000);
  x = await cuenta(async () => { net._deliver(B, { h: 1, t: Date.now() + 1, w: 1 }); await sleep(300); });
  r.C4_datos = { pronto, nativo, app, otra: x.n, toques };
  r.C4 = pronto === 0 && nativo === 0 && app === 1 && toques === 0 && x.n === 0 && estado(B, 'm2') === 'GUARDADO';

  // C5
  net._deliver(B, { h: 1, t: Date.now() + 2, w: 1, lr: [R0], lv: 1 });
  await sleep(100);
  const n0R1 = seen.length;
  await send(B, chat('m3'));
  await sleep(200);
  const dondeM3 = ((net._calX.get(B + '|m3') || {}).urls || []).slice();
  x = await cuenta(async () => { net._deliver(B, { h: 1, t: Date.now() + 3, w: 1, lr: [R1], lv: 2 }); await sleep(400); });
  r.C5_datos = { donde: dondeM3, sobres: x.n, ahora: (net._calX.get(B + '|m3') || {}).urls };
  r.C5 = Array.isArray(dondeM3) && dondeM3.join() === R0 && x.n >= 1 && ((net._calX.get(B + '|m3') || {}).urls || []).indexOf(R1) >= 0;
  net.state.peerLee = {};

  // C6
  await send(B, chat('m4'));
  await sleep(200);
  viejo(B, 'm4', 11 * 60000);
  const c6a = await net.calCheck(Date.now());
  viejo(B, 'm4', 60 * 60000);
  const ev4 = net._calX.get(B + '|m4').ev;
  [rel0, rel1].forEach((rl) => { rl.events = rl.events.filter((e) => e.id !== ev4); });
  x = await cuenta(async () => { const v = await net.calCheck(Date.now()); await sleep(300); return v; });
  r.C6_datos = { primera: c6a, segunda: x.res, sobres: x.n };
  r.C6 = c6a === 'esta' && x.res === 'perdido' && x.n === 1 && estado(B, 'm4') === 'GUARDADO';

  // C7
  await send(B, chat('m5'));
  net.calForzar(B, 'm5');
  x = await cuenta(async () => [await send(B, chat('m5')), await send(B, chat('m5'))]);
  r.C7 = x.n === 1;

  // C8
  refuse = 'error: sin sitio';
  x = await cuenta(() => send(B, chat('m6')));
  const noGuardado = x.res !== true && estado(B, 'm6') !== 'GUARDADO';
  refuse = null;
  x = await cuenta(() => send(B, chat('m6')));
  r.C8 = noGuardado && x.n === 1 && x.res === true && estado(B, 'm6') === 'GUARDADO';

  // C13
  const c13n = net.calSincro(B, ['m1'], Date.now());
  x = await cuenta(async () => [await send(B, chat('m1')), await send(B, chat('m1'))]);
  const c13a = x.n;
  net.calAcuse('m1');
  const c13again = net.calSincro(B, ['m1'], Date.now());
  x = await cuenta(() => send(B, chat('m1')));
  r.C13 = c13n === 1 && c13a === 1 && c13again === 0 && x.n === 0;

  // C10 (antes de reiniciar, para que también se guarde)
  net.calNativo([{ id: 'n1', nx: B, ok: true, okAt: Date.now() - 5000 }, { id: 'n2', nx: B, ok: true, okAt: 0 }]);
  x = await cuenta(async () => [await send(B, chat('n1')), await send(B, chat('n2'))]);
  r.C10 = x.n === 1 && estado(B, 'n1') === 'GUARDADO';

  // C11
  const line = net.calLine();
  r.diag = line;
  r.C11 = /Calendario de internet: \d+ guardado\(s\) sin ✓✓/.test(line) && /frenados \d+/.test(line) && /APP ×1/.test(line) && /RELE_PERDIO ×1/.test(line) && /USUARIO ×1/.test(line) && /SINCRO ×1/.test(line) && /LISTA_NUEVA ×\d/.test(line);

  // C12 (testigo, escenario 21: la app se oculta a mitad de un envío): mientras el sobre está en vuelo, el nativo debe esperar
  let hold = null;
  refuse = null;
  const lento = net._publishOwn.bind(net);
  net._publishOwn = function() { hold = net.calEnVuelo(B, 'm8'); return lento.apply(net, arguments); };
  await send(B, chat('m8'));
  net._publishOwn = lento;
  r.C12_datos = { en_vuelo_ms: hold, despues: net.calEnVuelo(B, 'm8') };
  r.C12 = hold > 5000 && hold <= 15000 && net.calEnVuelo(B, 'm8') === 0 && net.calEnVuelo(B, 'no-existe') === 0;

  // C14 (F-80b, regla 6; lectura en frío 23-12): guardados hace 4 días sin ✓✓ y el otro abre su app: el texto ya no sale (se ve «no enviado»), pero una
  // acción oculta (eliminar para todos) y la copia de un grupo sí: no tienen burbuja donde decir que no llegaron
  const h4 = Date.now() - 4 * 86400000, t4 = 'msg' + h4 + 'aaa', o4 = 'msg' + h4 + 'bbb', g4 = 'gm' + h4 + 'ccc_b0000002';
  for (const i of [t4, o4, g4]) { await send(B, chat(i)); viejo(B, i, 4 * 86400000); }
  global.window.vaultLoadMessages = async () => [{ msgId: t4 }, { msgId: o4, hidden: true }, { msgId: g4, hidden: true }].map((m) => Object.assign({ _own: true, status: 'sent' }, m));
  const van = [], rs = net._calResend; net._calResend = (k) => { van.push(k.split('|')[1]); };
  await net.calContactoApp(B, Date.now());
  net._calResend = rs; delete global.window.vaultLoadMessages;
  r.C14_datos = van.map((i) => ({ [t4]: 'texto', [o4]: 'oculta', [g4]: 'grupo' })[i] || i);
  r.C14 = !van.includes(t4) && van.includes(o4) && van.includes(g4);

  // C15: tampoco por otra causa: B anuncia que lee en otro sitio y el texto de hace 4 días no se vuelve a subir; el oculto sí
  net._deliver(B, { h: 1, t: Date.now() + 3, w: 1, lr: [R0, R1], lv: 1 }); await sleep(100);
  const t5 = 'msg' + (h4 + 5) + 'ddd', o5 = 'msg' + (h4 + 5) + 'eee';
  for (const i of [t5, o5]) await send(B, chat(i));
  global.window.vaultLoadMessages = async () => [{ msgId: t5 }, { msgId: o5, hidden: true }].map((m) => Object.assign({ _own: true, status: 'sent' }, m));
  const sale = [], os = net.send; net.send = function(nx, p) { sale.push((/"msgId":"([^"]+)"/.exec(p) || [])[1]); return Promise.resolve(); };
  [t5, o5].forEach((i) => net._calResend(B + '|' + i, false, 'LISTA_NUEVA')); await sleep(300);
  net.send = os; delete global.window.vaultLoadMessages;
  r.C15_datos = sale.map((i) => ({ [t5]: 'texto', [o5]: 'oculta' })[i] || i); r.C15 = !sale.includes(t5) && sale.includes(o5);

  // C9
  const guardado = JSON.parse(JSON.stringify(net.state));
  try { net.relays.forEach((rr) => { if (rr.ws) { rr.ws.onclose = null; rr.ws.close(); } }); clearInterval(net._timer); } catch (e) {}
  net = await nuevo(guardado);
  x = await cuenta(async () => [await send(B, chat('m6')), await send(B, chat('n1')), await send(B, chat('m7'))]);
  r.C9_datos = { guardados: (guardado.cal || []).length, sobres: x.n };
  r.C9 = (guardado.cal || []).length >= 4 && x.n === 1;

  r.resultado = ['C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7', 'C8', 'C9', 'C10', 'C11', 'C12', 'C13', 'C14', 'C15'].every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CALNET ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CALNET {"resultado":"FALLO","error":' + JSON.stringify(String(e && e.stack)) + '}'); process.exit(1); });
