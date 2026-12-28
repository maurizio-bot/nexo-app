// F-237 · Las pantallas que solo se usan al tocar algo no se cargan al abrir la app (tope de módulos: abreligero.js L6) y, aun así, abren sin internet
// y al PRIMER toque. La app real (dist), tocando los botones de la persona; de la red no hay nada: solo se sirven los archivos de la APK.
//  A  ninguna de esas pantallas corre al abrir la app.     T_*  un solo toque la abre.     D  dos toques seguidos abren una, no dos.
//  F  si el trozo falla al leerse la primera vez, ese mismo toque lo vuelve a pedir y abre (aquí fallan TODOS una vez).
//  G  la barra de escribir de un grupo donde no se puede escribir se cierra sin haber abierto sus ajustes (se quedó en el arranque).
// Uso: node alprimertoque.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');
const dist = path.join(path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), 'dist');
const APARTE = ['about', 'adorno_ui', 'busca_medir', 'captura_larga', 'chat_info', 'estados_compose', 'evidencia_ui', 'gallery_review', 'group_panel', 'location_map', 'member_card', 'move_account', 'nexo_game', 'photo_edit', 'search_ui', 'welcome_guide'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('unhandledRejection', () => {});
const fallados = new Set(); let lento = 0;
class DL extends ResourceLoader {
  fetch(u) {
    const f = path.join(dist, decodeURIComponent(new URL(u).pathname)); if (!fs.existsSync(f)) return Promise.reject(new Error('no carga'));
    if (/\.chunk\.js$/.test(f) && arrancada && !fallados.has(f)) { fallados.add(f); return Promise.reject(new Error('falla la primera vez')); }
    const da = () => /[\\/]main\.[^\\/]*\.js$/.test(f) ? Buffer.from(fs.readFileSync(f, 'utf8').replace(/(var|const|let) __webpack_module_cache__ = \{\};/, (x) => x.replace('= {}', '= window.__mods = {}'))) : fs.readFileSync(f);
    return lento && /\.chunk\.js$/.test(f) ? sleep(lento).then(da) : Promise.resolve(da());
  }
}
let arrancada = false;
const NX = 'nxaaaa1111', NX2 = 'nxbbbb2222';
const LIBRETA = JSON.stringify({ contacts: [NX, NX2].map((n, i) => ({ nexoId: n, deviceUUID: n, name: ['Ana', 'Beto'][i], addedAt: 1 })), removed: [] });
(async () => {
  const r = { prueba: 'alprimertoque' }, fallos = [], errores = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : JSON.stringify(info)).slice(0, 300)); };
  const radio = new Radio(), nat = new NativePhone('A', 'CC:CC:CC:CC:CC:01', { readsContentFallback: true, noTor: true, ioDelay: 5, pace: [15, 15] }); radio.add(nat); nat.load(); nat.files.set('nexo_vault_contacts.json', LIBRETA);
  const vc = new VirtualConsole(); vc.on('log', (x) => { if (process.env.VER) console.log(String(x).slice(0, 200)); }); vc.on('jsdomError', (e) => { if (!/Not implemented|Could not load/.test(String(e.message))) errores.push(String(e.message).slice(0, 200)); });
  const w = new JSDOM(fs.readFileSync(path.join(dist, 'index.html'), 'utf8'), { url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(x) {
      x.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(x); x.HTMLElement.prototype.scrollTo = function () {}; x.HTMLElement.prototype.scrollIntoView = function () {}; x.NEXO_NET_RELAYS = []; x.confirm = () => true;
      x.localStorage.setItem('nexo_welcome_done', '1'); x.localStorage.setItem('nexo_display_name', 'Tester'); x.URL.createObjectURL = () => 'blob:x'; x.URL.revokeObjectURL = () => {};
      x.Capacitor = { Plugins: { NexoBLE: nat.plugin() } };
    } }).window;
  const d = w.document, q = (s) => d.querySelector(s), n = (s) => d.querySelectorAll(s).length;
  const toca = (s) => { const e = typeof s === 'string' ? q(s) : s; if (e) e.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); return !!e; };
  const hasta = async (f, s = 15) => { for (let i = 0; i < s * 20; i++) { try { if (f()) return true; } catch (e) {} await sleep(50); } return false; };
  const quita = (...s) => s.forEach((x) => d.querySelectorAll(x).forEach((e) => e.remove()));
  const corren = () => APARTE.filter((x) => Object.keys(w.__mods || {}).some((m) => m.endsWith('/ui/' + x + '.js')));
  await hasta(() => w.NEXO && w.NEXO.initialized && w.bleInterface && w.bleInterface.groups && n('#main-contacts-list .ble-contact-row') === 2, 60);
  await sleep(1500); // lo que el arranque deja para después también cuenta
  ok('A_no_cargan_al_abrir', corren().length === 0, corren()); arrancada = true;
  // abre(clave, un toque, qué tiene que verse, el módulo que lo pinta)
  const abre = async (k, tocar, ve, mod) => { const t = tocar(); const v = await hasta(() => n(ve) > 0); ok('T_' + k, t !== false && v && (!mod || corren().includes(mod)), [t, v, mod && corren().includes(mod)]); await sleep(60); };

  // Perfil y Ajustes
  ok('perfil', toca('#nexo-profile-btn') && await hasta(() => q('#nexo-gesture-zone')));
  ok('T_juego', await hasta(() => q('#nexo-gesture-zone').__nexoNWired === true) && corren().includes('nexo_game'), corren()); quita('#nexo-profile-sheet');
  w.__nexoOpenSettings(); await hasta(() => q('#nexo-settings-sheet'));
  ok('T_mas_sobre', await hasta(() => q('.nx-set-pane[data-sec="sec"] #nexo-about-card') && q('#nexo-about-thanks').onclick), !!q('#nexo-about-card'));
  await abre('agradecimientos', () => toca('#nexo-about-thanks'), '#nexo-thanks', 'about'); quita('#nexo-thanks');
  ok('T_medir', await hasta(() => q('.nx-set-pane #nexo-busca-medir') && q('#nexo-busca-medir').onclick), !!q('#nexo-busca-medir'));
  await abre('evidencia', () => toca('#nexo-evid-btn'), '#nexo-evid', 'evidencia_ui'); quita('#nexo-evid');
  await abre('guia', () => toca('#nexo-show-welcome'), '#nexo-welcome-overlay', 'welcome_guide'); quita('#nexo-welcome-overlay', '#nexo-settings-sheet');
  w.__nexoOpenSettings(); await hasta(() => q('#nexo-move-receive')); toca('#nexo-move-receive');
  ok('T_traer_cuenta', await hasta(() => q('#nexo-move-screen')) && corren().includes('move_account'), corren()); quita('#nexo-settings-sheet', '#nexo-move-screen');

  // Chat de dos
  await w.bleInterface.openChat(NX); await hasta(() => d.body.classList.contains('chat-view-active'));
  lento = 400; toca('#chat-contact-info'); toca('#chat-contact-info'); lento = 0;
  ok('D_dos_toques_una', await hasta(() => n('#nexo-chat-info') > 0) && (await sleep(500), n('#nexo-chat-info') === 1), n('#nexo-chat-info')); r.T_info = corren().includes('chat_info'); quita('#nexo-chat-info');
  await abre('foto', () => toca('#chat-contact-avatar'), '#nexo-photo-view', 'chat_info'); quita('#nexo-photo-view');
  toca('#chat-contact-info'); await hasta(() => q('#nexo-chat-info .chat-search'));
  await abre('buscar', () => toca('#nexo-chat-info .chat-search'), '#nexo-search-bar', 'search_ui');
  ok('buscar_atras', w.__nexoSearchOn() === true && (w.__nexoCloseSearch(), w.__nexoSearchOn() === false));
  toca('#attach-btn'); toca('[data-type="search"]'); await hasta(() => w.__nexoSearchOn());
  w.dispatchEvent(new w.CustomEvent('nexo:ble:closeChat', { detail: {} })); ok('buscar_se_cierra_con_el_chat', w.__nexoSearchOn() === false);
  await w.bleInterface.openChat(NX);
  // Un archivo elegido y su revisión
  w.NEXO_FILE_REVIEW = true; // el arnés la apaga para las demás
  const pide = d.createElement.bind(d); let elegido = null;
  d.createElement = function (t, ...a) { const e = pide(t, ...a); if (String(t).toLowerCase() === 'input') { const cl = e.click; e.click = function () { if (e.type !== 'file') return cl.call(e); elegido = e; }; } return e; };
  toca('#attach-btn'); toca('[data-type="file"]'); await hasta(() => elegido);
  if (elegido) { Object.defineProperty(elegido, 'files', { value: [new w.File(['hola'], 'hola.txt', { type: 'text/plain' })] }); await abre('revision', () => { elegido.dispatchEvent(new w.Event('change', { bubbles: true })); return true; }, '#nexo-gallery-review', 'gallery_review'); } else ok('T_revision', false, 'sin selector');
  d.createElement = pide; quita('#nexo-gallery-review');

  // Bloquear: la casilla está en la hoja desde el principio (no espera a nada)
  { const antes = corren().length; toca('#chat-contact-info'); await hasta(() => q('#nexo-chat-info .chat-block')); toca('#nexo-chat-info .chat-block'); ok('bloquear_con_casilla', await hasta(() => q('#nexo-block-menu #nx-evid-on')), antes); quita('#nexo-block-menu', '.nx-chat-sheet', '#nexo-chat-info'); }
  // Estados
  await abre('estado', () => { w.NEXO_composeStatus(); return true; }, '#estado-overlay', 'estados_compose'); quita('#estado-overlay');

  // Grupo
  const gs = w.bleInterface.groups, gid = await Promise.resolve(gs.create('Equipo', [NX, NX2])).then((g) => (g && g.id) || g);
  await w.bleInterface.openChat(gid); await sleep(200);
  await abre('grupo_info', () => toca('#chat-contact-info'), '#nexo-gset .gset-member', 'group_panel');
  await abre('miembro', () => toca('#nexo-gset .gset-member[data-nx="' + NX2 + '"] .gset-member-name'), '#nexo-member-card', 'member_card'); quita('.nx-panel');
  { const g = gs.get(gid); g.left = true; w.dispatchEvent(new w.CustomEvent('nexo:groups', { detail: { id: gid } })); ok('G_barra_cerrada', await hasta(() => q('#nx-gro-bar') && q('#message-input').disabled === true, 3)); g.left = false; w.dispatchEvent(new w.CustomEvent('nexo:groups', { detail: { id: gid } })); ok('G_barra_abierta', !q('#nx-gro-bar') && q('#message-input').disabled === false); }
  ok('F_fallaron_una_vez', fallados.size > 0, fallados.size); r.fallaron = fallados.size;
  ok('sin_errores', errores.length === 0, errores.slice(0, 3));
  r.resultado = fallos.length ? 'FALLA: ' + fallos.join(' | ') : 'OK';
  console.log('ALPRIMERTOQUE ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})();
