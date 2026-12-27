// F-223 (dueño 27-12: «si vio el último, también vio los anteriores»; «La marca del visto lo manda el último mensaje que está en la pantalla»). La app real
// (dist) en teléfonos simulados por Wi-Fi local; en B, una pantalla de 800 px con mensajes de 100 px (jsdom no maqueta).
//  V1  se pierden los «leído» de los dos primeros y llega el del último: los tres quedan leídos, en el mismo pintado.
//  V2  uno anterior que NO llegó no se marca; al llegar y verse, sí.
//  V3  30 nuevos con B leyendo más arriba: ninguno leído; al bajar hasta ver 8, solo esos 8; al salir, la lista de B dice 22; al final, todos.
//  V4  con el bloqueo de la app puesto no se marca; al quitarlo, sí.
//  V5  confirmaciones apagadas: no sale nada, y al encenderlas el siguiente visto no descubre los leídos entonces.
//  V6  los que ya quedaron mal se arreglan al abrir el chat; la línea de una llamada no cuenta como visto.
//  V9  con la app detrás no se lee; al volver, sí.  V10  texto, dos fotos, audio y documento: con el «leído» del último, los seis a la vez.
//  V7  en un grupo, por miembro: B leyó hasta el último y C no; al leer C, todos en leído.
//  V8  grupo leído tras reiniciar la app de B: el «leído» también sale.
// Uso: node vistos.js <dir_build> [--grupo]   (sin --grupo: V1 a V6; con --grupo: V7 y V8; dos partes para que corran a la vez)
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('./sim_base');
const { NativePhone } = require('./native_mock');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));
const { sleep } = S, GRUPO = process.argv.includes('--grupo');

