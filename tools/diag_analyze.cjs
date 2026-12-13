#!/usr/bin/env node
// Analizador de diagnósticos de NEXO (3020, plan del dueño 12-11: «más claro el diagnóstico, mejor lo puedes arreglar»).
// Pre-digiere lo que llega por el canal directo (tools/diag_reader.cjs --json) o un diagnóstico pegado a mano (texto):
//  - cabecera de cada uno: síntoma, build, hora UTC, zona horaria del teléfono, teléfono (batería/red/Doze…),
//  - caminos por contacto (sección ESTADO de la 3020) y los mensajes con problemas (lentos, atascados en sending/pending),
//  - BUCLES: líneas compactadas «↳ ×N» y, en diagnósticos viejos sin compactar, las líneas más repetidas,
//  - FIRMAS CONOCIDAS con la build que las arregló: si un teléfono con esa build o más nueva la tiene, es que REAPARECE
//    (grave: el arreglo no alcanzó); con una build anterior, solo falta actualizar.
// Privacidad: los NEXO ID se acortan a «…» + 4 últimos y las direcciones MAC se tapan. Nada sale de esta sesión.
// Uso: node tools/diag_reader.cjs --json --hora-anterior > /tmp/d.json && node tools/diag_analyze.cjs [--registro] /tmp/d.json
//      node tools/diag_analyze.cjs diagnostico_pegado.txt      (o por la entrada estándar)
// Última línea: «AVISAR: sí (motivo)» o «AVISAR: no» (la tarea programada manda aviso al teléfono solo con «sí»).
'use strict';
const fs = require('fs');

// Firmas conocidas: viven en src/core/diag/firmas.js, compartidas con la app (D1b, plan de diagnóstico 13-12 §3)
const { FIRMAS } = require('../src/core/diag/firmas.js');
// Síntomas graves por sí mismos (aviso al teléfono aunque no sean nuevos)
const GRAVES = /^(error|promesa|par:error|cierre_fallo|desatasco_bucle)$/; // 3120: un cierre de la app por fallo, congelada o sin memoria

const mask = (s) => String(s || '')
  .replace(/\b(?:[0-9A-F]{2}:){5}[0-9A-F]{2}\b/gi, '··:··')
  .replace(/\b[0-9a-f]{12}\b/gi, '··:··')
  .replace(/\bnx([0-9a-z]{8})\b/gi, (m, x) => '…' + x.slice(-4).toLowerCase());

function leerEntrada(arg) {
  const raw = arg ? fs.readFileSync(arg, 'utf8') : fs.readFileSync(0, 'utf8');
  try {
    const j = JSON.parse(raw);
    if (j && Array.isArray(j.list)) return j.list.map((e) => ({ sym: e.sym || '?', info: e.info || '', build: e.build || '?', at: e.at || (e.created_at ? e.created_at * 1000 : 0), text: String(e.text || '') }));
  } catch (e) { /* texto */ }
  const m = /síntoma: ([^\s(·]+)(?: \(([^)]*)\))? · build (\S+)/.exec(raw);
  const b = /\nBuild: (\S+)/.exec(raw);
  return [{ sym: m ? m[1] : 'manual', info: m ? (m[2] || '') : '', build: m ? m[3] : (b ? b[1] : '?'), at: 0, text: raw }];
}

function seccion(text, titulo) {
  const i = text.indexOf('===== ' + titulo); if (i < 0) return '';
  const j = text.indexOf('\n=====', i + 6);
  return text.substring(i, j < 0 ? text.length : j);
}

