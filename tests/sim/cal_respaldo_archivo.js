// Grande 14 E4a (docs/diseños_grandes/14_un_decisor.md §5 «Diseño E4a»; APROBADO revisora b57b787 cond. 1–4, CONFIRMADO validador 91782cf
// cond. 5–6): un ARCHIVO que sale por un flujo Bluetooth (ackSystem.outgoingStreams) entra al MISMO paso `respaldo` del calendario que los
// textos de E3. Antes nadie lo pasaba a otro camino si el flujo se quedaba sin ACK: «A MEDIAS» hasta que volvía el enlace (diag. 11-12
// 17:23; 14-12 01:10: 6 archivos al 1 % con internet).
//  R_m   flujo BLE sin ACK: a los RESPALDO_MS vence UNA vez, tipo ARCHIVO
//  R_m2  ACKs que avanzan cada 2 s a buen ritmo: no vence
//  R_m3  cond. 6: un trozo confirmado cada 9 s (cuentagotas): vence a la ventana de 30 s, no nunca
//  R_m4  cond. 6: un ACK que NO mueve lo confirmado no aplaza
//  R_m5  cond. 6: tope desde el inicio (RESPALDO_ARCH_N × RESPALDO_MS) aunque avance
//  R_n   ✓✓ del archivo (todo confirmado): nada
//  R_o   no se guarda en el estado (el flujo vive en memoria; tras reinicio lo lleva la reanudación de siempre)
//  R_p   net_cal: el tick de un ARCHIVO llama a `ble._respaldoArchivo`, no al buzón de textos; si no hay otro camino (false) se re-arma
//        con espera creciente (cond. 3), sin bucle
//  R_q   cond. 1: `_respaldoArchivo` pregunta a elegir() SIN ble: Wi-Fi local → el flujo SIGUE por lan desde lo confirmado
//        (`_restartStream`, M1b); internet → por net; nada más → false (no se toca el flujo)
//  R_r   cond. 2/5: un solo flujo (el BLE se pausa al moverse; no hay dos envíos del mismo msgId) y ya entregado / flujo terminado → nada
//  R_u   CAMBIOS (B) 843c17b: él fuera de línea → el archivo ENTERO al buzón de archivos y se suelta el flujo BLE (no un flujo por net)
//  R_x   CAMBIOS 1490b45: solo adjuntos (no avbig/stmedia/big) al buzón de archivos; si el buzón rechaza → PEER_ABSENT, nada colgado
//  R_w   CAMBIOS (C) 843c17b: ya entregado o seguido en vivo por lan/net ('sin_sobre') devuelve el hueco del cupo de textos
//  R_s   el arranque de un flujo BLE de archivo lo apunta (y no uno por lan/net, ni reenvío de puente ni Fénix); cada ACK lo avanza
// Uso: node cal_respaldo_archivo.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  global.window = global;
  const { Calendario, CAL } = await importSrc('core/ruta/calendario.js');
  const { netCal } = await importSrc('net/net_cal.js');
  const { BLE_SEND_METHODS } = await importSrc('ui/ble_send.js');
  const r = { prueba: 'cal_respaldo_archivo' };
  const nuevo = () => new Calendario({ rnd: () => 0.5 });
  r.R0_api = typeof Calendario.prototype.respaldoAvance === 'function' && typeof netCal.calRespaldoAvance === 'function'
    && typeof BLE_SEND_METHODS._respaldoArchivo === 'function' && typeof BLE_SEND_METHODS._respaldoFlujo === 'function'
    && typeof BLE_SEND_METHODS._respaldoFlujoAvance === 'function' && typeof CAL.RESPALDO_ARCH_N === 'number';
  if (!r.R0_api) {
    r.resultado = 'FALLO'; r.falta = 'Calendario.respaldoAvance, netCal.calRespaldoAvance, ble._respaldoArchivo/_respaldoFlujo/_respaldoFlujoAvance, CAL.RESPALDO_ARCH_N';
    console.log('CAL_RESPALDO_ARCHIVO ' + JSON.stringify(r)); process.exit(1);
  }
  const T = CAL.RESPALDO_MS, t0 = 1000000, A = { tipo: 'ARCHIVO' };
  const arch = (c, id, total) => c.respaldo(Object.assign({ msgId: id, nx: 'nxa', seq: 1, total: total, conf: 0 }, A), t0);
  // R_m
  const cm = nuevo(); arch(cm, 'f1', 100000);
  const m0 = cm.respaldos(t0 + T - 1), m1 = cm.respaldos(t0 + T), m2 = cm.respaldos(t0 + T + 1);
  r.R_m_sin_ack = m0.length === 0 && m1.length === 1 && m1[0].tipo === 'ARCHIVO' && m2.length === 0;
  // R_m2: 4000 car. cada 2 s de 400 000 (ritmo 2 car./ms → falta < 200 s… el camino alterno se estima en 300 s)
  const c2 = nuevo(); arch(c2, 'f2', 400000); let v2 = 0;
  for (let t = 2000, cf = 4000; t <= 60000; t += 2000, cf += 4000) { c2.respaldoAvance('f2', cf, 400000, t0 + t, 300000); v2 += c2.respaldos(t0 + t).length; }
  r.R_m2_avanza = v2 === 0;
  // R_m3: 200 car. cada 9 s de 200 000 → final estimado enorme: vence a la ventana (≤ 30 s + un ACK), no nunca
  const c3 = nuevo(); arch(c3, 'f3', 200000); let at3 = 0;
  for (let t = 9000, cf = 200; t <= 120000 && !at3; t += 1000) { if (t % 9000 === 0) { c3.respaldoAvance('f3', cf, 200000, t0 + t, 120000); cf += 200; } if (c3.respaldos(t0 + t).length) at3 = t; }
  r.R_m3_cuentagotas = at3 > 0 && at3 <= CAL.RESPALDO_VENTANA_MS + 9000 + T;
  r.R_m3_at = at3;
  // R_m4: ACK sin mover lo confirmado
  const c4 = nuevo(); arch(c4, 'f4', 100000); let at4 = 0;
  for (let t = 1000; t <= 3 * T && !at4; t += 1000) { if (t % 2000 === 0) c4.respaldoAvance('f4', 0, 100000, t0 + t, 120000); if (c4.respaldos(t0 + t).length) at4 = t; }
  r.R_m4_ack_quieto = at4 === T;
  // R_m5: avanza a buen ritmo pero sin estimación del otro camino (Infinity): tope desde el inicio
  const c5 = nuevo(); arch(c5, 'f5', 1e9); let at5 = 0;
  for (let t = 1000, cf = 0; t <= (CAL.RESPALDO_ARCH_N + 2) * T && !at5; t += 1000) { cf += 1000; c5.respaldoAvance('f5', cf, 1e9, t0 + t, Infinity); if (c5.respaldos(t0 + t).length) at5 = t; }
  r.R_m5_tope = at5 > 0 && at5 <= CAL.RESPALDO_ARCH_N * T;
  // R_n: todo confirmado
  const cn = nuevo(); arch(cn, 'f6', 5000); cn.respaldoAvance('f6', 5000, 5000, t0 + 3000, 120000);
  r.R_n_entregado = cn.respaldos(t0 + 10 * T).length === 0;
  // R_o
  const co = nuevo(); arch(co, 'f7', 5000); co.respaldo({ msgId: 't7', nx: 'nxa', seq: 2 }, t0);
  r.R_o_no_guarda = co.respaldosGuardables().map((x) => x.msgId).join(',') === 't7';
  // R_p: net_cal
  const nx = 'nxaaaaaaaa';
  const mk = (ble) => Object.assign({ state: {}, _saveState() {}, ble: ble }, netCal);
  const llam = { sale: 0, arch: [] };
  let respuesta = false;
  const n1 = mk({ _respaldoSale() { llam.sale++; return Promise.resolve(true); }, _respaldoArchivo(a, id) { llam.arch.push([a, id]); return Promise.resolve(respuesta); } });
  n1.calRespaldo(nx, 'fp', 1, t0, { tipo: 'ARCHIVO', total: 9000, conf: 0 });
  const p1 = n1.calRespaldoTick(t0 + T); clearTimeout(n1._calRespT);
  await new Promise((ok) => setTimeout(ok, 10));
  const p2 = n1.calRespaldoTick(t0 + T + 1); clearTimeout(n1._calRespT);
  const p3 = n1.calRespaldoTick(Date.now() + CAL.TECHO_MS + 60000); // el resultado vuelve con la hora real (fin → Date.now()) clearTimeout(n1._calRespT);
  r.R_p_tick = p1 === 1 && llam.sale === 0 && llam.arch.length >= 1 && llam.arch[0][0] === nx && llam.arch[0][1] === 'fp' && p2 === 0 && p3 === 1
    && !(n1.state.calResp || []).length;
  // R_q / R_r: el cuerpo real con un ble falso
  const mkBle = (rid, done) => {
    const restarts = [], preguntas = [];
    const st = { msgId: 'fq', deviceId: 'AA:BB:CC:DD:EE:FF', type: 'file', content: 'x'.repeat(9000), meta: { to: nx }, aborted: false, _peerNexoId: () => nx };
    const os = new Map([['fq', st]]);
    const ack = { outgoingStreams: os, isDone: () => !!done, _restartStream(s, id, next) { restarts.push(next); s.aborted = true; os.set(id, { msgId: id, deviceId: next, aborted: false }); } };
    const ble = Object.assign({ ackSystem: ack, net: { canReach: () => true, mailboxOk: () => true }, _rutaElegir(n, kind, o) { preguntas.push(o); return { id: rid, e: { orden: rid ? [rid.split(':')[0]] : [] } }; } }, BLE_SEND_METHODS);
    return { ble, restarts, preguntas, os, st };
  };
  const qL = mkBle('lan:' + nx), okL = await qL.ble._respaldoArchivo(nx, 'fq');
  const qN = mkBle('net:' + nx), okN = await qN.ble._respaldoArchivo(nx, 'fq');
  const q0 = mkBle(null), ok0 = await q0.ble._respaldoArchivo(nx, 'fq');
  const qB = mkBle('AA:BB:CC:DD:EE:FF'), okB = await qB.ble._respaldoArchivo(nx, 'fq');
  r.R_q_lan = okL === 'sin_sobre' && qL.restarts.join() === 'lan:' + nx && qL.preguntas[0] && qL.preguntas[0].sin === 'ble';
  r.R_q_net = okN === 'sin_sobre' && qN.restarts.join() === 'net:' + nx;
  r.R_q_nada = ok0 === false && q0.restarts.length === 0 && okB === false && qB.restarts.length === 0 && !q0.st.aborted;
  const qD = mkBle('lan:' + nx, true), okD = await qD.ble._respaldoArchivo(nx, 'fq');
  const qG = mkBle('lan:' + nx); qG.os.delete('fq'); const okG = await qG.ble._respaldoArchivo(nx, 'fq');
  r.R_r_un_flujo = qL.st.aborted && qL.os.size === 1 && qL.os.get('fq').deviceId === 'lan:' + nx
    && okD === 'sin_sobre' && qD.restarts.length === 0 && okG === 'sin_sobre' && qG.restarts.length === 0;
  // R_t: CAMBIOS (A) 48fafd5: pasado el tope, sin otro camino y con ACK cada 2 s: un intento por reintento creciente (no uno cada tick)
  // y el cupo del contacto libre tras cada intento que no publicó
  const ct = nuevo(); arch(ct, 'ft', 1e9); let nt = 0, cupoLibre = true;
  for (let t = 1000, cf = 0; t <= 600000; t += 1000) {
    if (t % 2000 === 0) { cf += 1000; ct.respaldoAvance('ft', cf, 1e9, t0 + t, Infinity); }
    const v = ct.respaldos(t0 + t);
    if (v.length) { nt++; ct.respaldoResultado('ft', false, t0 + t); if ((ct.salidas.nxa || []).length) cupoLibre = false; }
  }
  r.R_t_reintento_creciente = nt >= 2 && nt <= 10 && cupoLibre;
  r.R_t_n = nt;
  // R_u: CAMBIOS (B) 843c17b: él fuera de línea y yo con internet → carril «buzon»: el archivo ENTERO al buzón de archivos (no un flujo por
  // internet, que sube una ventana de 192 KB y espera a coincidir: diag. 3380 07:36, 6 archivos al 1 %); el flujo BLE se suelta (un solo
  // envío) y su promesa se cumple; el enlace BLE «listo» no lo frena (sinBle). Sin buzón de archivos → false y el flujo sigue.
  const mkBz = (filesOk, meta, falla) => { const q = mkBle(null); q.st.content = 'z'.repeat(400000); q.st.meta = meta || { to: nx, type: 'image', name: 'a.jpg' };
    q.blob = []; q.resuelto = 0; q.rechazos = []; q.st.resolve = () => { q.resuelto++; }; q.st.reject = (e) => { q.rechazos.push(e && e.code); }; q.st.abort = () => { q.st.aborted = true; };
    q.ble.net = { canReach: () => false, mailboxOk: () => true, filesOk: () => filesOk, mailboxFilesOk: () => filesOk, viaBridge: () => false };
    // ble_blobs.js arrastra la interfaz al importarse: aquí su contrato (sinBle = el enlace BLE «listo» no lo frena) y abajo su fuente
    q.ble._fileToBlobMailbox = (c, id, data, meta, online, sinBle) => { if (!sinBle || !filesOk) return null; q.blob.push([c, id, data.length, meta.to, meta.type]); return falla ? Promise.reject(new Error('sin relés')) : Promise.resolve(); };
    q.ble._rutaElegir = (n, kind, o) => { q.preguntas.push(o); return { id: null, e: { carril: o && o.buzon ? 'buzon' : 'PAUSADO', orden: [] } }; }; return q; };
  const qz = mkBz(true), okz = await qz.ble._respaldoArchivo(nx, 'fq'), qz2 = mkBz(false), okz2 = await qz2.ble._respaldoArchivo(nx, 'fq');
  r.R_u_buzon = okz === true && qz.restarts.length === 0 && qz.preguntas[0].buzon === true && qz.blob.length === 1
    && qz.blob[0].join() === [nx, 'fq', 400000, nx, 'image'].join() && qz.st.aborted === true && !qz.os.has('fq') && qz.resuelto === 1
    && okz2 === false && qz2.restarts.length === 0 && qz2.blob.length === 0 && qz2.st.aborted === false && qz2.os.has('fq');
  const srcBlobs = require('fs').readFileSync(require('path').join(require('./srcmod').buildDir, 'src/ui/ble_blobs.js'), 'utf8');
  r.R_u_sinble_fuente = /_fileToBlobMailbox\(nexoId, fileId, base64Data, meta, online, sinBle\)/.test(srcBlobs) && /if \(!sinBle && typeof self\._bleReadyFor/.test(srcBlobs);
  // R_x: CAMBIOS 1490b45: (1) solo adjuntos de verdad (image|video|file|audio sin big): avbig/stmedia o `big` no van al buzón de archivos
  // (saldrían como burbuja de chat) y el flujo BLE sigue; (2) si el buzón rechaza, la promesa del envío no queda colgada: PEER_ABSENT
  const qx1 = mkBz(true, { to: nx, type: 'avbig' }), ox1 = await qx1.ble._respaldoArchivo(nx, 'fq');
  const qx2 = mkBz(true, { to: nx, type: 'video', big: true }), ox2 = await qx2.ble._respaldoArchivo(nx, 'fq');
  const qx3 = mkBz(true, null, true), ox3 = await qx3.ble._respaldoArchivo(nx, 'fq');
  r.R_x_tipo_y_rechazo = ox1 === false && qx1.blob.length === 0 && !qx1.st.aborted && qx1.os.has('fq')
    && ox2 === false && qx2.blob.length === 0 && !qx2.st.aborted
    && ox3 === false && qx3.blob.length === 1 && qx3.rechazos.join() === 'PEER_ABSENT' && qx3.resuelto === 0;
  // R_y: por Bluetooth el archivo va ya cifrado para ese camino: al buzón de archivos va el ORIGINAL guardado (contenido, nombre y referencia), no lo cifrado;
  // si no está guardado o cambió mientras se leía, no se toca el flujo
  const sellado = (q) => { q.st.content = 'E2:aa.bb.cc:' + 'q'.repeat(400000); q.st.meta = { to: nx, type: 'image', name: 'E2:aa.bb.cc:nombre' }; const f = q.ble._fileToBlobMailbox; q.vio = []; q.ble._fileToBlobMailbox = (c, id, data, meta, o, s2) => { q.vio.push([data, meta.name, meta.type, meta.to, !!meta.blobPtr]); return f(c, id, data, meta, o, s2); }; return q; };
  const antesV = [global.vaultLoadMessages, global.vaultHydrateAttachments], guardado = { msgId: 'fq', _own: true, status: 'sending', attachmentType: 'image', attachmentPayload: 'ORIGINAL', attachmentMeta: { name: 'a.jpg', blobPtr: { v: 1 } } };
  global.vaultLoadMessages = async () => [guardado]; global.vaultHydrateAttachments = async (l) => l;
  const qy = sellado(mkBz(true)), oy = await qy.ble._respaldoArchivo(nx, 'fq'), qy3 = sellado(mkBz(true)), py3 = qy3.ble._respaldoArchivo(nx, 'fq'); qy3.os.delete('fq'); const oy3 = await py3;
  global.vaultLoadMessages = async () => [Object.assign({}, guardado, { status: 'delivered' }), Object.assign({}, guardado, { _own: false })]; const qy2 = sellado(mkBz(true)), oy2 = await qy2.ble._respaldoArchivo(nx, 'fq'); [global.vaultLoadMessages, global.vaultHydrateAttachments] = antesV;
  r.R_y_el_original = oy === true && qy.vio.length === 1 && qy.vio[0].join() === ['ORIGINAL', 'a.jpg', 'image', nx, true].join() && qy.st.aborted === true && qy.resuelto === 1
    && oy2 === false && qy2.vio.length === 0 && !qy2.st.aborted && qy2.os.has('fq') && qy3.vio.length === 0 && oy3 !== true;
  // R_w: CAMBIOS (C) 843c17b: bien SIN sobre (ya entregado o siguió en vivo por lan/net: 'sin_sobre') devuelve el hueco del cupo de textos;
  // bien POR el buzón (true) lo sigue ocupando
  const cw = nuevo(); arch(cw, 'w1', 5000); arch(cw, 'w2', 5000);
  const vw = cw.respaldos(t0 + T), ocup = (cw.salidas.nxa || []).length;
  cw.respaldoResultado('w1', true, t0 + T + 5, true); const tras1 = (cw.salidas.nxa || []).length;
  cw.respaldoResultado('w2', true, t0 + T + 5); const tras2 = (cw.salidas.nxa || []).length;
  const nw = mk({ _respaldoSale() { return Promise.resolve(true); }, _respaldoArchivo() { return Promise.resolve('sin_sobre'); } });
  nw.calRespaldo(nx, 'fw', 1, t0, { tipo: 'ARCHIVO', total: 9000, conf: 0 });
  const tw = Date.now() + T; nw.calRespaldoTick(tw); clearTimeout(nw._calRespT);
  const ocW = (nw._cal().salidas[nx] || []).length;
  await new Promise((ok) => setTimeout(ok, 10)); clearTimeout(nw._calRespT);
  r.R_w_cupo_sin_sobre = vw.length === 2 && ocup === 2 && tras1 === 1 && tras2 === 1 && ocW === 1 && (nw._cal().salidas[nx] || []).length === 0;
  // R_v: menores: un flujo SANO (ACK reciente) no se mueve si le queda poco ni si el otro no sigue desde lo confirmado (M1b); atascado sí
  const mkV = (left, resumes, hace) => { const q = mkBle('lan:' + nx); q.st.content = 'x'.repeat(300000); q.st.lastAckAt = Date.now() - hace; q.st.ackedChars = () => 300000 - left;
    q.ble.ackSystem._peerResumes = () => resumes; return q; };
  const w1 = mkV(5000, true, 1000), w2 = mkV(200000, false, 1000), w3 = mkV(200000, false, 60000);
  const ov1 = await w1.ble._respaldoArchivo(nx, 'fq'), ov2 = await w2.ble._respaldoArchivo(nx, 'fq'), ov3 = await w3.ble._respaldoArchivo(nx, 'fq');
  r.R_v_sano_no_se_mueve = ov1 === false && w1.restarts.length === 0 && ov2 === false && w2.restarts.length === 0 && ov3 === 'sin_sobre' && w3.restarts.length === 1;
  // R_s: arranque y avance
  const ap = [], av = [];
  const bs = Object.assign({ net: { calRespaldo(a, id, q, now, o) { ap.push([a, id, o && o.tipo]); return true; }, calRespaldoAvance(a, id, cf, tot) { av.push([a, id, cf, tot]); } } }, BLE_SEND_METHODS);
  const fl = (dev, meta, type) => ({ msgId: 'fs', deviceId: dev, type: type || 'file', content: 'y'.repeat(3000), meta: Object.assign({ seq: 1, to: nx }, meta || {}), _peerNexoId: () => nx, ackedChars: () => 1200 });
  bs._respaldoFlujo(fl('AA:BB:CC:DD:EE:FF')); bs._respaldoFlujo(fl('lan:' + nx)); bs._respaldoFlujo(fl('net:' + nx));
  bs._respaldoFlujo(fl('AA:BB:CC:DD:EE:FF', { fwd: true })); bs._respaldoFlujo(fl('AA:BB:CC:DD:EE:FF', { dst: 'nxbbbbbbbb' }));
  bs._respaldoFlujo(fl('AA:BB:CC:DD:EE:FF', { type: 'fenix' }, 'file'));
  // 3448 (revisora 03:45 (5)): Fénix sigue fuera del respaldo NET de calidad aunque ahora cambie de carril (lo reelige fenix._devArchivo)
  const apFx = []; const bsFx = Object.assign({ net: { calRespaldo(a, id) { apFx.push(id); return true; } } }, BLE_SEND_METHODS);
  bsFx._respaldoFlujo(fl('AA:BB:CC:DD:EE:FF', { type: 'fenix', fx: 'seg' }, 'file'));
  r.R_s_fenix_fuera = apFx.length === 0;
  bs._respaldoFlujoAvance(fl('AA:BB:CC:DD:EE:FF'));
  r.R_s_arma = ap.length === 1 && ap[0][0] === nx && ap[0][1] === 'fs' && ap[0][2] === 'ARCHIVO'
    && av.length === 1 && av[0][2] === 1200 && av[0][3] === 3000;
  r.resultado = Object.keys(r).filter((k) => /^R/.test(k) && k !== 'R_m3_at' && k !== 'R_t_n').every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CAL_RESPALDO_ARCHIVO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('CAL_RESPALDO_ARCHIVO ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
