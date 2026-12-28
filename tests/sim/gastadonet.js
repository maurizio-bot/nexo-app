// F-230 por internet (diag. del dueño 27-12 15:18, 3964): dos textos con 39 h y 11 h sin ✓✓, los dos en línea. B lo abrió y su app murió antes de guardarlo:
// la clave ya se gastó y esa copia no se abre otra vez. Daba vueltas porque
//  (1) B no decía nada de un texto corto repetido que no tiene: ni ✓✓ ni pedirlo;
//  (2) A reenviaba «un envío más» con el MISMO sobre ya gastado, y a todo intento recién sellado la compuerta le contestaba «ya está guardado donde él lee»;
//  (3) la sincronía «sr» gastaba en eso la espera del mensaje, y la comparación, que sí sabe que a B le falta, decía «ya reenviado: espera», cada vez más.
// Casos: corto · cortoviejo y largoviejo: 26 h después y con las dos apps abiertas de nuevo (lo que ya estaba atorado al actualizar): B lo pide UNA vez y entra
//  audio      una nota de voz cuyo aviso B abrió y no apuntó: igual
//  callado: como cortoviejo, pero B no lo pide (una versión de antes): lo destraba A con la comparación
//  actualiza  el caso real: se atora con la versión vieja (NEXO_VIEJA=<build de la 3964>, sellos y memoria de entonces), sigue atorado con ella y entra al
//             actualizar los dos. soloA: actualiza solo quien lo mandó. Sin NEXO_VIEJA (el CI) no se corre
//  guardado   lo contrario: un texto y una nota de voz que B SÍ tiene llegan repetidos 40 veces, también tras reiniciar: ni un pedido, ni un reenvío, ni otra
//             copia; solo su ✓✓
//  unpedido   quien lo mandó no está: un solo pedido en espera; otro solo si falta algo más
//  grupo      un mensaje de grupo, igual
//  grupovisto (F-244, diag. 3981: «reenvío 0 mensaje(s) (2 pedidos)»): igual, pero el teléfono de B ya le había dado la ✓✓ a A sin poder leerlo (su parte
//             nativa confirma antes que la app). A contestaba 0 y solo quedaba la sincronía del grupo, que lo mete sin aviso y como leído, y un archivo de
//             más de 200 KB no lo trae. Ahora B lo pide una vez y entra como mensaje; lo interno del grupo (sin texto) ya atendido no se repite
//  hecho: una acción oculta ya atendida, cuyo ✓✓ se perdió, vuelve tras reiniciar B: se confirma sin pedirla ni hacerla otra vez
// Uso: node gastadonet.js <dir_build> <caso>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');
let SKEW = 0;

