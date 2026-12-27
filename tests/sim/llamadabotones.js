// F-231 (dueño 27-12: «me la paso jugando con los botones de pantalla completa, pantalla reducida, o salir, entrar a la app… al último, cuando
// vuelvo a entrar y pongo pantalla completa, ya no aparecen los botones abajo»). Videollamada de verdad en Chromium, con toques de verdad (el ratón,
// en su sitio de la pantalla: llamadamini.js toca el marco de la llamada y no la imagen, por eso no lo vio):
//  N  toque en la imagen grande: la barra se esconde y vuelve;
//  I  toque en la imagen pequeña: se cambian, y la barra sigue como estaba; después, tocar la grande la esconde y la vuelve a sacar;
//  V  otra vez la pequeña (cada una en su sitio): lo mismo;
//  M  tres veces salir a la ventanita y volver, cambiando las imágenes entre medias: la mini se abre con la barra, y al esconderse sola, un toque la saca;
//  B  igual con la llamada minimizada en la barra de arriba;
//  C  si Android corta el toque de la pequeña (pointercancel), no se cambian; arrastrarla tampoco las cambia ni toca la barra.
// La barra vale si Colgar está entero en la pantalla y nada lo tapa. Uso: node llamadabotones.js <dir_build>
'use strict';
const path = require('path');
const { callHarness, waitFor, sleep } = require('./callharness');
(async () => {
  const buildDir = path.resolve(process.argv[2]), r = { prueba: 'llamadabotones', build: path.basename(buildDir) };
  const H = await callHarness({ buildDir, names: ['A', 'B'] }), p = H.P.A;
  const di = () => { r.resultado = Object.keys(r).every((k) => typeof r[k] !== 'boolean' || r[k]) && !r.error ? 'OK' : 'FALLO'; console.log('LLAMADABOTONES ' + JSON.stringify(r)); };
  try {
    if (!(await H.pair('A', 'B'))) throw new Error('no empareja');
    await H.wifiAll(); await H.call('A', 'B', { voice: false });
    if ((await waitFor(() => p.evaluate(() => { const e = document.getElementById('nexo-call-screen'); return !!e && e.classList.contains('nc-live') && window.bleInterface.calls.remoteVideoLive(); }), 20000)) === null) throw new Error('sin videollamada');
    const barra = () => p.evaluate(() => {
      const e = document.getElementById('nexo-call-screen'), b = e.querySelector('.call-hangup'), q = b && b.getBoundingClientRect(); if (!q || e.classList.contains('nc-hide')) return false;
      const t = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2);
      return q.width > 1 && q.top >= 0 && q.bottom <= innerHeight && parseFloat(getComputedStyle(e.querySelector('.nc-bottom')).opacity) > 0.5 && !!t && b.contains(t);
    });
    const hay = async (si) => (await waitFor(async () => (await barra()) === si, 2500)) !== null;
    const grande = async () => { await p.mouse.click(190, 400); await sleep(700); };
    const chica = () => p.evaluate(() => { const n = document.querySelector('#nexo-call-screen .nc-pip'), q = n.getBoundingClientRect(); return { x: q.left + q.width / 2, y: q.top + q.height / 2, mia: n.classList.contains('call-local-video') }; });
    const cambia = async () => { const c = await chica(); await p.mouse.click(c.x, c.y); await sleep(700); return (await chica()).mia !== c.mia; };
    const pon = async (si) => { if ((await barra()) !== si) await grande(); return hay(si); };
    const vaYviene = async () => { const a = await pon(true); await grande(); const b = await hay(false); await grande(); return a && b && await hay(true); };
    r.N_toque = await vaYviene();
    r.I_cambia = await cambia(); r.I_barra_igual = await barra(); r.I_toque = await vaYviene();
    r.V_cambia = await cambia(); r.V_barra_igual = await barra(); r.V_toque = await vaYviene();
    const sola = async () => { await p.evaluate(() => document.getElementById('nexo-call-screen').classList.add('nc-hide')); await sleep(400); await grande(); return hay(true); }; // como a los 5 s
    r.M_mini = r.M_abre = r.M_toque = true;
    for (let i = 0; i < 3; i++) {
      await p.setViewportSize({ width: 211, height: 375 }); await p.evaluate(() => window.__nexoPipChanged(true)); await sleep(500);
      await p.setViewportSize({ width: 384, height: 830 }); await p.evaluate(() => window.__nexoPipChanged(false)); await sleep(500);
      const m = await p.evaluate(() => { const e = document.getElementById('nexo-call-screen'), q = e.getBoundingClientRect(); return e.classList.contains('nc-appmini') ? { x: q.left + q.width / 2, y: q.top + q.height / 2 } : null; });
      if (!m) { r.M_mini = false; break; }
      await p.mouse.click(m.x, m.y); await sleep(900);
      r.M_abre = r.M_abre && await hay(true); r.M_toque = r.M_toque && await sola(); await cambia(); r.M_toque = r.M_toque && await sola();
    }
    r.B_abre = r.B_toque = true;
    for (let i = 0; i < 2; i++) {
      await pon(true); const f = await p.evaluate(() => { const q = document.querySelector('#nexo-call-screen .nc-min').getBoundingClientRect(); return { x: q.left + 20, y: q.top + 20 }; }); await p.mouse.click(f.x, f.y); await sleep(500);
      await p.mouse.click(120, 26); await sleep(600); r.B_abre = r.B_abre && await p.evaluate(() => { const e = document.getElementById('nexo-call-screen'); return e.checkVisibility() && !document.getElementById('nexo-call-bar'); });
      r.B_toque = r.B_toque && await sola(); await cambia();
    }
    const c0 = await chica(); await pon(true);
    await p.evaluate(() => { const n = document.querySelector('#nexo-call-screen .nc-pip'), q = n.getBoundingClientRect(), o = { bubbles: true, pointerId: 7, clientX: q.left + 20, clientY: q.top + 20 }; n.dispatchEvent(new PointerEvent('pointerdown', o)); n.dispatchEvent(new PointerEvent('pointercancel', o)); });
    await sleep(400); r.C_corta = (await chica()).mia === c0.mia;
    const c1 = await chica(); await p.mouse.move(c1.x, c1.y); await p.mouse.down(); await p.mouse.move(c1.x - 250, c1.y + 400, { steps: 6 }); await p.mouse.up(); await sleep(700);
    const c2 = await chica(); r.C_arrastra = c2.mia === c1.mia && Math.abs(c2.x - c1.x) + Math.abs(c2.y - c1.y) > 50 && await barra(); r.C_toque = await vaYviene();
  } catch (e) { r.error = String(e && e.message).slice(0, 200); }
  di(); await H.close().catch(() => {}); process.exit(r.resultado === 'OK' ? 0 : 1);
})();
