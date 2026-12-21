// P5·S5 (#12, CONF validador p4, 20-12): la comprobación de la Wi-Fi local ('lv' número cifrado → 'lw' respuesta) tras el corte del
// protocolo 1 (E1_CUTOFF_MS, se decide AL RECIBIR): un 'lv' o 'lw' en el protocolo 1 (sin firma ni anti-repetición) se rechaza sin
// abrirlo, no se contesta y el enlace NO queda comprobado; antes del corte el mismo paquete llega a abrirse (aquí falla por mal formado,
// no por el corte). El 'lv'/'lw' del protocolo 2 tras el corte lo prueba lanverify.js (empareja y comprueba con la fecha real, > corte).
// Uso: node lane1corte.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const r = { prueba: 'lane1corte' }, fallos = [];
  const ok = (k, v, info) => { r[k] = v; if (v !== true) fallos.push(k + (info ? ' ' + String(info).slice(0, 300) : '')); };
  const warns = [], ow = console.warn, ol = console.log;
  global.window = global.window || {};
  console.warn = (...a) => warns.push(a.map(String).join(' ')); console.log = () => {};
  try {
    const { LanLink } = await importSrc('ui/lan.js');
    const NX = 'nx1e5lan01', ME = 'nx1e5lan00', E1 = 'aaaaaaaaaaaaaaaaaaaaaa==:bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
    const mk = () => {
      const lan = new LanLink({ localNexoId: ME, ackSystem: { _target: () => ({ proto: 2, nx: NX, key: 'k' }) } });
      const sent = []; lan._raw = (nx, o) => { sent.push(o); return Promise.resolve(); };
      lan.links.set(NX, { up: true, verified: false, nonce: 'n0', verifyAt: Date.now() });
      return { lan, sent, l: lan.links.get(NX) };
    };
    const lv = (lan) => lan._onMessage({ nx: NX, content: JSON.stringify({ v: 1, type: 'lv', from: NX, to: ME, id: 'lv1', c: E1 }) });
    const lw = (lan) => lan._onMessage({ nx: NX, content: JSON.stringify({ v: 1, type: 'lw', from: NX, to: ME, id: 'lw1', re: 'lv0', c: E1 }) });
    global.window.NEXO_E1_CUTOFF = Date.now() - 1000;
    warns.length = 0; const a = mk(); await lv(a.lan);
    ok('corte_lv_e1_no_se_contesta', a.sent.length === 0 && warns.some((w) => /Comprobación de nx1e5lan01 ilegible: Protocolo 1 retirado/.test(w)), JSON.stringify(warns));
    warns.length = 0; const b = mk(); await lw(b.lan);
    ok('corte_lw_e1_no_comprueba', b.l.verified === false && warns.some((w) => /Respuesta de nx1e5lan01 ilegible: Protocolo 1 retirado/.test(w)), JSON.stringify(warns));
    global.window.NEXO_E1_CUTOFF = Date.now() + 86400000;
    warns.length = 0; const c = mk(); await lv(c.lan);
    ok('antes_del_corte_llega_a_abrirse', c.sent.length === 0 && warns.length > 0 && !warns.some((w) => /retirado/.test(w)), JSON.stringify(warns));
    delete global.window.NEXO_E1_CUTOFF;
  } catch (e) { fallos.push('error ' + (e && e.stack)); }
  console.warn = ow; console.log = ol;
  r.resultado = fallos.length ? 'FALLO' : 'OK'; if (fallos.length) r.fallos = fallos;
  console.log('LANE1CORTE ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})();
