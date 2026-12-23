// SEG-M2 parte 3 (dueño 23-12): con pregunta personal puesta, la huella o el PIN del teléfono no bastan para cambiarla, quitarla ni pasar la cuenta.
//  D1 cambiarla o quitarla sin contestar la de ahora: no; D2 una mala cuenta, espera, y ni la buena vale antes de la hora; cerrar la app o atrasar el reloj no lo borra;
//  D3 si el intento no se puede guardar, no se comprueba; D4 la buena deja hacer UNA cosa, durante unos minutos, y pone la cuenta a cero; D5 a la décima mala, ya no (y se dice);
//  D6 Ajustes: primero la de ahora, luego la nueva, y se puede quitar; D7 pasar la cuenta: tras la huella, la pregunta; mala, no se abre el lector ni sale nada; buena, sí;
//  D8 sin poder leer el estado de Fénix no se pasa (no se sabe si hay pregunta); sin pregunta puesta, como hasta ahora.
// Uso: node preguntapuerta.js
'use strict';
const { JSDOM } = require('jsdom');
const { importSrc } = require('./srcmod');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (f, ms) => { const t = process.hrtime.bigint(); while (Number(process.hrtime.bigint() - t) / 1e6 < ms) { if (f()) return true; await espera(20); } return false; };
const Q = '¿Qué rompí en casa de Lola?', A = 'El jarrón azul', Q2 = '¿Cómo se llamaba mi barco?', A2 = 'Gaviota';
(async () => {
  const lg = console.log; console.log = () => {}; console.warn = () => {};
  const realNow = Date.now; let salto = 0; Date.now = () => realNow() + salto;
  const w = new JSDOM('<!doctype html><body><div id="cont"></div></body>', { url: 'https://g.nexo.test/' }).window, d = w.document;
  global.window = w; global.document = d; global.CustomEvent = w.CustomEvent; global.localStorage = w.localStorage; Object.defineProperty(w, 'crypto', { value: globalThis.crypto, configurable: true });
  let huella = true, manda = 0, camara = 0; w.confirm = () => true; w.NEXO_BUILD = '';
  w.navigator.mediaDevices = { getUserMedia: async () => { camara++; throw new Error('sin cámara'); } };
  Object.defineProperty(global, 'navigator', { value: w.navigator, configurable: true });
  w.Capacitor = { Plugins: { NexoBLE: { biometricStatus: async () => ({ available: true }), biometricAuth: async () => ({ ok: huella }), addListener() { return { remove() {} }; }, moveSend: async () => { manda++; } } } };
  const PG = await importSrc('fenix/fenix_pregunta.js'), REC = await importSrc('fenix/fenix_rec.js');
  let guarda = true, disco = null;
  const fx = Object.assign({}, REC.fenixRecMixin, PG.fenixPreguntaMixin, { roto: {}, requests: new Map(), store: { owners: {} }, opPeers: new Map(), init: async () => {}, tick() {}, _contacts: () => [], _saveStore: async () => {}, me: () => 'nxduenno01', _readyDevice: () => null, _devArchivo: () => null,
    async _saveState() { if (!guarda) return false; disco = JSON.stringify(this.state); return true; } });
  const limpio = async () => { fx.state = { v: 1, ep: 1, nodes: { nxana00001: { ep: 1 }, nxluis0001: { ep: 1 } }, pgn: { nxana00001: 1, nxluis0001: 1 } }; fx._pase = null; salto = 0; guarda = true; return fx.setPregunta(Q, A); };
  w.bleInterface = { fenix: fx, getBLEContacts: () => [] };
  const P = async (a) => (fx.puertaPregunta ? fx.puertaPregunta(a) : { err: 'falta' });
  const ok = {}, info = {};
  await limpio();
  { const e = await fx.setPregunta(Q2, A2); await fx.quitarPregunta(); ok.D1_sin_contestar_no = !!e && !!fx.state.pg && fx.state.pg.q === Q; }
  await limpio();
  { const m = await P('un vaso'), enDisco = JSON.parse(disco).pgl, b = await P(A), min = Math.round((m.until - Date.now()) / 60000); fx.state = JSON.parse(disco); fx._pase = null; const tras = await P(A); salto = -3 * 86400000; const atras = await P(A); salto = 16 * 60000; const luego = await P(A);
    info.D2 = [m, b, tras.err, atras.err, luego]; ok.D2_mala_cuenta_y_espera = m.err === 'mal' && min >= 14 && min <= 15 && !!enDisco && enDisco.n === 1 && b.err === 'espera' && tras.err === 'espera' && atras.err === 'espera' && luego.ok === true; }
  await limpio();
  { guarda = false; const x = await P(A); guarda = true; ok.D3_sin_guardar_no = x.err === 'no' && (await fx.setPregunta(Q2, A2)) !== ''; }
  await limpio();
  { const b = await P(A), e = await fx.setPregunta(Q2, A2), otra = await fx.setPregunta(Q, A); const b2 = await P(A2); salto = 6 * 60000; const tarde = await fx.setPregunta(Q, A); const b3 = await P(A2); await fx.quitarPregunta();
    info.D4 = [b, e, otra, b2, tarde, b3]; ok.D4_una_cosa_y_unos_minutos = b.ok === true && e === '' && !!otra && b2.ok === true && !!tarde && b3.ok === true && !fx.state.pg && !fx.state.pgl; }
  await limpio();
  { let mal = 0; for (let i = 0; i < 10; i++) { const x = await P('un vaso ' + i); if (x.err === 'mal') mal++; salto += 400 * 86400000; } const x = await P(A); info.D5 = [mal, x]; ok.D5_diez = mal === 9 && x.err === 'bloq'; }
  // ---- pantallas
  const ui = await importSrc('ui/fenix_pregunta_ui.js'), mv = await importSrc('ui/move_account.js'), cont = d.getElementById('cont');
  const $ = (s) => d.querySelector(s), txt = (s) => ($(s) || {}).textContent || '', toca = (e) => { if (e) e.click(); return !!e; };
  const pon = (s, v) => { const i = $(s); if (i) { i.value = v; i.dispatchEvent(new w.Event('input', { bubbles: true })); } };
  const T = '#nexo-fenix-preg-puerta', contesta = (v) => { pon(T + ' .preg-a', v); toca($(T + ' .preg-ok')); };
  await limpio(); ui.fenixPreguntaAjustes(cont);
  { toca($('#nexo-fenix-preg')); const pide = await hasta(() => $(T), 1500), antes = pide && txt(T).includes(Q) && !$('#nexo-fenix-preg-crear'); contesta('un vaso'); await hasta(() => /otra vez a las/.test(txt(T)), 20000); const dice = /otra vez a las/.test(txt(T)) && !$('#nexo-fenix-preg-crear'); toca($(T + ' button'));
    salto = 16 * 60000; toca($('#nexo-fenix-preg')); await hasta(() => $(T + ' .preg-a'), 1500); contesta(A); const abre = await hasta(() => $('#nexo-fenix-preg-crear'), 20000); pon('.preg-q', Q2); pon('#nexo-fenix-preg-crear .preg-a', A2); toca($('#nexo-fenix-preg-crear .preg-ok')); const cambia = await hasta(() => fx.state.pg && fx.state.pg.q === Q2, 20000);
    await espera(50); toca($('#nexo-fenix-preg-quita')); await hasta(() => $(T + ' .preg-a'), 1500); contesta(A2); const quita = await hasta(() => !fx.state.pg, 20000); info.D6 = [pide, antes, dice, abre, cambia, quita]; ok.D6_ajustes = info.D6.every(Boolean); }
  const lector = () => !!d.querySelector('video') || /Traer mi cuenta/.test(d.body.textContent), QR = 'NEXO-MOVE1|1.2.3.4|99|a|b|c', cierra = () => [...d.body.children].forEach((e) => { if (e.id !== 'cont') e.remove(); });
  await limpio(); cierra();
  { mv.startSendAccount(); const pide = await hasta(() => $(T), 1500), aun = !lector(); contesta('un vaso'); await hasta(() => /No se pasó nada/.test(d.body.textContent), 20000); const nada = /No se pasó nada/.test(d.body.textContent) && !lector(); await mv.sendAccountTo(QR).catch(() => {}); await espera(50); const directo = manda === 0; cierra();
    salto = 16 * 60000; mv.startSendAccount(); await hasta(() => $(T + ' .preg-a'), 1500); contesta(A); const abre = await hasta(lector, 20000); cierra(); await mv.sendAccountTo(QR); await hasta(() => manda, 1000); info.D7 = [pide, aun, nada, directo, abre, manda]; ok.D7_pasar_la_cuenta = info.D7.every(Boolean) && manda === 1; }
  { cierra(); fx.roto = { state: 'fallo' }; fx.state = null; mv.startSendAccount(); await espera(200); const no = !lector() && !$(T + ' .preg-a'); await mv.sendAccountTo(QR); const n1 = manda; cierra(); fx.roto = {}; fx.state = { v: 1, ep: 1, nodes: {} }; mv.startSendAccount(); const si = await hasta(lector, 1500); cierra(); await mv.sendAccountTo(QR); await hasta(() => manda === n1 + 1, 1000); info.D8 = [no, n1, si, manda]; ok.D8_sin_saberlo_no_y_sin_ella_si = no && n1 === 1 && si && manda === 2; }
  const mal = Object.keys(ok).filter((k) => ok[k] !== true);
  lg('PREGUNTAPUERTA ' + JSON.stringify({ prueba: 'preguntapuerta', mal, info, ok, resultado: mal.length ? 'FALLO' : 'OK' }));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('PREGUNTAPUERTA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 900) }) + '\n'); process.exit(1); });
