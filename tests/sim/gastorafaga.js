// F-191 (dueño 26-12: la app abierta gasta de más). Trabajo que la pantalla repetía sin que nada cambiara. Dos teléfonos por Bluetooth, por el camino
// real; se cuentan HECHOS (no tiempo ni CPU: el reloj de la máquina no decide):
//  R1  la fila de un contacto nuevo parpadea (dueño 22-12) sin repintarse: solo cambia la transparencia, y a pasos (antes, fondo y sombra en cada
//      cuadro de la pantalla, mientras nadie abriera su chat: 11 de los 12 puntos que gastaba la lista quieta)
//  R2  con el chat abierto llegan 10 mensajes (con su «escribiendo…»): el nombre de la cabecera, que no cambia, no se vuelve a medir
//  R3  mandar 6: los bloques de burbujas de antes, que no cambian, no se vuelven a medir (se les quitaba y ponía el ancho a todos con cada mensaje)
//  R4  mandar 6 con 60 en pantalla: lo que se mira de las demás burbujas crece con las que hay, no con las que hay por las que hay
//  R5  lo de siempre: un nombre largo sí se mide y encoge, al volver el corto recupera su letra; un bloque que crece se vuelve a igualar
// Uso: node zona.js gastorafaga.js
'use strict';
const path = require('path'), fs = require('fs');
const { PW, bootPhone, click, sleep } = require('./pw_harness');
const { Radio, NativePhone } = require('./native_mock');
const dist = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip'), 'dist'), LOG = path.join(__dirname, 'last_logs_gastorafaga.txt');
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [5, 5], ioDelay: 10, asymmetric: true, noTor: true };
(async () => {
  const [bA, bB] = await Promise.all([PW.chromium.launch(), PW.chromium.launch()]);
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  radio.add(nA); radio.add(nB); nA.load(); nB.load();
  const [PA, PB] = await Promise.all([bootPhone(bA, 'A', nA, dist, { phone: true, quiet: true, seedName: 'Ana', lang: 'es' }), bootPhone(bB, 'B', nB, dist, { phone: true, quiet: true, seedName: 'Beto', lang: 'es' })]);
  const A = PA.page, B = PB.page, r = {};
  const hasta = async (p, fn, a) => { for (let i = 0; i < 300; i++) { if (await p.evaluate(fn, a)) return true; await sleep(100); } return false; };
  const cierra = (p) => p.evaluate(() => { if (document.getElementById('ble-panel').classList.contains('active')) window.bleInterface.togglePanel(); });
  await A.evaluate(() => window.bleInterface.togglePanel()); await hasta(A, () => !!document.querySelector('#ble-new-device button')); await click(A, '#ble-new-device button');
  await hasta(A, () => !!document.querySelector('#main-contacts-list .ble-contact-new')); await cierra(A);
  r.nuevo = await A.evaluate(() => { const l = document.getElementById('main-contacts-list'), pasos = (e) => /^steps\(/.test(e || '');
    return document.getAnimations().filter((a) => a.effect && a.effect.target && l.contains(a.effect.target) && a.effect.getTiming().iterations === Infinity).map((a) => { const k = a.effect.getKeyframes();
      return { cambia: Array.from(new Set([].concat(...k.map((x) => Object.keys(x).filter((p) => !/^(offset|computedOffset|easing|composite)$/.test(p)))))).sort().join(), pasos: k.slice(0, -1).every((x) => pasos(x.easing)), va: new Set(k.map((x) => x.opacity)).size > 1 }; }); });
  r.R1 = r.nuevo.length > 0 && r.nuevo.every((x) => /^(opacity|transform|opacity,transform)$/.test(x.cambia) && x.pasos && x.va);
  // la charla de antes, en el almacén de A: 20 bloques míos de dos líneas (a 2 s) y una respuesta a los 40 s
  const enDisco = () => { try { return JSON.parse(nA.files.get('nexo_vault_contacts.json')).contacts.map((c) => c.nexoId).filter(Boolean)[0]; } catch (e) { return null; } };
  for (let i = 0; i < 100 && !enDisco(); i++) await sleep(100);
  const id = String(enDisco()).toLowerCase(), hace = Date.now() - 36e5, ms = [];
  for (let i = 0; i < 60; i++) { const own = i % 3 < 2, k = 'v' + i, tx = own ? (i % 3 ? 'la segunda, algo más larga ' + i : 'una línea ' + i) : 'contesta ' + i; ms.push({ msgId: k, messageId: k, text: tx, content: tx, senderNexoId: own ? 'yo' : id, senderName: '', timestamp: hace + Math.floor(i / 3) * 60000 + [0, 2000, 40000][i % 3], seq: i + 1, status: own ? 'read' : 'delivered', _own: own, type: 'text' }); }
  r.id = id; await A.evaluate((x) => window.vaultSaveMessages(x[0], x[1]), [id, ms]);
  await hasta(B, () => !!document.querySelector('#main-contacts-list .ble-contact-row')); await click(B, '#main-contacts-list .ble-contact-row'); await click(A, '#main-contacts-list .ble-contact-row');
  const escribe = (p, t) => p.evaluate((t) => { const i = document.getElementById('message-input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('send-btn').click(); }, t);
  const visto = (p, t) => hasta(p, (t) => document.getElementById('messages-container').textContent.includes(t), t);
  // La app junta por HORA (5 s entre uno y otro, y ninguno del otro lado a menos de 5 s): la hora la pone la prueba, no lo rápida que vaya la máquina
  // (rev/2e12214: en el CI «Mando» caía a menos de 5 s de «De golpe» y sus bloques se partían, con razón)
  let corre = 0; const hora = async (d) => { corre += d; await Promise.all([A, B].map((p) => p.evaluate((d) => { if (!window.__hora) { const n = Date.now.bind(Date); window.__hora = { d: 0 }; Date.now = () => n() + window.__hora.d; } window.__hora.d = d; }, corre))); };
  // calma: nada cambia en la pantalla del chat durante 1,5 s seguidos (animaciones y palomitas acabadas)
  const calma = () => A.evaluate(() => new Promise((ok) => { let t = setTimeout(fin, 1500); const m = new MutationObserver(() => { clearTimeout(t); t = setTimeout(fin, 1500); }); m.observe(document.body, { subtree: true, childList: true, attributes: true }); function fin() { m.disconnect(); ok(); } setTimeout(fin, 20000); }));
  r.sembrado = await visto(A, 'contesta 59'); await calma();
  r.burbujas = await A.evaluate(() => document.querySelectorAll('#messages-container .message[data-msg-id]').length); r.bloques = await A.evaluate(() => document.querySelectorAll('#messages-container .message.nx-blk-first').length);
  const cuenta = () => A.evaluate(() => { const c = window.__cta = { nombre: 0, viejas: 0, mira: 0 }, mc = document.getElementById('messages-container'), nm = document.getElementById('chat-contact-name'), todas = Array.from(mc.querySelectorAll('.message')), viejas = new Set(todas.slice(0, -6));
    window.__mo && window.__mo.forEach((m) => m.disconnect()); const m1 = new MutationObserver((l) => { c.nombre += l.length; }), m2 = new MutationObserver((l) => l.forEach((x) => { if (viejas.has(x.target)) c.viejas++; })); m1.observe(nm, { attributes: true, attributeFilter: ['style'] }); m2.observe(mc, { subtree: true, attributes: true, attributeFilter: ['style'] }); window.__mo = [m1, m2];
    if (!window.__cont) { const f = window.__cont = DOMTokenList.prototype.contains; DOMTokenList.prototype.contains = function(x) { if (x === 'message') window.__cta.mira++; return f.call(this, x); }; } });
  await cuenta(); for (let i = 0; i < 10; i++) { await escribe(B, 'De golpe ' + i); await visto(A, 'De golpe ' + i); } await calma();
  r.recibir = await A.evaluate(() => window.__cta); r.R2 = r.recibir.nombre <= 2;
  await hora(60000); await cuenta(); for (let i = 0; i < 6; i++) { await escribe(A, 'Mando ' + i); await visto(B, 'Mando ' + i); } await calma();
  r.mandar = await A.evaluate(() => Object.assign({ hay: document.querySelectorAll('#messages-container .message[data-msg-id]').length }, window.__cta));
  r.R3 = r.bloques >= 10 && r.mandar.viejas === 0; r.R4 = r.burbujas >= 60 && r.mandar.mira <= r.mandar.hay * 6 * 20;
  // R5
  const nombre = (v) => A.evaluate((v) => { const n = document.getElementById('chat-contact-name'); if (v !== null) { n.value = v; n.dispatchEvent(new Event('input', { bubbles: true })); } return { px: parseFloat(getComputedStyle(n).fontSize), alto: n.offsetHeight, cabe: n.scrollHeight <= n.offsetHeight + 1 }; }, v);
  const n0 = await nombre(null), n1 = await nombre('Maximiliano Alejandro Constantinopolitano de la Santísima Trinidad y Villavicencio'), n2 = await nombre('Beto'); r.nombre = [n0, n1, n2];
  const anchos = () => A.evaluate(() => { const o = [], f = Array.from(document.querySelectorAll('#messages-container .message.nx-blk-first')).pop(); let e = f; while (e && e.classList.contains('nx-blk')) { o.push(e.offsetWidth); if (e.classList.contains('nx-blk-last')) break; e = e.nextElementSibling; } return o; });
  await hora(60000); await escribe(A, 'corta uno'); const t0 = Date.now(); await escribe(A, 'corta'); await visto(B, 'corta'); await calma(); r.antes = await anchos(); await hora(1000 - (Date.now() - t0)); await escribe(A, 'esta línea es bastante más larga que las demás'); await visto(B, 'bastante más larga'); await calma(); r.despues = await anchos();
  r.R5 = n1.px < n0.px && n2.px === n0.px && n2.alto === n0.alto && r.antes.length >= 2 && new Set(r.antes).size === 1 && r.despues.length === r.antes.length + 1 && new Set(r.despues).size === 1 && r.despues[0] > r.antes[0];
  fs.writeFileSync(LOG, JSON.stringify(r) + '\n'); console.log('GASTORAFAGA ' + JSON.stringify(r)); await Promise.all([bA.close(), bB.close()]); process.exit(0);
})().catch((e) => { const m = 'GASTORAFAGA ERROR ' + String(e && e.stack || e).slice(0, 600); fs.writeFileSync(LOG, m + '\n'); console.log(m); process.exit(1); });
