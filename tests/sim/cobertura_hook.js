// PROTOCOLO DE ZONA, paquete 1 (dueño 09-12 ~22:50, docs/parches/protocolo_zona.md): MAPA MEDIDO de qué código de la app ejecuta
// cada prueba. Se carga en cada proceso de Node de una prueba con NODE_OPTIONS=--require (solo si NX_COB_DIR está puesto: ci.js lo
// pone con CI_COBERTURA=1, el CI en cada batería completa). Mide con el perfilador de V8 en modo «binario» (sin contar llamadas).
// v2 (11-12, docs/parches/zona_bloques_11-12.md): también por BLOQUES (detailed: true, sigue binario): una línea dentro de un `if` que
// casi nadie toma ya no elige las ~300 pruebas que ejecutan la función. Coste: algo más de tiempo en el CI (se mide en el primer run).
//  · JSDOM: el bundle corre en este mismo proceso (vm) → sus funciones salen en la cobertura del proceso.
//  · Chromium (playwright): cada página nueva abre su perfilador por CDP; se recoge al cerrar el navegador.
// Al salir escribe NX_COB_DIR/<pid>_<azar>.json = { prueba, scripts: { 'app.<hash>.chunk.js': [[inicio, nombre, [[ini, fin] de cada bloque NO corrido]?] de cada función ejecutada] } }.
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
      // 15-12: también los src/ importados por la ruta del repo (import('../../src/…'), sin carpeta builds/<x>/): antes esas pruebas no dejaban rastro y salían «fuera del mapa»
      const ms = (/node_modules/.test(s.url || '') ? null : /\/(?:builds\/[^/]+\/)?(src\/.+\.js)$/.exec(s.url || ''));
      const m = ms ? [null, ms[1]] : BUNDLE.exec(s.url || '');
      if (!m) continue;
      const map = vistos[m[1]] || (vistos[m[1]] = new Map());
      for (const f of s.functions || []) {
        if (!(f.ranges && f.ranges[0] && f.ranges[0].count > 0)) continue;
        // v2 (11-12, zona por BLOQUES): los trozos de la función que NO corrieron (count 0). Cada toma solo cuenta lo de su ventana, así
        // que lo «no corrido» final es lo que no corrió en NINGUNA toma (intersección).
        const sin = f.ranges.slice(1).filter((r) => r.count === 0).map((r) => r.startOffset + ':' + r.endOffset);
        const prev = map.get(f.ranges[0].startOffset);
        map.set(f.ranges[0].startOffset, { nombre: f.functionName || '', sin: prev ? prev.sin.filter((x) => sin.includes(x)) : sin });
      }
    }
  };
  let ses = null;
  try {
    const inspector = require('inspector');
    ses = new inspector.Session();
    ses.connect();
    ses.post('Profiler.enable');
    ses.post('Profiler.startPreciseCoverage', { callCount: false, detailed: true });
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
            await cdp.send('Profiler.startPreciseCoverage', { callCount: false, detailed: true });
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
    for (const k of Object.keys(vistos)) if (vistos[k].size) scripts[k] = [...vistos[k]].map(([ini, v]) => (v.sin.length ? [ini, v.nombre, v.sin.map((x) => x.split(':').map(Number))] : [ini, v.nombre])).sort((a, b) => a[0] - b[0]);
    if (!Object.keys(scripts).length) return;
    try {
      fs.mkdirSync(DIR, { recursive: true });
      fs.writeFileSync(path.join(DIR, process.pid + '_' + Math.random().toString(36).slice(2, 8) + '.json'),
        JSON.stringify({ prueba: process.env.NX_COB_PRUEBA || path.basename(process.argv[1] || ''), scripts }));
    } catch (e) { /* disco: la prueba no se toca */ }
  });
}
