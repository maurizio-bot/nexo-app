/**
 * Nexbeat — COPIA DE LA CUENTA en el teléfono y en Google (Fénix fase 3 puntos 2 y 3, 06-12; docs/FENIX.md §Fase 3).
 *  - Copia del teléfono: archivo cifrado con contraseña (copia_cripto.js). Dueño 07-12: SOLO si el usuario enciende el interruptor de
 *    Ajustes → Copia de seguridad (apagado por defecto; ya no se ofrece sola) y en un lugar AUTOMÁTICO, sin elegir carpeta (nativo
 *    copiaGuardar: Android 10+ MediaStore en Documentos/Nexbeat/Nexbeat-cuenta.nexbeat). Se refresca sola cuando cambian los contactos o
 *    las claves; si el archivo de antes ya no se puede reescribir (borrado, de otra instalación), el nativo crea otro y se sigue. Si no se
 *    puede escribir en ningún sitio, se avisa (evento nexo:copia:perdida). Al apagarla se deja de actualizar y se borra el archivo.
 *    Para recuperar, el selector de Android (ACTION_OPEN_DOCUMENT, un toque): tras reinstalar es lo que deja leer el archivo anterior.
 *  - Google Block Store: solo con servicios de Google. Guarda L y, si cabe, la cuenta cifrada con L. Sin Google, el nativo contesta
 *    { disponible: false } y aquí no se hace nada más. Seguridad 07-12 (B): si la cuenta tiene PIN de Fénix o guardianes, lo de Google
 *    va con CANDADO (copia_cripto.js, v2): para abrirla hace falta ese PIN o que un guardián confirme en persona; sin PIN ni guardianes, desde la 3247 (E)
 *    no va a Google (y se borra lo de antes); Ajustes dice que primero la proteja (copiaEstado().sinCandado).
 *  - Tras recuperar con una copia, el kx lleva «rs» (copiaResetMark, como Fénix): los contactos empiezan sesiones nuevas del protocolo 2.
 * Estado en nexo_copia.json (almacenamiento de la app, cifrado en reposo): { nx, on, L, uri, D, kdf, wp, hash, wlL, bsHash, perdido, restoredAt,
 *   sinNube (dueño 27-12: «Borrar mis datos de internet»; nada va a Google hasta que lo vuelva a encender), nubePend (falta borrar lo de Google) }.
 */
import { _plugin, _nid, _load, _save, _sha } from './fenix_util.js';
import { cuentaSerializar, cuentaEscribir, cuentaValida } from './cuenta_datos.js';
import { llaveNueva, envolverConClave, archivoCopia, leerArchivo, abrirArchivo, entradasBS, leerBS, bsAbrirCandado } from './copia_cripto.js';
import { copiaKwEstado, kwAvisoToca } from './copia_kw.js'; // S #6 opción C
import { fxPinKey, fxPinA2 } from './fenix_regla.js';

var FILE = 'nexo_copia.json', NOMBRE = 'Nexbeat-cuenta.nexbeat', RESET_MS = 7 * 86400000, TICK_MS = 60000, PINVIEJO_MS = 86400000;
var _st = null, _busy = false, _timer = null, _deb = null, _bi = null, _sinGoogle = false; // _sinGoogle: solo en esta sesión de la app

function _pl() { return _plugin(); }
function _saveSt() { return _save(FILE, JSON.stringify(_st || {})); }
async function _loadSt() { if (_st) return _st; try { _st = JSON.parse(await _load(FILE) || 'null') || {}; } catch (e) { _st = {}; } return _st; }

/** ¿Qué sabe hacer la parte nativa? abrir = recuperar con el selector; guardar = la copia en Documentos/Nexbeat (un Kotlin anterior no
 *  tiene estos métodos: entonces no se ofrece nada) */
