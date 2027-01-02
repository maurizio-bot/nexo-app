// F-132 (dueño 23-12): los permisos que hacen falta para recibir mensajes y llamadas se piden UNA sola vez, en fila y con su explicación
// corta: al instalar (tras la portada y el Bluetooth) y, a quien ya la tiene, una vez al abrir la versión nueva; solo lo que falte de verdad,
// mirado en el momento. No van como ajustes de Nexbeat. Sustituye a los avisos sueltos de antes (uno por arranque, el de la batería cada 7 días).
//   N  nuevo, le falta todo (F-269, dueño 29-12: «que no salgan todos de golpe»): la portada es una frase y «Empezar», con los términos y los 16 años como
//      recomendación; hasta la lista, UN solo permiso, el del Bluetooth, diciendo para qué. Los avisos salen con la primera solicitud o mensaje; segundo
//      plano, cuando ya hubo ida y vuelta; los de la llamada, tras la primera contestada. Nunca dentro de un chat, y cada uno una sola vez
//   P  se queda pensando ante el permiso del Bluetooth (dueño 2-01, Vivo): lo que dice para qué sigue detrás hasta que conteste; antes se quitaba solo a los 15 s
//   I  nuevo que invita: los avisos salen al compartir la invitación, antes de irse a la otra app (si no, la solicitud de su amigo llegaba sin avisar); contestado, se comparte
//   D  nuevo al que no le pasó nada: los avisos, al abrir la app por segunda vez, y nada más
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
    r.N_portada = /Términos de uso/.test(pt) && /Política de privacidad/.test(pt) && /recomendada: 16/.test(pt) && !/al menos 16|mayor de 16/.test(pt) && (($(N, 'nx-portada-ok') || {}).textContent === 'Empezar') && /con internet o sin internet/.test(pt);
    r.N_portada_sin_lista = !/Notificaciones|segundo plano|pantalla completa|sobre otras/.test(pt);
    r.N_nada_antes_de_la_portada = !$(N, 'nexo-permisos') && !nN.notifPermAsked && !nN.bleAsked;
    click(N, 'nx-portada-ok'); r.N_dice_para_que = await wait(() => /Dispositivos cercanos/.test(txtDe(N, 'nx-pide-bt')) && /Bluetooth/.test(txtDe(N, 'nx-pide-bt')), 2); await ready(N);
    nN.emit('onInviteLink', { id: 'nx12345678', code: 'ABCDEFGH', name: 'Ana', x: '', play: true });
    r.N_aceptado = !!N.win.localStorage.getItem('nexbeat_terminos');
    r.N_luego_la_invitacion = await wait(() => /Ana/.test(txtDe(N, 'nx-espera')), 12); r.N_sin_tapar = !$(N, 'nx-pide-bt');
    // hasta aquí, un solo permiso
    const abrio = () => (nN.alertOpened || []).slice(), ev = (n, d) => N.win.dispatchEvent(new N.win.CustomEvent(n, { detail: d })), chat = (si) => N.win.document.body.classList.toggle('chat-view-active', si);
    r.N_uno_solo = nN.bleAsked === 1 && !nN.notifPermAsked && !abrio().length && !$(N, 'nexo-permisos');
    click(N, 'nx-espera-no'); await sleep(300);
    // avisos: al salir la primera solicitud, con su explicación; nunca dentro de un chat
    chat(true); ev('nexo:ble:reqSent', { id: 'nx12345678' }); await sleep(4500); r.N_no_en_el_chat = !$(N, 'nexo-permisos'); chat(false);
    r.N_avisos = await wait(() => paso(N) === 'notifications', 15) && /avisarte/.test(txt(N)) && !/Permiso 1 de/.test(txt(N)) && !!$(N, 'nexo-perm-no') && !nN.notifPermAsked;
    click(N, 'nexo-perm-si'); await wait(() => !$(N, 'nexo-permisos'), 5); r.N_dialogo_avisos = nN.notifPermAsked || 0;
    // segundo plano: con ida y vuelta, no antes
    ev('nexo:ble:ackStatus', { msgId: 'msg1798000000000abcdefghi', status: 'sent' }); await sleep(4000); r.N_solo_ida_no = !$(N, 'nexo-permisos');
    ev('nexo:ble:messageReceived', { senderNexoId: 'nx12345678', content: 'hola' }); r.N_fondo = await wait(() => paso(N) === 'battery', 15); click(N, 'nexo-perm-no'); await sleep(300);
    // llamada: después de la primera que se contestó
    N.win.bleInterface.calls.lastEnded = { id: 'x', nx: 'nx12345678', at: Date.now(), active: false }; ev('nexo:call', { state: 'ended' }); await sleep(3500); r.N_sin_contestar_no = !$(N, 'nexo-permisos');
    N.win.bleInterface.calls.lastEnded.active = true; ev('nexo:call', { state: 'ended' }); r.N_llamada = await wait(() => paso(N) === 'fullScreen', 15); click(N, 'nexo-perm-si'); r.N_llamada2 = await wait(() => paso(N) === 'overlay', 15); click(N, 'nexo-perm-si'); await wait(() => !$(N, 'nexo-permisos'), 5);
    r.N_abre = abrio();
    ['nexo:ble:reqSent', 'nexo:ble:messageReceived', 'nexo:call'].forEach((x) => ev(x, { senderNexoId: 'nx12345678', content: 'otra' })); await sleep(4000); r.N_una_vez = !$(N, 'nexo-permisos');
    const caja = guarda(N); N.win.close();
    N = boot('N', nN, caja); await ready(N); await sleep(6500);
    r.N_no_se_repite = !$(N, 'nexo-permisos') && !otros(N).length; N.win.close();
  };

  const casoP = async () => {
    const nP = tel({ bleUngranted: true }), P = boot('P', nP, { nexo_display_name: 'Pia' }); await wait(() => $(P, 'nx-portada'), 10);
    const pl = P.win.Capacitor.Plugins.NexoBLE, da = pl.initializeBLE; let contesto = false; P.win.document.hasFocus = () => contesto;
    pl.initializeBLE = function (x) { return new Promise((si) => setTimeout(() => { contesto = true; si(da.call(pl, x)); }, 19000)); };
    click(P, 'nx-portada-ok'); await sleep(17500);
    r.P_sigue_para_que = !contesto && /Dispositivos cercanos/.test(txtDe(P, 'nx-pide-bt'));
    r.P_contesta_y_se_quita = await wait(() => contesto && !$(P, 'nx-pide-bt'), 5) && await ready(P) && await wait(() => $(P, 'nx-pri-link'), 10); P.win.close();
  };

  const casoI = async () => {
    const nI = tel({ alerts: NADA, bleUngranted: true }), I = boot('I', nI, { nexo_display_name: 'Iris' }); await wait(() => $(I, 'nx-portada'), 10); click(I, 'nx-portada-ok'); await ready(I);
    const pl = I.win.Capacitor.Plugins.NexoBLE; let salio = 0; pl.shareText = () => { salio++; return Promise.resolve({ via: 'menu' }); };
    await wait(() => $(I, 'nx-pri-link'), 10); click(I, 'nx-pri-link');
    r.I_avisos = await wait(() => paso(I) === 'notifications', 4) && /avisarte/.test(txt(I)); r.I_antes_de_compartir = salio === 0;
    click(I, 'nexo-perm-si'); r.I_comparte = await wait(() => salio === 1, 5); await wait(() => !$(I, 'nexo-permisos'), 5);
    click(I, 'nx-pri-link'); r.I_la_segunda_directo = await wait(() => salio === 2, 1.5) && !$(I, 'nexo-permisos'); I.win.close();
  };

  const casoD = async () => {
    // D: nuevo al que no le pasó nada: la segunda vez que abre, los avisos y nada más
    const nD = tel({ alerts: NADA, bleUngranted: true });
    let D = boot('D', nD); await wait(() => $(D, 'nx-portada'), 10); click(D, 'nx-portada-ok'); await ready(D); await sleep(6000);
    r.D_primera_nada = !$(D, 'nexo-permisos') && !nD.notifPermAsked; const caja = guarda(D); D.win.close();
    D = boot('D', nD, caja); await ready(D); r.D_segunda = await wait(() => paso(D) === 'notifications', 12); click(D, 'nexo-perm-no'); await sleep(4000);
    r.D_solo_avisos = !$(D, 'nexo-permisos') && !(nD.alertOpened || []).length;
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

  await Promise.all([casoN(), casoP(), casoI(), casoD(), casoV(), casoG(), casoC(), casoEL()]);
  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented/.test(l)).slice(0, 5);
  const ig = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const si = ['N_portada', 'N_portada_sin_lista', 'N_nada_antes_de_la_portada', 'N_dice_para_que', 'N_aceptado', 'N_luego_la_invitacion', 'N_sin_tapar', 'N_uno_solo', 'N_no_en_el_chat', 'N_avisos', 'N_solo_ida_no', 'N_fondo', 'N_sin_contestar_no', 'N_llamada', 'N_llamada2', 'N_una_vez', 'N_no_se_repite',
    'P_sigue_para_que', 'P_contesta_y_se_quita', 'I_avisos', 'I_antes_de_compartir', 'I_comparte', 'I_la_segunda_directo', 'D_primera_nada', 'D_segunda', 'D_solo_avisos', 'U_nada_mas'];
  r.fallan = si.filter((k) => r[k] !== true);
  const ok = !r.fallan.length && ig(r.N_abre, ['fullScreen', 'overlay']) && r.N_dialogo_avisos === 1 &&
    ig(r.V_orden, ['overlay', 'battery']) && ig(r.V_abre, ['overlay']) && r.V_no_se_repite && ig(r.Ajustes, ['serviceNotice']) && r.Ajustes_filas === 1 &&
    r.G_sin_pista_aun && r.G_pista && r.G_abre_ficha && r.G_sigue && r.C_sigue_por === 'overlay' && r.E_nada && r.L_espera_oculta && r.L_espera_llamada && r.L_sale && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('PERMISOSFILA ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_permisosfila.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); fs.writeFileSync(path.join(__dirname, 'last_logs_permisosfila.txt'), logs.join('\n')); process.exit(1); });
