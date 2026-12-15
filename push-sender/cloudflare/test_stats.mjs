// S11 (14A, diseño 16 E3): contadores de toques por tipo y día (statsOp). Sin red: almacén en memoria. Uso: node test_stats.mjs
import { statsOp, STAT_TIPOS } from './worker.js';

const m = new Map();
const store = { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); } };
const DIA = 86400000, T0 = Date.UTC(2026, 11, 15, 12, 0, 0);
const r = {};

r.tipos = JSON.stringify(STAT_TIPOS) === JSON.stringify(['crudo', 's1', 's2', 'seal', 'revoke']);
// 1) cada tipo suma 1 por llamada, por día
for (const t of STAT_TIPOS) { const x = await statsOp(store, { stats: t }, T0); if (!x.ok) r.tipos = false; }
await statsOp(store, { stats: 'crudo' }, T0); await statsOp(store, { stats: 'crudo' }, T0);
const hoy = (await statsOp(store, { statsGet: 1 }, T0)).dias['2026-12-15'];
r.cuenta_por_tipo = !!hoy && hoy.crudo === 3 && hoy.s1 === 1 && hoy.s2 === 1 && hoy.seal === 1 && hoy.revoke === 1;
// 2) otro día va aparte
await statsOp(store, { stats: 's2' }, T0 - DIA);
const g = (await statsOp(store, { statsGet: 1 }, T0)).dias;
r.dias_separados = g['2026-12-14'].s2 === 1 && !g['2026-12-14'].crudo && g['2026-12-15'].s2 === 1;
// 3) tipo desconocido: ok:false y no cuenta nada
const antes = JSON.stringify([...m.entries()]);
const bad = await statsOp(store, { stats: 'otro' }, T0), bad2 = await statsOp(store, {}, T0);
r.desconocido_no_cuenta = bad.ok === false && bad2.ok === false && JSON.stringify([...m.entries()]) === antes;
// 4) statsGet devuelve solo los últimos 14 días
await statsOp(store, { stats: 's1' }, T0 - 13 * DIA); await statsOp(store, { stats: 's1' }, T0 - 14 * DIA); await statsOp(store, { stats: 's1' }, T0 - 30 * DIA);
const ds = Object.keys((await statsOp(store, { statsGet: 1 }, T0)).dias);
r.solo_14_dias = ds.includes('2026-12-02') && !ds.includes('2026-12-01') && !ds.includes('2026-11-15') && ds.every((d) => d >= '2026-12-02');

const ok = Object.values(r).every((v) => v === true);
console.log('TEST_STATS ' + JSON.stringify(r) + ' → ' + (ok ? 'OK' : 'FAIL'));
process.exit(ok ? 0 : 1);
