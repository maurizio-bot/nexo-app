// P7·S-4 a2 (A38, 21-12; diseño APR b2066ca + CONF 277b8d17 v1, FOCO 0): «DEK perdida» (falta la DEK guardada y hay datos cifrados, o
// la llave del Keystore quedó invalidada). Antes: solo un toast «cifrado no disponible» y nada que hacer; el usuario no sabía qué pasó
// ni podía salir. Ahora: el nativo lo dice (perdida:true en onAtRestError y atRestStatus) y sigue fail-closed; la app muestra un aviso
// que se queda (no toast) con la causa en texto llano y la elección del usuario: «Reintentar» o «Empezar de nuevo» (con confirmación:
// lo guardado antes queda ilegible; se aparta, no se borra). La mensajería sigue.
const fs = require('fs'), path = require('path');
const R = (p) => fs.readFileSync(path.join(__dirname, '../..', p), 'utf8');
const r = { prueba: 'atrestperdida' };
const al = R('src/ui/app_lock.js');
const K = 'plugins/nexo-ble/android/src/main/java/com/nexo/ble/';
const pl = R(K + 'NexoBlePlugin.kt') + '\n' + R(K + 'PluginStorage.kt'), key = R(K + 'AtRestKey.kt'), st = R(K + 'AtRestStore.kt');
// nativo
r.N1_marca_perdida = /atRestPerdida\s*=/.test(pl) && /DEK perdida/.test(pl);
r.N2_aviso_lleva_perdida = /notifyListeners\("onAtRestError"[^\n]*\.put\("perdida", atRestPerdida\)/.test(pl);
r.N3_metodos = /@PluginMethod fun atRestEmpezarDeNuevo\(/.test(pl) && /@PluginMethod fun atRestReintentar\(/.test(pl);
// (NexoBlePlugin.kt al tope de tamaño: el cuerpo va en PluginStorage.kt como *Impl)
r.N4_solo_si_perdida = /fun NexoBlePlugin\.atRestEmpezarDeNuevoImpl\([^)]*\)[^\n]*\{[\s\S]{0,400}if \(!atRestPerdida\)/.test(pl);
r.N5_aparta_no_borra = /fun apartarCifrado\(/.test(st) && /at_rest_perdido_/.test(st) && /fun empezarDeNuevo\(/.test(key);
// v1: empezar de nuevo NO borra las marcas cerrado/v2/v3 (un claro plantado nunca se lee)
const en = (key.match(/fun empezarDeNuevo\([\s\S]*?\n    \}/) || [''])[0];
r.N6_no_toca_marcas = !!en && !/CLOSED_ALIAS|V2_ALIAS|V3_ALIAS/.test(en) && /apartarCifrado\(/.test(en);
// revisión en frío V-2 (21-12): h2 lo apartado sigue pudiéndose abrir: la DEK envuelta vieja va a la carpeta apartada y la llave de
// envoltura vieja NO se borra (la nueva va con otro alias); h3 empezar de nuevo comprueba la pérdida bajo el candado de la clave
// (nada en memoria, y la clave sigue sin abrirse); h4 forget y empezarDeNuevo sincronizados con get
r.H2_dek_vieja_guardada = !!en && !/deleteEntry\(ALIAS\)/.test(en) && /dek_vieja/.test(en) && /putString\("wrap"/.test(en) && /getString\("wrap", ALIAS\)/.test(key);
r.H3_perdida_bajo_candado = !!en && /cached != null/.test(en) && /puedeCrearDek\(/.test(en) && /get\(ctx, false\)/.test(en);
r.H4_sincronizados = /@Synchronized\s*\n\s*fun forget\(/.test(key) && /@Synchronized\s*\n\s*fun empezarDeNuevo\(/.test(key);
// frío 2 (21-12): h5 la pref «wrap» se valida antes de usarla (no pisa otra llave); h6 forget quita lo apartado; h7 sin «dek» y con lo
// apartado, la DEK nueva nunca usa la envoltura vieja (alias nuevo aunque empezarDeNuevo se haya quedado a medias)
r.H5_alias_validado = /aliasEnvolturaValido\(alias, ALIAS\)/.test(key);
r.H6_forget_quita_apartado = /fun forget\([\s\S]{0,2000}borrarApartados\(ctx\.filesDir\)/.test(key);
r.H7_alias_nuevo_con_apartado = /stored == null && create && AtRestStore\.hayApartado\(ctx\.filesDir\)/.test(key);
r.H4_forget_todas_las_envolturas = /fun forget\([\s\S]{0,1500}startsWith\(ALIAS \+ "_"\)/.test(key);
// app
r.J1_aviso_con_perdida = /ev && ev\.perdida/.test(al) && /function _avisoPerdida\(/.test(al);
r.J2_dos_opciones = /atRestReintentar/.test(al) && /atRestEmpezarDeNuevo/.test(al);
r.J3_confirma_empezar = /window\.confirm\(t\('lock_atrest_lost_confirm'/.test(al);
r.J4_estado_al_cargar = /perdida/.test((al.match(/atRestStatus[\s\S]{0,600}/) || [''])[0]);
// revisora (a2, ajustes a/b): el aviso dice la verdad del fail-closed (lo nuevo se ve pero no se guarda hasta elegir) y que lo
// apartado no se borra solo; y la pérdida de preferencia + llave a la vez también es «DEK perdida» (antes, DEK nueva en silencio)
const es = R('src/ui/i18n/es_b.js');
r.J6_texto_veraz = /lock_atrest_lost_body: "[^"]*no se guardan[^"]*"/.test(es) && /lock_atrest_lost_confirm: "[^"]*no se borra[^"]*"/.test(es);
r.N7_sin_llave_tambien = /if \(stored == null && !AtRestStore\.puedeCrearDek\(ctx\.filesDir\)\) throw Exception\("DEK perdida/.test(key);
// CONF validador w2–w4: w3 lo recibido durante «perdida» (en memoria, sin escribir) se guarda en cuanto vuelve la clave (Reintentar
// o Empezar de nuevo); w4 Reintentar no aparta ni borra nada; w2 la carpeta apartada no cuenta como cifrado y se vacía vistoCifrado
const vm = R('src/vault/vault_messages.js');
r.W3_avisa_vuelta = (al.match(/nexo:atrest:back/g) || []).length >= 2;
r.W3_guarda_lo_pendiente = /export function vaultRetryUnsaved\(/.test(vm) && /_unsaved\.forEach\([\s\S]{0,300}_writeMessagesFile\(cid\)/.test(vm) && /addEventListener\('nexo:atrest:back'/.test(vm);
const re = (pl.match(/fun NexoBlePlugin\.atRestReintentarImpl\([\s\S]*?\n\}/) || [''])[0];
r.W4_reintentar_no_crea_ni_aparta = !!re && !/empezarDeNuevo|apartarCifrado|forget/.test(re);
r.W2_apartado_fuera = /vistoCifrado\.add\(dir\.absolutePath\)/.test((st.match(/fun apartarCifrado\([\s\S]*?return dest/) || [""])[0]) && /fun activado\([^\n]*hayApartado\(dir\)/.test(st) && /f\.isFile && f\.name\.startsWith\("nexo_"\) && try \{ magiaNxe/.test(st);
const KEYS = ['lock_atrest_lost_title', 'lock_atrest_lost_body', 'lock_atrest_lost_retry', 'lock_atrest_lost_reset', 'lock_atrest_lost_confirm'];
const LANGS = fs.readdirSync(path.join(__dirname, '../../src/ui/i18n')).filter((f) => /^[a-z]{2}\.js$/.test(f));
const faltan = [];
LANGS.forEach((f) => { const s = R('src/ui/i18n/' + f) + R('src/ui/i18n/' + f.replace('.js', '_b.js')); KEYS.forEach((k) => { if (!new RegExp('\\b' + k + ':').test(s)) faltan.push(f + ':' + k); }); });
r.idiomas = LANGS.length; r.faltan = faltan.slice(0, 6);
r.J5_18_idiomas = LANGS.length >= 18 && !faltan.length;
const ok = Object.keys(r).filter((k) => /^[NJWH]\d/.test(k)).every((k) => r[k] === true);
r.resultado = ok ? 'OK' : 'FALLO';
console.log('ATRESTPERDIDA ' + JSON.stringify(r));
process.exit(ok ? 0 : 1);
