// D1b resto (plan de diagnóstico 13-12 §3): lo que el desarrollador lee y pide.
//   G1 «Copiar los nuevos» agrupado por firma (src/core/diag/agrupar.js): 3 diagnósticos de la misma firma → el más reciente entero y
//      los otros 2 en una línea cada uno; los sin firma, enteros y por separado; el texto total mucho menor que pegarlos todos;
//   G2 lo conectado: autoDiagInboxText usa agruparPorFirma; el desarrollador pide el completo con {req:1, crudo:1}
//      (autoDiagPedirCrudo, expuesto en __nexoAutoDiag.pedirCrudo); el probador solo lo atiende si viene del desarrollador, y entonces
//      arma con crudo (40 KB), no lo silencia por firma abierta ni espera el hueco de 10 min.
//   G3 eventos v2 ENL+/ENL- (diag_v2.cambiosEnlace, desde _rutaElegir): la primera vuelta solo anota; un camino que sube → ENL+;
//      uno que baja → ENL- con cuánto estuvo arriba; sin cambio, nada; lo conectado en ble_startup.
// Contraprueba: el código de antes (sin agrupar.js) no compila esta prueba → FALLO.
// Uso: node diagagrupa.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const { agruparPorFirma, firmaDeTexto } = await importSrc('core/diag/agrupar.js');
  const r = { prueba: 'diagagrupa' };
  const relleno = 'x'.repeat(12000);
  const diag = (firma) => 'NEXO diagnóstico AUTOMÁTICO · síntoma: zombi · build 3331\nNEXO ID: nx1n36c283\nBuild: 3331\nfirma: ' + (firma ? firma + ' ×4 (silenciar): algo' : 'ninguna conocida') + '\n' + relleno;
  const e = (i, firma, sym) => ({ from: 'nx0000000' + i, at: Date.UTC(2026, 11, 13, 10, 10 - i), sym: sym || 'zombi', info: '', build: '3331', text: diag(firma) });
  const lista = [e(1, 'enlace_repetido_bucle'), e(2, ''), e(3, 'enlace_repetido_bucle', 'reintentos'), e(4, 'gatt_133'), e(5, 'enlace_repetido_bucle'), e(6, '')];
  const txt = agruparPorFirma(lista), todos = lista.reduce((n, x) => n + x.text.length, 0);
  const enteros = (txt.match(/x{12000}/g) || []).length;
  r.G1_firma_leida = firmaDeTexto(lista[0].text) === 'enlace_repetido_bucle' && firmaDeTexto(lista[1].text) === '';
  r.G1_enteros = enteros; // 1 por la firma repetida + 1 gatt_133 + 2 sin firma = 4 (antes 6)
  r.G1_agrupado = enteros === 4 && /##### FIRMA enlace_repetido_bucle: 3 diagnósticos/.test(txt) &&
    /  · nx00000003 · [^\n]* · reintentos · build 3331\n  · nx00000005 /.test(txt) && txt.indexOf('nx00000001') > txt.indexOf('##### FIRMA') &&
    !/##### FIRMA gatt_133/.test(txt) && txt.length < todos * 0.75;
  r.G1_orden = txt.indexOf('nx00000001') < txt.indexOf('nx00000002') && txt.indexOf('nx00000002') < txt.indexOf('nx00000004');
  // G4 (F-92): una firma GENÉRICA (error de código) no junta causas distintas: dos errores diferentes van enteros; el mismo dos veces, uno y una línea
  const er = (i, info) => Object.assign(e(i, 'error_codigo', 'error'), { info });
  const t4 = agruparPorFirma([er(1, 'x is undefined'), er(2, 'no se pudo leer 77'), er(3, 'x is undefined'), er(4, 'no se pudo leer 912')]);
  r.G4_genericas_por_causa = (t4.match(/x{12000}/g) || []).length === 2 && (t4.match(/##### FIRMA error_codigo: 2 diagnósticos/g) || []).length === 2;
  // G5 (F-92): el síntoma «reintentos» nombra primero al contacto (así se pide también su diagnóstico y se descarta si su versión es vieja)
  r.G5_reintentos_con_contacto = /kind: 'reintentos', info: \(nxR \? nxR \+ ' ' : ''\) \+ self\.type/.test(fs.readFileSync(path.join(buildDir, 'src/ui/chat_stream.js'), 'utf8'));
  // G2 lo conectado
  const ad = fs.readFileSync(path.join(buildDir, 'src/ui/autodiag.js'), 'utf8');
  r.G2_copiar_agrupa = /return agruparPorFirma\(autoDiagInbox\(\)/.test(ad);
  r.G2_pedido_crudo = /export function autoDiagPedirCrudo\(/.test(ad) && /req: 1, crudo: 1/.test(ad) && /pedirCrudo: autoDiagPedirCrudo/.test(ad) &&
    /k\.crudo === 1 && e2e === true && from === autoDiagDevNx\(\) && _crudoConsentido\(from\)/.test(ad) && /fm\.estado === 'silenciar' && !crudo/.test(ad) && /_compose\(kind, info, full, fm, crudo\)/.test(ad) &&
    /!crudo && s\.lastAt/.test(ad);
  // G3 ENL+/ENL-
  const { cambiosEnlace } = await importSrc('core/ruta/diag_v2.js');
  const t0 = Date.UTC(2026, 11, 13, 16, 0, 0), nx = 'nx0abcde12';
  const p1 = cambiosEnlace(nx, undefined, { ble: true, net: true }, t0);
  const p2 = cambiosEnlace(nx, p1.estado, { ble: true, net: true, lan: true }, t0 + 5000);
  const p3 = cambiosEnlace(nx, p2.estado, { net: true, lan: true }, t0 + 65000);
  const p4 = cambiosEnlace(nx, p3.estado, { net: true, lan: true }, t0 + 70000);
  r.G3_lineas = p2.lineas.concat(p3.lineas);
  r.G3_enl = p1.lineas.length === 0 && p2.lineas.length === 1 && p2.lineas[0] === '10:00:05.000 ENL+ ctc=…de12 cam=WL' &&
    p3.lineas.length === 1 && p3.lineas[0] === '10:01:05.000 ENL- ctc=…de12 cam=BT dur=65s' && p4.lineas.length === 0 && p3.estado.lan === t0 + 5000;
  const bs = fs.readFileSync(path.join(buildDir, 'src/ui/ble_startup.js'), 'utf8');
  r.G3_conectado = /_rutaEnl\(this, nx, h\)/.test(bs) && /dv2\.cambiosEnlace\(/.test(bs);
  // F8 (diag 3513): el MOTIVO del corte del Wi-Fi local llega a la línea ENL- (y sin motivo la línea queda como siempre)
  const q1 = cambiosEnlace(nx, p2.estado, { net: true, motivo: { lan: 'silencio 31 s' } }, t0 + 65000), q2 = cambiosEnlace(nx, p2.estado, { net: true }, t0 + 65000);
  const kt = (f) => fs.readFileSync(path.join(__dirname, '../../plugins/nexo-ble/android/src/main/java/com/nexo/ble', f), 'utf8');
  r.F8_motivo_enl = q1.lineas.length === 2 && / ENL- ctc=…de12 cam=WL dur=60s mot=silencio_31_s$/.test(q1.lineas[1]) && q2.lineas.length === 2 && !q2.lineas.some((l) => /mot=/.test(l));
  r.F8_motivo_nativo = /drop\(c, "silencio \$\{quiet \/ 1000\} s"\)/.test(kt('LanHub.kt')) && /fun onDown\(nx: String, motivo: String\)/.test(kt('LanHub.kt')) && /put\("motivo", motivo\)/.test(kt('PluginLan.kt'));
  if (!r.F8_motivo_enl) r.f8l = q1.lineas;
  const ok = ['G4_genericas_por_causa', 'G5_reintentos_con_contacto', 'G1_firma_leida', 'G3_enl', 'F8_motivo_enl', 'F8_motivo_nativo', 'G3_conectado', 'G1_agrupado', 'G1_orden', 'G2_copiar_agrupa', 'G2_pedido_crudo'].every((k) => r[k]);
  r.resultado = ok ? 'OK' : 'FALLO';
  console.log('DIAGAGRUPA ' + JSON.stringify(r));
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.log('DIAGAGRUPA ' + JSON.stringify({ prueba: 'diagagrupa', error: String(e && e.stack || e).slice(0, 500), resultado: 'FALLO' })); process.exit(1); });
