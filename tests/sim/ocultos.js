// D-11, parte 1b: qué chats están ocultos y con qué dibujo se abren (src/ui/chats_ocultos.js). El dibujo se guarda solo como resumen con sal; se
// recuerda al cerrar la app; uno malo no dice nada; tras 5 malos espera callado (el reloj lo pone la prueba); sin poder leer el archivo no se
// escribe encima ni se da por bueno «no hay ocultos»; al recuperar la cuenta vuelven a la vista. Uso: node ocultos.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
const F = 'nexo_ocultos.json', files = {}, avisos = []; let rota = false, escritos = 0;
global.CustomEvent = global.CustomEvent || class { constructor(t, o) { this.type = t; this.detail = o && o.detail; } };
global.window = { crypto: globalThis.crypto, addEventListener() {}, dispatchEvent(e) { avisos.push(e.type); return true; }, Capacitor: { Plugins: { NexoBLE: {
  saveToFile: async (o) => { escritos++; files[o.filename] = o.content; return {}; },
  loadFromFile: async (o) => { if (rota) throw new Error('E/S'); return o.filename in files ? { exists: true, content: files[o.filename] } : { exists: false }; },
} } } };
(async () => {
  const oc = await importSrc('ui/chats_ocultos.js'), r = {};
  let ahora = 1e12; oc._relojDePrueba(() => ahora);
  const A = 'nxaaaaaaaa', B = 'grbbbbbbbb', C = 'nxcccccccc', Z = 'foto|0-3-0', W = 'titulo|1717';
  const reinicia = async () => { oc._resetForTest(); oc._relojDePrueba(() => ahora); await oc.loadOcultos(); };
  const leyendo = oc.loadOcultos();
  r.antes_de_leer_no_afirma = oc.ocultosListos() === false && (await oc.ocultarChat(A, Z)) === false;
  await leyendo;
  r.leido = oc.ocultosListos() === true && !oc.esOculto(A);
  r.oculta = (await oc.ocultarChat(A.toUpperCase(), Z)) === true && oc.esOculto(A) && oc.ocultoCerrado(A) && !oc.esOculto(C) && avisos.includes('nexo:ocultos');
  r.id_o_dibujo_malos = (await oc.ocultarChat('xx', Z)) === false && (await oc.ocultarChat(C, '')) === false && !oc.esOculto(C);
  await oc.ocultarChat(B, Z); await oc.ocultarChat(C, W);
  r.dibujo_nunca_en_claro = !files[F].includes(Z) && !files[F].includes('0-3-0') && !files[F].includes(W) && !files[F].includes('titulo');
  await reinicia();
  r.recuerda = [A, B, C].every((x) => oc.esOculto(x) && oc.ocultoCerrado(x)) && oc.ocultosAbiertos() === null;
  r.malo_callado = (avisos.length = 0, (await oc.abrirOcultos('foto|0-3-1')) === false) && avisos.length === 0 && oc.ocultosAbiertos() === null;
  r.abre_solo_los_suyos = (await oc.abrirOcultos(Z)) === true && JSON.stringify(oc.ocultosAbiertos().sort()) === JSON.stringify([A, B].sort().map(String)) && !oc.ocultoCerrado(A) && oc.ocultoCerrado(C) && oc.esOculto(A);
  oc.cerrarOcultos(); r.cierra = oc.ocultosAbiertos() === null && oc.ocultoCerrado(A);
  for (let i = 0; i < 5; i++) await oc.abrirOcultos('foto|4' + i + '4');
  r.espera = (await oc.abrirOcultos(Z)) === false; await reinicia(); r.espera_tras_reabrir = (await oc.abrirOcultos(Z)) === false;
  ahora += 30001; r.pasada_la_espera_abre = (await oc.abrirOcultos(Z)) === true;
  r.cambia = (await oc.cambiarDibujo('fondo|2020')) === true; oc.cerrarOcultos();
  r.el_viejo_ya_no = (await oc.abrirOcultos(Z)) === false; r.el_nuevo_si = (await oc.abrirOcultos('fondo|2020')) === true && oc.ocultosAbiertos().length === 2;
  oc.vibrarAvisos(true); await reinicia(); r.vibra_solo_los_suyos = oc.ocultoVibra(A) && !oc.ocultoVibra(C) && !oc.ocultoVibra('nxdddddddd');
  await oc.mostrarChat(A); await reinicia(); r.vuelve_a_la_lista = !oc.esOculto(A) && oc.esOculto(B);
  await oc.mostrarChat(B); await reinicia(); r.sin_chats_no_queda_dibujo = JSON.parse(files[F]).g.length === 1;
  oc.olvidarOcultos(); await reinicia(); r.fenix_todos_a_la_vista = !oc.esOculto(C) && JSON.parse(files[F]).g.length === 0;
  await oc.ocultarChat(A, Z); rota = true; const antes = files[F]; escritos = 0; oc._resetForTest(); await oc.loadOcultos();
  r.sin_poder_leer = oc.ocultosListos() === false && (await oc.ocultarChat(C, W)) === false && escritos === 0 && files[F] === antes;
  const fallos = Object.keys(r).filter((k) => r[k] !== true);
  console.log('OCULTOS ' + JSON.stringify({ ok: !fallos.length, fallos, n: Object.keys(r).length }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('OCULTOS ' + JSON.stringify({ ok: false, error: String(e && e.message || e).slice(0, 200) })); process.exit(1); });