export function copiaNativa() { var p = _pl(); return { abrir: !!(p && typeof p.copiaAbrir === 'function'), guardar: !!(p && typeof p.copiaGuardar === 'function'), bs: !!(p && typeof p.bsLeer === 'function') }; }
/** Para el kx (ble_keys.js): fecha de la recuperación con una copia (7 días), como Fenix.resetMark() */
export function copiaResetMark() { if (!_st) { _loadSt().catch(function() {}); return 0; } return (_st && _st.restoredAt && Date.now() - _st.restoredAt < RESET_MS) ? _st.restoredAt : 0; }
/** Estado para la pantalla: { on (interruptor), hay, perdido, uri } */
export function copiaEstado() { var on = !!(_st && _st.on); return { on: on, hay: on && !!_st.uri, perdido: on && !!_st.perdido, uri: (on && _st.uri) || '', googleAbierta: !!(_st && _st.bsAbierta), sinNube: !!(_st && _st.sinNube),
  // 3247 (E): hay Google pero la cuenta no va porque no tiene PIN de Fénix ni guardianes (Ajustes dice que primero la proteja)
  sinCandado: !!(_st && !_st.sinNube && _st.bsHash === 'sin-candado' && !_candado(_bi || window.bleInterface || null)),
  // P-21 D: PIN de Fénix del formato anterior (PBKDF2): la copia de Google está en pausa hasta cambiarlo (Ajustes lo dice)
  pinViejo: !(_st && _st.sinNube) && !_sinGoogle && copiaNativa().bs && _pinViejo(_bi || window.bleInterface || null),
  // S #6 opción C: copia de Google congelada (sin actualizar y con protección reducida) hasta crear el PIN o reunir a los guardianes
  kwPend: !!(_st && _st.kwPend) }; }

// P-21 (decisión D, tarjeta aprobada por el dueño 13-12): ¿el PIN de Fénix es del perfil viejo PBKDF2? Ese PIN ya no cierra lo de Google
// (_candado) y la vía «PIN + Google» se pierde sin que el dueño lo sepa: hay que decírselo para que lo cambie (siempre las dos vías)
function _pinViejo(bi) {
  var pz = bi && bi.fenix && bi.fenix.pz;
  return !!(pz && /^[0-9a-f]{64}$/.test(pz.kp || '') && Number(pz.i) > 0 && !fxPinA2(pz.i));
}

// Seguridad 07-12 (B): con qué se cierra lo de Google: el PIN de Fénix (su a2, sal y perfil) y/o K_bt (la parte en persona de los
// guardianes). null si la cuenta no tiene ni lo uno ni lo otro (entonces Google la abre sin preguntar, como antes)
function _candado(bi) {
  var fx = bi && bi.fenix, s = fx && fx.state, pz = fx && fx.pz, c = {};
  // P-21 (decisión D): el PIN con perfil PBKDF2 no cierra lo de Google (se probaría fuera de línea en horas): sin guardianes, como sin
  // candado (lo subido se borra); al poner el PIN nuevo (Argon2id) se reescribe todo
  if (pz && /^[0-9a-f]{64}$/.test(pz.kp || '') && /^[0-9a-f]{32}$/.test(pz.s || '') && fxPinA2(pz.i)) c.pin = { s: pz.s, i: pz.i, a2: pz.kp };
  var vivos = Object.keys((s && s.nodes) || {}).filter(function(g) { return !s.nodes[g].lost; });
  if (s && /^[0-9a-f]{64}$/.test(s.kw || '') && s.kws) {
    // S #6/S-2: con W, la kb de UN guardián ya no cierra lo de Google; W solo cuando ≥ tw guardianes ya tienen su parte de la partición vigente
    // (si no, solo el PIN; sin PIN, «pendiente»: opción C, la v3 se congela, ver copiaSync)
    if (copiaKwEstado(s, !!c.pin) === 'kw') c.kw = { W: s.kw, n: s.n, t: s.t, ep: s.kwEp | 0 };
  } else if (s && /^[0-9a-f]{64}$/.test(s.kb || '') && vivos.length) c.kb = s.kb;
  return (c.pin || c.kb || c.kw) ? c : null;
}

