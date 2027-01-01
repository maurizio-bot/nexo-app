// F-207 (dueño 26-12): con el Bluetooth apagado, el letrero que ya sale en la lista («Enciende el Bluetooth para hablar con teléfonos
// cercanos…») no se veía dentro del chat de un contacto: el Vivo tenía el Bluetooth apagado y nada lo decía allí. Chromium real, A y B
// emparejados por Bluetooth y con internet (relés del simulador). A apaga el Bluetooth:
//  L1  en la lista sale el letrero de siempre; con internet dice que por internet sigue conectado;
//  C1  en el chat, con todo saliendo bien por internet, NO sale nada (ni después de mandar un texto que llega);
//  C2  un texto que no llega (los relés caen, el teléfono no sabe que se quedó sin internet): sale el letrero en el chat;
//  C3  arriba y centrado, sin tapar cabecera, llamada, mensajes ni la caja de escribir; botones «Activar Bluetooth» y «Cerrar», sin ✕;
//  C4  se queda (más de los 7 s del corto); «Cerrar» lo quita y no vuelve en esa visita aunque otro texto no salga; al volver a entrar, sí;
//  C10 (dueño 27-12) vuelven los relés y lo que esperaba llega (✓✓): se quita solo, sin tocar nada y sin salir del chat; otro que no llegue lo saca otra vez;
//  C5  sin internet sale nada más entrar y no dice que «por internet sigues conectado»; ni en el letrero de la lista;
//  C6  «Activar Bluetooth» abre el diálogo de Android; al encenderse se va solo, busca y lo pendiente le llega a B por Bluetooth;
//  C7  dentro del chat y sin internet, apagarlo lo saca al momento y sin el corto encima; encenderlo desde los ajustes rápidos lo quita y
//      se busca a ese contacto aunque no haya nada pendiente;
//  C8  en «Notas» no sale;
//  C9  pantalla chica (320×568) en alemán: tampoco tapa nada, ni lo tapa el consejo de los gestos (pistas.js).
// Contraprueba: antes de F-207 no hay #nx-btchat (C2–C7 y C9 fallan) y L2 dice «Por internet sigues conectado» sin internet.
// Capturas en BTCHAT_SHOTS (carpeta) si se da.
// Uso: node btchat.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const { NostrRelay } = require('./nostr_relay');

const dist = path.resolve(process.argv[2], 'dist');
const SHOTS = process.env.BTCHAT_SHOTS || '';
const logs = [];
const r = { prueba: 'btchat', build: path.basename(path.resolve(process.argv[2])) };
const fin = (extra) => {
  Object.assign(r, extra || {});
  r.mal = Object.keys(r).filter((k) => /^[LC]\d/.test(k) && r[k] !== true);
  r.resultado = !r.error && !r.mal.length ? 'OK' : 'FALLO';
  console.log('BTCHAT ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_btchat.txt'), logs.join('\n'));
  process.exit(r.resultado === 'OK' ? 0 : 1);
};
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(100); } return false; };

