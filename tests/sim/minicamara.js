// F-265 (dueño 28-12: «al hacer la videollamada miniatura se corta la cámara y el otro dispositivo dice cámara no disponible… debe seguir funcionando igual»)
//  S  miniatura del sistema (al salir de la app)   F  la mini que flota dentro de Nexbeat, al volver   B  minimizada en la barra
// En las tres, con la cámara puesta: al otro le siguen llegando imágenes NUEVAS mías, a ritmo normal, y no lee «Su cámara no está disponible».
// Uso: node tests/sim/zona.js minicamara.js
'use strict';
const path = require('path'), fs = require('fs');
const { callHarness, waitFor, media1, sleep } = require('./callharness');
const FULL = { width: 384, height: 830 }, PIP = { width: 132, height: 236 };
(async () => {
  const H = await callHarness({ buildDir: path.resolve(process.argv[2]), names: ['A', 'B'], shots: '' }), { P, nat } = H, r = {}, v = r.v = {};
  await H.pair('A', 'B'); await H.wifiAll(); v.llama = await H.call('A', 'B', {});
  await waitFor(async () => (await media1(P.B)).video_recibido > 20, 15000);
  const mira = async (n) => {
    const a = (await media1(P.B)).video_recibido, t = []; for (let i = 0; i < 10; i++) { await sleep(1000); t.push(await P.B.evaluate(() => { const c = window.bleInterface.calls.call; return c && c.peerCam; })); }
    const b = (await media1(P.B)).video_recibido, m = await media1(P.A); v[n] = { imgs_s: (b - a) / 10, cam: Array.from(new Set(t)).join(), mia: m.camara }; return (b - a) / 10 >= 4 && v[n].cam === 'on';
  };
  const pip = async (on) => { nat.A.pipNow = on; await P.A.setViewportSize(on ? PIP : FULL); await P.A.evaluate((on) => window.__nexoPipChanged(on), on); await sleep(600); };
  r.antes = await mira('antes'); await pip(true); r.S = await mira('S'); await pip(false); r.F = await mira('F');
  await P.A.evaluate(() => { const e = document.getElementById('nexo-call-screen'); if (e && e.classList.contains('nc-appmini')) e.click(); }); await sleep(600);
  await P.A.evaluate(() => { const x = document.querySelector('#nexo-call-screen .nc-min'); if (x) x.click(); }); await sleep(600);
  v.barra = await P.A.evaluate(() => document.getElementById('nexo-call-screen').classList.contains('nc-minimized')); r.B = await mira('B') && v.barra;
  v.avisos = H.logs.filter((l) => /Cámara (sin|cortada)|FRENO/.test(l)).slice(0, 6); r.resultado = ['antes', 'S', 'F', 'B'].every((k) => r[k]) ? 'OK' : 'FALLO';
  console.log('MINICAMARA ' + JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, 'last_logs_minicamara.txt'), H.logs.join('\n')); await H.close(); process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('MINICAMARA ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 400) })); process.exit(1); });
