/**
 * F-150: «Internet prestado», la hoja que explica cómo funciona (aprobada por el dueño 25-12). Se abre desde Ajustes → Seguridad y privacidad →
 * «Más sobre Nexbeat», desde el aviso (gw_aviso.js) y desde la guía de bienvenida. Los números salen de las constantes que aplica el código, para
 * que nunca digan otra cosa. Atrás la cierra (capas.js).
 */
import { t, getLang } from './i18n.js';
import { pesaAlPasar } from '../net/gw_megas.js';
import { GW_FILE_MAX_B64, GW_WD_FILE_MAX_B64, SRV_BLOB_PER_HOUR, SRV_BLOB_PER_DAY, SRV_WIFI_PER_HOUR, SRV_WIFI_PER_DAY, SRV_TOTAL_BLOB_PER_DAY } from '../net/gw_topes.js';
import { GW_RECIP } from '../net/gw_recip.js';
import { LOW_BATTERY_PCT, LOW_BATTERY_PCT_SAVER } from './ble_relay_conf.js';

var ID = 'nexo-gwhoja', MB = 1024 * 1024;
function _pon(s, o) { return Object.keys(o).reduce(function(x, k) { return x.split('{' + k + '}').join(String(o[k])); }, s); }
function _tarjeta(ico, titulo, parrafos) { return '<div class="gc"><div class="gh">' + ico + ' ' + titulo + '</div>' + parrafos.map(function(p) { return '<p>' + p + '</p>'; }).join('') + '</div>'; }
// F-178 (textos del dueño 25-12): mi cuenta del mes, arriba del todo. Sin nombres ni fechas: solo los totales
var FOTO_B64 = 35 * 1024; // una foto normal por el puente (26 KB): si ya no cabe ni una, se acabó
function _megas(n) { return n >= MB ? Math.floor(n / MB) + ' MB' : n > 0 ? Math.ceil(n / 1024) + ' KB' : '0 MB'; }
function _cuenta() { var bi = window.bleInterface, gw = bi && bi.net && bi.net.gw; return (gw && gw.mb && gw.mb.c) || null; }
/** El aviso de que se acabó: [título, texto]; null si aún cabe una foto */
export function gwAcabado(b64len) {
  var c = _cuenta(); if (!c || pesaAlPasar(Math.min(b64len || FOTO_B64, FOTO_B64)) <= c.tiene) return null;
  var m = (c.mes > 0 ? c.mes : new Date().getFullYear() * 12 + new Date().getMonth()) + 1, f = new Date(Math.floor(m / 12), m % 12, 1), dia = '';
  try { dia = f.toLocaleDateString(getLang(), { day: 'numeric', month: 'long' }); } catch (e) { dia = f.toLocaleDateString(); }
  return [t('gwc_fin_t', 'Ya usaste tu internet prestado de este mes'), _pon(t('gwc_fin', 'En cuanto tu teléfono preste, vuelves a tener. Si no, se renueva el {f}. Tus mensajes de texto siguen saliendo.'), { f: dia })];
}
function _miCuenta() {
  var c = _cuenta(); if (!c) return '';
  var fin = gwAcabado(), tot = '<p>' + _pon(t('gwc_tot', 'Has prestado {a} · Te han prestado {b}'), { a: _megas(c.prestado), b: _megas(c.usado) }) + '</p>';
  return '<div class="gc gm" id="' + ID + '-cta"><div class="gn">' + (fin ? fin[0] : _pon(t('gwc_tienes', 'Tienes {n} para cuando los necesites'), { n: _megas(c.tiene) })) + '</div>' + (fin ? '<p>' + fin[1] + '</p>' : '') + tot + '</div>';
}
function _estilos() {
  if (document.getElementById(ID + '-styles')) return;
  var s = document.createElement('style'); s.id = ID + '-styles';
  s.textContent = [
    '#X{position:fixed;inset:0;z-index:2147483647;background:#000;color:#fff;display:flex;flex-direction:column;box-sizing:border-box;padding:env(safe-area-inset-top,0px) 0 env(safe-area-inset-bottom,0px);}',
    '#X .gt{flex:0 0 auto;font-size:21px;font-weight:800;padding:18px 18px 12px;}',
    '#X .gr{flex:1 1 auto;min-height:0;overflow:auto;-webkit-overflow-scrolling:touch;}',
    '#X .gc{background:#0f0f0f;border:1px solid #242424;border-radius:18px;margin:0 14px 12px;padding:14px 16px;}',
    '#X .gm{border-color:#3a3350;}#X .gn{font-weight:700;font-size:19px;line-height:1.3;margin-bottom:6px;}',
    '#X .gh{font-weight:700;font-size:15.5px;margin-bottom:6px;}',
    '#X p{margin:0 0 8px;font-size:13.5px;line-height:1.45;color:#b4b4bd;}#X p:last-child{margin:0;}#X p b{color:#fff;}',
    '#X .gx{flex:0 0 auto;margin:8px 14px 14px;padding:14px;border:none;border-radius:14px;font-size:15px;font-weight:700;color:#fff;cursor:pointer;font-family:inherit;background:linear-gradient(120deg,#00c6ff,#a855f7);}'
  ].join('\n').split('#X').join('#' + ID);
  document.head.appendChild(s);
}