let buildDir = path.resolve(process.argv[2]); // cambia al actualizar (caso actualiza)
const opts = { readsContentFallback: true, retain: ['onPayloadReceived', 'onLanMessage', 'onLanUp', 'onLanDown'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noL2: true, noTor: true };
let RELAYS = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  native.listeners = new Map();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { const D = win.Date, n0 = D.now; D.now = () => n0.call(D) + SKEW;  if (RELAYS) win.NEXO_NET_RELAYS = RELAYS; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
async function openChatWith(p, name) {
  let row; for (let i = 0; i < 300 && !row; i++) { row = Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-row')).find((r) => (r.querySelector('.ble-contact-name') || {}).textContent === name); if (!row) await sleep(100); }
  click(p.win, row); await sleep(600); return !!row;
}
function sendText(p, t) { const i = p.win.document.getElementById('message-input'); i.value = t; i.dispatchEvent(new p.win.Event('input', { bubbles: true })); click(p.win, p.win.document.getElementById('send-btn')); }
const wait = async (c, s) => { const t0 = Date.now(); for (let i = 0; i < s * 5; i++) { if (await c()) return Math.round((Date.now() - t0) / 100) / 10; await sleep(200); } return null; };


(async () => {
  const caso = process.argv[3] || 'largo', r = { prueba: 'gastadonet', caso }, MSGF = /^nexo_vault_msgs_v2_/;
  const nueva = buildDir, VIEJA = process.env.NEXO_VIEJA && path.resolve(process.env.NEXO_VIEJA);
  const DOS = caso === 'actualiza' || caso === 'soloA';
  if (DOS) { if (!VIEJA || !fs.existsSync(path.join(VIEJA, 'dist'))) { console.log('GASTADONET ' + JSON.stringify(Object.assign(r, { resultado: 'OK', nota: 'sin NEXO_VIEJA: no se corre' }))); process.exit(0); } buildDir = VIEJA; }
  const rl = [new NostrRelay(), new NostrRelay()]; RELAYS = [await rl[0].start(), await rl[1].start()];
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  let [A, B] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const idA = A.win.bleInterface.localNexoId.toLowerCase(), idB = B.win.bleInterface.localNexoId.toLowerCase();
  A.win.bleInterface.togglePanel(); let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = A.win.document.querySelector('#ble-new-device > div button'); if (!add && !A.win.bleInterface.isScanning) click(A.win, A.win.document.getElementById('ble-scan-btn')); }
  click(A.win, add); await sleep(1500); if (A.win.document.getElementById('ble-panel').classList.contains('active')) A.win.bleInterface.togglePanel();
  await openChatWith(A, 'B'); sendText(A, 'hola');
  r.contactos_s = await wait(async () => (await A.win.vaultLoadMessages(idB)).some((m) => m.content === 'hola' && /delivered|read/.test(m.status)), 40);
  radio.block(nA, nB); r.en_linea_s = await wait(() => A.win.bleInterface.net.canReach(idB) && B.win.bleInterface.net.canReach(idA) && A.win.bleInterface.linkOf(idB) === 'internet', 60);
  if (caso === 'hecho') {
    const act = { type: 'nexo_act', act: 'prueba_f230', x: 1 }; let hecho = 0;
    const oye = () => { const f = B.win.bleInterface._handlePayload.bind(B.win.bleInterface); B.win.bleInterface._handlePayload = (d) => { if (String(d && d.content).includes('prueba_f230')) hecho++; return f(d); }; };
    oye(); const acks = B.win.bleInterface.ackSystem; const env = acks.sendAck.bind(acks); let calla = true, paso = null; const s0 = A.win.bleInterface.net.send.bind(A.win.bleInterface.net);
    A.win.bleInterface.net.send = (nx, c, o) => { if (!paso && typeof c === 'string' && c.includes(r.mid || '\u0000')) paso = c; return s0(nx, c, o); };
    r.mid = 'msg' + Date.now() + 'hechoabcd'; acks.sendAck = (d, id, x, y) => (calla && id === r.mid ? undefined : env(d, id, x, y));
    A.win.bleInterface.sendChatMessage(idB, JSON.stringify(act), r.mid, 0).catch(() => {});
    r.atendido_s = await wait(() => hecho > 0, 30); await sleep(1500);
    nB.vida = 1; B.win.close(); nB.destroyActivity(); await sleep(400); nB.load(); B = await boot('B', nB); hecho = 0; oye();
    const n1 = logs.length, dichos = []; const a2 = B.win.bleInterface.ackSystem, e2 = a2.sendAck.bind(a2); a2.sendAck = (d, id, x, y) => { dichos.push(id); return e2(d, id, x, y); };
    r.repetido = !!paso; if (paso) B.win.bleInterface.net.ble._onNetPayload(idA, paso, false, null, {});
    r.confirma_s = await wait(() => dichos.includes(r.mid), 20); await sleep(3000);
    r.pide = logs.slice(n1).some((l) => /\[B\].*le pido que reenvíe/.test(l));
    r.resultado = r.atendido_s !== null && r.repetido && r.confirma_s !== null && !r.pide ? 'OK' : 'FALLO';
    console.log('GASTADONET ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gastadonet_hecho.txt'), logs.join('\n')); process.exit(0);
  }
  if (caso === 'llamada' || caso === 'llamadaolvida') { // F-230 (28-12): «reenvío 0 (2 pedidos)» justo tras una llamada cancelada: las señales no se guardan en ningún chat
    const pasos = new Map(), s0 = A.win.bleInterface.net.send.bind(A.win.bleInterface.net);
    A.win.bleInterface.net.send = (nx, c, o) => { const m = typeof c === 'string' && /"msgId":"(cs[0-9a-f]{12})"/.exec(c); if (m) { if (!pasos.has(m[1])) pasos.set(m[1], new Set()); pasos.get(m[1]).add(c); } return s0(nx, c, o); };
    const calls = A.win.bleInterface.calls; await calls.start(idB, false).catch((e) => { r.error = String(e && e.message); });
    r.suena_s = await wait(() => !!(B.win.bleInterface.calls && B.win.bleInterface.calls.call), 30); await sleep(1500); calls.hangup(); await sleep(4000);
    r.senales = pasos.size; r.sobres = Array.from(pasos.values()).map((x) => x.size); const n1 = logs.length;
    const repite = async () => { for (const l of pasos.values()) for (const c of l) B.win.bleInterface._onNetPayload(idA, c, false, null, {}); await sleep(20000); };
    if (caso === 'llamada') await repite();
    nB.vida = 1; B.win.close(); nB.destroyActivity(); await sleep(400);
    // la cuenta de lo atendido no llegó al disco (Android mató la app), o ya salió de sus 1000: el cifrado sí recuerda la clave gastada
    if (caso === 'llamadaolvida') { r.olvida = nB.files.delete('nexo_rx_atendidos.json'); }
    nB.load(); B = await boot('B', nB); await repite(); await repite();
    // solo las señales: al borrar la cuenta de lo atendido, algo interno con id msg… (la renovación de claves) puede pedirse UNA vez; A dice que no vuelve y ahí acaba
    const v = logs.slice(n1); r.repetidos = v.filter((l) => /\[B\].*\[ACK\] g?cs[0-9a-f]{12} llega repetido/.test(l)).length; r.pide = v.filter((l) => /\[B\].*le pido que reenvíe/.test(l)).length; r.reenvia_senal = v.filter((l) => /\[A\].*no salen: .*cs /.test(l)).length;
    r.resultado = r.senales >= 2 && !r.repetidos && r.pide <= 1 && !r.reenvia_senal ? 'OK' : 'FALLO';
    console.log('GASTADONET ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gastadonet_' + caso + '.txt'), logs.join('\n')); process.exit(0);
  }
  if (caso === 'unpedido') { // A no está: con un pedido esperando basta (salían tres en un minuto)
    nA.vida = 1; A.win.close(); nA.destroyActivity(); await sleep(500); const n1 = logs.length;
    const pide = () => B.win.NEXO_resyncNote(idA, 'msg' + 1700000000000 + 'perdido01', 'DUP'), cuenta = () => logs.slice(n1).filter((l) => /\[B\].*le pido que reenvíe/.test(l)).length;
    for (let i = 0; i < 3; i++) { pide(); await sleep(17000); }
    r.pedidos = cuenta(); B.win.NEXO_resyncNote(idA, 'msg' + 1700000000000 + 'perdido02', 'DUP'); await sleep(17000); r.con_otro = cuenta();
    r.resultado = r.pedidos === 1 && r.con_otro === 2 ? 'OK' : 'FALLO';
    console.log('GASTADONET ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gastadonet_unpedido.txt'), logs.join('\n')); process.exit(0);
  }
  if (caso === 'guardado') {
    const mira = (p, sale) => { const n = p.win.bleInterface.net, s0 = n.send.bind(n); n.send = (nx, c, o) => { sale(typeof c === 'string' ? c : '', nx); return s0(nx, c, o); }; };
    const pasos = new Map(); mira(A, (c) => { try { const o = JSON.parse(c); if (o.type === 'chat' && o.msgId && !pasos.has(o.msgId)) pasos.set(o.msgId, c); } catch (e) {} });
    sendText(A, 'ya lo tengo'); const b = Buffer.alloc(60000, 7); A.win.NEXO_sendAttachment('audio', b.toString('base64'), { format: 'webm', mime: 'audio/webm', duration: 5 }, { contactId: idB });
    const mios = async () => (await A.win.vaultLoadMessages(idB)).filter((m) => m._own && !m.hidden && (m.content === 'ya lo tengo' || m.attachmentType === 'audio'));
    r.llegan_s = await wait(async () => { const l = await mios(); return l.length === 2 && l.every((m) => /delivered|read/.test(m.status)); }, 40);
    const ids = (await mios()).map((m) => m.msgId), dos = ids.map((x) => pasos.get(x)).filter(Boolean); r.sobres = dos.length;
    let sale = [], deA = []; mira(A, (c) => { if (ids.some((x) => c.includes(x)) && !/"type":"ack"/.test(c)) deA.push(c.length); });
    const repite = async (n) => { mira(B, (c) => sale.push(c)); for (let i = 0; i < n; i++) { for (const c of dos) B.win.bleInterface._onNetPayload(idA, c, false, null, {}); await sleep(50); } await sleep(4000); };
    const n1 = logs.length; await repite(20);
    nB.vida = 1; B.win.close(); nB.destroyActivity(); await sleep(400); nB.load(); B = await boot('B', nB); await repite(20);
    r.pedidos = logs.slice(n1).filter((l) => /le pido que reenvíe|llega repetido y no está/.test(l)).length; r.reenvios = deA.length;
    r.copias = (await B.win.vaultLoadMessages(idA)).filter((m) => ids.includes(m.msgId)).length;
    r.otros_sobres_de_B = sale.filter((c) => !/"type":"ack"/.test(c) && ids.some((x) => c.includes(x))).length; r.acuses = sale.filter((c) => /"type":"ack"/.test(c)).length;
    r.resultado = r.llegan_s !== null && r.sobres === 2 && !r.pedidos && !r.reenvios && r.copias === 2 && !r.otros_sobres_de_B ? 'OK' : 'FALLO';
    console.log('GASTADONET ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gastadonet_guardado.txt'), logs.join('\n')); process.exit(0);
  }
  const mata = async (p, n, antes) => { n.vida = (n.vida || 0) + 1; const ls = p.win.localStorage; p.win.close(); n.destroyActivity(); await sleep(400); if (antes) antes(); };
  let gid = '';
  const GR = /^grupo/.test(caso);
  if (GR) {
    const gs = A.win.bleInterface.groups, g = gs.create('Vecinos', [idB]); gid = g.id; gs.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'creado' }), null, null, null, null, { s: await gs.signGenesis(gid, 'o', 0) });
    r.invitado_s = await wait(() => B.win.bleInterface.groups.isInvited(gid), 30); B.win.bleInterface.groups.acceptInvite(gid);
    gs.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: 'primero' })); r.grupo_s = await wait(async () => (await B.win.vaultLoadMessages(gid)).some((m) => String(m.content).includes('primero')), 30); await sleep(3000);
  }
  const txt = caso !== 'largoviejo' ? 'corto de verdad' : 'L' + 'argo '.repeat(110) + 'fin';
  nB.failSaves = caso === 'audio' ? /^nexo_(vault_msgs_v2|att|pend_ptr)/ : MSGF;
  if (caso === 'audio') { B.win.bleInterface._blobRunQueue = () => {}; const b = Buffer.alloc(60000); for (let i = 0, x = 7; i < b.length; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = (x >> 8) & 255; } A.win.NEXO_sendAttachment('audio', b.toString('base64'), { format: 'webm', mime: 'audio/webm', duration: 5 }, { contactId: idB }); }
  else if (GR) { r.gm = 'gm' + Date.now() + 'gastad'; A.win.NEXO_sendGroupText(gid, JSON.stringify({ type: 'nexo_txt', t: 'para todos' }), 'para todos', r.gm); }
  else sendText(A, txt);
  const mio = GR ? async () => { const m = (await A.win.vaultLoadMessages(gid)).find((x) => x.msgId === r.gm), g = A.win.bleInterface.groups.st && A.win.bleInterface.groups.st[r.gm]; return m && Object.assign({}, m, { status: (g && g.m && g.m[idB]) || m.status }); } : async () => (await A.win.vaultLoadMessages(idB)).find((m) => m._own && (caso === 'audio' ? m.attachmentType === 'audio' : m.content === txt));
  await wait(async () => !!(await mio()), 20); const mid = (await mio()).msgId;
  const enDisco = () => Array.from(nB.files.entries()).some(([f, c]) => MSGF.test(f) && String(c).includes('"msgId":"' + mid + (gid ? '_' : '"')));
  r.abierto_s = await wait(() => (nB.stats.failedSaves || 0) > 0 && (caso !== 'audio' || (B.win.bleInterface._blobIn || new Map()).size > 0), 60); await sleep(300);
  if (caso === 'grupovisto') { // la ✓✓ de su parte nativa: firmada, como la manda B, aunque el mensaje no quedó guardado
    const wid = mid + '_' + idB.slice(2);
    B.win.bleInterface.ackSystem.sendAck('net:' + idA, wid, idA);
    r.visto_s = await wait(async () => /delivered/.test(((await A.win.vaultLoadMessages(idB)).find((m) => m.msgId === wid) || {}).status), 20); await sleep(1500);
  }
  logs.push('=== MUERE ' + mid); await mata(B, nB, () => { nB.failSaves = null; }); r.perdido = !enDisco(); r.estado0 = (await mio()).status;
  if (caso !== 'corto' && caso !== 'grupovisto') { await sleep(3000); await mata(A, nA); SKEW = (caso === 'audio' ? 3 : 26) * 3600000; // (un archivo, a las 24 h, ya no se reintenta solo: regla del dueño)
    nA.load(); A = await boot('A', nA); await sleep(1000); }
  if (DOS) { // con la versión vieja, los dos abiertos y en línea: sigue atorado; luego se actualizan los dos
    nB.load(); B = await boot('B', nB); r.vieja_entra_s = await wait(async () => enDisco() && /delivered|read/.test((await mio()).status), 50);
    await mata(A, nA); await mata(B, nB); buildDir = nueva; nA.load(); A = await boot('A', nA); if (caso === 'soloA') buildDir = VIEJA; logs.push('=== ACTUALIZADOS');
  }
  nB.load(); B = await boot('B', nB); if (caso === 'callado') B.win.NEXO_resyncNote = null; logs.push('=== VUELVE'); const n0 = logs.length, cuenta = (t) => logs.slice(n0).filter((l) => l.includes(t)).length;
  r.fin_s = await wait(async () => enDisco() && /delivered|read/.test((await mio()).status), 100);
  r.estado = (await mio()).status; r.veces = (await B.win.vaultLoadMessages(gid || idA)).filter((m) => m.msgId === mid || (gid && String(m.msgId).startsWith(mid))).length; r.pedido = cuenta('le pido que reenvíe');
  r.resultado = r.perdido && r.fin_s !== null && r.veces === 1 && r.visto_s !== null && (!/viejo|audio|grupo/.test(caso) || r.pedido === 1) && (caso !== 'audio' || r.fin_s < 30) && (!DOS || r.vieja_entra_s === null) ? 'OK' : 'FALLO';
  if (caso === 'grupovisto') {
    r.como_mensaje = (await B.win.vaultLoadMessages(gid)).some((m) => String(m.msgId).startsWith(mid) && !m.directo) && !logs.slice(n0).some((l) => /\[B\].*mensaje\(s\) que me faltaban/.test(l));
    const gc = 'gm' + Date.now() + 'callad', wc = gc + '_' + idB.slice(2), copia = async () => (await A.win.vaultLoadMessages(idB)).find((m) => m.msgId === wc);
    A.win.bleInterface.groups.sendText(gid, JSON.stringify({ type: 'nexo_txt', t: '', gs: 1 }), gc);
    r.callado_s = await wait(async () => /delivered|read/.test(((await copia()) || {}).status), 30);
    const n1 = logs.length; B.win.NEXO_resyncNote(idA, wc, 'DUP');
    r.callado_no_vuelve = (await wait(() => logs.slice(n1).some((l) => /\[A\].*reenvío 0 mensaje\(s\) \(1 pedidos\)/.test(l)), 40)) !== null;
    if (!r.como_mensaje || r.callado_s === null || !r.callado_no_vuelve) r.resultado = 'FALLO';
  }
  console.log('GASTADONET ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_gastadonet_' + caso + '.txt'), logs.join('\n')); process.exit(0);
})().catch((e) => { console.log('GASTADONET ' + JSON.stringify({ prueba: 'gastadonet', resultado: 'FALLO', error: String(e && e.stack).slice(0, 300) })); process.exit(1); });