function analizar(d) {
  const t = d.text, lines = t.split('\n'), out = [], alerts = [], hits = [];
  const build = /^\d+$/.test(String(d.build)) ? Number(d.build) : null;
  out.push('■ ' + d.sym + (d.info ? ' (' + mask(d.info) + ')' : '') + ' · build ' + d.build + (d.at ? ' · ' + new Date(d.at).toISOString().substring(0, 16).replace('T', ' ') + ' UTC' : ''));
  const est = seccion(t, 'ESTADO');
  const zona = /Zona horaria: (.*)/.exec(est); const tel = /Teléfono: (.*)/.exec(est);
  if (zona) out.push('  zona ' + zona[1]); else out.push('  (sin sección ESTADO: build anterior a la 3020)');
  if (tel) out.push('  teléfono: ' + mask(tel[1]));
  // contactos
  const filas = est.split('\n').filter((l) => /^ {2}…[0-9a-z]{4}(?: \([^)]*\))?: /.test(l)); // 3117: con el nombre del contacto
  filas.forEach((l) => out.push('  ' + mask(l.trim())));
  // mensajes con problemas
  const msgs = est.split('\n').filter((l) => /^ {2}\S{8} → /.test(l));
  const malos = msgs.filter((l) => /\[LENTO\]/.test(l) || !/(delivered|read)/.test(l));
  if (msgs.length) out.push('  mensajes: ' + msgs.length + ' recientes, ' + malos.length + ' con problema');
  malos.slice(0, 6).forEach((l) => out.push('    ' + mask(l.trim()).substring(0, 220)));
  // bucles: compactadas (3020) y, sin compactar, las más repetidas
  const loops = [];
  for (let i = 1; i < lines.length; i++) {
    const m = /↳ ×(\d+) más iguales hasta (\S+)/.exec(lines[i]);
    if (m && Number(m[1]) >= 10) loops.push({ n: Number(m[1]) + 1, l: lines[i - 1], hasta: m[2] });
  }
  if (!loops.length) {
    const cnt = new Map();
    lines.forEach((l) => { const k = mask(l).replace(/^\d{2}:\d{2}:\d{2}\.\d{3}\s*/, '').replace(/\d+/g, '#').substring(0, 140); if (k.length > 12) cnt.set(k, (cnt.get(k) || 0) + 1); });
    [...cnt.entries()].filter((e) => e[1] >= 25).sort((a, b) => b[1] - a[1]).slice(0, 4).forEach((e) => loops.push({ n: e[1], l: e[0] }));
  }
  loops.sort((a, b) => b.n - a.n).slice(0, 5).forEach((x) => out.push('  BUCLE ×' + x.n + (x.hasta ? ' (hasta ' + x.hasta + ')' : '') + ': ' + mask(x.l).substring(0, 160)));
  // firmas conocidas
  FIRMAS.forEach((f) => {
    const src = f.soloEstado ? est : t;
    const n = src.split('\n').filter((l) => f.re.test(l)).length;
    if (n < f.min) return;
    let estado;
    if (f.info) estado = 'informativo';
    else if (f.arreglo == null) estado = 'abierto (sin arreglo aún)';
    else if (build == null) estado = 'arreglado en ' + f.arreglo + ' (build desconocida)';
    else if (build >= f.arreglo && f.trasArreglo) estado = 'informativo: ' + f.trasArreglo;
    else if (build >= f.arreglo && f.frenoVisto && f.frenoVisto.test(src)) estado = 'informativo: ' + f.conFreno;
    else if (build >= f.arreglo) { estado = 'REAPARECE: arreglado en ' + f.arreglo + ' y este teléfono tiene la ' + build; alerts.push(f.id + ' reaparece en ' + build); }
    else estado = 'ya arreglado en ' + f.arreglo + ': este teléfono tiene la ' + build + ' (falta actualizar)';
    out.push('  firma ' + f.id + ' ×' + n + ': ' + f.que + ' → ' + estado);
    hits.push({ id: f.id, n, que: f.que, estado: /^REAPARECE/.test(estado) ? 'REAPARECE' : /^informativo/.test(estado) ? 'info' : 'conocida-abierta' });
  });
  if (GRAVES.test(d.sym)) alerts.push('síntoma grave ' + d.sym);
  return { out, alerts, hits };
}

