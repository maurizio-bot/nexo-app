// F10 (16-12) — PRUEBA DE UNIDAD «roja antes»: el reintento de un envío (a) NACE al enviar/al reencontrar el pendiente, sin chat pintado, con la hora
// del mensaje (reiniciar la app no da otras 24 h), y (b) «Intentar ya» también en GRUPOS: reenvía solo a miembros SIN acuse que siguen en el
// grupo (quien salió no recibe), con la copia de siempre (mismo id gm…_nx → el otro lado deduplica). Casos límite (FOCO 10): app muerta/cola
// acumulada (job con t0 viejo), miembro que salió, miembro ya entregado, sin red (solo avisa; el camino decide).
'use strict';
const { importSrc } = require('./srcmod');
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!doctype html><body></body>', { url: 'https://localhost/' });
global.window = dom.window; global.document = dom.window.document; global.localStorage = dom.window.localStorage;
for (const k of ['navigator', 'HTMLElement', 'Node', 'CustomEvent', 'Event', 'MutationObserver', 'IntersectionObserver', 'getComputedStyle']) { try { if (!(k in global)) global[k] = dom.window[k]; } catch (e) { /* */ } }
const fs = require('fs'), path = require('path');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const fallos = [], chk = (c, m) => { if (!c) fallos.push(m); };
  const E = await importSrc('ui/envio_estado.js');
  chk(typeof E.envioNace === 'function', 'a0: envio_estado exporta envioNace');
  if (typeof E.envioNace === 'function') {
    const hace = Date.now() - 3 * 3600000;
    E.envioNace('nxamigoa01', 'msg1', hace);
    const jobs = window.__nexoEnvio.jobs;
    chk(jobs.has('msg1'), 'a1: nace el job sin chat pintado');
    chk(jobs.get('msg1') && Math.abs(jobs.get('msg1').t0 - hace) < 5, 'a2: t0 = hora del mensaje (no otras 24 h tras reiniciar)');
    E.envioNace('nxamigoa01', 'msg1', Date.now()); chk(jobs.get('msg1').t0 === hace, 'a3: un segundo nacimiento no pisa el job (sin duplicar con el del render)');
    jobs.forEach((j) => { if (j.timer) clearTimeout(j.timer); }); jobs.clear();
  }
  // (b) grupos
  const llamadas = [], forz = [];
  const gid = 'grabcdefgh';
  window.bleInterface = {
    groups: { st: { gm100: { g: gid, m: { nxaaaaaaaa: 'sent', nxbbbbbbbb: 'delivered', nxcccccccc: 'read', nxdddddddd: 'sending', nxeeeeeeee: 'failed' }, t: Date.now() } },
      get: (id) => (id === gid ? { id: gid, members: ['nxmeme0001', 'nxaaaaaaaa', 'nxbbbbbbbb', 'nxcccccccc', 'nxdddddddd'] } : null) },
    net: { calForzar: (nx, wid) => forz.push(nx + ':' + wid) },
    _avisar: (nx, why) => llamadas.push(nx + ':' + why),
  };
  E.retryNow(gid, 'gm100'); await sleep(80);
  chk(llamadas.includes('nxaaaaaaaa:reintento_manual_grupo') && llamadas.includes('nxdddddddd:reintento_manual_grupo'), 'b1: «Intentar ya» en grupo reenvía a quien no tiene acuse (sent/sending)');
  chk(!llamadas.some((x) => /nxbbbbbbbb|nxcccccccc/.test(x)), 'b2: NO a quien ya recibió (delivered/read)');
  chk(!llamadas.some((x) => /nxeeeeeeee/.test(x)), 'b3: NO a quien salió del grupo (aunque su copia siga en failed)');
  chk(forz.includes('nxaaaaaaaa:gm100_aaaaaaaa'), 'b4: mismo id de copia (gm100_<nx>) → el otro lado deduplica');
  // el gancho del vault y del arranque existen
  const vm = fs.readFileSync(path.join(__dirname, '../../src/vault/vault_messages.js'), 'utf8');
  chk(/vaultAppendMessage[\s\S]{0,900}NEXO_envioNace/.test(vm), 'c1: vaultAppendMessage hace nacer el reintento de un mensaje propio no oculto');
  const bm = fs.readFileSync(path.join(__dirname, '../../src/ui/ble_messages.js'), 'utf8');
  chk(/NEXO_envioNace/.test(bm), 'c2: lo pendiente al arrancar retoma su reintento');
  console.log('ENVIONACE ' + JSON.stringify({ prueba: 'envionace_unit', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('ENVIONACE ' + JSON.stringify({ prueba: 'envionace_unit', resultado: 'FALLO', error: String(e && e.stack || e).slice(0, 500) })); process.exit(1); });
