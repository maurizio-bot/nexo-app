// F-132 (dueño 23-12): los permisos que hacen falta para recibir mensajes y llamadas se piden UNA sola vez, en fila y con su explicación
// corta: al instalar (tras la portada y el Bluetooth) y, a quien ya la tiene, una vez al abrir la versión nueva; solo lo que falte de verdad,
// mirado en el momento. No van como ajustes de Nexbeat. Sustituye a los avisos sueltos de antes (uno por arranque, el de la batería cada 7 días).
//   N  nuevo, le falta todo (Samsung; dueño 27-12, PANTALLA ÚNICA): la portada trae los términos, la política, los 16 años como recomendación y
//      TODO lo que Android va a preguntar; con «Aceptar y continuar» sale lo de Android seguido, sin otra pantalla que contestar; ni «Ana te está
//      esperando» ni el diagnóstico encima; al volver a abrir, nada
//   D  nuevo que en Android dice que no a la batería (el diálogo no avisa) y deja «sobre otras apps» en gris: no se queda parado, y ve cómo quitar el gris
//   U  cámara, micrófono y ubicación no se piden al arrancar
//   V  ya instalada, con las marcas de antes (batería pospuesta 3 veces, pantalla completa ya pedida): solo los dos que faltan; «Ahora no» en
//      uno; al volver a abrir no se repite aunque siga faltando, y no queda ningún otro aviso
//   G  el ajuste sale en gris (ajustes restringidos): se queda, dice cómo y ofrece la ficha de la app; «Ahora no» sigue
//   C  se cierra a medias: al abrir, sigue por donde iba
//   E  todo concedido: nada
//   L  suena una llamada o la app no está a la vista: espera
//   Ajustes: sin filas de avisos, pantalla completa ni segundo plano
// Uso: node permisosfila.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived', 'onInviteLink'], closeOnNoService: true, pace: [15, 15], ioDelay: 25, asymmetric: true, noTor: true };
const NADA = { notifications: false, fullScreen: false, overlay: false, battery: false };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('x')); } }
const logs = [], vis = {}, pidioMic = {};
function boot(name, native, seed) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
      win.navigator.mediaDevices = { getUserMedia: () => { pidioMic[name] = true; return Promise.reject(new Error('sin micrófono en el simulador')); } };
      Object.defineProperty(win.document, 'visibilityState', { configurable: true, get: () => vis[name] || 'visible' });
      Object.keys(seed || {}).forEach((k) => win.localStorage.setItem(k, seed[k]));
    },
  });
  return { name, native, win: dom.window };
}
const click = (p, id) => { const el = $(p, id); if (el) el.dispatchEvent(new p.win.MouseEvent('click', { bubbles: true })); return !!el; };
const $ = (p, id) => p.win.document.getElementById(id);
const wait = async (c, s) => { for (let i = 0; i < s * 10; i++) { if (await c()) return true; await sleep(100); } return false; };
const ready = (p) => wait(() => p.win.NEXO && p.win.NEXO.initialized && p.win.bleInterface && p.win.bleInterface.localNexoId, 25);
const txtDe = (p, id) => ($(p, id) || {}).textContent || '';
const paso = (p) => { const o = $(p, 'nexo-permisos'); return o ? o.getAttribute('data-paso') : ''; };
const txt = (p) => ($(p, 'nexo-permisos') || {}).textContent || '';
const vuelve = (p) => p.win.document.dispatchEvent(new p.win.Event('visibilitychange'));
const otros = (p) => ['nexo-bat-overlay', 'nexo-notif-banner', 'nx-pri-ask'].filter((id) => $(p, id));
const guarda = (p) => { const o = {}; for (let i = 0; i < p.win.localStorage.length; i++) { const k = p.win.localStorage.key(i); o[k] = p.win.localStorage.getItem(k); } return o; };
// Contesta cada paso como diga `como` y apunta por dónde pasa
async function recorre(p, como) {
  const vistos = [];
  for (let i = 0; i < 8; i++) {
    if (!(await wait(() => paso(p) && vistos.indexOf(paso(p)) < 0, vistos.length ? 4 : 15))) break;
    const k = paso(p); vistos.push(k);
    if (como[k] === 'no') { click(p, 'nexo-perm-no'); continue; }
    click(p, 'nexo-perm-si');
    if (k === 'vendor') { await sleep(300); click(p, 'nexo-perm-no'); } // Android no deja comprobarlo: «Listo»
  }
  await wait(() => !$(p, 'nexo-permisos'), 5);
  return vistos;
}
const VISTA = { nexo_welcome_done: '1', nexo_display_name: 'Tester' };

