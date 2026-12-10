// PROTOCOLO DE ZONA, paquete 1 (dueño 09-12 ~22:50, docs/parches/protocolo_zona.md): MAPA MEDIDO de qué código de la app ejecuta
// cada prueba. Se carga en cada proceso de Node de una prueba con NODE_OPTIONS=--require (solo si NX_COB_DIR está puesto: ci.js lo
// pone con CI_COBERTURA=1, el CI en cada batería completa). Mide con el perfilador de V8 en modo «binario» (función ejecutada sí/no,
// sin contar llamadas ni bloques): es lo más barato que da V8, para no mover los tiempos de las pruebas.
//  · JSDOM: el bundle corre en este mismo proceso (vm) → sus funciones salen en la cobertura del proceso.
//  · Chromium (playwright): cada página nueva abre su perfilador por CDP; se recoge al cerrar el navegador.
// Al salir escribe NX_COB_DIR/<pid>_<azar>.json = { prueba, scripts: { 'app.<hash>.chunk.js': [[inicio, nombre] de cada función ejecutada] } }.
// cobertura_mapa.js lo convierte en el mapa prueba → archivo de src → funciones.
'use strict';
const DIR = process.env.NX_COB_DIR;
if (DIR) {
  const fs = require('fs');
  const path = require('path');
  const BUNDLE = /\/((?:app|main|vendors)\.[0-9a-f]{8}(?:\.chunk)?\.js)(?:[?#].*)?$/;
  const vistos = {}; // script → Map(inicio de función ejecutada → su nombre)
  const junta = (result) => {
    for (const s of result || []) {
      // el bundle (JSDOM/Chromium) o un módulo de src importado tal cual (srcmod.js: builds/<x>/src/…)
      const ms = /\/builds\/[^/]+\/(src\/.+\.js)$/.exec(s.url || '');
      const m = ms ? [null, ms[1]] : BUNDLE.exec(s.url || '');
      if (!m) continue;
      const map = vistos[m[1]] || (vistos[m[1]] = new Map());
      for (const f of s.functions || []) if (f.ranges && f.ranges[0] && f.ranges[0].count > 0) map.set(f.ranges[0].startOffset, f.functionName || '');
    }
  };
  let ses = null;
  try {
    const inspector = require('inspector');
    ses = new inspector.Session();
    ses.connect();
    ses.post('Profiler.enable');
    ses.post('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
  } catch (e) { ses = null; }

  // Chromium: se envuelve playwright.chromium.launch para que cada página mida desde que nace
  const Module = require('module');
  const load0 = Module._load;
  const envuelto = new WeakSet();
  Module._load = function (req, parent, isMain) {
    const mod = load0.apply(this, arguments);
    if (/playwright/.test(req) && mod && mod.chromium && typeof mod.chromium.launch === 'function' && !envuelto.has(mod.chromium)) {
      envuelto.add(mod.chromium);
      const launch0 = mod.chromium.launch.bind(mod.chromium);
      mod.chromium.launch = async (...a) => {
        const browser = await launch0(...a);
        const sesiones = new Map(), ctxs = new WeakSet(); // página → su perfilador
        // takePreciseCoverage da lo ejecutado desde la última toma: se puede recoger varias veces y se junta todo
        const recoge = async (pages) => {
          for (const p of pages) {
            const cdp = sesiones.get(p);
            if (!cdp) continue;
            try { junta((await cdp.send('Profiler.takePreciseCoverage')).result); } catch (e) { sesiones.delete(p); /* ya cerrada */ }
          }
        };
        // las pruebas cierran página o contexto antes que el navegador (o salen sin cerrar): se recoge antes de cada cierre y cada 15 s
        const ctxNuevo = (ctx) => {
          if (ctxs.has(ctx)) return ctx;
          ctxs.add(ctx);
          ctx.on('page', (p) => { mide(p); }); // las que abre la propia página (ventanas nuevas) se miden al aparecer
          const cp0 = ctx.newPage.bind(ctx);
          ctx.newPage = async (...c) => { const p = await cp0(...c); await mide(p); return p; };
          const cc0 = ctx.close.bind(ctx);
          ctx.close = async (...c) => { await recoge(ctx.pages()); return cc0(...c); };
          return ctx;
        };
        // newPage espera a que la página mida antes de devolverla (si no, el goto de la prueba gana y se pierde el arranque)
        const mide = async (page) => {
          if (sesiones.has(page)) return;
          try {
            ctxNuevo(page.context());
            const cdp = await page.context().newCDPSession(page);
            await cdp.send('Profiler.enable');
            await cdp.send('Profiler.startPreciseCoverage', { callCount: false, detailed: false });
            sesiones.set(page, cdp);
            const pc0 = page.close.bind(page);
            page.close = async (...c) => { await recoge([page]); return pc0(...c); };
          } catch (e) { /* página cerrada o sin CDP: sin mapa de esta */ }
        };
        const nc0 = browser.newContext.bind(browser);
        browser.newContext = async (...b) => ctxNuevo(await nc0(...b));
        const np0 = browser.newPage.bind(browser);
        browser.newPage = async (...b) => { const p = await np0(...b); await mide(p); return p; };
        const close0 = browser.close.bind(browser);
        browser.close = async (...b) => { await recoge([...sesiones.keys()]); return close0(...b); };
        const t = setInterval(() => { recoge([...sesiones.keys()]); }, 15000);
        if (t.unref) t.unref();
        return browser;
      };
    }
    return mod;
  };

  process.on('exit', () => {
    // la sesión del propio hilo contesta en el acto (síncrono): se puede leer dentro de «exit»
    if (ses) { try { ses.post('Profiler.takePreciseCoverage', (err, r) => { if (!err) junta(r.result); }); } catch (e) { /* sin perfilador */ } }
    const scripts = {};
    for (const k of Object.keys(vistos)) if (vistos[k].size) scripts[k] = [...vistos[k]].sort((a, b) => a[0] - b[0]);
    if (!Object.keys(scripts).length) return;
    try {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(path.join(DIR, process.pid + '_' + Math.random().toString(36).slice(2, 8) + '.json'),
        JSON.stringify({ prueba: process.env.NX_COB_PRUEBA || path.basename(process.argv[1] || ''), scripts }));
    } catch (e) { /* disco: la prueba no se toca */ }
  });
}
