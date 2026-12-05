// #dueño 05-11: guía de bienvenida la PRIMERA vez (welcome_guide.js) — una pantalla con diapositivas que explica lo
// 05-12 (dueño, bienvenida ≤ 40 s): la guía ya NO sale sola (la portada dice lo que ofrecemos); N y S la abren como desde Ajustes (force).
// básico (qué es NEXO, agregar un contacto, mandar un mensaje) y, al terminar, enlaza con el aviso de batería de siempre.
// Escenarios (cada uno un teléfono que arranca; no hablan entre sí):
//   N (nuevo): SALE la guía (portada + 10 pasos con escena animada desde el 28-11; «Atrás» off y «Saltar» en la 1ª; al cerrar, tarjeta de dónde volver a verla). Avanzar con «Siguiente» hasta la última
//      («Empezar») → cierra, marca nexo_welcome_done y RECIÉN AHÍ sale el aviso de batería (el encadenado onDone).
//   S (saltar): SALE la guía; «Saltar» la cierra de una, marca el flag y también enlaza con el aviso de batería.
//   A (ya vista): con nexo_welcome_done='1' y batería ya exenta → NO sale sola; «Ver la guía otra vez» (force) la reabre.
// Uso: node welcome.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native, seed) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.navigator.mediaDevices = { getUserMedia: () => Promise.reject(new Error('sin micrófono en el simulador')) };
      if (seed) { try { Object.keys(seed).forEach((k) => win.localStorage.setItem(k, seed[k])); } catch (e) {} }
    },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (w, el) => el && el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
const $ = (p, id) => p.win.document.getElementById(id);
const txt = (p, id) => { const el = $(p, id); return el ? (el.textContent || '').trim() : ''; };
const qs = (p, sel) => p.win.document.querySelector(sel);
const wait = async (c, s) => { for (let i = 0; i < s * 5; i++) { if (await c()) return true; await sleep(200); } return false; };

