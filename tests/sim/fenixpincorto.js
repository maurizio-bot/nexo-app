// s21-fx-pincorto (resto de S-12 / P-21, auditoría 19-12: «10+ cifras con 1 guardián, con aviso sin trabar», FOCO 0). Con un solo
// guardián el PIN es el único factor frente a quien tenga el pedazo (el guardián o quien le robe el teléfono): 8 cifras son 1e8 pruebas
// de Argon2id fuera de línea; 10 cifras, 100 veces más (NIST SP 800-63B: la longitud antes que la complejidad; Signal PIN avisa y deja
// decidir). No se traba nada: el PIN de 8 sigue valiendo si la persona lo decide, y al recuperar no se pregunta nada.
//  C1 fxPinCorto: 8 y 9 cifras true; 10–12 false; lo que no es un PIN válido, false (eso lo dice fxPinOk).
//  C2 «poner PIN» con uno de 8 no adivinable → sale el aviso de PIN corto y NO se llama setPin hasta «Usar de todos modos».
//  C3 «Cambiar PIN» en el aviso → vuelve a pedir el PIN (sin setPin).
//  C4 PIN de 10 cifras → directo, sin aviso.
//  C5 adivinable Y corto → un solo aviso (el de adivinable, el más grave); «usar de todos modos» → un solo setPin con ok:true.
//  C6 el texto fx3_pin_short está en los 18 idiomas.
//  C7 (revisora, validador k1) con 2 o más guardianes el PIN no es el único factor → PIN de 8 sin aviso.
//  C8 (k1) si aún no se sabe cuántos guardianes hay → aviso con el texto general (no dice «un solo contacto»).
//  C9 (k2) el porqué va en llano y nada del PIN sale al registro.
//  C10 el núcleo no cambia: setPin no mira la longitud más allá de fxPinOk (nada se traba).
//  C11 (SEG-M2) la puerta de verdad (fenix_pregunta.js) va siempre antes de setPin: sin pregunta, no se nota; con pregunta sin contestar, o sin poder saber si
//     la hay, no se pone el PIN y se dice.
// Uso: node fenixpincorto.js
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'fenixpincorto' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 200) : '')); };
  const fin = () => { r.resultado = fallos.length ? 'FALLO' : 'OK'; r.fallos = fallos; console.log('FENIXPINCORTO ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0); };
  const SRC = path.join(__dirname, '..', '..', 'src');
  const R = await importSrc('fenix/fenix_regla.js');
  // ---------- C1 ----------
  ok('C1_existe', typeof R.fxPinCorto === 'function');
  if (typeof R.fxPinCorto === 'function') {
    ok('C1_corto', ['58301947', '739104826', '5830 1947'].every((p) => R.fxPinCorto(p) === true));
    ok('C1_largo', ['5830194726', '58301947263', '583019472638'].every((p) => R.fxPinCorto(p) === false));
    ok('C1_invalido', ['', null, '1234567', 'abcdefgh', '5830194726381'].every((p) => R.fxPinCorto(p) === false));
  }
  // ---------- C2–C5: la hoja ----------
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><body></body>');
  global.window = global; global.document = dom.window.document; global.addEventListener = () => {}; global.removeEventListener = () => {}; global.dispatchEvent = () => true; // (la hoja carga módulos que escuchan eventos)
  const llamadas = []; let estado = { active: true, n: 1, eligible: 1 };
  const { fenixPreguntaMixin } = await importSrc('fenix/fenix_pregunta.js'); let puerta = 0, sinPuerta = 0; // la puerta de la app, no una de mentira
  global.bleInterface = { fenix: { status: () => estado, state: null, roto: {}, init: async () => {}, puertaEstado() { puerta++; return fenixPreguntaMixin.puertaEstado.call(this); },
    setPin: async (pin, o) => { if (puerta > 0) puerta--; else sinPuerta++; llamadas.push({ pin, ok: !!(o && o.ok === true) }); return true; } } };
  const log0 = console.log, registro = []; console.log = (...a) => registro.push(a.join(' ')); console.warn = (...a) => registro.push(a.join(' '));
  const ui = await importSrc('ui/fenix_aviso_ui.js');
  const tick = async () => { for (let i = 0; i < 40; i++) await Promise.resolve(); };
  const pide = () => document.getElementById('nexo-fenix-pin-ask');
  const escribe = async (pin) => { const b = pide(); b.querySelector('input').value = pin; b.querySelector('.fenix-pin-ok').onclick(); await tick(); };
  const corto = () => document.getElementById('nexo-fenix-pin-short'), adiv = () => document.getElementById('nexo-fenix-pin-guess');
  const limpia = () => { document.body.innerHTML = ''; llamadas.length = 0; };
  try {
    // C2
    limpia(); let hechos = [];
    ui.fenixPinSetup((x) => hechos.push(x)); await escribe('58301947');
    ok('C2_sale_aviso', !!corto() && !adiv(), (document.body.textContent || '').slice(0, 120));
    ok('C2_sin_setPin_antes', llamadas.length === 0, llamadas.length);
    ok('C2_texto', !!corto() && /un solo contacto/.test(corto().textContent) && /10 cifras/.test(corto().textContent) && /100 veces/.test(corto().textContent) && /tú decides/.test(corto().textContent), corto() && corto().textContent.slice(0, 200));
    if (corto()) { corto().querySelector('.fenix-pin-use').onclick(); await tick(); }
    ok('C2_usar_de_todos_modos', llamadas.length === 1 && llamadas[0].pin === '58301947' && hechos.length === 1 && hechos[0] === true, JSON.stringify(llamadas) + ' ' + JSON.stringify(hechos));
    // C3
    limpia();
    ui.fenixPinSetup(() => {}); await escribe('739104826');
    const cambia = corto() && corto().querySelector('.nx-btn-primary');
    if (cambia) { cambia.onclick(); await tick(); }
    ok('C3_cambiar_vuelve_a_pedir', !!cambia && !corto() && !!pide() && llamadas.length === 0, llamadas.length);
    // C4
    limpia();
    ui.fenixPinSetup(() => {}); await escribe('5830194726');
    ok('C4_diez_directo', !corto() && !adiv() && llamadas.length === 1 && llamadas[0].ok === false, JSON.stringify(llamadas));
    // C5
    limpia();
    ui.fenixPinSetup(() => {}); await escribe('15031985');
    ok('C5_un_solo_aviso', !!adiv() && !corto() && llamadas.length === 0);
    if (adiv()) { adiv().querySelector('.fenix-pin-use').onclick(); await tick(); }
    ok('C5_un_solo_setPin', !corto() && llamadas.length === 1 && llamadas[0].ok === true, JSON.stringify(llamadas));
    // C7
    limpia(); estado = { active: true, n: 4, eligible: 5 };
    ui.fenixPinSetup(() => {}); await escribe('58301947');
    ok('C7_dos_o_mas_sin_aviso', !corto() && llamadas.length === 1, llamadas.length);
    limpia(); estado = { active: false, eligible: 2 };
    ui.fenixPinSetup(() => {}); await escribe('58301947');
    ok('C7_elegibles_sin_activar', !corto() && llamadas.length === 1, llamadas.length);
    // C11
    const fx = global.bleInterface.fenix, tarjeta = () => document.getElementById('nexo-fenix-preg-puerta');
    ok('C11_la_puerta_antes_de_cada_setPin', sinPuerta === 0, sinPuerta);
    limpia(); hechos = []; fx.state = { pg: { id: 'a', q: '¿Mi primer gato?' } };
    ui.fenixPinSetup((x) => hechos.push(x)); await escribe('5830194726');
    ok('C11_con_pregunta_se_pide', !!tarjeta() && tarjeta().textContent.indexOf('¿Mi primer gato?') >= 0 && llamadas.length === 0, llamadas.length);
    if (tarjeta()) { tarjeta().querySelector('.preg-no').onclick(); await tick(); }
    ok('C11_sin_contestar_no_se_pone', llamadas.length === 0 && hechos.length === 1 && hechos[0] === false, JSON.stringify([llamadas.length, hechos]));
    limpia(); hechos = []; fx.state = null; fx.roto = { state: true };
    ui.fenixPinSetup((x) => hechos.push(x)); await escribe('5830194726');
    ok('C11_sin_saber_no_se_pone', llamadas.length === 0 && hechos[0] === false && !!tarjeta() && /No se pudo comprobar/.test(tarjeta().textContent), tarjeta() && tarjeta().textContent.slice(0, 120));
    fx.roto = {}; puerta = 0;
    // C8
    limpia(); estado = { active: false, eligible: 0 };
    ui.fenixPinSetup(() => {}); await escribe('58301947');
    ok('C8_sin_saber_aviso_general', !!corto() && !/un solo contacto/.test(corto().textContent) && /10 cifras/.test(corto().textContent) && llamadas.length === 0, corto() && corto().textContent.slice(0, 160));
    limpia(); global.bleInterface.fenix.status = () => { throw new Error('x'); };
    ui.fenixPinSetup(() => {}); await escribe('58301947');
    ok('C8_status_falla_aviso_general', !!corto() && !/un solo contacto/.test(corto().textContent) && llamadas.length === 0);
    if (corto()) { corto().querySelector('.fenix-pin-use').onclick(); await tick(); }
    // C9
    ok('C9_pin_fuera_del_registro', !registro.some((l) => /58301947|739104826|5830194726|15031985/.test(l)), registro.filter((l) => /\d{8}/.test(l)).slice(0, 2).join(' | '));
  } catch (e) { ok('C2a5_hoja', false, String(e && e.stack || e).slice(0, 300)); }
  console.log = log0;
  // ---------- C6 ----------
  const dir = path.join(SRC, 'ui', 'i18n');
  const idi = fs.readdirSync(dir).filter((f) => /_b\.js$/.test(f));
  const sin = idi.filter((f) => !/\bfx3_pin_short:\s*"[^"]{20,}"/.test(fs.readFileSync(path.join(dir, f), 'utf8')) || !/\bfx3_pin_short_g:\s*"[^"]{20,}"/.test(fs.readFileSync(path.join(dir, f), 'utf8')));
  ok('C6_18_idiomas', idi.length >= 18 && sin.length === 0, idi.length + ' sin: ' + sin.join(','));
  // ---------- C10 ----------
  const f = fs.readFileSync(path.join(SRC, 'fenix', 'fenix.js'), 'utf8');
  const sp = f.slice(f.indexOf('async setPin(pin, o)'), f.indexOf('async setPin(pin, o)') + 700);
  ok('C10_nucleo_no_traba', sp.length > 100 && !/fxPinCorto/.test(sp));
  fin();
})().catch((e) => { process.stdout.write('FENIXPINCORTO ' + JSON.stringify({ prueba: 'fenixpincorto', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) }) + '\n'); process.exit(1); });
