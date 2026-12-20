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
  const timers = []; global.setTimeout = (f) => { timers.push(f); return timers.length; }; dom.window.setTimeout = global.setTimeout;
  const correr = () => { const ts = timers.splice(0); ts.forEach((f) => f()); };
  const ui = await importSrc('ui/fenix_aviso_ui.js');
  const capa = (id, z) => { const d = document.createElement('div'); d.id = id; d.style.position = 'fixed'; d.style.inset = '0'; d.style.zIndex = String(z); document.body.appendChild(d); return d; };
  for (const [nom, abrir, id] of [['kw', () => ui.copiaKwPendAviso(), 'nexo-copia-kwpend'], ['pv', () => ui.copiaPinViejoAviso({ guardianes: true }), 'nexo-copia-pinviejo']]) {
    document.body.innerHTML = ''; timers.length = 0;
    const call = capa('nexo-call-screen', 2147483645);
    abrir();
    ok(nom + '_C1_espera_con_otra_capa', !document.getElementById(id), 'salió encima de la llamada');
    call.remove(); correr();
    ok(nom + '_C2_sale_al_quedar_libre', !!document.getElementById(id));
    const av = document.getElementById(id), z = Number(av && av.style.zIndex);
    ok(nom + '_C3_debajo_de_pantallas', z > 0 && z < 2300, 'z=' + z);
    abrir(); correr();
    ok(nom + '_C4_una_sola', document.querySelectorAll('#' + id).length === 1);
  }
  r.fallos = fallos; r.resultado = fallos.length ? 'FALLO' : 'OK';
  console.log('AVISOCALMO ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('AVISOCALMO ' + JSON.stringify({ prueba: 'avisocalmo', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
