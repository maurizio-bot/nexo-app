// Paquete «cobertura» (revisora 14-12): el vigilante de CAPAS (capas_guard.js, en TODAS las pruebas) llamaba getComputedStyle a cada
// hijo de <body> por CADA nodo que se le añadía, aunque no fuera una capa fija. En jsdom eso es ~250 ms síncronos (~340 ms con
// cobertura) que bloquean el bucle de la prueba y falsean lo que mide (btoffsilencio Z1: la app suelta el enlace en ~10 ms).
//  C1  añadir a <body> un nodo que NO es capa fija: 0 llamadas a getComputedStyle                              (roja en la base)
//  C2  contraprueba: una capa fija a la vista que se abre DEBAJO de otra capa fija de pantalla completa sigue avisándose
//  C3  contraprueba: una capa fija encima (z-index mayor) no se avisa
//  C4  contraprueba (revisora 14-12): un hermano oculto y no fijo al abrir n que a los 30 ms se vuelve capa fija visible encima NO cuenta
//      como «ya estaba a la vista» (falso aviso de impostor.js 30-11)
// Uso: node capasguard_coste.js [dir_build] (no usa la build: solo el vigilante)
'use strict';
const { JSDOM } = require('jsdom');
const { installJsdom } = require('./capas_guard');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const r = { prueba: 'capasguard_coste' };
  const reports = [];
  const dom = new JSDOM('<!doctype html><html><head><style>.capa{position:fixed;top:0;left:0;right:0;bottom:0}.abre{position:fixed;top:0;left:0;right:0;bottom:0;z-index:50}' + Array.from({ length: 200 }, (_, i) => '.x' + i + ' > div span{color:red}').join('') + '</style></head><body>' +
    Array.from({ length: 20 }, (_, i) => '<div id="d' + i + '">' + i + '</div>').join('') + '</body></html>', { runScripts: 'outside-only', pretendToBeVisual: true });
  const win = dom.window, doc = win.document;
  installJsdom(win); win.__nxCapasReport = (m) => reports.push(m);
  let calls = 0; const gcs = win.getComputedStyle; win.getComputedStyle = function () { calls++; return gcs.apply(this, arguments); };
  // C1
  const t0 = Date.now(); const n = doc.createElement('div'); n.textContent = 'aviso'; doc.body.appendChild(n);
  await sleep(120);
  r.C1_llamadas = calls; r.C1_ms = Date.now() - t0 - 120; r.C1 = calls === 0;
  // C2: capa fija de pantalla completa (z 10) y luego otra capa fija (z 5) que se abre debajo
  const top = doc.createElement('div'); top.id = 'arriba'; top.className = 'capa'; top.style.zIndex = '10'; doc.body.appendChild(top);
  await sleep(120);
  reports.length = 0;
  const under = doc.createElement('div'); under.id = 'tapada'; under.className = 'capa'; under.style.zIndex = '5'; doc.body.appendChild(under);
  await sleep(120);
  r.C2_avisos = reports.slice(0, 2); r.C2 = reports.some((m) => /tapada/.test(m));
  // C3: otra capa por encima (z 20): sin aviso
  reports.length = 0;
  const over = doc.createElement('div'); over.id = 'encima'; over.className = 'capa'; over.style.zIndex = '20'; doc.body.appendChild(over);
  await sleep(120);
  r.C3 = !reports.some((m) => /encima/.test(m));
  // C4: limpio las capas y abro n con un hermano oculto que luego se vuelve capa fija encima
  [top, under, over].forEach((e) => e.remove());
  const herm = doc.createElement('div'); herm.id = 'luego'; herm.style.display = 'none'; doc.body.appendChild(herm);
  await sleep(120);
  reports.length = 0;
  const n4 = doc.createElement('div'); n4.id = 'abierta'; n4.className = 'capa'; n4.style.zIndex = '5'; doc.body.appendChild(n4);
  await sleep(30);
  herm.className = 'abre'; herm.style.display = '';
  await sleep(120);
  r.C4_avisos = reports.slice(0, 2); r.C4 = !reports.some((m) => /abierta/.test(m));
  r.resultado = r.C1 && r.C2 && r.C3 && r.C4 ? 'OK' : 'FALLO';
  console.log('CAPASGUARD_COSTE ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
