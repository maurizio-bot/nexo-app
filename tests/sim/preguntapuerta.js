// SEG-M2 parte 3 (dueño 23-12): con pregunta personal puesta, la huella o el PIN del teléfono no bastan para cambiarla, quitarla ni pasar la cuenta.
//  D1 cambiarla o quitarla sin contestar la de ahora: no; D2 una mala cuenta, espera, y ni la buena vale antes de la hora; cerrar la app o atrasar el reloj no lo borra;
//  D3 si el intento no se puede guardar, no se comprueba; D4 la buena deja hacer UNA cosa, durante unos minutos, y pone la cuenta a cero; D5 a la décima mala, ya no (y se dice);
//  D6 Ajustes: primero la de ahora, luego la nueva, y se puede quitar; D7 pasar la cuenta: tras la huella, la pregunta; mala, no se abre el lector ni sale nada; buena, sí;
//  D8 sin poder leer el estado de Fénix no se pasa (no se sabe si hay pregunta); sin pregunta puesta, como hasta ahora.
//  Quinta lectura en frío: D9 la copia de la cuenta con contraseña también saca la cuenta: pide la puerta; D10 la copia del estado lleva la pregunta y los fallos al momento
//  (si no, una lectura fallida al arrancar la quitaba); D11 un fallo con el reloj adelantado no deja la espera parada al corregirlo; D12 si no se pudo guardar, se dice y
//  queda lo de antes; D13 poner el PIN de Fénix (recupera con un solo contacto) pide la puerta; D14 si tarda más de lo que dura el permiso, vuelve a preguntar.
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
  let huella = true, manda = 0, camara = 0; const tel = { ms: 1000, arranque: 1 }; w.confirm = () => true; w.NEXO_BUILD = '';
  w.navigator.mediaDevices = { getUserMedia: async () => { camara++; throw new Error('sin cámara'); } };
  Object.defineProperty(global, 'navigator', { value: w.navigator, configurable: true });
  w.Capacitor = { Plugins: { NexoBLE: { biometricStatus: async () => ({ available: true }), biometricAuth: async () => ({ ok: huella }), addListener() { return { remove() {} }; }, movePermiso: async () => ({ ok: huella }), moveSend: async () => { manda++; }, fxTiempo: async () => Object.assign({}, tel) } } };
  const PG = await importSrc('fenix/fenix_pregunta.js'), GD = await importSrc('fenix/fenix_guarda.js'), REC = await importSrc('fenix/fenix_rec.js'), FM = await importSrc('fenix/fenix_firma.js');
  let guarda = true, disco = null;
  const fx = Object.assign({}, REC.fenixRecMixin, PG.fenixPreguntaMixin, GD.fenixGuardaMixin, FM.fenixFirmaMixin, { roto: {}, requests: new Map(), store: { owners: {} }, opPeers: new Map(), init: async () => {}, tick() {}, _contacts: () => [], _eligible: () => [], _tierFor: () => null, _saveStore: async () => {}, me: () => 'nxduenno01', _readyDevice: () => null, _devArchivo: () => null,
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
  { // D5: diez fallos cierran 7 días; adelantar la fecha no los acorta, apagar y encender no los cuenta de más; después, otros diez
    const DIA = 86400000, diez = async (q) => { let mal = 0; for (let i = 0; i < 10; i++) { const x = await P(q + i); if (x.err === 'mal') mal++; else if (i === 9 && x.err === 'bloq') mal += 100; salto += 400 * DIA; } return mal; };
    tel.ms = 5 * DIA; const uno = await diez('un vaso '), x = await P(A), dias = (x.until - Date.now()) / DIA; tel.ms += 3 * DIA; const tres = await P(A); fx.state = JSON.parse(disco); tel.arranque++; tel.ms = 4 * DIA - 60000; const casi = await P(A);
    const cuatro = tel.ms; for (let i = 0; i < 9; i++) { tel.arranque++; tel.ms += 1; await P(A); } const cambiado = await P(A); tel.ms = cuatro + 60000; const otra = await diez('un plato '), cierra = await P(A); tel.ms += 7 * DIA; const abre = await P(A);
    info.D5 = [uno, x.err, dias, tres.err, casi.err, otra, cierra.err, abre]; ok.D5_diez = uno === 109 && x.err === 'bloq' && Math.abs(dias - 7) < 0.01 && tres.err === 'bloq'; ok.D5_reabre_a_los_7_dias = casi.err === 'bloq' && cambiado.err === 'bloq' && otra === 109 && cierra.err === 'bloq' && abre.ok === true;
    await limpio(); await diez('un vaso '); const sin = w.Capacitor.Plugins.NexoBLE.fxTiempo; delete w.Capacitor.Plugins.NexoBLE.fxTiempo; salto += 30 * DIA; ok.D5_sin_saber_el_tiempo_no = (await P(A)).err === 'bloq'; w.Capacitor.Plugins.NexoBLE.fxTiempo = sin; }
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
  // ---- quinta lectura en frío
  { const cp = await importSrc('fenix/copia_cuenta.js'), ci = await importSrc('ui/cuenta_inicio.js'); let guardada = 0; w.Capacitor.Plugins.NexoBLE.copiaGuardar = async () => { guardada++; return { ok: true, uri: 'x' }; }; w.Capacitor.Plugins.NexoBLE.copiaAbrir = async () => ({});
    await limpio(); cierra(); const directa = await cp.copiaCrear('contraseña larga').catch((e) => ({ error: String(e) })); ci.copiaPantallaCrear(); pon('#nx-copia-p1', 'contraseña larga'); pon('#nx-copia-p2', 'contraseña larga'); toca($('#nx-copia-ok')); const pide = await hasta(() => $(T + ' .preg-a'), 1500), antes = guardada; contesta(A); const sigue = await hasta(() => !$(T) && !/Guardando/.test(txt('#nx-copia-ok')), 20000), gastado = !fx._pase;
    info.D9 = [directa, pide, antes, sigue, gastado, guardada]; ok.D9_copia_con_contrasena = directa.error === 'puerta' && pide && antes === 0 && sigue && gastado; cierra(); }
  { const AR = await importSrc('fenix/fenix_archivo.js'), fs2 = {}, pl = w.Capacitor.Plugins.NexoBLE; pl.saveToFile = async (o) => { fs2[o.filename] = o.content; }; pl.loadFromFile = async (o) => ({ exists: o.filename in fs2, content: fs2[o.filename] });
    const a = Object.assign({}, AR.fenixArchivoMixin, { roto: {}, _fxNecesarias: async () => [], _fxFiles: { state: 's.json' }, state: { k: 'aa', ep: 1, nodes: {} } }), copia = () => JSON.parse(fs2['s_copia.json'] || '{}'); await a._fxGuardar('state'); a.state.pg = { id: 'p1', q: Q }; await a._fxGuardar('state'); const p1 = !!copia().pg; a.state.pgl = { n: 1, until: 5 }; await a._fxGuardar('state'); const p2 = (copia().pgl || {}).n === 1; a.state.fm = { id: 'f1' }; await a._fxGuardar('state'); const p3 = !!copia().fm; a.state.fml = { n: 1, until: 5 }; await a._fxGuardar('state'); const p4 = !!copia().fml;
    delete pl.saveToFile; delete pl.loadFromFile; info.D10 = [p1, p2, p3, p4]; ok.D10_copia_al_momento = info.D10.every(Boolean); }
  { await limpio(); salto = 365 * 86400000; const m = await P('un vaso'); salto = 0; const e = await P(A); salto = 16 * 60000; const b = await P(A); info.D11 = [m.err, e.err, b]; ok.D11_reloj_corregido = m.err === 'mal' && e.err === 'espera' && b.ok === true; }
  { await limpio(); await P(A); guarda = false; const e = await fx.setPregunta(Q2, A2), q = fx.state.pg.q; guarda = true; await P(A); guarda = false; const e2 = await fx.quitarPregunta(); guarda = true; info.D12 = [e, q, e2, !!fx.state.pg]; ok.D12_sin_guardar_se_dice = e === 'fallo' && q === Q && e2 === 'fallo' && !!fx.state.pg; }
  { await limpio(); const { Fenix } = await importSrc('fenix/fenix.js'); fx._savePin = async () => {}; const pone = () => Fenix.prototype.setPin.call(fx, '7391846205'); const no = await pone(), sin = !fx.pz; await P(A); const si = await pone(); delete fx.state.pg; fx._pase = null; const libre = await pone(); info.D13 = [no, sin, si, libre]; ok.D13_pin_de_fenix = no === false && sin && si === true && libre === true; delete fx.pz; }
  { await limpio(); cierra(); d.body.appendChild(cont); ui.fenixPreguntaAjustes(cont); toca($('#nexo-fenix-preg')); await hasta(() => $(T + ' .preg-a'), 1500); contesta(A); await hasta(() => $('#nexo-fenix-preg-crear'), 20000); salto = 6 * 60000; pon('.preg-q', Q2); pon('#nexo-fenix-preg-crear .preg-a', A2); toca($('#nexo-fenix-preg-crear .preg-ok')); const otra = await hasta(() => $(T + ' .preg-a'), 3000); info.D14 = otra; ok.D14_caducado_vuelve_a_preguntar = otra; salto = 0; cierra(); }
  const mal = Object.keys(ok).filter((k) => ok[k] !== true);
  lg('PREGUNTAPUERTA ' + JSON.stringify({ prueba: 'preguntapuerta', mal, info, ok, resultado: mal.length ? 'FALLO' : 'OK' }));
  process.exit(mal.length ? 1 : 0);
})().catch((e) => { process.stdout.write('PREGUNTAPUERTA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 900) }) + '\n'); process.exit(1); });
