/**
 * Nexbeat — COPIA DE LA CUENTA en el teléfono y en Google (Fénix fase 3 puntos 2 y 3, 06-12; docs/FENIX.md §Fase 3).
 *  - Copia del teléfono: archivo cifrado con contraseña (copia_cripto.js) que el usuario guarda con el selector de Android (SAF
 *    ACTION_CREATE_DOCUMENT, sugerido en Documentos/Nexbeat). PORQUÉ el selector: tras reinstalar, Android 13+ no deja leer un archivo de
 *    la instalación anterior sin él; al crearla se toma permiso PERSISTENTE (takePersistableUriPermission) y la copia se refresca sola
 *    cuando cambian los contactos o las claves. Si el permiso se pierde, se avisa (evento nexo:copia:perdida).
 *  - Google Block Store: solo con servicios de Google; sin preguntar nada. Guarda L y, si cabe, la cuenta cifrada con L. Sin Google, el
 *    nativo contesta { disponible: false } y aquí no se hace nada más.
 *  - Tras recuperar con una copia, el kx lleva «rs» (copiaResetMark, como Fénix): los contactos empiezan sesiones nuevas del protocolo 2.
 * Estado en nexo_copia.json (almacenamiento de la app, cifrado en reposo): { nx, L, uri, D, kdf, wp, hash, wlL, bsHash, perdido, restoredAt }.
 */
import { _plugin, _nid, _load, _save, _sha } from './fenix_util.js';
import { cuentaSerializar, cuentaEscribir, cuentaValida } from './cuenta_datos.js';
import { llaveNueva, envolverConClave, archivoCopia, leerArchivo, abrirArchivo, entradasBS, leerBS } from './copia_cripto.js';

var FILE = 'nexo_copia.json', NOMBRE = 'Nexbeat-cuenta.nexbeat', RESET_MS = 7 * 86400000, TICK_MS = 60000;
var _st = null, _busy = false, _timer = null, _deb = null, _bi = null, _sinGoogle = false; // _sinGoogle: solo en esta sesión de la app

function _pl() { return _plugin(); }
function _saveSt() { return _save(FILE, JSON.stringify(_st || {})); }
async function _loadSt() { if (_st) return _st; try { _st = JSON.parse(await _load(FILE) || 'null') || {}; } catch (e) { _st = {}; } return _st; }

/** ¿Qué sabe hacer la parte nativa? (un Kotlin anterior no tiene estos métodos: entonces no se ofrece nada) */
export function copiaNativa() { var p = _pl(); return { saf: !!(p && typeof p.copiaCrear === 'function' && typeof p.copiaAbrir === 'function'), bs: !!(p && typeof p.bsLeer === 'function') }; }
/** Para el kx (ble_keys.js): fecha de la recuperación con una copia (7 días), como Fenix.resetMark() */
export function copiaResetMark() { if (!_st) { _loadSt().catch(function() {}); return 0; } return (_st && _st.restoredAt && Date.now() - _st.restoredAt < RESET_MS) ? _st.restoredAt : 0; }
/** Estado para la pantalla: { hay, perdido, uri } */
export function copiaEstado() { return { hay: !!(_st && _st.uri), perdido: !!(_st && _st.perdido), uri: (_st && _st.uri) || '' }; }

// ── Al arrancar la app ────────────────────────────────────────────────────────────────────────────────────────────────────
export async function copiaInstalar(bi) {
  _bi = bi; await _loadSt();
  var kick = function() { clearTimeout(_deb); _deb = setTimeout(function() { copiaSync().catch(function() {}); }, 2000); };
  window.addEventListener('nexo:ble:contactAdded', kick);
  window.addEventListener('nexo:ble:contactRemoved', kick);
  window.addEventListener('nexo:copia:cambio', kick);
  clearInterval(_timer); _timer = setInterval(function() { copiaSync().catch(function() {}); }, TICK_MS);
  setTimeout(function() { copiaSync().catch(function() {}); }, 5000);
}

/** Refresca la copia del teléfono y la de Google si la cuenta cambió. Devuelve lo que hizo (para el registro y las pruebas). */
export async function copiaSync() {
  _bi = _bi || window.bleInterface || null;
  if (_busy || !_bi) return null;
  _busy = true;
  try {
    var acc = await cuentaSerializar(_bi); if (!acc) return null;
    var st = await _loadSt(), pl = _pl(), hecho = {};
    if (st.nx && st.nx !== acc.nexoId) { console.warn('[COPIA] La copia era de otra cuenta (' + st.nx + '): empiezo de cero'); _st = st = {}; }
    st.nx = acc.nexoId;
    var h = await _sha(JSON.stringify(acc));
    var fx = _bi.fenix, buscando = !!(fx && fx.recovery); // recuperando con Fénix: no pisar lo que haya en Google
    // Google Block Store
    if (copiaNativa().bs && !buscando && !_sinGoogle && (h !== st.bsHash || !st.L)) {
      var r = await pl.bsLeer().catch(function() { return null; });
      if (r && r.disponible) {
        if (!st.L) st.L = llaveNueva();
        var e = await entradasBS(acc, st.L);
        var viejas = Object.keys(r.entradas || {}).filter(function(k) { return /^nexbeat_/.test(k) && !(k in e.entradas); });
        var g = await pl.bsGuardar({ entradas: e.entradas, borrar: viejas }).catch(function(err) { return { ok: false, error: String(err && err.message || err) }; });
        if (g && g.ok) { st.bsHash = h; hecho.google = e.grande ? 'llave' : 'cuenta'; console.log('[COPIA] Google Block Store al día (' + (e.grande ? 'solo la llave: la cuenta no cabe' : e.trozos + ' trozos') + (g.nube ? ', con copia en la nube cifrada de extremo a extremo' : ', solo en este teléfono') + ')'); }
        else console.warn('[COPIA] Block Store no guardó: ' + ((g && g.error) || '?'));
      } else if (r && r.disponible === false) { _sinGoogle = true; console.log('[COPIA] Sin servicios de Google: sin copia en Google (' + (r.error || 'no disponible') + ')'); }
    }
    // Copia del teléfono (archivo elegido por el usuario, permiso persistente)
    if (st.uri && !st.perdido && st.D && (h !== st.hash || (st.L || '') !== (st.wlL || ''))) {
      var txt = await archivoCopia(acc, st, st.L);
      var w = await pl.copiaEscribir({ uri: st.uri, contenido: txt }).catch(function(err) { return { ok: false, error: String(err && err.message || err) }; });
      if (w && w.ok) { st.hash = h; st.wlL = st.L || ''; hecho.telefono = true; console.log('[COPIA] Copia del teléfono al día (' + acc.contacts.length + ' contactos)'); }
      else if (w && w.perdido) {
        st.perdido = true; console.warn('[COPIA] Se perdió el permiso para escribir la copia del teléfono: ' + (w.error || ''));
        try { window.dispatchEvent(new CustomEvent('nexo:copia:perdida', { detail: {} })); } catch (e2) {}
      } else console.warn('[COPIA] No se pudo escribir la copia del teléfono: ' + ((w && w.error) || '?'));
    }
    await _saveSt();
    return hecho;
  } finally { _busy = false; }
}