// ── Al arrancar la app ────────────────────────────────────────────────────────────────────────────────────────────────────
export async function copiaInstalar(bi) {
  _bi = bi; await _loadSt();
  var kick = function() { clearTimeout(_deb); _deb = setTimeout(function() { copiaSync().catch(function() {}); }, 2000); };
  window.addEventListener('nexo:ble:contactAdded', kick);
  window.addEventListener('nexo:ble:contactRemoved', kick);
  window.addEventListener('nexo:copia:cambio', kick);
  window.addEventListener('nexo:block', kick); // los bloqueados van en la cuenta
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
    var cd = _candado(_bi), cdH = cd ? await _sha(JSON.stringify(cd)) : '';
    // S #6 (o1′): M NUEVA al migrar a v4 y en cada partición de W (lo que ya estaba en Google con M vieja + kb de un guardián no abre lo nuevo)
    var mTag = cd ? (cd.kw ? 'kw' + cd.kw.ep : 'p') : '';
    if (cd && (!st.M || st.mTag !== mTag)) { st.M = llaveNueva(); st.mTag = mTag; st.bsV = 0; }
    // Prueba destructiva 3248 (N4/A4): L solo vive con candado y es NUEVA (la de antes del candado iba en claro en Google, v1): sin candado se
    // borra; al ponerlo, se estrena una (st.Lc) y lo de Google se reescribe con ella
    // P-21 (v3): L ya no existe; lo escrito en v1/v2 (L en claro) se reescribe una vez en v3 (st.bsV)
    delete st.L; delete st.Lc;
    var h = await _sha(JSON.stringify(acc)), hBS = await _sha(h + '|' + cdH);
    var fx = _bi.fenix, buscando = !!(fx && fx.recovery); // recuperando con Fénix: no pisar lo que haya en Google
    // Prueba destructiva 3247 (decisión E del dueño): SIN PIN de Fénix ni guardianes, la cuenta NO sube a Google (antes subía con L en claro
    // al lado: un teléfono con su cuenta de Google y su bloqueo de pantalla la abría entera sin preguntar nada), y lo que ya hubiera de
    // antes se BORRA de Block Store. Con PIN o guardianes, con candado (abajo). Las dos vías de recuperar siguen: PIN + Google, guardianes.
    // S #6 opción C (APR + CONF q1–q5): guardianes con W, < tw con su parte y sin PIN → «pendiente»: lo de Google (la v3) se CONGELA (ni se
    // borra ni se sube nada) y la app pide crear el PIN (1 vez; «Ahora no» = 7 días; Ajustes lo dice siempre). Se sale en el mismo turno en
    // que haya PIN Argon2id (sella ya por PIN + Google) o ≥ tw partes (v4 con g.kw); un PIN PBKDF2 viejo cuenta como sin PIN (q5)
    var fxs = _bi.fenix && _bi.fenix.state;
    var google = copiaNativa().bs && !st.sinNube;
    if (st.nubePend) await _nubeQuita(st);
    st.kwPend = !cd && !st.sinNube && copiaKwEstado(fxs, false) === 'pendiente';
    if (st.kwPend && kwAvisoToca(st, Date.now())) { st.pinPideAt = Date.now(); try { window.dispatchEvent(new CustomEvent('nexo:copia:kwpend', { detail: {} })); } catch (e) {} }
    if (!cd && !st.kwPend && google && !buscando && !_sinGoogle && st.bsHash !== 'sin-candado') {
      var r0 = await pl.bsLeer().catch(function() { return null; });
      if (r0 && r0.disponible) {
        var nuestras = Object.keys(r0.entradas || {}).filter(function(k) { return /^nexbeat_/.test(k); });
        var b0 = nuestras.length ? await pl.bsGuardar({ entradas: {}, borrar: nuestras }).catch(function(err) { return { ok: false, error: String(err && err.message || err) }; }) : { ok: true };
        if (b0 && b0.ok) { st.bsHash = 'sin-candado'; st.bsAbierta = false; hecho.google = 'sin candado'; console.log('[COPIA] Sin PIN de Fénix ni guardianes: la cuenta no va a Google' + (nuestras.length ? ' (borrada la copia abierta de antes)' : '')); }
        else console.warn('[COPIA] No se pudo borrar la copia abierta de Google: ' + ((b0 && b0.error) || '?'));
      } else if (r0 && r0.disponible === false) _sinGoogle = true;
    }
    // P-21 D: con el PIN viejo y Google, aviso para cambiarlo como mucho 1 vez al día («Ahora no» = hasta mañana) mientras siga así
    if (_pinViejo(_bi) && google && !buscando && !_sinGoogle && Date.now() - (st.pvAt || 0) >= PINVIEJO_MS) {
      var rp = await pl.bsLeer().catch(function() { return null; }); // sin Google no hay vía «PIN + Google» que perder: nada que decir
      if (rp && rp.disponible) { st.pvAt = Date.now(); try { window.dispatchEvent(new CustomEvent('nexo:copia:pinviejo', { detail: { guardianes: !!(cd && (cd.kb || cd.kw)) } })); } catch (e3) {} }
      else if (rp && rp.disponible === false) _sinGoogle = true;
    }
    // Google Block Store
    if (cd && google && !buscando && !_sinGoogle && (hBS !== st.bsHash || st.bsV !== (cd.kw ? 4 : 3))) {
      var r = await pl.bsLeer().catch(function() { return null; });
      if (r && r.disponible) {
        var e = await entradasBS(acc, null, cd, st.M);
        var viejas = Object.keys(r.entradas || {}).filter(function(k) { return /^nexbeat_/.test(k) && !(k in e.entradas); });
        var g = await pl.bsGuardar({ entradas: e.entradas, borrar: viejas }).catch(function(err) { return { ok: false, error: String(err && err.message || err) }; });
        if (g && g.ok) { st.bsHash = hBS; st.bsV = cd.kw ? 4 : 3; st.bsAbierta = !e.candado; hecho.google = e.grande ? 'llave' : 'cuenta'; console.log('[COPIA] Google Block Store al día (' + (e.grande ? 'solo la llave: la cuenta no cabe' : e.trozos + ' trozos') + (g.nube ? ', con copia en la nube cifrada de extremo a extremo' : ', solo en este teléfono') + ')'); }
        else console.warn('[COPIA] Block Store no guardó: ' + ((g && g.error) || '?'));
      } else if (r && r.disponible === false) { _sinGoogle = true; console.log('[COPIA] Sin servicios de Google: sin copia en Google (' + (r.error || 'no disponible') + ')'); }
    }
    // Copia del teléfono (solo con el interruptor encendido): Documentos/Nexbeat; si el archivo de antes ya no se puede reescribir, el
    // nativo crea otro y se sigue con ese
    var wk = cd ? 'M:' + st.M : ''; // con candado, el archivo se abre con M (wm); sin él, solo con su contraseña (3248: ya no «wl»)
    if (st.on && st.D && !st.perdido && copiaNativa().guardar && (!st.uri || h !== st.hash || wk !== (st.wlL || ''))) {
      var txt = await archivoCopia(acc, st, null, cd ? st.M : null);
      var w = await pl.copiaGuardar({ nombre: NOMBRE, uri: st.uri || '', contenido: txt }).catch(function(err) { return { ok: false, error: String(err && err.message || err) }; });
      if (w && w.ok && !st.on) { if (w.uri) pl.copiaBorrar({ uri: w.uri }).catch(function() {}); } // se apagó mientras se escribía
      else if (w && w.ok) {
        if (w.uri && w.uri !== st.uri) { if (st.uri) console.log('[COPIA] La copia de antes ya no se podía reescribir: sigo con una nueva en Documentos/Nexbeat'); st.uri = w.uri; }
        st.hash = h; st.wlL = wk; hecho.telefono = true; console.log('[COPIA] Copia del teléfono al día (' + acc.contacts.length + ' contactos)');
      } else if (w && w.perdido) {
        st.perdido = true; console.warn('[COPIA] No se puede escribir la copia del teléfono: ' + (w.error || ''));
        try { window.dispatchEvent(new CustomEvent('nexo:copia:perdida', { detail: {} })); } catch (e2) {}
      } else console.warn('[COPIA] No se pudo escribir la copia del teléfono: ' + ((w && w.error) || '?'));
    }
    await _saveSt();
    return hecho;
  } finally { _busy = false; }
}

