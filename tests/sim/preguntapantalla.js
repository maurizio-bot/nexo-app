// SEG-M2 parte 2, las pantallas de la pregunta personal (módulos de verdad en jsdom; la app entera, con tres guardianes, va en pregunta.js).
//  U1 Ajustes sin pregunta: invita y ofrece crearla; U2 sin el desbloqueo del teléfono no se abre; U3 «Guardar» apagado hasta que hay las dos cosas, y una respuesta
//     que está en la pregunta se dice y no cierra; U4 al guardarla queda puesta y la respuesta no se queda en la página; U5 falta un guardián: dice que NO protege y quién falta;
//  U6 activa: lo dice; U7 al recuperar se enseña la pregunta y se contesta; U8 mala: a qué hora, y que en persona se puede; U9 mala con otro guardián libre: se puede
//     probar ya; U10 «No la recuerdo» no vuelve a saltar solo y deja un botón; U11 buena, cancelar o terminar: se quita; U12 el guardián, tras el código, ve que falta la
//     respuesta, y «Rechazar» lo corta de verdad (la respuesta buena ya no saca nada).
// Uso: node preguntapantalla.js
'use strict';
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (f, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (f()) return true; await espera(20); } return false; };
const Q = '¿Qué rompí en casa de Lola?', A = 'El jarrón azul';
(async () => {
  const lg = console.log; console.log = () => {}; console.warn = () => {};
  const w = new JSDOM('<!doctype html><body><div id="aj"><div id="nexo-fenix-status"></div><div id="cont"></div></div></body>', { url: 'https://g.nexo.test/' }).window, d = w.document;
  global.window = w; global.document = d; global.CustomEvent = w.CustomEvent; global.localStorage = w.localStorage; Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
  let huella = false, pidio = 0;
  w.Capacitor = { Plugins: { NexoBLE: { biometricStatus: async () => ({ available: true }), biometricAuth: async () => { pidio++; return { ok: huella }; }, addListener() {} } } };
  const PG = await importSrc('fenix/fenix_pregunta.js'), REC = await importSrc('fenix/fenix_rec.js');
  const fx = Object.assign({}, REC.fenixRecMixin, PG.fenixPreguntaMixin, { roto: {}, requests: new Map(), store: { owners: {} }, opPeers: new Map(), tick() {}, _saveState: async () => {}, _saveStore: async () => {}, me: () => 'nxguarda0c',
    state: { v: 1, ep: 1, nodes: { nxana00001: { ep: 1 }, nxluis0001: { ep: 1 } }, pgn: { nxana00001: 1 } } });
  w.bleInterface = { fenix: fx, getBLEContacts: () => [{ nexoId: 'NXANA00001', name: 'Ana' }, { nexoId: 'NXLUIS0001', name: 'Luis' }] };
  w.NEXO_FORCE_LANG = 'es'; await importSrc('ui/fenix_aviso_ui.js');
  let ui = {}; try { ui = await importSrc('ui/fenix_pregunta_ui.js'); } catch (e) {}
  const ok = {}, cont = d.getElementById('cont'), pinta = () => { cont.textContent = ''; if (ui.fenixPreguntaAjustes) ui.fenixPreguntaAjustes(cont); };
  const $ = (s) => d.querySelector(s), txt = (s) => ($(s) || {}).textContent || '', toca = (e) => { if (e) e.click(); return !!e; };
  const pon = (s, v) => { const i = $(s); if (i) { i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); } };
  const ev = (st, x) => w.dispatchEvent(new w.CustomEvent('nexo:fenix:recovery', { detail: Object.assign({ state: st, got: 1, need: 3, asked: 3 }, x || {}) }));
  // ---- dueño
  pinta(); ok.U1_invita = /Añade una pregunta personal/.test(cont.textContent) && /Crear/.test(txt('#nexo-fenix-preg'));
  toca($('#nexo-fenix-preg')); await espera(80); ok.U2_sin_huella_no = pidio === 1 && !$('#nexo-fenix-preg-crear');
  huella = true; toca($('#nexo-fenix-preg')); await hasta(() => $('#nexo-fenix-preg-crear'), 1000);
  const g = () => $('#nexo-fenix-preg-crear .preg-ok'), apagado = g() && g().disabled; pon('.preg-q', Q); const aun = g() && g().disabled; pon('.preg-a', 'Lola');
  const listo = g() && !g().disabled; toca(g()); await hasta(() => txt('.preg-mal'), 1500);
  ok.U3_guardar = apagado === true && aun === true && listo === true && /no puede estar en la pregunta/.test(txt('.preg-mal')) && !!$('#nexo-fenix-preg-crear') && !fx.state.pg;
  pon('.preg-a', A); toca(g()); const puesta = await hasta(() => fx.state.pg && !$('#nexo-fenix-preg-crear'), 30000);
  ok.U4_puesta = puesta && fx.state.pg.q === Q && !/jarr/i.test(d.documentElement.outerHTML + JSON.stringify(fx.state));
  pinta(); ok.U5_falta = /NO protege/.test(cont.textContent) && /1 de 2/.test(cont.textContent) && /Luis/.test(cont.textContent) && !/Ana/.test(cont.textContent) && /Cambiar/.test(txt('#nexo-fenix-preg'));
  fx.state.pgn.nxluis0001 = 1; if (fx.state.pg) fx.state.pgr = { pg: { id: fx.state.pg.id }, p: {} };
  pinta(); ok.U6_activa = /protege tu cuenta/.test(cont.textContent) && !/NO protege/.test(cont.textContent);
  // ---- teléfono nuevo
  const dadas = []; let sale = () => 'ok'; fx.recovery = { rid: 'aa' }; const est = fx.recoveryState; fx.recoveryState = () => ({ active: true, got: 1, need: 3 }); fx.recoveryPregunta = async (a) => { dadas.push(a); return sale(); };
  const P = '#nexo-fenix-preg-ask', S = '#nexo-fenix-preg-sale';
  ev('need_pregunta', { q: Q }); const una = txt(P).includes(Q); ev('need_pregunta', { q: Q });
  const hora = Date.now() + 15 * 60000; sale = () => { ev('pregunta_mal', { until: hora, otra: false }); return 'mal'; };
  const c = () => $(P + ' .preg-ok'), off = c() && c().disabled; pon(P + ' .preg-a', 'la lámpara'); toca(c()); await espera(60);
  ok.U7_se_contesta = una && d.querySelectorAll(P).length <= 1 && off === true && dadas[0] === 'la lámpara';
  const h = new Date(hora), hh = ('0' + h.getHours()).slice(-2) + ':' + ('0' + h.getMinutes()).slice(-2);
  ok.U8_mala = !$(P) && txt(S).includes(hh) && /3 contactos tienen que confirmarte en persona/.test(txt(S)) && !/pueden confirmarte/.test(txt(S)); toca($(S + ' button'));
  ev('need_pregunta', { q: Q }); sale = () => { ev('pregunta_mal', { until: hora, otra: true }); return 'mal'; }; pon(P + ' .preg-a', 'el vaso'); toca(c()); await espera(60);
  ok.U9_otra = !$(S) && /no es/.test(txt(P)) && !txt(P).includes(hh) && ($(P + ' .preg-a') || {}).value === '';
  ok.U7_dice_cuantos = /3 contactos tienen que confirmarte en persona/.test(txt(P));
  toca($(P + ' .preg-no')); const cuantos = /Tienen que confirmarte en persona 3 contactos/.test(txt(S)); toca($(S + ' button')); ev('need_pregunta', { q: Q }); const callada = !$(P), boton = $('#nexo-fenix-preg-otra'); toca(boton);
  ok.U10_no_la_recuerdo = callada && cuantos && !!boton && !!$(P);
  sale = () => 'ok'; pon(P + ' .preg-a', A); toca(c()); await espera(60); const bien = !!dadas[2] && !$(P) && !$('#nexo-fenix-preg-otra');
  ev('need_pregunta', { q: Q }); const vuelve = !!$(P); ev('cancelled'); ok.U11_se_quita = bien && vuelve && !$(P) && !$(S);
  ev('need_pregunta', { q: Q }); ev('pregunta_bloq', { until: new Date(2031, 2, 9, 12).getTime() }); ok.U12_bloqueada = /por internet podrás contestar otra vez a partir del 9 de marzo\./.test(txt(S)) && /3 contactos tienen que confirmarte en persona/.test(txt(S)); ev('cancelled');
  ev('need_pregunta', { q: Q }); ev('pregunta_bloq', { until: 0 }); ok.U12_bloqueada_sin_fecha = /por internet ya no se puede contestar/.test(txt(S)) && !/a partir del/.test(txt(S)); ev('cancelled');
  ev('need_pregunta', { q: Q }); ev('pregunta_no'); ok.U12_sin_comprobar = /Prueba otra vez/.test(txt(S)) && /3 contactos tienen/.test(txt(S)); ev('cancelled');
  fx.recovery = null; delete fx.recoveryPregunta; fx.recoveryState = est;
  // ---- «No la recuerdo» en mi teléfono: dice cuántos hacen falta y lleva a recuperar la cuenta aquí
  const U = '#nexo-fenix-preg-puerta', inicia = fx.startRecovery; let empezo = 0; fx.startRecovery = () => { empezo++; }; fx.state.t = 2;
  let paso = ui.fenixPuerta('quitar'); await hasta(() => $(U + ' .preg-no'), 1000); const nota = txt(U); toca($(U + ' .preg-no')); const lee = txt(U), abre = await paso; toca($(U + ' .preg-luego')); const nada = !$(U) && empezo === 0;
  ok.U13_olvido = /2 contactos tienen que confirmarte en persona/.test(nota) && /¿No recuerdas la respuesta\?/.test(lee) && /en este mismo teléfono con 2 contactos en persona/.test(lee) && abre === false && nada;
  paso = ui.fenixPuerta('quitar'); await hasta(() => $(U + ' .preg-no'), 1000); toca($(U + ' .preg-no')); toca($(U + ' .preg-rec')); await paso; ok.U13_lleva_a_recuperar = !$(U) && empezo === 1;
  const pp = fx.puertaPregunta; fx.puertaPregunta = async () => ({ err: 'bloq', until: new Date(2031, 2, 9, 12).getTime() }); paso = ui.fenixPuerta('quitar'); await hasta(() => $(U + ' .preg-a'), 1000); pon(U + ' .preg-a', 'x'); toca($(U + ' .preg-ok')); await paso; ok.U13_agotada = /Demasiados intentos en este teléfono\. Podrás contestar otra vez a partir del 9 de marzo\./.test(txt(U)) && !!$(U + ' .preg-rec'); toca($(U + ' .preg-luego'));
  fx.puertaPregunta = pp; fx.startRecovery = inicia;
  // ---- guardián
  const req = { key: 'bb:n', rid0: 'bb', from: 'nxnuevo001', pk: 'x', net: true, sas: '123456', ts: Date.now(), choices: [{ nx: 'nxana00001', name: 'Ana' }] };
  fx.store.owners.nxana00001 = { pg: { q: Q, s: 's', i: 1, h: 'h', op: '' } }; fx.requests.set('bb:n', req); fx._fqMain = () => {}; fx._pgManda = async () => {}; let salio = 0; fx._fqEntrega = async () => { salio++; return true; };
  fx._fqEvent(req); pon('#nexo-fenix-ask .fenix-codigo', '123456'); toca($('#nexo-fenix-ask .fenix-yes')); await hasta(() => $('#nexo-fenix-preg-guarda'), 1000);
  const T = '#nexo-fenix-preg-guarda', dice = /Ana/.test(txt(T)) && /desconfía/.test(txt(T)); toca($(T + ' .fenix-no'));
  fx._pgRepite(req); req.pgOk = true; fx._pgRepite(req); await fx._pgDelNuevo(req, { k: 'a' }, '').catch(() => {}); await espera(60);
  ok.U12_guardian = dice && !$(T) && salio === 0;
  const fallan = Object.keys(ok).filter((k) => ok[k] !== true);
  lg('PREGUNTAPANTALLA ' + JSON.stringify({ prueba: 'preguntapantalla', ok, fallan, resultado: fallan.length ? 'FALLO' : 'OK' }));
  process.exit(fallan.length ? 1 : 0);
})().catch((e) => { process.stdout.write('PREGUNTAPANTALLA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack) }) + '\n'); process.exit(1); });
