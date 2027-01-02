/**
 * busca_puerto.js — F-165/F-166: el interruptor de código de «buscar por correo o número» y lo que las pantallas le piden a la parte nativa.
 * APAGADO: ninguna pantalla sale, no se carga nada y no se llama al nativo. No se enciende sin el sí del dueño.
 *
 * Contrato con el nativo, un solo método: NexoBLE.buscaGente({ que, … }) →
 *  que:'estado'  → { chip: bool, pais: 'MX', correo: bool, numero: bool, numero2: bool, mio: { correo, numero, numero2 } }   chip = este teléfono puede buscar (sin él: aún no se sabe); correo/numero = ya se eligió con qué me encuentran; mio = cuáles, para calcular sus bases
 *  que:'busca', clase, base (64 hex), mes ('AAAA-MM'), valor → { como: 'nueva'|'ya'|'pronto'|'mañana'|'otro mes'|'no aquí'|'no pudo', rid, faltaMs, mes }
 *  que:'prepara' → { ok: bool }      se abrió la pantalla de buscar: los servidores se abren ya, y la búsqueda sale por ellos. Sin buscar, a los 2 minutos se cierran
 *  que:'lista'   → { l: [{ rid, clase, valor, hay: [{ n, nombre, foto (b64), enviada: bool }] }] }   las búsquedas abiertas; de esa persona, solo su nombre y su foto
 *  que:'manda', rid, n, k (mi llave), nombre, foto (b64) → { ref, dato (b64, a firmar) } | { ok: true } si ya se mandó | { ok: false }
 *  que:'acepta', suK, k, nombre → { ref, dato } | { ok: false, falta: 'solicitud' (ya caducó) | 'testigo' (aún no se tiene el de Google) }
 *  que:'firma', ref, sg (b64, 64 bytes) → { ok: bool }   ya firmado: guardado, y sale aunque la app se cierre
 *  que:'llegadas' → { l: [{ ref, acepta: bool, clase, valor, id, k, nombre, foto, jwt, ts }] }   solicitudes y síes que la app aún no guardó
 *  que:'recogido', ref → { ok: bool }      ya está en la app
 *  que:'google', nuevas → { aud, keys: [] }   las llaves con que Google firma; nuevas = bajarlas otra vez. PUNTO DE CONEXIÓN: aud, el id de la consola
 *  que:'cierra', rid   → {}                deja de buscar
 *  que:'ajustes', a: 0|1, en: 0|1, ficha, bases → { ok: bool }   lo mío (busca_mio.js). ok = quedó en disco: sin ok:true la app no cambia lo que enseña
 *      a     = 1 siempre (dueño 27-12: sin opción de ocultarse)
 *      en    = el ajuste «en línea»; con 0 se contesta por tandas, sin decir cuándo estoy
 *      ficha = { nombre, fotos: [b64 de 8 KB, b64 de 4 KB] }: lo único mío que sale (la parte del número o del correo la pone el teléfono de quien busca, de lo que él escribió). Sin ella, se queda la que había
 *      bases = { correo: { 'AAAA-MM': hex }, numero: {…} }, del mes anterior a dentro de 3. REEMPLAZA las que había; sin ella, se quedan
 *      Se manda al cambiarlo, al arrancar, tras 'elige' y al cambiar mi nombre, mi foto o «en línea»; bases, solo si es otro mes o se eligió otro correo o número
 *  que:'elige', clase  → { ok: bool, por }      la hoja de la cuenta ('correo') y la del número ('numero'; 'numero2' = el segundo, si tiene dos): PluginBusca.kt. por:'dominio' = Google no responde por ese correo.
 * Cuando llega una respuesta el nativo avisa con el evento 'buscaGente' y aquí se vuelve a pedir la lista.
 */
