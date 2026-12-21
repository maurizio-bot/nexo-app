#!/usr/bin/env node
// Cruce del anillo (dueño 20-12 13:10 MX): revisora → A → B → validador → revisora.
// Al cerrar cada turno, cada sesión hace get_session de la SIGUIENTE del anillo y pasa aquí sus campos:
//   node tools/cruce.cjs --yo A --status <session_status> --model <session_context.model> \
//        --ctx <context_usage.used_tokens> --upd <updated_at> [--pend 1]
// Sin salida = todo bien (no se manda nada). Con salida: la línea «CRUCE …» va por send_message a la revisora y a la afectada.
'use strict';
const { execSync } = require('child_process');
const a = process.argv.slice(2), o = {};
for (let i = 0; i < a.length; i += 2) o[a[i].replace(/^--/, '')] = a[i + 1];
const ANILLO = ['Revisora', 'A', 'B', 'Validador'];
let ids = {};
try {
  const t = execSync('git show origin/NEXOCHAT:TRASPASO.md', { encoding: 'utf8' });
  const m = t.match(/^> Anillo:(.*)$/m);
  if (m) for (const p of m[1].split('→')) { const r = p.trim().match(/^(\S+)\s+(session_\w+)/); if (r) ids[r[1]] = r[2]; }
} catch (_) { /* sin git: solo los campos dados */ }
const yo = o.yo || '';
const sig = ANILLO[(ANILLO.indexOf(yo) + 1) % 4] || '?';
if (o.siguiente) { console.log((ids[sig] || '?') + ' ' + sig); process.exit(0); }
const fallas = [];
const st = String(o.status || '');
if (/ARCHIVED/i.test(st)) fallas.push('archivada sin sucesora en el anillo');
if (o.model && !/opus|fable/i.test(o.model)) fallas.push('modelo ' + o.model); // CLAUDE.md «Siempre»: solo Opus o Fable
const tope = sig === 'Revisora' ? 240000 : 250000, ctx = Number(o.ctx || 0);
if (ctx >= tope) fallas.push('ctx ' + Math.round(ctx / 1000) + 'k ≥ ' + tope / 1000 + 'k sin relevo');
if (o.upd && o.pend !== '0') {
  const min = (Date.now() - Date.parse(o.upd)) / 60000;
  if (min > 10) fallas.push('sin avance ' + Math.round(min) + ' min');
}
// rev/* subidas sin run de CI (≤ 2 min de gracia)
try {
  const br = execSync('git ls-remote --heads origin "rev/*"', { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
  const runs = JSON.parse(execSync('gh api "repos/maurizio-bot/nexo-app/actions/runs?per_page=100" --jq "[.workflow_runs[].head_branch]"', { encoding: 'utf8' }));
  for (const l of br.slice(-10)) {
    const b = l.split('refs/heads/')[1];
    if (b && !runs.includes(b)) {
      const d = execSync('gh api repos/maurizio-bot/nexo-app/commits/' + l.split(/\s/)[0] + ' --jq .commit.committer.date', { encoding: 'utf8' }).trim();
      const edad = (Date.now() - Date.parse(d)) / 60000;
      if (edad > 2 && edad < 180) fallas.push(b + ' sin run de CI');
    }
  }
} catch (_) { /* sin red: se omite */ }
if (fallas.length) console.log('CRUCE ' + sig + ' ' + (ids[sig] || '') + ' ' + fallas.join('; ') + ' ctx ' + Math.round(ctx / 1000) + 'k');
