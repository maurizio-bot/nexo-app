// F-207, lectura en frío (F119, 26-12). Chromium real, un teléfono con el Bluetooth apagado y sin internet:
//  B1  persona bloqueada: en su chat no sale el letrero («para hablar con…» no vale con quien no se puede hablar); desbloquearla con el chat
//      abierto lo saca, bloquearla lo quita, y al encender el Bluetooth no se la busca;
//  T1  pantalla chica (320×568) con el teclado abierto: queda sitio para ver lo último que se dijo (≥ 100 px de mensajes), con «Activar Bluetooth»
//      y «Cerrar» a la vista;   T2  al cerrar el teclado vuelve entero;   T3  de lado (568×320), igual que T1 y con su texto;
//  G1  de un chat a otro sin pasar por la lista: uno solo, y «Cerrar» en uno no lo quita en el otro;   G2  con una llamada en la barra de arriba,
//      ni la tapa ni la pisa;
//  U1  ubicación apagada sin internet: no dice «Por internet sigues conectado».
// Capturas en BTCHAT_SHOTS (carpeta) si se da.   Uso: node btchat_frio.js <dir_build>
'use strict';
const fs = require('fs'), path = require('path');
const { PW, bootPhone, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2], 'dist'), SHOTS = process.env.BTCHAT_SHOTS || '', logs = [];
const r = { prueba: 'btchat_frio', build: path.basename(path.resolve(process.argv[2])) };
const fin = (error) => {
  if (error) r.error = error; r.mal = Object.keys(r).filter((k) => /^[BTGU]\d/.test(k) && r[k] !== true); r.resultado = !r.error && !r.mal.length ? 'OK' : 'FALLO';
  console.log('BTCHAT_FRIO ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_btchat_frio.txt'), logs.join('\n')); process.exit(r.resultado === 'OK' ? 0 : 1);
};
const hasta = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return true; } catch (e) {} await sleep(50); } return false; };
(async () => {
  const browser = await PW.chromium.launch(), radio = new Radio(), n = new NativePhone('A', 'AA:AA:AA:AA:AA:01', { noTor: true, asymmetric: true }); radio.add(n); n.load();
  const b2 = { newPage: async () => { const p = await browser.newPage({ viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); await p.addInitScript(() => { window.NEXO_NET_RELAYS = []; window.NEXO_SPARE_RELAYS = []; }); return p; } };
  const p = (await bootPhone(b2, 'A', n, dist, { phone: true, logs, seedName: 'Ana', lang: 'es' })).page;
  const X = 'nxbbbbbbbb', Y = 'nxcccccccc', ev = (f, a) => p.evaluate(f, a), foto = async (k) => { if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, k + '.png') }); } };
  await ev(async ([x, y]) => { // dos contactos con conversación
    const k = 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U';
    await window.bleInterface.addSharedContacts([{ nexoId: x.toUpperCase(), name: 'Beto', publicKey: k, nt: 1, ss: 1 }, { nexoId: y.toUpperCase(), name: 'Carla', publicKey: k, nt: 1, ss: 1 }], null);
    for (const id of [x, y]) await window.vaultSaveMessages(id, Array.from({ length: 14 }, (_, i) => ({ msgId: 'msg' + (Date.now() - (20 - i) * 60000) + 'q' + i, messageId: 'msg' + (Date.now() - (20 - i) * 60000) + 'q' + i, text: 'mensaje número ' + i, content: 'mensaje número ' + i, type: 'text', _own: false, sender: id, timestamp: Date.now() - (20 - i) * 60000 })));
  }, [X, Y]);
  const entra = (nx) => ev((x) => window.dispatchEvent(new CustomEvent('nexo:ble:openChat', { detail: { contactId: x, contact: { nexoId: x, name: x } } })), nx);
  const sale = () => ev(() => window.dispatchEvent(new CustomEvent('nexo:ble:closeChat', { detail: {} })));
  const hay = () => ev(() => { const e = document.getElementById('nx-btchat'); return !!e && e.getBoundingClientRect().height > 0; });
  const bloquea = (nx, on) => ev(([x, o]) => window.__nexoBlock.set(x, o, 'Beto'), [nx, on]);
  const avisos = () => ev(() => Array.from(document.querySelectorAll('.nx-aviso')).map((e) => e.textContent).join('|'));
  const ubic = () => ev(() => window.dispatchEvent(new CustomEvent('nexo:ble:locationOff')));
  const mide = () => ev(() => { const c = (id) => document.getElementById(id).getBoundingClientRect(), L = document.getElementById('nx-btchat'); if (!L) return {}; const l = L.getBoundingClientRect(), h = c('chat-header'), m = c('messages-container'), i = c('input-area'), b = Array.from(L.querySelectorAll('button')).map((x) => x.getBoundingClientRect());
    return { letrero: Math.round(l.height), mensajes: Math.round(i.top - m.top), en_su_sitio: l.top >= h.bottom - 0.5 && l.bottom <= m.top + 0.5 && l.left >= 0 && l.right <= innerWidth + 0.5, botones: b.length === 2 && b.every((x) => x.height >= 40 && x.left >= l.left && x.right <= l.right + 0.5 && x.bottom <= i.top), texto: document.querySelector('#nx-btchat .bc-t').getBoundingClientRect().height > 0 }; });
  await p.context().setOffline(true); n.setNetwork('none'); n.setBt(false);
  if (!await hasta(() => ev(() => window.bleInterface._btOffLogged && window.bleInterface._sinInternet()), 5000)) return fin('no quedó sin Bluetooth ni internet');
  // U1
  await ubic(); await sleep(100); const u1 = await avisos(); r.u1 = u1; r.U1_sin_internet_no_miente = /Activa la ubicación/.test(u1) && !/Por internet sigues/.test(u1.split('|').filter((x) => /ubicación/.test(x)).join());
  // B1
  await bloquea(X, true); await entra(X); await sleep(700); r.B1_bloqueado_no = !(await hay()); await foto('bloqueado');
  await bloquea(X, false); r.B1_desbloquear_sale = await hasta(hay, 1500);
  await bloquea(X, true); r.B1_bloquear_quita = r.B1_desbloquear_sale && await hasta(async () => !(await hay()), 1500);
  await bloquea(X, false); await sale(); await sleep(300);
  // G1
  await entra(X); await hasta(hay, 1500); await ev(() => document.getElementById('nx-btchat-no').click()); await entra(Y); r.G1_en_el_otro = await hasta(hay, 1500) && (await ev(() => document.querySelectorAll('#nx-btchat').length)) === 1;
  // T: el teclado encoge la ventana (Android, adjustResize)
  await sleep(7500); // que se vayan los avisos cortos y el consejo de los gestos
  await foto('de_pie'); const t0 = await mide();
  await p.setViewportSize({ width: 320, height: 300 }); await ev(() => document.getElementById('message-input').focus()); await sleep(400); const t1 = r.t1 = await mide(); await foto('teclado');
  r.T1_teclado = t1.mensajes >= 100 && t1.en_su_sitio === true && t1.botones === true;
  await p.setViewportSize({ width: 320, height: 568 }); await sleep(300); const t2 = r.t2 = await mide(); r.T2_vuelve_entero = t2.letrero === t0.letrero && t2.texto === true;
  await p.setViewportSize({ width: 568, height: 320 }); await sleep(400); const t3 = r.t3 = await mide(); await foto('de_lado'); r.T3_de_lado = t3.mensajes >= 100 && t3.en_su_sitio === true && t3.botones === true && t3.texto === true;
  await p.setViewportSize({ width: 320, height: 568 }); await sleep(300);
  // G2: la barra de llamada (call_bar.js: fija arriba, y la app baja lo que mide)
  await ev(() => { document.documentElement.classList.add('nx-callbar'); document.documentElement.style.setProperty('--nx-cb-h', '52px'); const s = document.createElement('style'); s.textContent = 'html.nx-callbar #app{padding-top:var(--nx-cb-h,52px);box-sizing:border-box}'; document.head.appendChild(s); }); await sleep(200);
  const g2 = r.g2 = await mide(); r.G2_con_llamada = g2.en_su_sitio === true && g2.botones === true && g2.mensajes >= 100 && await ev(() => document.getElementById('chat-header').getBoundingClientRect().top >= 51); await ev(() => document.documentElement.classList.remove('nx-callbar'));
  // al encender no se la busca a ella sola (la búsqueda general, que sirve de puente a los demás, sigue)
  await sale(); await bloquea(X, true); await entra(X); await sleep(300); await ev(() => { const b = window.bleInterface, o = b._calScanOnce; window.__busca = []; b._calScanOnce = function(l) { window.__busca.push(String(l)); return o.apply(this, arguments); }; });
  n.setBt(true); await sleep(1500); r.B1_no_se_busca = !(await ev(() => window.__busca)).some((x) => x === X);
  r.errores = logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3); fin(r.errores.length ? 'errores en la página' : '');
})().catch((e) => fin(String((e && e.stack) || e).slice(0, 400)));