/** Encender la copia del teléfono con esta contraseña: se crea SOLA en Documentos/Nexbeat (sin elegir carpeta) y queda encendida. */
export async function copiaCrear(pass) {
  _bi = _bi || window.bleInterface || null;
  var pl = _pl(); if (!copiaNativa().guardar || !_bi) return { error: 'sin soporte' };
  // SEG-M2: con ella se abre la cuenta en otro teléfono: con pregunta personal o firma puestas, igual que pasarla
  var fx = _bi.fenix; if (!(fx && fx.puertaPasar && await fx.puertaPasar().catch(function() { return false; }))) return { error: 'puerta' };
  var acc = await cuentaSerializar(_bi); if (!acc) return { error: 'sin cuenta' };
  var st = await _loadSt();
  if (st.nx && st.nx !== acc.nexoId) _st = st = {};
  st.nx = acc.nexoId;
  var env = await envolverConClave(pass, acc.nexoId, llaveNueva());
  var tmp = { D: env.D, kdf: env.kdf, wp: env.wp };
  var txt = await archivoCopia(acc, tmp, null); // (con candado, copiaSync le añade «wm» al momento)
  // pedir: lo encendió el usuario (en Android 8–9 se puede pedir el permiso de almacenamiento); con un archivo de antes, se reescribe
  var r = await pl.copiaGuardar({ nombre: NOMBRE, uri: (st.on && st.uri) || '', contenido: txt, pedir: true }).catch(function(e) { return { error: String(e && e.message || e) }; });
  if (!r || !r.ok || !r.uri) return { cancelado: !!(r && r.cancelado), error: (r && r.error) || 'no guardada' };
  st.on = true; st.uri = r.uri; st.D = tmp.D; st.kdf = tmp.kdf; st.wp = tmp.wp; st.perdido = false; st.wlL = '';
  st.hash = await _sha(JSON.stringify(acc));
  await _saveSt();
  console.log('[COPIA] Copia de la cuenta encendida y creada en Documentos/Nexbeat (' + acc.contacts.length + ' contactos)');
  return { ok: true };
}

