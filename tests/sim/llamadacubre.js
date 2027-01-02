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
  const H = await callHarness({ buildDir, names: ['A', 'B'], shots: SHOTS, nativo: { B: { alerts: { notifications: false, fullScreen: false, overlay: false, battery: false }, vendor: 'samsung', alertSticky: ['overlay'] } } });
  const { P, logs } = H;
  if (!(await H.pair('A', 'B'))) { console.log('LLAMADACUBRE ' + JSON.stringify({ resultado: 'FALLO', error: 'no empareja' })); process.exit(1); }
  await H.wifiAll();
  await clickRowNamed(P.A, '#main-contacts-list .ble-contact-row', 'B'); await sleep(600);
  // Los permisos en fila (permisosfila.js), en un Chromium de verdad: a B le falta todo al abrir. Cada paso cabe entero en la
  // pantalla; si suena una llamada a mitad, la llamada va encima y, al terminar, la fila sigue donde estaba
  const foto = async (n) => { if (SHOTS) await P.B.screenshot({ path: path.join(SHOTS, n + '.png') }); };
  const paso = () => P.B.evaluate(() => { const o = document.getElementById('nexo-permisos'); return o ? o.getAttribute('data-paso') : ''; });
  const cabe = () => P.B.evaluate(() => { const o = document.getElementById('nexo-permisos'); return o.scrollHeight <= innerHeight + 1 && o.scrollWidth <= innerWidth + 1 &&
    ['nexo-perm-si', 'nexo-perm-no'].every((id) => { const b = document.getElementById(id), q = b.getBoundingClientRect(); return q.bottom <= innerHeight && document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === b; }); });
  r.permisos = {};
  for (const k of ['notifications', 'fullScreen', 'overlay', 'battery', 'vendor']) {
    const c = r.permisos[k] = { sale: (await waitFor(async () => (await paso()) === k, 12000)) !== null };
    if (!c.sale) break;
    c.cabe = await cabe(); await foto('permiso_' + k);
    if (k === 'overlay') {
      await click(P.A, '#nexo-call-btn');
      c.suena = (await waitFor(async () => (await calls(P.B)).uno === 'ringing', 20000)) !== null; await sleep(700);
      if (!c.suena) { require('fs').writeFileSync(path.join(__dirname, 'last_logs_llamadacubre.txt'), logs.join('\n')); console.log('LLAMADACUBRE ' + JSON.stringify(Object.assign(r, { resultado: 'FALLO', error: 'la llamada no entra' }))); process.exit(1); } // sin llamadas no hay nada más que mirar
      c.llamada = await tapado(P.B, 'nexo-call-screen'); await foto('permiso_con_llamada');
      await click(P.B, '#nexo-call-screen .call-reject'); await H.hangAll(); await sleep(3000);
      c.sigue = (await paso()) === k;
      await click(P.B, '#nexo-perm-si'); await sleep(400); await P.B.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      c.gris = (await waitFor(() => P.B.evaluate(() => !!document.getElementById('nexo-perm-ficha')), 4000)) !== null && await cabe(); await foto('permiso_overlay_gris');
      await click(P.B, '#nexo-perm-no');
    } else { await click(P.B, '#nexo-perm-si'); if (k === 'vendor') { await sleep(200); await click(P.B, '#nexo-perm-no'); } }
  }
  r.permisos.fin = (await waitFor(async () => !(await paso()), 4000)) !== null;
  await H.wifiAll();
  if (SHOTS) {
    await P.B.evaluate(() => window.dispatchEvent(new CustomEvent('nexo:ui:profile'))); await sleep(400); await click(P.B, '#nexo-open-settings'); await sleep(500);
    await P.B.evaluate(() => { const b = document.querySelector('[data-sec="notif"]:not(.nx-set-pane)'); if (b) b.click(); }); await sleep(600); await foto('ajustes_avisos');
    await P.B.evaluate(() => { const b = document.getElementById('nexo-settings-close'); if (b) b.click(); const s = document.getElementById('nexo-settings-sheet'); if (s) s.remove(); const p = document.getElementById('nexo-profile-sheet'); if (p) p.remove(); });
  }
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
    if (caso === 'chat') { // F-291: con la pantalla de llamada a la vista, sin barra arriba; al salir de la app mientras suena, la barra (una); al volver, la pantalla
      const avisos = () => H.nat.B.calls.filter((x) => x.name === 'notifyCall'), ve = (v) => P.B.evaluate((x) => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => x }); document.dispatchEvent(new Event('visibilitychange')); }, v);
      c.sin_barra = avisos().length === 0;
      await ve('hidden'); await sleep(400); c.sale_barra = avisos().length === 1 && avisos()[0].args.salio === true;
      H.nat.B.callShown = false; await ve('visible'); await sleep(600); c.vuelve = avisos().length === 1 && H.nat.B.callShown === true;
    }
    await click(P.B, '#nexo-call-screen .call-accept');
    c.activa_s = await waitFor(async () => (await calls(P.B)).uno === 'active', 20000); await sleep(700);
    c.en_curso = await tapado(P.B, 'nexo-call-screen');
    // con el teléfono bloqueado y sin desbloquearlo, «Agregar» no enseña los contactos
    H.nat.B.opts.locked = true; await click(P.B, '#nexo-call-screen .call-add'); await sleep(400);
    c.bloqueado_sin_contactos = await P.B.evaluate(() => !document.getElementById('nexo-contact-picker')); H.nat.B.opts.locked = false;
    // el selector de «Agregar» sale por encima de la llamada
    await click(P.B, '#nexo-call-screen .call-add'); await sleep(400);
    c.selector_a_la_vista = await P.B.evaluate(() => { const o = document.getElementById('nexo-contact-picker'), e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return !!o && o.contains(e); });
    await P.B.evaluate(() => { const o = document.getElementById('nexo-contact-picker'); if (o) o.remove(); });
    await H.hangAll(); await sleep(1900);
    c.sigue_abierto = await P.B.evaluate(sigue[caso]);
  }
  // Grupo: suena con la hoja abierta (el estado que da group_call.js al sonar)
  // El aviso va callado (la app se abrió sola encima de otra): el tono lo pone la app, también en la de grupo, y se para al acabar
  H.nat.B.opts.callRing = true;
  await P.B.evaluate(() => { const C = window.AudioContext; window.__tonos = []; window.AudioContext = function () { const x = new C(); window.__tonos.push(x); return x; }; });
  r.grupo = await P.B.evaluate(() => {
    const bi = window.bleInterface, me = bi.localNexoId, otro = 'nexo-' + '1'.repeat(8);
    const st = { state: 'ringing', gid: 'g1', host: otro, members: [me, otro], legs: [], video: true };
    window.__gc = bi.gcall; bi.gcall = { gc: st, state: () => st, videoViews: () => ({}), accept() {}, reject() {}, hangup() {}, mute() {} };
    window.dispatchEvent(new CustomEvent('nexo:gcallRing', { detail: { from: otro, gid: 'g1' } })); return true;
  });
  await sleep(700); r.grupo = await tapado(P.B, 'nexo-gcall-screen');
  if (SHOTS) await P.B.screenshot({ path: path.join(SHOTS, 'dentro_grupo.png') });
  r.grupo_tono = (await waitFor(() => P.B.evaluate(() => window.__tonos.some((x) => x.state !== 'closed')), 4000)) !== null;
  const finPrevio = H.nat.B.calls.filter((c) => c.name === 'callScreenDone').length;
  await P.B.evaluate(() => { window.bleInterface.gcall.gc = null; window.bleInterface.gcall.state = () => null; window.dispatchEvent(new CustomEvent('nexo:gcall', { detail: null })); window.dispatchEvent(new CustomEvent('nexo:gcallEnded', { detail: { why: 'hangup' } })); });
  r.grupo_tono_para = (await waitFor(() => P.B.evaluate(() => window.__tonos.every((x) => x.state === 'closed')), 4000)) !== null;
  r.grupo_fin = H.nat.B.calls.filter((c) => c.name === 'callScreenDone').length > finPrevio;
  r.errores = logs.filter((l) => /PAGEERROR/.test(l)).slice(0, 5);
  const limpio = (t) => !!t && t.puntos >= 15 && t.ajenos === 0;
  const rp = r.permisos, permisosOk = rp.fin && ['notifications', 'fullScreen', 'overlay', 'battery', 'vendor'].every((k) => rp[k] && rp[k].sale && rp[k].cabe) && rp.overlay.suena && limpio(rp.overlay.llamada) && rp.overlay.sigue && rp.overlay.gris;
  const ok = Object.values(r.casos).every((c) => limpio(c.sonando) && limpio(c.en_curso) && c.selector_a_la_vista && c.bloqueado_sin_contactos && c.sigue_abierto) && r.casos.chat.sin_barra && r.casos.chat.sale_barra && r.casos.chat.vuelve && permisosOk && limpio(r.grupo) && r.grupo_tono && r.grupo_tono_para && r.grupo_fin && !r.errores.length;
  r.resultado = ok ? 'OK' : 'FALLO';
  require('fs').writeFileSync(path.join(__dirname, 'last_logs_llamadacubre.txt'), logs.join('\n'));
  console.log('LLAMADACUBRE ' + JSON.stringify(r));
  await H.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
