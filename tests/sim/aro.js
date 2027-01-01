// F-3b (dueño 22-12): sin la franja de conectados; en la lista, la foto de cada contacto conectado lleva un ARO del color de su camino
// (Bluetooth, Wi-Fi con Wi-Fi Direct, internet). La app real (dist) en dos teléfonos, con radio y relés de prueba (sim_base.js):
//  R1  no hay franja (ni su hueco en la página). R2 internet: aro y etiqueta de internet; R3 un contacto sin conexión, aro gris sin camino en la etiqueta (dueño 23-12: todos llevan aro); R4 un grupo, sin aro.
//  R5  llega el Bluetooth teniendo internet: en ≤ 2 s el aro es el del camino por el que saldría un texto; R6 se va el Bluetooth: pasa a internet.
//  R7  solo Bluetooth: aro en ≤ 2 s, color y etiqueta. R8 un corte breve no lo quita (ni un instante). R9 Wi-Fi local y R10 Wi-Fi Direct: el de Wi-Fi.
//  R11 sin ningún camino, gris. R12 en todos esos cambios solo se tocó la fila de ese contacto y ninguna se volvió a crear.
//  R13 con 50 contactos, mirar el aro de todos no manda nada: ni un sobre ni una suscripción, ni una llamada al Bluetooth.
//  R14 los colores del dueño (23-12): Bluetooth azul, Wi-Fi e internet el mismo cian, sin conexión gris; brillo solo en azul y cian, y ninguno al sol; el de los caminos no es el del parpadeo de «contacto nuevo». R15 la etiqueta sale en el idioma del teléfono.
//  L1  «Llegó tarde» y «Editado» con el color de la hora del mensaje (sin transparencia aparte).
// Uso: node aro.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const S = require('./sim_base');
const buildDir = path.resolve(process.argv[2]);
const { sleep } = S;
(async () => {
  const r = { prueba: 'aro' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + String(info === undefined ? '' : typeof info === 'string' ? info : JSON.stringify(info)).slice(0, 300)); };
  const m = await S.mundo(buildDir), { A, B } = await m.pareja();
  const w = A.win, d = w.document, bi = A.bi, waitFor = m.waitFor;
  const list = () => d.getElementById('main-contacts-list');
  const nom = (row) => (row.querySelector('.ble-contact-name') || {}).textContent || '';
  const filas = () => Array.from(d.querySelectorAll('#main-contacts-list .ble-contact-row'));
  const fila = (n) => filas().find((x) => nom(x) === n);
  const av = (n) => { const f = fila(n); return f && f.querySelector('.ble-contact-avatar'); };
  const via = (n) => { const a = av(n); return (a && a.getAttribute('data-aro')) || ''; };
  const eti = (n) => { const a = av(n); return a ? (a.getAttribute('aria-label') || '') + ' | ' + (a.title || '') : ''; };
  const porTexto = () => ({ lan: 'wifi', ble: 'bluetooth', net: 'internet', gw: 'internet' })[bi._rutaElegir(B.id, 'text').e.orden[0]] || '';
  const bt = () => !!bi._bleReadyFor(B.id);
  const pk = async () => { const k = await w.crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']); return Buffer.from(await w.crypto.subtle.exportKey('raw', k.publicKey)).toString('base64'); };

  bi.addSharedContacts([{ nexoId: 'NXLEJOS001', name: 'Lejos', publicKey: await pk() }], null, { quiet: true });
  bi.groups.create('Paseo', [B.id]);
  await waitFor(() => fila('B') && fila('Lejos') && filas().some((x) => /Paseo/.test(nom(x))), 8000);
  ok('R1_sin_franja', !d.getElementById('main-contacts-online-strip') && !d.getElementById('ble-online-strip') && typeof bi.renderOnlineStrip === 'undefined');
  await waitFor(() => A.net.canReach(B.id), 20000);
  ok('R2_internet', (await waitFor(() => via('B') === 'internet', 4000)) !== null && /Internet/.test(eti('B')), via('B') + ' ' + eti('B'));
  ok('R3_sin_conexion_no', via('Lejos') === 'neutro' && !/Internet|Bluetooth|Wi-Fi/.test(eti('Lejos')), eti('Lejos'));
  const grupo = () => nom(filas().find((x) => /Paseo/.test(nom(x))));
  ok('R4_grupo_no', via(grupo()) === '' && !/Internet|Bluetooth|Wi-Fi/.test(eti(grupo())));

  // Desde aquí se apunta todo lo que cambia en la lista: qué filas se tocan y qué aros ha tenido B
  await sleep(1500);
  const otras = new Set(), hist = []; let nuevas = 0;
  const ob = new w.MutationObserver((ms) => ms.forEach((x) => {
    if (x.target === list()) { nuevas += Array.from(x.addedNodes).filter((n) => n.classList && n.classList.contains('ble-contact-row')).length; return; }
    const f = (x.target.nodeType === 1 ? x.target : x.target.parentElement); const row = f && f.closest('.ble-contact-row');
    if (row && nom(row) !== 'B') otras.add(nom(row));
    if (x.attributeName === 'data-aro') hist.push(x.target.getAttribute('data-aro') || '');
  }));
  ob.observe(list(), { childList: true, subtree: true, attributes: true, characterData: true });

  // R5: se acercan (Bluetooth) teniendo internet los dos
  m.radio.unblock(A.native, B.native);
  bi.connectToContact && bi.connectToContact(B.id);
  const listo = await waitFor(() => bt() && porTexto() === 'bluetooth', 60000);
  const s5 = await waitFor(() => via('B') === porTexto(), 2000);
  ok('R5_los_dos_el_de_mandar', listo !== null && s5 !== null && via('B') === 'bluetooth', { listo, s5, via: via('B'), texto: porTexto() });
  // R16 (F-268, dueño 29-12: «en la lista marca Bluetooth, entro al chat y dice internet»): con los dos caminos, la cabecera del chat dice lo mismo
  const cab = () => ((d.getElementById('chat-via-ico') || {}).dataset || {}).via || '';
  fila('B').querySelector('.ble-contact-name').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const s16 = await waitFor(() => cab() === via('B') && cab() === porTexto(), 4000), c16 = cab(), l16 = via('B'); d.getElementById('chat-back-btn').click(); await sleep(800);
  ok('R16_lista_y_chat_igual', s16 !== null && via('B') === porTexto(), { chat: c16, lista: l16, vuelta: via('B'), texto: porTexto() });
  ob.takeRecords(); otras.clear(); nuevas = 0; // abrir y cerrar un chat repinta la lista: no cuenta para R12
  // R6: se alejan: solo queda internet
  m.radio.block(A.native, B.native);
  ok('R6_queda_internet', (await waitFor(() => !bt() && via('B') === 'internet', 20000)) !== null && /Internet/.test(eti('B')), via('B'));

  // R11 (parte 1): sin internet ni Bluetooth, el aro queda en gris
  m.offline(A); m.offline(B);
  ok('R11_sin_camino_gris', (await waitFor(() => bi.viasOf(B.id).length === 0, 200000)) !== null && (await waitFor(() => via('B') === 'neutro', 12000)) !== null && !/Internet|Bluetooth|Wi-Fi/.test(eti('B')), via('B') + ' ' + eti('B') + ' ' + bi.viasOf(B.id));
  // R7: solo Bluetooth
  m.radio.unblock(A.native, B.native);
  const l7 = await waitFor(bt, 90000), s7 = await waitFor(() => via('B') === 'bluetooth', 2000);
  ok('R7_bluetooth', l7 !== null && s7 !== null && /Bluetooth/.test(eti('B')), { l7, s7, via: via('B'), e: eti('B') });
  // R8: corte breve: el enlace se cae y vuelve; el aro no se quita ni cambia mientras tanto
  await sleep(1000); hist.length = 0;
  const b0 = bi._bleReadyFor.bind(bi); bi._bleReadyFor = (x) => (String(x).toLowerCase() === B.id ? null : b0(x)); // el enlace deja de estar listo…
  const st0 = bi._getDeviceState.bind(bi); bi._getDeviceState = (x) => Object.assign({}, st0(x), { state: 'connecting' });
  w.dispatchEvent(new w.CustomEvent('nexo:ble:deviceDisconnected', { detail: { deviceId: B.native.address, deviceUUID: B.id } }));
  await sleep(2500); const sinCamino = bi.viasOf(B.id).length === 0, durante = via('B');
  bi._bleReadyFor = b0; bi._getDeviceState = st0; // …y vuelve a los 2,5 s
  w.dispatchEvent(new w.CustomEvent('nexo:ble:peerReady', { detail: { deviceId: B.native.address, nexoId: B.id } }));
  await sleep(8000);
  ok('R8_corte_breve_no_lo_quita', sinCamino && durante === 'bluetooth' && via('B') === 'bluetooth' && hist.length === 0, { sinCamino, durante, hist });
  // R10: un archivo va por Wi-Fi Direct (sin Wi-Fi común): el de Wi-Fi; al acabar, el de antes
  const wd = bi.wifiDirect, ec = wd.enCurso; wd.enCurso = (x) => String(x).toLowerCase() === B.id;
  w.dispatchEvent(new w.CustomEvent('nexo:wd:turno')); const s10 = await waitFor(() => via('B') === 'wifi', 2000);
  wd.enCurso = ec; w.dispatchEvent(new w.CustomEvent('nexo:wd:turno'));
  ok('R10_wifi_direct', s10 !== null && (await waitFor(() => via('B') === 'bluetooth', 12000)) !== null, { s10, via: via('B') });
  // R9: la misma Wi-Fi
  A.native.setWifi('casa'); B.native.setWifi('casa'); setTimeout(() => { A.native.emit('onLanNet', { wifi: true }); B.native.emit('onLanNet', { wifi: true }); }, 1500);
  const l9 = await waitFor(() => bi.linkOf(B.id) === 'wifi', 60000), s9 = await waitFor(() => via('B') === 'wifi', 2000);
  ok('R9_wifi', l9 !== null && s9 !== null && /Wi-Fi/.test(eti('B')), { l9, s9, via: via('B') });
  await sleep(300); ob.disconnect();
  ok('R12_solo_su_fila', otras.size === 0 && nuevas === 0, { otras: Array.from(otras), nuevas });

  // R13: 50 contactos
  const mas = []; for (let i = 0; i < 50; i++) mas.push({ nexoId: 'NXMUCH' + String(1000 + i), name: 'Muchos ' + i, publicKey: await pk() });
  bi.addSharedContacts(mas, null, { quiet: true }); await waitFor(() => filas().length >= 52, 8000); await sleep(1000);
  let ws = 0, nativo = 0; const real = w.WebSocket.prototype.send; w.WebSocket.prototype.send = function (x) { ws++; return real.call(this, x); };
  const pl = w.Capacitor.Plugins.NexoBLE, orig = {}; Object.keys(pl).forEach((k) => { if (typeof pl[k] === 'function') { orig[k] = pl[k]; pl[k] = function () { nativo++; return orig[k].apply(this, arguments); }; } });
  const mira = w.NEXO_aro && w.NEXO_aro.mira; let vistos = 0; const v0 = bi.viasOf; bi.viasOf = function (x) { vistos++; return v0.call(this, x); };
  if (mira) for (let i = 0; i < 20; i++) mira(); await null;
  const cuenta = { ws, nativo, vistos }; w.WebSocket.prototype.send = real; Object.assign(pl, orig); bi.viasOf = v0;
  ok('R13_cero_trafico', !!mira && cuenta.ws === 0 && cuenta.nativo === 0 && cuenta.vistos >= 50 * 20, cuenta);

  // R14, L1: los estilos de la build
  const css = Array.from(d.querySelectorAll('style')).map((s) => s.textContent).join('\n') + fs.readdirSync(path.join(buildDir, 'dist'), { recursive: true }).filter((f) => /\.css$/.test(f)).map((f) => fs.readFileSync(path.join(buildDir, 'dist', f), 'utf8')).join('\n');
  // el valor que le toca a cada aro según las reglas de verdad (la última que casa manda), de noche y «al sol»
  const est = d.createElement('style'); est.textContent = css; d.head.appendChild(est);
  const mide = (v) => { const e = av('B'), antes = e.getAttribute('data-aro'); e.setAttribute('data-aro', v); const c = w.getComputedStyle(e), o = { color: c.getPropertyValue('--aro').trim().toLowerCase(), sombra: c.boxShadow || '', brillo: c.getPropertyValue('--aro-brillo').trim().toLowerCase() }; e.setAttribute('data-aro', antes); return o; };
  const V = ['bluetooth', 'wifi', 'internet', 'neutro'], noche = V.map(mide); d.documentElement.classList.add('nx-sol'); const sol = V.map(mide); d.documentElement.classList.remove('nx-sol'); est.remove();
  const luz = (c) => { const f = [1, 3, 5].map((i) => parseInt(c.substr(i, 2), 16) / 255).map((x) => (x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4))); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const contraste = (c) => (luz('#e8e8e8') + 0.05) / (luz(c) + 0.05);
  ok('R14_colores', noche.map((x) => x.color).join() === '#0050ff,#00ffff,#00ffff,#6b7280', noche);
  ok('R14_brillo', noche.slice(0, 3).every((x) => x.brillo === '0 0 12px 5px ' + x.color + '99') && !/12px/.test(noche[3].brillo) && sol.every((x) => !/12px/.test(x.brillo)) && /box-shadow:[^;}]*var\(--aro\)[^;}]*var\(--aro-brillo/.test(css), { noche, sol });
  ok('R14_al_sol_se_lee', sol[1].color === sol[2].color && new Set(sol.map((x) => x.color)).size === 3 && sol.every((x, i) => /^#[0-9a-f]{6}$/.test(x.color) && luz(x.color) < luz(noche[i].color) && contraste(x.color) >= 3), sol);
  const SM = await require('./srcmod').importSrc('ui/i18n.js'), langs = SM.LANGS || [];
  const claves = langs.map((l) => (/aro_via:\s*"([^"]*)"/.exec(fs.readFileSync(path.join(__dirname, '../../src/ui/i18n', l + '_b.js'), 'utf8')) || [])[1]);
  ok('R15_18_idiomas', langs.length === 29 && claves.every((c) => c && c.indexOf('{via}') >= 0), claves);
  const reglas = css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) || [], deHora = reglas.filter((x) => /\.msg-time\b/.test(x.split('{')[0]) && /[^-]color\s*:/.test('{' + x.split('{')[1]));
  const CA = fs.readFileSync(path.join(__dirname, '../../src/ui/chat_actions.js'), 'utf8'), marcas = CA.slice(CA.indexOf('export function _lateMark'), CA.indexOf('export function _rerenderEdited'));
  ok('L1_marcas_como_la_hora', deHora.length > 3 && deHora.every((x) => /\.msg-late\b/.test(x) && /\.msg-edited\b/.test(x)) && !/opacity/.test(marcas), deHora.filter((x) => !/\.msg-late\b/.test(x)).join(' ').slice(0, 280));

  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('ARO ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_aro.txt'), m.logs.join('\n'));
  await m.fin(); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('ARO ' + JSON.stringify({ prueba: 'aro', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 600) })); process.exit(1); });
