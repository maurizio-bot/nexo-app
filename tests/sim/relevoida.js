// F-212: con la app detrás escuchaban los relés la app y el teléfono a la vez. Con el NetLink real y relés de mentira:
//  S1 el teléfono confirma 3 → la app espera su plazo y queda con 0 conexiones, y sus latidos no las reabren;
//  S2 confirma 1, no confirma o no contesta al soltar → no suelta;  S4 con llamada, archivo, puente o algo en vuelo no suelta, y al acabar sí;
//  S7 con la app suelta, el teléfono guarda un sobre → entra ya; si trae un archivo que bajar, la app reabre en el acto; si no, sigue suelta;
//  S8 lo que se manda con las conexiones sueltas (texto por net.send, vuelta de pendientes) reabre, sale por un relé y luego se vuelve a soltar;
//  S9 con datos móviles (2 relés) también suelta, y no si el teléfono no oye uno de los suyos;  S10 cambia el día → reabre;
//  S11 un archivo pendiente que el teléfono no tiene en su bandeja reabre en el acto, aunque acabe de reabrirse por otra cosa; lo que sí tiene, no;
//  S12 subir y bajar del buzón de archivos, pedir una clave y el sobre de grupo no creen que no hay internet con las conexiones sueltas;
//  S14 lo chico (un ✓✓, un texto, varios juntos) sale por la conexión del teléfono: el relé lo tiene y la app sigue con 0 conexiones; S15 si él no puede,
//      reabre y sale una vez;  S16 el ✓✓ que el teléfono ya dio no se repite (una vez; de otro contacto o sin constar, sí sale);
//  S17 al reabrir con el teléfono oyendo pide desde lo último entregado (no 2 min) y, si él deja de oír, vuelve a pedir con el margen de siempre;
//  F-226 (el teléfono oye menos relés que la app, p. ej. uno que le hace firmar por lotes: no soltaba ninguno):
//  S18 suelta los que él oye y se queda con el otro, que sigue dando lo suyo una vez; lo que anuncia (dónde leo) no cambia; cuando él lo oye, también lo suelta;
//  S19 con todos sueltos, él deja de oír uno → la app retoma ese y solo ese, pidiendo lo suyo; si él lo recupera en segundos, no;
//  S20 con uno propio, lo chico sale por el teléfono y lo grande reabre todos; si el propio se cae, vuelve solo él y nadie queda «sin internet»;
//  S21 al volver a la vista, los tres;  S23 el que se quedó se cae y él ya lo oye: no se reabre;  S22 el diagnóstico dice que la soltó porque la oye el teléfono, cuántas veces, qué relé faltaba y con qué versión.
//  S24 con los relojes de la app parados, la suelta cuando se lo dice el teléfono;
//  S5 el teléfono baja de 2 relés, para o no contesta → reabre;  S6 vuelve a los 2 s de soltar → conexiones y suscripción otra vez.
// (S3, un texto en pleno cambio, necesita dos teléfonos: aparte.) Los 30 s se adelantan a mano: la prueba no espera al reloj. Uso: node relevoida.js
'use strict';
const { importSrc } = require('./srcmod'); const { NostrRelay } = require('./nostr_relay');
(async () => {
  const r = { prueba: 'relevoida' }, st = new Map(), sleep = (ms) => new Promise((s) => setTimeout(s, ms)), espera = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await sleep(10); } return false; };
  global.localStorage = { getItem: (k) => (st.has(k) ? st.get(k) : null), setItem: (k, v) => st.set(k, String(v)), removeItem: (k) => st.delete(k) };
  const olog = console.log; console.log = console.warn = () => {};
  const medida = []; let oyen = [], vis = 'visible'; /* medida: la escucha de net_medida.js es una para todos los casos */ global.document = { get visibilityState() { return vis; }, addEventListener: (t, f) => { if (t === 'visibilitychange') (/visAt/.test(String(f)) ? medida : oyen).push(f); }, removeEventListener() {}, getElementById: () => null, querySelectorAll: () => [] };
  // el plazo de 30 s de la app: se guarda y lo dispara la prueba
  const real = global.setTimeout; let plazo = null; global.setTimeout = function (f, ms, ...a) { if (ms !== 30000 || !/_oidaSuelta/.test(String(f))) return real(f, ms, ...a); const t = real(() => {}, 0); plazo = f; return t; };
  const vence = async () => { const f = plazo; plazo = null; if (f) { f(); await sleep(50); } return !!f; }; // la respuesta del teléfono de mentira es inmediata
  global.window = { addEventListener() {}, removeEventListener() {}, dispatchEvent() {} }; const { NetLink } = await importSrc('net/net_link.js');
  const pon = (v) => { vis = v; medida.concat(oyen).forEach((f) => f()); };
  const caso = async (n, prueba) => {
    vis = 'visible'; plazo = null; const rel = [new NostrRelay(), new NostrRelay(), new NostrRelay()], urls = []; for (const x of rel) urls.push(await x.start()); window.NEXO_NET_RELAYS = urls; oyen = [];
    const nat = { corre: true, listos: 0, llamada: false, mudo: false, dice: () => {}, nuevo: () => {}, evs: [], urls: null };
    const estado = () => ({ corre: nat.corre, listos: nat.listos, llamada: nat.llamada, urls: nat.urls || urls.slice(0, nat.listos), faltan: nat.faltan, toca: nat.toca });
    const pl = { saveToFile: async () => ({}), loadFromFile: async () => ({ exists: false }), addListener: (e, f) => { if (e === 'onNetBgEscucha') nat.dice = () => f(estado()); if (e === 'onNetBgNuevo') nat.nuevo = f; }, netBgConfig: async () => ({}), netBgDrain: async () => ({ events: nat.evs.splice(0) }), netBgSuelta: async () => ({ seguia: true }), netBgEscucha: async () => { if (nat.mudo) throw new Error('mudo'); return estado(); } };
    window.Capacitor = { Plugins: { NexoBLE: pl } }; global.Capacitor = window.Capacitor;
    const ble = { localNexoId: 'nxa0000001', getBLEContacts: () => [], _blobIn: new Map(), ackSystem: { _blobOutRunning: new Map() } }, net = new NetLink(ble); net._helloAll = () => {};
    const abiertas = () => net._openCount(), enRele = () => rel.reduce((s, x) => s + Array.from(x.wss.clients).filter((c) => c.readyState === 1).length, 0);
    const suscrita = () => Array.from(net.relays.values()).filter((x) => x.open && x.sub && x.liveSub === x.sub).length === 3;
    await net.init(); await net.tick(); if (!await espera(suscrita, 15000)) throw new Error(n + ': no arrancó');
    net._refreshTags = async () => false; // sin contactos, al ocultarse no quedaría nada que escuchar y cerraría por eso: siguen las etiquetas de ahora
    // al esconderse la app publica un momento lo suyo: en una máquina lenta coincidía con soltar, y con algo en vuelo la app espera otra vuelta (bien). `ya`: sin esperar
    pon('hidden'); r[n] = await prueba({ net, nat, ble, abiertas, enRele, corta: (u) => rel[urls.indexOf(u)].dropAll(), suscrita, suelto: async (ya) => { if (!ya) await espera(() => !net._oidaOcupada(), 5000); nat.listos = 3; nat.dice(); await vence(); return abiertas() === 0; } });
    oyen = []; net._closeAll(); net.relays.forEach((x) => { x.retryAt = Date.now() + 9e6; }); clearInterval(net._timer); rel.forEach((x) => x.stop());
  };
  await caso('S1', async (c) => { c.nat.listos = 3; c.nat.dice(); const antes = c.abiertas() === 3; await vence(); await espera(() => c.enRele() === 0, 5000); await c.net.tick(); await c.net.tick(); await sleep(300); r.S1_conexiones = c.enRele(); return antes && c.abiertas() === 0 && c.enRele() === 0; });
  await caso('S2', async (c) => { await vence(); const nada = c.abiertas() === 3; c.nat.listos = 1; c.nat.dice(); await vence(); const una = c.abiertas() === 3; c.nat.listos = 3; c.nat.dice(); c.nat.mudo = true; await vence(); return nada && una && c.abiertas() === 3; });
  await caso('S4', async (c) => {
    const no = async (pone, quita) => { pone(); const s = await c.suelto(true); quita(); return !s && c.abiertas() === 3; };
    r.S4_no = [await no(() => { c.nat.llamada = true; }, () => { c.nat.llamada = false; }), await no(() => c.ble._blobIn.set('x', {}), () => c.ble._blobIn.clear()), await no(() => c.ble.ackSystem._blobOutRunning.set('x', 1), () => c.ble.ackSystem._blobOutRunning.clear()),
      await no(() => c.net.gw.sess.set('x', {}), () => c.net.gw.sess.clear()), await no(() => c.net.relays.values().next().value.waits.set('x', () => {}), () => c.net.relays.values().next().value.waits.clear())];
    return r.S4_no.every(Boolean) && await c.suelto();
  });
  await caso('S5', async (c) => {
    r.S5_reabre = [];
    for (const f of [() => { c.nat.listos = 1; c.nat.dice(); }, () => { c.nat.corre = false; return c.net.tick(); }, () => { c.nat.mudo = true; return c.net.tick(); }]) {
      const s = await c.suelto(); await f(); r.S5_reabre.push(s && await espera(c.suscrita, 10000)); c.nat.corre = true; c.nat.mudo = false;
    }
    return r.S5_reabre.every(Boolean);
  });
  await caso('S6', async (c) => { const s = await c.suelto(); await sleep(2000); pon('visible'); return s && await espera(c.suscrita, 10000) && c.enRele() === 3; });
  await caso('S7', async (c) => {
    const s = await c.suelto(); let vistos = 0, foto = false; c.net._onEvent = async () => { vistos++; if (foto) c.ble._blobIn.set('f', {}); };
    c.nat.evs = [{ id: 'texto' }]; c.nat.nuevo(); await espera(() => vistos === 1, 3000); await sleep(200); const sigue = vistos === 1 && c.abiertas() === 0;
    foto = true; c.nat.evs = [{ id: 'foto' }]; c.nat.nuevo(); const baja = await espera(c.suscrita, 10000); c.ble._blobIn.clear();
    r.S7_pasos = [s, sigue, baja, await c.suelto()]; return r.S7_pasos.every(Boolean);
  });
  await caso('S8', async (c) => {
    const nx = 'nxb0000002', aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    c.ble.getBLEContacts = () => [{ nexoId: nx, nt: 1, publicKey: 'k' }]; c.net._pair = async () => { const p = { pub: 'k', kraw: new Uint8Array(32).fill(7), aes }; c.net.pairs.set(nx, p); return p; };
    const s = await c.suelto(), buzon = c.net.mailboxOk(nx);
    const llega = await Promise.race([c.net.send(nx, JSON.stringify({ type: 'nexo_msg', id: 'm1', content: 'hola' })).then(() => true, (e) => String(e && e.message)), sleep(12000).then(() => 'sin respuesta')]);
    const otra = await espera(() => !!plazo, 5000) && (await vence(), c.abiertas() === 0); // el teléfono sigue oyendo: a los 30 s de calma, otra vez suelta
    c.net._oidaManda('pendiente', true); const vuelta = await espera(c.suscrita, 10000);
    r.S8_pasos = [s, buzon, llega, otra, vuelta]; return r.S8_pasos.every((x) => x === true);
  });
  await caso('S9', async (c) => {
    const tres = Array.from(c.net.relays.values())[2]; tres.ws.onclose = null; tres.ws.close(); tres.open = false; tres.ws = null; tres.retryAt = Date.now() + 9e6; // datos móviles: solo 2
    c.nat.listos = 2; const mios = Array.from(c.net.relays.values()).filter((x) => x.open).map((x) => x.url); c.nat.urls = [mios[0], tres.url]; c.nat.dice(); await vence(); const no = await espera(() => c.enRele() === 1, 3000); // el que él no oye se queda
    c.nat.urls = mios; c.nat.dice(); await vence(); r.S9_pasos = [no, await espera(() => c.enRele() === 0, 3000)]; return r.S9_pasos.every(Boolean);
  });
  await caso('S10', async (c) => { const s = await c.suelto(); if (c.net._oida) c.net._oida.dia = 1; await c.net.tick(); return s && await espera(c.suscrita, 10000); });
  const { bleMessages } = await importSrc('ui/ble_messages.js').then((m) => ({ bleMessages: Object.values(m).find((x) => x && typeof x._resendPendingMessages === 'function') }));
  await caso('S11', async (c) => {
    const nx = 'nxb0000002', uno = (id) => { window.vaultGetPendingMessages = async () => [{ msgId: id, _own: true, status: 'pending', attachmentType: 'image', attachmentRef: 'x' }]; };
    c.net.mailboxOk = () => true; c.net._oidaPendAt = Date.now(); // acaba de reabrirse por un pendiente: el tope de 5 min está corriendo
    const vuelta = () => { const b = Object.create(bleMessages); Object.assign(b, { net: c.net, _outboxSig: 'm_suyo', _resendRun: new Map(), _resendBackoff: new Map(), _callRadioHold: () => false, _resendCamino: () => 'sin' }); try { Promise.resolve(b._resendPendingMessages(nx)).catch(() => {}); } catch (e) {} };
    const s = await c.suelto(); uno('m_suyo'); vuelta(); await sleep(300); const sigue = c.abiertas() === 0;
    uno('m_foto'); vuelta(); const sale = await espera(c.suscrita, 4000); clearTimeout(c.net._oidaPendT);
    r.S11_pasos = [s, sigue, sale]; return r.S11_pasos.every(Boolean);
  });
  await caso('S12', async (c) => {
    const { stageBlob, fetchBlob } = await importSrc('net/blob_mailbox.js'), mod = async (f, k) => Object.values(await importSrc(f)).find((x) => x && typeof (x.prototype || x)[k] === 'function');
    const ap = async (f, k, yo, ...a) => { const m = await mod(f, k); return (m.prototype || m)[k].apply(yo, a); }, dato = Buffer.from('copia del grupo').toString('base64');
    const sl = await c.suelto(), sub = await stageBlob(c.net, dato).then((x) => x, () => null), otra = async () => { await sleep(50); return c.suelto(); };
    const s2 = await otra(), baja = sub ? await fetchBlob(c.net, sub.pointer).then((x) => x.b64 === dato, () => false) : false;
    const s3 = await otra(), g = { id: 'gr00000001', sl: [{}], s: { v: 1 } }; await ap('ui/group_admin.js', '_stageCopy', { ble: { net: c.net }, _save() {} }, g); const copia = await espera(() => !!g.sp, 12000);
    const s4 = await otra(); window.vaultLoadContacts = () => [{ nexoId: 'nxb0000002', name: 'B' }]; let pidio = 0; const sk = c.net.sendKeyMsg; c.net.sendKeyMsg = async () => { pidio++; return true; };
    await ap('ui/ble_keys.js', '_netKeyAsk', { net: c.net }, 'nxb0000002'); c.net.sendKeyMsg = sk;
    c.net.peerVisible = () => true; c.net.peerReads = () => ['x']; c.net.pairs.set('nxb0000002', {});
    const cub = await ap('ui/group_sobre.js', '_sobreCubiertos', { ble: { net: c.net }, _sobreOn: () => true, _skMine: () => ({ i: 'k1' }) }, { gv: { nxb0000002: 1 }, skOk: { nxb0000002: 'k1' } }, ['nxb0000002']);
    r.S12_pasos = [sl, !!sub, s2, baja, s3, copia, s4, pidio === 1, cub.length === 1]; return r.S12_pasos.every(Boolean);
  });
  // S13: el anuncio de rutas que ya se le dio no reabre: vacío, nunca; con alguien cerca, cada 5 min; si cambia, en el acto
  await caso('S13', async (c) => {
    const m = Object.values(await importSrc('ui/ble_relay_rutas.js')).find((x) => x && typeof (x.prototype || x)._adToca === 'function'), f = (m.prototype || m)._adToca, x = 'nxb0000002';
    c.net.charlaCon = () => true; const y = { neighbors: new Map([[x, 'net:' + x]]), _adLargo: new Set([x]), ble: { net: c.net } }, va = (r, hace) => { if (hace) y._adNet.get(x).at -= hace; return f.call(y, x, 'net:' + x, true, r, [], []); };
    va({}); va({}, 30000); const antes = va({}, 30000), s = await c.suelto();
    r.S13_pasos = [antes, s, !va({}, 30000), !va({}, 900000), va({ nxc0000003: 1 }), !va({ nxc0000003: 1 }, 100000), va({ nxc0000003: 1 }, 300000), va({}), c.net.reconnecting()]; return r.S13_pasos.every(Boolean);
  });
  const pareja = async (c, nx) => {
    const aes = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    c.ble.getBLEContacts = () => [{ nexoId: nx, nt: 1, publicKey: 'k' }]; c.net._pair = async () => { const p = { pub: 'k', kraw: new Uint8Array(32).fill(7), aes }; c.net.pairs.set(nx, p); return p; };
  };
  const acuse = (id) => JSON.stringify({ v: 1, type: 'ack', msgId: id, from: 'nxa0000001', ts: 1 }), pronto = (p) => Promise.race([p.then(() => true, (e) => String(e && e.message)), sleep(15000).then(() => 'sin respuesta')]);
  await caso('S14', async (c) => {
    const nx = 'nxb0000002', dados = []; await pareja(c, nx); window.Capacitor.Plugins.NexoBLE.netBgPublica = async (a) => { dados.push(a); return { ok: true }; };
    const s = await c.suelto(), a = await pronto(c.net.send(nx, acuse('m1'))), b = await pronto(c.net.send(nx, JSON.stringify({ type: 'nexo_msg', id: 'm2', content: 'hola' })));
    (c.net.state.peerJv || (c.net.state.peerJv = {}))[nx] = 1; const j = await pronto(Promise.all([c.net.send(nx, acuse('m3')), c.net.send(nx, acuse('m4'))]));
    const ev = dados.map((x) => JSON.parse(x.ev)); await sleep(300);
    r.S14_pasos = [s, a, b, j, dados.length === 3, dados.every((x) => x.nx === nx), ev.every((e) => e.kind === 1059 && /^[0-9a-f]{128}$/.test(e.sig) && !/"m1"|hola/.test(e.content)), c.abiertas() === 0];
    // lo que contesta sola la app cuando el otro la saluda: el saludo y el aviso de calidad
    c.net.peerReads = () => Array.from(c.net.relays.keys()); const h = await pronto(c.net.send(nx, '', { hello: true })), q = await pronto(c.net.send(nx, JSON.stringify({ type: 'cq', v: 1 })));
    c.net.peerReads = () => null; const h2 = await pronto(c.net.send(nx, '', { hello: true })); // hace rato que no dice dónde lee: a todos
    r.S14_pasos.push(h, q, h2, dados.length === 6, c.abiertas() === 0); dados.length = 3;
    const s2 = await pronto(c.net.send(nx, 'x'.repeat(40000))); r.S14_pasos.push(s2 === true && c.abiertas() > 0 && dados.length === 3); return r.S14_pasos.every((x) => x === true); // lo grande, por las suyas
  });
  await caso('S15', async (c) => {
    const nx = 'nxb0000002'; let n = 0; await pareja(c, nx); window.Capacitor.Plugins.NexoBLE.netBgPublica = async () => { n++; return { ok: false }; };
    const s = await c.suelto(), a = await pronto(c.net.send(nx, acuse('m1'))); r.S15_pasos = [s, a, n === 1, c.abiertas() > 0]; return r.S15_pasos.every((x) => x === true);
  });
  await caso('S16', async (c) => {
    const nx = 'nxb0000002', otro = 'nxc0000003', M = Object.values(await importSrc('ui/ble_ack.js')).find((x) => x && x.prototype && typeof x.prototype._sendReceipt === 'function'), sale = [];
    const y = Object.create(M.prototype); Object.assign(y, { ble: { localNexoId: 'nxa0000001', net: c.net, _sendMessageNative: async (d, j) => { const o = JSON.parse(j); sale.push(d + ' ' + o.type + (o.got ? '+got' : '') + ' ' + o.msgId); return { sent: true }; } }, _contactOf: () => null, _lrNota() {}, _rcptNote() {}, _rcptLinkReady: () => true, _ackBatchOk: () => false });
    window.Capacitor.Plugins.NexoBLE.netBgDrain = async () => ({ events: [], acuses: { [nx]: ['m1', 'm5'] } }); await c.net._drainBg();
    const d = 'net:' + nx; await y.sendAck(d, 'm1'); r.S16_primero = sale.length === 0; // ya lo dio él
    await y.sendAck(d, 'm1'); await y.sendAck(d, 'm2'); await y.sendAck('net:' + otro, 'm5'); await y.sendAck(d, 'm5', undefined, { got: 1 }); await y.sendReadReceipt(d, 'm5');
    r.S16_sale = sale; return r.S16_primero && sale.join() === [d + ' ack m1', d + ' ack m2', 'net:' + otro + ' ack m5', d + ' ack+got m5', d + ' read_receipt m5'].join();
  });
  await caso('S17', async (c) => {
    const pide = [], envia = c.net._send; c.net._send = function (rr, m) { if (m[0] === 'REQ' && /^nx/.test(m[1])) pide.push(m[2].since); return envia.call(this, rr, m); };
    const s = await c.suelto(); c.net._oidaPregunta = (function (f) { return function (x) { const v = f.call(this, x); if (x) pide.suelta = true; return v; }; })(c.net._oidaPregunta);
    const ahora = Math.floor(Date.now() / 1000), oido = {}; c.net.relays.forEach((x) => { oido[x.url] = Date.now(); c.net.state.seenBy[x.url] = c.net.state.seenBy[x.url] || Date.now() - 600000; }); c.net.state.lastSeen = c.net.state.lastSeen || Date.now() - 600000;
    window.Capacitor.Plugins.NexoBLE.netBgDrain = async () => ({ events: [], oido }); pide.length = 0; c.net._oidaManda('un archivo'); const abre = await espera(c.suscrita, 10000), corto = pide.slice();
    // mientras, uno con el reloj 90 s atrás: a la app su relé no se lo da; lo oyó el teléfono y entra una vez
    const entra = [], on = c.net._onEvent; c.net._onEvent = async (e) => { entra.push(e.id); }; const evs = [{ id: 'tarde', created_at: ahora - 90 }]; window.Capacitor.Plugins.NexoBLE.netBgDrain = async () => ({ events: evs.splice(0), oido });
    c.nat.nuevo(); await espera(() => entra.length > 0, 3000); await sleep(200); const tarde = entra.join() === 'tarde'; c.net._onEvent = on;
    pide.length = 0; c.nat.listos = 1; c.nat.dice(); await espera(() => pide.length >= 3, 5000);
    r.S17_pasos = [s, abre, corto.length === 3 && corto.every((x) => x >= ahora - 45), pide.suelta === true, pide.length === 3 && pide.every((x) => x <= ahora - 110), tarde]; r.S17_desde = [corto.map((x) => x - ahora), pide.map((x) => x - ahora)];
    return r.S17_pasos.every(Boolean);
  });
  // F-226: el teléfono oye dos de los tres; el tercero (`q`) le hace esperar
  const parte = async (c) => { await espera(() => !c.net._oidaOcupada(), 5000); const u = Array.from(c.net.relays.keys()); c.nat.urls = u.slice(0, 2); c.nat.listos = 2; c.nat.faltan = { [u[2]]: 'firma por partes' }; c.nat.dice(); await vence(); await espera(() => c.enRele() === 1, 3000); return u; };
  const vivo = (c, u) => { const x = c.net.relays.get(u); return !!(x && x.ws && x.open && x.sub && x.liveSub === x.sub); }, da = (c, u, id) => { const x = c.net.relays.get(u); c.net._onRelayMsg(u, x, JSON.stringify(['EVENT', x.sub, { id, kind: 1059, created_at: Math.floor(Date.now() / 1000), tags: [], content: '' }])); };
  await caso('S18', async (c) => {
    const lee = c.net.myReads().join(), entra = []; c.net._onEvent = async (e) => { entra.push(e.id); }; const u = await parte(c), uno = c.enRele() === 1 && vivo(c, u[2]);
    da(c, u[2], 'vivo'); await c.net.tick(); await c.net.tick(); const sigue = c.enRele() === 1 && vivo(c, u[2]), dn = c.net._leeDown; if (dn) dn.forEach((v, k) => dn.set(k, v - 60000)); if (c.net._leoFuera) c.net._leoFuera.forEach((v, k) => c.net._leoFuera.set(k, v - 60000));
    const igual = c.net.myReads().join() === lee && c.net._leoAbiertos().join() === lee;
    c.nat.urls = u; c.nat.listos = 3; c.nat.dice(); await vence(); const todo = await espera(() => c.enRele() === 0, 3000);
    r.S18_pasos = [uno, sigue, entra.join() === 'vivo', igual, todo]; return r.S18_pasos.every(Boolean);
  });
  await caso('S19', async (c) => {
    const s = await c.suelto(), u = Array.from(c.net.relays.keys()), pide = [], envia = c.net._send; c.net._send = function (rr, m) { if (m[0] === 'REQ' && /^nx/.test(m[1])) pide.push(rr.url); return envia.call(this, rr, m); };
    c.nat.urls = [u[0], u[1]]; c.nat.listos = 2; c.nat.dice(); await sleep(500); c.nat.urls = u; c.nat.listos = 3; c.nat.dice(); await sleep(6000); const quieta = c.enRele() === 0 && !pide.length;
    c.nat.urls = [u[0], u[1]]; c.nat.listos = 2; c.nat.dice(); const vuelve = await espera(() => vivo(c, u[2]), 10000); await sleep(300);
    r.S19_pasos = [s, quieta, vuelve, c.enRele() === 1, pide.join() === u[2]]; return r.S19_pasos.every(Boolean);
  });
  await caso('S20', async (c) => {
    const nx = 'nxb0000002', dados = []; await pareja(c, nx); window.Capacitor.Plugins.NexoBLE.netBgPublica = async (a) => { dados.push(a); return { ok: true }; };
    const u = await parte(c), a = await pronto(c.net.send(nx, acuse('m1'))), chico = c.enRele() === 1 && dados.length === 1;
    let sin = 0; const pd = c.net._peersDownSoon; c.net._peersDownSoon = function () { sin++; return pd.call(this); }; const viejo = c.net.relays.get(u[2]).ws; c.corta(u[2]); const cae = await espera(() => c.net.relays.get(u[2]).ws !== viejo && vivo(c, u[2]), 12000); await sleep(200);
    const solo = c.enRele() === 1 && sin === 0 && !c.net._downT; c.net.wifi = true; const g = await pronto(c.net.send(nx, 'x'.repeat(40000))), todos = await espera(c.suscrita, 10000);
    r.S20_pasos = [a, chico, cae, solo, g, todos, dados.length === 1]; return r.S20_pasos.every((x) => x === true);
  });
  await caso('S23', async (c) => { // el que se quedó se cae y el teléfono ya lo oye: no se abre otra vez para soltarlo a los 30 s; y si luego deja de oírlo, se retoma
    const u = await parte(c), x = c.net.relays.get(u[2]); c.corta(u[2]); await espera(() => !x.ws, 3000); x.retryAt = Date.now() + 9e6; c.nat.urls = u; c.nat.listos = 3; c.nat.dice(); x.retryAt = 0; await c.net.tick(); await sleep(500); const quieto = c.enRele() === 0;
    c.nat.urls = u.slice(0, 2); c.nat.listos = 2; c.nat.dice(); r.S23_pasos = [quieto, await espera(() => vivo(c, u[2]) && c.enRele() === 1, 10000)]; return r.S23_pasos.every(Boolean);
  });
  await caso('S21', async (c) => { await parte(c); const uno = c.enRele() === 1; pon('visible'); r.S21_pasos = [uno, await espera(c.suscrita, 10000), c.enRele() === 3, await espera(() => c.net.online(), 3000)]; return r.S21_pasos.every(Boolean); });
  await caso('S22', async (c) => {
    window.NEXO_BUILD = '4001'; const m = await importSrc('net/net_medida.js'); await parte(c); await sleep(5200); pon('visible'); await espera(c.suscrita, 10000); const t = r.S22_dice = m.medidaTexto().split('\n').filter((x) => /la oye el teléfono|escuchó solo el teléfono|4001/.test(x)).join(' / ').slice(0, 700);
    window.NEXO_BUILD = '4002'; const t2 = m.medidaTexto(); delete window.NEXO_BUILD;
    r.S22_pasos = [/cortes:[^/]*la oye el teléfono 1/.test(t), /versión 4001[^/]*parte 1/.test(t), /127\.0\.0\.1:\d+ \(firma por partes\)/.test(t), !/versión 4001/.test(t2), /siguió despierta 5 s de 5 s/.test(t)]; return r.S22_pasos.every(Boolean);
  });
  // S24 (F-274, S24 30 y 31-12: sus conexiones abiertas 4,4 h y 1,7 h con la app detrás): los relojes de la app, parados; a los 30 s se lo dice el teléfono
  await caso('S24', async (c) => {
    await espera(() => !c.net._oidaOcupada(), 5000); c.nat.listos = 3; c.nat.dice(); await sleep(300); const antes = c.abiertas(); // nadie dispara el plazo
    c.nat.toca = true; c.nat.dice(); await espera(() => c.enRele() === 0, 5000); const suelta = c.abiertas(); c.nat.dice(); await sleep(200);
    pon('visible'); const vuelve = await espera(c.suscrita, 10000); r.S24_pasos = [antes === 3, suelta === 0, vuelve, c.abiertas() === 3]; return r.S24_pasos.every(Boolean);
  });
  const ok = ['S24', 'S1', 'S2', 'S4', 'S5', 'S6', 'S7', 'S8', 'S9', 'S10', 'S11', 'S12', 'S13', 'S14', 'S15', 'S16', 'S17', 'S18', 'S19', 'S20', 'S21', 'S22', 'S23'].every((k) => r[k] === true); r.resultado = ok ? 'OK' : 'FALLO';
  console.log = olog; console.log('RELEVOIDA ' + JSON.stringify(r)); process.exit(ok ? 0 : 1);
})().catch((e) => { process.stdout.write('RELEVOIDA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) }) + '\n'); process.exit(1); });