export function gwHoja() {
  if (typeof document === 'undefined' || document.getElementById(ID)) return;
  _estilos();
  var o = document.createElement('div'); o.id = ID; o.setAttribute('role', 'dialog');
  // Textos fijos de la app (i18n) y números del código, sin datos de nadie
  o.innerHTML = '<div class="gt">' + t('gwp_t', 'Internet prestado') + '</div><div class="gr"><div id="' + ID + '-mia">' + _miCuenta() + '</div>' +
    _tarjeta('🤝', t('gwp_que_t', 'Qué es'), [t('gwp_que', 'Si alguien cerca se queda sin internet, tu teléfono le ayuda a mandar y recibir sus mensajes. Cuando te pase a ti, otro te ayuda. Van cifrados: quien presta no puede leerlos.')]) +
    _tarjeta('📶', t('gwp_gasta_t', 'Cuánto gasta'), [
      t('gwp_gasta', 'Un mensaje de texto gasta <b>pocos kilobytes</b>.'),
      t('gwp_max', 'Para fotos, audios y archivos pequeños, a cada persona se le presta como máximo:'),
      _pon(t('gwp_datos', '<b>Con tus datos:</b> {h} MB por hora y {d} MB al día.'), { h: SRV_BLOB_PER_HOUR / MB, d: SRV_BLOB_PER_DAY / MB }) + '<br>' +
        _pon(t('gwp_wifi', '<b>Con tu Wi-Fi:</b> {h} MB por hora y {d} MB al día.'), { h: SRV_WIFI_PER_HOUR / MB, d: SRV_WIFI_PER_DAY / MB }),
      _pon(t('gwp_todos', 'Y entre todos, hasta {n} veces eso al día.'), { n: SRV_TOTAL_BLOB_PER_DAY / SRV_BLOB_PER_DAY }),
      _pon(t('gwp_tam', 'Cada uno, de hasta {k} KB; con Wi-Fi Direct y Wi-Fi, hasta {g} MB.'), { k: Math.floor(GW_FILE_MAX_B64 * 3 / 4 / 1024), g: Math.floor(GW_WD_FILE_MAX_B64 * 3 / 4 / MB) })]) +
    _tarjeta('🔋', t('gwp_no_t', 'Cuándo no presta'), [
      _pon(t('gwp_bat', '<b>Batería baja:</b> con menos de {p} %, o de {s} % si tienes el ahorro de batería. Cargando, sí presta.'), { p: LOW_BATTERY_PCT, s: LOW_BATTERY_PCT_SAVER }),
      t('gwp_sin', '<b>Sin internet propio:</b> no hay nada que prestar.'),
      t('gwp_roam', '<b>En roaming:</b> no presta tus datos, para que no te cobren de más. Con Wi-Fi, sí.')]) +
    _tarjeta('⚖️', t('gwp_si_t', 'Si no has prestado'), [_pon(t('gwp_si', 'Salen tus textos, con un límite al día. Las fotos, audios y archivos pequeños, cuando tu teléfono preste. Una cuenta nueva tiene ese límite en sus textos los primeros {n} días; sus fotos y audios sí salen.'), { n: GW_RECIP.NUEVA_DIAS })]) +
    '</div>';
  var x = document.createElement('button'); x.className = 'gx'; x.id = ID + '-close'; x.textContent = t('close', 'Cerrar');
  x.onclick = function() { if (o.parentNode) o.parentNode.removeChild(o); };
  o.appendChild(x); document.body.appendChild(o);
  // Lo de ahora mismo, y si cambia con la hoja abierta
  var pinta = function() { if (!o.parentNode) { window.removeEventListener('nexo:gwcuenta', pinta); return; } var d = document.getElementById(ID + '-mia'); if (d) d.innerHTML = _miCuenta(); };
  window.addEventListener('nexo:gwcuenta', pinta);
  try { window.bleInterface.net.gw.mb.pide('cuenta'); } catch (e) {}
}
