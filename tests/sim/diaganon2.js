// S6 diagnósticos, E-6 (prueba destructiva 3341, frentes 4 y 5: PoC real contra anonimizarDiag) · roja de la red de salida.
// Vectores que se escapaban: ID en MAYÚSCULAS completo, contacto en mayúsculas / sin acentos / saneado / solo el primer nombre, MAC con
// guiones o sin separador, IPv4/IPv6 (también abreviada), correo, teléfono E.164 o con separadores típicos, msg_<13 cifras> (liga
// mensajes entre diagnósticos), un tipo de síntoma con ID. Contraprueba (revisora cond. 1): lo que el dueño necesita SOBREVIVE (marcas de
// tiempo epoch ms y HH:MM:SS, duraciones, RSSI negativos, conteos, sha cortos de build/rama, «Ana» dentro de «banana») y el alias de cada
// ID/MAC/msg es ESTABLE dentro del diagnóstico (mismo alias en todas sus líneas).
//  V1 tienda (alias) y V2 GitHub (cola): 0 fugas de la lista · V3 sobrevive lo de la contraprueba · V4 alias estables
// Uso: node diaganon2.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const { anonimizarDiag } = await importSrc('ui/diag_anon.js');
  const r = { prueba: 'diaganon2' };
  const me = 'nxmmmmmmm1', ana = 'nxaaaa1234', jose = 'nxjjjj7777', gr = 'grgggg9012';
  const opts = { me, contactos: [{ nx: ana, name: 'Ana López' }, { nx: jose, name: 'José Pérez' }], grupos: [{ gr, name: 'Familia' }] };
  const fugas = {
    id_mayus: 'NXAAAA1234', id_mayus_otro: 'NXZZZZ0000', gr_mayus: 'GRGGGG9012',
    contacto_mayus: 'ANA LÓPEZ', sin_acentos: 'Jose Perez', saneado: 'jose_perez', primer_nombre: 'José', primer_sin_acento: 'Jose ',
    mac_guiones: '4C-5D-6E-7F', mac_junta: '4c5d6e7f8091', ipv4: '192.168.1.37', ipv6: '2001:db8::1', ipv6_llena: 'fe80:0:0:0:200:f8ff:fe21:67cf',
    correo: 'ana.lopez@gmail.com', tel_e164: '+525512345678', tel_sep: '55 1234 5678', msgid: 'msg_1797214955123', kind_id: 'zombi_nxaaaa1234'
  };
  const lineas = [
    'NEXO DIAGNÓSTICO · ' + me + ' · build 3358 · rama 61e9a09',
    '[KX] kx de NXAAAA1234 (ANA LÓPEZ) por 4C-5D-6E-7F-80-91 rssi -87 dBm',
    '[ADD] fila «Jose Perez» (jose_perez) visto 3 veces en 1250 ms',
    '[NET] saludo de NXZZZZ0000 desde 192.168.1.37 y 2001:db8::1; fe80:0:0:0:200:f8ff:fe21:67cf',
    'José dijo hola · Jose llegó 12:01:33 · grupo GRGGGG9012',
    'GATT 4c5d6e7f8091 listo en 0,9 s · contacto ana.lopez@gmail.com tel +525512345678 / 55 1234 5678',
    '[ACK] msg_1797214955123 ✓✓ en 2.2 s (t=1797214955999) · otra vez msg_1797214955123 · banana',
    'síntoma zombi_nxaaaa1234 · 14:02:07 · 3 enviados · -64 dBm · sha 934e309'
  ];
  const txt = lineas.join('\n');
  const out = anonimizarDiag(txt, opts), out2 = anonimizarDiag(txt, Object.assign({ modo: 'cola' }, opts));
  const fuga = (o) => Object.keys(fugas).filter((k) => o.toLowerCase().includes(fugas[k].toLowerCase().trim()) && !(k === 'primer_sin_acento' && !/\bJose\b/.test(o)));
  r.V1_fugas = fuga(out); r.V1 = r.V1_fugas.length === 0;
  r.V2_fugas = fuga(out2); r.V2 = r.V2_fugas.length === 0;
  const quedan = ['1797214955999', '12:01:33', '14:02:07', '1250 ms', '0,9 s', '2.2 s', '-87 dBm', '-64 dBm', '3 enviados', '3 veces', '934e309', '61e9a09', 'build 3358', 'banana', me];
  r.V3_perdidos = quedan.filter((q) => !out.includes(q) || !out2.includes(q)); r.V3 = r.V3_perdidos.length === 0;
  // V4: el mismo NX (mayúsculas y minúsculas), la misma MAC (con guiones y junta) y el mismo msg salen con el MISMO alias en todas sus líneas
  const l = out.split('\n');
  const tok = (s) => (s.match(/contacto-[A-Z]+|…[0-9a-z]{4}|msg-[A-Z0-9]+|XX[:-][^\s]+/g) || []);
  r.V4_kx = tok(l[1]); r.V4_sint = tok(l[7]);
  r.V4 = r.V4_kx.length > 0 && r.V4_sint.length > 0 && r.V4_kx[0] === r.V4_sint[0] && (out.match(/msg-[A-Z0-9]+/g) || []).length === 2 && new Set(out.match(/msg-[A-Z0-9]+/g) || []).size === 1;
  // V5 (hermano autodiag.js:157): el TIPO de síntoma sale por la red de salida en todo lo que deja el teléfono (al desarrollador, al
  //     canal de diagnósticos, al pedido emparejado), no solo el texto y el detalle
  const fs = require('fs'), path = require('path');
  const src = (f) => { try { return fs.readFileSync(path.join(__dirname, '../../', f), 'utf8'); } catch (e) { return ''; } };
  const ad = src('src/ui/autodiag.js');
  r.V5_sym_crudo = (ad.match(/(?:nexo_diag'|_store\(\{)[^\n]*sym: kind\b/g) || []).length + (/diagChannelSend\(kind\b/.test(ad) ? 1 : 0); // el historial local «últimos envíos» no sale
  r.V5 = r.V5_sym_crudo === 0 && /symOut = _salida\(kind\)/.test(ad);
  // V6 (anonimizar en el ORIGEN): los registros de «Agregar», de la solicitud de cerca, del nombre recibido y del escaneo nativo no
  //     escriben el nombre (de quien aún no es contacto la red de salida no lo conoce)
  const orig = [['src/ui/ble_send.js', /\[ADD\] Nombre de ' \+ nx \+ ': ' \+ name/], ['src/ui/ble_conn_scan.js', /\[ADD\] Agregar ' \+ _normId\(nexoId\) \+ ' \(' \+ name/],
    ['src/ui/ble_near_req.js', /\[ADD\] Solicitud a ' \+ nx \+ ' \(' \+ \(name/], ['plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginScan.kt', /Device found: \$name/]];
  r.V6_con_nombre = orig.filter(([f, re]) => re.test(src(f))).map(([f]) => f.split('/').pop());
  r.V6 = r.V6_con_nombre.length === 0;
  // V7 (CAMBIOS revisora 06:35, a): teléfono con lada entre paréntesis y con puntos, en los dos modos
  const tel = ['(55) 1234-5678', '(55)1234 5678', '55.1234.5678'];
  r.V7_fugas = [];
  for (const m of [undefined, 'cola']) for (const t of tel) { const o = anonimizarDiag('llamar ' + t + ' ya', Object.assign({ modo: m }, opts)); if (/\d{4}/.test(o)) r.V7_fugas.push(t); }
  r.V7 = r.V7_fugas.length === 0 && /12\.5 s/.test(anonimizarDiag('tardó 12.5 s', opts));
  // V8 (c, informe externo 3464 R-4): en modo alias la cola «…xxxx» de quien NO es contacto también sale con alias (estable); la mía no
  const v8 = anonimizarDiag('ENL+ …zz99 ok\nMSG …zz99 → …' + me.slice(-4) + '\nANOM …qq11', opts);
  r.V8_salida = v8;
  r.V8 = !/…zz99|…qq11/.test(v8) && (v8.match(/contacto-\S+/g) || []).length === 3 && v8.split('\n')[0].split(' ')[1] === v8.split('\n')[1].split(' ')[1] && v8.indexOf('…' + me.slice(-4)) >= 0;
  // V9 (e, diagnóstico real 3457 «312,g…ldhs KB/s»): un grupo/contacto de nombre corto o solo cifras nunca toca números
  const optsN = { me, contactos: [{ nx: 'nxnnnn0007', name: '7' }, { nx: 'nxkkkk0008', name: 'Al' }], grupos: [{ gr: 'grldhs0005', name: '5' }] };
  const v9in = 'vel 312,5 KB/s temp 38,5 °C salieron 5 a las 05:07 y 7.5 s; Al dijo hola';
  const v9 = [undefined, 'cola'].map((m) => anonimizarDiag(v9in, Object.assign({ modo: m }, optsN)));
  r.V9_salida = v9;
  r.V9 = v9.every((o) => o.indexOf('312,5 KB/s') >= 0 && o.indexOf('38,5 °C') >= 0 && o.indexOf('salieron 5 ') >= 0 && o.indexOf('05:07') >= 0 && o.indexOf('7.5 s') >= 0 && !/\bAl dijo/.test(o));
  // V10 (d, roja de ORIGEN general): ningún registro (console.* de src/, Log.* del plugin) escribe un nombre de persona junto a un ID
  const fsx = require('fs'), px = require('path'), raiz = px.join(__dirname, '..', '..');
  const todos = []; const recorre = (d) => { for (const f of fsx.readdirSync(d, { withFileTypes: true })) { const q = px.join(d, f.name); if (f.isDirectory()) recorre(q); else if (/\.(js|kt)$/.test(f.name)) todos.push(q); } };
  recorre(px.join(raiz, 'src')); recorre(px.join(raiz, 'plugins/nexo-ble/android/src/main'));
  const LOG = /(console\.(log|warn|info|error)|Log\.[dwie]|\bdlog)\(/, NOMBRE = /(\+\s*(name|nombre|peerName|deviceName|displayName|(c|ct|contact|contacto|peer|p)\.name)\b|\$\{?(name|peerName|deviceName|displayName)\b)/;
  r.V10_lineas = []; // (app_lock.js: ahí «name» es el método del plugin, no una persona)
  for (const f of todos) fsx.readFileSync(f, 'utf8').split('\n').forEach((l, i) => { if (LOG.test(l) && NOMBRE.test(l) && !/\bpl\[name\]/.test(l)) r.V10_lineas.push(px.relative(raiz, f) + ':' + (i + 1)); });
  r.V10 = r.V10_lineas.length === 0;
  r.resultado = r.V1 && r.V2 && r.V3 && r.V4 && r.V5 && r.V6 && r.V7 && r.V8 && r.V9 && r.V10 ? 'OK' : 'FALLO';
  if (r.resultado !== 'OK') r.salida = out.split('\n');
  console.log('DIAGANON2 ' + JSON.stringify(r));
  process.exit(r.resultado === 'OK' ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
