// F-132 (ALTA, dueño 23-12): dentro de Nexbeat, la llamada o videollamada entrante ocupa TODA la pantalla, haya lo que haya abierto: un chat,
// Ajustes o una hoja encima de Ajustes. Antes la pantalla de llamada iba por debajo de esas hojas (z-index menor): sonaba y no se veía.
// Llamadas de verdad en Chromium, A llama a B. En cada caso se mira qué hay de verdad bajo el dedo en 15 puntos de la pantalla y en
// Contestar y Rechazar. Al contestar sigue a la vista; al terminar, lo que había abierto sigue abierto. También la de grupo.
// Uso: node llamadacubre.js <dir_build>   (AV_SHOTS=<carpeta>: capturas)
'use strict';
const path = require('path');
const { callHarness, click, waitFor, clickRowNamed, calls, sleep } = require('./callharness');
const buildDir = path.resolve(process.argv[2]);
const SHOTS = process.env.AV_SHOTS || '';

// Cuántos puntos de la pantalla NO son de la llamada, y qué se ve en el primero
const tapado = (page, id) => page.evaluate((sid) => {
  const W = innerWidth, H = innerHeight, scr = document.getElementById(sid); if (!scr) return { sin_pantalla: true };
  const pts = []; for (const x of [0.08, 0.5, 0.92]) for (const y of [0.04, 0.25, 0.5, 0.75, 0.96]) pts.push([W * x, H * y]);
  scr.querySelectorAll('.call-accept,.call-reject,.gc-accept,.gc-reject').forEach((b) => { const q = b.getBoundingClientRect(); pts.push([q.left + q.width / 2, q.top + q.height / 2]); });
  const mal = pts.map(([x, y]) => document.elementFromPoint(x, y)).filter((e) => !e || !scr.contains(e));
  const top = (e) => { while (e && e.parentElement && e.parentElement !== document.body) e = e.parentElement; return e ? e.id || e.className || e.tagName : 'nada'; };
  return { puntos: pts.length, ajenos: mal.length, encima: mal.length ? top(mal[0]) : '' };
}, id);

(async () => {
  const r = { prueba: 'llamadacubre', casos: {} };
  const H = await callHarness({ buildDir, names: ['A', 'B'], shots: SHOTS });
  const { P, logs } = H;
  if (!(await H.pair('A', 'B'))) { console.log('LLAMADACUBRE ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await H.wifiAll();
  await clickRowNamed(P.A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(600);
  const suena = (p) => waitFor(async () => (await calls(p)).uno === 'ringing', 20000);
  const abre = {
    chat: () => clickRowNamed(P.B, '#main-contacts-list .ble-contact-row', 'A'),
    ajustes: async () => { await P.B.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ui:profile'))); await sleep(400); await click(P.B, '#nexo-open-settings'); await sleep(500); },
    hoja_sobre_ajustes: async () => { await click(P.B, '#nexo-about-thanks'); await sleep(500); }, // z máximo: el caso más duro
  };
  const sigue = { chat: () => true, ajustes: () => !!document.getElementById('nexo-settings-sheet'), hoja_sobre_ajustes: () => !!document.getElementById('nexo-thanks') };
  for (const [caso, video] of [['chat', false], ['ajustes', true], ['hoja_sobre_ajustes', false]]) {
    const c = r.casos[caso] = {};
    await abre[caso]();
    await click(P.A, video ? '#nexo-video-btn' : '#nexo-call-btn');
    c.suena_s = await suena(P.B); await sleep(700);
    c.sonando = await tapado(P.B, 'nexo-call-screen');
    if (SHOTS) await P.B.screenshot({ path: path.join(SHOTS, 'dentro_' + caso + '.png') });
    await click(P.B, '#nexo-call-screen .call-accept');
    c.activa_s = await waitFor(async () => (await calls(P.B)).uno === 'active', 20000); await sleep(700);
    c.en_curso = await tapado(P.B, 'nexo-call-screen');
    // el selector de «Agregar» sale por encima de la llamada
    await click(P.B, '#nexo-call-screen .call-add'); await sleep(400);
    c.selector_a_la_vista = await P.B.evaluate(() => { const o = document.getElementById('nexo-contact-picker'), e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!o && o.contains(e); });
    await P.B.evaluate(() => { const o = document.getElementById('nexo-contact-picker'); if (o) o.remove(); });
    await H.hangAll(); await sleep(1900);
    c.sigue_abierto = await P.B.evaluate(sigue[caso]);
  }
  // Grupo: suena con la hoja abierta (el estado que da group_call.js al sonar)
  r.grupo = await P.B.evaluate(() => {
    const bi = window.bleInterface, me = bi.localNexoId, otro = 'nexo-' + '1'.repeat(8);
    const st = { state: 'ringing', gid: 'g1', host: otro, members: [me, otro], legs: [], video: true };
    window.__gc = bi.gcall; bi.gcall = { gc: st, state: () => st, videoViews: () => ({}), accept() {}, reject() {}, hangup() {}, mute() {} };
    window.dispatchEvent(new CustomEvent('nexo:gcallRing', { detail: { from: otro, gid: 'g1' } })); return true;
  });
  await sleep(700); r.grupo = await tapado(P.B, 'nexo-gcall-screen');
  if (SHOTS) await P.B.screenshot({ path: path.join(SHOTS, 'dentro_grupo.png') });
  r.errores = logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 5);
  const limpio = (t) => !!t && t.puntos >= 15 && t.ajenos === 0;
  const ok = Object.values(r.casos).every((c) => limpio(c.sonando) && limpio(c.en_curso) && c.selector_a_la_vista && c.sigue_abierto) && limpio(r.grupo) && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('LLAMADACUBRE ' + JSON.stringify(r));
  await H.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
