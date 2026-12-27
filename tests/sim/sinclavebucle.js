// F-17 S1 (diagnóstico real: «Sin clave pública… el mensaje queda pendiente» en bucle cada ~5 s con 6 contactos, sin espera creciente).
// El freno P6c (espera 5 s → 5 min por contacto, p6csinclave.js) tenía un hueco: con un contacto «e1» (clave aceptada, sigue en el protocolo 1,
// falta su paquete del 2) alcanzable por Bluetooth, el sondeo de 5 s acababa sin subir la espera, y solo el texto corto por _doSend lo apuntaba
// (_e1Note): un texto largo (o un archivo) repetía kx + 5 s de sondeo + la línea en cada vuelta de reenvío, sin tope.
// A tiene 3 contactos sin poder cifrarles y lo suyo ⏳; avisos de camino cada 1 s durante 120 s (en el teléfono llegan sin parar):
//  nxA sin clave, solo internet: un texto corto y uno largo        nxB sin clave, por Bluetooth: un texto corto
//  nxE «e1» por Bluetooth que nunca contesta el kx: un texto largo (> 180: va por trozos) y uno corto
//  C1 líneas «Sin clave pública» ≤ 5 por contacto en 120 s   C2 kx ≤ 5 por contacto en 120 s
//     (calendario esperaKx: cada pedido = 5 s de sondeo + espera 5, 10, 20, 40, 80 s con azar −10 %: pedidos en t≈0, 9,5–10, 24–25, 48–50 y
//      89–95 s; el 6.º caería en t ≥ 166 s → 5 es el tope exacto de 120 s; sin freno son ~20)
//  C3 nunca «!» (todo queda ⏳)
//  C4 llega la clave de nxA (hecho real: _noteSenderKey) → sus dos textos salen en ≤ 1 s aunque su espera siga vigente
//  C5 llega el paquete REAL del protocolo 2 de nxE (_notePeerBundle) → lo suyo sale en ≤ 1 s (el freno no bloquea la entrega)
//  C6 nxB (sigue sin clave) no sale nunca: sin clave no se manda nada
// Uso: node sinclavebucle.js [dir_build]
'use strict';
const { importSrc, buildDir } = require('./srcmod');
const sleep = (ms) => new Promise((res) => setTimeout(res, ms));
const DUR = Number(process.env.SCB_SEG || 120) * 1000, TOPE = 5;

