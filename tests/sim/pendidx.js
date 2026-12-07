// MULTITUD / EDC (docs/EDC_LIMITES.md cambio 3, 07-12): ÍNDICE DE PENDIENTES por contacto. ANTES, para saber a quién le debo algo, la
// app leía del disco el historial ENTERO de CADA contacto (`_flushAllPendingMessages`) al abrir, al volver a primer plano, al volver la
// red o el Bluetooth y al deslizar para actualizar; y el repaso de Jump (`relay._periodic` → `_lostPeersWithPending`) cada 30 s el de
// cada contacto perdido. Con la libreta de un EDC (cientos de contactos agregados en el evento) eso es leer TODO cada vez (estudio:
// 120 MB en 65 s, lag de ~10 s). AHORA un índice (`vault_pend_idx.js`, archivo `nexo_pend_idx.json`) dice qué chats tienen algo mío
// sin entregar; solo se leen esos. Si el índice falta, no se lee o tiene más de 24 h, se lee todo como antes (una vez) y se rehace.
// A (app real en jsdom, sin nadie cerca) con C contactos, cada uno con su historial en el formato del vault; P1–P3 con algo mío
// pendiente (P3 «falló»). Se cuentan las lecturas de archivos de historial (nexo_vault_msgs_v2_*):
//  I1  1.er arranque (sin índice): encuentra P1–P3 (como antes; aquí sí lee todo);
//  I2  volver a primer plano: lee ≤ 12 archivos de historial (antes: todos otra vez);
//  I3  2.º arranque (con índice): ≤ 12 lecturas y encuentra P1–P3;
//  I4  lo nuevo cuenta y no se pierde ni si la app muere: un texto pendiente a Q (y P1 entregado) y la app «muere» al momento →
//      3.er arranque encuentra P2, P3 y Q (no P1) leyendo poco;
//  I5  índice roto (no es JSON) → lee todo (como antes) y encuentra P2, P3 y Q;   I6  índice de hace > 24 h → lo mismo.
// Uso: node pendidx.js <dir_build> [--c=300]
'use strict';
const fs = require('fs');
const path = require('path');
const nodeCrypto = require('crypto');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const cArg = process.argv.find((a) => a.startsWith('--c='));
const C = cArg ? Number(cArg.split('=')[1]) : 300;
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, ioDelay: 2, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
const T0 = Date.now();
const ts = () => String(((Date.now() - T0) / 1000).toFixed(1)).padStart(6) + 's';
let _rnd = 4242; const rnd = () => { _rnd = (_rnd * 1664525 + 1013904223) >>> 0; return _rnd / 4294967296; };
const B36 = '0123456789abcdefghijklmnopqrstuvwxyz';
const nxId = () => 'nx' + Array.from({ length: 8 }, () => B36[Math.floor(rnd() * 36)]).join('');
const ME = 'nxaaaa0001';
const RE_MSG = /^nexo_vault_msgs_v2_/;

function genMsgs(cid, n, pend) {
  const out = [], now = Date.now();
  for (let i = 0; i < n; i++) {
    const own = i % 2 === 0, id = 'msg_' + (now - (n - i) * 60000) + '_' + cid.slice(-4) + i;
    out.push({ msgId: id, messageId: id, text: 'hola ' + i, content: 'hola ' + i, senderNexoId: own ? ME : cid, timestamp: now - (n - i) * 60000, seq: i + 1, status: own ? 'read' : 'delivered', _own: own, type: 'text' });
  }
  if (pend) { const m = out[out.length - 1]; m.status = pend; m.text = m.content = 'pendiente para ' + cid; }
  return out;
}

async function boot(name, files) {
  const native = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts);
  const radio = new Radio(); radio.add(native);
  files.forEach((v, k) => native.files.set(k, v));
  const io = { msg: 0, idx: 0, all: 0, cids: new Set() };
  native.calls = { push(c) { if (!c || c.name !== 'loadFromFile') return; io.all++; const f = String(c.args.filename || ''); if (RE_MSG.test(f)) { io.msg++; io.cids.add(f.slice(19, 29)); } if (f === 'nexo_pend_idx.json') io.idx++; }, length: 0, filter() { return []; }, slice() { return []; }, forEach() {}, map() { return []; }, some() { return false; }, find() { return undefined; } };
  native.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${ts()} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 260))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; win.NEXO_NET_RELAYS = []; win.NEXO_SPARE_RELAYS = []; win.NEXO_OWN_RELAYS = []; },
  });
  const win = dom.window;
  for (let i = 0; i < 150 && !(win.NEXO && win.NEXO.initialized && win.bleInterface); i++) await sleep(100);
  return { name, native, win, io, dom };
}
// los contactos que el reenvío global vio con algo pendiente (línea «<nx> tiene N pending» de _flushAllPendingMessages)
const vistos = (name, desde) => new Set(logs.slice(desde).filter((l) => l.includes('[' + name + ']')).map((l) => { const m = /\] log: \[BLEInterface\] (nx[0-9a-z]{8}) tiene \d+ pending/.exec(l); return m && m[1]; }).filter(Boolean));
const igual = (s, arr) => s.size === arr.length && arr.every((x) => s.has(x));
const snap = (p) => new Map(p.native.files);
const close = (p) => { try { p.win.close(); } catch (e) {} };

