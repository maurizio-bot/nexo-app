// group_roles.js (S3, 13-12) — roles, permisos y el filtro ÚNICO de escritura de un grupo. PURO y SIN dependencias: lo usan
// group_state.js (que lo re-exporta), group_admin.js, group_sync.js (gsy), group_history.js (ghr) y chat_actions.js (edit/pin/dsp).
// PORQUÉ aparte: group_state.js importa @noble (firmas) y ble_sync → group_sync lo cargaría en pruebas sin node_modules (rojo #3349).
function _nid(x) { return (x || '').toString().toLowerCase().trim(); }
function _has(a, x) { return (a || []).indexOf(x) >= 0; }

// Estado implícito de un grupo VIEJO (sin estado firmado): el que lo creó (según este teléfono) es el único admin, modo colegas
// (así sigue igual que antes: todos escriben, agregan y renombran; expulsar, solo el creador)
export function gsImplicit(g) {
  var m = (g.members || []).slice(), cr = _nid(g.createdBy);
  if (!_has(m, cr)) cr = m[0] || null;   // el creador ya no está: manda el miembro más antiguo
  return { g: g.id, v: 0, p: '', cr: cr, ad: cr ? [cr] : [], md: 'o', ow: 0, oa: 0, m: m, bl: [], n: g.name || '', ph: '', by: null, t: 0, sg: '' };
}

// ---- roles y permisos ----
export function gsOpen(s) { return !s.cr && !s.ad.length; }
export function gsIsAdmin(s, x) { x = _nid(x); return _has(s.m, x) && (gsOpen(s) || _has(s.ad, x)); }
// Quien hace de creador: el creador; si no lo hay, el admin más antiguo; en un grupo abierto, cualquiera
export function gsIsBoss(s, x) { x = _nid(x); return _has(s.m, x) && (gsOpen(s) || (s.cr ? s.cr === x : s.ad[0] === x)); }
export function gsCan(s, x, what, target) {
  x = _nid(x);
  if (!s || !_has(s.m, x)) return false;
  if (gsOpen(s)) return true;
  switch (what) {
    case 'write': return !s.ow || gsIsAdmin(s, x);
    case 'edit': return s.md === 'o' || gsIsAdmin(s, x);                    // nombre y foto (y compartir el fondo)
    case 'add': return s.oa ? gsIsAdmin(s, x) : true;
    case 'kick': {
      var tg = _nid(target);
      if (!_has(s.m, tg) || tg === x || tg === s.cr) return false;        // al creador, nunca
      if (_has(s.ad, tg)) return gsIsBoss(s, x);                          // a un admin, solo el creador
      return s.md === 'c' ? gsIsAdmin(s, x) : gsIsBoss(s, x);
    }
    case 'block': case 'unblock': case 'demote': case 'settings': return gsIsBoss(s, x);
    case 'promote': return gsIsAdmin(s, x);
  }
  return false;
}

// S3 (seguridad 3341, E-5 + ghr; CONFIRMADO 13-12): ÚNICO filtro de escritura para todo lo que entra a un grupo (mensaje, adjunto,
// edición, fijar, temporales), venga por donde venga. PURO. g = el grupo (con s/sl/members/joinedAt), autor = quien lo escribió.
//  'vivo' (directo, sobre, gsy, edit, pin, dsp): con el estado de HOY; una fecha atrasada no compra permiso (soft-fail de Matrix).
//  'hist' (ghr, el historial que pedí al entrar): con el estado firmado de SU hora (g.sl) y el autor miembro entonces; lo posterior a mi
//   alta (g.joinedAt) o del futuro (+2 min) no es historial: fuera (lo de después de entrar llega en vivo).
export var GS_FUTURO_MS = 120000;
export function gsWriteOk(g, autor, ts, modo, now) {
  if (!g) return false;
  var s = g.s || gsImplicit(g);
  if (modo === 'hist') {
    now = typeof now === 'number' ? now : Date.now(); ts = Number(ts);
    if (!(ts > 0) || ts > now + GS_FUTURO_MS || (Number(g.joinedAt) > 0 && ts > Number(g.joinedAt))) return false;
    var sl = (g.sl || []).filter(function(x) { return x && typeof x.t === 'number'; }).sort(function(a, b) { return a.v - b.v; });
    if (sl.length) { s = sl[0]; for (var i = 1; i < sl.length && sl[i].t <= ts; i++) s = sl[i]; } // antes del primero guardado: el más viejo
  }
  return gsCan(s, autor, 'write');
}
