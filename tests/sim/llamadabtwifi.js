// F-260 / F-261 (dueño 28-12, videollamada de Katy al S23 en la 4008, 15:04–15:12): dos fallas de la videollamada por Bluetooth.
//  W  la llamada EMPIEZA por Bluetooth y los dos entran al mismo Wi-Fi: los dos pasan a él (se seguían uno al otro por Bluetooth para siempre)
//  I  igual, con el Wi-Fi solo «intermedio» en los dos: también pasan; en «malo» no
//  P  si el enlace no da para la imagen, no se enciende y se apaga cada 5 s: cada intento espera más que el anterior
// Uso: node tests/sim/zona.js llamadabtwifi.js
'use strict';
const path = require('path'), fs = require('fs');
const { callHarness, waitFor, sleep } = require('./callharness'), { importSrc } = require('./srcmod');
const LOG = path.join(__dirname, 'last_logs_llamadabtwifi.txt');
const RED = Number(process.env.RED_MS || 15000);
let H = null; const r = {}, v = r.v = {};
const camino = (P) => P.evaluate(() => { const c = window.bleInterface.calls.call; return c && c.state === 'active' ? c.camino || '' : null; });
// Mi medida y lo que dice el otro del Wi-Fi, fijos en `g` ('' = lo que mida de verdad)
const fija = (P, g) => P.evaluate((g) => {
  const k = window.bleInterface.calidad; if (!k.__r) k.__r = k.c.rango.bind(k.c);
  k.c.rango = g ? (nx, c, ...x) => (c === 'lan' ? g : k.__r(nx, c, ...x)) : k.__r;
}, g);
// P, con la pieza de verdad y un reloj de mentira: 5 minutos de llamada por un enlace donde la voz va bien y la imagen no
async function parpadeo() {
  const V = await importSrc('ui/voz_bt.js'), M = await importSrc('ui/video_bt.js'), reloj = Date.now, log = console.log, T0 = 1e6, sale = [];
  const una = async (cap, grande) => {
    let now = T0, libre = 0, i = 0, foto = 0; const q = [], cambios = []; Date.now = () => now; console.log = () => {};
    const v = M.crearVideoBt({ cap: () => cap, camara: () => null, cambia: (a) => cambios.push([Math.round((now - T0) / 1000), a]), envia: (b) => {
      while (q.length && q[0].fin <= now) q.shift();
      const con = V.mezclaLee(b).trozos.length, fin = Math.max(libre, now) + (con ? grande : 20); libre = fin; q.push({ t: now, fin });
      return Promise.resolve({ atraso: now - q[0].t });
    } });
    try {
      for (; now < T0 + 300000; now += 5) {
        if (now % 40 === 0) { v.voz(V.armaVoz(3, i, [new Uint8Array(42), new Uint8Array(42)]), now); i += 2; }
        if (now % 20 === 0) { v.toca(now); v.mira(now, true); const nv = M.NIVELES.find((x) => x.lado === v.lado()); if (!v.apagado() && now - foto >= 1000 / nv.fps && v.hueco()) { foto = now; v.imagen(new Uint8Array(Math.round(v.kbps() * 125 / nv.fps))); } }
        await null; await null;
      }
    } finally { Date.now = reloj; console.log = log; }
    return cambios;
  };
  for (const [cap, ms] of [[400, 20], [400, 120], [400, 200], [400, 400], [200, 20], [160, 20], [150, 20], [140, 20]]) {
    const c = await una(cap, ms), veces = c.filter((x) => !x[1]).length; // en 5 minutos: a los 4, 8, 16, 32, 64 y 120 s
    sale.push({ enlace: cap + ' bytes, ' + ms + ' ms con imagen', vuelve: veces, bien: veces <= 6, cuando: c.slice(0, 8).map((x) => x[0] + (x[1] ? ' no' : ' sí')).join(', ') });
  }
  return sale;
}
(async () => {
  if (process.env.SOLO_P) { const p = await parpadeo(); console.log('LLAMADABTWIFI ' + JSON.stringify(p)); process.exit(p.every((x) => x.bien) ? 0 : 1); }
  const sin = { wifi: null };
  H = await callHarness({ buildDir: path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), names: ['A', 'B'], shots: '', nativo: { A: sin, B: sin } });
  const { A, B } = H.P, los = [A, B], red = (w) => ['A', 'B'].forEach((n) => H.nat[n].setWifi(w));
  await H.pair('A', 'B');
  for (const P of los) await P.evaluate(() => { window.bleInterface.calls.p2p.ready = () => false; }); // como Katy: sin internet entre los dos, la conexión directa no tapa el fallo
  const todos = async (q) => (await Promise.all(los.map(camino))).every((x) => x === q);
  const vuelta = async (g) => {
    red(null); await sleep(2500); for (const P of los) await fija(P, g);
    const x = { llama: await H.call('A', 'B', { voice: true }) }; x.bt = await waitFor(() => todos('ble'), 20000);
    await sleep(3000); red('casa'); x.wifi = await waitFor(() => todos('lan'), RED); x.caminos = await Promise.all(los.map(camino));
    x.sigue = await todos('lan') || g === 'm'; await H.hangAll(); await sleep(1500); return x;
  };
  v.W = await vuelta(''); r.W = v.W.bt !== null && v.W.wifi !== null && v.W.sigue;
  v.I = await vuelta('i'); r.I = v.I.bt !== null && v.I.wifi !== null && v.I.sigue;
  v.M = await vuelta('m'); r.M = v.M.bt !== null && v.M.wifi === null; for (const P of los) await fija(P, '');
  v.P = await parpadeo(); r.P = v.P.every((x) => x.bien);
  v.fallos = H.logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 3); r.E = !v.fallos.length;
  console.log('LLAMADABTWIFI ' + JSON.stringify(r)); fs.writeFileSync(LOG, H.logs.join('\n')); await H.close(); process.exit(0);
})().catch((e) => { console.log('LLAMADABTWIFI ERROR ' + String(e && e.stack || e).slice(0, 600) + ' ' + JSON.stringify(r)); if (H) fs.writeFileSync(LOG, H.logs.join('\n')); process.exit(1); });