// 06-12: lo que llega por el canal con build sin número (o de un Chromium sin pantalla) es de PRUEBAS (antes de la APK que corta esa
// salida en diag_channel.js, 188 de 230 del 03–05-12): se cuenta aparte y no se analiza como si fuera de una persona.
function esDePrueba(d) { return !/^\d+$/.test(String(d.build || '')) && (d.build === 'dev' || /\nUA: [^\n]*HeadlessChrome/.test(d.text || '')); }
// D1b (plan de diagnóstico 13-12 §3, problema 5): `--registro` deja la línea lista para nexo-private diagnosticos/diagnosticos.json
// (una por diagnóstico, JSON) y un resumen de ≤ 25 líneas. PORQUÉ: revisora apuntaba cada diagnóstico a mano; ahora solo decide.
// estado: REAPARECE (firma arreglada que vuelve en una build con el arreglo) · conocida-abierta (firma conocida) · nueva (sin firma).
const horaMx = (ms) => { const p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Mexico_City', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; }); return { dia: p.year + '-' + p.month + '-' + p.day, hora: p.hour + ':' + p.minute }; };
function registro(d) {
  const r = analizar(d), duras = r.hits.filter((h) => h.estado !== 'info');
  const rea = duras.filter((h) => h.estado === 'REAPARECE');
  const estado = rea.length ? 'REAPARECE' : duras.length ? 'conocida-abierta' : 'nueva';
  const fs_ = rea.length ? rea : duras;
  const yo = /\nNEXO ID: (nx[0-9a-z]{8})/i.exec(d.text || '');
  const t = d.at ? horaMx(d.at) : { dia: '?', hora: '?' };
  return { dia: t.dia, hora: t.hora, nx: yo ? '…' + yo[1].slice(-4).toLowerCase() : '?',
    sintoma: mask('automático · build ' + d.build + ' · ' + d.sym + (d.info ? ' (' + d.info + ')' : '')),
    categoria: fs_.length ? 'app: ' + fs_.map((h) => h.id).join(', ') : 'por revisar',
    causa: fs_.length ? fs_.map((h) => h.id + ' ×' + h.n + ': ' + h.que).join('; ') : 'sin firma conocida: leer el diagnóstico',
    estado };
}
function mainRegistro(lista) {
  const regs = lista.map(registro), cuenta = (k) => { const m = {}; regs.forEach((x) => { m[x[k]] = (m[x[k]] || 0) + 1; }); return m; };
  regs.forEach((x) => console.log(JSON.stringify(x)));
  const est = cuenta('estado'), cat = cuenta('categoria');
  console.log('RESUMEN: ' + regs.length + ' diagnósticos · ' + Object.keys(est).map((k) => k + ' ×' + est[k]).join(', '));
  Object.keys(cat).sort((a, b) => cat[b] - cat[a]).slice(0, 20).forEach((k) => console.log('  ' + k + ' ×' + cat[k]));
  regs.filter((x) => x.estado !== 'conocida-abierta').slice(0, 3).forEach((x) => console.log('  leer: ' + x.dia + ' ' + x.hora + ' ' + x.nx + ' ' + x.estado + ' · ' + x.sintoma.substring(0, 120)));
}
function main() {
  const reg = process.argv.indexOf('--registro') >= 0;
  const args = process.argv.slice(2).filter((a) => a !== '--registro');
  const todos = leerEntrada(args[0]);
  const lista = todos.filter((d) => !(todos.length > 1 && esDePrueba(d)) || process.env.DIAG_CON_PRUEBAS);
  if (lista.length < todos.length) console.log('(de pruebas, build «dev»: ' + (todos.length - lista.length) + ' — no se analizan; DIAG_CON_PRUEBAS=1 para verlos)');
  if (!lista.length) { console.log('Sin diagnósticos.'); console.log('AVISAR: no'); return; }
  if (reg) return mainRegistro(lista);
  const porSym = {};
  lista.forEach((d) => { porSym[d.sym] = (porSym[d.sym] || 0) + 1; });
  console.log('DIAGNÓSTICOS: ' + lista.length + ' · ' + Object.keys(porSym).map((k) => k + ' ×' + porSym[k]).join(', '));
  const alerts = [];
  lista.forEach((d) => { const r = analizar(d); console.log(r.out.join('\n')); r.alerts.forEach((a) => { if (alerts.indexOf(a) < 0) alerts.push(a); }); });
  console.log(alerts.length ? 'AVISAR: sí (' + alerts.join('; ') + ')' : 'AVISAR: no');
}

module.exports = { analizar, registro, leerEntrada, FIRMAS, mask, esDePrueba };
if (require.main === module) main();
