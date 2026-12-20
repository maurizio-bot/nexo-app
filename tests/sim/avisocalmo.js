// S#6 CI #3545 rojo (rev/07bdc2c): el aviso «Crea tu PIN de Fénix» (nexo:copia:kwpend) salía solo, en cualquier momento, como capa de
// z-index máximo: la pantalla de llamada que llegaba después quedaba DEBAJO (capas_guard: «#nexo-call-screen debajo de #nexo-copia-kwpend»),
// igual que «Nuevo grupo» o el menú de un mensaje. Un aviso que la app saca sola (sin que el usuario toque nada) espera a que no haya
// otra capa a la vista y va por debajo de las pantallas que se abran después (llamada incluida). Caso hermano: «Cambia tu PIN» (pinviejo).
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'avisocalmo' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + info : '')); };
  const { JSDOM } = require('jsdom');
  const dom = new JSDOM('<!doctype html><body></body>');
  global.window = dom.window; global.document = dom.window.document;
  global.CustomEvent = dom.window.CustomEvent;
  // timers con clearTimeout real (CAMBIOS 14:05 (1): un timer viejo no cancelado sacaba el aviso dos veces)
  let tid = 0; const timers = new Map();
  global.setTimeout = (f) => { tid++; timers.set(tid, f); return tid; }; global.clearTimeout = (i) => { timers.delete(i); };
  dom.window.setTimeout = global.setTimeout; dom.window.clearTimeout = global.clearTimeout;
  const correr = () => { const ts = [...timers.values()]; timers.clear(); ts.forEach((f) => f()); };
  const ui = await importSrc('ui/fenix_aviso_ui.js');
  const capa = (id, z) => { const d = document.createElement('div'); d.id = id; d.style.position = 'fixed'; d.style.inset = '0'; d.style.zIndex = String(z); document.body.appendChild(d); return d; };
  for (const [nom, abrir, id] of [['kw', () => ui.copiaKwPendAviso(), 'nexo-copia-kwpend'], ['pv', () => ui.copiaPinViejoAviso({ guardianes: true }), 'nexo-copia-pinviejo']]) {
    document.body.innerHTML = ''; timers.clear();
    const call = capa('nexo-call-screen', 2147483645);
    abrir();
    ok(nom + '_C1_espera_con_otra_capa', !document.getElementById(id), 'salió encima de la llamada');
    call.remove(); correr();
    ok(nom + '_C2_sale_al_quedar_libre', !!document.getElementById(id));
    const av = document.getElementById(id), z = Number(av && av.style.zIndex);
    ok(nom + '_C3_debajo_de_pantallas', z > 0 && z < 2300, 'z=' + z);
    abrir(); correr();
    ok(nom + '_C4_una_sola', document.querySelectorAll('#' + id).length === 1);
    // C5 (CAMBIOS 14:05 (1)): abrir con capa → quitar capa → abrir (sale) → cerrar («Ahora no») → correr timers → no reaparece
    document.body.innerHTML = ''; timers.clear();
    const c5 = capa('nexo-call-screen', 2147483645); abrir(); c5.remove(); abrir();
    const a5 = document.getElementById(id); if (a5) a5.remove();
    correr(); correr();
    ok(nom + '_C5_sin_doble_aviso', !document.getElementById(id), 'el timer viejo lo volvió a sacar');
    // C6 (CAMBIOS 14:05 (2)): capas fijas a pantalla completa invisibles o que no reciben toques (opacity 0, pointer-events none) no tapan
    document.body.innerHTML = ''; timers.clear();
    capa('splash', 5).style.opacity = '0'; capa('shell', 1).style.pointerEvents = 'none';
    abrir();
    ok(nom + '_C6_capa_invisible_no_bloquea', !!document.getElementById(id));
    // C7 (CAMBIOS 14:05 (2)): una capa fija permanente no lo deja esperando sin fin: tras el tope sale igual, debajo (z 1000)
    document.body.innerHTML = ''; timers.clear();
    capa('fija', 10); abrir();
    for (let i = 0; i < 10 && !document.getElementById(id); i++) correr();
    const a7 = document.getElementById(id);
    ok(nom + '_C7_tope_sale_debajo', !!a7 && Number(a7.style.zIndex) === 1000, a7 ? 'z=' + a7.style.zIndex : 'nunca salió');
  }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('AVISOCALMO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('AVISOCALMO ' + JSON.stringify({ prueba: 'avisocalmo', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
