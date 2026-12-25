// I3 E1 (diseño docs/diseños_grandes/I3.md): lista blanca de nombres de archivo del almacenamiento nativo.
//  1. Los vectores compartidos (tests/vectores/nombres_web.json; NombresWebTest.kt usa el MISMO archivo) pasan por el gemelo JS
//     (src/core/nombres_archivo.js), y la tabla de los DOS gemelos (JS y Kotlin) es idéntica a la del JSON.
//  2. Todo nombre «nexo_…» que src/ usa como archivo (literal o plantilla, con la parte variable cambiada por una muestra) encaja en UNA
//     plantilla de la tabla y NO es de solo nativo: un nombre nuevo sin plantilla = FALLO (hay que añadirla a la tabla y al JSON).
//  3. Hermano de seguridad: el id del grupo (gid) va dentro del nombre de archivo; con un gid raro («../x», «gr../../a») ni group_admin.js
//     ni group_photo_big.js tocan el almacenamiento (antes de I3 E1, _photoPut/_photosLoad lo mandaban tal cual a saveToFile/loadFromFile).
// Uso: node nombresweb.js [dir_build]
'use strict';
const fs = require('fs');
const path = require('path');
const { importSrc } = require('./srcmod');
const V = require('../vectores/nombres_web.json');
const ROOT = path.resolve(__dirname, '../..');
const fallos = [];
const fallo = (k, d) => fallos.push(Object.assign({ k }, d));

global.window = global.window || { addEventListener() {}, dispatchEvent() {}, localStorage: null };
global.localStorage = global.localStorage || { getItem: () => null, setItem() {}, removeItem() {} };
global.document = global.document || { createElement: () => ({ style: {}, getContext: () => null }), addEventListener() {} };
global.CustomEvent = global.CustomEvent || function (n, o) { this.type = n; this.detail = o && o.detail; };

