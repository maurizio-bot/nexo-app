// F-138 (dueño 24-12): dentro del chat, el símbolo de Bluetooth lleva el MISMO azul que el aro de la foto en la lista, y sigue cambiando de
// color según la calidad (amarillo, rojo). La app real (dist) en dos teléfonos conectados por Bluetooth, con el chat abierto:
//  S1 el símbolo que se ve es el de Bluetooth; S2 sin medida y S3 con buena calidad, el azul del aro; S4 intermedia, amarillo; S5 mala, rojo;
//  S6 «al sol», también el azul del aro de ese modo; S7 el Wi-Fi e internet conservan el suyo.
// Uso: node simbolobt.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const opts = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DistLoader extends ResourceLoader {
  constructor(dir) { super(); this.dir = dir; }
  fetch(url) { const f = path.join(this.dir, decodeURIComponent(new URL(url).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('no existe ' + f)); }
}
const logs = [];
async function boot(name, native) {
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [${name}] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://' + name.toLowerCase() + '.nexo.test/index.html', runScripts: 'dangerously',
    resources: new DistLoader(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) { win.CapacitorCustomPlatform = { name: 'android' }; require('./native_mock').installWebCrypto(win); win.Capacitor = { Plugins: { NexoBLE: native.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {}; },
  });
  const win = dom.window;
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  await sleep(800);
  return { name, native, win };
}
const click = (win, el) => el && el.dispatchEvent(new win.MouseEvent('click', { bubbles: true }));
async function addFound(p) {
  let add = null;
  for (let i = 0; i < 400 && !add; i++) { await sleep(100); add = p.win.document.querySelector('#ble-new-device > div button'); if (!add && !p.win.bleInterface.isScanning) click(p.win, p.win.document.getElementById('ble-scan-btn')); }
  click(p.win, add); await sleep(2000);
}
const waitFor = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { if (await fn()) return Date.now() - t0; } catch (e) { /* aún no */ } await sleep(200); } return null; };
(async () => {
  const T0 = Date.now(), r = { prueba: 'simbolobt' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v === true; if (v !== true) fallos.push(k + ' ' + JSON.stringify(info === undefined ? '' : info).slice(0, 300)); };
  const radio = new Radio(), nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', opts), nB = new NativePhone('B', 'BB:BB:BB:BB:BB:02', opts);
  [nA, nB].forEach((n) => { radio.add(n); n.load(); });
  const [A] = await Promise.all([boot('A', nA), boot('B', nB)]);
  const w = A.win, d = w.document, bi = w.bleInterface;
  bi.togglePanel(); await addFound(A); bi.togglePanel();
  const fila = () => Array.from(d.querySelectorAll('#main-contacts-list .ble-contact-row')).find((x) => (x.querySelector('.ble-contact-name') || {}).textContent === 'B');
  const foto = () => fila().querySelector('.ble-contact-avatar');
  await waitFor(() => foto().getAttribute('data-aro') === 'bluetooth', 15000);
  fila().dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  const el = () => d.getElementById('chat-via-ico');
  ok('S1_bluetooth', (await waitFor(() => el() && el().dataset.via === 'bluetooth', 15000)) !== null, el() && el().dataset.via);
  const css = fs.readdirSync(path.join(buildDir, 'dist'), { recursive: true }).filter((f) => /\.css$/.test(f)).map((f) => fs.readFileSync(path.join(buildDir, 'dist', f), 'utf8')).join('\n');
  const est = d.createElement('style'); est.textContent = (css.replace(/\/\*[\s\S]*?\*\//g, '').match(/[^{}]+\{[^{}]*\}/g) || []).filter((x) => /via-ico|data-aro|chat-contact-subtitle/.test(x.split('{')[0])).join('\n'); /* solo las reglas del símbolo y del aro: la hoja entera hace lentísimo a jsdom */ d.head.appendChild(est);
  const hex = (c) => { const n = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(c); return n ? '#' + n.slice(1).map((x) => (+x).toString(16).padStart(2, '0')).join('') : c; };
  const color = () => { const x = el() && el().querySelector('.via-ico'); return x ? hex(w.getComputedStyle(x).color.trim().toLowerCase()) : ''; };
  const aro = () => { const f = foto(), v = f.getAttribute('data-aro'); f.setAttribute('data-aro', 'bluetooth'); const x = w.getComputedStyle(f).getPropertyValue('--aro').trim().toLowerCase(); f.setAttribute('data-aro', v); return x; };
  // la calidad medida, con el valor que toca en cada paso; el resto (refresco de la cabecera y estilos) es el de la app
  let q = ''; bi.calidad.rangoVisible = () => q;
  const con = async (v) => { q = v; w.dispatchEvent(new w.CustomEvent('nexo:calidad', { detail: {} })); return (await waitFor(() => el() && el().dataset.via === 'bluetooth' && el().dataset.q === v, 15000)) !== null ? color() : 'sin refresco'; };
  r.colores = { aro: aro(), sin: await con(''), b: await con('b'), i: await con('i'), m: await con('m') };
  const c = r.colores;
  ok('S2_sin_medida', c.aro === '#0050ff' && c.sin === c.aro, c); ok('S3_buena', c.b === c.aro, c);
  ok('S4_intermedia', c.i === '#ffc861', c); ok('S5_mala', c.m === '#ff6b6b', c);
  await con('b'); d.documentElement.classList.add('nx-sol'); r.sol = { aro: aro(), b: color() }; await con('m'); r.sol.m = color(); d.documentElement.classList.remove('nx-sol');
  ok('S6_al_sol', r.sol.aro === '#0037b0' && r.sol.b === r.sol.aro && r.sol.m === '#ff6b6b', r.sol);
  await con('b'); const otros = ['wifi', 'internet'].map((v) => { el().dataset.via = v; return color(); });
  ok('S7_otros_igual', otros.every((x) => x === '#4aa8ff'), otros);
  r.s = Math.round((Date.now() - T0) / 1000); r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('SIMBOLOBT ' + JSON.stringify(r)); process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('SIMBOLOBT ' + JSON.stringify({ prueba: 'simbolobt', resultado: 'FALLO', error: String((e && e.stack) || e).slice(0, 600) })); process.exit(1); });
