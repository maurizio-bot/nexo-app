// Ronda 2801 (pedido del dueño #101): el «atrás» de Android. Comprueba la LÓGICA JS que el MainActivity llama
// (window.__nexoHandleBack): cierra lo que esté arriba en orden (visor → estado → cámara → Ajustes → Perfil →
// Agregar → chat) y devuelve true; con nada abierto devuelve false (el nativo manda la app a segundo plano).
// Dueño 01-11: atrás SOLO por gestos — el gesto también cierra las pantallas cuyo botón «atrás» se quitó.
// El cableado nativo se prueba en el teléfono.
// Uso: node backbtn.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, closeOnNoService: true, pace: [15, 15], ioDelay: 25 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`[${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(500);
  return { name, native, win };
}

(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts);
  radio.add(nA); nA.load();
  const [A] = await Promise.all([boot('A', nA)]);
  const win = A.win, doc = win.document, body = doc.body;
  const r = { build: path.basename(buildDir) };

  r.handler_existe = typeof win.__nexoHandleBack === 'function';

  // 1. Nada abierto → false (el nativo mandaría la app a segundo plano)
  r.nada_false = win.__nexoHandleBack() === false;

  // 2. Chat abierto solo → lo cierra (true) y a los ~300 ms sale de chat-view-active
  body.classList.add('chat-view-active');
  r.chat_true = win.__nexoHandleBack() === true;
  await sleep(450);
  r.chat_cerrado = !body.classList.contains('chat-view-active');

  // 3. Prioridad: un overlay (estado) ENCIMA del chat se cierra primero; el chat NO se cierra todavía
  body.classList.add('chat-view-active');
  body.insertAdjacentHTML('beforeend', '<div id="estado-overlay"></div>');
  var pr = win.__nexoHandleBack();
  r.overlay_primero = pr === true && !doc.getElementById('estado-overlay') && body.classList.contains('chat-view-active');
  body.classList.remove('chat-view-active');

  // 4. Visor de foto a pantalla completa → lo cierra
  win.__nexoOpenMedia('data:image/png;base64,' + Buffer.alloc(60, 1).toString('base64'), 'image');
  await sleep(120);
  var teniaVisor = !!doc.getElementById('fullscreen-media-overlay');
  var vr = win.__nexoHandleBack();
  r.visor_cierra = teniaVisor && vr === true && !doc.getElementById('fullscreen-media-overlay');

  // 4a. 3218 (dueño 17-11: «separar ajustes de perfil»): Ajustes abierto con la RUEDITA de la cabecera → el gesto la cierra y
  // vuelve a la lista de Contactos (no a Perfil)
  var _ps0 = doc.getElementById('nexo-profile-sheet'); if (_ps0) _ps0.remove();
  var gear = doc.getElementById('nexo-settings-btn');
  if (gear) gear.click();
  await sleep(150);
  var conRuedita = !!doc.getElementById('nexo-settings-sheet');
  var gr = win.__nexoHandleBack();
  await sleep(150);
  r.ajustes_ruedita_vuelve_lista = !!gear && conRuedita && gr === true && !doc.getElementById('nexo-settings-sheet') && !doc.getElementById('nexo-profile-sheet');

  // 4b. (dueño 01-11: atrás SOLO por gestos) Ajustes abierto con el atajo de «Perfil» (lo reemplaza): el gesto la cierra y
  // VUELVE a Perfil (como el viejo botón «‹ Perfil»). Se abre por el camino real: Perfil → su atajo «Ajustes».
  win.dispatchEvent(new win.CustomEvent('nexo:ui:profile'));
  await sleep(150);
  var atajo = doc.getElementById('nexo-open-settings'); if (atajo) atajo.click();
  await sleep(150);
  var teniaAjustes = !!doc.getElementById('nexo-settings-sheet');
  // A6 (2984): cada sección de Ajustes tiene su PROPIO icono (antes «Idioma» e «Internet» compartían el 🌐)
  var icos = Array.from(doc.querySelectorAll('#nexo-settings-sheet .nx-ico')).map(function(e) { return e.textContent.trim(); });
  r.ajustes_iconos_unicos = icos.length >= 10 && new Set(icos).size === icos.length;
  // G1 F-29 (tren2 69d53c9): «Calidad de fotos» no repite el 🖼️ de «Fondo de pantalla»
  r.ajustes_repetidos = icos.filter(function(x, i) { return icos.indexOf(x) !== i; });
  var sr = win.__nexoHandleBack();
  await sleep(150);
  r.ajustes_vuelve_perfil = teniaAjustes && sr === true && !doc.getElementById('nexo-settings-sheet') && !!doc.getElementById('nexo-profile-sheet');

  // 4c. «Perfil» (abierto por 4b) → el gesto lo cierra del todo
  var teniaPerfil = !!doc.getElementById('nexo-profile-sheet');
  var prf = win.__nexoHandleBack();
  await sleep(120);
  r.perfil_cierra = teniaPerfil && prf === true && !doc.getElementById('nexo-profile-sheet');

  // 4d. Panel «Agregar» (ble-panel activo) → el gesto lo cierra (quita la clase active, vía togglePanel o respaldo)
  var blep = doc.getElementById('ble-panel');
  if (blep) {
    blep.classList.add('active');
    var blo = doc.getElementById('ble-overlay'); if (blo) blo.classList.add('active');
    var br = win.__nexoHandleBack();
    r.agregar_cierra = br === true && !doc.getElementById('ble-panel').classList.contains('active');
  } else { r.agregar_cierra = true; }

  // 5. Tras cerrarlo todo → otra vez false
  r.final_false = win.__nexoHandleBack() === false;

  r.errores = logs.filter((l) => /TypeError|undefined is not|is not a function/.test(l)).slice(0, 4);
  const ok = r.handler_existe && r.nada_false && r.chat_true && r.chat_cerrado && r.overlay_primero && r.visor_cierra && r.ajustes_ruedita_vuelve_lista && r.ajustes_vuelve_perfil && r.ajustes_iconos_unicos && r.perfil_cierra && r.agregar_cierra && r.final_false && r.errores.length === 0;
  r.resultado = ok ? 'OK' : 'FAIL';
  console.log('BACKBTN ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_backbtn.txt'), logs.join('\n'));
  process.exit(0);
})().catch((e) => { console.error('FALLO:', e.stack); fs.writeFileSync(path.join(__dirname, 'last_logs_backbtn.txt'), logs.join('\n')); process.exit(1); });
