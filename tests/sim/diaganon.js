// DECISIÓN 1 del dueño (01-12): en la versión de TIENDA el diagnóstico sale sin nombres ni Nexbeat ID de contactos y grupos (ni la cola
// «…1234»); cada uno es «contacto-A»/«grupo-A» con el mismo alias en todo el texto; solo queda MI ID. A1 IDs, A2 colas, A3 nombres
// (palabra entera, sin tocar palabras que los contienen), A4 grupos, A5 un ID que no es contacto también se tapa, A6 mi ID queda,
// A7 el diagnóstico de verdad (líneas de diag_state con «…1234 (Nombre)») no deja nada, A8 lo conectado: autodiag lo aplica solo en
// la tienda y la pregunta sigue en la cadena del arranque (05-12: salvo durante la bienvenida, que la deja para después del 1.er chat).
// A9 (dueño 13-12, PLAN_DIAGNOSTICO §6): en las APK de GitHub (fuera de la tienda) también sale anonimizado, pero con los 4 últimos
// del ID («…1234» contactos, «g…9012» grupos) para seguir el fallo; sin nombres; mi ID queda. A10 las MAC salen tapadas (las dos versiones).
// Uso: node diaganon.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path');
const { importSrc, buildDir } = require('./srcmod');
(async () => {
  const { anonimizarDiag } = await importSrc('ui/diag_anon.js');
  const r = { prueba: 'diaganon' };
  const me = 'nxmmmmmmm1', ana = 'nxaaaa1234', beto = 'nxbbbb5678', gr = 'grgggg9012';
  const opts = { me, contactos: [{ nx: ana, name: 'Ana López' }, { nx: beto, name: 'Beto' }, { nx: me, name: 'Yo' }], grupos: [{ gr, name: 'Familia' }] };
  const txt = [
    'NEXO DIAGNÓSTICO · ' + me + ' · build 3206',
    '[CALIDAD] ' + ana + ' ble b→i (-87 dBm)',
    '  …1234 (Ana López): hoy 3 enviados · …5678 (Beto): 1',
    'grupo «Familia» (3 miembros) → ' + gr,
    'Mensaje a Beto ok; Betoven no es un contacto; Anabel tampoco',
    '[NET] saludo de nxzzzz0000 (no es contacto)'
  ].join('\n');
  const out = anonimizarDiag(txt, opts);
  r.A1_ids = !out.includes(ana) && !out.includes(beto) && /contacto-A ble b→i/.test(out);
  r.A2_colas = !/…1234|…5678/.test(out);
  r.A3_nombres = !/Ana López|Beto\b/.test(out) && out.includes('Betoven') && out.includes('Anabel');
  r.A4_grupos = !out.includes(gr) && !out.includes('Familia') && /grupo-A/.test(out);
  r.A5_no_contacto = !out.includes('nxzzzz0000');
  r.A6_mi_id = out.includes(me);
  r.A_mismo_alias = (out.match(/contacto-A/g) || []).length >= 2;
  const out2 = anonimizarDiag(txt + '\nGATT 4C:5D:6E:7F:80:91 conectado', Object.assign({ modo: 'cola' }, opts));
  r.A9_cola = !out2.includes(ana) && !out2.includes(beto) && !/Ana López|Beto\b/.test(out2) && out2.includes('Betoven') && !out2.includes('Familia') &&
    !out2.includes(gr) && /…1234 ble b→i/.test(out2) && /g…9012/.test(out2) && !out2.includes('nxzzzz0000') && /…0000/.test(out2) && out2.includes(me) && !/contacto-A/.test(out2);
  r.A10_mac = !/4C:5D:6E:7F/i.test(out2) && /:80:91/.test(out2) && !/4C:5D:6E:7F/i.test(anonimizarDiag('mac 4c:5d:6e:7f:80:91', opts));
  if (!r.A9_cola || !r.A10_mac) r.salida2 = out2;
  if (!['A1_ids', 'A2_colas', 'A3_nombres', 'A4_grupos', 'A5_no_contacto', 'A6_mi_id', 'A_mismo_alias'].every((k) => r[k])) r.salida = out;
  const ad = fs.readFileSync(path.join(buildDir, 'src/ui/autodiag.js'), 'utf8'), mc = fs.readFileSync(path.join(buildDir, 'src/main_chats.js'), 'utf8');
  r.A8_conectado = /modo: _modoAlias\(\) \? 'alias' : 'cola'/.test(ad) && /_salida\(sinUso\(_compose\(kind, info[,)]/.test(ad) && /info: infoOut/.test(ad) &&
    /_salida\('NEXO RESUMEN DIARIO/.test(ad) && /if \(bienvenidaEnCurso\(\) \|\| !autoDiagAskOnce\(sigue\)\) sigue\(\);/.test(mc);
  r.resultado = Object.keys(r).filter((k) => /^A\d|^A_/.test(k)).every((k) => r[k] === true) ? 'OK' : 'FALLO';
  console.log('DIAGANON ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.log('DIAGANON ' + JSON.stringify({ prueba: 'diaganon', resultado: 'FALLO', error: String(e && e.stack || e) })); process.exit(1); });