(async () => {
  const r = { prueba: 'sinclavebucle' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const NXA = 'nx1a00000a', NXB = 'nx1b00000b', NXE = 'nx1e00000e', MACB = 'AA:BB:CC:00:00:0B', MACE = 'AA:BB:CC:00:00:0E';
  const TODOS = [NXA, NXB, NXE], devDe = { [NXA]: 'net:' + NXA, [NXB]: MACB, [NXE]: MACE };
  const nxDe = (d) => { const s = String(d || ''); return TODOS.find((nx) => s.toLowerCase().indexOf(nx) >= 0 || s.toUpperCase() === devDe[nx]) || s; };
  const mkPlugin = (disk) => ({ loadFromFile: async ({ filename }) => (filename in disk ? { exists: true, content: disk[filename] } : { exists: false, content: '' }), saveToFile: async ({ filename, content }) => { disk[filename] = content; return { success: true }; } });
  const plugR = mkPlugin({}), plugS = mkPlugin({});
  global.window = { NEXO_E1_SEND_CUTOFF: 1, crypto: globalThis.crypto, Capacitor: { Plugins: { NexoBLE: plugR } }, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return true; } };
  // nxE de verdad (patrón p6csinclave.js): su identidad y su paquete del protocolo 2 salen de una copia aparte de los módulos
  const fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexo-scb-')), SRCV = path.join(buildDir, 'src', 'vault');
  const MLKEM = pathToFileURL(path.join(buildDir, 'node_modules', '@noble', 'post-quantum', 'ml-kem.js')).href;
  fs.writeFileSync(path.join(tmp, 'e2e_crypto.mjs'), fs.readFileSync(path.join(SRCV, 'e2e_crypto.js'), 'utf8').replace(/'(\.\.\/[^']+\.js)'/g, (_, f) => "'" + pathToFileURL(path.join(SRCV, f)).href + "'"));
  fs.writeFileSync(path.join(tmp, 'e2e_ratchet.mjs'), fs.readFileSync(path.join(SRCV, 'e2e_ratchet.js'), 'utf8').replace("'./e2e_crypto.js'", "'./e2e_crypto.mjs'").replace("'@noble/post-quantum/ml-kem.js'", "'" + MLKEM + "'"));
  window.Capacitor.Plugins.NexoBLE = plugS;
  const Sc = await import(pathToFileURL(path.join(tmp, 'e2e_crypto.mjs')).href), Sm = await import(pathToFileURL(path.join(tmp, 'e2e_ratchet.mjs')).href);
  const warn0 = console.warn, log0 = console.log;
  const sinClave = { [NXA]: 0, [NXB]: 0, [NXE]: 0 };
  console.log = () => {};
  console.warn = (...a) => { const m = /Sin clave pública de (\S+?):/.exec(a.join(' ')); if (m) sinClave[nxDe(m[1])] = (sinClave[nxDe(m[1])] || 0) + 1; if (process.env.DBG) warn0(...a); };
  await Sc.initE2E().catch(() => null); await Sm.ratchetInit().catch(() => null);
  const pkS = Sc.e2eMyPublicKey(), bundleS = await Sm.ratchetMyBundle().catch(() => null);
  window.Capacitor.Plugins.NexoBLE = plugR;
  const contactos = [{ nexoId: NXA, name: 'Ana' }, { nexoId: NXB, name: 'Beto' }, { nexoId: NXE, name: 'Eva', publicKey: pkS || 'pk-eva', proto: 1 }];
  window.vaultLoadContacts = () => contactos;
  const LARGO = 'Texto largo de la prueba F-17 S1. '.repeat(8); // 272 caracteres: va por trozos (sendChunkedMessage)
  const mk = (id, nx, txt) => ({ msgId: id, nexoId: nx, content: txt, text: txt, status: 'pending', timestamp: Date.now() - 3 * 3600e3, direction: 'out', isOwn: true });
  const store = [mk('msg_scb_a1', NXA, 'hola'), mk('msg_scb_a2', NXA, LARGO), mk('msg_scb_b1', NXB, 'hola'), mk('msg_scb_e1', NXE, LARGO), mk('msg_scb_e2', NXE, 'hola')];
  window.vaultGetPendingMessages = (nx) => Promise.resolve(store.filter((m) => m.nexoId === nx && (m.status === 'pending' || m.status === 'sending')));
  window.vaultLoadMessages = (nx) => Promise.resolve(store.filter((m) => m.nexoId === nx));
  window.vaultUpdateMessageStatus = (nx, id, st) => { const m = store.find((x) => x.msgId === id); if (m) m.status = st; return Promise.resolve(); };
  const estados = [];
  window.NEXO_updateMessageStatus = (id, st) => estados.push(st);
  const { BleAckSystem } = await importSrc('ui/ble_ack.js');
  { const Rc = await importSrc('vault/e2e_crypto.js'), Rm = await importSrc('vault/e2e_ratchet.js'); await Rc.initE2E().catch(() => null); await Rm.ratchetInit().catch(() => null); }
  const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js');
  const { BLE_MESSAGE_METHODS } = await importSrc('ui/ble_messages.js');
  const { BLE_STATES } = await importSrc('ui/ble_helpers.js').catch(() => ({ BLE_STATES: { READY_TO_CHAT: 'READY_TO_CHAT' } }));
  const kx = { [NXA]: 0, [NXB]: 0, [NXE]: 0 }, salidos = [], enviados = [];
  const cuentaKx = (d) => { const nx = nxDe(d); kx[nx] = (kx[nx] || 0) + 1; };
  const b = Object.assign({}, BLE_KEY_METHODS, BLE_MESSAGE_METHODS, {
    localNexoId: 'nxa0000001', getBLEContacts: () => contactos,
    _macToNexoId: new Map([[MACB, NXB], [MACE, NXE], [MACB.toLowerCase(), NXB], [MACE.toLowerCase(), NXE]]), _nexoIdToMac: new Map([[NXB, MACB], [NXE, MACE]]),
    _sendKx: cuentaKx, _sendKxRouted: cuentaKx, // nadie contesta el kx
    _noteWakePending: () => {}, _outboxNote: () => {}, _callRadioHold: () => false, _isMsgInFlight: () => false,
    _resolveDeviceIdForNexoId: (nx) => devDe[nxDe(nx)] || null, _getDeviceState: () => ({ state: (BLE_STATES && BLE_STATES.READY_TO_CHAT) || 'READY_TO_CHAT' }),
    _markHiddenQuiet: () => {}, relay: null, net: null, lan: null, linkOf: (nx) => (nxDe(nx) === NXA ? 'internet' : 'bluetooth'),
  });
  const ack = new BleAckSystem(b);
  b.ackSystem = ack;
  // «sale» = ya tiene a quién cifrar. La clave de nxA llega ya con sesión del protocolo 2 lista (lo que hace _target cuando la tiene);
  // la de nxE es real (su paquete). Lo que se mide es el calendario del pedido de clave, no el cifrado.
  const tg = ack._target.bind(ack);
  ack._target = (d, dst) => (contactos[0].publicKey && nxDe(dst || d) === NXA ? { nx: NXA, key: contactos[0].publicKey, proto: 2 } : tg(d, dst));
  const epk = ack._ensurePeerKey.bind(ack);
  ack._ensurePeerKey = (...a) => epk(...a).then((t) => { salidos.push({ at: Date.now(), nx: t && t.nx }); return t; });
  // lo que llegara a la radio (solo puede pasar con clave: _ensurePeerKey resuelto y sellado)
  ack._sendWithRetryRaw = (d) => { enviados.push(nxDe(d)); return Promise.resolve({}); };
  // el texto largo entra por el sendChunkedMessage REAL (pide la clave y sella); solo se corta lo ya sellado (_fromPrep), que iría a la radio
  const scm = ack.sendChunkedMessage.bind(ack);
  ack.sendChunkedMessage = (d, c, m, id, seq, prep) => { if (!prep) return scm(d, c, m, id, seq); enviados.push(nxDe(d)); return Promise.resolve({}); };
  window.bleInterface = b;
  const t0 = Date.now();
  const tick = setInterval(() => { TODOS.forEach((nx) => { try { b._resendPendingMessages(nx); } catch (e) {} }); }, 1000);
  await sleep(DUR);
  clearInterval(tick);
  r.seg = Math.round((Date.now() - t0) / 1000);
  r.lineas = Object.assign({}, sinClave); r.kx = Object.assign({}, kx);
  TODOS.forEach((nx) => {
    const n = nx === NXA ? 'A_sin_clave_internet' : nx === NXB ? 'B_sin_clave_bluetooth' : 'E_e1_bluetooth';
    ok('C1_lineas_con_tope_' + n, sinClave[nx] <= TOPE, 'líneas=' + sinClave[nx] + ' en ' + r.seg + ' s (tope ' + TOPE + ')');
    ok('C2_kx_con_tope_' + n, kx[nx] <= TOPE, 'kx=' + kx[nx] + ' en ' + r.seg + ' s (tope ' + TOPE + ')');
  });
  ok('C2b_el_pedido_no_se_corta', TODOS.every((nx) => kx[nx] >= 1), JSON.stringify(kx)); // espaciado, no cerrado
  ok('C3_nunca_falla', !estados.includes('failed'), estados.join(','));
  ok('C6a_sin_clave_no_sale_nada', enviados.length === 0 && salidos.length === 0, 'enviados=' + enviados.join(','));
  // que no quede ninguna vuelta ni sondeo de 5 s en marcha (vería la clave sin el hecho)
  await sleep(12000);
  // C4: llega la clave de nxA por el camino real del hecho; nadie llama a mano al reenvío
  const esperaA = !!(b._kxWaitOf && b._kxWaitOf(NXA)); r.espera_vigente_A = esperaA;
  const tc = Date.now();
  b._noteSenderKey(NXA, 'pk-ana');
  for (let i = 0; i < 20 && salidos.filter((x) => x.nx === NXA).length < 2; i++) await sleep(50);
  const sa = salidos.filter((x) => x.nx === NXA);
  ok('C4_A_sale_al_llegar_su_clave', sa.length >= 2 && sa[1].at - tc <= 1000, 'salidos=' + sa.length); // (la clave de A es de mentira: se mide que ya tiene a quién cifrar, no el sellado)
  // C5: llega el paquete REAL del protocolo 2 de nxE (_notePeerBundle → _markProto2 + _kxGot)
  await sleep(300);
  const tb = Date.now();
  const okb = pkS && bundleS ? await b._notePeerBundle(NXE, bundleS) : false;
  for (let i = 0; i < 20 && salidos.filter((x) => x.nx === NXE).length < 2; i++) await sleep(50);
  const se = salidos.filter((x) => x.nx === NXE);
  ok('C5_E_sale_al_llegar_su_paquete', !!okb && se.length >= 2 && se[1].at - tb <= 1000 && enviados.filter((x) => x === NXE).length >= 2, 'paquete=' + okb + ' salidos=' + se.length + ' enviados=' + enviados.join(','));
  ok('C6b_B_sigue_sin_salir', !enviados.includes(NXB) && !salidos.some((x) => x.nx === NXB), 'enviados=' + enviados.join(','));
  console.warn = warn0; console.log = log0;
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SINCLAVEBUCLE ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('SINCLAVEBUCLE ' + JSON.stringify({ prueba: 'sinclavebucle', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
