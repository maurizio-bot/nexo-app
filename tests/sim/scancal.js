// Escalón 3 (docs/DECISIONES_30-11.md §3, dueño 30-11): calendario de escaneo Bluetooth por contacto.
// Fallo reproducido (diagnóstico S23 nx1e50c95d 29/30-11): «re-búsqueda + presencia» cada 15 s con la lista VACÍA, también con la
// app oculta: 83 escaneos en ~1 h sin nadie a quien buscar.
//  C1  calendario puro: cada 30 s los primeros 5 min (10 vueltas), luego +1, +2 … +6 min (6 más; la última a los 25,5 min) y PARA a
//      los 30 min, para todos los motivos (DECISIÓN DEL DUEÑO 06-12; antes, desde «esperas eternas» del 04-12, seguía cada 5 min sin fin
//      mientras hubiera algo sin ✓✓). Se vuelve a buscar con una ocasión nueva (abrir la app, enviar, red, Bluetooth). Un cambio de red
//      reinicia como mucho una vez cada 5 min.
//  C2  al abrir la app y con un contacto perdido SIN pendientes: solo la MIRADA al abrir (dueño 01-12: 1 escaneo, máx. 1 cada 3 min),
//      nada más en 40 s (antes: uno al abrir + presencia cada 15 s); volver a la app enseguida no mira otra vez.
//  C3  un pendiente sin ✓✓ más viejo que el margen (20 s): busca ya y otra vez a los ~30 s.
//  C4  cuando ya no queda pendiente (✓✓ por cualquier camino), el calendario de ese contacto PARA.
//  C5  primer mensaje de una plática: escanea al momento (a la vez que sale por internet).
// Uso: node scancal.js <dir_build>
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole, ResourceLoader } = require('jsdom');
const { Radio, NativePhone, installWebCrypto } = require('./native_mock');

