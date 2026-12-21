// Freno de contexto (encargo coordinador 15-12 12:03): la revisora llegó a ~236k y nada la frenó a 140k propios.
// Causa raíz medida: (1) ni subir.js ni ci_aviso.js medían contexto; (2) el único freno (reglas_v3 CTX_DURO 380k, gancho_stop B10
// 330k/350k) no está cableado en .claude/settings.json y sus topes son de contexto TOTAL, muy por encima de 140k/150k propios;
// (3) si no podía leer la transcripción devolvía null y no frenaba ni avisaba (catch vacío).
// Aquí: medida desde la transcripción de la sesión (o --ctx N de get_session), propios = total − FIJOS, tope por rol
// (revisora 140k, A/B 150k) y «sin medida» NUNCA pasa callado: frena igual que el tope.
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');

const FIJOS = 100000, TOPE = { revisora: 140000, trabajo: 150000 }, AVISO_ANTES = 10000;
// Dueño 20-12 14:59 MX por coordinador (gasto por relevos encadenados: sucesoras arrancaban con 130–172k): una sucesora que pasa
// ARRANQUE_MAX TOTALES al cerrar su primer turno de trabajo sale con error (4) y la revisora corrige su bloque de TRASPASO.
// Coordinador 20-12 21:04 UTC: UNA sola medida para todo = used_tokens de get_session (--ctx / NEXO_CTX). Medido ese día: una sesión
// nueva marca ~95–100k ANTES de leer nada (prompt + herramientas = FIJOS), así que «60k totales» era imposible (la revisora WWQun
// arrancó en 103k con ~6k leídos). El tope de arranque son 60k propios = FIJOS + 60k en used_tokens.
const ARRANQUE_PROPIOS = 60000, ARRANQUE_MAX = FIJOS + ARRANQUE_PROPIOS;

