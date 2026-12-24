// F-140 (dueño 24-12: «que nos diga el otro teléfono tiene Wi-Fi apagado, pídele que lo prenda»). Chromium, dos teléfonos por Bluetooth.
//  T1  Wi-Fi apagado aquí, abrir el chat y mandar un texto: no sale nada; «Adjuntar» → tarjeta con «Encender»;
//  T2  archivo con mi Wi-Fi apagado: la tarjeta sigue; «Encender» abre el panel de Wi-Fi; al encenderse se quita sola, y el archivo que iba
//      por Bluetooth pasa al camino rápido y llega UNA vez;
//  T3  archivo con el Wi-Fi del otro apagado: lo dice con su nombre; «Pedirle que lo encienda» → al otro le sale su tarjeta con «Encender» (y
//      fuera de ese chat también), aquí dice que ya se le pidió; al encenderlo se quitan las dos;
//  T4  con la app del otro fuera de la pantalla, además el aviso del teléfono; y pedírselo otra vez enseguida no le enseña nada nuevo;
//  T5  un bloqueado no puede pedir nada;  T6  a una versión anterior no se le ofrece pedírselo;
//  T7  el otro no contesta la oferta: lo dice, con «Reintentar», que manda por el camino rápido;
//  T8  «apagado» y «encendido» atrasados en el mismo instante (al volver a la app): ni se avisa a los de cerca ni sale tarjeta.
//  T9  con los dos apagados no se intenta; cerrar la tarjeta no impide pasar al camino rápido;
//  T10 dado el permiso en Ajustes, al volver se quita.
// Capturas en WT_SHOTS (carpeta) si se da. Uso: node wifitarjeta.js <dir_build>
'use strict';
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist');
const SHOTS = process.env.WT_SHOTS || '';
if (SHOTS) require('fs').mkdirSync(SHOTS, { recursive: true });
const aire = []; let sorda = false;
const orig = NativePhone.prototype._processReceivedChunk;
NativePhone.prototype._processReceivedChunk = function (from, chunk, source) { if (sorda && this.name === 'B' && /"type":"wq"/.test(String(chunk))) return; aire.push([this.name, String(chunk)]); return orig.call(this, from, chunk, source); };
(async () => {
  const r = { prueba: 'wifitarjeta', build: path.basename(process.argv[2]) };
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const opts = { wifiDirect: true, readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noL2: true, noTor: true };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', Object.assign({}, opts)), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', Object.assign({}, opts));
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const logs = [];
  const A = (await bootPhone(browser, 'A', nA, dist, { phone: true, logs, seedName: 'Luis', lang: 'es' })).page;
  const B = (await bootPhone(browser, 'B', nB, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' })).page;
  const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0 + 1; await sleep(100); } return null; };
  await A.evaluate(() => window.bleInterface.togglePanel());
  for (let i = 0; i < 150; i++) {
    await sleep(150);
    if (await A.evaluate(() => { const b = document.querySelector('#ble-new-device button'); if (b) b.click(); return !!b; })) break;
    await A.evaluate(() => { const b = document.getElementById('ble-scan-btn'); if (b && !window.bleInterface.isScanning) b.click(); });
  }
  await sleep(2000);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  const abre = async (p) => { await p.evaluate(() => { const x = document.querySelector('#main-contacts-list .ble-contact-row'); if (x) x.click(); }); await sleep(700); };
  const texto = async (p, s) => { await p.evaluate((s) => { const i = document.getElementById('message-input'); i.value = s; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, s); await sleep(1800); };
  const tarjeta = (p) => p.evaluate(() => { const c = document.getElementById('nx-wifi-card'); if (!c) return null; const b = c.querySelector('.si'), q = c.getBoundingClientRect(); return { m: c.dataset.m, t: c.querySelector('.tt').textContent, s: c.querySelector('.ts').textContent, b: b ? b.textContent : '', flota: c.classList.contains('flota'), cabe: q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && q.height > 40 && (!b || (() => { const k = b.getBoundingClientRect(), e = document.elementFromPoint(k.left + k.width / 2, k.top + k.height / 2); return e === b; })()) && (() => { const m = Array.from(document.querySelectorAll('#messages-container .message')).pop(); return c.classList.contains('flota') || !m || m.getBoundingClientRect().bottom <= q.top; })() }; });
  const es = async (p, m) => { const c = await tarjeta(p); return c ? c.m === m : m === null; };
  const toca = (p) => p.evaluate(() => { const b = document.querySelector('#nx-wifi-card .si'); if (b) b.click(); return !!b; });
  const cierra = (p) => p.evaluate(() => { const b = document.querySelector('#nx-wifi-card .no'); if (b) b.click(); });
  const foto = async (p, n) => { if (SHOTS) { await p.evaluate(() => { const g = document.getElementById('nx-pista'); if (g) g.remove(); }); await sleep(700); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  const wifi = (n, on) => { n.opts.wifiOff = !on; n.emit('onWifiStateChanged', { wifiOn: on }); };
  const archivo = (p, n, k, nombre) => p.evaluate(async ([n, k, nombre]) => {
    document.querySelector('.attach-menu-item[data-type="file"]').click(); await new Promise((q) => setTimeout(q, 300));
    const f = Array.from(document.querySelectorAll('input[type=file]')).pop(), b = new Uint8Array(n);
    for (let i = 0; i < n; i++) b[i] = (i * k + 7) & 255;
    Object.defineProperty(f, 'files', { value: [new File([b], nombre, { type: 'application/octet-stream' })], configurable: true }); f.dispatchEvent(new Event('change'));
  }, [n, k, nombre]);
  const idA = await A.evaluate(() => window.bleInterface.localNexoId), idB = await B.evaluate(() => window.bleInterface.localNexoId);
  const copias = (nombre) => B.evaluate(async ([a, n]) => (await window.vaultLoadMessages(a)).filter((m) => m.attachmentType && JSON.stringify(m).indexOf(n) >= 0 && (m.attachmentPayload || m.attachmentRef)).length, [idA, nombre]);
  const wd = () => nA.stats.wdBytes || 0;
  const N = 1500000;

  await waitFor(() => A.evaluate((b) => window.bleInterface.wifiDirect.peers.has(b.toLowerCase()), idB), 20000);
  // ---- T1
  wifi(nA, false); await sleep(1200);
  await abre(A); await texto(A, 'Te mando el plano de la casa'); await abre(B); await texto(B, 'Va, mándalo');
  r.T1_nada_con_texto = await es(A, null);
  await A.evaluate(() => document.getElementById('attach-btn').click());
  r.T1_al_adjuntar = !!(await waitFor(() => es(A, 'yo'), 4000));
  // ---- T2
  await archivo(A, N, 13, 'plano.pdf'); await sleep(2500);
  let c = await tarjeta(A); r.T2_tarjeta = c; await foto(A, '1_wifi_apagado_aqui');
  await toca(A); r.T2_abre_panel = !!(await waitFor(async () => (nA.alertOpened || []).join() === 'wifi', 3000)) // el nativo de verdad (openAlertSetting);
  r.T2_seguia_por_bluetooth = await copias('plano.pdf') === 0;
  let w0 = wd(); wifi(nA, true);
  r.T2_se_quita = !!(await waitFor(() => es(A, null), 4000));
  r.T2_llega_ms = await waitFor(async () => await copias('plano.pdf') > 0, 30000);
  r.T2_por_el_rapido = wd() > w0;
  await sleep(6000); r.T2_una_vez = await copias('plano.pdf') === 1;
  // ---- T3
  wifi(nB, false); await waitFor(() => A.evaluate((b) => window.bleInterface.wifiDirect._peerOff(b.toLowerCase()), idB), 5000);
  r.T3_nada_sin_archivo = await es(A, null);
  await archivo(A, N, 17, 'fotos.zip');
  await waitFor(() => es(A, 'otro'), 6000); r.T3_tarjeta = await tarjeta(A); await foto(A, '2_wifi_apagado_en_el_otro');
  await toca(A);
  r.T3_al_otro_le_sale_ms = await waitFor(() => es(B, 'pide'), 8000); r.T3_suya = await tarjeta(B); await foto(B, '4_lo_que_ve_el_otro');
  await waitFor(async () => /Ya se lo pedimos/.test(((await tarjeta(A)) || {}).s || ''), 8000); r.T3_pedido = await tarjeta(A); await foto(A, '3_ya_pedido');
  await B.evaluate(() => document.getElementById('chat-back-btn').click()); await sleep(700);
  r.T3_fuera_del_chat = await tarjeta(B); await foto(B, '5_el_otro_fuera_del_chat');
  await toca(B); r.T3_abre_panel = !!(await waitFor(async () => (nB.alertOpened || []).join() === 'wifi', 3000));
  w0 = wd(); wifi(nB, true);
  r.T3_se_quitan = !!(await waitFor(async () => await es(A, null) && await es(B, null), 6000));
  r.T3_llega_ms = await waitFor(async () => await copias('fotos.zip') > 0, 30000); r.T3_por_el_rapido = wd() > w0;
  await sleep(6000); r.T3_una_vez = await copias('fotos.zip') === 1;
  // ---- T4 (con el tope de repetición vencido y la app del otro fuera de la pantalla)
  const olvida = async () => { await A.evaluate(() => { (window.bleInterface.wifiDirect.tarjeta || {}).pedidoAt = {}; }); await B.evaluate(() => { (window.bleInterface.wifiDirect.tarjeta || {}).vistoAt = {}; }); };
  await olvida();
  await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true }); window.__notif = []; const P = window.Capacitor.Plugins.NexoBLE, o = P.notifyMessage; P.notifyMessage = (a) => { window.__notif.push(a.msgId); return o(a); }; });
  wifi(nB, false); await sleep(1000);
  await archivo(A, N, 19, 'tres.bin'); await waitFor(() => es(A, 'otro'), 6000); await toca(A);
  r.T4_aviso = !!(await waitFor(() => B.evaluate(() => window.__notif.some((x) => /^wifi_/.test(x))), 8000));
  // el mismo pedido con el chat silenciado en B: la tarjeta sí, el aviso del teléfono no
  await olvida(); await B.evaluate((a) => { window.__notif = []; window.__nexoMute.set(a, 0); window.bleInterface.wifiDirect.tarjeta.quita(a.toLowerCase()); }, idA);
  await A.evaluate((b) => { const w = window.bleInterface.wifiDirect; w.listo._ws(w._btDev(b.toLowerCase()), { pe: 1 }); }, idB);
  r.T4_silenciado_sin_aviso = !!(await waitFor(() => es(B, 'pide'), 8000)) && !(await B.evaluate(() => window.__notif.some((x) => /^wifi_/.test(x))));
  await B.evaluate((a) => window.__nexoMute.set(a, null), idA);
  await B.evaluate(() => { Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true }); });
  await cierra(B); await A.evaluate(() => { (window.bleInterface.wifiDirect.tarjeta || {}).pedidoAt = {}; });
  await cierra(A); await archivo(A, 400000, 23, 'cuatro.bin'); await waitFor(() => es(A, 'otro'), 60000); await toca(A); await sleep(2500);
  r.T4_no_insiste = await es(B, null);
  // ---- T5
  await olvida(); await cierra(A);
  r.T5_se_pudo_bloquear = await B.evaluate((a) => { window.__nexoBlock.set(a, true); return window.__nexoBlock.isBlocked(a); }, idA);
  await A.evaluate((b) => { const w = window.bleInterface.wifiDirect; w.listo._ws(w._btDev(b.toLowerCase()), { pe: 1 }); }, idB); await sleep(2500);
  r.T5_bloqueado_no_pide = await es(B, null);
  await B.evaluate((a) => window.__nexoBlock.set(a, false), idA);
  // ---- T6: el otro con una versión anterior (su kx no trae «wp»)
  await B.evaluate(() => { const b = window.bleInterface, o = b._kxPacketBase; b._kxPacketBase = function() { const k = o.apply(this, arguments); if (k) delete k.wp; return k; }; b._deviceStates.forEach((v, k) => b._sendKx(k, false, true)); });
  await sleep(2500);
  await archivo(A, 400000, 29, 'cinco.bin'); await waitFor(() => es(A, 'otro'), 20000); r.T6_version_anterior = await tarjeta(A);
  // ---- T7: la oferta no llega
  wifi(nB, true); await waitFor(() => es(A, null), 5000); await sleep(8000);
  sorda = true;
  await archivo(A, N, 31, 'seis.bin'); r.T7_sale_ms = await waitFor(() => es(A, 'mudo'), 20000); r.T7_tarjeta = await tarjeta(A); await foto(A, '6_no_contesto');
  sorda = false; w0 = wd(); await toca(A);
  r.T7_llega_ms = await waitFor(async () => await copias('seis.bin') > 0, 40000); r.T7_por_el_rapido = wd() > w0; r.T7_se_quita = await es(A, null);
  await sleep(3000); r.T7_una_vez = await copias('seis.bin') === 1;
  // ---- T8: los dos avisos atrasados, con el Wi-Fi encendido
  const n0 = aire.length; nA.emit('onWifiStateChanged', { wifiOn: false }); nA.emit('onWifiStateChanged', { wifiOn: true }); await sleep(2500);
  r.T8_no_se_avisa = !aire.slice(n0).some((x) => x[0] === 'B' && /"type":"ws","on":0/.test(x[1]));
  r.T8_sin_tarjeta = await es(A, null);
  // ---- T9 (lectura en frío): los dos apagados → sin intento por el rápido; cerrar la tarjeta no quita que el archivo pase al encenderse
  await sleep(6000); wifi(nB, false); wifi(nA, false); await sleep(1500);
  r.T9_dos_apagados = await A.evaluate((b) => { const w = window.bleInterface.wifiDirect; return w.eligible(w._btDev(b.toLowerCase()), 2000000, 'no'); }, idB) === false;
  r.T9_otro_enlace = await A.evaluate((b) => { const w = window.bleInterface.wifiDirect; w.handle({ type: 'ws', on: 1, from: b }, 'CC:CC:CC:CC:CC:09'); return w._peerOff(b.toLowerCase()); }, idB);
  wifi(nB, true); await sleep(1500);
  await archivo(A, N, 37, 'siete.bin'); r.T9_sale = !!(await waitFor(() => es(A, 'yo'), 8000)); await cierra(A);
  w0 = wd(); wifi(nA, true); r.T9_llega_ms = await waitFor(async () => await copias('siete.bin') > 0, 40000); r.T9_por_el_rapido = wd() > w0;
  // ---- T10: el permiso se da en Ajustes y al volver la tarjeta se quita
  await A.evaluate(() => { const t = window.bleInterface.wifiDirect.tarjeta; t.noPudo(t.chat, 'permiso'); }); r.T10_sale = await es(A, 'permiso');
  await A.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); r.T10_se_quita = !!(await waitFor(() => es(A, null), 3000));
  const T = (x) => x && x.cabe;
  const ok = {
    T1: r.T1_nada_con_texto && r.T1_al_adjuntar,
    T2: T(r.T2_tarjeta) && r.T2_tarjeta.t === 'Tu Wi-Fi está apagado' && r.T2_tarjeta.b === 'Encender' && r.T2_abre_panel && r.T2_seguia_por_bluetooth && r.T2_se_quita && r.T2_llega_ms && r.T2_por_el_rapido && r.T2_una_vez,
    T3: r.T3_nada_sin_archivo && T(r.T3_tarjeta) && r.T3_tarjeta.t === 'El Wi-Fi de Ana está apagado' && r.T3_tarjeta.b === 'Pedirle que lo encienda' && r.T3_al_otro_le_sale_ms && T(r.T3_suya) && r.T3_suya.t === 'Luis quiere mandarte un archivo' && r.T3_suya.b === 'Encender' &&
      /Ya se lo pedimos/.test((r.T3_pedido || {}).s) && !r.T3_pedido.b && T(r.T3_fuera_del_chat) && r.T3_fuera_del_chat.flota && r.T3_abre_panel && r.T3_se_quitan && r.T3_llega_ms && r.T3_por_el_rapido && r.T3_una_vez,
    T4: r.T4_aviso && r.T4_silenciado_sin_aviso && r.T4_no_insiste,
    T5: r.T5_se_pudo_bloquear && r.T5_bloqueado_no_pide,
    T6: T(r.T6_version_anterior) && r.T6_version_anterior.m === 'otro' && !r.T6_version_anterior.b,
    T7: r.T7_sale_ms && T(r.T7_tarjeta) && r.T7_tarjeta.b === 'Reintentar' && r.T7_llega_ms && r.T7_por_el_rapido && r.T7_se_quita && r.T7_una_vez,
    T8: r.T8_no_se_avisa && r.T8_sin_tarjeta,
    T9: r.T9_dos_apagados && r.T9_otro_enlace && r.T9_sale && r.T9_llega_ms && r.T9_por_el_rapido,
    T10: r.T10_sale && r.T10_se_quita,
  };
  r.fallan = Object.keys(ok).filter((k) => !ok[k]);
  r.resultado = r.fallan.length ? 'FALLA' : 'OK';
  console.log('WIFITARJETA ' + JSON.stringify(r));
  if (SHOTS) require('fs').writeFileSync(path.join(SHOTS, 'log.txt'), logs.join('\n'));
  await browser.close();
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