(async () => {
  const radio = new Radio();
  const nN = new NativePhone('N', 'NN:NN:NN:NN:NN:01', Object.assign({}, opts, { alerts: { battery: false }, vendor: 'google' }));
  const nS = new NativePhone('S', 'SS:SS:SS:SS:SS:02', Object.assign({}, opts, { alerts: { battery: false }, vendor: 'google' }));
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:03', Object.assign({}, opts, { alerts: { battery: true }, vendor: 'google' }));
  const nG = new NativePhone('G', 'GG:GG:GG:GG:GG:04', Object.assign({}, opts, { alerts: { battery: false }, vendor: 'google', sinNombre: true }));  // 05-12: teléfono nuevo, sin nombre (native_mock)
  [nN, nS, nA, nG].forEach((n) => { radio.add(n); n.load(); });
  // N/S/A ya tienen el nombre fijado (nexo_display_name) → la pantalla de nombre NO sale, prueban la guía en aislado (como
  // antes). G es un teléfono NUEVO del todo (sin nombre): 05-12, sin pantalla del nombre al arrancar; se pone en Perfil.
  const [N, S, A, G] = await Promise.all([
    boot('N', nN, { nexo_display_name: 'Tester' }),
    boot('S', nS, { nexo_display_name: 'Tester' }),
    boot('A', nA, { nexo_welcome_done: '1', nexo_display_name: 'Tester' }),
    boot('G', nG),
  ]);
  const r = { build: path.basename(buildDir) };

  // N: nuevo — sale la guía; se recorre entera y al «Empezar» se cierra, marca el flag y sale el aviso de batería
  // 05-12 (bienvenida ≤ 40 s): la guía larga ya NO sale sola; se abre desde Ajustes (force) y se prueba igual
  r.N_sin_guia_sola = !(await wait(() => !!$(N, 'nexo-welcome-overlay'), 9)) && N.win.localStorage.getItem('nexo_welcome_done') === '1';
  try { N.win.NEXO_welcome({ force: true }); } catch (e) {}
  r.N_sale_guia = await wait(() => !!$(N, 'nexo-welcome-overlay'), 5);
  r.N_once_pasos = (() => { const o = $(N, 'nexo-welcome-overlay'); return !!o && o.querySelectorAll('.wel-dot').length === 11; })();
  r.N_primera_es_bienvenida = /Nexbeat/.test(txt(N, 'nexo-welcome-overlay')) && $(N, 'nexo-welcome-overlay').classList.contains('is-cover'); // 28-11: portada con la imagen, el nombre y la frase
  // 29-11 (dueño): sin botones «Atrás/Siguiente»; se pasa TOCANDO (izquierda = anterior; centro/derecha = siguiente) o deslizando
  r.N_sin_atras_ni_siguiente = !$(N, 'nexo-welcome-back') && !$(N, 'nexo-welcome-next');
  const kick = (W) => (((qs(W, '#nexo-welcome-overlay .wel-kicker') || {}).textContent || '').trim());
  const tap = (W, x) => { const o = $(W, 'nexo-welcome-overlay'); o && o.dispatchEvent(new W.win.MouseEvent('click', { bubbles: true, clientX: x, clientY: 300 })); };
  const anchoN = N.win.innerWidth || 1024;
  r.N_boton_oculto_antes_de_la_ultima = (() => { const b = $(N, 'nexo-welcome-start'); return !!b && b.parentNode.style.visibility === 'hidden'; })();
  r.N_aviso_bateria_aun_no = !$(N, 'nexo-bat-allow'); // la guía va ANTES del aviso de batería
  tap(N, anchoN / 2); await sleep(120);                         // centro de la portada → paso 2
  r.N_toque_centro_avanza = /^2 \//.test(kick(N));
  tap(N, anchoN - 20); await sleep(120);                        // derecha → paso 3
  r.N_toque_derecha_avanza = /^3 \//.test(kick(N));
  tap(N, 20); await sleep(120);                                 // izquierda → vuelve al 2
  r.N_toque_izquierda_regresa = /^2 \//.test(kick(N));
  r.N_destello_del_toque = !!qs(N, '#nexo-welcome-overlay .wel-tapfx.l.go');
  click(N.win, qs(N, '#nexo-welcome-overlay .wel-dot'));        // un punto de arriba NO cuenta como toque de pasar (va a la 1)
  await sleep(120);
  r.N_punto_no_es_toque = $(N, 'nexo-welcome-overlay').classList.contains('is-cover');
  for (let k = 0; k < 10; k++) { tap(N, anchoN - 20); await sleep(120); }
  r.N_ultima_es_empezar = /Empezar/.test(txt(N, 'nexo-welcome-start')) && $(N, 'nexo-welcome-start').parentNode.style.visibility === '';
  // 28-11 (dueño): cada paso con su escena animada y consejos cortos (no un párrafo)
  r.N_escena_y_consejos = !!qs(N, '#nexo-welcome-overlay .wel-scene .sc') && N.win.document.querySelectorAll('#nexo-welcome-overlay .wel-tip').length >= 2;
  r.N_saltar_oculto_en_ultima = (() => { const sk = $(N, 'nexo-welcome-skip'); return !!sk && sk.style.visibility === 'hidden'; })();
  click(N.win, $(N, 'nexo-welcome-start')); // ¡Empezar! → ANTES de cerrarse, la tarjeta de dónde volver a verla (dueño 28-11)
  r.N_tarjeta_donde_verla = await wait(() => !!$(N, 'nexo-welcome-outro'), 5) &&
    /Diagnóstico y ayuda/.test(txt(N, 'nexo-welcome-outro')) && /Guía de bienvenida/.test(txt(N, 'nexo-welcome-outro')) && !!$(N, 'nexo-welcome-overlay');
  r.N_bateria_no_antes_de_entendido = !$(N, 'nexo-bat-allow');
  click(N.win, $(N, 'nexo-welcome-outro-ok')); // Entendido → cierra
  r.N_cierra = await wait(() => !$(N, 'nexo-welcome-overlay'), 10);
  r.N_marca_vista = (() => { try { return N.win.localStorage.getItem('nexo_welcome_done') === '1'; } catch (e) { return false; } })();
  // 26-11 (dueño): instalación nueva y sin contactos → la batería ESPERA al primer contacto agregado; entonces sale
  r.N_bateria_espera = !(await wait(() => !!$(N, 'nexo-bat-allow'), 6));
  N.win.dispatchEvent(new N.win.CustomEvent('nexo:ble:contactAdded', { detail: {} }));
  r.N_luego_aviso_bateria = r.N_bateria_espera && await wait(() => !!$(N, 'nexo-bat-allow'), 15);

  // S: saltar — «Saltar» cierra la guía de una, marca el flag y también enlaza con el aviso de batería
  try { S.win.NEXO_welcome({ force: true }); } catch (e) {}
  r.S_sale_guia = await wait(() => !!$(S, 'nexo-welcome-overlay'), 5);
  // 28-11: flechas del teclado (como deslizar) avanzan y vuelven
  S.win.document.dispatchEvent(new S.win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  r.S_avanza_con_flecha = /^2 \//.test(((qs(S, '#nexo-welcome-overlay .wel-kicker') || {}).textContent || '').trim());
  click(S.win, $(S, 'nexo-welcome-skip'));
  r.S_saltar_avisa_donde = await wait(() => !!$(S, 'nexo-welcome-outro'), 5) && /Diagnóstico y ayuda/.test(txt(S, 'nexo-welcome-outro'));
  click(S.win, $(S, 'nexo-welcome-outro-ok'));
  r.S_cierra = await wait(() => !$(S, 'nexo-welcome-overlay'), 10);
  r.S_marca_vista = (() => { try { return S.win.localStorage.getItem('nexo_welcome_done') === '1'; } catch (e) { return false; } })();
  r.S_bateria_espera = !(await wait(() => !!$(S, 'nexo-bat-allow'), 6));
  S.win.dispatchEvent(new S.win.CustomEvent('nexo:ble:contactAdded', { detail: {} }));
  r.S_luego_aviso_bateria = r.S_bateria_espera && await wait(() => !!$(S, 'nexo-bat-allow'), 15);

  // A: ya vista — NO sale sola; «Ver la guía otra vez» (force) la reabre aunque el flag esté puesto
  r.A_sin_guia = !(await wait(() => !!$(A, 'nexo-welcome-overlay'), 10));
  try { A.win.NEXO_welcome({ force: true }); } catch (e) {}
  r.A_force_reabre = await wait(() => !!$(A, 'nexo-welcome-overlay'), 6);
  click(A.win, $(A, 'nexo-welcome-skip'));
  await wait(() => !!$(A, 'nexo-welcome-outro'), 5);
  click(A.win, $(A, 'nexo-welcome-outro-ok'));
  r.A_force_cierra = await wait(() => !$(A, 'nexo-welcome-overlay'), 10);

  // G: teléfono NUEVO del todo. 05-12 (dueño, bienvenida ≤ 40 s, ESTANDAR §1.9 l): identidad AUTOMÁTICA → ya NO sale «¿Cómo te llamas?» al
  //    arrancar (sale directo la guía) y sus contactos lo ven con el nombre del teléfono. El nombre se pone en Perfil («Ponerte tu nombre»):
  //    la misma pantalla de siempre (#dueño 06-11): avisa que queda fijo, Confirmar apagado si está vacío, sin números ni símbolos, y al
  //    confirmar queda FIJO y es el que ven los contactos.
  r.G_sin_guia = !(await wait(() => !!$(G, 'nexo-welcome-overlay'), 6));
  r.G_sin_pantalla_nombre = !$(G, 'nexo-name-overlay');
  r.G_nombre_del_telefono = (G.win.bleInterface && G.win.bleInterface.localDeviceName) === 'G';
  click(G.win, $(G, 'nexo-profile-btn'));
  r.G_perfil_ofrece_nombre = await wait(() => !!$(G, 'nexo-name-set'), 8) && /nombre de tu teléfono/.test(txt(G, 'nexo-profile-seen'));
  click(G.win, $(G, 'nexo-name-set'));
  r.G_sale_pantalla_nombre = await wait(() => !!$(G, 'nexo-name-overlay'), 8);
  r.G_aviso_permanente = /no se puede cambiar|no se podrá cambiar|queda fijo/i.test((qs(G, '#nexo-name-overlay .nm-warn') || {}).textContent || '');
  (() => { const inp = $(G, 'nexo-name-input'); if (inp) { inp.value = ''; inp.dispatchEvent(new G.win.Event('input', { bubbles: true })); } })();
  r.G_confirmar_off_si_vacio = (() => { const b = $(G, 'nexo-name-ok'); return !!b && b.disabled === true; })();
  // #dueño 06-11: el campo NO admite números ni caracteres especiales (un nombre de verdad, no un alias) → se limpian al teclear
  (() => { const inp = $(G, 'nexo-name-input'); inp.value = 'Jo4n #Pérez!'; inp.dispatchEvent(new G.win.Event('input', { bubbles: true })); })();
  r.G_sin_numeros_ni_simbolos = (() => { const inp = $(G, 'nexo-name-input'); return !!inp && inp.value === 'Jon Pérez'; })();
  (() => { const inp = $(G, 'nexo-name-input'); inp.value = 'Maurizio Real'; inp.dispatchEvent(new G.win.Event('input', { bubbles: true })); })();
  r.G_confirmar_on_con_nombre = (() => { const b = $(G, 'nexo-name-ok'); return !!b && b.disabled === false; })();
  click(G.win, $(G, 'nexo-name-ok'));
  r.G_cierra_nombre = await wait(() => !$(G, 'nexo-name-overlay'), 10);
  r.G_nombre_fijado = (() => { try { return G.win.NEXO_displayNameLocked() === true && G.win.NEXO_myDisplayName() === 'Maurizio Real'; } catch (e) { return false; } })();
  r.G_contactos_ven_el_nombre = (G.win.bleInterface && G.win.bleInterface.localDeviceName) === 'Maurizio Real';
  r.G_perfil_ya_fijo = !$(G, 'nexo-name-set') && /no se puede cambiar/.test(txt(G, 'nexo-profile-seen'));

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ok = r.N_sin_guia_sola && r.N_sale_guia && r.N_once_pasos && r.N_primera_es_bienvenida && r.N_sin_atras_ni_siguiente && r.N_boton_oculto_antes_de_la_ultima && r.N_toque_centro_avanza && r.N_toque_derecha_avanza && r.N_toque_izquierda_regresa && r.N_destello_del_toque && r.N_punto_no_es_toque &&
    r.N_aviso_bateria_aun_no && r.N_ultima_es_empezar && r.N_escena_y_consejos && r.N_saltar_oculto_en_ultima && r.N_tarjeta_donde_verla && r.N_bateria_no_antes_de_entendido && r.N_cierra && r.N_marca_vista && r.N_luego_aviso_bateria &&
    r.S_sale_guia && r.S_avanza_con_flecha && r.S_saltar_avisa_donde && r.S_cierra && r.S_marca_vista && r.S_luego_aviso_bateria &&
    r.A_sin_guia && r.A_force_reabre && r.A_force_cierra &&
    r.G_sin_guia && r.G_sin_pantalla_nombre && r.G_nombre_del_telefono && r.G_perfil_ofrece_nombre &&
    r.G_sale_pantalla_nombre && r.G_aviso_permanente && r.G_confirmar_off_si_vacio && r.G_sin_numeros_ni_simbolos &&
    r.G_confirmar_on_con_nombre && r.G_cierra_nombre && r.G_nombre_fijado && r.G_contactos_ven_el_nombre && r.G_perfil_ya_fijo &&
    !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('WELCOME ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_welcome.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_welcome.txt'), logs.join('\n')); process.exit(1); });