function rutaTranscripcion(env, cwd) {
  const id = (env || process.env).CLAUDE_CODE_SESSION_ID; if (!id) return null;
  const base = path.join(os.homedir(), '.claude', 'projects');
  const f = path.join(base, String(cwd || process.cwd()).replace(/[^A-Za-z0-9]/g, '-'), id + '.jsonl');
  if (fs.existsSync(f)) return f;
  // worktree u otra carpeta: la transcripción vive bajo la carpeta donde arrancó la sesión
  try { for (const d of fs.readdirSync(base)) { const g = path.join(base, d, id + '.jsonl'); if (fs.existsSync(g)) return g; } } catch (e) { /* */ }
  return f;
}
// Tokens de contexto de la última respuesta propia (no de subagente). null si no se puede medir.
function tokens(transcript) {
  let txt; try { txt = fs.readFileSync(transcript, 'utf8'); } catch (e) { return null; }
  const ls = txt.trim().split('\n');
  for (let i = ls.length - 1; i >= 0; i--) {
    let j; try { j = JSON.parse(ls[i]); } catch (e) { continue; }
    if (j.isSidechain || !j.message || !j.message.usage) continue;
    const u = j.message.usage;
    const t = (u.input_tokens || 0) + (u.cache_read_input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.output_tokens || 0);
    if (t > 0) return t;
  }
  return null;
}
function rol(root, env) {
  const r = ((env || process.env).NEXO_ROL || '').toLowerCase();
  if (r) return r === 'revisora' ? 'revisora' : 'trabajo';
  return fs.existsSync(path.join(root || path.resolve(__dirname, '../..'), '.claude', 'rol_revisora')) ? 'revisora' : 'trabajo';
}
// o: { tokens (total), rol }
function evaluar(o) {
  const tope = TOPE[o.rol] || TOPE.revisora;
  if (!o.tokens) return { nivel: 'sin_medida', msg: 'FRENO DE CONTEXTO: no se pudo medir el contexto de esta sesión. No se sigue a ciegas: ' +
    'pasa --ctx <total de get_session> (o NEXO_CTX=<total>) y, si propios ≥ ' + tope / 1000 + 'k, releva YA.' };
  const propios = o.tokens - FIJOS, k = (n) => Math.round(n / 1000) + 'k';
  if (propios >= tope) return { nivel: 'freno', propios, msg: 'FRENO DE CONTEXTO (' + o.rol + '): ' + k(propios) + ' propios ≥ ' + k(tope) +
    '. Prohibido seguir: TRASPASO al día, todo subido, candado suelto, abrir sucesora y archivarse en este turno.' };
  if (propios >= tope - AVISO_ANTES) return { nivel: 'aviso', propios, msg: 'Contexto ' + k(propios) + ' propios (tope ' + k(tope) + '): prepara el relevo.' };
  return { nivel: 'ok', propios, msg: '' };
}
// Medida completa del proceso actual. o: { ctx, transcript, root, env }
function medir(o) {
  o = o || {}; const env = o.env || process.env;
  const manual = Number(o.ctx || env.NEXO_CTX) || 0;
  const t = manual || tokens(o.transcript || rutaTranscripcion(env, o.root));
  const r = evaluar({ tokens: t, rol: rol(o.root, env) });
  // Sin --ctx la cifra sale de la transcripción (gancho Stop): sirve para frenar, pero el relevo se decide SOLO con used_tokens de
  // get_session (UrHi8 salió a 200k el 20-12 por una medida distinta).
  if (!manual && r.nivel === 'freno') r.msg = 'Confirma con get_session: `node tests/sim/freno_ctx.js --ctx <used_tokens>`; releva SOLO si esa cifra da freno. ' + r.msg;
  return r;
}
// Revisora 20-12 (dueño: sesión en Sonnet/Haiku = salto; «Modelo: solo Fable u Opus»): el arranque exige el modelo de get_session.
const MODELO_OK = /opus|fable/i;
function evaluarArranque(total, modelo) {
  if (!modelo) return { nivel: 'sin_modelo', msg: 'ARRANQUE: falta --modelo <session_context.model de get_session>.' };
  if (!MODELO_OK.test(String(modelo))) return { nivel: 'modelo', msg: 'MODELO ' + modelo + ': solo Opus o Fable (CLAUDE.md «Siempre»). Avisa a la revisora: relevo a Opus en este turno.' };
  if (!total) return { nivel: 'sin_medida', msg: 'ARRANQUE: sin medida; pasa --ctx <total de get_session>.' };
  if (total > ARRANQUE_MAX) return { nivel: 'arranque_pesado', total, msg: 'ARRANQUE PESADO: ' + Math.round(total / 1000) + 'k totales (used_tokens) > ' +
    ARRANQUE_MAX / 1000 + 'k (' + FIJOS / 1000 + 'k fijos + ' + ARRANQUE_PROPIOS / 1000 + 'k propios). Di a la revisora qué leíste de más; ella corrige tu bloque de TRASPASO. Desde ya solo lo de tu ítem.' };
  return { nivel: 'ok', total, msg: '' };
}
// FRENO DE GASTO (dueño 20-12 15:31 MX por coordinador): costo = pasos × contexto. Cada sesión pasa su cost_usd y created_at de
// get_session (`--gasto --cost <usd> --desde <created_at>`); más de $1/h por sesión sale con error (5) y avisa a la revisora: se revisa en qué se
// fue el gasto y se quita el desperdicio sin frenar el trabajo (dueño 15:41 MX: ni pausas ni ítems dejados). Total de las 4 sesiones: $4/h. Sin medida no se adivina: error (5) también.
const GASTO_MAX_H = 1;
// Prueba del dueño (20-12 17:35 MX por coordinador): $15/h entre las 4 sesiones hasta 21-12 01:00 UTC; luego vuelve a $1/h por sesión
const PRUEBA_DESDE = Date.parse('2026-12-20T23:35:00Z'), PRUEBA_HASTA = Date.parse('2026-12-21T01:00:00Z'), PRUEBA_MAX_H = 15 / 4;
const topeGasto = (t) => (t >= PRUEBA_DESDE && t < PRUEBA_HASTA ? PRUEBA_MAX_H : GASTO_MAX_H);
function evaluarGasto(cost, desde, ahora) {
  const GASTO_MAX_H = topeGasto(ahora || Date.now());
  const h = ((ahora || Date.now()) - Date.parse(desde)) / 3600000;
  if (!(cost >= 0) || !(h > 0)) return { nivel: 'sin_medida', msg: 'GASTO: sin medida; pasa --cost <cost_usd> --desde <created_at> de get_session.' };
  const ph = cost / Math.max(h, 0.25); // 15 min mínimos: el arranque no cuenta como hora entera ni dispara por división chica
  if (ph > GASTO_MAX_H) return { nivel: 'gasto_alto', ph, msg: 'FRENO DE GASTO: $' + ph.toFixed(2) + '/h > $' + GASTO_MAX_H + '/h. Avisa a la revisora y revisa en qué se fue el gasto: quita el desperdicio sin frenar el trabajo (ni pausas ni ítems dejados): ' +
    'varios comandos en UNA llamada, lecturas grandes por subagente Explore, zona/CI en segundo plano y una sola consulta.' };
  return { nivel: 'ok', ph, msg: '' };
}
// --hora (coordinador 21-12 01:36; prueba en freno_ctx.test.js): no solo el arranque; los propios no crecen más de 50k por hora
// (presupuesto de A/B, CLAUDE.md «Roles»): tope = 60k de arranque + 50k × horas desde created_at. Por encima sale 6 y se avisa a la
// revisora: lecturas por subagente, pasos agrupados, nada de relecturas. Uso: --hora --ctx <used_tokens> --desde <created_at>
const PROPIOS_H = 50000;
function evaluarHora(total, desde, ahora) {
  const h = ((ahora || Date.now()) - Date.parse(desde)) / 3600000;
  if (!(total > 0) || !(h >= 0)) return { nivel: 'sin_medida', msg: 'HORA: sin medida; pasa --ctx <used_tokens> --desde <created_at> de get_session.' };
  const propios = total - FIJOS, tope = ARRANQUE_PROPIOS + PROPIOS_H * h, k = (n) => Math.round(n / 1000) + 'k';
  if (propios > tope) return { nivel: 'crece', propios, tope, msg: 'RITMO DE CONTEXTO: ' + k(propios) + ' propios a las ' + h.toFixed(1) + ' h > ' + k(tope) +
    ' (60k + 50k/h). Avisa a la revisora: lecturas por subagente (≤ 25 líneas), pasos agrupados, nada de relecturas ni archivos completos.' };
  return { nivel: 'ok', propios, tope, msg: '' };
}
module.exports = { evaluarHora, PROPIOS_H, MODELO_OK, GASTO_MAX_H, evaluarGasto, FIJOS, TOPE, AVISO_ANTES, ARRANQUE_PROPIOS, ARRANQUE_MAX, evaluarArranque, rutaTranscripcion, tokens, rol, evaluar, medir };
if (require.main === module) {
  const a = process.argv.slice(2), i = a.indexOf('--ctx'), ri = a.indexOf('--rol');
  const env = Object.assign({}, process.env); if (ri >= 0) env.NEXO_ROL = a[ri + 1];
  if (a.includes('--gasto')) {
    const ci = a.indexOf('--cost'), di = a.indexOf('--desde');
    const q = evaluarGasto(Number(ci >= 0 ? a[ci + 1] : NaN), di >= 0 ? a[di + 1] : '');
    console.log(q.nivel + (q.ph !== undefined ? ' $' + q.ph.toFixed(2) + '/h' : '') + (q.msg ? ' — ' + q.msg : ''));
    process.exit(q.nivel === 'ok' ? 0 : 5);
  }
  if (a.includes('--hora')) {
    const di = a.indexOf('--desde'); const q = evaluarHora(Number(i >= 0 ? a[i + 1] : NaN), di >= 0 ? a[di + 1] : '');
    console.log(q.nivel + (q.propios !== undefined ? ' ' + Math.round(q.propios / 1000) + 'k propios (tope ' + Math.round(q.tope / 1000) + 'k)' : '') + (q.msg ? ' — ' + q.msg : ''));
    process.exit(q.nivel === 'ok' ? 0 : 6);
  }
  if (a.includes('--arranque')) {
    const tot = Number(i >= 0 ? a[i + 1] : env.NEXO_CTX) || tokens(rutaTranscripcion(env, path.resolve(__dirname, '../..')));
    const mi = a.indexOf('--modelo'); const q = evaluarArranque(tot, mi >= 0 ? a[mi + 1] : ''); console.log(q.nivel + (q.total ? ' ' + Math.round(q.total / 1000) + 'k totales' : '') + (q.msg ? ' — ' + q.msg : ''));
    process.exit(q.nivel === 'ok' ? 0 : 4);
  }
  const r = medir({ ctx: i >= 0 ? a[i + 1] : 0, env, root: path.resolve(__dirname, '../..') });
  console.log(r.nivel + (r.propios !== undefined ? ' ' + Math.round(r.propios / 1000) + 'k propios' : '') + (r.msg ? ' — ' + r.msg : ''));
  process.exit(r.nivel === 'freno' || r.nivel === 'sin_medida' ? 3 : 0);
}