/** Apagar la copia del teléfono: deja de actualizarse (se olvida la llave D) y se borra el archivo. → { borrada } */
export async function copiaApagar() {
  var st = await _loadSt(), uri = st.uri, pl = _pl(), borrada = true;
  st.on = false; delete st.D; delete st.kdf; delete st.wp; delete st.hash; delete st.wlL; delete st.perdido; delete st.uri;
  await _saveSt();
  if (uri) {
    var r = (pl && typeof pl.copiaBorrar === 'function') ? await pl.copiaBorrar({ uri: uri }).catch(function(e) { return { ok: false, error: String(e && e.message || e) }; }) : { ok: false, error: 'sin soporte' };
    borrada = !!(r && r.ok);
    if (!borrada) console.warn('[COPIA] Copia apagada, pero el archivo no se pudo borrar: ' + ((r && r.error) || '?'));
  }
  console.log('[COPIA] Copia del teléfono apagada' + (borrada ? ' y borrada' : ''));
  return { borrada: borrada };
}

// ── «Borrar mis datos de internet» (dueño 27-12) ────────────────────────────────────────────────────────────────────────────
async function _nubeQuita(st) {
  var r = await _pl().bsBorrar().catch(function() { return null; });
  if (r && r.ok) { st.nubePend = false; return 'borrado'; }
  if (r && r.disponible === false) { st.nubePend = false; return 'nada'; } // sin servicios de Google no hay copia allí
  st.nubePend = true; return 'fallo';
}
/** Quita la copia de Google y deja de subirla. → 'borrado' | 'nada' | 'fallo' (se reintenta solo) | 'puerta' (falta la pregunta personal) */
export async function nubeBorrar() {
  _bi = _bi || window.bleInterface || null;
  // quien tome el teléfono abierto no puede dejar al dueño sin su forma de recuperar la cuenta
  var fx = _bi && _bi.fenix; if (!(fx && fx.puertaPasar && await fx.puertaPasar().catch(function() { return false; }))) return 'puerta';
  if (!copiaNativa().bs || typeof _pl().bsBorrar !== 'function') return 'nada';
  (await _loadSt()).sinNube = true;
  while (_busy) await new Promise(function(ok) { setTimeout(ok, 50); }); // una subida a medias acaba antes de borrar
  _busy = true;
  try {
    var st = await _loadSt(), r; st.nx = st.nx || _nid(_bi.localNexoId); st.sinNube = true; st.nubePend = true; await _saveSt(); // si la app se cierra a mitad, sigue al abrir
    r = await _nubeQuita(st); st.bsHash = ''; st.bsV = 0; st.bsAbierta = false; st.kwPend = false; await _saveSt();
    console.log('[COPIA] Borrar mis datos de internet: Google ' + r);
    return r;
  } finally { _busy = false; }
}
/** «Volver a guardar mi cuenta en Google»: con llave nueva (lo que quedara de la copia de antes no abre la nueva) */
export async function nubeVolver() {
  var st = await _loadSt(); st.sinNube = false; st.nubePend = false; st.bsHash = ''; st.mTag = ''; await _saveSt();
  return copiaSync();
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
/** Recupera con lo de Google (solo con candado: la copia abierta v1 ya no, 3248 decisión B); (v2) hace falta cred = { pin } o { kbs } (lanza
 *  Error('candado') sin ella, Error('clave') si no abre). Devuelve el número de contactos. */
export async function restaurarDesdeBS(info, cred) {
  if (!info.candado) throw new Error('vieja'); // 3248 (decisión B): la copia abierta (v1) de Google ya no abre la cuenta
  var r = await bsAbrirConCandado(info, cred);
  if (!r.acc || !cuentaValida(r.acc)) throw new Error('danada');
  return _trasRecuperar(r.acc, { L: info.L, M: r.M });
}
/** Candado (v2): { acc|null, M } con el PIN de Fénix ({ pin }) o la K_bt de un guardián en persona ({ kbs }). Lanza Error('candado'|'clave') */
export async function bsAbrirConCandado(info, cred) {
  var c = {};
  if (cred && cred.pin != null && info.candado.pin) { c.a2 = await fxPinKey(cred.pin, info.candado.pin.s, info.candado.pin.i); if (c.a2) c.a2 = Array.prototype.map.call(c.a2, function(x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
  if (cred && Array.isArray(cred.kbs)) c.kbs = cred.kbs;
  if (cred && Array.isArray(cred.kws)) c.kws = cred.kws;
  if (cred && cred.guardianes >= 2) c.guardianes = cred.guardianes;
  if (!c.a2 && !(c.kbs && c.kbs.length) && !(c.kws && c.kws.length)) throw new Error(cred ? 'clave' : 'candado');
  return bsAbrirCandado(info, c);
}

/** Selector de Android para elegir la copia: { cancelado } | { o, uri } | { error: 'formato' } */
export async function elegirCopia() {
  var pl = _pl(); if (!copiaNativa().abrir) return { cancelado: true };
  var r = await pl.copiaAbrir({}).catch(function(e) { return { cancelado: true, error: String(e && e.message || e) }; });
  if (!r || r.cancelado || !r.uri) return { cancelado: true };
  var o = leerArchivo(r.contenido);
  return o ? { o: o, uri: r.uri, escribible: r.escribible !== false } : { error: 'formato' };
}
/** Abre la copia elegida (contraseña o L de Google) y escribe la cuenta. Lanza Error('clave') / Error('danada') sin escribir nada. */
export async function restaurarDesdeArchivo(sel, cred, L) {
  var r = await abrirArchivo(sel.o, cred); // (cred.M: la llave del candado de Google, para un archivo con wm)
  if (!cuentaValida(r.acc)) throw new Error('danada');
  // la misma copia sigue siendo la del teléfono (interruptor encendido, misma contraseña) y se refresca sola desde ya; si ese archivo no
  // se puede reescribir, el refresco crea uno nuevo en Documentos/Nexbeat
  var extra = { on: true, D: r.D, kdf: sel.o.kdf, wp: sel.o.wp, L: L || undefined, wlL: '' };
  if (sel.escribible && sel.uri) extra.uri = sel.uri;
  return _trasRecuperar(r.acc, extra);
}
