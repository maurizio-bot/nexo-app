// SEG-M2 parte 2, lo que halló la lectura en frío de la pregunta personal (motor real, sin radio; la app entera va en pregunta.js).
//  L1 quien se hace pasar por guardián con una pimienta suya no puede probar respuestas fuera de línea con lo que contesta el teléfono nuevo; L1b acertar él
//     la única que probó sí (control). L2 acertar no deja al guardián sin poder servir otra vez; L3 un guardián que tarda en despertar: sale igual y gasta UN intento;
//  L4 mientras se cambia la pregunta, los depósitos siguen llevando la anterior, y a quien no está en el reparto no se le deposita sin ella; L5 contestó bien
//     pero falló el envío: sale al repetirse la petición; L6 uno acierta y otro está en espera: a su hora sale solo; L7 cambiarla muchas veces no gasta el chip;
//  L8 un aviso que no es en persona no quita el alta, y la petición de alta sin su marca no toca la llave del PIN; L9 un fallo pasajero del chip se reintenta;
//  L10 una pieza sellada por otro no da la respuesta por buena; L11 al borrar el contacto se va también lo de la pregunta.
//  L12 a L19, la segunda lectura: cambio de guardián y cuenta recién recuperada sin perder la pregunta, un trozo no da por buena una respuesta mala, altas viejas,
//     topes sin nadie delante, qué se dice, conversación pisada e intento sin guardar.
//  L20 a L22, la tercera: entra un guardián del que aún no se sabe si la entiende (la app acaba de abrir): nadie recibe el depósito sin ella hasta saberlo, o 24 h;
//     (L23: tampoco si el desconocido se va y entra otro en la misma vuelta, ni con el reloj adelantado; L24: solo cuenta lo que viene firmado por él);
//     lo que dijo queda en el contacto, y también lo dice el saludo de internet; un reintento solo que acaba mal se dice y mira a los demás.
// Uso: node preguntafrio.js
'use strict';
const nodeCrypto = require('crypto');
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const { oprfApi } = require('./mock_oprf');
const rst = global.setTimeout; global.setTimeout = (f, ms, ...a) => rst(f, ms >= 20000 ? ms / 100 : ms, ...a); // las esperas largas, 100 veces más cortas
const espera = (ms) => new Promise((r) => rst(r, ms)), hx = (n) => nodeCrypto.randomBytes(n).toString('hex');
const hasta = async (f, ms) => { const t = process.hrtime.bigint(); while (Number(process.hrtime.bigint() - t) / 1e6 < ms) { if (f()) return true; await espera(15); } return false; };
const Q = '¿Qué rompí en casa de Lola?', A = 'El jarrón azul';
(async () => {
  const lg = console.log; console.log = () => {}; console.warn = () => {};
  const w = new JSDOM('<!doctype html><body></body>', { url: 'https://g.nexo.test/' }).window, realNow = Date.now; let salto = 0; Date.now = () => realNow() + salto;
  global.window = w; global.document = w.document; global.CustomEvent = w.CustomEvent; global.localStorage = w.localStorage; Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
  const { fenixRecMixin } = await importSrc('fenix/fenix_rec.js'), O = await importSrc('fenix/fenix_oprf.js'), PG = await importSrc('fenix/fenix_pregunta.js'), GD = await importSrc('fenix/fenix_guarda.js'), CA = await importSrc('fenix/fenix_carril.js'), FM = await importSrc('fenix/fenix_firma.js');
  const { fenixPurgaMixin } = await importSrc('fenix/fenix_purga.js'), E2E = await importSrc('vault/e2e_crypto.js'), PR = await importSrc('vault/e2e_proto.js'); await E2E.initE2E();
  const MIPK = E2E.e2eMyPublicKey(), DU = 'nxduenno01', C = 'nxguarda0c', D = 'nxguarda0d', N = 'nxnuevo001';
  const ok = {}, info = {};
  const telefono = (nx, chip) => {
    const nat = { opts: {} }, t = Object.assign({}, fenixPurgaMixin, fenixRecMixin, O.fenixOprfMixin, PG.fenixPreguntaMixin, GD.fenixGuardaMixin, FM.fenixFirmaMixin, { nx, nat, store: { owners: {}, segs: {} }, requests: new Map(), cfg: {}, roto: {}, opPeers: new Map(), opNivel: chip ? 2 : 1, ent: null, _opc: {}, ev: [],
      me: () => nx, init: async () => {}, tick() {}, _contacts: () => [], _saveState: async () => {}, _saveStore: async () => {}, _opGuardar: async () => {}, _opCont: async function () { return this._opc; }, _ctlOk: async () => true,
      _recoveryEvent(s, x) { this.ev.push(Object.assign({ state: s }, x || {})); } });
    const api = oprfApi(nat, (n, f) => (a) => new Promise((res, rej) => f({ resolve: res, reject: (m, c) => rej(Object.assign(new Error(m), { code: c })) }, a || {})));
    t._opPl = () => (chip ? api : null); t.api = api; return t;
  };
  // Una red entre teléfonos: filtro(de, a, o) → false = falla el envío; un número = tarda eso
  let filtro = () => 0; const red = {};
  const une = (...ts) => ts.forEach((t) => { red[t.nx] = t; t.ble = { net: { sendFenix: async (a, o) => { const f = filtro(t.nx, a, o); if (f === false) throw new Error('sin red'); rst(() => { if (red[a]) red[a].onNet(Object.assign({ from: t.nx, pk: MIPK }, o)); }, f || 0); } } }; });
  // El dueño con su alta de verdad con cada guardián
  const dueno = (gs) => {
    const d = telefono(DU, false); d.state = { v: 1, ep: 1, n: 2, t: 2, nodes: {}, shares: [] }; d._readyDevice = (g) => 'net:' + g; d._devArchivo = () => null;
    gs.forEach((g) => { d.state.nodes[g.nx] = { idx: 1, ep: 1 }; d.notaPg(g.nx, 1); d.opPeers.set(g.nx, g.opNivel); g._ctl = async (dev, o) => { if (o.type === 'fr') d._onOprfResp(o, 'net:' + g.nx); }; });
    d._ctlSigned = (dev, nx, o) => gs.find((g) => g.nx === nx)._onOprfEval(d.toca ? d.toca(o) : o, DU, dev, { net: true }); d.pings = new Map(); return d;
  };
  const abre = async (d, a) => { if (d.puertaPregunta) await d.puertaPregunta(a); }; // parte 3: cambiarla pide antes la de ahora
  const vueltas = async (d, n) => { for (let i = 0; i < (n || 3); i++) { d._pgUlt = {}; await d._pgTick(d.state); } };
  const reparte = (d, gs) => { d.state.redo = null; d._pgReparto(d.state); gs.forEach((g, i) => { const rec = { idx: i + 1, share: hx(32), bh: 'aa', ep: d.state.ep, n: 3, t: 3, blob: 'QUJD', gs: gs.map((x) => x.nx), name: 'Ana' }; CA.fxPutExtras(rec, { pg: d._pgPut(g.nx) }); g.store.owners[DU] = rec; }); };
  const monta = async () => { const c = telefono(C, true), d = telefono(D, false), du = dueno([c, d]); une(c, d); await du.setPregunta(Q, A); await vueltas(du); reparte(du, [c, d]); return { c, d, du }; };
  // Teléfono nuevo con las pimientas de alguien en persona; cada guardián escribe bien el código
  const recupera = async (m, gs, pims) => {
    const n = telefono(N, false); une(n); n.recovery = { rid: hx(8), asked: {}, askedNet: {}, pieces: {}, kbs: {}, kws: {}, gs: {}, pz: {}, pin: null, startedAt: Date.now(), done: false, pk: MIPK };
    n.recovery.gs[DU] = {}; (gs || []).forEach((g) => { n.recovery.gs[DU][g.nx] = 1; });
    n._pgPimientas(n.recovery, DU, pims || Object.assign({}, m.c.store.owners[DU].pg.p, m.d.store.owners[DU].pg.p));
    n._askNetPending();
    for (const g of gs || []) { await hasta(() => [...g.requests.values()].some((q) => q.rid0 === n.recovery.rid && q.sas), 3000); const q = [...g.requests.values()].find((x) => x.rid0 === n.recovery.rid); await g.answerRecovery(q.key, DU, q.sas); }
    return n;
  };
  const trozos = (n) => Object.values((n.recovery && n.recovery.pieces[DU]) || {}).map((p) => p.by).sort().join(','), pide = (n) => n.ev.some((e) => e.state === 'need_pregunta');
  const gastados = (g) => Object.keys(g._opc).filter((k) => k.indexOf(DU + '_') === 0).reduce((a, k) => a + (g._opc[k].n || 0), 0);

  { // L1: un guardián falso (C) con pimienta suya
    const m = await monta(); const espia = async (prueba) => {
      const pim = hx(32), pg = m.c.store.owners[DU].pg, n = await recupera(m, [], { [C]: pim }); n.recovery.askedNet[C] = 1;
      const kF = hx(32), visto = {}; const manda = async (o) => n.onNet({ k: 'fqp', from: C, rid: n.recovery.rid, pk: MIPK, d: await PR.e2eSealControl('preg', C, N, MIPK, Object.assign({ rid: n.recovery.rid }, o)) });
      const a2 = await PG.pgA2(prueba, pg.s, pg.i), ch = hx(16);
      red[C] = { onNet: async (o) => { if (o.k !== 'fqp') return; const x = (await PR.e2eOpenControl('preg', N, C, o.d, { noE1: true })).obj;
        if (x.k === 'r') { visto.x = O.fxOprfEvalRef(kF, O.fxOprfPunto(a2, DU + '|pg').toHex(false)); const v = PG.pgV(a2, pim, visto.x, DU, C); visto.sid = PG.pgSid && PG.pgSid(ch, n.recovery.rid, MIPK, C, DU);
          if (PG.pgLado) { visto.l = PG.pgLado(v, visto.sid); } await manda({ k: 'c', ch, x: O.fxOprfEvalRef(kF, x.B), Y: visto.l && visto.l.Y }); }
        if (x.k === 'a') visto.a = x; } };
      await manda({ k: 'p', o: DU, q: pg.q, s: pg.s, i: pg.i, h: nodeCrypto.createHash('sha256').update(Buffer.from(pim, 'hex')).digest('hex'), op: 1 });
      await hasta(() => pide(n), 3000); n.recoveryPregunta(A).catch(() => {}); await hasta(() => visto.a, 5000);
      let sale = null; // el diccionario, con todo lo que él sabe
      for (const t of ['la lámpara', 'un plato', A]) { const b2 = await PG.pgA2(t, pg.s, pg.i), xt = O.fxOprfEvalRef(kF, O.fxOprfPunto(b2, DU + '|pg').toHex(false)), v = PG.pgV(b2, pim, xt, DU, C);
        if (visto.a && visto.a.pr && PG.pgPrueba && PG.pgPrueba(v, ch, n.recovery.rid, MIPK, C, DU) === visto.a.pr) sale = t;
        if (visto.a && visto.a.Y && PG.pgClave) { const K = PG.pgClave(visto.l, visto.a.Y, visto.sid, v); if (K && PG.pgConf(K) === visto.a.c) sale = t; } }
      return [!!visto.a, sale];
    };
    const a = await espia('un vaso'), b = await espia(A); info.L1 = [a, b]; ok.L1_guardian_falso_no_prueba = a[0] && a[1] === null; ok.L1b_control = b[0] && b[1] === A;
  }
  { // L2: dos recuperaciones seguidas con el mismo guardián
    const m = await monta(); let bien = 0; for (let i = 0; i < 2; i++) { const n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); await n.recoveryPregunta(A); if (await hasta(() => trozos(n) === C, 3000)) bien++; } info.L2 = bien; ok.L2_sirve_otra_vez = bien === 2;
  }
  { // L3: el guardián despierta cuando ya venció la espera
    const m = await monta(), n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000);
    let primera = true; filtro = (de, a, o) => { if (o.k === 'fqp' && a === C && primera) { primera = false; return 1500; } return 0; };
    n.recoveryPregunta(A).catch(() => {}); const loop = setInterval(() => n._askNetPending(), 100); const s = await hasta(() => trozos(n) === C, 7000); clearInterval(loop); filtro = () => 0;
    info.L3 = [s, gastados(m.c), m.c.nat.oprfStats.evaluadas]; ok.L3_guardian_dormido = s && m.c.nat.oprfStats.evaluadas === 2; // el alta y UN intento
  }
  { // L4: cambio de pregunta a medias, y un guardián fuera del reparto
    const m = await monta(), antes = m.du._pgPut(C); await abre(m.du, A); await m.du.setPregunta('¿Cómo se llamaba mi barco?', 'Gaviota'); const p = m.du._pgPut(C), q = m.du._pgPut(D); m.du.state.nodes.nxguarda0e = { idx: 3, ep: -1 };
    ok.L4_sigue_la_anterior = !!p && !!q && p.q === Q && p.op === antes.op && p.v === antes.v; ok.L4_fuera_del_reparto_espera = m.du._pgPut('nxguarda0e') === null;
  }
  { // L5: acertó, pero el trozo no salió
    const m = await monta(), n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); let falla = true; filtro = (de, a, o) => (o.k === 'rec' && falla ? false : 0);
    n.recoveryPregunta(A).catch(() => {}); await espera(900); falla = false; const loop = setInterval(() => n._askNetPending(), 100); ok.L5_sale_al_repetir = await hasta(() => trozos(n) === C, 4000); clearInterval(loop); filtro = () => 0;
  }
  { // L6: D en espera por un fallo de antes; C acierta PRIMERO; D sale solo a su hora
    const m = await monta(); let n = await recupera(m, [m.d]); await hasta(() => pide(n), 3000); await n.recoveryPregunta('la lámpara'); const kc = Object.keys(m.d._opc).find((k) => m.d._opc[k].until > 0); m.d._opc[kc].until = Date.now() + 150000; // 1,5 s de las de aquí
    n = await recupera(m, [m.c, m.d]); await hasta(() => Object.keys(n.recovery.pgQ || {}).length === 2, 3000); await n.recoveryPregunta(A); const dd = await hasta(() => trozos(n) === C, 3000); salto += 160000; info.L6 = [dd, await hasta(() => trozos(n) === [C, D].sort().join(','), 4000)]; ok.L6_a_su_hora_solo = info.L6.every(Boolean); n.recovery = null;
  }
  { // L7: 15 cambios de pregunta
    const m = await monta(); for (let i = 0; i < 15; i++) { await abre(m.du, i ? 'numero ' + 'abcdefghijklmnop'[i - 1] : A); await m.du.setPregunta('¿Qué número pensé hoy?', 'numero ' + 'abcdefghijklmnop'[i]); await vueltas(m.du); reparte(m.du, [m.c, m.d]); }
    const rec = m.c.store.owners[DU].pg, us = [...m.c.nat.keyUsos.values()]; info.L7 = [rec.op, us]; ok.L7_cambiarla_no_gasta_el_chip = !!rec.op && Math.max(...us) >= 10;
    const n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); await n.recoveryPregunta('Número O'); ok.L7_y_sirve = await hasta(() => trozos(n) === C, 3000);
  }
  { // L8
    const m = await monta(), kid = m.du.state.pgx[C].kid; await m.du._pgPong({ oqp: '' }, C, false); ok.L8_aviso_a_distancia_no_quita = !!m.du.state.pgx[C] && m.du.state.pgx[C].kid === kid;
    m.du.toca = (o) => { const x = Object.assign({}, o); delete x.pg; return x; }; await abre(m.du, A); await m.du.setPregunta('¿Otra pregunta mía?', 'respuesta'); await vueltas(m.du); info.L8 = [...m.c.nat.keystore.keys()]; ok.L8_sin_marca_no_toca_el_PIN = !m.c.nat.keystore.has('nexo_fx_oprf_' + DU);
  }
  { // L9
    const c = telefono(C, true), d = telefono(D, false), du = dueno([c, d]), ev = c.api.fxOprfEvaluar; c.api.fxOprfEvaluar = async () => { throw new Error('ocupado'); }; await du.setPregunta(Q, A); await vueltas(du); const sin = !(du.state.pgx[C] || {}).kid; c.api.fxOprfEvaluar = ev; salto += 86400000 + 60000; await vueltas(du); ok.L9_se_reintenta = sin && !!(du.state.pgx[C] || {}).kid;
  }
  { // L10: mientras C trabaja llega una pieza «de C» sellada con otra clave
    const m = await monta(), n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); filtro = (de, a, o) => (de === C && o.k === 'fqp' ? 0 : de === C && o.k === 'rec' ? 3000 : 0);
    n.recoveryPregunta('la lámpara').catch(() => {}); n._pgLlego(n.recovery, C, 'OTRA'); await espera(50); const st = Object.values(n.recovery.pgQ)[0]; for (let i = 0; i < 30; i++) { if (st.ok || st.fin) n._pgLlego(n.recovery, C, 'OTRA'); await espera(15); } filtro = () => 0;
    ok.L10_otra_clave_no_vale = !n.recovery.pgA;
  }
  { // L11
    const m = await monta(); await m.c._opGuardar(); w.Capacitor = { Plugins: { NexoBLE: Object.assign({}, m.c.api) } }; const f = Object.keys(fenixPurgaMixin).find((k) => /ya no es mi contacto: borro/.test(String(fenixPurgaMixin[k]))); await m.c[f](DU); info.L11 = [f, Object.keys(m.c._opc), [...m.c.nat.keystore.keys()]]; ok.L11_se_borra_todo = !info.L11[1].length && !info.L11[2].length; delete w.Capacitor;
  }
  // ---- Segunda lectura en frío (ya con CPace): L12 a L19
  { // L12: un guardián se va y entra otro que ya dijo que la entiende: nadie se queda sin la pregunta
    const m = await monta(), s = m.du.state, E = 'nxguarda0e'; m.du.opPeers.set(E, 2); m.du.notaPg(E, 1); await m.du._pgTick(s); delete s.nodes[D]; s.nodes[E] = { idx: 2, ep: -1 }; m.du._pgReparto(s);
    ok.L12_cambio_de_guardian = (m.du._pgPut(C) || {}).q === Q && (m.du._pgPut(E) || {}).q === Q;
  }
  { // L13: recién recuperada, sin haber oído aún a los guardianes: nada sale sin la pregunta y se vuelve a repartir ya
    const m = await monta(), pg = m.du.state.pg, d2 = telefono(DU, false); d2.opPeers.set(C, 2); d2.state = { v: 1, ep: 1, n: 2, t: 2, shares: [], nodes: { [C]: { idx: 1, ep: 1 }, [D]: { idx: 2, ep: 1 } } }; d2._readyDevice = () => null; d2._devArchivo = () => null;
    d2._pgHeredar(d2.state, { pgA: { q: pg.q, s: pg.s, i: pg.i, a2: pg.a2 } }); const antes = d2._pgPut(C); await d2._pgTick(d2.state); const toca = !!d2.state.redo; d2.state.redo = null; d2._pgReparto(d2.state);
    ok.L13_recien_recuperada = antes === null && toca && (d2._pgPut(C) || {}).q === Q && (d2._pgPut(D) || {}).q === Q;
  }
  { // L14: con una respuesta mala en marcha, llega un trozo de ESE guardián (lo dio en persona, o su app está modificada): no la da por buena
    const m = await monta(), n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); let ult = null; filtro = (de, a, o) => (de === C && o.k === 'fqp' && Object.values(n.recovery.pgQ)[0].fase === 'a' ? 3000 : 0);
    n.recoveryPregunta('la lámpara').catch(() => {}); await hasta(() => { ult = Object.values(n.recovery.pgQ)[0]; return ult.fase === 'a'; }, 5000); n._pgLlego(n.recovery, C, ult.pk); await espera(30); filtro = () => 0;
    info.L14 = ult.fase; ok.L14_un_trozo_no_la_da_por_buena = !n.recovery.pgA && !ult.ok;
  }
  { // L15: lo dimos por perdido (al volver borra su llave), o perdió el depósito: su alta de antes ya no vale; un «no lo tengo» seguido no la quita
    const m = await monta(), s = m.du.state, kid = (s.pgx[C] || {}).kid; if (m.du._pgMiss) await m.du._pgMiss(C); const recien = (s.pgx[C] || {}).kid === kid; salto += 25 * 3600000; if (m.du._pgMiss) await m.du._pgMiss(C); const quita = !(s.pgx[C] || {}).kid;
    await vueltas(m.du); const otra = (s.pgx[C] || {}).kid; s.nodes[C].lost = true; await m.du._pgTick(s); ok.L15_alta_vieja_fuera = !!kid && recien && quita && !!otra && otra !== kid && !s.pgx[C];
  }
  const nuevo = (gs, x) => { const n = telefono(N, false), r = n.recovery = { rid: hx(8), done: false, pk: MIPK, pgQ: {}, pgPim: {}, askedNet: {}, pieces: {} }; gs.forEach((g) => { r.pgQ[g] = Object.assign({ o: DU, q: Q, s: 'ss', i: 1, h: 'h' + g, pk: MIPK, idOk: true }, x); r.pgPim[DU + '|' + g + '|h' + g] = hx(32); }); return n; };
  { // L16: sola, 2 veces con cada uno y 24 en total
    const gs = Array.from({ length: 30 }, (_, i) => 'nxguarda' + (10 + i)), n = nuevo(gs), r = n.recovery, veces = {}; r.pgA = { q: Q, s: 'ss', i: 1, a2: '00' }; n._pgIntento = async (_r, g) => { veces[g] = (veces[g] || 0) + 1; (r.pgC = r.pgC || {})[g] = (r.pgC[g] || 0) + 1; return { k: 'n', err: 'no' }; };
    for (let i = 0; i < 6; i++) { n._pgMira(r); await espera(40); } const tot = Object.values(veces).reduce((a, b) => a + b, 0); info.L16 = [tot, Math.max(...Object.values(veces))]; ok.L16_topes_sin_nadie_delante = tot === 24 && info.L16[1] <= 2;
  }
  { // L17: uno bloqueado y otro que dice «mal»: se dice «mal»; uno dormido con otro libre: se dice que hay otro
    let n = nuevo([C, D]); n._pgIntento = async (r, g) => { r.pgQ[g].hasta = Infinity; return g === C ? { k: 'n', err: 'bloq' } : { k: 'n', err: 'mal', until: Date.now() + 900000 }; }; const que = await n._pgContesta(n.recovery, { q: Q, s: 'ss', i: 1, a2: '00' });
    n._pgLuego = () => {}; const e1 = n.ev[n.ev.length - 1] || {}; n = nuevo([C, D]); n._pgIntento = async (r, g) => { r.pgQ[g].fase = 'r'; return { err: 'tarda' }; }; await n._pgContesta(n.recovery, { q: Q, s: 'ss', i: 1, a2: '00' }); const e2 = n.ev[n.ev.length - 1] || {};
    info.L17 = [que, e1.state, e2.state, e2.otra]; ok.L17_dice_lo_que_paso = que === 'mal' && e1.state === 'pregunta_mal' && e2.state === 'pregunta_tarda' && e2.otra === true;
  }
  { // L18: alguien habla en nombre de un guardián con ID de los de antes: no pisa la conversación que ya tiene su pimienta
    const n = nuevo([C], { idOk: false, pk: 'LADEEL', s: hx(16), i: PG.PG_Q_MAX && 2 }), r = n.recovery, st = r.pgQ[C]; const E1 = (await importSrc('fenix/fenix_regla.js')).FX_PIN_A2;
    await n._pgDelGuardian(r, C, { s: 'OTRA', obj: { k: 'p', rid: r.rid, o: DU, q: 'x?', s: hx(16), i: E1, h: hx(32), u: 'z' } }, ''); ok.L18_no_lo_pisan = r.pgQ[C] === st;
  }
  { // L19: el intento no se pudo guardar en el disco: no se contesta
    const m = await monta(), n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); m.c._opGuardar = async () => false; const antes = m.c.nat.oprfStats.evaluadas, que = await n.recoveryPregunta(A); info.L19 = que; ok.L19_sin_guardar_no_contesta = que === 'no' && m.c.nat.oprfStats.evaluadas === antes && !trozos(n);
  }
  // ---- Tercera lectura en frío: L20 a L22
  const E = 'nxguarda0e', cambia = (s) => { delete s.nodes[D]; s.nodes[E] = { idx: 2, ep: -1 }; };
  { // L20: entra E, de quien no se sabe nada todavía
    const m = await monta(), s = m.du.state, ha = {}; m.du.pgPeers = {}; cambia(s); await m.du._pgTick(s); s.redo = null; m.du._pgReparto(s); ha.retiene = m.du._pgPut(C) === null && m.du._pgPut(E) === null;
    await m.du._pgTick(s); ha.sigue = m.du._pgPut(C) === null; m.du.notaPg(E, 1); await m.du._pgTick(s); ha.toca = !!s.redo; s.redo = null; m.du._pgReparto(s); ha.con = (m.du._pgPut(C) || {}).q === Q && (m.du._pgPut(E) || {}).q === Q;
    const v = await monta(), sv = v.du.state; v.du.pgPeers = {}; cambia(sv); v.du._pgReparto(sv); const r0 = v.du._pgPut(C) === null; v.du.notaPg(E, 0); await v.du._pgTick(sv); ha.vieja_no_atasca = r0 && v.du._pgPut(C) === undefined; // una app de antes, que lo ha dicho: el camino de hoy
    const t = await monta(), st = t.du.state; t.du.pgPeers = {}; cambia(st); t.du._pgReparto(st); const r1 = t.du._pgPut(C) === null; salto += 23 * 3600000; await t.du._pgTick(st); const r2 = t.du._pgPut(C) === null; t.du._pgReparto(st); salto += 2 * 3600000; await t.du._pgTick(st); ha.con_tope = r1 && r2 && t.du._pgPut(C) === undefined;
    const pg = m.du.state.pg, h = telefono(DU, false); h.state = { v: 1, ep: 1, n: 2, t: 2, shares: [], nodes: { [C]: { idx: 1, ep: 1 }, [D]: { idx: 2, ep: 1 } } }; h._readyDevice = () => null; h._devArchivo = () => null; h._pgHeredar(h.state, { pgA: { q: pg.q, s: pg.s, i: pg.i, a2: pg.a2 } }); cambia(h.state); h._pgReparto(h.state); ha.recuperada = h._pgPut(C) === null;
    info.L20 = ha; ok.L20_sin_saberlo_no_sale_sin_ella = Object.values(ha).every(Boolean);
  }
  { // L21: lo dicho queda en el contacto (también en la copia de la cuenta) y va en el saludo de internet
    const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js'), { NetLink } = await importSrc('net/net_link.js'), CD = await importSrc('fenix/cuenta_datos.js'), ha = {}; const vc = [{ nexoId: E, publicKey: 'pk', proto: 2, fx: 3 }]; w.vaultLoadContacts = global.vaultLoadContacts = () => vc; w.vaultSaveContacts = global.vaultSaveContacts = (l) => { vc.splice(0, vc.length, ...l); };
    const cuerpo = NetLink.prototype._helloFields.call({ tor: {}, _ownHealthy: () => false, _repH: () => '', _noAbren: () => [], myReads: () => [], _readsVersion: () => 1, _wakeK: 1 }, {}); ha.saludo = cuerpo.pg === 1;
    const m = await monta(), s = m.du.state, b = Object.assign({}, BLE_KEY_METHODS, { fenix: m.du }); m.du._contacts = () => vc; b._noteNetCaps(E, 3, '', 0, cuerpo.pg || 0); ha.contacto = vc[0].pg === 1; ha.copia = CD.cuentaContactos(vc)[0].pg === 1;
    m.du.pgPeers = {}; cambia(s); m.du._pgReparto(s); ha.tras_reiniciar = (m.du._pgPut(C) || {}).q === Q && (m.du._pgPut(E) || {}).q === Q; b._noteNetCaps(E, 3, '', 0, 0); ha.no_baja = vc[0].pg === 1;
    info.L21 = ha; ok.L21_se_recuerda = Object.values(ha).every(Boolean); [w, global].forEach((o) => { delete o.vaultLoadContacts; delete o.vaultSaveContacts; });
  }
  { // L22: C dormía; se le vuelve a preguntar solo y acaba en «espera»: se dice. Y si acierta, se contesta sola a D
    const p = async (x) => { const n = nuevo([C], { u: 'u1', idOk: false }), r = n.recovery, a = { q: Q, s: hx(16), i: (await importSrc('fenix/fenix_regla.js')).FX_PIN_A2, a2: '00' }; r.pgQ[C] = Object.assign(r.pgQ[C], { s: a.s, i: a.i, fase: 'r', tarde: true, a }); r.pgPim[DU + '|' + C + '|' + 'c'.repeat(64)] = hx(32);
      n._pgIntento = async (_r, g) => { r.pgQ[g].hasta = x.until || 0; if (x.k === 'ok') { r.pgQ[g].ok = true; r.pgA = a; } return x; }; let mira = 0; n._pgMira = () => { mira++; }; await n._pgDelGuardian(r, C, { s: MIPK, obj: { k: 'p', rid: r.rid, o: DU, q: Q, s: a.s, i: a.i, h: 'c'.repeat(64), u: 'u2' } }, ''); await espera(30); return [mira, (n.ev[n.ev.length - 1] || {}).state || '']; };
    info.L22 = [await p({ k: 'n', err: 'espera', until: Date.now() + 900000 }), await p({ k: 'ok' }), await p({ err: 'tarda' })]; ok.L22_el_reintento_se_dice = info.L22[0][0] > 0 && info.L22[0][1] === 'pregunta_espera' && info.L22[1][0] > 0 && !/^pregunta_/.test(info.L22[1][1]) && info.L22[2][1] === '';
  }
  { // L23
    const F = 'nxguarda0f', m = await monta(), s = m.du.state, ha = {}; m.du.pgPeers = {}; cambia(s); m.du._pgReparto(s); s.nodes[E].lost = true; await m.du._pgTick(s); delete s.nodes[E]; s.nodes[F] = { idx: 2, ep: -1 }; m.du._pgReparto(s); ha.releva = m.du._pgPut(C) === null && m.du._pgPut(F) === null;
    const v = await monta(), sv = v.du.state; v.du.pgPeers = {}; cambia(sv); salto += 30 * 86400000; v.du._pgReparto(sv); salto -= 30 * 86400000; await v.du._pgTick(sv); const r0 = v.du._pgPut(C) === null; salto += 25 * 3600000; await v.du._pgTick(sv); ha.reloj = r0 && v.du._pgPut(C) === undefined;
    info.L23 = ha; ok.L23_relevo_y_reloj = Object.values(ha).every(Boolean);
  }
  { // L24
    const { BLE_KEY_METHODS } = await importSrc('ui/ble_keys.js'), ha = {}, vc = [{ nexoId: E, publicKey: MIPK, proto: 2, fx: 3 }]; w.vaultLoadContacts = () => vc; w.vaultSaveContacts = (l) => { vc.splice(0, vc.length, ...l); };
    const m = await monta(), b = Object.assign({}, BLE_KEY_METHODS, { fenix: m.du }), dice = () => { const s = m.du.state; m.du._contacts = () => vc; s.nodes[E] = { idx: 3, ep: -1 }; delete s.pgn[E]; return m.du._pgDice(E); }, kx = () => ({ type: 'kx', from: E, pk: MIPK, fx: 3, pg: 1, c1: 1 });
    await b._kxC1Note(kx(), 'none'); ha.sin_firma = dice() === undefined; const f = await b._kxSign(kx()); await b._kxC1Note(Object.assign({}, f, { kp: f.kf }), 'fresh'); ha.firma_de_otra_cosa = dice() === undefined;
    const sin = Object.assign({}, f); delete sin.pg; await b._kxC1Note(sin, 'fresh'); ha.quitada_no_dice_no = dice() === undefined; await b._kxC1Note(f, 'fresh'); ha.firmada = dice() === 1 && vc[0].pg === 1;
    delete vc[0].pg; m.du.pgPeers = {}; b._noteNetCaps(E, 3, '', 0, undefined); ha.saludo_viejo = dice() === undefined; ha.kx_suelto = !/_notePgPeer|notaPg/.test(require('fs').readFileSync(require('path').join(__dirname, '../../src/ui/ble_receive.js'), 'utf8'));
    info.L24 = ha; ok.L24_solo_lo_firmado = Object.values(ha).every(Boolean); delete w.vaultLoadContacts; delete w.vaultSaveContacts;
  }
  { // L25: con pregunta puesta, un contacto nuevo cuya app no la entiende (o no se sabe) no entra de guardián mientras haya dos que sí: quitaría la pregunta a todos. L25b sin pregunta, como siempre
    const { Fenix } = await importSrc('fenix/fenix.js'), m = await monta(), E = 'nxguarda0e', F = 'nxguarda0f', c = (x) => ({ nexoId: x, publicKey: MIPK, proto: 2, fx: 3 }); m.du._contacts = () => [C, D, E, F].map(c); m.du.close = {}; m.du.notaPg(E, 0); const ve = () => Fenix.prototype._eligible.call(m.du).map((x) => x.nexoId).sort().join();
    const con = ve(); m.du.notaPg(F, 1); const sabe = ve(); m.du._contacts = () => [C, E].map(c); const pocos = ve(); m.du._contacts = () => [C, D, E, F].map(c); delete m.du.state.pg; const sin = ve(); info.L25 = [con, sabe, pocos, sin]; ok.L25_nuevo_que_no_la_entiende = con === [C, D].join() && sabe === [C, D, F].join() && pocos === [C, E].join() && sin === [C, D, E, F].join(); }
  { // L26: un saludo de internet con la hora adelantada (guardado de antes, reloj mal puesto) no dice que su app no la entiende; uno de ahora, sí
    const { NetLink } = await importSrc('net/net_link.js'), dijo = []; const n = Object.assign(Object.create(NetLink.prototype), { peers: new Map(), state: {}, _saveState() {}, tick() {}, ble: { _noteNetCaps: (...a) => dijo.push(a[4]) } }), pon = (t) => { try { n._deliver('nxguarda0e', { h: 1, fx: 3, t }); } catch (e) { info.L26e = String(e && e.message); } };
    pon(Date.now() + 5 * 86400000); pon(Date.now()); info.L26 = dijo; ok.L26_hora_adelantada = dijo.length === 2 && dijo[0] === undefined && dijo[1] === 0; }
  { // L27: el aviso de la pregunta por un enlace que no es Bluetooth directo ni internet (Wi-Fi, puente) sale como control, no como un chat, y si llega a la lista de chats no se guarda ni se pinta: las tres listas y la de recibir, con los mismos tipos
    const { _isControlPacket } = await importSrc('ui/ble_helpers.js'), src = (f) => require('fs').readFileSync(require('path').join(__dirname, '../../src', f), 'utf8'); const tipos = ['fq', 'fqc', 'fqr', 'fqn', 'fqp'];
    // F-209: ya no hay copias. Guardar, recibir y pintar la lista usan la única (core/interno.js) y ninguno vuelve a tener la suya
    const usa = { 'vault/vault_messages.js': /esInterno\(/, 'main_chats.js': /internoRecibido\(/, 'ui/ble_receive.js': /_isControlPacket\(/ };
    const { esInterno } = await importSrc('core/interno.js'), propia = /===\s*'(chat_meta|read_receipt)'/;
    const listas = Object.keys(usa).map((f) => usa[f].test(src(f)) && !propia.test(src(f))).concat(_isControlPacket('{"type":"kx"}') && esInterno('{"type":"kx"}'));
    info.L27 = [tipos.filter((t) => !_isControlPacket(JSON.stringify({ type: t, rid: 'r1' }))), listas]; ok.L27_sale_como_control = info.L27[0].length === 0 && listas.every(Boolean) && !_isControlPacket('hola'); }
  { // L28: diez fallos con un guardián cierran 7 días contados por su teléfono (su fecha no cuenta); el nuevo sabe hasta cuándo y después hay otros diez, con el chip vivo
    const DIA = 86400000, m = await monta(), n = await recupera(m, [m.c]), ha = {}, ult = () => n.ev.filter((e) => /^pregunta_/.test(e.state)).pop() || {}; await hasta(() => pide(n), 3000); m.c.nat.reloj = { ms: 1000, arranque: 1 };
    const diez = async (q) => { const r = []; for (let i = 0; i < 10; i++) { r.push(await n.recoveryPregunta(q + i)); salto += 6 * DIA; } return r.join(); };
    w.Capacitor = { Plugins: { NexoBLE: m.c.api } }; const DIEZ = Array(9).fill('mal').concat('bloq').join(); ha.diez = await diez('un vaso ');
    const falta = (ult().until - Date.now() + 6 * DIA) / DIA; ha.cuando = Math.abs(falta - 7) < 0.01; salto += 60 * DIA; ha.fecha_no = await n.recoveryPregunta(A); ha.nada = trozos(n);
    m.c.nat.reloj.ms += 7 * DIA; salto += 8 * DIA; ha.otros = await diez('un plato '); m.c.nat.reloj.ms += 7 * DIA; salto += 8 * DIA; ha.bien = await n.recoveryPregunta(A); ha.trozo = await hasta(() => trozos(n) === C, 5000); delete w.Capacitor;
    info.L28 = ha; ok.L28_reabre = ha.diez === DIEZ && ha.cuando && ha.fecha_no === 'bloq' && ha.nada === '' && ha.otros === DIEZ && ha.bien === 'ok' && ha.trozo; }
  { // L29: el alta de verdad llega al chip (con los usos que admite FenixOprf.kt); con usos gastados y el dueño en persona, se renueva
    const m = await monta(), op = m.c.store.owners[DU].pg.op, g = '_pgPing' in m.c; const antes = await m.c._pgPing(DU, true); const n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); await n.recoveryPregunta('un vaso'); const tras = await m.c._pgPing(DU, true);
    info.L29 = [op, antes, tras]; ok.L29_chip = g && /^[0-9a-f]{16}$/.test(op) && antes === op && tras === ''; }
  { // L30: «cerrado» con la hora ya pasada, o a años vista: ni se repite sin parar ni se promete una fecha imposible; sin plazo, se dice sin fecha
    const m = await monta(), n = await recupera(m, [m.c]), ha = {}; await hasta(() => pide(n), 3000); const st = n.recovery.pgQ[C], ult = () => n.ev.filter((e) => e.state === 'pregunta_bloq').pop() || {};
    const manda = async (x) => { st.fase = 'r'; st.a = { q: Q, s: st.s, i: st.i, a2: hx(32) }; await n._pgDelGuardian(n.recovery, C, { obj: Object.assign({ k: 'n', err: 'bloq' }, x), s: st.pk }, ''); return [st.hasta - Date.now(), ult().until]; };
    const H = 3600000; ha.pasada = (await manda({ falta: 1 }))[0] >= H - 5000; const l = await manda({ falta: 9e12 }); ha.lejos = l[0] <= 7 * 24 * H && l[0] > 6.9 * 24 * H; const s = await manda({ until: 1 }); ha.sin = s[0] === Infinity && !s[1]; clearTimeout(n.recovery.pgT);
    info.L30 = ha; ok.L30_cerrado_sin_bucle = Object.values(ha).every(Boolean); }
  { // L31: un trozo de cerca con un ID que no se ha probado no hace soltar al guardián de verdad
    const { recDieron } = await importSrc('fenix/fenix_plazo.js'), g = () => ({ x: { nums: 1, t: 3 } }), r = (idOk) => ({ pz: {}, pieces: { [DU]: { a: { by: C, kb: true, net: false, idOk } } } });
    ok.L31_id_sin_probar = recDieron(r(true), DU, g)(C) === true && recDieron(r(false), DU, g)(C) === false; }
  console.log = lg; const mal = Object.keys(ok).filter((k) => ok[k] !== true);
  console.log('PREGUNTAFRIO ' + JSON.stringify({ resultado: mal.length ? 'FALLO' : 'OK', mal, info, ok }));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('PREGUNTAFRIO ' + JSON.stringify({ resultado: 'ERROR', e: String(e && e.stack).slice(0, 700) }) + '\n'); process.exit(1); });
setInterval(() => {}, 1000);