/** Crear la copia del teléfono con esta contraseña: selector de Android (un toque) y queda con permiso persistente. */
export async function copiaCrear(pass) {
  _bi = _bi || window.bleInterface || null;
  var pl = _pl(); if (!copiaNativa().saf || !_bi) return { error: 'sin soporte' };
  var acc = await cuentaSerializar(_bi); if (!acc) return { error: 'sin cuenta' };
  var st = await _loadSt();
  if (st.nx && st.nx !== acc.nexoId) _st = st = {};
  st.nx = acc.nexoId;
  var env = await envolverConClave(pass, acc.nexoId, llaveNueva());
  var tmp = { D: env.D, kdf: env.kdf, wp: env.wp };
  var txt = await archivoCopia(acc, tmp, st.L);
  var r = await pl.copiaCrear({ nombre: NOMBRE, contenido: txt }).catch(function(e) { return { error: String(e && e.message || e) }; });
  if (!r || r.cancelado || !r.uri) return { cancelado: !!(r && r.cancelado), error: r && r.error };
  st.uri = r.uri; st.D = tmp.D; st.kdf = tmp.kdf; st.wp = tmp.wp; st.perdido = false; st.wlL = st.L || '';
  st.hash = r.ok === false ? null : await _sha(JSON.stringify(acc));
  await _saveSt();
  console.log('[COPIA] Copia de la cuenta creada en el teléfono (' + acc.contacts.length + ' contactos)');
  return { ok: true };
}

// ── Antes de arrancar (portada: «Ya tengo cuenta» / «Crear cuenta») ─────────────────────────────────────────────────────────
/** Lo que hay en Google Block Store: { disponible, info: { nx, L, acc|null } | null } */
export async function bsMirar() {
  var pl = _pl(); if (!copiaNativa().bs) return { disponible: false, info: null };
  var r = await pl.bsLeer().catch(function() { return null; });
  if (!r || !r.disponible) return { disponible: false, info: null };
  var info = await leerBS(r.entradas || {});
  if (info && info.acc && !cuentaValida(info.acc)) info.acc = null;
  return { disponible: true, info: info };
}
/** «Crear cuenta» con restos de otra: se borra lo de Google de este teléfono (la cuenta nueva pondrá lo suyo). */
export function olvidarRestos() { var pl = _pl(); return (pl && typeof pl.bsBorrar === 'function') ? pl.bsBorrar().catch(function() {}) : Promise.resolve(); }

async function _trasRecuperar(acc, extra) {
  var n = await cuentaEscribir(acc);
  _st = Object.assign({ nx: _nid(acc.nexoId), restoredAt: Date.now() }, extra || {});
  await _saveSt();
  return n;
}
/** Recupera con lo de Google (sin preguntar nada). Devuelve el número de contactos. */
export function restaurarDesdeBS(info) { return _trasRecuperar(info.acc, { L: info.L }); }

/** Selector de Android para elegir la copia: { cancelado } | { o, uri } | { error: 'formato' } */
export async function elegirCopia() {
  var pl = _pl(); if (!copiaNativa().saf) return { cancelado: true };
  var r = await pl.copiaAbrir({}).catch(function(e) { return { cancelado: true, error: String(e && e.message || e) }; });
  if (!r || r.cancelado || !r.uri) return { cancelado: true };
  var o = leerArchivo(r.contenido);
  return o ? { o: o, uri: r.uri, escribible: r.escribible !== false } : { error: 'formato' };
}
/** Abre la copia elegida (contraseña o L de Google) y escribe la cuenta. Lanza Error('clave') / Error('danada') sin escribir nada. */
export async function restaurarDesdeArchivo(sel, cred, L) {
  var r = await abrirArchivo(sel.o, cred);
  if (!cuentaValida(r.acc)) throw new Error('danada');
  // la misma copia sigue siendo la del teléfono (mismo archivo, misma contraseña) y se refresca sola desde ya
  var extra = { D: r.D, kdf: sel.o.kdf, wp: sel.o.wp, L: L || undefined, wlL: '' };
  if (sel.escribible && sel.uri) extra.uri = sel.uri;
  return _trasRecuperar(r.acc, extra);
}