function ficherosJs(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? ficherosJs(path.join(dir, e.name)) : /\.js$/.test(e.name) ? [path.join(dir, e.name)] : []);
}
// Nombres «nexo_…» que arma una línea: cada literal que empieza por nexo_ y sus «+ expresión + 'literal'» siguientes. La parte que no es
// literal se cambia por la muestra `v`. Devuelve [{ lit: ¿todo literal?, partes: [...] }]
function cadenas(linea, v) {
  const out = [];
  const re = /(['"`])(nexo_[^'"`\n]*)\1/g;
  let m;
  while ((m = re.exec(linea))) {
    let nombre = m[2].replace(/\$\{[^}]*\}/g, v), i = m.index + m[0].length, variable = /\$\{/.test(m[2]);
    for (;;) {
      while (linea[i] === ' ') i++;
      if (linea[i] !== '+') break;
      i++;
      while (linea[i] === ' ') i++;
      let j = i, depth = 0, q = null, seg = '';
      for (; j < linea.length; j++) {
        const c = linea[j];
        if (q) { if (c === '\\') { j++; continue; } if (c === q) q = null; continue; }
        if (c === '"' || c === "'" || c === '`') { q = c; continue; }
        if (c === '(' || c === '[') depth++;
        else if (c === ')' || c === ']') { if (depth === 0) break; depth--; }
        else if (depth === 0 && /[+,;}?:&|=<>!]/.test(c)) break;
      }
      seg = linea.slice(i, j).trim();
      const lit = /^(['"`])([^'"`\\]*)\1$/.exec(seg);
      if (lit) nombre += lit[2]; else { nombre += v; variable = true; }
      i = j;
    }
    out.push({ nombre, variable });
  }
  return out;
}

(async () => {
  const N = await importSrc('core/nombres_archivo.js');
  // 1. vectores y tablas gemelas
  V.buenos.forEach((n) => { const r = N.motivo(n); if (r !== null) fallo('bueno_negado', { n, r }); });
  V.malos.forEach((n) => { const r = N.motivo(n); if (r === null) fallo('malo_pasa', { n: n.slice(0, 60) }); });
  if (JSON.stringify(N.TABLA.map((x) => [x[0], x[1].source])) !== JSON.stringify(V.tabla.map((x) => [x.t, x.re]))) fallo('tabla_js_distinta_del_json', {});
  if (JSON.stringify(N.NATIVO_EXACTOS) !== JSON.stringify(V.nativo.exactos) || JSON.stringify(N.NATIVO_PREFIJOS) !== JSON.stringify(V.nativo.prefijos)) fallo('nativo_js_distinto_del_json', {});
  const kt = fs.readFileSync(path.join(ROOT, 'plugins/nexo-ble/android/src/main/java/com/nexo/ble/NombresWeb.kt'), 'utf8');
  const ktTabla = [...kt.matchAll(/"([a-z0-9_]+)" to """(.*?)"""/g)].map((x) => [x[1], x[2]]);
  if (JSON.stringify(ktTabla) !== JSON.stringify(V.tabla.map((x) => [x.t, x.re]))) fallo('tabla_kotlin_distinta_del_json', { kotlin: ktTabla.length, json: V.tabla.length });
  V.nativo.exactos.forEach((n) => { if (N.motivo(n) !== 'nativo') fallo('nativo_no_gana', { n }); });
  // SEG-A 1b (diagnósticos 23 y 24-12: 51 y 87 «fuera_tabla»): nombres que arman FUNCIONES, que el repaso de líneas de abajo no ve. Salen de
  // las funciones de verdad: la copia y lo apartado de cada archivo de Fénix, la cola de un historial viejo y lo de grupo que espera
  const FA = await importSrc('fenix/fenix_archivo.js'), VM = await importSrc('vault/vault_messages.js'), GR = await importSrc('ui/groups.js');
  const deFenix = new Set(); ficherosJs(path.join(ROOT, 'src/fenix')).forEach((f) => (fs.readFileSync(f, 'utf8').match(/'nexo_fenix(_[a-z]+)?\.json'/g) || []).forEach((x) => deFenix.add(x.slice(1, -1))));
  if (deFenix.size < 6) fallo('sin_archivos_de_fenix', { n: deFenix.size });
  const armados = [VM._tailFileName('nx1n36c283'), VM._tailFileName('gr1n36c283'), GR._lateFile('nx1n36c283|m1'), GR._lateFile(GR.claveEspera('nx1n36c283', 'm'.repeat(80), 'K'.repeat(88)))];
  deFenix.forEach((n) => armados.push(FA.fxCopiaDe(n), FA._rotoDe(n)));
  armados.forEach((n) => { const r = N.motivo(n); if (r !== null) fallo('armado_negado', { n: n.slice(0, 70), r }); });
  // SEG-A etapa 2: el id de un mensaje de grupo que espera lo pone quien lo manda; con puntos seguidos (o uno al final, junto a «.json») el
  // nombre caía en la lista negra y, al negar, ese mensaje no se podría guardar. Dos ids distintos de los normales no se pisan.
  const largo = 'm'.repeat(88) + '.' + 'z'.repeat(20); // el corte a 100 deja el punto al final
  ['nx1n36c283|a..b', 'nx1n36c283|..', 'nx1n36c283|a...b', 'nx1n36c283|a.', 'nx1n36c283|.', 'nx1n36c283|' + largo, GR.claveEspera('nx1n36c283', 'a..b', 'K'.repeat(88))].forEach((id) => {
    const n = GR._lateFile(id), r = N.motivo(n); if (r !== null) fallo('espera_con_puntos_negada', { id: id.slice(0, 40), n: n.slice(0, 60), r });
  });
  if (GR._lateFile('nx1n36c283|m1.2_x-3') !== 'nexo_grpw_nx1n36c283m1.2_x-3.json') fallo('espera_normal_cambia', { n: GR._lateFile('nx1n36c283|m1.2_x-3') });
  // SEG-A etapa 2 (apagada): guardar, leer y borrar preguntan si el nombre se niega ANTES de tocar el disco, y negar es reject (error)
  const ps = fs.readFileSync(path.join(ROOT, 'plugins/nexo-ble/android/src/main/java/com/nexo/ble/PluginStorage.kt'), 'utf8');
  [['saveToFileImpl', 'guardar'], ['loadFromFileImpl', 'leer'], ['deleteFileImpl', 'borrar']].forEach(([f, op]) => {
    const c = (ps.split('fun NexoBlePlugin.' + f + '(')[1] || '').split('\ninternal fun ')[0], niega = c.indexOf('NombresWeb.negado(almacenSombra("' + op + '", filename))?.let { call.reject(it); return }'), disco = c.search(/ioRun\(|moveFrozen/);
    if (niega < 0 || disco < 0 || niega > disco) fallo('negar_sin_error', { f, niega, disco });
  });
  // si la comprobación falla, también se cuenta: encendida se negaría, y un 0 en los diagnósticos no lo diría
  const sombra = (ps.split('fun NexoBlePlugin.almacenSombra(')[1] || '').split('\ninternal fun ')[0];
  if (!/catch \(e: Throwable\)[\s\S]*almacenSuma\("sin_comprobar"\)/.test(sombra)) fallo('sin_comprobar_no_se_cuenta', {});
  ['nexo_netbg_cfg.json', 'nexo_netbg_out.jsonl', 'nexo_netbg_blob_x.dat', 'nexo_netbg_mute.json', 'nexo_big/a'].forEach((n) => { if (N.motivo(n) === null) fallo('nativo_pasa', { n }); });
  // cada regla de la tabla se ejerce: al menos un bueno encaja con ella y solo con ella (UNA regex por plantilla; sin segunda regla general)
  V.tabla.forEach((x) => { if (!V.buenos.some((n) => new RegExp(x.re).test(n))) fallo('plantilla_sin_vector', { t: x.t }); });

  // 2. nombres que usa src/
  const MUESTRAS = ['nxabcd1234', 'grabcd1234', 'AbC_12-x', '12345', '0123456789ab'];
  const vistos = new Map();
  for (const f of ficherosJs(path.join(ROOT, 'src'))) {
    if (/core\/nombres_archivo\.js$/.test(f)) continue; // la propia tabla nombra los archivos de solo nativo
    fs.readFileSync(f, 'utf8').split('\n').forEach((linea, k) => {
      const t = linea.trim();
      if (t.startsWith('//') || t.startsWith('*') || t.startsWith('/*')) return;
      for (const v of MUESTRAS) for (const c of cadenas(linea, v)) {
        // solo lo que es un archivo (extensión de archivo); el resto son claves de localStorage o tipos de mensaje
        if (!/(\.(json|b64|dat|txt|jsonl)|\.roto)$/.test(c.nombre)) continue;
        const clave = path.relative(ROOT, f) + ':' + (k + 1) + ' ' + cadenas(linea, '$')[0].nombre;
        const e = vistos.get(clave) || { ok: false, ej: c.nombre, variable: c.variable };
        if (N.motivo(c.nombre) === null) e.ok = true;
        vistos.set(clave, e);
      }
    });
  }
  // Con varias partes variables, cada una puede ser de otro tipo (nexo_evida_<nx>_<hash de 16>.b64): se prueban todas las combinaciones
  const mezcla = (tpl, l) => { const i = tpl.indexOf('$'); return i < 0 ? N.motivo(tpl) === null : l.some((v) => mezcla(tpl.slice(0, i) + v + tpl.slice(i + 1), l)); };
  const varias = (tpl) => (tpl.match(/\$/g) || []).length > 1 && mezcla(tpl, MUESTRAS.concat('0123456789abcdef'));
  if (varias('nexo_inventado_$_$.b64') || varias('nexo_evida_$_$.json')) fallo('mezcla_acepta_de_mas', {});
  let comprobados = 0;
  for (const [clave, e] of vistos) { comprobados++; if (!e.ok && !varias(clave.slice(clave.indexOf(' ') + 1))) fallo('nombre_sin_plantilla', { donde: clave.slice(0, 140), ejemplo: e.ej }); }
  if (comprobados < 60) fallo('escaneo_flojo', { comprobados }); // si el escáner dejara de ver nombres, no pasa en silencio

  // 3. gid raro: no se toca el almacenamiento
  const llamadas = [];
  global.window.Capacitor = { Plugins: { NexoBLE: {
    saveToFile: (o) => { llamadas.push(['save', o.filename]); return Promise.resolve({}); },
    loadFromFile: (o) => { llamadas.push(['load', o.filename]); return Promise.resolve({ exists: false }); },
    deleteFile: (o) => { llamadas.push(['del', o.filename]); return Promise.resolve({}); },
  } } };
  const { groupAdminMethods } = await importSrc('ui/group_admin.js');
  const raros = ['../x', 'gr../../a', 'GRabcd1234', 'gr', 'grabcd12345', 'gr/abcdef1', ''];
  for (const g of raros) {
    llamadas.length = 0;
    const A = Object.assign({}, groupAdminMethods, { list: {} });
    A._photoPut(g, 'p0123456789abcdef0123456789abcdef', 'data:image/png;base64,AAAA');
    A.list = { [g]: { id: g, s: { ph: 'p0123456789abcdef0123456789abcdef' } } };
    A._photos = {};
    A._photosLoad();
    if (llamadas.length) fallo('gid_raro_toca_almacen_group_admin', { gid: g, llamadas: JSON.stringify(llamadas).slice(0, 120) });
  }
  llamadas.length = 0;
  const B = Object.assign({}, groupAdminMethods, { list: { grabcd1234: { id: 'grabcd1234', s: { ph: 'p0123456789abcdef0123456789abcdef' } } } });
  B._photos = {};
  B._photoPut('grabcd1234', 'p0123456789abcdef0123456789abcdef', 'data:image/png;base64,AAAA');
  B._photosLoad();
  if (!llamadas.some((l) => l[0] === 'save' && l[1] === 'nexo_grpav_grabcd1234.json') || !llamadas.some((l) => l[0] === 'load' && l[1] === 'nexo_grpav_grabcd1234.json')) fallo('gid_bueno_no_guarda', { llamadas: JSON.stringify(llamadas) });
  try {
    const P = await importSrc('ui/group_photo_big.js');
    for (const g of raros) {
      llamadas.length = 0;
      P.groupPhotoBigSet(g, 'data:image/png;base64,AAAA', 'p0123456789abcdef0123456789abcdef');
      await P.groupPhotoBig(g);
      if (llamadas.length) fallo('gid_raro_toca_almacen_group_photo_big', { gid: g, llamadas: JSON.stringify(llamadas).slice(0, 120) });
    }
  } catch (e) { fallo('group_photo_big_no_carga', { error: String(e && e.message).slice(0, 160) }); }

  const r = { prueba: 'nombresweb', vectores: V.buenos.length + V.malos.length, plantillas: V.tabla.length, nombres_en_src: comprobados, fallos, resultado: fallos.length ? 'FALLO' : 'OK' };
  console.log('NOMBRESWEB ' + JSON.stringify(r));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('NOMBRESWEB ' + JSON.stringify({ prueba: 'nombresweb', resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
