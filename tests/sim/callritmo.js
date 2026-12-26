// F-210 (26-12): el diagnóstico de la llamada escribía 3 líneas cada 5 s (~830 en 23 min). Ahora se mira cada 5 s y se escribe una tanda por minuto,
// o en el momento si algo cambia o va mal. Con el reloj de la prueba (sin esperas). Uso: node callritmo.js <dir_build>
'use strict';
const path = require('path'), fs = require('fs');
(async () => {
  const base = path.resolve(process.argv[2] || path.join(__dirname, 'builds/wip')), r = {};
  const { importSrc, buildDir } = require('./srcmod'); const dir = buildDir || base;
  let R = null; try { R = await importSrc('ui/call_ritmo.js'); } catch (e) { /* versión anterior */ }
  const calls = fs.readFileSync(path.join(dir, 'src/ui/calls.js'), 'utf8');
  r.lo_usa = /self\._diagRitmo\(cc\)/.test(calls) && !/self\._diag\(cc, ''\)/.test(calls);
  if (R) {
    const c = { video: true, peerCam: 'on', peerMic: 'on' }, st = { sent: 0, got: 0, gotV: 0, bad: 0 };
    const v = { cam: 'on', track: 'live', enc: 'configured', dec: 'configured', frames: 0, decoded: 0 }, m = { ctx: 'running', codec: 'opus', mic: 'on', video: v };
    let t = 0; const salen = []; let ecos = 0;
    const paso = (voz = 100) => { t += 5000; st.sent += 100; st.got += voz; st.gotV += 75; v.frames += 75; v.decoded += 75; const q = R.tocaDiag(c, t, R.claveDiag(c, m, st, 'p2p:x')); if (q === 'si') salen.push(t); if (q === 'eco') ecos++; return q; };
    for (let i = 0; i < 276; i++) paso(); // 23 min en calma
    r.tandas = salen.length; r.una_por_minuto = salen.length >= 22 && salen.length <= 25; r.eco_antes = ecos >= 21;
    paso(); const n = salen.length;
    r.voz_que_no_llega = paso(0) === 'si'; r.vuelve = paso() === 'si';
    v.cam = 'retry'; r.camara = paso() === 'si'; v.cam = 'on'; paso();
    v.decErr = 1; r.fallo_de_imagen = paso() === 'si'; r.en_calma_otra_vez = paso() !== 'si'; r.cambios = salen.length - n;
  }
  const ok = ['lo_usa', 'una_por_minuto', 'eco_antes', 'voz_que_no_llega', 'vuelve', 'camara', 'fallo_de_imagen', 'en_calma_otra_vez'].every((k) => r[k] === true);
  console.log('CALLRITMO ' + JSON.stringify(Object.assign({ prueba: 'callritmo' }, r, { resultado: ok ? 'OK' : 'FALLO' }))); process.exit(ok ? 0 : 1);
})();