const buildDir = path.resolve(process.argv[2]);
const base = { readsContentFallback: true, retain: ['onPayloadReceived'], closeOnNoService: true, pace: [15, 15], ioDelay: 0, asymmetric: true, noTor: true };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class DL extends ResourceLoader { constructor(d) { super(); this.d = d; } fetch(u) { const f = path.join(this.d, decodeURIComponent(new URL(u).pathname)); return fs.existsSync(f) ? Promise.resolve(fs.readFileSync(f)) : Promise.reject(new Error('404 ' + u)); } }
const logs = [];
(async () => {
  const radio = new Radio();
  const nA = new NativePhone('A', 'AA:AA:AA:AA:AA:01', base);
  radio.add(nA); nA.load();
  const vc = new VirtualConsole();
  ['log', 'warn', 'error'].forEach((l) => vc.on(l, (...a) => logs.push(`${new Date().toISOString().substring(14, 23)} [A] ${l}: ` + a.map(String).join(' ').substring(0, 250))));
  const dom = new JSDOM(fs.readFileSync(path.join(buildDir, 'dist', 'index.html'), 'utf8'), {
    url: 'https://a.nexo.test/index.html', runScripts: 'dangerously', resources: new DL(path.join(buildDir, 'dist')), pretendToBeVisual: true, virtualConsole: vc,
    beforeParse(win) {
      win.NEXO_NET_RELAYS = []; win.CapacitorCustomPlatform = { name: 'android' }; installWebCrypto(win);
      win.Capacitor = { Plugins: { NexoBLE: nA.plugin() } }; win.HTMLElement.prototype.scrollTo = function () {};
    },
  });
  const win = dom.window;
  const scans = () => nA.calls.filter((c) => c.name === 'startScan').length;
  const r = { prueba: 'scancal', build: path.basename(buildDir) };
  for (let i = 0; i < 100 && !(win.NEXO && win.NEXO.initialized); i++) await sleep(100);
  const bi = win.bleInterface;

  // C1: el calendario puro (el módulo de la app, src/ui/scan_cal.js)
  const tmp = path.join(require('os').tmpdir(), 'scan_cal_' + process.pid + '.mjs');
  fs.copyFileSync(path.join(__dirname, '..', '..', 'src', 'ui', 'scan_cal.js'), tmp);
  const M = await import(tmp); fs.unlinkSync(tmp);
  const T = M.scanCalTimes();
  r.C1_vueltas = T.length; r.C1_ultima_min = T[T.length - 1] / 60000;
  const c = new M.ScanCal(); c.start('nx1', 0, 'falla');
  let n = 0, t = 0; for (; t < 7200000; t += 1000) n += c.take(t).length;
  r.C1_vueltas_en_2h = n; r.C1_sigue_tras_30min = c.has('nx1');
  const cl = new M.ScanCal(); cl.start('nx2', 0, 'llamada');
  let nl = 0; for (t = 0; t < 7200000; t += 1000) nl += cl.take(t).length;
  r.C1_llamada_vueltas_en_2h = nl; r.C1_llamada_borrada = !cl.has('nx2');
  r.C1_red_tope = c.netRestart(['nx1'], 0) === true && c.netRestart(['nx1'], 200000) === false && c.netRestart(['nx1'], 300000) === true;

  // C2: abrir la app + un contacto perdido sin pendientes → nada
  const pend = new Map(); // nx → edad simulada del pendiente más viejo (ms), o ausente
  bi._pendingAgeOf = (nx) => Promise.resolve(pend.has(nx) ? pend.get(nx) : -1);
  const s0 = scans();
  bi._markPeerLost('nx0perdid1');
  await sleep(40000);
  r.C2_escaneos_sin_pendientes = scans() - s0;
  const s0b = scans(); bi._startPresenceSearch(); await sleep(1500); r.C2_volver_no_mira_otra_vez = scans() - s0b === 0;

  // C3: pendiente viejo (sin ✓✓ pasado el margen) → busca ya y a los ~30 s
  const s1 = scans();
  pend.set('nx0perdid1', 25000);
  bi._markPeerLost('nx0perdid1');
  await sleep(3000);
  r.C3_busca_ya = scans() - s1 >= 1;
  await sleep(31000);
  r.C3_vueltas_en_34s = scans() - s1;

  // C4: entregado → para
  pend.delete('nx0perdid1');
  await sleep(31000);
  const s2 = scans();
  await sleep(35000);
  r.C4_para_tras_entregar = scans() - s2 === 0 && !(bi._scanCal && bi._scanCal.has('nx0perdid1'));

  // C5: primer mensaje de una plática → escaneo al momento
  const s3 = scans();
  pend.set('nx0otro002', 0);
  win.dispatchEvent(new win.CustomEvent('nexo:msg:sent', { detail: { cid: 'nx0otro002' } }));
  await sleep(3000);
  r.C5_primer_mensaje_busca = scans() - s3 >= 1;
  pend.delete('nx0otro002');

  r.errores = logs.filter((l) => / error: /.test(l) && !/JSDOMERROR|styles\.css|Not implemented|net::ERR|fetch/.test(l)).slice(0, 5);
  const ok = r.C1_vueltas === 16 && r.C1_ultima_min === 25.5 && r.C1_vueltas_en_2h === 16 && !r.C1_sigue_tras_30min && r.C1_llamada_vueltas_en_2h === 16 && r.C1_llamada_borrada && r.C1_red_tope && r.C2_escaneos_sin_pendientes <= 1 && r.C2_volver_no_mira_otra_vez && r.C3_busca_ya && r.C3_vueltas_en_34s >= 2 &&
    r.C3_vueltas_en_34s <= 3 && r.C4_para_tras_entregar && r.C5_primer_mensaje_busca && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('SCANCAL ' + JSON.stringify(r));
  fs.writeFileSync(path.join(__dirname, 'last_logs_scancal.txt'), logs.join('\n'));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('SCANCAL ' + JSON.stringify({ prueba: 'scancal', resultado: 'FALLO', error: String(e && e.message) })); console.error(e); process.exit(1); });
