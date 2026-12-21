// Tren por ítem (coordinador 20-12: «un rojo no bloquea a los demás»). `node tests/sim/subir.js tren <sha1> <sha2> …`:
// cada sha entra solo si su rev/<sha7> salió VERDE en CI y docs/APROBACIONES.md (origin/NEXOCHAT) tiene una línea APROBADO con «rev/<sha7>» o el sha7.
// Los que entran se juntan uno a uno (merge --no-ff) sobre origin/NEXOCHAT en una copia aparte; si uno choca queda fuera y sigue el siguiente.
// Funciones puras exportadas (se prueban en tren.test.js); el git y la API los pone subir.js.
'use strict';

// ¿hay línea APROBADO con rev/<sha7> o el sha7? (no cuenta «NO APROBADO»)
function tieneAPR(texto, sha7) {
  const re = new RegExp('(^|[^0-9a-f])' + sha7 + '([^0-9a-f]|$)');
  return String(texto || '').split('\n').some((l) => /(^|[^A-Za-z])APROBADO/.test(l) && !/NO\s+APROBADO/i.test(l) && re.test(l));
}
// → { entra, motivo }   ci: 'verde' | 'rojo' | 'sin'
function decidir({ sha7, ci, apr }) {
  if (ci === 'sin') return { entra: false, motivo: 'fuera ' + sha7 + ': sin CI' };
  if (ci !== 'verde') return { entra: false, motivo: 'fuera ' + sha7 + ': CI rojo' };
  if (!apr) return { entra: false, motivo: 'fuera ' + sha7 + ': sin APR' };
  return { entra: true, motivo: 'dentro ' + sha7 };
}
// entradas: [{ sha7, ci, apr }]; juntar(sha7) → true si se juntó, false si chocó (el llamador ya hizo merge --abort)
function armar(entradas, juntar) {
  const dentro = [], fuera = [];
  for (const e of entradas) {
    const d = decidir(e);
    if (!d.entra) { fuera.push(d.motivo); continue; }
    let ok = false; try { ok = juntar(e.sha7); } catch (x) { ok = false; }
    if (ok) dentro.push(e.sha7); else fuera.push('fuera ' + e.sha7 + ': choca al juntar');
  }
  return { dentro, fuera };
}
// estado de CI de un sha a partir de sus runs de rev/* (lista de la API)
function estadoCI(runs) {
  const rs = (runs || []).filter((r) => /^rev\//.test(r.head_branch || ''));
  if (!rs.length) return 'sin';
  if (rs.some((r) => r.status === 'completed' && r.conclusion === 'success')) return 'verde';
  return 'rojo';
}
// FOCO 22 (2): rojo aislado. pasa(lista) → true si la zona de NEXOCHAT + esa lista (en ese orden) sale verde (lanzar = rojo).
// Bisección por prefijos (NEXOCHAT solo se da por verde: ya está publicado): el ítem que enciende el rojo sale y se repite con el
// resto; con k rojos cuesta ~1 + k·(log2 n + 1) zonas en vez de n. Si el rojo es por combinación, sale el último que lo enciende.
function aislarRojos(items, pasa) {
  const ok = (l) => { try { return pasa(l) === true; } catch (e) { return false; } };
  const dentro = items.slice(), fuera = [];
  while (dentro.length && !ok(dentro)) {
    let lo = 0, hi = dentro.length; // ok(prefijo lo) verde, ok(prefijo hi) rojo
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ok(dentro.slice(0, m))) lo = m; else hi = m; }
    // el primero sale rojo solo: ¿o es NEXOCHAT sola la roja? (revisora faa31e0) → se dice y no se saca a nadie
    if (hi === 1 && !fuera.length && !ok([])) return { dentro: items.slice(), fuera: [], baseRoja: true };
    fuera.push('fuera ' + dentro[hi - 1] + ': rojo en zona del tren (bisección)');
    dentro.splice(hi - 1, 1);
  }
  return { dentro, fuera };
}
function lista(r) { return r.dentro.map((s) => 'dentro ' + s).concat(r.fuera).join('\n'); }
module.exports = { tieneAPR, decidir, armar, estadoCI, lista, aislarRojos };
