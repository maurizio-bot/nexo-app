// SEG-M2 parte 2, lo que halló la lectura en frío de la pregunta personal (motor real, sin radio; la app entera va en pregunta.js).
//  L1 quien se hace pasar por guardián con una pimienta suya no puede probar respuestas fuera de línea con lo que contesta el teléfono nuevo; L1b acertar él
//     la única que probó sí (control). L2 acertar no deja al guardián sin poder servir otra vez; L3 un guardián que tarda en despertar: sale igual y gasta UN intento;
//  L4 mientras se cambia la pregunta, los depósitos siguen llevando la anterior, y a quien no está en el reparto no se le deposita sin ella; L5 contestó bien
//     pero falló el envío: sale al repetirse la petición; L6 uno acierta y otro está en espera: a su hora sale solo; L7 cambiarla muchas veces no gasta el chip;
//  L8 un aviso que no es en persona no quita el alta, y la petición de alta sin su marca no toca la llave del PIN; L9 un fallo pasajero del chip se reintenta;
//  L10 una pieza sellada por otro no da la respuesta por buena; L11 al borrar el contacto se va también lo de la pregunta.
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
  const { fenixRecMixin } = await importSrc('fenix/fenix_rec.js'), O = await importSrc('fenix/fenix_oprf.js'), PG = await importSrc('fenix/fenix_pregunta.js'), CA = await importSrc('fenix/fenix_carril.js');
  const { fenixPurgaMixin } = await importSrc('fenix/fenix_purga.js'), E2E = await importSrc('vault/e2e_crypto.js'), PR = await importSrc('vault/e2e_proto.js'); await E2E.initE2E();
  const MIPK = E2E.e2eMyPublicKey(), DU = 'nxduenno01', C = 'nxguarda0c', D = 'nxguarda0d', N = 'nxnuevo001';
  const ok = {}, info = {};
  const telefono = (nx, chip) => {
    const nat = { opts: {} }, t = Object.assign({}, fenixPurgaMixin, fenixRecMixin, O.fenixOprfMixin, PG.fenixPreguntaMixin, { nx, nat, store: { owners: {}, segs: {} }, requests: new Map(), cfg: {}, roto: {}, opPeers: new Map(), opNivel: chip ? 2 : 1, ent: null, _opc: {}, ev: [],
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
    const m = await monta(), antes = m.du._pgPut(C); await m.du.setPregunta('¿Cómo se llamaba mi barco?', 'Gaviota'); const p = m.du._pgPut(C), q = m.du._pgPut(D); m.du.state.nodes.nxguarda0e = { idx: 3, ep: -1 };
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
    const m = await monta(); for (let i = 0; i < 15; i++) { await m.du.setPregunta('¿Qué número pensé hoy?', 'numero ' + 'abcdefghijklmnop'[i]); await vueltas(m.du); reparte(m.du, [m.c, m.d]); }
    const rec = m.c.store.owners[DU].pg, us = [...m.c.nat.keyUsos.values()]; info.L7 = [rec.op, us]; ok.L7_cambiarla_no_gasta_el_chip = !!rec.op && Math.max(...us) >= 10;
    const n = await recupera(m, [m.c]); await hasta(() => pide(n), 3000); await n.recoveryPregunta('Número O'); ok.L7_y_sirve = await hasta(() => trozos(n) === C, 3000);
  }
  { // L8
    const m = await monta(), kid = m.du.state.pgx[C].kid; await m.du._pgPong({ oqp: '' }, C, false); ok.L8_aviso_a_distancia_no_quita = !!m.du.state.pgx[C] && m.du.state.pgx[C].kid === kid;
    m.du.toca = (o) => { const x = Object.assign({}, o); delete x.pg; return x; }; await m.du.setPregunta('¿Otra pregunta mía?', 'respuesta'); await vueltas(m.du); info.L8 = [...m.c.nat.keystore.keys()]; ok.L8_sin_marca_no_toca_el_PIN = !m.c.nat.keystore.has('nexo_fx_oprf_' + DU);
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
  console.log = lg; const mal = Object.keys(ok).filter((k) => ok[k] !== true);
  console.log('PREGUNTAFRIO ' + JSON.stringify({ resultado: mal.length ? 'FALLO' : 'OK', mal, info, ok }));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('PREGUNTAFRIO ' + JSON.stringify({ resultado: 'ERROR', e: String(e && e.stack).slice(0, 700) }) + '\n'); process.exit(1); });
setInterval(() => {}, 1000);
