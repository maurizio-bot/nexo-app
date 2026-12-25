// Grande 14 E3 (docs/diseños_grandes/14_un_decisor.md §5 E3; APROBADO revisora bc2ec8c con cond. 1–3): la red de seguridad de entrega
// (buzón + toque a los 10 s sin ✓✓ de un texto que salió por un camino local) deja de ser un setTimeout suelto por mensaje
// (ble_send.js `_armDeliverySafetyNet`) y pasa a ser un PASO del calendario: `respaldo(o, now)` lo apunta, `respaldos(now)` da los
// vencidos UNA vez (en el diario), `proximo()` lo cuenta (el único temporizador) y sobrevive al reinicio.
//  R_a  reinicio: lo guardable (cond. 1: SOLO id/contacto/seq/respaldoAt, sin el sobre) se carga en un calendario nuevo y sale igual
//  R_b  con ✓✓ antes de los 10 s no sale
//  R_c  oculto (react/edit/estado) y oferta de llamada no se apuntan
//  R_d  dos `respaldos()` seguidos dan uno solo; el diario lo lleva y otro ejecutor que lo une no lo repite
//  R_e  cond. 2: los vencidos al arrancar respetan el cupo por contacto (≤ SOBRES_MIN por minuto); el resto, en el minuto siguiente
//  R_f  cond. 3: buzón fallido → reintento normal (espera creciente de texto) y queda en el diario
//  R_g  `proximo()` cuenta el respaldo
//  R_h  net_cal (cond. 1): `calRespaldo` guarda en el estado SOLO id/contacto/seq/respaldoAt; tras «reinicio» (otro NetLink con ese estado)
//       el tick a los 10 s llama UNA vez al cuerpo de ble (`_respaldoSale`)
//  R_i  cond. 4 del validador (cbe84ae): UN solo paso a internet: el respaldo sale y, en ese mismo tick, el decisor que también elige
//       net para ese texto encuentra la compuerta cerrada (en vuelo): una publicación, no dos
//  R_j  ✓✓ por Bluetooth a los 9 s: el tick de los 10 s no publica nada y el estado ya no lo guarda
//  R_k  CAMBIOS (1) a2cf74b, con el `_respaldoSale` REAL (ble_send.js): tras reinicio, sin el texto en memoria, sale al BUZÓN el sobre de
//       la cola persistida (vault) por su msgId; no `_resendPendingMessages` (el mismo Bluetooth que no confirmó)
//  R_k2 CAMBIOS 2280284: tras reinicio un ADJUNTO (guardado como «[adjunto]») sale con su dato: ubicación por el buzón como
//       {type:'attachment'} con el payload; foto y voz por el buzón de ARCHIVOS; nunca «[adjunto]»
//  R_l  CAMBIOS (2): lo que estaba saliendo (respFuera) se guarda: tras un reinicio con la publicación a medias vuelve a salir; y una
//       publicación que no contesta en PLAZO_TEXTO_MS cuenta como fallo (vuelve al reintento, no queda «respaldado para siempre»)
//  F-17 S2 (diagnóstico real: «red de seguridad» 6 veces en 25 s para el MISMO mensaje):
//  R_n  buzón que siempre falla, azar al mínimo: ≤ 2 salidas del mismo mensaje en 25 s; tras TOPE_HORA salidas rápidas, la siguiente
//       espera LENTO_MS (≤ TOPE_HORA + 1 en la primera hora); el camino no se cierra (sigue saliendo, espaciado)
//  R_o  lo mismo por el camino real (NetLink + `_respaldoSale` de ble_send.js con el buzón rechazando): ≤ 2 sobres al buzón en 25 s
//  R_p  tras salir BIEN, volver a pedir el respaldo del mismo mensaje no lo saca otra vez antes de LENTO_MS; pasado ese tiempo sin ✓✓
//       sí vuelve a salir (el camino no se cierra) y con ✓✓ no
//  R_q  lo mismo por el camino real: `_armDeliverySafetyNet` de un reenvío tras salir bien no manda otro sobre al buzón a los 10 s
//  R_r  reinicio a media racha de fallos: lo guardado conserva la cuenta (solo números, nunca el sobre) y no vuelve a empezar la ráfaga
// Uso: node cal_respaldo.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  global.window = global;
  const { Calendario, CAL } = await importSrc('core/ruta/calendario.js');
  const r = { prueba: 'cal_respaldo' };
  const fn = (c, k) => typeof c[k] === 'function';
  const nuevo = () => new Calendario({ rnd: () => 0.5 });
  const c = nuevo();
  r.R0_api = fn(c, 'respaldo') && fn(c, 'respaldos') && fn(c, 'respaldoResultado') && fn(c, 'respaldosGuardables') && fn(c, 'respaldosCargar')
    && typeof CAL.RESPALDO_MS === 'number';
  if (!r.R0_api) {
    r.resultado = 'FALLO'; r.falta = 'Calendario.respaldo/respaldos/respaldoResultado/respaldosGuardables/respaldosCargar y CAL.RESPALDO_MS';
    console.log('CAL_RESPALDO ' + JSON.stringify(r)); process.exit(1);
  }
  const T = CAL.RESPALDO_MS, t0 = 1000000;
  // R_a: reinicio
  c.respaldo({ msgId: 'm1', nx: 'nxa', seq: 7 }, t0);
  const g = c.respaldosGuardables();
  const c2 = nuevo(); c2.respaldosCargar(JSON.parse(JSON.stringify(g)));
  const sal = c2.respaldos(t0 + T);
  r.R_a_reinicio = Array.isArray(g) && g.length === 1 && Object.keys(g[0]).sort().join(',') === 'msgId,nx,respaldoAt,seq'
    && c2.respaldos(t0 + T - 1).length === 0 && sal.length === 1 && sal[0].msgId === 'm1' && sal[0].nx === 'nxa' && sal[0].seq === 7;
  // R_b: ✓✓ antes
  const cb = nuevo(); cb.respaldo({ msgId: 'm2', nx: 'nxa', seq: 1 }, t0); cb.acuse('m2', t0 + 3000);
  r.R_b_acuse_antes = cb.respaldos(t0 + T + 1).length === 0;
  // R_c: oculto y llamada
  const cc = nuevo();
  const a1 = cc.respaldo({ msgId: 'q1', nx: 'nxa', seq: 1, oculto: true }, t0), a2 = cc.respaldo({ msgId: 'k1', nx: 'nxa', seq: 2, llamada: true }, t0);
  r.R_c_oculto_llamada = a1 === false && a2 === false && cc.respaldos(t0 + T).length === 0 && cc.respaldosGuardables().length === 0;
  // R_d: una sola vez, en el diario, y el otro ejecutor no lo repite
  const cd = nuevo(); cd.respaldo({ msgId: 'm3', nx: 'nxa', seq: 1 }, t0);
  const d1 = cd.respaldos(t0 + T), d2 = cd.respaldos(t0 + T + 5);
  const otro = new Calendario({ quien: 'nativo', rnd: () => 0.5 }); otro.respaldosCargar([{ msgId: 'm3', nx: 'nxa', seq: 1, respaldoAt: t0 + T }]);
  otro.unir(cd.diario);
  r.R_d_una_vez = d1.length === 1 && d2.length === 0 && cd.diario.some((e) => e.msgId === 'm3' && e.ev === 'respaldo')
    && otro.respaldos(t0 + T + 10).length === 0;
  // R_e: cupo por contacto al arrancar
  const ce = nuevo(); const lista = [];
  for (let i = 0; i < 10; i++) lista.push({ msgId: 'e' + i, nx: 'nxb', seq: i, respaldoAt: t0 - 60000 });
  ce.respaldosCargar(lista);
  // (los 6 primeros dan su resultado: desde CAMBIOS (2) a2cf74b, uno sin resultado en PLAZO_TEXTO_MS cuenta como fallo y vuelve)
  const e1 = ce.respaldos(t0); e1.forEach((x) => ce.respaldoResultado(x.msgId, true, t0 + 500));
  const e2 = ce.respaldos(t0 + 1000), e3 = ce.respaldos(t0 + 61000);
  r.R_e_cupo = e1.length === CAL.SOBRES_MIN && e2.length === 0 && e3.length === 10 - CAL.SOBRES_MIN;
  // R_f: buzón fallido → reintento normal + diario
  const cf = nuevo(); cf.respaldo({ msgId: 'm4', nx: 'nxa', seq: 1 }, t0);
  const f1 = cf.respaldos(t0 + T); cf.respaldoResultado('m4', false, t0 + T + 100);
  r.R_f2_cupo = !(cf.salidas.nxa || []).length; // menor de 4eb2f59: sin publicar no gasta cupo del contacto
  const f2 = cf.respaldos(t0 + T + 101), f3 = cf.respaldos(t0 + T + 100 + CAL.TECHO_MS);
  r.R_f_fallo = f1.length === 1 && f2.length === 0 && f3.length === 1 && cf.diario.some((e) => e.msgId === 'm4' && e.ev === 'respaldo_fallo');
  // R_g: proximo()
  const cg = nuevo(); cg.respaldo({ msgId: 'm5', nx: 'nxa', seq: 1 }, t0);
  r.R_g_proximo = cg.proximo() === t0 + T;
  // R_h–R_j: el paso en net_cal.js (mixin de NetLink) con un ble falso
  const { netCal } = await importSrc('net/net_cal.js');
  const mk = (state, sale) => Object.assign({ state: state, _saveState() {}, ble: { _respaldoSale: sale } }, netCal);
  r.R_h0_api = typeof netCal.calRespaldo === 'function' && typeof netCal.calRespaldoTick === 'function';
  if (r.R_h0_api) {
    const nx = 'nxaaaaaaaa', st = {}; let llam = [];
    const n1 = mk(st, (a, b, q) => { llam.push([a, b, q]); return Promise.resolve(true); });
    n1.calRespaldo(nx, 'mh', 3, t0);
    const g1 = JSON.parse(JSON.stringify(st.calResp || null));
    clearTimeout(n1._calRespT);
    const n2 = mk(JSON.parse(JSON.stringify(st)), (a, b, q) => { llam.push([a, b, q]); return Promise.resolve(true); });
    const h0 = n2.calRespaldoTick(t0 + T - 1), h1 = n2.calRespaldoTick(t0 + T); clearTimeout(n2._calRespT);
    await new Promise((ok) => setTimeout(ok, 10));
    r.R_h_reinicio = Array.isArray(g1) && g1.length === 1 && Object.keys(g1[0]).sort().join(',') === 'msgId,nx,respaldoAt,seq'
      && h0 === 0 && h1 === 1 && llam.length === 1 && llam[0][0] === nx && llam[0][1] === 'mh' && llam[0][2] === 3;
    // R_i: el cuerpo publica (calSale como net.send) y queda en vuelo; el decisor pregunta a la compuerta en ese mismo tick
    let pub = 0; const ti = t0 + T;
    const n3 = mk({}, (a, b) => { if (n3.calPermiso(a, b, ti).ok) { pub++; n3.calSale(a, b, 5, ti); } return new Promise(() => {}); });
    n3.calRespaldo(nx, 'mi', 1, t0); n3.calRespaldoTick(ti); clearTimeout(n3._calRespT);
    await new Promise((ok) => setTimeout(ok, 10));
    if (n3.calPermiso(nx, 'mi', ti + 50).ok) { pub++; n3.calSale(nx, 'mi', 5, ti + 50); }
    r.R_i_un_paso = pub === 1;
    // R_j: ✓✓ a los 9 s
    let pj = 0; const sj = {};
    const n4 = mk(sj, () => { pj++; return Promise.resolve(true); });
    n4.calRespaldo(nx, 'mj', 1, t0); n4.calAcuse('mj'); const j1 = n4.calRespaldoTick(t0 + T); clearTimeout(n4._calRespT);
    r.R_j_acuse_9s = j1 === 0 && pj === 0 && !(sj.calResp || []).some((x) => /mj$/.test(x.msgId));
  }
  // R_k: el cuerpo real de ble_send.js
  const { BLE_SEND_METHODS } = await importSrc('ui/ble_send.js');
  if (r.R_h0_api) {
    const nx = 'nxaaaaaaaa', MACW = 'aa:bb:cc:dd:ee:01', st = {}, buzon = [], reenv = [];
    const n1 = mk(st, () => Promise.resolve(true)); n1.calRespaldo(nx, 'mk', 4, t0); clearTimeout(n1._calRespT);
    global.vaultLoadMessages = (c) => Promise.resolve(c === nx ? [{ msgId: 'mk', content: 'SOBRE-K', seq: 4, _own: true, status: 'sending' }] : []); // F-119: lo que la app expone de verdad (el chat entero, con su estado)
    const ble = Object.assign({ net: { mailboxOk: () => true }, ackSystem: { isDone: () => false, pendingAcks: new Map() }, _noteWakePending() {},
      _sendViaNetMailbox(a, c, id, q) { buzon.push([a, c, id, q]); return Promise.resolve(); }, _resendPendingMessages(a) { reenv.push(a); } }, BLE_SEND_METHODS);
    const n2 = mk(JSON.parse(JSON.stringify(st)), null); n2.ble = ble;
    n2.calRespaldoTick(t0 + T); clearTimeout(n2._calRespT);
    await new Promise((ok) => setTimeout(ok, 30));
    r.R_k_buzon_tras_reinicio = buzon.length === 1 && buzon[0][1] === 'SOBRE-K' && buzon[0][2] === 'mk' && buzon[0][3] === 4 && reenv.length === 0;
    // R_w (F-119, lectura en frío): lo que ya no vale no sale al buzón, tampoco con el texto aún en memoria
    const hoy = Date.now(), idw = (n, ms) => 'msg' + (hoy - (ms || 0)) + 'www' + n, D = 86400000, almacen = {}, antesW = global.window, antesV = global.vaultLoadMessages;
    global.vaultLoadMessages = () => Promise.resolve(Object.values(almacen)); if (!global.window) global.window = global; global.window.vaultLoadMessages = global.vaultLoadMessages;
    const { setBlocked } = await importSrc('ui/bloqueo.js'), W = async (id, m, txt, b) => { // ¿sale? b = cambios al objeto ble
      buzon.length = 0; if (m) almacen[id] = Object.assign({ msgId: id, content: 'W', _own: true, status: 'sending', timestamp: hoy }, m); else delete almacen[id];
      const x = Object.assign({}, ble, { _respTxt: new Map(txt ? [[id, 'W']] : []), ackSystem: { isDone: () => false, pendingAcks: new Map() } }, b || {});
      await x._respaldoSale(nx, id, 1); return buzon.length === 1;
    };
    r.R_w_vale = await W(idw(1), {}, true) && await W(idw(2), {}, false) && await W(idw(3), { status: 'sent' }, false) && await W(idw(4), null, true); // el último: aún no guardado
    r.R_w_borrado = !(await W(idw(5), { deleted: true }, true)) && !(await W(idw(6), { deleted: true }, false));
    r.R_w_vencido = !(await W(idw(7, 4 * D), {}, true)) && !(await W(idw(8, 4 * D), { status: 'sent' }, true));
    let nat = 0; const vuelo = idw(9);
    await W(vuelo, { deleted: true }, false, { ackSystem: { isDone: () => false, pendingAcks: new Map([[vuelo, { deviceId: MACW, content: 'SOBRE' }]]) }, _sendMessageNative() { nat++; return Promise.resolve(); } });
    r.R_w_borrado_en_vuelo = nat === 0;
    r.R_w_grupo_con_acuse_local = !(await W('gm' + hoy + 'ab_aaaaaaaa', { status: 'sent', hidden: true }, false));
    global.window.NEXO_disappearOf = () => ({ ttl: 1000, ts: hoy - 9e6 }); r.R_w_temporal = !(await W(idw(10), { timestamp: hoy - 5000 }, true)); delete global.window.NEXO_disappearOf;
    setBlocked(nx, true); r.R_w_bloqueado = !(await W(idw(11), {}, true)) && !(await W(idw(12), {}, false)); setBlocked(nx, false);
    // borrar para mí quita el mensaje del chat: se olvidan también su texto y su apunte (y las copias de un grupo)
    const ow = Object.assign({}, ble, { _respTxt: new Map([['gm1a', 'x'], ['gm1a_aaaaaaaa', 'x'], ['otro', 'x']]) }), nw = mk({}, null); nw.calRespaldo(nx, 'gm1a_aaaaaaaa', 1, t0); nw.calRespaldo(nx, 'otro', 1, t0); clearTimeout(nw._calRespT); ow.net = nw;
    if (typeof ow._respaldoOlvida === 'function') ow._respaldoOlvida('gm1a'); clearTimeout(nw._calRespT);
    r.R_w_olvida = Array.from(ow._respTxt.keys()).join() === 'otro' && Array.from(nw._cal().resp.keys()).join() === nx + '|otro';
    global.vaultLoadMessages = antesV; if (antesW === undefined) delete global.window; buzon.length = 0;
    // R_k2: adjuntos tras reinicio
    const adj = { mu: { attachmentType: 'location', attachmentPayload: 'LAT,LON' }, mf: { attachmentType: 'image', attachmentPayload: 'B64FOTO' }, mv: { attachmentType: 'audio', attachmentPayload: 'B64VOZ' },
      mg: { attachmentType: 'file', attachmentMeta: { big: true, name: 'g.apk', size: 9e7 } }, mn: { attachmentType: 'image', attachmentPayload: 'B64NULA' } }; // 4eb2f59 cond. 1 y 2
    global.vaultLoadMessages = (c) => Promise.resolve(Object.keys(adj).map((id) => ({ _own: true, status: 'pending', msgId: id, content: '[adjunto]', attachmentRef: 'ref-' + id, attachmentType: adj[id].attachmentType, attachmentMeta: adj[id].attachmentMeta, seq: 9 })));
    global.vaultHydrateAttachments = (l) => Promise.resolve(l.map((m) => Object.assign({}, m, { attachmentPayload: adj[m.msgId].attachmentPayload })));
    const blobs = []; buzon.length = 0;
    const sa = {}; const na = mk(sa, () => Promise.resolve(true)); Object.keys(adj).forEach((id) => na.calRespaldo(nx, id, 9, t0)); clearTimeout(na._calRespT);
    const nb = mk(JSON.parse(JSON.stringify(sa)), null);
    nb.ble = Object.assign({}, ble, { _fileToBlobMailbox(a, id, b64) { if (id === 'mn') return null; blobs.push([id, b64]); return Promise.resolve(); } });
    nb.calRespaldoTick(t0 + T); clearTimeout(nb._calRespT);
    await new Promise((ok) => setTimeout(ok, 30));
    const bz = (id) => buzon.filter((b) => b[2] === id);
    // cond. 1 (4eb2f59): el GRANDE manda su tarjeta (payload 'big'); cond. 2: foto sin buzón de archivos (null) → sobre por el buzón
    r.R_k2_grande_tarjeta = bz('mg').length === 1 && JSON.parse(bz('mg')[0][1]).payload === 'big' && JSON.parse(bz('mg')[0][1]).meta.big === true;
    r.R_k2_blob_null = bz('mn').length === 1 && JSON.parse(bz('mn')[0][1]).payload === 'B64NULA';
    r.R_k2_adjuntos = !buzon.some((b) => b[1] === '[adjunto]') && buzon.length === 3 && bz('mu').length === 1 && /LAT,LON/.test(bz('mu')[0][1]) &&
      blobs.length === 2 && blobs.some((b) => b[0] === 'mf' && b[1] === 'B64FOTO') && blobs.some((b) => b[0] === 'mv' && b[1] === 'B64VOZ');
    // R_l: respFuera guardado y plazo
    const sl = {}; let sal = 0;
    const n3 = mk(sl, () => { sal++; return new Promise(() => {}); });
    n3.calRespaldo(nx, 'ml', 1, t0); n3.calRespaldoTick(t0 + T); clearTimeout(n3._calRespT);
    const n4 = mk(JSON.parse(JSON.stringify(sl)), () => { sal++; return new Promise(() => {}); });
    const l1 = n4.calRespaldoTick(t0 + T + 1000); clearTimeout(n4._calRespT);
    const c5 = nuevo(); c5.respaldo({ msgId: 'mp', nx: 'nxa', seq: 1 }, t0); c5.respaldos(t0 + T);
    const p1 = c5.respaldos(t0 + T + CAL.PLAZO_TEXTO_MS - 1).length, p2 = c5.respaldos(t0 + T + CAL.PLAZO_TEXTO_MS + CAL.TECHO_MS).length;
    r.R_l_fuera = sal === 2 && l1 === 1 && p1 === 0 && p2 === 1 && c5.diario.some((e) => e.msgId === 'mp' && e.ev === 'respaldo_fallo');
  }
  // ---------- F-17 S2 ----------
  {
    const min = () => new Calendario({ rnd: () => 0 }), HORA = 3600000;
    // Corre el calendario de hecho en hecho (su `proximo()`), con el buzón fallando siempre; devuelve las horas de cada salida
    const racha = (cal, id, desde, hasta, tope) => {
      const sal = []; let t = desde;
      while (t <= hasta && sal.length < tope) {
        if (cal.respaldos(t).some((x) => x.msgId === id)) { sal.push(t); cal.respaldoResultado(id, false, t); }
        const nt = cal.proximo(); if (!isFinite(nt)) break;
        t = Math.max(nt, t + 1);
      }
      return sal;
    };
    const en = (sal, ms) => sal.filter((t) => t - sal[0] < ms).length;
    // R_n
    const cn = min(); cn.respaldo({ msgId: 'n1', nx: 'nxa', seq: 1 }, t0);
    const sn = racha(cn, 'n1', t0 + T, t0 + T + 3 * HORA, 200);
    // R_s (F-17 S2): «sin internet o sin token» no publica nada: no gasta el tope por hora (si no, al volver internet la copia al
    // buzón esperaría hasta 30 min); sigue con la espera creciente de siempre (≤ TECHO_MS + suelo)
    const cs = min(); cs.respaldo({ msgId: 's1', nx: 'nxa', seq: 1 }, t0);
    const ss = []; { let t = t0 + T; for (let i = 0; i < 400 && ss.length < 8 && t < t0 + T + 3 * HORA; i++) { if (cs.respaldos(t).some((x) => x.msgId === 's1')) { ss.push(t); cs.respaldoResultado('s1', false, t, false, true); } const nt = cs.proximo(); if (!isFinite(nt)) break; t = Math.max(nt, t + 1); } }
    r.R_s_sin_red_no_gasta_tope = ss.length === 8 && ss.every((t, i) => i === 0 || t - ss[i - 1] < CAL.LENTO_MS);
    // R_t (F-17 S2, revisión): sin red el hueco del tope se devuelve, pero la espera seguía doblándose (suelo hasta TECHO_MS = 10 min):
    // tras muchos intentos sin internet, al volver la red la copia al buzón tardaba 10–20 min. Sin red (no se publica nada, el intento
    // es barato) la espera no pasa de SIN_ACK_MAX_MS (60 s), con azar incluido. El tope por hora de lo SÍ publicado se respeta.
    const sinRed = (rnd) => { const c = new Calendario({ rnd }); c.respaldo({ msgId: 't1', nx: 'nxa', seq: 1 }, t0); const o = []; let t = t0 + T;
      for (let i = 0; i < 400 && o.length < 11 && t < t0 + T + 6 * HORA; i++) { if (c.respaldos(t).some((x) => x.msgId === 't1')) { o.push(t); c.respaldoResultado('t1', false, t, false, true); } const nt = c.proximo(); if (!isFinite(nt)) break; t = Math.max(nt, t + 1); }
      return o.slice(1).map((x, i) => x - o[i]); };
    const g0 = sinRed(() => 0), g1 = sinRed(() => 0.999);
    r.R_t_num = { hueco_max_s: Math.round(Math.max.apply(null, g0) / 1000), hueco_max_azar_s: Math.round(Math.max.apply(null, g1) / 1000) };
    r.R_t_sin_red_espera_corta = g0.length === 10 && g1.length === 10 && g0.concat(g1).every((g) => g <= CAL.SIN_ACK_MAX_MS);
    const ct = min(); ct.respaldo({ msgId: 't2', nx: 'nxa', seq: 1 }, t0);
    const st = racha(ct, 't2', t0 + T, t0 + T + HORA, CAL.TOPE_HORA);                     // TOPE_HORA salidas publicadas y fallidas
    let t4 = ct.proximo(); const o4 = ct.respaldos(t4).length; ct.respaldoResultado('t2', false, t4, false, true); // la siguiente, sin red
    r.R_t_tope_hora_se_respeta = st.length === CAL.TOPE_HORA && o4 === 1 && ct.proximo() - t4 >= CAL.LENTO_MS - HORA / 2 && ct.proximo() - st[0] >= HORA - 1;
    r.R_n_25s = sn.length >= 2 && en(sn, 25000) <= 2;
    r.R_n_hora = sn.length > CAL.TOPE_HORA && sn[CAL.TOPE_HORA] - sn[CAL.TOPE_HORA - 1] >= CAL.LENTO_MS && en(sn, HORA) <= CAL.TOPE_HORA + 1;
    r.R_n_sigue = sn.length >= CAL.TOPE_HORA + 2 && sn.length <= 3 * (CAL.TOPE_HORA + 2); // sigue saliendo a las 3 h (no se cierra), sin ráfaga
    r.R_n_num = { en25s: en(sn, 25000), enHora: en(sn, HORA), en3h: sn.length };
    // R_p
    const cp = min(); cp.respaldo({ msgId: 'p1', nx: 'nxa', seq: 1 }, t0);
    const p0 = cp.respaldos(t0 + T).length; cp.respaldoResultado('p1', true, t0 + T + 200);
    cp.respaldo({ msgId: 'p1', nx: 'nxa', seq: 1 }, t0 + T + 1000);                       // el reenvío vuelve a pedirlo
    let pAntes = 0; for (let t = t0 + T + 1000; t < t0 + T + 200 + CAL.LENTO_MS; t += 5000) pAntes += cp.respaldos(t).length;
    const pDesp = cp.respaldos(t0 + T + 200 + CAL.LENTO_MS + T).length;                    // mucho después y sin ✓✓: sí
    const cp2 = min(); cp2.respaldo({ msgId: 'p2', nx: 'nxa', seq: 1 }, t0); cp2.respaldos(t0 + T); cp2.respaldoResultado('p2', true, t0 + T + 200);
    cp2.respaldo({ msgId: 'p2', nx: 'nxa', seq: 1 }, t0 + T + 1000); cp2.acuse('p2', t0 + T + 5000);
    r.R_p_no_repite = p0 === 1 && pAntes === 0;
    r.R_p_no_cierra = pDesp === 1 && cp2.respaldos(t0 + T + 200 + CAL.LENTO_MS + T).length === 0;
    // R_r
    const cr = min(); cr.respaldo({ msgId: 'r1', nx: 'nxa', seq: 1 }, t0);
    const sr = racha(cr, 'r1', t0 + T, t0 + T + 25000, 2);                                 // dos salidas fallidas y se «reinicia»
    const gr = JSON.parse(JSON.stringify(cr.respaldosGuardables()));
    const cr2 = min(); cr2.respaldosCargar(gr);
    const sr2 = racha(cr2, 'r1', sr[sr.length - 1] + 1, t0 + T + HORA, 200);
    const todas = sr.concat(sr2);
    r.R_r_reinicio = sr.length === 2 && gr.length === 1 && Object.keys(gr[0]).every((k) => ['msgId', 'nx', 'seq', 'respaldoAt', 'n', 'sal'].indexOf(k) >= 0)
      && en(todas, 25000) <= 2 && en(todas, HORA) <= CAL.TOPE_HORA + 1;
    // R_o y R_q: el camino real (NetLink + ble_send.js) con el reloj de la prueba (el resultado del buzón vuelve con Date.now())
    if (r.R_h0_api) {
      const nx = 'nxaaaaaaaa', real = Date.now; let reloj = t0;
      const turno = async () => { for (let i = 0; i < 6; i++) await new Promise((ok) => setImmediate(ok)); };
      Date.now = () => reloj;
      try {
        const mkBle = (envia) => Object.assign({ net: null, ackSystem: { isDone: () => false, pendingAcks: new Map() }, _noteWakePending() {},
          _sendViaNetMailbox: envia, _resendPendingMessages() {} }, BLE_SEND_METHODS);
        // R_o: el buzón rechaza siempre
        const bo = []; global.vaultLoadMessages = () => Promise.resolve([{ msgId: 'mo', content: 'SOBRE-O', seq: 2, _own: true, status: 'sending' }]);
        const no = mk({}, null); no.mailboxOk = () => true; no.ble = mkBle((a, c, id) => { bo.push(reloj); return Promise.reject(new Error('buzón caído')); }); no.ble.net = no;
        no._cal().rnd = () => 0;
        no.ble._armDeliverySafetyNet(nx, 'hola', 'mo', 2); clearTimeout(no._calRespT);
        for (let i = 0; i < 200 && bo.length < 50; i++) {
          const nt = no._cal().proximo(); if (!isFinite(nt) || nt > t0 + T + HORA) break;
          reloj = Math.max(nt, reloj + 1); no.calRespaldoTick(reloj); clearTimeout(no._calRespT); await turno(); clearTimeout(no._calRespT);
        }
        r.R_o_real_25s = bo.length >= 2 && en(bo, 25000) <= 2 && en(bo, HORA) <= CAL.TOPE_HORA + 1;
        r.R_o_num = { en25s: en(bo, 25000), enHora: en(bo, HORA) };
        // R_q: sale bien y un reenvío vuelve a armar la red de seguridad
        reloj = t0; const bq = []; global.vaultLoadMessages = () => Promise.resolve([{ msgId: 'mq', content: 'SOBRE-Q', seq: 3, _own: true, status: 'sending' }]);
        const nq = mk({}, null); nq.mailboxOk = () => true; nq.ble = mkBle(() => { bq.push(reloj); return Promise.resolve(); }); nq.ble.net = nq;
        nq._cal().rnd = () => 0;
        nq.ble._armDeliverySafetyNet(nx, 'hola', 'mq', 3); clearTimeout(nq._calRespT);
        reloj = t0 + T; nq.calRespaldoTick(reloj); clearTimeout(nq._calRespT); await turno(); clearTimeout(nq._calRespT);
        const q1 = bq.length;
        reloj += 1000; nq.ble._armDeliverySafetyNet(nx, 'hola', 'mq', 3); clearTimeout(nq._calRespT);   // el reenvío del mismo mensaje
        for (let t = reloj + T; t <= t0 + T + 60000; t += T) { reloj = t; nq.calRespaldoTick(reloj); clearTimeout(nq._calRespT); await turno(); clearTimeout(nq._calRespT); }
        r.R_q_real_no_repite = q1 === 1 && bq.length === 1;
        // R_u (F-17 S2, revisión 2): «sin token del buzón» (hay internet, pero el contacto no tiene buzón: mailboxOk falso) puede ser
        // PERMANENTE: no es «sin internet». Su reintento sigue con la espera creciente de siempre (10 s, 20, 40… hasta 10–20 min), no
        // cada ≤ 60 s sin fin (un intento + un guardado por minuto y por mensaje). Camino real: NetLink (net_cal) + ble_send.js.
        reloj = t0; const bu = []; global.vaultLoadMessages = () => Promise.resolve([{ msgId: 'mu', content: 'SOBRE-U', seq: 5, _own: true, status: 'sending' }]);
        const nu = mk({}, null); nu.mailboxOk = () => false; nu.online = () => true; nu.ble = mkBle(() => Promise.resolve()); nu.ble.net = nu;
        nu.ble._noteWakePending = () => { bu.push(reloj); };                                 // cada intento del respaldo pasa por aquí
        nu._cal().rnd = () => 0;
        nu.ble._armDeliverySafetyNet(nx, 'hola', 'mu', 5); clearTimeout(nu._calRespT);
        for (let i = 0; i < 400 && bu.length < 200; i++) {
          const nt = nu._cal().proximo(); if (!isFinite(nt) || nt > t0 + T + HORA) break;
          reloj = Math.max(nt, reloj + 1); nu.calRespaldoTick(reloj); clearTimeout(nu._calRespT); await turno(); clearTimeout(nu._calRespT);
        }
        r.R_u_num = { en10min: en(bu, 600000), enHora: en(bu, HORA) };
        r.R_u_sin_token_espera_creciente = bu.length >= 3 && en(bu, 600000) <= 7 && en(bu, HORA) <= 12; // 10+20+40+80+160+320 s > 10 min → 6–7; sigue (no se cierra)
        // R_v: sin internet de verdad 10 vueltas (espera corta, R_t), vuelve la red y el buzón rechaza el primer intento: ese es el PRIMER
        // fallo real y su reintento llega por el suelo corto (10 s + azar), no a 10–20 min (los intentos sin red no cuentan como fallos)
        for (const az of [0, 0.999]) {
          reloj = t0; const iv = [], bv = []; let red = false; global.vaultLoadMessages = () => Promise.resolve([{ msgId: 'mv', content: 'SOBRE-V', seq: 6, _own: true, status: 'sending' }]);
          const nv = mk({}, null); nv.online = () => red; nv.mailboxOk = () => red;
          nv.ble = mkBle(() => { bv.push(reloj); return Promise.reject(new Error('buzón caído')); }); nv.ble.net = nv;
          nv.ble._noteWakePending = () => { iv.push(reloj); };
          nv._cal().rnd = () => az;
          nv.ble._armDeliverySafetyNet(nx, 'hola', 'mv', 6); clearTimeout(nv._calRespT);
          for (let i = 0; i < 400 && bv.length < 1; i++) {
            if (iv.length >= 10) red = true;                                                // tras 10 intentos sin red, vuelve internet
            const nt = nv._cal().proximo(); if (!isFinite(nt) || nt > t0 + T + 6 * HORA) break;
            reloj = Math.max(nt, reloj + 1); nv.calRespaldoTick(reloj); clearTimeout(nv._calRespT); await turno(); clearTimeout(nv._calRespT);
          }
          const sig = nv._cal().proximo() - (bv[0] || 0);
          const k = az ? 'azar' : 'min';
          (r.R_v_num = r.R_v_num || {})[k + '_s'] = Math.round(sig / 1000);
          r['R_v_vuelve_la_red_suelo_corto_' + k] = iv.length === 11 && bv.length === 1 && sig > 0 && sig <= 30000;
        }
        // R_w (F-17b): sin la parte de internet (net nulo) no se publicó nada: es «sin internet» (≤ 60 s), no «sin buzón» (hasta 10–20 min)
        const bw = Object.assign({ net: null, ackSystem: { isDone: () => false, pendingAcks: new Map() }, _noteWakePending() {} }, BLE_SEND_METHODS);
        r.R_w_sin_net_es_sin_red = (await bw._respaldoVa(nx, 'mw', 7, null, false)) === 'sin_red';
        // R_x (F-17b): 8 intentos sin buzón y el contacto gana buzón: sale en el primer repaso, UNA vez; sin buzón, el repaso no adelanta nada
        reloj = t0; const ix = [], bx = []; let buz = false; global.vaultLoadMessages = () => Promise.resolve([{ msgId: 'mx', content: 'SOBRE-X', seq: 8, _own: true, status: 'sending' }]);
        const nz = mk({}, null); nz.online = () => true; nz.mailboxOk = () => buz; nz.ble = mkBle(() => { bx.push(reloj); return Promise.resolve(); }); nz.ble.net = nz;
        nz.ble._noteWakePending = () => { ix.push(reloj); }; nz._cal().rnd = () => 0;
        nz.ble._armDeliverySafetyNet(nx, 'hola', 'mx', 8); clearTimeout(nz._calRespT);
        const repasa = async (t) => { reloj = t; nz.calRespaldoTick(reloj); clearTimeout(nz._calRespT); await turno(); clearTimeout(nz._calRespT); };
        for (let i = 0; i < 40 && ix.length < 8; i++) await repasa(Math.max(nz._cal().proximo(), reloj + 1));
        const n8 = ix.length, faltaba = nz._cal().proximo() - reloj;
        await repasa(reloj + 5000); const quieto = ix.length === n8;
        buz = true; await repasa(reloj + 5000); const sale = bx.length;
        for (let i = 0; i < 6; i++) await repasa(reloj + 5000);
        r.R_x_gana_buzon_sale_ya = n8 === 8 && faltaba > 60000 && quieto && sale === 1 && bx.length === 1;
        r.R_x_num = { n8, faltaba, quieto, sale, total: bx.length };
      } finally { Date.now = real; }
    }
  }
  r.resultado = Object.keys(r).filter((k) => /^R/.test(k) && !/_num$/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('CAL_RESPALDO ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { process.stdout.write('CAL_RESPALDO ' + JSON.stringify({ prueba: 'cal_respaldo', resultado: 'FALLO', error: String(e && e.stack || e) }) + '\n'); process.exit(1); });
