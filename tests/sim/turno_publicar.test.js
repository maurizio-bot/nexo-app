// TURNO DE PUBLICAR (dueño 21-12 08:33 UTC: «primero se resuelven los problemas»). Causa: S y F mandan a revisar en paralelo, cada
// una contra su foto de NEXOCHAT; el CI tarda 25–45 min y si la otra publica código de la app en medio, el verde queda viejo y
// `subir.js publicar` lo niega (F-11a #3587 y F-7a #3582, 21-12). Arreglo: un solo turno de publicar, guardado en NEXOCHAT
// (docs/TURNO_PUBLICAR.txt); `revisar` lo toma con un commit atómico (push rechazado = otra lo tomó) y `publicar` lo suelta.
// Camino real: git de verdad (origen desnudo + dos clones = S y F), las funciones que llama subir.js, y subir.js las llama.
//  T1 sin turno: F lo toma (queda en NEXOCHAT del origen, con [skip ci]).
//  T2 con el turno de F en CI: S no lo toma (motivo con la rama de F); la misma rama sí lo renueva.
//  T3 F verde y sin publicar < 30 min: sigue ocupado; > 30 min: libre.
//  T4 el CI de F salió rojo o cancelado: libre.  T5 sin CI a los 15 min, o 150 min: libre (caducado).
//  T6 carrera: S tomó primero en el origen; F (con su foto vieja) no pisa: vuelve a leer y se niega.
//  T7 soltar (tras publicar): libre para S.  T8 subir.js toma el turno en `revisar` antes de empujar y lo suelta en `publicar`.
'use strict';
const { execSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
let fallos = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fallos++; };
const r = { prueba: 'turno_publicar' };
let T = null; try { T = require('./turno_publicar'); } catch (e) { /* aún no existe */ }
const d = fs.mkdtempSync(path.join(os.tmpdir(), 'turno-'));
const g = (cwd, c) => execSync('git ' + c, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const MIN = 60000, now = Date.parse('2026-12-21T09:00:00Z');
const run = (status, conclusion, upd) => ({ status, conclusion, updated_at: new Date(upd || now).toISOString() });
try {
  const orig = path.join(d, 'o.git'), S = path.join(d, 's'), F = path.join(d, 'f');
  g(d, 'init -q --bare ' + orig);
  g(d, 'clone -q ' + orig + ' s'); g(S, 'config user.email s@t'); g(S, 'config user.name s');
  fs.mkdirSync(path.join(S, 'docs')); fs.writeFileSync(path.join(S, 'docs/x.md'), 'x');
  g(S, 'add -A'); g(S, 'commit -qm base'); g(S, 'push -q origin HEAD:refs/heads/NEXOCHAT');
  g(d, 'clone -q -b NEXOCHAT ' + orig + ' f'); g(F, 'config user.email f@t'); g(F, 'config user.name f');
  if (!T) throw new Error('falta tests/sim/turno_publicar.js');
  const sinRun = () => null;
  // T1
  const t1 = T.tomar({ cwd: F, rama: 'claude/f11a', rev: 'rev/aaaaaaa', now, runDe: sinRun });
  const txt = g(S, 'fetch -q origin') + g(S, 'show origin/NEXOCHAT:' + T.ARCHIVO);
  ok(t1.ok && /claude\/f11a/.test(txt) && /rev\/aaaaaaa/.test(txt) && /\[skip ci\]/.test(g(S, 'log -1 --format=%B origin/NEXOCHAT')), 'T1 sin turno: F lo toma (en NEXOCHAT, [skip ci])');
  // T2
  const enCI = () => run('in_progress', null);
  const t2 = T.tomar({ cwd: S, rama: 'claude/s6', rev: 'rev/bbbbbbb', now: now + 5 * MIN, runDe: enCI });
  const t2b = T.tomar({ cwd: F, rama: 'claude/f11a', rev: 'rev/ccccccc', now: now + 6 * MIN, runDe: enCI });
  ok(!t2.ok && /claude\/f11a/.test(t2.motivo) && t2b.ok, 'T2 turno de F en CI: S no lo toma; F (misma rama) lo renueva');
  r.motivo_ocupado = t2.motivo;
  // T3 / T4 / T5 (decisión pura con el turno leído)
  const tu = { rama: 'claude/f11a', rev: 'rev/ccccccc', at: now };
  const yoS = { rama: 'claude/s6' };
  ok(!T.decidir(tu, yoS, run('completed', 'success', now + 10 * MIN), now + 25 * MIN).libre && T.decidir(tu, yoS, run('completed', 'success', now + 10 * MIN), now + 41 * MIN).libre, 'T3 verde sin publicar: ocupado < 30 min, libre después');
  ok(T.decidir(tu, yoS, run('completed', 'failure', now + 10 * MIN), now + 11 * MIN).libre && T.decidir(tu, yoS, run('completed', 'cancelled', now + 10 * MIN), now + 11 * MIN).libre, 'T4 CI rojo o cancelado: libre');
  ok(!T.decidir(tu, yoS, null, now + 5 * MIN).libre && T.decidir(tu, yoS, null, now + 16 * MIN).libre && T.decidir(tu, yoS, run('in_progress', null), now + 151 * MIN).libre, 'T5 sin CI a los 15 min o 150 min: caducado');
  // T6 carrera: S toma primero (con el de F ya libre por rojo); F, con su foto vieja, no pisa
  const rojo = () => run('completed', 'failure', now + 7 * MIN);
  const t6s = T.tomar({ cwd: S, rama: 'claude/s6', rev: 'rev/ddddddd', now: now + 8 * MIN, runDe: rojo });
  const porRev = (rv) => (rv === 'rev/ccccccc' ? rojo() : enCI()); // la foto vieja de F ve su turno rojo (libre); el de S, en CI
  const t6f = T.tomar({ cwd: F, rama: 'claude/f7', rev: 'rev/eeeeeee', now: now + 8 * MIN, runDe: porRev, sinFetch: true });
  g(S, 'fetch -q origin');
  ok(t6s.ok && !t6f.ok && /claude\/s6/.test(g(S, 'show origin/NEXOCHAT:' + T.ARCHIVO)), 'T6 carrera: la foto vieja no pisa el turno que otra tomó');
  // T7
  const t7 = T.soltar({ cwd: S, rama: 'claude/s6' });
  const t7b = T.tomar({ cwd: F, rama: 'claude/f7', rev: 'rev/eeeeeee', now: now + 9 * MIN, runDe: enCI });
  ok(t7.ok && t7b.ok, 'T7 soltar tras publicar: queda libre para la otra');
  // T9–T12 (24-12, dueño: «se están retrasando mucho… de raíz»): la siguiente no espera parada a que acabe la anterior
  const enc = { rama: 'claude/s6', contiene: () => true };
  ok(T.decidir(tu, enc, run('in_progress', null), now + 5 * MIN).libre && !T.decidir(tu, { rama: 'claude/s6', contiene: () => false }, run('in_progress', null), now + 5 * MIN).libre
    && T.decidir(tu, enc, run('completed', 'success', now + 10 * MIN), now + 11 * MIN).libre, 'T9 con la revisión de F en curso o publicándose: S sube si la lleva dentro; si no la lleva, espera');
  const seg = Object.assign({}, tu, { rama: 'claude/s6', sobre: 'rev/ccccccc' }), yo3 = { rama: 'claude/f9', contiene: () => true };
  ok(!T.decidir(seg, yo3, run('in_progress', null), now + 5 * MIN, run('in_progress', null)).libre && T.decidir(seg, yo3, run('in_progress', null), now + 5 * MIN, run('completed', 'success')).libre, 'T10 dos a la vez como mucho: la tercera espera a que acabe la primera');
  ok(T.decidir(seg, { rama: 'claude/f11a', contiene: () => false }, run('in_progress', null), now + 5 * MIN, run('completed', 'failure')).libre, 'T11 la de abajo salió roja: su arreglo no espera a la que iba encima');
  g(F, 'fetch -q origin'); g(F, 'checkout -q -b x1'); fs.writeFileSync(path.join(F, 'a1'), '1'); g(F, 'add -A'); g(F, 'commit -qm a1');
  const r1 = 'rev/' + g(F, 'rev-parse --short=7 HEAD'); g(F, 'push -q origin HEAD:refs/heads/' + r1);
  T.soltar({ cwd: F, rama: 'claude/f7' });
  const p1 = T.tomar({ cwd: F, rama: 'x1', rev: r1, now, runDe: enCI });
  g(S, 'fetch -q origin'); g(S, 'checkout -q -B y1 origin/NEXOCHAT');
  const sinElla = T.tomar({ cwd: S, rama: 'y1', rev: 'rev/1111111', now: now + MIN, runDe: enCI });
  g(S, 'fetch -q origin ' + r1); g(S, 'merge -q --no-edit FETCH_HEAD');
  const conElla = T.tomar({ cwd: S, rama: 'y1', rev: 'rev/2222222', now: now + 2 * MIN, runDe: enCI });
  g(F, 'fetch -q origin NEXOCHAT'); const l12 = T.leer(g(F, 'show origin/NEXOCHAT:' + T.ARCHIVO));
  const s12 = T.soltar({ cwd: F, rama: 'x1' }); g(F, 'fetch -q origin NEXOCHAT');
  ok(p1.ok && !sinElla.ok && conElla.ok && l12 && l12.rama === 'y1' && l12.sobre === r1 && s12.ok && T.leer(g(F, 'show origin/NEXOCHAT:' + T.ARCHIVO)).rama === 'y1', 'T12 con git de verdad: sin llevarla dentro, no; con ella, sí; al publicar la primera el turno sigue siendo de la segunda');
  // T13 (24-12, rev/2c9d3d9 verde y negada): publicada la primera, la segunda ya la lleva; con historias cruzadas `HEAD...NEXOCHAT` decía que
  // NEXOCHAT traía código nuevo. Se mira lo que de verdad cambia al juntarlos.
  g(F, 'fetch -q origin NEXOCHAT'); g(F, 'checkout -q -B nx origin/NEXOCHAT'); g(F, 'merge -q --no-ff -m pub ' + g(F, 'rev-parse x1')); g(F, 'push -q origin HEAD:refs/heads/NEXOCHAT');
  g(S, 'fetch -q origin'); const cruz = T.trae(S);
  fs.writeFileSync(path.join(F, 'nuevo.js'), '1'); g(F, 'add -A'); g(F, 'commit -qm nuevo'); g(F, 'push -q origin HEAD:refs/heads/NEXOCHAT'); g(S, 'fetch -q origin');
  const nuevo = T.trae(S);
  ok(!cruz.some((x) => x !== T.ARCHIVO) && nuevo.includes('nuevo.js'), 'T13 publicada la primera, la segunda no trae nada nuevo; con código nuevo de verdad, sí');
  // T8
  const sub = fs.readFileSync(path.join(__dirname, 'subir.js'), 'utf8');
  const iRev = sub.indexOf("empujar('rev/'"), iTom = sub.indexOf('turno_publicar').valueOf();
  ok(/TP\.tomar\(/.test(sub) && /TP\.soltar\(/.test(sub) && iTom > 0 && sub.lastIndexOf('TP.tomar(', iRev) > 0, 'T8 subir.js toma el turno en revisar antes de empujar y lo suelta al publicar');
} catch (e) { ok(false, 'error: ' + e.message); }
try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* */ }
r.resultado = fallos ? 'FALLO' : 'OK';
console.log('TURNO ' + JSON.stringify(r));
process.exit(fallos ? 1 : 0);
