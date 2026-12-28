// F-255 (dueño 28-12: «poder achicar la imagen… si yo quiero hacer otras cosas con el teléfono mientras estoy en la videollamada»): la videollamada por
// puro Bluetooth se achica como cualquiera. Llamada de verdad en Chromium (cámara y micrófono de prueba), sin Wi-Fi ni internet:
//  a  «atrás» → barra arriba y la app debajo; la llamada y la imagen siguen; al volver, los dos círculos y el marco
//  b  salir de la app → ventanita del sistema con solo la imagen del otro (sin círculos, marco, botones ni mi imagen); al volver, la mini flotante de
//     siempre, y al tocarla los dos círculos y el marco
//  c  en la ventanita y minimizada, pasar de Bluetooth a Wi-Fi Direct y de vuelta: la misma llamada, abierta y con imagen que sigue llegando; el aviso de
//     Wi-Fi apagado no se ve en la ventanita. Por Direct, la pantalla es la de una videollamada normal
//  d  (Mau 28-12) por puro Bluetooth, solo Girar, Cámara, Silenciar, Altavoz y Colgar; por Direct vuelven «Pantalla» y «Agregar»; compartiendo pantalla,
//     «Detener» sigue; un vaivén corto no mueve los botones, y si el cambio llega con el dedo puesto, el toque vale
// Uso: node videobtpeque.js <dir_build>   (SALIDA_FOTO=<carpeta>: capturas)
'use strict';
const path = require('path');
const { callHarness, click, waitFor, media1, pipLook, barLook, sleep } = require('./callharness');
const buildDir = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'));

// Los dos círculos y el marco: cuántas imágenes se ven redondas, y si se ve el marco
const aro = (p) => p.evaluate(() => {
  const vis = (e) => !!e && e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getBoundingClientRect().width > 1;
  const red = Array.from(document.querySelectorAll('#nexo-call-screen .call-remote-video, #nexo-call-screen .call-local-video')).filter((e) => vis(e) && getComputedStyle(e).borderRadius === '50%' && Math.abs(e.offsetWidth - e.offsetHeight) < 2);
  const m = document.querySelector('#nexo-call-screen .nc-btaro');
  return { circulos: red.length, marco: vis(m), aviso: vis(document.getElementById('nx-wifi-llamada')) };
});
// Los botones a la vista, en orden (con la barra oculta por los 5 s, los que saldrían)
const botones = (p) => p.evaluate(() => Array.from(document.querySelectorAll('#nexo-call-screen .call-buttons .nc-btn')).filter((b) => getComputedStyle(b).display !== 'none').map((b) => b.className.match(/call-(\w+)/)[1]).join(' '));
const POCOS = 'flip camera mute speaker hangup', TODOS = 'flip screen camera mute speaker add hangup';
const camino = (p) => p.evaluate(() => { const c = window.bleInterface.calls.call; return c ? c.id + ' ' + c.state + ' ' + c.camino : 'sin llamada'; });