(async () => {
  const r1 = new NostrRelay(), r2 = new NostrRelay();
  const RELAYS = [await r1.start(), await r2.start()];
  const browser = await PW.chromium.launch();
  const radio = new Radio();
  const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', base);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const abre = async (name, n, seedName, lang, w, h) => {
    const b2 = { newPage: async () => { const p = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await p.addInitScript((u) => { window.NEXO_NET_RELAYS = u; window.NEXO_SCAN_ACK_WAIT_MS = 4000; }, RELAYS); return p; } };
    return (await bootPhone(b2, name, n, dist, { phone: true, logs, seedName, lang })).page;
  };
  let A = await abre('A', nA, 'Ana', 'es', 412, 915); const B = await abre('B', nB, 'Beto', 'es', 412, 915);
  const idA = await A.evaluate(() => window.bleInterface.localNexoId.toLowerCase()), idB = await B.evaluate(() => window.bleInterface.localNexoId.toLowerCase());
  const manda = (p, t) => p.evaluate((x) => { const i = document.getElementById('message-input'); i.value = x; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t);
  const llego = (p, de, t) => p.evaluate(([d, x]) => window.vaultLoadMessages(d).then((l) => l.some((m) => !m._own && m.content === x)), [de, t]);
  const entra = (p) => p.evaluate(() => { const f = document.querySelector('#main-contacts-list .ble-contact-row'); if (f) f.click(); return !!f; });
  const sale = (p) => p.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })));
  const hay = (p) => p.evaluate(() => { const e = document.getElementById('nx-btchat'); return !!e && e.getBoundingClientRect().height > 0; });
  const corto = (p) => p.evaluate(() => Array.from(document.querySelectorAll('.nx-aviso')).filter((e) => e.id !== 'nx-btchat').map((e) => e.textContent).filter((x) => /Bluetooth/.test(x)).join('|'));
  const toca = (p, id) => p.evaluate((i) => { const e = document.getElementById(i); if (e) e.click(); }, id);
  const foto = async (p, n) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  // ¿tapa algo? el letrero, entre la cabecera y los mensajes; y lo que se toca en la cabecera sigue siendo lo de arriba del todo
  const mide = (p) => p.evaluate(() => {
    const c = (id) => { const e = document.getElementById(id); return e && e.getBoundingClientRect(); };
    const l = c('nx-btchat'); if (!l) return { ok: false, falta: 1 };
    const h = c('chat-header'), m = c('messages-container'), i = c('input-area'), llama = document.getElementById('nexo-call-btn'), q = llama.getBoundingClientRect();
    const u = Array.from(document.querySelectorAll('#messages-container .message')).pop(), ur = u && u.getBoundingClientRect(), L = document.getElementById('nx-btchat');
    const arriba = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
    const bs = Array.from(L.querySelectorAll('button')), corta = bs.concat([L]).some((b) => b.scrollWidth > b.clientWidth + 1);
    const o = { bajo_cabecera: l.top >= h.bottom - 0.5, sobre_mensajes: l.bottom <= m.top + 0.5, centrado: Math.abs(l.left + l.width / 2 - innerWidth / 2) <= 2, llamar: !!arriba && (arriba === llama || llama.contains(arriba)),
      dentro: l.left >= 0 && l.right <= innerWidth && !corta, ultimo_a_la_vista: !!ur && ur.top >= m.top - 0.5 && ur.bottom <= i.top + 0.5, botones: bs.every((b) => b.getBoundingClientRect().height >= 40) };
    const r = { ok: Object.keys(o).every((k) => o[k]), alto: Math.round(l.height), ancho: Math.round(l.width), mensajes: Math.round(i.top - m.top) };
    return Object.assign(r, o);
  });
  const listo = (p, id) => p.evaluate((x) => !!window.bleInterface._bleReadyFor(x), id);

  // ---- emparejar y hablar ----
  await A.evaluate(() => window.bleInterface.togglePanel());
  await hasta(() => A.evaluate(() => { const b = document.querySelector('#ble-new-device button'); if (b) { b.click(); return true; } if (!window.bleInterface.isScanning) document.getElementById('ble-scan-btn').click(); return false; }), 40000);
  await sleep(1800);
  await A.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  await entra(A); await sleep(500); await manda(A, 'hola Beto');
  r.empareja = await hasta(() => llego(B, idA, 'hola Beto'), 30000);
  await entra(B); await sleep(500); await manda(B, 'Hola Ana, ya estoy en casa');
  await hasta(() => llego(A, idB, 'Hola Ana, ya estoy en casa'), 30000);
  await sale(B); await sale(A);
  r.internet = await hasta(() => A.evaluate((x) => { window.bleInterface.net.tick(); return window.bleInterface.net.canReach(x); }, idB), 60000);
  if (!r.empareja || !r.internet) return fin({ error: 'no empareja o no hay internet' });

  // ---- L1: el letrero de siempre, en la lista ----
  nA.setBt(false);
  r.L1_lista = await hasta(async () => /Enciende el Bluetooth.*Por internet sigues conectado/.test(await corto(A)), 3000);
  await sleep(500); await foto(A, 'lista');

  // ---- C1: todo bien por internet: en el chat, nada ----
  await entra(A); await sleep(600); await manda(A, '¿Cenamos hoy?');
  r.C1_llega_por_internet = await hasta(() => llego(B, idA, '¿Cenamos hoy?'), 20000);
  await sleep(6000);
  r.C1_no_sale = !(await hay(A));

  // ---- C2: un texto que no llega ----
  await r1.stop(); await r2.stop();
  await manda(A, 'Llego en diez minutos');
  r.C2_sale = await hasta(() => hay(A), 12000);
  r.C2_sin_saberse_sin_internet = (await A.evaluate(() => window.bleInterface._sinInternet())) === false;
  await sleep(500); await foto(A, 'chat');
  r.C3 = await mide(A); r.C3_no_tapa = !!r.C3.ok; r.medida = r.C3; delete r.C3;
  const txt = await A.evaluate(() => { const e = document.getElementById('nx-btchat'); return e ? { t: e.textContent, b: Array.from(e.querySelectorAll('button')).map((x) => x.textContent) } : { t: '', b: [] }; });
  r.C3_textos = /^Enciende el Bluetooth para hablar con teléfonos cercanos\./.test(txt.t) && !/internet/i.test(txt.t) && txt.b.join() === 'Activar Bluetooth,Cerrar' && !/[✕×]/.test(txt.t);
  await sleep(7500);
  r.C4_se_queda = await hay(A);
  await toca(A, 'nx-btchat-no');
  r.C4_cerrar = r.C2_sale && !(await hay(A));
  await manda(A, 'Ya salí'); await sleep(6000);
  r.C4_no_vuelve = !(await hay(A));
  await sale(A); await sleep(500); await entra(A);
  r.C4_otra_visita = await hasta(() => hay(A), 3000);

  // ---- C10: llega por internet con el Bluetooth aún apagado: se quita solo ----
  const puerto = (u) => Number(new URL(u).port);
  await r1.start(puerto(RELAYS[0])); await r2.start(puerto(RELAYS[1]));
  r.C10_llega = await hasta(() => A.evaluate((x) => { window.bleInterface.net.tick(); return window.bleInterface._pendingAgeOf(x).then((e) => e < 0); }, idB), 60000);
  r.C10_llego_a_B = (await llego(B, idA, 'Llego en diez minutos')) && (await llego(B, idA, 'Ya salí'));
  r.C10_se_quita = await hasta(async () => !(await hay(A)), 4500);
  r.C10_sigue_apagado = nA.btOff === true;
  await r1.stop(); await r2.stop();
  await manda(A, 'Compra pan');
  r.C10_vuelve = r.C10_se_quita && await hasta(() => hay(A), 12000);

  // ---- C5: sin internet, nada más entrar ----
  await sale(A); nA.setNetwork('none'); await sleep(500);
  r.C5_fuera_del_chat = await A.evaluate(() => !document.getElementById('nx-btchat'));
  await entra(A);
  r.C5_sale = await hasta(() => hay(A), 1500);
  r.C5_no_miente = r.C5_sale && !/internet/i.test(await A.evaluate(() => (document.getElementById('nx-btchat') || {}).textContent || ''));

  // ---- C6: «Activar Bluetooth» ----
  await toca(A, 'nx-btchat-on');
  r.C6_dialogo = await hasta(() => nA.btEnableAsked === 1, 2000);
  r.C6_se_va = r.C5_sale && await hasta(async () => !(await hay(A)), 1500);
  if (nA.btOff) nA.setBt(true); // (sin el arreglo no hay botón que lo encienda: que lo demás se pueda medir)
  r.C6_llega = await hasta(async () => llego(B, idA, 'Compra pan'), 40000);

  // ---- C7: se apaga estando dentro ----
  r.C7_enlazados = await hasta(() => listo(A, idB), 30000);
  await sleep(1500);
  nA.setBt(false);
  r.C7_sale = await hasta(() => hay(A), 1500);
  r.C7_sin_corto = r.C7_sale && !(await corto(A));
  await sleep(1500);
  const n0 = nA.calls.filter((c) => c.name === 'startScan').length;
  nA.setBt(true);
  r.C7_se_va = r.C7_sale && await hasta(async () => !(await hay(A)), 1500);
  r.C7_busca = await hasta(() => nA.calls.filter((c) => c.name === 'startScan').length > n0, 4000);
  r.C7_reconecta = await hasta(() => listo(A, idB), 30000);
  await sale(A); await sleep(300);
  nA.setBt(false);
  r.L2_lista_no_miente = await hasta(async () => /Enciende el Bluetooth/.test(await corto(A)), 2000) && !/internet/i.test(await corto(A));

  // ---- C8: Notas ----
  await A.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ble:openChat', { detail: { contactId: window.bleInterface.localNexoId.toLowerCase(), transport: 'group', source: 'notas' } })));
  await sleep(800);
  r.C8_notas_no = !(await hay(A));
  await sale(A);

  // ---- C9: pantalla chica, alemán, al abrir la app ya apagado ----
  await A.close(); nA.destroyActivity(); nA.load();
  A = await abre('A', nA, 'Ana', 'de', 320, 568);
  await A.context().setOffline(true); await sleep(8500); // al abrir sin red lo dice navigator.onLine; y que se vaya el corto
  await entra(A);
  r.C9_sale = await hasta(() => hay(A), 3000);
  // el consejo de los gestos (pistas.js, una vez; con 10 mensajes o más) va entre los mensajes y la caja de escribir: tampoco tapa el letrero
  await sleep(1500); await A.evaluate(() => { const mc = document.getElementById('messages-container'); for (let i = mc.querySelectorAll('.message').length; i < 10; i++) { const b = document.createElement('div'); b.className = 'message own'; b.textContent = 'hola ' + i; mc.appendChild(b); } mc.scrollTop = mc.scrollHeight; window.__nexbeatPistas.chat(); });
  r.C9_sale_consejo = await hasta(() => A.evaluate(() => !!document.getElementById('nx-pista')), 6000);
  await sleep(700);
  r.C9_consejo_debajo = await A.evaluate(() => { const p = document.getElementById('nx-pista'), l = document.getElementById('nx-btchat'); return !!p && !!l && p.getBoundingClientRect().top >= l.getBoundingClientRect().bottom; });
  await foto(A, 'chica_consejo');
  await hasta(() => A.evaluate(() => !document.getElementById('nx-pista')), 10000);
  await sleep(300); await foto(A, 'chica_chat');
  const m9 = await mide(A); r.C9_no_tapa = !!m9.ok; r.medida_chica = m9;
  r.errores = logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 5);
  fin(r.errores.length ? { error: 'errores en la página' } : null);
})().catch((e) => fin({ error: String((e && e.stack) || e).slice(0, 400) }));