function pantalla(p) { // B: lo que un teléfono sabe de su pantalla
  const w = p.win, d = w.document, mc = d.getElementById('messages-container'); let st = 0;
  const lista = () => Array.from(mc.querySelectorAll('.message[data-msg-id]'));
  Object.defineProperty(d.documentElement, 'clientHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(mc, 'clientHeight', { configurable: true, get: () => 800 });
  Object.defineProperty(mc, 'scrollHeight', { configurable: true, get: () => Math.max(800, lista().length * 100) });
  Object.defineProperty(mc, 'scrollTop', { configurable: true, get: () => st, set: (v) => { const n = Math.max(0, Math.min(v, mc.scrollHeight - 800)); if (n !== st) { st = n; mc.dispatchEvent(new w.Event('scroll')); } } });
  const R = w.Element.prototype.getBoundingClientRect, caja = (t, h) => ({ x: 0, y: t, left: 0, right: 360, width: 360, top: t, bottom: t + h, height: h });
  w.Element.prototype.getBoundingClientRect = function () {
    if (this === mc) return caja(0, 800);
    if (this.classList && this.classList.contains('message') && mc.contains(this)) return caja(lista().indexOf(this) * 100 - st, 100);
    return R.call(this);
  };
  d.elementFromPoint = (x, y) => d.getElementById('nexo-lock') || lista()[Math.floor((y + st) / 100)] || mc;
  return { ve: (n) => { mc.scrollTop = n * 100 - 800; }, total: () => lista().length }; // que se vea hasta el n.º n
}

(async () => {
  const r = { prueba: GRUPO ? 'vistos_grupo' : 'vistos' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const m = await S.mundo(buildDir), { A, B } = await m.pareja(), waitFor = m.waitFor;
  const propios = () => Array.from(A.win.document.querySelectorAll('#messages-container .message.own'));
  const estado = (t) => { const x = propios().find((q) => (q.querySelector('.msg-content') || {}).textContent === t); return ((x && x.querySelector('.msg-status')) || { className: '' }).className.replace('msg-status status-', '').trim(); };
  const estados = (l) => l.map(estado), todos = (l, e) => l.every((t) => estado(t) === e);
  // Lo que llega a A: los «leído» se cuentan y, si se pide, se pierden. A B se le puede perder lo que se diga.
  let pierde = () => false, tapa = null; const leidos = [];
  const llegaA = A.native._lanLlega.bind(A.native), llegaB = B.native._lanLlega.bind(B.native);
  A.native._lanLlega = (from, c) => {
    let o = null; try { o = JSON.parse(c); } catch (e) {}
    if (o && o.type === 'read_receipt') { leidos.push(o.msgId); if (pierde(o.msgId)) return; }
    if (o && o.type === 'acks') { o.l.filter((x) => x.t === 'r').forEach((x) => leidos.push(x.m)); o.l = o.l.filter((x) => x.t !== 'r' || !pierde(x.m)); if (!o.l.length) return; c = JSON.stringify(o); }
    llegaA(from, c);
  };
  B.native._lanLlega = (from, c) => { if (tapa && String(c).indexOf(tapa) >= 0) return; llegaB(from, c); };
  const idDe = (t) => { const x = propios().find((q) => (q.querySelector('.msg-content') || {}).textContent === t); return x && x.dataset.msgId; };
  const manda = async (l, e) => { for (const t of l) { m.sendText(A, t); await sleep(60); } return (await waitFor(() => todos(l, e || 'delivered'), 40000)) !== null; };
  const sinLeer = (nx) => ((B.win.bleInterface.unreadSummary().find((x) => x.chatId === nx)) || {}).count;

  [A, B].forEach((p) => { m.offline(p); p.native.setWifi('casa'); });
  setTimeout(() => [A, B].forEach((p) => p.native.emit('onLanNet', { wifi: true })), 300);
  ok('wifi', (await waitFor(() => A.bi.lan.canReach(B.id) && B.bi.lan.canReach(A.id), 60000)) !== null);
  const P = pantalla(B);
  if (!GRUPO) {
  await m.openChatWith(A, ['B', 'A']);

  // V1
  const v1 = ['uno', 'dos', 'tres'];
  ok('V1_entregados', await manda(v1), estados(v1));
  let foto = null;
  const mo = new A.win.MutationObserver(() => { if (!foto && v1.some((t) => estado(t) === 'read')) foto = estados(v1); });
  mo.observe(A.win.document.getElementById('messages-container'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  const perd = [idDe('uno'), idDe('dos')]; pierde = (id) => perd.includes(id);
  await m.openChatWith(B, ['A', 'B']);
  ok('V1_todos_leidos', (await waitFor(() => todos(v1, 'read'), 8000)) !== null, estados(v1));
  ok('V1_mismo_pintado', !!foto && foto.every((e) => e === 'read'), foto); mo.disconnect();
  pierde = () => false; await sleep(1500);
  ok('V1_guardado', (await A.win.vaultLoadMessages(B.id)).filter((x) => perd.includes(x.msgId)).every((x) => x.status === 'read'));
  await m.closeChat(B);

  // V2
  m.sendText(A, 'perdido'); tapa = await (async () => { for (let i = 0; i < 100 && !idDe('perdido'); i++) await sleep(5); return idDe('perdido'); })();
  await sleep(500); const pudo = estado('perdido');
  if (pudo !== 'delivered') {
    ok('V2_siguiente_entregado', await manda(['despues']), estado('despues'));
    await m.openChatWith(B, ['A', 'B']); await waitFor(() => estado('despues') === 'read', 8000); await sleep(1000);
    ok('V2_no_llego_no_se_marca', estado('despues') === 'read' && !/delivered|read/.test(estado('perdido')), [estado('perdido'), estado('despues')]);
    tapa = null;
    ok('V2_al_llegar_si', (await waitFor(() => estado('perdido') === 'read', 90000)) !== null, estado('perdido'));
  } else ok('V2_preparado', false, pudo);

  // V3: B, con el chat abierto, leyendo arriba
  const treinta = Array.from({ length: 30 }, (_, i) => 'n' + (i + 1));
  ok('V3_relleno', await manda(Array.from({ length: 8 }, (_, i) => 'x' + i), 'read'));
  await sleep(500); const antes = P.total(); P.ve(8); await sleep(300); leidos.length = 0;
  ok('V3_entregados', await manda(treinta), estados(treinta));
  await waitFor(() => P.total() === antes + 30, 10000); await sleep(2500);
  ok('V3_sin_verse_no', todos(treinta, 'delivered') && !leidos.length, estados(treinta));
  P.ve(antes + 8);
  ok('V3_los_8', (await waitFor(() => todos(treinta.slice(0, 8), 'read'), 8000)) !== null, estados(treinta)); await sleep(2000);
  ok('V3_solo_8', todos(treinta.slice(8), 'delivered'), estados(treinta));
  ok('V3_un_solo_aviso', leidos.length === 1, leidos); // la tanda gasta un «leído», no ocho
  P.ve(8); await sleep(1500); ok('V3_no_retrocede', todos(treinta.slice(0, 8), 'read') && todos(treinta.slice(8), 'delivered'));
  await m.closeChat(B); await sleep(500);
  ok('V3_contador_22', sinLeer(A.id) === 22, sinLeer(A.id));
  // V4 (con lo mismo): el bloqueo puesto
  const lock = B.win.document.createElement('div'); lock.id = 'nexo-lock'; B.win.document.body.appendChild(lock);
  await m.openChatWith(B, ['A', 'B']); await sleep(3000);
  ok('V4_bloqueada_no', todos(treinta.slice(8), 'delivered'), estados(treinta));
  lock.remove();
  ok('V4_al_quitarlo_si', (await waitFor(() => todos(treinta, 'read'), 10000)) !== null, estados(treinta));
  await sleep(500); ok('V3_contador_0', sinLeer(A.id) === 0, sinLeer(A.id));

  // V9: la app detrás no lee; al volver, sí
  B.setVis('hidden'); ok('V9_entregados', await manda(['atras1', 'atras2'])); await sleep(2500);
  ok('V9_detras_no', todos(['atras1', 'atras2'], 'delivered'), estados(['atras1', 'atras2'])); B.setVis('visible');
  ok('V9_al_volver', (await waitFor(() => todos(['atras1', 'atras2'], 'read'), 8000)) !== null, estados(['atras1', 'atras2']));

  // V10: seis de tipos distintos y se pierden todos los «leído» menos el del último: cambian los seis a la vez
  await m.closeChat(B); const n0 = propios().length, b64 = (n) => Buffer.alloc(n, 7).toString('base64');
  m.sendText(A, 'seis'); await sleep(150);
  for (const [t, n, mm] of [['image', 'f.jpg', 'image/jpeg'], ['audio', 'a.webm', 'audio/webm'], ['document', 'd.pdf', 'application/pdf'], ['image', 'g.jpg', 'image/jpeg']]) { A.win.NEXO_sendAttachment(t, b64(6000), { name: n, mime: mm, size: 6000, duration: 3 }); await sleep(250); }
  m.sendText(A, 'fin'); await sleep(300);
  const seis = () => propios().slice(n0).map((x) => (x.querySelector('.msg-status').className.match(/status-(\w+)/) || [])[1]);
  ok('V10_entregados', (await waitFor(() => seis().length === 6 && seis().every((e) => e === 'delivered'), 40000)) !== null, seis()); await sleep(1500);
  let foto6 = null; const mo6 = new A.win.MutationObserver(() => { if (!foto6 && seis().includes('read')) foto6 = seis(); });
  mo6.observe(A.win.document.getElementById('messages-container'), { subtree: true, attributes: true, attributeFilter: ['class'] });
  const fin = idDe('fin'); pierde = (id) => id !== fin; await m.openChatWith(B, ['A', 'B']); P.ve(P.total());
  ok('V10_a_la_vez', (await waitFor(() => !!foto6, 10000)) !== null && foto6.every((e) => e === 'read'), [foto6, seis()]); mo6.disconnect(); pierde = () => false; await sleep(800);

  // V5
  B.win.localStorage.setItem('nexo_read_receipts', '0'); leidos.length = 0;
  ok('V5_entregados', await manda(['off1', 'off2'])); await sleep(3000);
  ok('V5_apagadas_nada', !leidos.length && todos(['off1', 'off2'], 'delivered'), leidos);
  B.win.localStorage.setItem('nexo_read_receipts', '1');
  ok('V5_encendidas', await manda(['on1'], 'read'), estado('on1')); await sleep(1500);
  ok('V5_no_descubre', todos(['off1', 'off2'], 'delivered'), estados(['off1', 'off2']));
  await m.closeChat(B); await m.closeChat(A);

  // V6: así los dejó la versión de antes
  const T = Date.now() - 86400000, viejo = (n, e, x) => A.win.vaultAppendMessage(B.id, Object.assign({ msgId: 'msg' + (T + n) + 'viejo' + n, content: 'viejo' + n, _own: true, status: e, timestamp: T + n, contactNexoId: B.id }, x));
  await viejo(1, 'delivered'); await viejo(2, 'delivered'); await viejo(4, 'read'); await viejo(5, 'delivered'); await viejo(6, 'read', { msgId: 'cl' + (T + 6) + 'abcd' });
  A.win.localStorage.removeItem('nexo_vistos_rep'); // recién actualizada
  await m.openChatWith(A, ['B', 'A']); await sleep(1500);
  const de = async (n) => ((await A.win.vaultLoadMessages(B.id)).find((x) => x.content === 'viejo' + n) || {}).status;
  const v6 = [await de(1), await de(2), await de(4), await de(5)];
  ok('V6_reparados', v6.join() === 'read,read,read,delivered', v6);
  await m.closeChat(A);

  } else {
  // V7: grupo de A, B y C
  const C = { name: 'C', native: new NativePhone('C', 'CC:CC:CC:CC:CC:03', Object.assign({}, A.native.opts, { wifi: 'casa' })) };
  m.radio.add(C.native); C.native.load(); await m.boot(C); m.offline(C);
  A.bi.togglePanel(); let add = null; const click = (p, el) => el && el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true }));
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); const f = Array.from(A.win.document.querySelectorAll('#ble-new-device > div')).find((d) => (d.querySelector('span') || {}).textContent === 'C'); add = f && f.querySelector('button'); if (!add && !A.bi.isScanning) click(A, A.win.document.getElementById('ble-scan-btn')); }
  click(A, add); await sleep(2000); A.bi.togglePanel();
  await m.openChatWith(A, ['C']); m.sendText(A, 'hola C'); await sleep(2500); await m.closeChat(A);
  [B, C].forEach((p) => p.win.addEventListener('nexo:groups:invite', (e) => setTimeout(() => { try { p.bi.groups.acceptInvite(e.detail.id); } catch (x) {} }, 50)));
  A.win.NEXO_newGroupWith(); await sleep(400);
  const h = A.win.document.getElementById('nexo-group-sheet');
  h.querySelectorAll('.nexo-pick-row input').forEach((cb) => { cb.checked = true; cb.dispatchEvent(new A.win.Event('change')); });
  const nm = h.querySelector('#nexo-group-name'); nm.value = 'Amigos'; nm.dispatchEvent(new A.win.Event('input')); click(A, h.querySelector('#nexo-group-create'));
  const G = '👥 Amigos', hay = (p) => Array.from(p.win.document.querySelectorAll('#main-contacts-list .ble-contact-name')).some((x) => x.textContent === G);
  ok('V7_grupo', (await waitFor(() => hay(A) && hay(B) && hay(C), 60000)) !== null); await sleep(3000);
  const gs = A.bi.groups, gid = Object.keys(gs.list)[0], g3 = ['g1', 'g2', 'g3'];
  await m.openChatWith(A, [G]);
  ok('V7_entregados', await manda(g3), estados(g3));
  const por = (p) => g3.map((t) => (gs.st[idDe(t)] || { m: {} }).m[p.id]), wid = (t) => idDe(t) + '_' + B.id.slice(2), pg = [wid('g1'), wid('g2')];
  pierde = (id) => pg.includes(id);
  await m.openChatWith(B, [G]);
  ok('V7_B_todos', (await waitFor(() => por(B).every((e) => e === 'read'), 8000)) !== null, por(B)); pierde = () => false;
  ok('V7_C_no', por(C).every((e) => e === 'delivered') && todos(g3, 'delivered'), [por(C), estados(g3)]);
  await m.openChatWith(C, [G]);
  ok('V7_todos_azul', (await waitFor(() => todos(g3, 'read'), 10000)) !== null, [por(C), estados(g3)]);
  await m.closeChat(C); await m.closeChat(B);

  // V8
  ok('V8_entregado', await manda(['g4'])); await sleep(4500);
  B.win.close(); B.native.destroyActivity(); await sleep(1000); B.native.load(); await m.boot(B); m.offline(B);
  setTimeout(() => B.native.emit('onLanNet', { wifi: true }), 300); await waitFor(() => B.bi.lan.canReach(A.id), 60000);
  await m.openChatWith(B, [G]); const e4 = () => (gs.st[idDe('g4')] || { m: {} }).m[B.id];
  ok('V8_leido_tras_reiniciar', (await waitFor(() => e4() === 'read', 15000)) !== null, e4());

  }

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('VISTOS ' + JSON.stringify(r));
  try { fs.writeFileSync(path.join(__dirname, GRUPO ? 'last_logs_vistos_grupo.txt' : 'last_logs_vistos.txt'), m.logs.join('\n')); } catch (e) {}
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('VISTOS ' + JSON.stringify({ prueba: 'vistos', resultado: 'FALLO', error: String((e && e.stack) || e) })); process.exit(1); });
