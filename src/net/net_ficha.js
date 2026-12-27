// F-222 (dueño 27-12: al buscar a alguien por su ID «ya tiene que venir con el nombre y la foto»): LA PREGUNTA Y LA RESPUESTA POR EL BUZÓN DE ESE ID.
// 'iq' = ¿quién eres?, al buzón de solicitudes de ese ID, firmada por quien pregunta. 'ir' = la respuesta, sellada con la clave de quien preguntó: la
// abre solo él. Métodos de NetLink (los une net_link.js); entran por net_req._onReq. Una versión anterior no conoce 'iq' y la ignora.
// - La respuesta vale si la firma la clave de la que sale ese ID, si trae el número de MI pregunta (una vez) y si nadie cambió nada.
// - Contesta también la parte nativa con la app cerrada (NetBgFicha.kt), con una clave suya que la cuenta firma por unos días (rk, ha, cd).
// - Lo de cada uno sale en pedazos: 4 cifras del número y 2 letras del correo. Lo completo no se manda nunca por aquí. Lo vacío no va.
// - Frenos: 50 personas al día quien pregunta; quien contesta, 10 al momento y luego por tandas de una hora hasta 50 al día (otras tantas la parte
//   nativa: 20 y 100, lo aprobado para F-165), y 4 al día por persona. Con «en línea» apagado, solo por tandas. A un bloqueado, nada.
import { _nid, _cat, _utf8, _day, _reqTagPub, _unb64, _reqAesKey, _rnd, _b64, _event, KIND } from './net_link_shared.js';
import { e2eMyPublicKey, e2eSealAnon, e2eSign } from '../vault/e2e_crypto.js';
import { schnorr } from '@noble/curves/secp256k1.js';
import { nexoIdMatchesPk } from '../ui/ble_helpers.js';
import { aSuBuzon } from './gw_paso.js';
import { SOLICITUD_DIAS } from '../core/solicitud_dias.js';

var HORA = 3600000, DIA = 24 * HORA, VIVE = SOLICITUD_DIAS * DIA, FUTURO = 10 * 60000;
export var FICHA_PIDE_DIA = 50, FICHA_YA = 10, FICHA_DIA = 50, FICHA_PERSONA = 4, FICHA_REPITE = 10 * 60000;
var PERMISO = 30 * DIA; // lo que vale el permiso; se renueva cada vez que se abre la app
var COLA_MAX = 60, VISTAS_MAX = 400, INTENTOS = 5;
var MIAS = 'nexo_idq_mias', DE = 'nexo_idq_de';
var NX = /^nx[0-9a-z]{8}$/, PK = /^[A-Za-z0-9+/=]{80,100}$/, NUM = /^[0-9a-f]{32}$/, B64 = /^[A-Za-z0-9+/]*={0,2}$/;
export var FICHA_FOTO_MAX = 10920; // 8.190 bytes en base64

/** Lo que se firma. Ningún campo puede traer '|': son cifras, IDs o base64. */
export function fichaTexto(o) {
  var c = ['nexo-ficha-1', o.t, _nid(o.from), _nid(o.to), o.pk, String(Number(o.ts)), o.n];
  if (o.t === 'ir') c.push(o.nm || '', o.tel || '', o.co || '', o.foto || '', o.rk || '');
  return c.join('|');
}
/** Lo que la cuenta firma para que conteste la parte nativa: con esa clave (rk) solo se firman respuestas de estas, y hasta `ha`. */
export function fichaPermiso(from, pk, rk, ha) { return ['nexo-ficha-k1', _nid(from), pk, rk, String(Number(ha))].join('|'); }

