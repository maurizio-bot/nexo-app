/**
 * Nexbeat — S #6 / S-2, lógica pura de la vía de los guardianes para lo de Google (revisora 20-12 11:28; opción C del coordinador, diseño
 * APR + CONF q1–q5 del validador en docs/APROBACIONES.md c6baaf0). Sin estado ni red.
 *  - copiaKwEstado: con W y guardianes vivos, ¿se sella con W ('kw', ≥ tw con su parte vigente), con el PIN ('pin') o queda «pendiente»
 *    (< tw con parte y sin PIN Argon2id: la v3 de Google se CONGELA, ni se borra ni se sube, y la app pide crear el PIN)? (q3: solo datos locales)
 *  - kwAvisoToca: el aviso «crea tu PIN» sale una vez y «Ahora no» lo calla 7 días (la línea de Ajustes no se apaga, q4).
 *  - kwsDeDueno: las partes de W de cerca SOLO del dueño de la copia (una parte ajena con ep|i válido no tapa la buena).
 *  - kwGuardar: el guardián no pisa su parte con una de época menor.
 */
var HEX64 = /^[0-9a-f]{64}$/;
export var KW_AVISO_MS = 7 * 86400000;
function _nid(x) { return String(x || '').trim().toLowerCase(); }
function _tw(n, t) { n = Number(n) || 0; return n < 2 ? 1 : Math.min(n, Math.max(2, Number(t) || 2)); }

/** s: estado de Fénix del dueño; pin: ¿hay PIN Argon2id? → 'kw' | 'pin' | 'pendiente' | null (sin W o sin guardianes vivos). */
export function copiaKwEstado(s, pin) {
  if (!s || !HEX64.test(s.kw || '')) return null;
  var vivos = Object.keys(s.nodes || {}).filter(function(g) { return !s.nodes[g].lost; });
  if (!vivos.length) return null;
  var con = vivos.filter(function(g) { return s.nodes[g].kwEp === s.kwEp; }).length;
  if (con >= _tw(s.n, s.t) && (s.n >= 2 || pin)) return 'kw';
  return pin ? 'pin' : 'pendiente';
}

/** ¿Toca mostrar el aviso «crea tu PIN»? st.pinPideAt = cuándo salió (o se pospuso) por última vez. */
export function kwAvisoToca(st, now) { var at = Number(st && st.pinPideAt) || 0; return !at || now - at > KW_AVISO_MS; }

/** r.kws ({ dueño: { 'ep|i': v } }) → [{ ep, i, v }] solo del dueño nx. */
export function kwsDeDueno(rkws, nx) {
  var m = (rkws || {})[_nid(nx)] || {}, out = [];
  Object.keys(m).forEach(function(k) {
    var q = k.split('|'), ep = Number(q[0]), i = Number(q[1]);
    if (ep >= 1 && Number.isInteger(i) && i >= 1 && i <= 255 && HEX64.test(m[k] || '')) out.push({ ep: ep, i: i, v: m[k] });
  });
  return out;
}

/** La parte de W que guarda el guardián: la nueva (p.kw) si es válida y no de una época menor que la guardada; si no, la de antes. */
export function kwGuardar(cur, p) {
  var k = p && p.kw, old = cur && cur.kw;
  var ok = !!(k && HEX64.test(k.v || '') && Number.isInteger(k.i) && k.i >= 1 && k.i <= 255 && k.ep >= 1);
  if (ok && !(old && old.ep > k.ep)) return { i: k.i, v: k.v, ep: k.ep };
  return old && ok ? old : null;
}