(async () => {
  const r = { prueba: 'permisosfila' };
  let n = 0; // cada teléfono, en su propia radio: los casos corren a la vez
  const tel = (o) => { const radio = new Radio(), x = new NativePhone('T' + (++n), 'AA:AA:AA:AA:AA:' + String(n).padStart(2, '0'), Object.assign({}, base, o)); radio.add(x); x.load(); return x; };

  const casoN = async () => {
    // N: nuevo
    const nN = tel({ alerts: NADA, vendor: 'samsung', bleUngranted: true });
    let N = boot('N', nN);
    await wait(() => $(N, 'nx-portada'), 10);
    const pt = txtDe(N, 'nx-portada');
    r.N_portada = /Términos de uso/.test(pt) && /Política de privacidad/.test(pt) && /recomendada: 16/.test(pt) && !/al menos 16|mayor de 16/.test(pt) && (($(N, 'nx-portada-ok') || {}).textContent === 'Aceptar y continuar');
    r.N_portada_dice_todo = await wait(() => ['Dispositivos cercanos', 'Notificaciones', 'pantalla completa', 'sobre otras aplicaciones', 'segundo plano'].every((x) => txtDe(N, 'nx-portada').includes(x)) && /cámara.*micrófono.*cuando/.test(txtDe(N, 'nx-portada')), 3);
    r.N_nada_antes_de_la_portada = !$(N, 'nexo-permisos') && !nN.notifPermAsked;
    click(N, 'nx-portada-ok'); await ready(N);
    nN.emit('onInviteLink', { id: 'nx12345678', code: 'ABCDEFGH', name: 'Ana', x: '', play: true });
    r.N_aceptado = !!N.win.localStorage.getItem('nexbeat_terminos');
    let boton = false, encima = false; const visto = []; // sin tocar nada más: todo seguido
    await wait(() => { const o = $(N, 'nexo-permisos'), k = paso(N); if (k && visto.indexOf(k) < 0) visto.push(k); if (o && o.querySelector('button')) boton = true; if (o && ($(N, 'nx-espera') || $(N, 'nexo-diag-ask'))) encima = true; return visto.length && !o; }, 25);
    r.N_orden = visto; r.N_sin_otra_pantalla = !boton; r.N_nada_encima = !encima;
    r.N_abre = (nN.alertOpened || []).slice(); r.N_dialogo_avisos = nN.notifPermAsked || 0;
    r.N_luego_la_invitacion = await wait(() => /Ana/.test(($(N, 'nx-espera') || {}).textContent || ''), 10);
    const caja = guarda(N); N.win.close();
    N = boot('N', nN, caja); await ready(N); await sleep(6500);
    r.N_no_se_repite = !$(N, 'nexo-permisos') && !otros(N).length; N.win.close();
  };

  const casoD = async () => {
    const nD = tel({ alerts: { overlay: false, battery: false }, alertSticky: ['overlay', 'battery'], bleUngranted: true });
    const D = boot('D', nD); await wait(() => $(D, 'nx-portada'), 10); click(D, 'nx-portada-ok'); await ready(D);
    await wait(() => paso(D) === 'overlay', 10); await sleep(400); vuelve(D);
    r.D_gris = await wait(() => $(D, 'nexo-perm-ficha') && /restringidos/.test(txt(D)), 5); click(D, 'nexo-perm-no');
    r.D_no_se_para = await wait(() => paso(D) === 'battery', 3) && await wait(() => !$(D, 'nexo-permisos'), 12);
    r.U_nada_mas = !['CAMERA', 'camera', 'location', 'microphone'].some((x) => (nD.alertOpened || []).includes(x)) && !pidioMic.D; D.win.close();
  };

  const casoV = async () => {
    // V: ya instalada
    const nV = tel({ alerts: { fullScreen: true, notifications: true, overlay: false, battery: false }, vendor: 'google' });
    let V = boot('V', nV, Object.assign({ nexo_bat_prompt_skips: '3', nexo_bat_prompt_skip_at: String(Date.now()), nexo_fs_asked: '1' }, VISTA)); await ready(V);
    r.V_orden = await recorre(V, { battery: 'no' });
    r.V_abre = (nV.alertOpened || []).slice();
    const caja = guarda(V); caja.nexo_bat_prompt_skip_at = '1'; V.win.close();
    V = boot('V', nV, caja); await ready(V); await sleep(6500);
    r.V_no_se_repite = !$(V, 'nexo-permisos') && !otros(V).length;
    V.win.dispatchEvent(new V.win.CustomEvent('nexo:ui:profile')); await sleep(300); click(V, 'nexo-open-settings');
    await wait(() => V.win.document.querySelector('#nexo-alert-rows .nx-alert-row'), 5);
    r.Ajustes = Array.from(V.win.document.querySelectorAll('#nexo-alert-rows button')).map((b) => b.dataset.what); // solo lo que Android no deja comprobar u ocultar
    r.Ajustes_filas = V.win.document.querySelectorAll('#nexo-alert-rows .nx-alert-row').length; V.win.close();
  };

  const casoG = async () => {
    // G: en gris
    const nG = tel({ alerts: { overlay: false }, alertSticky: ['overlay'] });
    const G = boot('G', nG, VISTA); await ready(G); await wait(() => paso(G) === 'overlay', 10);
    r.G_sin_pista_aun = !$(G, 'nexo-perm-ficha'); click(G, 'nexo-perm-si'); await sleep(300); vuelve(G);
    r.G_pista = await wait(() => $(G, 'nexo-perm-ficha') && /restringidos/.test(txt(G)), 5) && paso(G) === 'overlay';
    click(G, 'nexo-perm-ficha'); r.G_abre_ficha = (nG.alertOpened || []).indexOf('app') >= 0;
    click(G, 'nexo-perm-no'); r.G_sigue = await wait(() => !$(G, 'nexo-permisos'), 3); G.win.close();
  };

  const casoC = async () => {
    // C: a medias
    const nC = tel({ alerts: { fullScreen: false, overlay: false } });
    let C = boot('C', nC, VISTA); await ready(C); await wait(() => paso(C) === 'fullScreen', 10);
    click(C, 'nexo-perm-no'); await wait(() => paso(C) === 'overlay', 3); const caja = guarda(C); C.win.close();
    C = boot('C', nC, caja); await ready(C); await wait(() => paso(C), 10); r.C_sigue_por = paso(C); C.win.close();
  };

  const casoEL = async () => {
    // E: todo concedido · L: no a la vista
    const E = boot('E', tel({}), VISTA); vis.L = 'hidden';
    const L = boot('L', tel({ alerts: { battery: false } }), VISTA); await Promise.all([ready(E), ready(L)]); await sleep(6500);
    r.E_nada = !$(E, 'nexo-permisos') && !E.native.notifPermAsked; r.L_espera_oculta = !$(L, 'nexo-permisos');
    const bi = L.win.bleInterface; bi.calls.call = { state: 'ringing', peer: 'nx00000001', from: 'nx00000001' };
    vis.L = 'visible'; vuelve(L); await sleep(2500); r.L_espera_llamada = !$(L, 'nexo-permisos');
    bi.calls.call = null; r.L_sale = await wait(() => paso(L) === 'battery', 5);
  };

  await Promise.all([casoN(), casoD(), casoV(), casoG(), casoC(), casoEL()]);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ig = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const ok = r.N_portada && r.N_portada_dice_todo && r.N_nada_antes_de_la_portada && r.N_aceptado && r.N_sin_otra_pantalla && r.N_nada_encima && r.D_gris && r.D_no_se_para && r.U_nada_mas && ig(r.N_orden.filter((k) => k !== 'notifications'), ['fullScreen', 'overlay', 'battery']) &&
    ig(r.N_abre, ['fullScreen', 'overlay', 'battery']) && r.N_dialogo_avisos === 1 && r.N_luego_la_invitacion && r.N_no_se_repite &&
    ig(r.V_orden, ['overlay', 'battery']) && ig(r.V_abre, ['overlay']) && r.V_no_se_repite && ig(r.Ajustes, ['serviceNotice']) && r.Ajustes_filas === 1 &&
    r.G_sin_pista_aun && r.G_pista && r.G_abre_ficha && r.G_sigue && r.C_sigue_por === 'overlay' && r.E_nada && r.L_espera_oculta && r.L_espera_llamada && r.L_sale && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PERMISOSFILA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_permisosfila.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_permisosfila.txt'), logs.join('\n')); process.exit(1); });
