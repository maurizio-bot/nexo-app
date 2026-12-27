// CANDADO DE SILENCIO (dueño 27-12: «Porque carajo los ejecutores escriben en el chat si es una regla que no lo hagan!»; «Pon candado de silencio»).
// Al cerrar el turno: si una ejecutora escribió en su chat algo que no sea «.», no la deja cerrar y avisa a coordinación (gancho_parado.avisa).
// También cuenta lo escrito porque un recordatorio automático se lo pidió. No cuenta: contestar al dueño si él le escribió en ese turno, ni el
// traspaso. No impide la primera frase (ya salió): la corta ahí. No vale para la coordinación. Lo llama gancho_parado.js. Un aviso por texto y
// TOPE seguidos como mucho: nunca la deja dando vueltas. Prueba: node tests/sim/gancho_callado.test.js
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const TOPE = 3, COLA = 4 << 20;
const textos = (c) => (typeof c === 'string' ? [c] : (Array.isArray(c) ? c : []).filter((p) => p && p.type === 'text').map((p) => p.text || ''));
const vale = (t) => { const s = t.trim(); return !s || s === '.' || s.startsWith('Traspaso de contexto:'); };
// Lo que dejó escrito en el turno (desde lo último que le entró): { id, largo } del último texto que no vale, o null
function escrito(lineas) {
  let r = null;
  for (let i = lineas.length - 1; i >= 0; i--) {
    let j; try { j = JSON.parse(lineas[i]); } catch (e) { continue; }
    const c = j.message && j.message.content; if (j.isSidechain) continue;
    if (j.type === 'assistant' && !r) { const m = textos(c).filter((t) => !vale(t)); if (m.length) r = { id: j.uuid || j.timestamp || String(i), largo: m.join('').trim().length }; }
    if (j.type === 'user' && !j.toolUseResult && textos(c).length && !(Array.isArray(c) && c.some((p) => p && p.type === 'tool_result'))) return j.origin && j.origin.kind === 'human' ? null : r;
  }
  return r;
}
function cola(f) { const d = fs.openSync(f, 'r'); try { const n = fs.fstatSync(d).size, k = Math.min(n, COLA), b = Buffer.alloc(k); fs.readSync(d, b, 0, k, n - k); return b.toString('utf8').split('\n'); } finally { fs.closeSync(d); } }
function manejar(e, o) {
  o = o || {}; if (!e || e.hook_event_name !== 'Stop' || !e.transcript_path) return null;
  const cwd = e.cwd || process.cwd(), g = path.resolve(cwd, execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd, encoding: 'utf8', timeout: 5000 }).trim());
  if (fs.existsSync(path.join(g, 'nexo_coordinacion'))) return null;
  const f = path.join(g, 'nexo_callado.json'); let k = {}; try { k = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (x) { /* primera */ }
  const r = escrito(cola(e.transcript_path)); if (!r || k.id === r.id) { if (!r && k.n) fs.writeFileSync(f, JSON.stringify({ id: k.id, n: 0 })); return null; }
  const n = (k.n || 0) + 1; fs.writeFileSync(f, JSON.stringify({ id: r.id, n: n > TOPE ? 0 : n }));
  (o.avisa || require('./gancho_parado').avisa)(cwd, 'ESCRIBIÓ EN EL CHAT: ' + r.largo + ' letras; candado de silencio');
  return n > TOPE ? null : { decision: 'block', reason: 'CANDADO DE SILENCIO (dueño 27-12): escribiste ' + r.largo + ' letras en el chat. Ahí no se escribe nada, tampoco si un recordatorio automático te pide contar qué haces. Lo que haya que decir, a coordinación con send_message. Cierra solo con «.».' };
}
module.exports = { manejar, escrito, vale };
