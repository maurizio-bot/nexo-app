#!/usr/bin/env node
// Registro de TIEMPOS DE CONEXIÓN sacados de los diagnósticos (dueño 03-12: «revisa en los diagnósticos los tiempos de las
// conexiones y ve armando un registro»). Lee el texto de uno o varios diagnósticos (stdin o archivos) y apunta por diagnóstico:
// quién, cuándo, build y, por camino, «conexión lista en» (media, mediana, p90, veces, rango), la entrega hasta ✓✓ y lo que mide
// el nativo de Bluetooth (conectado → listo). Los datos van al repositorio PRIVADO (llevan NEXO ID y horas de personas reales).
//   node tools/tiempos_conexion.cjs diag.txt [más.txt]   → añade al registro (sin repetir: NEXO ID + fecha)
//   node tools/tiempos_conexion.cjs --resumen            → por camino: mediana de las medianas, peor p90, cuántas mediciones
//   --archivo RUTA   (por defecto ../nexo-private/diagnosticos/tiempos_conexion.json)
'use strict';
const fs = require('fs'), path = require('path');
const args = process.argv.slice(2);
const ai = args.indexOf('--archivo');
const FILE = ai >= 0 ? args[ai + 1] : path.join(__dirname, '../../nexo-private/diagnosticos/tiempos_conexion.json');
const num = (s) => (s == null ? null : parseFloat(String(s).replace(',', '.')));
const CAMINOS = { 'Wi-Fi local': 'lan', 'internet': 'net', 'Bluetooth': 'ble', 'Wi-Fi Direct': 'wd', 'puente (Jump)': 'jump' };

function parse(txt) {
  const out = [];
  // cada diagnóstico empieza con «NEXO diagnóstico» y trae «NEXO ID:» y «Build:»
  // 06-12: también el resumen diario automático, que solo trae la cabecera «===== DIAGNÓSTICO AUTOMÁTICO de nx… · ISO · … · build N»
  const AUTO = /^=====\s*DIAGNÓSTICO AUTOMÁTICO de (nx[0-9a-z]{8}) · (\d{4}-\d\d-\d\dT[\d:.]+Z) ·[^\n]*?build (\S+)/m;
  const parts = txt.split(/(?=^=====\s*DIAGNÓSTICO|^NEXO diagnóstico 20)/m).filter((p) => /NEXO ID:/.test(p) || AUTO.test(p));
  for (const p of parts) {
    const au = p.match(AUTO) || [];
    const nx = (p.match(/NEXO ID:\s*(NX[0-9A-Z]{8})/) || [])[1] || au[1];
    const build = (p.match(/^Build:\s*(\S+)/m) || [])[1] || (au[3] || '').replace(/\s*=+$/, '') || undefined;
    const at = (p.match(/NEXO diagnóstico (\d{4}-\d\d-\d\dT[\d:.]+Z)/) || [])[1] || au[2];
    const local = (p.match(/===== ESTADO \(([\d:]+) hora local\)/) || [])[1];
    const sint = (p.match(/síntoma: ([^·\n]+)/) || [])[1];
    if (!nx || !at) continue;
    const e = { nx: nx.toLowerCase(), build, at, hora_mx: local || null, sintoma: sint ? sint.trim() : null, lista: {}, entrega: {}, nativo_ble: null };
    const l = (p.match(/conexión lista en \(media\):([^\n]+)/) || [])[1];
    // p. ej. «Bluetooth 1,2 s · mediana 1,2 s · p90 1,5 s (20 veces, de 0,8 a 1,6)» (los « · » también separan caminos)
    for (const [nom, k] of Object.entries(CAMINOS)) {
      const re = new RegExp(nom.replace(/[()]/g, '\\$&') + ' ([\\d,]+) s(?: · mediana ([\\d,]+) s)?(?: · p90 ([\\d,]+) s)?(?: \\((\\d+) (?:veces|vez)(?:, de ([\\d,]+) a ([\\d,]+))?\\))?');
      const m = l && l.match(re);
      if (m) e.lista[k] = { media: num(m[1]), mediana: num(m[2]) ?? (m[4] === '1' ? num(m[1]) : null), p90: num(m[3]), veces: m[4] ? +m[4] : null, min: num(m[5]), max: num(m[6]) };
    }
    const re2 = /^\s{4}(internet|Bluetooth|Wi-Fi local|Wi-Fi Direct|puente \(Jump\)|sin camino al salir): salieron (\d+), con ✓✓ (\d+)[^·]*· <1 s (\d+), <5 s (\d+), <30 s (\d+), más (\d+) · media ([\d,]+) s, máx\. ([\d,]+) s/gm;
    let m2; while ((m2 = re2.exec(p))) e.entrega[CAMINOS[m2[1]] || 'sin_camino'] = { salieron: +m2[2], ok: +m2[3], lt1: +m2[4], lt5: +m2[5], lt30: +m2[6], mas: +m2[7], media: num(m2[8]), max: num(m2[9]) };
    const nb = p.match(/de conectado a listo: mediana ([\d.]+) s, máx ([\d.]+) s \((\d+) vec/);
    if (nb) e.nativo_ble = { mediana: +nb[1], max: +nb[2], veces: +nb[3] };
    // 07-12 (dueño: «tomando nota de los diagnósticos sobre los tiempos y cambios de conexión»): por contacto, la calidad de cada
    // camino y cuántas veces cambió de rango y de camino hoy («Calidad de los caminos»)
    const re3 = /^\s*≈ …([0-9a-z]{4}) \(([^)]*)\): ([^·\n]+?) · cambios de rango (\d+) · cambios de camino (\d+)/gm;
    let m3; e.cambios = [];
    while ((m3 = re3.exec(p))) {
      const cal = {}; m3[3].split(/,\s*/).forEach((x) => { const kv = x.split('='); if (kv.length === 2) cal[kv[0].trim()] = kv[1].trim(); });
      e.cambios.push({ ctc: m3[1], nombre: m3[2], calidad: cal, rango: +m3[4], camino: +m3[5] });
    }
    out.push(e);
  }
  return out;
}

