// M9c (docs/CALIDAD_CAMINOS.md; plan §5.7): las medidas del Bluetooth que cuenta el NATIVO (LinkFsm.kt, prueba JVM LinkStatsTest)
// salen en el diagnóstico: de conectado a listo (mediana y máximo), reconexiones por contacto, cortes nuestros de enlaces listos,
// segundos con enlace repetido y congelados. Sin nada contado no sale ninguna línea.
// Uso: node linkstats.js <dir_build>
'use strict';
const { importSrc } = require('./srcmod');

(async () => {
  const { linkStatsLines } = await importSrc('ui/ble_base.js');
  const r = { prueba: 'linkstats' };
  r.vacio_sin_lineas = linkStatsLines({ since: 0, readyMs: [], reconn: {}, cuts: {}, dupS: {}, frozen: {} }).length === 0 && linkStatsLines(null).length === 0;
  const st = { since: new Date(2026, 11, 3, 9, 5).getTime(), readyMs: [700, 1200, 400, 9000], reconn: { nx_bob: [3, 2], nx_eva: [1, 1] },
    cuts: { tope: 1, medio_muerto: 2 }, dupS: { nx_bob: 12 }, frozen: { nx_eva: 2 } };
  const t = linkStatsLines(st, (nx) => nx.slice(3)).join('\n');
  r.texto = t;
  r.desde = /desde 09:05/.test(t);
  r.hasta_listo = /de conectado a listo: mediana 1\.2 s, máx 9 s \(4 veces\)/.test(t);
  r.reconexiones = /reconexiones \(< 10 min\): 4 · bob 3 \(máx 2\/min\) · eva 1/.test(t);
  r.cortes = /cortes nuestros de enlaces listos: 3 \(medio muerto 2, tope 1\)/.test(t);
  r.repetido = /enlace repetido: 12 s \(bob 12 s\)/.test(t);
  r.congelados = /congelados ahora: eva ×2/.test(t);
  // M1c: los escaneos de todo el proceso (ScanHub) salen en una línea; sin escaneos ni esperas, no. Paso B: las peticiones que esperaron su
  // turno (las arranca el plan después), quién pide ahora y si hay transferencia
  const t2 = linkStatsLines({ scan: { en30: 2, max30: 4, porHora: 37, negados: 3, ultimoNo: 'bandeja: cupo 4/30 s', porQuien: { calendario: 30, bandeja: 7 }, bloqueo: '', piden: 'CALENDARIO,BANDEJA', xfer: true } }).join('\n');
  r.escaneos = /escaneos \(todo el proceso\): 2 en 30 s, máx 4 · 37 en la última hora \(calendario 30, bandeja 7\) · esperaron su turno 3 \(último: bandeja: cupo 4\/30 s\) · piden ahora: calendario,bandeja · con transferencia/.test(t2);
  // F-92 C33: los escaneos de TODO el día y su máximo, también en el resumen diario
  const dia = { scan: { en30: 0, max30: 4, porHora: 0, negados: 0, hoy: 61, hoyMax: 4 } };
  const cmp = (await importSrc('ui/ble_base.js')).linkStatsCompact(dia);
  r.escaneos_del_dia = [dia, cmp].every((x) => /escaneos \(todo el proceso\): hoy 61 \(máx 4 en 30 s\)/.test(linkStatsLines(x).join('\n')));
  // F-BTSINRED-c: lo que gasta buscar contactos sin internet, por día (también en el resumen diario)
  const sinRed = { sinRed: { '2026-12-22': [120, 610], '2026-12-23': [33, 130] } }, T = '12-23 33 escaneos en 130 min · 12-22 120 escaneos en 610 min';
  r.sin_red_por_dia = linkStatsLines(sinRed).join('\n').indexOf(T) >= 0 && linkStatsLines((await importSrc('ui/ble_base.js')).linkStatsCompact(sinRed)).join('\n').indexOf(T) >= 0;
  r.escaneos_vacio = linkStatsLines({ scan: { en30: 0, max30: 0, porHora: 0, negados: 0 } }).length === 0;
  if (!r.escaneos) r.texto2 = t2;
  r.resultado = r.escaneos_del_dia && r.sin_red_por_dia && r.escaneos && r.escaneos_vacio && r.vacio_sin_lineas && r.desde && r.hasta_listo && r.reconexiones && r.cortes && r.repetido && r.congelados ? 'OK' : 'FALLO';
  console.log('LINKSTATS ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('LINKSTATS ' + JSON.stringify({ prueba: 'linkstats', error: String(e && e.stack || e).slice(0, 400), resultado: 'FALLO' })); process.exit(1); });