(async () => {
  const r = { prueba: 'videobtpeque' }, mal = [], chk = (k, v) => { if (!v) mal.push(k); };
  const n = { pace: [15, 15], wifi: null, wifiDirect: true };
  const H = await callHarness({ buildDir, names: ['A', 'B'], shots: process.env.SALIDA_FOTO || '', nativo: { A: Object.assign({}, n), B: Object.assign({}, n, { wifiOff: true }) }, sinReles: true }), { P, nat } = H;
  const foto = async (x) => { if (process.env.SALIDA_FOTO) await P.A.screenshot({ path: path.join(process.env.SALIDA_FOTO, x + '.png') }); };
  const llega = async (k, x) => { const g = (await media1(P[x || 'A'])).video_recibido, s = await waitFor(async () => (await media1(P[x || 'A'])).video_recibido > g + 8, 9000); chk(k, s !== null); };
  const wifiB = (on) => { nat.B.opts.wifiOff = !on; nat.B.emit('onWifiStateChanged', { wifiOn: on }); };
  const por = (que, ms) => waitFor(async () => (await camino(P.A)).endsWith(' active ' + que) && (await camino(P.B)).endsWith(' active ' + que), ms);
  const ventanita = async (on) => { nat.A.pipNow = on; await P.A.setViewportSize(on ? { width: 132, height: 236 } : { width: 384, height: 830 }); await P.A.evaluate((v) => window.__nexoPipChanged(v), on); await sleep(900); };
  try {
    chk('empareja', await H.pair('A', 'B'));
    if (process.env.SALIDA_FOTO) await P.B.evaluate(() => { const l = window.vaultLoadContacts(); l.forEach((c) => { c.name = 'Daniel'; }); window.vaultSaveContacts(l); }); // para la captura
    await waitFor(() => P.A.evaluate((nx) => window.bleInterface.calls.canCall(nx) && window.bleInterface.caminos.enlace.directos.has(nx), H.id.B), 30000);
    chk('conecta', (await H.call('A', 'B', { voice: false })) !== null); const id = (await camino(P.A)).split(' ')[0];
    const redondo = async (k) => { const s = await waitFor(async () => { const q = await aro(P.A); return q.circulos === 2 && q.marco; }, 12000); chk(k + ' ' + JSON.stringify(await aro(P.A)), s !== null); };
    await redondo('circulos'); await llega('imagen');
    const quedan = async (k, x, cual, ms) => { const s = await waitFor(async () => (await botones(P[x])) === cual, ms); chk(k + ' ' + await botones(P[x]), s !== null); };
    await quedan('d_pocos_A', 'A', POCOS, 3000); await quedan('d_pocos_B', 'B', POCOS, 3000);
    // compartiendo pantalla: «Detener» sigue ahí hasta parar
    const scr = (on) => P.A.evaluate((v) => { const c = window.bleInterface.calls; c.call.screen = v; window.dispatchEvent(new CustomEvent('nexo:call', { detail: c.state() })); }, on);
    await scr(true); await quedan('d_detener', 'A', 'flip screen camera mute speaker hangup', 1000); await scr(false); await quedan('d_detenida', 'A', POCOS, 1000);
    // B tiene el Wi-Fi apagado: el aviso sale en su pantalla y no tapa ningún círculo
    const libre = () => P.B.evaluate(() => { const c = document.getElementById('nx-wifi-llamada'); if (!c) return null; document.getElementById('nexo-call-screen').classList.remove('nc-hide');
      const b = c.getBoundingClientRect(), v = Array.from(document.querySelectorAll('#nexo-call-screen .call-remote-video, #nexo-call-screen .call-local-video')).map((e) => e.getBoundingClientRect()); return { aviso: Math.round(b.top), circulos: v.map((x) => [Math.round(x.top), Math.round(x.bottom), Math.round(x.width)]), bien: v.length === 2 && v.every((x) => x.bottom <= b.top && x.top >= 50 && x.width > 90 && Math.abs(x.width - x.height) < 2) }; });
    chk('aviso_sin_tapar ' + JSON.stringify(await libre()), (await waitFor(async () => (await libre() || {}).bien, 9000)) !== null);
    if (process.env.SALIDA_FOTO) { await sleep(6500); await P.B.evaluate(() => Array.from(document.querySelectorAll('body > *')).filter((e) => /Dos dedos acercan/.test(e.textContent) && e.id !== 'app' && e.id !== 'nexo-call-screen').forEach((e) => e.remove())); await libre(); await sleep(400); await P.B.screenshot({ path: path.join(process.env.SALIDA_FOTO, '0_aviso.png') }); } // sin el consejo de la primera llamada
    await P.B.setViewportSize({ width: 360, height: 640 }); await sleep(400); chk('aviso_sin_tapar_chica ' + JSON.stringify(await libre()), (await waitFor(async () => (await libre() || {}).bien, 4000)) !== null); await P.B.setViewportSize({ width: 384, height: 830 });
    chk('por_bluetooth', await por('ble', 3000) !== null); await foto('1_circulos');
    // a
    await P.A.evaluate(() => window.__nexoHandleBack()); await sleep(800);
    let b = await barLook(P.A); chk('a_barra ' + JSON.stringify(b), b.barra && b.arriba && b.app_debajo && !b.pantalla_llamada); await llega('a_sigue'); await llega('a_sigue_B', 'B'); await foto('2_barra');
    await click(P.A, '#nexo-call-bar .ncb-name'); await redondo('a_vuelve');
    // b
    const solo = async (k) => { const v = await pipLook(P.A), q = await aro(P.A), c = v.su_imagen[0] || [];
      chk(k + ' ' + JSON.stringify([v, q]), v.botones === 0 && v.textos === 0 && v.mi_imagen === 0 && v.su_imagen.length === 1 && c[2] >= v.W - 2 && c[3] >= v.H - 2 && q.circulos === 0 && !q.marco && !q.aviso); };
    await ventanita(true); await solo('b_ventanita'); await llega('b_sigue'); await foto('3_ventanita');
    // c: en la ventanita sube a Direct y baja
    wifiB(true); chk('c_sube', (await por('lan', 25000)) !== null); await llega('c_imagen_direct'); await llega('c_imagen_direct_B', 'B'); await solo('c_ventanita_direct');
    await foto('4_ventanita_direct');
    nat.A.awCorta(); wifiB(false); chk('c_baja', (await por('ble', 12000)) !== null); await llega('c_imagen_bt'); await solo('c_ventanita_bt');
    await ventanita(false); const q = await aro(P.A); chk('b_mini ' + JSON.stringify(q), q.circulos === 0 && !q.marco && await P.A.evaluate(() => document.getElementById('nexo-call-screen').classList.contains('nc-appmini')));
    await foto('5_mini'); await click(P.A, '#nexo-call-screen'); await redondo('b_vuelve');
    // c: minimizada
    await P.A.evaluate(() => window.__nexoHandleBack()); await sleep(600);
    wifiB(true); chk('c2_sube', (await por('lan', 40000)) !== null); await llega('c2_imagen_direct'); b = await barLook(P.A); chk('c2_barra', b.barra && !b.pantalla_llamada);
    await click(P.A, '#nexo-call-bar .ncb-name'); let d, pd; // los círculos se quitan a los 3 s de la última imagen por Bluetooth
    const normal = await waitFor(async () => { d = await aro(P.A); pd = await pipLook(P.A); const g = pd.su_imagen[0] || []; return d.circulos === 0 && !d.marco && g[2] >= pd.W - 2 && g[3] >= pd.H - 2; }, 8000);
    chk('c2_normal ' + JSON.stringify([d, pd]), normal !== null);
    await quedan('d_todos', 'A', TODOS, 8000); await foto('6_direct');
    // un vaivén de menos de un segundo a Bluetooth (los círculos entran y salen) no mueve los botones
    const vaiven = await P.A.evaluate(async () => { const c = window.bleInterface.calls, ver = () => Array.from(document.querySelectorAll('#nexo-call-screen .call-buttons .nc-btn')).filter((b) => getComputedStyle(b).display !== 'none').length;
      const pinta = () => window.dispatchEvent(new CustomEvent('nexo:call', { detail: c.state() })), vistos = new Set(); let circ = false; const T = Date.now(); c.btVista = () => true; pinta();
      while (Date.now() - T < 2600) { if (Date.now() - T > 800 && c.btVista !== Object.getPrototypeOf(c).btVista) { delete c.btVista; pinta(); } circ = circ || document.getElementById('nexo-call-screen').classList.contains('nc-bt'); vistos.add(ver()); await new Promise((r) => setTimeout(r, 30)); }
      return { circ, vistos: Array.from(vistos) }; });
    chk('d_vaiven ' + JSON.stringify(vaiven), vaiven.circ && vaiven.vistos.length === 1 && vaiven.vistos[0] === 7);
    // con el dedo en el borde de «Agregar», que al quitarse dejaría ahí «Colgar»: los botones esperan a que lo levante
    const p0 = await P.A.evaluate(() => { const e = document.getElementById('nexo-call-screen'), c = window.bleInterface.calls; e.classList.remove('nc-hide'); e.querySelector('.nc-bottom').style.transition = 'none';
      window.__tocado = ''; window.addEventListener('click', (x) => { const n = x.target.closest('.nc-btn'); window.__tocado = n ? n.className : 'nada'; x.stopImmediatePropagation(); }, { capture: true, once: true });
      const b = e.querySelector('.call-add').getBoundingClientRect(); c.btVista = () => true; return { x: b.right - 3, y: b.top + b.height / 3 }; });
    await P.A.mouse.move(p0.x, p0.y); await P.A.mouse.down(); await sleep(4500); const conDedo = await botones(P.A); await P.A.mouse.up();
    chk('d_dedo ' + conDedo + ' · ' + await P.A.evaluate(() => window.__tocado), conDedo === TODOS && /call-add/.test(await P.A.evaluate(() => window.__tocado)));
    await quedan('d_tras_dedo', 'A', POCOS, 4000); await P.A.evaluate(() => { delete window.bleInterface.calls.btVista; }); await quedan('d_vuelven', 'A', TODOS, 8000);
    chk('misma_llamada', (await camino(P.A)).split(' ')[0] === id && (await camino(P.B)).split(' ')[0] === id);
    await H.hangAll();
  } catch (e) { mal.push(String(e && e.stack).slice(0, 400)); }
  H.logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3).forEach((l) => mal.push(l));
  if (mal.length) console.log(H.logs.filter((l) => /AWARE|\[CALL\]|Miniatura/.test(l)).slice(-30).join('\n'));
  r.fallos = mal; r.resultado = mal.length ? 'FALLO' : 'OK'; mal.forEach((m) => console.log('MAL ' + m.slice(0, 500)));
  console.log('VIDEOBTPEQUE ' + JSON.stringify(r)); await H.close(); process.exit(mal.length ? 1 : 0);
})();