function load() { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) { return { nota: 'Tiempos de conexión por diagnóstico (tools/tiempos_conexion.cjs). Privado: NEXO ID y horas reales.', registros: [] }; } }
function median(a) { const s = a.filter((x) => x != null).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; }

if (args.includes('--resumen')) {
  // las cifras del diagnóstico son «de hoy» (acumuladas): por teléfono y día cuenta solo el último
  const d = load(), by = {}, last = {};
  for (const r of d.registros) { const k = r.nx + '|' + r.at.slice(0, 10); if (!last[k] || last[k].at < r.at) last[k] = r; }
  console.log('(teléfono·día distintos: ' + Object.keys(last).length + ')');
  for (const r of Object.values(last)) for (const [k, v] of Object.entries(r.lista || {})) (by[k] = by[k] || []).push(v);
  console.log('Registros: ' + d.registros.length);
  for (const [k, vs] of Object.entries(by)) console.log(`  ${k}: mediana de medianas ${median(vs.map((v) => v.mediana ?? v.media))} s · peor p90 ${Math.max(...vs.map((v) => v.p90 || v.max || v.media || 0))} s · peor media ${Math.max(...vs.map((v) => v.media || 0))} s · mediciones ${vs.reduce((a, v) => a + (v.veces || 1), 0)} en ${vs.length} diagnóstico(s)`);
  // cambios de camino: por contacto, el último del día de cada teléfono (las cifras son acumuladas del día)
  const cc = {};
  for (const r of Object.values(last)) for (const c of r.cambios || []) { const k = c.ctc + ' (' + c.nombre + ')'; const o = cc[k] || (cc[k] = { camino: 0, rango: 0, dias: 0, malo: 0 }); o.camino += c.camino; o.rango += c.rango; o.dias++; if (Object.values(c.calidad).includes('MALO')) o.malo++; }
  const top = Object.entries(cc).filter(([, o]) => o.camino || o.rango).sort((x, y) => y[1].camino - x[1].camino).slice(0, 10);
  if (top.length) { console.log('Cambios de camino (por contacto, suma de días):'); top.forEach(([k, o]) => console.log(`  …${k}: camino ${o.camino} · rango ${o.rango} · en ${o.dias} día(s)${o.malo ? ' · algún camino MALO en ' + o.malo : ''}`)); }
  process.exit(0);
}
if (args.includes('--parse')) { console.log(JSON.stringify(parse(fs.readFileSync(args[args.indexOf('--parse') + 1] || 0, 'utf8')), null, 1)); process.exit(0); }
const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--archivo');
const txt = files.length ? files.map((f) => fs.readFileSync(f, 'utf8')).join('\n') : fs.readFileSync(0, 'utf8');
const d = load(); let n = 0;
for (const e of parse(txt)) { const ya = d.registros.find((r) => r.nx === e.nx && r.at === e.at); if (ya) { if (!(ya.cambios && ya.cambios.length) && e.cambios.length) { ya.cambios = e.cambios; n++; } continue; } d.registros.push(e); n++; }
fs.writeFileSync(FILE, JSON.stringify(d, null, 1) + '\n');
console.log(`${n} registro(s) nuevo(s); total ${d.registros.length} → ${FILE}`);