(async () => {
  const r = { prueba: 'pendidx', build: path.basename(buildDir), contactos: C };
  const files = new Map();
  files.set('nexo_advertising_id.json', JSON.stringify({ nexoId: ME.toUpperCase(), createdAt: Date.now() - 86400000 * 30 }));
  const contacts = [], P = [];
  for (let i = 0; i < C; i++) {
    const e = nodeCrypto.createECDH('prime256v1'); e.generateKeys();
    const id = nxId(), pend = i === 7 ? 'pending' : i === 120 ? 'pending' : i === 250 % C ? 'failed' : null;
    const msgs = genMsgs(id, 25, pend);
    if (pend) P.push(id);
    contacts.push({ nexoId: id, deviceUUID: id, name: 'Persona ' + i, publicKey: e.getPublicKey().toString('base64'), addedAt: Date.now() - 86400000, lastSeen: Date.now() - 3600000, lastMessageAt: msgs[msgs.length - 1].timestamp, lastMessage: 'hola' });
    files.set('nexo_vault_msgs_v2_' + id + '.idx.json', JSON.stringify({ v: 3, ctr: 0, blocks: [], savedAt: Date.now() }));
    files.set('nexo_vault_msgs_v2_' + id + '.json', JSON.stringify({ messages: msgs, savedAt: Date.now() }));
  }
  files.set('nexo_vault_contacts.json', JSON.stringify({ contacts, savedAt: Date.now() }));
  const [P1, P2, P3] = P;
  const Q = contacts[40].nexoId;

  // I1: primer arranque, sin índice
  let L = logs.length;
  let A = await boot('A1', files);
  await sleep(9000);
  r.I1_lecturas_arranque = A.io.msg;
  r.I1_encuentra_P = igual(vistos('A1', L), P);
  try { r.dato_indice_I1 = A.win.vaultPendIdxInfo ? A.win.vaultPendIdxInfo() : null; } catch (e) {}
  r.dato_chats_leidos_I1 = A.io.cids.size;
  // I2: volver a primer plano (lo de siempre: reenvío global a los 1,5 s)
  const io2 = A.io.msg; L = logs.length;
  A.win.bleInterface._lastResumeAt = 0; A.win.bleInterface._onAppResumed('prueba');
  await sleep(4000);
  r.I2_lecturas_volver = A.io.msg - io2;
  r.I2_ok = r.I2_lecturas_volver <= 12 && igual(vistos('A1', L), P);
  // el repaso de Jump (contactos perdidos con algo pendiente): dato
  const io2b = A.io.msg;
  try { A.win.bleInterface.relay._periodic(); } catch (e) {}
  await sleep(1500);
  r.dato_lecturas_repaso_jump = A.io.msg - io2b;
  await sleep(2500); // (el índice se guarda agrupado)
  const f2 = snap(A); close(A);

  // I3: segundo arranque, con índice
  L = logs.length;
  A = await boot('A2', f2);
  await sleep(9000);
  r.I3_lecturas_arranque = A.io.msg;
  r.I3_ok = r.I3_lecturas_arranque <= 12 && igual(vistos('A2', L), P);
  // I4: algo nuevo pendiente a Q, P1 entregado, y la app muere AL MOMENTO
  const msgQ = { msgId: 'msg_' + Date.now() + '_q', messageId: 'msg_' + Date.now() + '_q', text: 'nuevo para Q', content: 'nuevo para Q', senderNexoId: ME, timestamp: Date.now(), seq: 99, status: 'pending', _own: true, type: 'text' };
  await A.win.vaultAppendMessage(Q, msgQ);
  const p1msgs = await A.win.vaultLoadMessages(P1), p1m = p1msgs.find((m) => m.status === 'pending');
  await A.win.vaultUpdateMessageStatus(P1, p1m.msgId, 'delivered');
  await sleep(400); // (el vivo de P1 se escribe a los 300 ms; el índice, si baja, puede ir después: muere antes)
  const f3 = snap(A); close(A);
  L = logs.length;
  A = await boot('A3', f3);
  await sleep(9000);
  r.I4_lecturas_arranque = A.io.msg;
  const v4 = vistos('A3', L);
  r.I4_vistos = [...v4].map((x) => (x === P1 ? 'P1' : x === P2 ? 'P2' : x === P3 ? 'P3' : x === Q ? 'Q' : x));
  r.I4_ok = r.I4_lecturas_arranque <= 15 && igual(v4, [P2, P3, Q]);
  await sleep(2500);
  const f4 = snap(A); close(A);

  // I5: índice roto → todo, como antes
  const f5 = new Map(f4); if (f5.has('nexo_pend_idx.json')) f5.set('nexo_pend_idx.json', '{roto');
  L = logs.length;
  A = await boot('A5', f5);
  await sleep(9000);
  r.I5_lecturas_arranque = A.io.msg;
  r.I5_ok = igual(vistos('A5', L), [P2, P3, Q]);
  close(A);
  // I6: índice de hace más de 24 h → todo otra vez
  const f6 = new Map(f4);
  try { const o = JSON.parse(f6.get('nexo_pend_idx.json')); o.at = Date.now() - 25 * 3600000; f6.set('nexo_pend_idx.json', JSON.stringify(o)); } catch (e) {}
  L = logs.length;
  A = await boot('A6', f6);
  await sleep(9000);
  r.I6_lecturas_arranque = A.io.msg;
  r.I6_ok = igual(vistos('A6', L), [P2, P3, Q]) && r.I6_lecturas_arranque >= C;
  close(A);

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const fails = ['I1_encuentra_P', 'I2_ok', 'I3_ok', 'I4_ok', 'I5_ok', 'I6_ok'].filter((k) => r[k] !== true);
  if (r.errores.length) fails.push('errores');
  r.resultado = fails.length ? 'FALLO' : 'OK';
  if (fails.length) r.fallan = fails;
  console.log('PENDIDX ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_pendidx.txt'), logs.join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_pendidx.txt'), logs.join('\n')); process.exit(1); });
