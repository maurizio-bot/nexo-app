// SEG-M2 parte 3 (dueño 23-12): la firma con el dedo, guardada en los guardianes y comprobada por ellos al recuperar a distancia (motor real, sin radio).
//  G1 el depósito lleva la firma y ese guardián no la puede abrir con lo que guarda; con la llave de los demás y la pregunta contestada, sí; nada en claro
//  G2 código bien y teléfono nuevo que no firma, o que dice que no hay firma: NO sale el trozo, y el guardián lo ve; G3 la de otra persona: no sale, cuenta, a la
//     tercera se acabó en esa petición y el guardián lo ve; G4 la buena: sale; G5 10 en total: ni la buena, tras reiniciar tampoco, y el dueño en persona lo pone a cero
//  G6 en persona sale sin firmar; G7 pregunta y firma: hasta contestar no se pide firma, y la firma sola no saca nada; con las dos, sale en los dos guardianes firmando UNA vez
//  G8 si el intento no se puede guardar, no se compara; G9 el mensaje repetido no gasta otro intento; G10 un guardián que no la entiende: se deposita sin ella; uno del que no se
//     sabe: nadie recibe el depósito sin ella; G11 guardarla, cambiarla y pasar la cuenta con pregunta puesta piden la puerta; G12 firmar para pasar la cuenta: mala no, buena sí
//  G13 con pregunta, dos guardianes juntos no tienen en la firma con qué probar respuestas: la llave lleva también el chip
//  Lectura en frío: G14 reconocida la firma pero no salió el trozo: sale al repetirse la petición (y no si entretanto hay pregunta sin contestar); G15 quitar la pregunta mientras se
//  espera a saber si uno nuevo la entiende no deposita sin la firma; G16 un fallo al guardar la cuenta no cierra la firma para toda la petición; G17 si le cambia el depósito a mitad, no
//  se queda esperando; G18 lo que se confirma en persona no da por buena una firma sin comprobar; G19 sin poder leer el estado no se pone el PIN; G20 el contador nunca baja de cero
// La app la lleva APAGADA (dueño 25-12): aquí se enciende para probar el motor. Con --apagada, tal como va en la app:
//  N1 no se puede guardar y Ajustes no la ofrece; N2 aunque el dueño tuviera una, el depósito sale sin ella y la puerta no la exige; N3 el guardián no guarda la que le llegue;
//  N4 un guardián que ya la tenía entrega con el código, sin pedirla; N5 con pregunta, basta la respuesta; N6 si alguien se la pide al teléfono nuevo, no se enseña nada
// Uso: node firmaguardian.js [<dir_build>] [--apagada]
'use strict';
const nodeCrypto = require('crypto');
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const { oprfApi } = require('./mock_oprf');
const rst = global.setTimeout; global.setTimeout = (f, ms, ...a) => rst(f, ms >= 20000 ? ms / 100 : ms, ...a);
const espera = (ms) => new Promise((r) => rst(r, ms)), hx = (n) => nodeCrypto.randomBytes(n).toString('hex');
const hasta = async (f, ms) => { const t = process.hrtime.bigint(); while (Number(process.hrtime.bigint() - t) / 1e6 < ms) { if (f()) return true; await espera(15); } return false; };
const Q = '¿Qué rompí en casa de Lola?', A = 'El jarrón azul';
// Firmas inventadas (como firmatrazo.js), con azar fijo
let sem = 7; const R = () => { sem = (sem * 16807) % 2147483647; return sem / 2147483647; }, G = () => Math.sqrt(-2 * Math.log(R() + 1e-9)) * Math.cos(6.283 * R());
const persona = () => { const n = 9 + Math.floor(R() * 7), c = []; let x = 0; for (let i = 0; i < n; i++) { x += 20 + R() * 30 * (R() < 0.2 ? -1 : 1); c.push([x, R() * 110, 60 + R() * 150]); } return { c, corte: R() < 0.5 ? 3 + Math.floor(R() * (n - 6)) : -1, pausa: 80 + R() * 200 }; };
const firma0 = (p, o = {}) => {
  const j = o.j || 0.05, esc = 1 + G() * 0.08, rot = G() * 0.05, lent = (o.lento || 1) * Math.exp(G() * 0.08), c = p.c.map((q) => [q[0] + G() * 110 * j, q[1] + G() * 110 * j, q[2] * Math.exp(G() * 0.12) * lent]), ts = [[]]; let t = o.t0 || 1000;
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[Math.max(0, i - 1)], b = c[i], d = c[i + 1], e = c[Math.min(c.length - 1, i + 2)], N = Math.max(2, Math.round(d[2] / 12)); if (i === p.corte) { t += p.pausa * lent; ts.push([]); }
    for (let k = 0; k < N; k++) { const u = k / N, h = (w) => 0.5 * (2 * b[w] + (d[w] - a[w]) * u + (2 * a[w] - 5 * b[w] + 4 * d[w] - e[w]) * u * u + (3 * b[w] - a[w] - 3 * d[w] + e[w]) * u * u * u), X = h(0) * esc, Y = h(1) * esc; ts[ts.length - 1].push([(o.x0 || 0) + X * Math.cos(rot) - Y * Math.sin(rot), X * Math.sin(rot) + Y * Math.cos(rot), t]); t += d[2] / N; }
  }
  return ts;
};
const traza = (p) => firma0(p, { j: 0.025 });
const T0 = Date.now();
(async () => {
  const lg = console.log; console.log = () => {}; console.warn = () => {};
  const w = new JSDOM('<!doctype html><body></body>', { url: 'https://g.nexo.test/' }).window;
  global.window = w; global.document = w.document; global.CustomEvent = w.CustomEvent; global.localStorage = w.localStorage; Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
  const { fenixRecMixin } = await importSrc('fenix/fenix_rec.js'), O = await importSrc('fenix/fenix_oprf.js'), PG = await importSrc('fenix/fenix_pregunta.js'), GD = await importSrc('fenix/fenix_guarda.js'), CA = await importSrc('fenix/fenix_carril.js'), F = await importSrc('fenix/firma_trazo.js');
  const FM = await importSrc('fenix/fenix_firma.js').catch(() => ({ fenixFirmaMixin: {} })), FX = await importSrc('fenix/fenix.js');
  const { fenixPurgaMixin } = await importSrc('fenix/fenix_purga.js'), E2E = await importSrc('vault/e2e_crypto.js'); await E2E.initE2E();
  const MIPK = E2E.e2eMyPublicKey(), DU = 'nxduenno01', C = 'nxguarda0c', D = 'nxguarda0d', E = 'nxguarda0e', N = 'nxnuevo001', ok = {}, info = {}, vistos = []; w.addEventListener('nexo:fenix:firma', (e) => vistos.push(e.detail.como));
  const APAGADA = process.argv.includes('--apagada'), SW = FM.FIRMA || {}, DEFAB = SW.activa; SW.activa = true;
  const MIXIN = (FX.Fenix.prototype.setFirma ? FM.fenixFirmaMixin : {}); // lo que lleva de verdad la app
  const buena = () => { for (;;) { const p = persona(), l = [0, 1, 2, 3, 4, 5].map(() => F.firmaMuestra(traza(p))); if (l.every(Boolean) && !F.firmaPerfil(l.slice(0, 3)).err) return p; } }; // (las muy cortas no son firma)
  const yo = buena(), otra = buena(), ref = {}, crudo = traza;
  // Aquí se prueba al guardián, no al comparador (firmatrazo.js): de las inventadas, las que se parecen a su dueño
  const limpia = (p) => { const r = ref[p === yo ? 'y' : 'o'] = ref[p === yo ? 'y' : 'o'] || (() => { for (;;) { const l = [0, 1, 2].map(() => F.firmaMuestra(crudo(p))); if (!F.firmaPerfil(l).err) return l; } })(); let mejor = null, dm = 9; for (let i = 0; i < 12; i++) { const t = crudo(p), m = F.firmaMuestra(t), x = m && F.firmaCompara(r, m); if (x && x.d < dm) { dm = x.d; mejor = t; } } return mejor; };
  const ms = () => [limpia(yo), limpia(yo), limpia(yo)];
  { let bien = 0; const p = ms().map(F.firmaMuestra); for (let i = 0; i < 20; i++) if (F.firmaCompara(p, F.firmaMuestra(limpia(yo))).ok) bien++; info.control = [bien, F.firmaCompara(p, F.firmaMuestra(traza(otra))).ok]; ok.G0_control = bien >= 18 && !info.control[1]; }
  const telefono = (nx, chip) => {
    const nat = { opts: {} }, t = Object.assign({}, fenixPurgaMixin, fenixRecMixin, O.fenixOprfMixin, PG.fenixPreguntaMixin, GD.fenixGuardaMixin, MIXIN, { nx, nat, store: { owners: {}, segs: {} }, requests: new Map(), cfg: {}, roto: {}, opPeers: new Map(), opNivel: chip ? 2 : 1, ent: null, _opc: {}, ev: [],
      me: () => nx, init: async () => {}, tick() {}, _contacts: () => [], _saveState: async () => {}, _saveStore: async () => {}, _opGuardar: async function () { this.disco = JSON.stringify(this._opc); }, _opCont: async function () { return this._opc; }, _ctlOk: async () => true,
      _recoveryEvent(s, x) { this.ev.push(Object.assign({ state: s }, x || {})); } });
    const api = oprfApi(nat, (n, f) => (a) => new Promise((res, rej) => f({ resolve: res, reject: (m, c) => rej(Object.assign(new Error(m), { code: c })) }, a || {}))); t._opPl = () => (chip ? api : null); return t;
  };
  let filtro = () => 0; const red = {};
  const une = (...ts) => ts.forEach((t) => { red[t.nx] = t; t.ble = { net: { sendFenix: async (a, o) => { const f = filtro(t.nx, a, o); if (f === false) throw new Error('sin red'); rst(() => { if (red[a]) red[a].onNet(Object.assign({ from: t.nx, pk: MIPK }, o)); }, f || 0); } } }; });
  const dueno = (gs) => {
    const d = telefono(DU, false); d.state = { v: 1, ep: 1, n: 2, t: 2, nodes: {}, shares: [] }; d._readyDevice = (g) => 'net:' + g; d._devArchivo = () => null;
    gs.forEach((g) => { d.state.nodes[g.nx] = { idx: 1, ep: 1 }; d.notaPg(g.nx, 1); d.opPeers.set(g.nx, g.opNivel); g._ctl = async (dev, o) => { if (o.type === 'fr') d._onOprfResp(o, 'net:' + g.nx); }; });
    d._ctlSigned = (dev, nx, o) => gs.find((g) => g.nx === nx)._onOprfEval(o, DU, dev, { net: true }); d.pings = new Map(); return d;
  };
  const vueltas = async (d) => { for (let i = 0; i < 3; i++) { d._pgUlt = {}; await d._pgTick(d.state); } };
  const reparte = async (d, gs) => { d.state.redo = null; d.state.ep++; d._pgReparto(d.state); let i = 0; for (const g of gs) { const rec = { idx: ++i, share: hx(32), bh: 'aa', ep: d.state.ep, n: 3, t: 3, r: 2, blob: 'QUJD', gs: gs.map((x) => x.nx), name: 'Ana' }; CA.fxPutExtras(rec, { pg: d._pgPut(g.nx), fm: d._fmPut ? await d._fmPut(g.nx, d.state.ep) : undefined }); g.store.owners[DU] = rec; d.state.nodes[g.nx].ep = d.state.ep; } };
  const monta = async (preg) => {
    const c = telefono(C, true), d = telefono(D, false), du = dueno([c, d]); une(c, d); if (preg) await du.setPregunta(Q, A); await vueltas(du); if (preg && du.puertaPregunta) await du.puertaPregunta(A);
    const g = du.setFirma ? await du.setFirma(ms()) : 'falta'; if (g) info.guardar = g; await vueltas(du); await reparte(du, [c, d]); return { c, d, du };
  };
  const recupera = async (m, gs) => {
    const n = telefono(N, false); une(n); n.recovery = { rid: hx(8), asked: {}, askedNet: {}, pieces: {}, kbs: {}, kws: {}, gs: {}, pz: {}, pin: null, startedAt: Date.now(), done: false, pk: MIPK }; n.recovery.gs[DU] = {}; gs.forEach((g) => { n.recovery.gs[DU][g.nx] = 1; });
    [m.c, m.d].forEach((g) => { const r = g.store.owners[DU]; if (r.pg) n._pgPimientas(n.recovery, DU, r.pg.p); if (r.fm) n._pgPimientas(n.recovery, DU, r.fm.p); }); // (lo que da alguien en persona)
    n._askNetPending();
    for (const g of gs) { await hasta(() => [...g.requests.values()].some((q) => q.rid0 === n.recovery.rid && q.sas), 3000); const q = [...g.requests.values()].find((x) => x.rid0 === n.recovery.rid); q.resp = await g.answerRecovery(q.key, DU, q.sas); n.req = q; }
    return n;
  };
  const trozos = (n) => Object.values((n.recovery && n.recovery.pieces[DU]) || {}).map((p) => p.by).sort().join(','), hubo = (n, s) => n.ev.some((e) => e.state === s), firma = async (n, p) => (n.recoveryFirma ? n.recoveryFirma(limpia(p)) : 'falta'), nF = (g) => (g._opc[DU + '_f'] || {}).n || 0;
  const rec = (g) => g.store.owners[DU];

  if (APAGADA) {
    const deserie = (v) => { SW.activa = v; }, como = () => deserie(DEFAB), con = async (preg) => { deserie(true); const m = await monta(preg); como(); return m; };
    { como(); const du = dueno([]), a = await du.setFirma(ms()), e = du.firmaEstado(); info.N1 = [a, e.posible]; ok.N1_no_se_guarda = a === 'no_activo' && !du.state.fm && e.posible === false; }
    { const m = await con(false), du = m.du, tenia = !!du.state.fm && !!rec(m.c).fm, f = await du._fmPut(C, 9); deserie(true); du._fmReparto(du.state); const con1 = !!(await du._fmPut(C, 9)); como(); await vueltas(du); du._pgReparto(du.state); const sin = await du._fmPut(C, 9), e = await du.puertaEstado(), pasa = await du.puertaPasar();
      info.N2 = [tenia, f, con1, sin, e.pide, pasa]; ok.N2_el_deposito_va_sin_ella = tenia && f === undefined && con1 && sin === undefined && e.pide === false && pasa === true; }
    { const m = await con(false), x = {}; CA.fxPutExtras(x, { fm: rec(m.c).fm }); deserie(true); const y = {}; CA.fxPutExtras(y, { fm: rec(m.c).fm }); como(); info.N3 = [!!x.fm, !!y.fm]; ok.N3_no_la_guarda = !x.fm && !!y.fm; }
    { const m = await con(false), habia = !!rec(m.c).fm, n = await recupera(m, [m.c, m.d]), sale = await hasta(() => trozos(n) === [C, D].join(), 5000); info.N4 = [habia, sale, hubo(n, 'need_firma')]; ok.N4_entrega_sin_pedirla = habia && sale && !hubo(n, 'need_firma'); }
    { const m = await con(true), n = await recupera(m, [m.c, m.d]), pide = await hasta(() => hubo(n, 'need_pregunta'), 5000), nada = trozos(n) === ''; n.recoveryPregunta(A).catch(() => {}); const sale = await hasta(() => trozos(n) === [C, D].join(), 20000); info.N5 = [!!rec(m.c).fm, pide, nada, sale, hubo(n, 'need_firma')]; ok.N5_basta_la_respuesta = info.N5.slice(0, 4).every(Boolean) && !hubo(n, 'need_firma'); }
    { const m = await con(false), h = rec(m.c).fm.h, n = await recupera(m, [m.c]), antes = n.ev.length; n.recovery.done = false; await n._fmDelGuardian(n.recovery, C, { s: MIPK, obj: { k: 'f', o: DU, h, w: 0, q: 3 } }, ''); await espera(100); info.N6 = n.ev.slice(antes).map((e) => e.state); ok.N6_no_se_ensena = !hubo(n, 'need_firma') && !hubo(n, 'firma_mal') && !n.recovery.fmQ; }
  } else {
  { const m = await monta(false), f = rec(m.c).fm, f2 = rec(m.d).fm; let abre = null, solo = null;
    if (f && f2) { abre = await FM.fmAbre(f.d, FM.fmLlave(f2.p[C], '', DU, C), DU, C, rec(m.c).ep); solo = await FM.fmAbre(f.d, FM.fmLlave(f.p[D], '', DU, C), DU, C, rec(m.c).ep); info.G1 = [f.d.length, Object.keys(f.p)]; ok.G1b_atada = !(await FM.fmAbre(f.d, FM.fmLlave(f2.p[C], '', DU, C), DU, C, rec(m.c).ep + 1)); }
    ok.G1_no_la_abre_solo = !!f && !!f2 && !f.p[C] && !!f.p[D] && !!abre && abre.length === 3 && solo === null && f.d.length < 1500; }
  { const m = await monta(false), n = await recupera(m, [m.c]), pide = await hasta(() => hubo(n, 'need_firma'), 2000), sin = trozos(n) === ''; vistos.length = 0; if (n.recoverySinFirma) n.recoverySinFirma(); await espera(400);
    info.G2 = [n.req.resp, pide, sin, trozos(n), vistos.join()]; ok.G2_sin_firmar_no_sale = n.req.resp === 'firma' && pide && sin && trozos(n) === '' && vistos.join() === 'sin' && nF(m.c) === 0;
    const x = await firma(n, yo); info.G2b = x; ok.G2b_firmar_despues = x === 'ok' && await hasta(() => trozos(n) === C, 2000); }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); vistos.length = 0; const x = []; for (let i = 0; i < 4; i++) x.push(await firma(n, i < 3 ? otra : yo)); const q = n.ev.filter((e) => e.state === 'firma_mal').map((e) => e.quedan).join();
    info.G3 = [x, q, nF(m.c), vistos.join()]; ok.G3_mala_tres = x.join() === 'mal,mal,mal,no' && q === '2,1,0' && trozos(n) === '' && nF(m.c) === 3 && JSON.parse(m.c.disco)[DU + '_f'].n === 3 && vistos.join() === 'mal'; }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); const s = n.recoveryFirma ? await n.recoveryFirma([[[1, 1, 1]]]) : '', x = await firma(n, yo); ok.G4_buena = s === 'simple' && x === 'ok' && trozos(n) === C && nF(m.c) === 0; }
  { const m = await monta(false); m.c._opc[DU + '_f'] = { n: 9, until: 0 }; let n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); const a = await firma(n, otra); m.c._opc = JSON.parse(m.c.disco || '{}'); m.c.requests.clear(); n = await recupera(m, [m.c]); await espera(300); const b = await firma(n, yo), nada = trozos(n) === '';
    await m.c._pgPing(DU, true); n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); const c = await firma(n, yo); info.G5 = [a, b, nada, c]; ok.G5_diez_y_en_persona_a_cero = a === 'mal' && b === 'no' && nada && c === 'ok' && trozos(n) === C && /rec\.pg \|\| rec\.fm/.test(require('fs').readFileSync(require('path').join(__dirname, '../../src/fenix/fenix.js'), 'utf8')); }
  { const m = await monta(true), r = { o: DU, direct: true, net: false }; ok.G6_en_persona_no_se_pide = !!rec(m.c).fm && (await m.c._pgPide(r, rec(m.c))) === false; }
  { const m = await monta(true), n = await recupera(m, [m.c, m.d]); await hasta(() => hubo(n, 'need_pregunta'), 3000); await espera(200); const antes = !hubo(n, 'need_firma'); const k = await firma(n, yo), nada = trozos(n) === '';
    // la firma sin la respuesta, mandada a mano
    if (n._pgManda) await n._pgManda(C, MIPK, n.recovery.rid, { k: 'g', a: hx(8), f: hx(32), m: 'AAAA' }); await espera(150); const sigue = trozos(n) === '' && nF(m.c) === 0;
    n.recoveryPregunta(A).catch(() => {}); const pide = await hasta(() => hubo(n, 'need_firma'), 15000), aun = trozos(n) === ''; await espera(300); const x = await firma(n, yo), sale = await hasta(() => trozos(n) === [C, D].join(), 15000);
    if (!sale && hubo(n, 'firma_mal')) { await firma(n, yo); } const fin = await hasta(() => trozos(n) === [C, D].join(), 15000);
    info.G7 = [antes, k, nada, sigue, pide, aun, x, sale, fin, rec(m.c).fm && rec(m.c).fm.w]; ok.G7_pregunta_y_firma = antes && k === 'no' && nada && sigue && pide && aun && x === 'ok' && fin && rec(m.c).fm.w === 1; }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); const bien = m.c._opGuardar; m.c._opGuardar = async () => false; const p = firma(n, yo), loop = setInterval(() => n._askNetPending(), 60); await espera(300); const nada = trozos(n) === ''; m.c._opGuardar = bien; await p; const sale = await hasta(() => trozos(n) === C, 3000); clearInterval(loop); info.G8 = [nada, sale]; ok.G8_sin_guardar_no = nada; ok.G16_fallo_pasajero_no_cierra = sale; }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); let una = true; filtro = (de, a, o) => { if (una && de === C && o.k === 'fqp') { una = false; return 900; } return 0; }; const p = firma(n, otra), loop = setInterval(() => n._askNetPending(), 60); await p; await espera(1500); clearInterval(loop); filtro = () => 0; info.G9 = nF(m.c); ok.G9_repetido_no_gasta = nF(m.c) === 1; }
  { const m = await monta(false), antes = !!rec(m.c).fm; const e = telefono(E, false); m.du.state.nodes[E] = { idx: 3, ep: -1 }; await vueltas(m.du); const redo = !!m.du.state.redo; m.du.state.redo = null; m.du._pgReparto(m.du.state); const ret = m.du._pgPut(C) === null; m.du.notaPg(E, 0); await vueltas(m.du); m.du._pgReparto(m.du.state); const sin = m.du._pgPut(C) === undefined && m.du._fmPut && (await m.du._fmPut(C, 9)) === undefined;
    m.du.notaPg(E, 1); await vueltas(m.du); m.du._pgReparto(m.du.state); const vuelve = m.du._fmPut && !!(await m.du._fmPut(E, 9)); info.G10 = [antes, redo, ret, sin, vuelve]; ok.G10_quien_la_entiende = info.G10.every(Boolean); }
  { const m = await monta(true), du = m.du, z = du.setFirma ? [await du.setFirma(ms()), await du.quitarFirma(), await du.setPregunta('¿Mi barco?', 'Gaviota')] : []; await du.puertaPregunta(A); const solo = await du.puertaPasar(); await du.puertaPregunta(A); const f = du.puertaFirma ? await du.puertaFirma(limpia(yo)) : {}, las2 = await du.puertaPasar(), otraVez = await du.puertaPasar();
    info.G11 = [z, solo, f, las2, otraVez]; ok.G11_la_puerta = z.join() === 'puerta,puerta,puerta' && solo === false && f.ok === true && las2 === true && otraVez === false && !!du.state.fm; }
  { const m = await monta(false), du = m.du, e = await du.puertaEstado(), sin = await du.puertaPasar(), x = []; for (let i = 0; i < 4; i++) x.push(du.puertaFirma ? await du.puertaFirma(limpia(i < 3 ? otra : yo)) : {}); const no = await du.puertaPasar(); if (du.state.fml) { du.state.fml.until = du.state.fml.seen = 0; } const y = du.puertaFirma ? await du.puertaFirma(limpia(yo)) : {}, si = await du.puertaPasar();
    info.G12 = [e, sin, x.map((q) => q.err + ':' + q.quedan), no, y, si]; ok.G12_firmar_para_pasar = e.pide && e.firma === true && sin === false && x.map((q) => q.err).join() === 'mal,mal,mal,espera' && no === false && y.ok === true && si === true && !du.state.fml; }
  { const m = await monta(true), f = rec(m.c).fm, pg = rec(m.c).pg, K = rec(m.d).fm && rec(m.d).fm.p[C], pim = rec(m.d).pg.p[C]; let a = null; if (f && K) { const a2 = await PG.pgA2(A, pg.s, pg.i); a = [await FM.fmAbre(f.d, FM.fmLlave(K, FM.fmW(a2, pim, '', DU, C), DU, C), DU, C, rec(m.c).ep), await FM.fmAbre(f.d, FM.fmLlave(K, '', DU, C), DU, C, rec(m.c).ep)]; } ok.G13_lleva_el_chip = !!pg.op && !!a && a[0] === null && a[1] === null; }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); let una = true; filtro = (de, a, o) => { if (una && o.k === 'rec') { una = false; return false; } return 0; }; const p = firma(n, yo), loop = setInterval(() => n._askNetPending(), 60); await p; const sale = await hasta(() => trozos(n) === C, 3000); clearInterval(loop); filtro = () => 0;
    const q = Object.assign({}, n.req, { fmOk: true, pgOk: false }), r2 = Object.assign({}, rec(m.c), { pg: { q: Q, s: hx(16), i: 1, h: hx(32), v: hx(32), p: {} } }), ent = m.c._fqEntrega; let salio = 0; m.c.store.owners[DU] = r2; m.c._fqEntrega = async () => { salio++; return true; }; m.c._pgRepite(q); await espera(100); m.c._fqEntrega = ent; info.G14 = [sale, salio]; ok.G14_se_repite = sale && salio === 0; }
  { const m = await monta(true), du = m.du, s = du.state; s.nodes[E] = { idx: 3, ep: -1 }; du._pgReparto(s); const espera1 = du._pgPut(C) === null; await du.puertaPregunta(A); await du.quitarPregunta(); const sigue = !s.pg && du._pgPut(C) === null; await du.puertaFirma(limpia(yo)); await du.quitarFirma(); const libre = du._pgPut(C) === undefined; info.G15 = [espera1, sigue, libre]; ok.G15_quitar_la_pregunta = info.G15.every(Boolean); }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); red[C] = { onNet() {} }; let fin = ''; firma(n, yo).then((x) => { fin = x; }); await espera(50); const st = n.recovery.fmQ[C]; await n._fmDelGuardian(n.recovery, C, { s: st.pk, obj: { k: 'f', o: DU, h: hx(32), w: 0, q: 3 } }, ''); await espera(700); info.G17 = fin; ok.G17_no_se_queda = fin === 'tarda'; }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); red[C] = { onNet() {} }; firma(n, otra); await espera(50); n._fmLlego(n.recovery, C, n.recovery.fmQ[C].pk, false); const a = n.recovery.fmB || ''; info.G18 = a; ok.G18_en_persona_no_la_da_por_buena = a === '' && n.recovery.fmQ[C].ok === true; }
  { const du = telefono(DU, false); du.state = null; du.roto = { state: 'fallo' }; const no = await du.puertaPin(); du.roto = {}; const si = await du.puertaPin(); info.G19 = [no, si]; ok.G19_pin_sin_leer = no === false && si === true; }
  { const m = await monta(false), n = await recupera(m, [m.c]); await hasta(() => hubo(n, 'need_firma'), 2000); const g = m.c._opGuardar; m.c._opGuardar = async function () { const e = this._opc[DU + '_f']; if (e) e.n = 0; return g.call(this); }; await firma(n, yo); info.G20 = nF(m.c); ok.G20_no_baja_de_cero = info.G20 === 0; }
  }
  console.log = lg; const mal = Object.keys(ok).filter((k) => ok[k] !== true); info.ms = Date.now() - T0;
  console.log((APAGADA ? 'FIRMAAPAGADA ' : 'FIRMAGUARDIAN ') + JSON.stringify({ resultado: mal.length ? 'FALLO' : 'OK', mal, info, ok })); process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('FIRMAGUARDIAN ' + JSON.stringify({ resultado: 'ERROR', e: String(e && e.stack).slice(0, 900) }) + '\n'); process.exit(1); });
setInterval(() => {}, 1000);