export var BUSCA_GENTE_ON = false;
var PRUEBA = 'nexo_busca_prueba', _prueba = false; try { _prueba = localStorage.getItem(PRUEBA) === '1'; } catch (e) {}
/** Encendida a mano solo en este teléfono, para probarla (busca_medir.js; en la tienda no está el botón). Vale al volver a abrir la app. */
export function buscaPrueba() { return _prueba; }
export async function buscaPruebaPon(on) {
  var pl = _nativo(), r = null; try { r = pl && pl.buscaGente ? await pl.buscaGente({ que: 'prueba', on: on ? 1 : 0 }) : null; } catch (e) {}
  if (!r || r.ok !== true) return false;
  try { if (on) localStorage.setItem(PRUEBA, '1'); else localStorage.removeItem(PRUEBA); } catch (e) { return false; }
  return true;
}
export function buscaOn() { return BUSCA_GENTE_ON || _prueba || (typeof window !== 'undefined' && window.NEXO_BUSCA_GENTE_ON === true); } // (perilla de las pruebas)

function _nativo() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
/** null = no se pudo. Un fallo no va al registro: su texto podría traer el correo o el número. */
export function buscaPide(que, mas) {
  var pl = buscaOn() ? _nativo() : null;
  if (!pl || typeof pl.buscaGente !== 'function') return Promise.resolve(null);
  return Promise.resolve().then(function() { return pl.buscaGente(Object.assign({ que: que }, mas || {})); }).then(function(o) { return que === 'estado' && o ? _miNumero(o) : o || null; }).catch(function() { return null; });
}
/** El número elegido sale de la SIM como esté escrito: aquí, en la misma forma única que calcula quien lo busca. Si no se entiende, es como no haberlo elegido. */
async function _miNumero(e) {
  var x = e.mio || {}; if (!x.numero && !x.numero2) return e;
  var norm = (await import('../core/numero.js')).numeroNorm, mio = Object.assign({}, x);
  ['numero', 'numero2'].forEach(function(k) { var n = mio[k] && norm(mio[k], e.pais || ''); if (n) mio[k] = n; else delete mio[k]; });
  if (mio.numero2 === mio.numero) delete mio.numero2; // eligió el mismo otra vez
  return Object.assign({}, e, { numero: !!mio.numero, numero2: !!mio.numero2, mio: mio });
}
/** Lo que el núcleo (ble_links.js) le pide al trato (busca_trato.js se apunta al cargar): así el núcleo no arrastra pantallas. */
var _trato = null;
export function buscaPonTrato(o) { _trato = o; }
export function buscaAcepta(ble, suK) { return _trato ? _trato.acepta(ble, suK) : Promise.resolve('no se pudo'); }
export function buscaNoAhora() { if (_trato) _trato.noAhora(); }
var _oyen = [], _oye = false;
export function buscaOye(f) {
  _oyen.push(f); if (_oye) return; var pl = _nativo(); if (!pl || typeof pl.addListener !== 'function') return; _oye = true;
  try { pl.addListener('buscaGente', function() { _oyen.forEach(function(g) { g(); }); }); } catch (e) { _oye = false; }
}

/** Lo que se teclea: { clase, valor } en su forma única, o null. La tabla de países y el cálculo de la llave se cargan al usarlos. */
export async function buscaLee(texto, pais) {
  var s = String(texto || '').trim(); if (!s) return null;
  if (s.indexOf('@') >= 0) { var c = (await import('../core/correo_google.js')).correoNorm(s); return c ? { clase: 'correo', valor: c } : null; }
  var n = (await import('../core/numero.js')).numeroNorm(s, pais || ''); return n ? { clase: 'numero', valor: n } : null;
}
/** La búsqueda. Si el teléfono corrigió la hora y ya es otro mes, la base se rehace con el suyo. */
export async function buscaHaz(q) {
  var B = await import('../core/busca_datos.js'), mes = new Date().toISOString().slice(0, 7), r = null;
  for (var i = 0; i < 2; i++) {
    var b = await B.buscaBase(q.clase, q.valor, mes + '-01'); // la base solo depende del mes
    r = await buscaPide('busca', { clase: q.clase, base: Array.from(b, function(x) { return ('0' + x.toString(16)).slice(-2); }).join(''), mes: mes, valor: q.valor });
    if (!r || r.como !== 'otro mes' || !/^\d{4}-\d\d$/.test(r.mes || '')) return r;
    mes = r.mes;
  }
  return r;
}