async function _firmaVale(pk, sg, texto) {
  try {
    if (typeof sg !== 'string' || sg.length !== 88 || _b64(_unb64(sg)) !== sg) return false;
    var k = await crypto.subtle.importKey('raw', _unb64(pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _unb64(sg), _utf8(texto));
  } catch (e) { return false; }
}
async function _suya(id, pk) { try { return await nexoIdMatchesPk(id, pk); } catch (e) { return false; } }
function _forma(o, me) {
  return NX.test(_nid(o.from)) && _nid(o.from) !== me && _nid(o.to) === me && typeof o.pk === 'string' && PK.test(o.pk) && _b64(_unb64(o.pk)) === o.pk &&
    typeof o.n === 'string' && NUM.test(o.n) && Number(o.ts) > 0 && Number(o.ts) - Date.now() < FUTURO;
}
function _campo(v, max) { return v === undefined || v === '' || (typeof v === 'string' && v.length <= max && B64.test(v)); }
function _texto(b64) { try { return new TextDecoder().decode(_unb64(b64 || '')); } catch (e) { return ''; } }
function _lee(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } }
function _pon(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function _mias() { var a = _lee(MIAS, []); return (Array.isArray(a) ? a : []).filter(function(x) { return x && Date.now() - x.at < VIVE + DIA && x.at <= Date.now() + FUTURO; }); }

// Lo que ponen las pantallas (ficha_id.js): mia() → { nombre, tel, co, foto }; no(nx) = bloqueado; enLinea(); llega(ficha). Sin ellas no se contesta.
var _de = null;
// encola(o) → true = la parte nativa se queda con esa pregunta (las que no salen al momento: aquí solo se contesta con la app abierta).
export function fichaPuente(o) { _de = o; }

export const netFicha = {
  /** Preguntar quién es. 'va' = ya salió; 'mañana' = tope del día; 'vieja' = mi cuenta es de una versión anterior y no podría comprobarme; 'no' = no salió. */
  async fichaPide(toId) {
    if (this._oidaAun()) await this._oidaLista();
    var to = _nid(toId), me = this.me(), pk = e2eMyPublicKey(); if (!NX.test(to) || !me || to === me || !pk) return 'no';
    if (!(await _suya(me, pk))) return 'vieja';
    var l = _mias(), ahora = Date.now(), viva = l.find(function(x) { return x.id === to; });
    if (viva && !viva.ok && ahora - viva.at < FICHA_REPITE) return 'va'; // la de hace un momento sigue preguntada
    if (!viva && l.filter(function(x) { return ahora - x.at < DIA; }).length >= FICHA_PIDE_DIA) return 'mañana';
    if (!this.online()) { try { await this.tick(); } catch (e) {} } if (!this.online()) return 'no';
    var o = { v: 1, t: 'iq', from: me, to: to, pk: pk, ts: ahora,
      n: viva && !viva.ok ? viva.n : Array.from(_rnd(16), function(x) { return ('0' + x.toString(16)).slice(-2); }).join('') }; // sin contestar aún: la misma pregunta otra vez, no una más
    var sg = await e2eSign(_utf8(fichaTexto(o))); if (!sg) return 'no'; o.sg = _b64(sg);
    _pon(MIAS, [{ id: to, n: o.n, at: ahora }].concat(_mias().filter(function(x) { return x.id !== to; })).slice(0, FICHA_PIDE_DIA * (SOLICITUD_DIAS + 1))); // antes de salir: puede contestar al momento
    try {
      var key = await crypto.subtle.importKey('raw', _reqAesKey(to), 'AES-GCM', false, ['encrypt']), iv = _rnd(12);
      await this._fichaSale(to, _b64(_cat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, _utf8(JSON.stringify(o)))))));
    } catch (e) { _pon(MIAS, (viva ? [viva] : []).concat(_mias().filter(function(x) { return x.id !== to; }))); return 'no'; }
    console.log('[FICHA] Pregunta a ' + to); return 'va'; // i18n-ok: registro
  },
  _fichaSale(to, b64) {
    return this._publish(aSuBuzon(_event(schnorr.utils.randomSecretKey(), KIND, [['p', _reqTagPub(to, _day(0))], ['expiration', String(Math.floor((Date.now() + VIVE) / 1000))]], b64)));
  },
  /** De net_req._onReq: 'iq' o 'ir' ya abierto. */
  async _onFicha(o, sellada) {
    try { if (!_de || !_forma(o, this.me())) return; await (o.t === 'ir' ? (sellada ? this._fichaLlega(o) : null) : this._fichaPregunta(o)); } catch (e) { console.warn('[FICHA] ' + ((e && e.name) || 'error')); }
  },

  // ---------- quien contesta ----------
  /** Mi permiso para que conteste la parte nativa con su clave rk: { me, pk, rk, ha, cd } o null. */
  async fichaPermite(rk) {
    var me = this.me(), pk = e2eMyPublicKey(), ha = Date.now() + PERMISO; if (!me || !pk || !PK.test(String(rk)) || !(await _suya(me, pk))) return null;
    var cd = await e2eSign(_utf8(fichaPermiso(me, pk, rk, ha))); return cd ? { me: me, pk: pk, rk: rk, ha: ha, cd: _b64(cd) } : null;
  },
  async _fichaPregunta(o) {
    var de = _nid(o.from), k = de + o.n, ahora = Date.now(), e = _estado(), yendo = this._fichaYendo || (this._fichaYendo = new Set());
    if (ahora - Number(o.ts) > VIVE || e.v[k] || _de.no(de) || yendo.has(k + o.sg)) return;
    yendo.add(k + o.sg); var vale = false;
    try { vale = (await _firmaVale(o.pk, o.sg, fichaTexto(o))) && (await _suya(de, o.pk)); } finally { yendo.delete(k + o.sg); }
    if (!vale) { console.warn('[FICHA] ' + de + ': la pregunta no la firma ese ID: fuera'); return; } // i18n-ok: registro
    e = _estado(); if (e.v[k]) return;
    if (Object.keys(e.v).filter(function(x) { return x.indexOf(de) === 0 && ahora - e.v[x] < DIA; }).length >= FICHA_PERSONA || e.q.length >= COLA_MAX) return;
    e.v[k] = ahora;
    if (!(_de.enLinea() && e.h.length < FICHA_YA) && _de.encola && await _de.encola({ id: de, pk: o.pk, n: o.n })) { e = _estado(); e.v[k] = ahora; _pon(DE, e); return; }
    e = _estado(); e.v[k] = ahora; e.q.push({ id: de, pk: o.pk, n: o.n, at: ahora, i: 0 });
    if (!_pon(DE, e)) return; // sin apuntarla no se contesta: se contestaría dos veces
    await this._fichaContesta();
  },
  /** Las que tocan ahora, de una en una. También con el latido (ficha_id.js). */
  async _fichaContesta() {
    if (this._fichaVa) { this._fichaOtra = true; return; } if (!_de || !this.online() || !_estado().q.length) return;
    this._fichaVa = true;
    try { do {
      this._fichaOtra = false;
      for (var i = 0; i < COLA_MAX; i++) {
        var e = _estado(), ahora = Date.now(), linea = _de.enLinea(), van = e.h.length, hora = function(x) { return Math.floor((x + e.f) / HORA); };
        var s = e.q.find(function(x) { return (linea && van < FICHA_YA && (!x.i || ahora - x.at >= 60000 * x.i)) || (hora(x.at) < hora(ahora) && van < FICHA_DIA); });
        if (!s) break;
        s.i++; s.at = ahora; e.h.push(ahora); if (_de.no(s.id) || s.i > INTENTOS) { e.h.pop(); e.q.splice(e.q.indexOf(s), 1); _pon(DE, e); continue; }
        if (!_pon(DE, e)) break;
        var bien = false; try { bien = await this._fichaManda(s); } catch (x) {}
        e = _estado(); if (bien) e.q = e.q.filter(function(x) { return x.n !== s.n || x.id !== s.id; }); else e.h.pop(); _pon(DE, e);
        if (!bien) break; // no salió: en 1, 2, 3… minutos
      }
    } while (this._fichaOtra); } finally { this._fichaVa = false; }
  },
  async _fichaManda(s) {
    var me = this.me(), pk = e2eMyPublicKey(); if (!pk || !(await _suya(me, pk))) return true; // cuenta de antes: el otro no podría comprobarlo
    var f = await _de.mia(), o = { v: 1, t: 'ir', from: me, to: s.id, pk: pk, ts: Date.now(), n: s.n };
    if (f.nombre) o.nm = _b64(_utf8(f.nombre)); if (f.tel) o.tel = f.tel; if (f.co) o.co = _b64(_utf8(f.co)); if (f.foto && f.foto.length <= FICHA_FOTO_MAX) o.foto = f.foto;
    var sg = await e2eSign(_utf8(fichaTexto(o))); if (!sg) return false; o.sg = _b64(sg);
    await this._fichaSale(s.id, await e2eSealAnon(s.pk, JSON.stringify(o)));
    console.log('[FICHA] Contestado a ' + s.id); return true; // i18n-ok: registro
  },

  // ---------- quien preguntó ----------
  async _fichaLlega(o) {
    var de = _nid(o.from), mia = function() { return _mias().find(function(x) { return x.id === de && x.n === o.n && !x.ok; }); };
    if (!mia() || _de.no(de) || Date.now() - Number(o.ts) > VIVE + DIA) return;
    if (!_campo(o.nm, 400) || !_campo(o.co, 40) || !_campo(o.foto, FICHA_FOTO_MAX) || !(o.tel === undefined || o.tel === '' || /^\d{4}$/.test(o.tel))) return;
    var con = o.pk;
    if (o.rk !== undefined) { // la contestó su parte nativa: con la clave que su cuenta firmó para eso
      if (!PK.test(String(o.rk)) || !(Number(o.ha) > Number(o.ts)) || Number(o.ha) - Number(o.ts) > PERMISO + DIA || !(await _firmaVale(o.pk, o.cd, fichaPermiso(de, o.pk, o.rk, o.ha)))) return;
      con = o.rk;
    }
    if (!(await _firmaVale(con, o.sg, fichaTexto(o))) || !(await _suya(de, o.pk))) { console.warn('[FICHA] ' + de + ': la respuesta no es de ese ID: fuera'); return; } // i18n-ok: registro
    if (!mia()) return; // otra copia llegó mientras se comprobaba
    _pon(MIAS, _mias().map(function(x) { return x.id === de && x.n === o.n ? Object.assign({}, x, { ok: 1 }) : x; }));
    console.log('[FICHA] Ya se sabe quién es ' + de); // i18n-ok: registro
    _de.llega({ id: de, pk: o.pk, nombre: _texto(o.nm), tel: o.tel || '', co: _texto(o.co), foto: o.foto || '' });
  },
};
/** v: preguntas vistas (persona + número → cuándo); q: por contestar; h: las contestadas en el último día; f: en qué minuto cambia de hora este teléfono (al azar: que no se vea cuándo está). */
function _estado() {
  var e = _lee(DE, {}), ahora = Date.now(), v = {};
  Object.keys(e.v || {}).filter(function(k) { return ahora - e.v[k] < VIVE + DIA; }).sort(function(a, b) { return e.v[b] - e.v[a]; }).slice(0, VISTAS_MAX).forEach(function(k) { v[k] = e.v[k]; });
  return { v: v, q: (Array.isArray(e.q) ? e.q : []).filter(function(x) { return x && PK.test(x.pk) && v[x.id + x.n]; }), h: (Array.isArray(e.h) ? e.h : []).filter(function(x) { return ahora - x < DIA && x <= ahora; }), f: e.f >= 0 ? e.f : (_rnd(2)[0] * 256 + _rnd(1)[0]) * 54 };
}
