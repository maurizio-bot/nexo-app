// Métodos de NetLink: el BUZÓN DE SOLICITUDES (alta por ID, ronda 2779; sellado y firmas, seguridad 07-12 y 3247). Salen de net_link.js
// (dueño 15-11: archivos de tamaño manejable) y se unen a la clase como sus métodos normales (_mixNetLink).
import { _nid, _cat, _utf8, _day, _reqScalar, _reqTagPub, _unb64, _reqAesKey, _rnd, _b64, _event, KIND, TTL_MSG } from './net_link_shared.js';
import { e2eIdentidadDesde, e2eMyPublicKey, e2eSealAnon, e2eOpenAnon, e2eSign } from '../vault/e2e_crypto.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { aSuBuzon } from './gw_paso.js'; // F-124
import { SOLICITUD_DIAS, cancelada } from '../core/solicitud_dias.js';
import { ponExtra, leeExtra } from '../core/senal/vale.js'; import { pideFecha } from '../core/senal/servicio.js'; import { senalRepasa } from '../core/senal/senalar.js'; import { valeFalta, valeNoSalio, valeSale, valesPendientes } from '../ui/senal_vale.js'; // F-104
import { nexoIdMatchesPk } from '../ui/ble_helpers.js'; // 3247: el ID de quien firma tiene que salir de su clave
// D1 (diag. 3479/3483 «Sin clave pública» con NET bueno; diseño docs/diseños_grandes/D1_kx_net.md r2): la clave pública por el buzón de
// solicitudes. 'kq' = te doy la mía y pido la tuya; 'kx' = la respuesta. Firmada y ligada al destino (kx|from|to|pk|ts|nonce), ±10 min,
// nonce visto se niega (24 h, tope 512), 1 aceptada por contacto cada 10 min y ≤ 30 respuestas por hora. Solo de un contacto; nunca crea
// una solicitud. La clave entra «sin verificar» (kv:'net', ble_keys._noteNetKey) porque el ID ata solo ~41 bits.
var KX_SKEW = 10 * 60 * 1000, KX_GAP = 10 * 60 * 1000, KX_NONCE_TTL = 24 * 3600 * 1000, KX_NONCE_MAX = 512, KX_REPLY_HORA = 30;
function _kxSigText(o, to) { return 'nexo-kx-1|' + o.t + '|' + _nid(o.from) + '|' + _nid(to) + '|' + o.pk + '|' + Number(o.ts) + '|' + o.n; }
import { schnorr } from '@noble/curves/secp256k1.js';
// Seguridad 07-12: firma de una solicitud/aceptación con la identidad (ECDSA P-256, la misma del kx y de los grupos): prueba que quien la
// manda tiene la privada de esa clave (lo pide «clave cambiada» por internet: ble_links._onNetRequest).
export var _FX_OPEN = { fq: 1, fa: 1, fn: 1 }; // 3247: lo de Fénix que puede ir sin sellar (sin clave del destino; 'fa'/'fn' van firmados)
function _reqSigText(o, to) { return 'nexo-req-2|' + o.t + '|' + _nid(o.from) + '|' + _nid(to) + '|' + o.pk + '|' + Number(o.ts) + '|' + (o.ic || '') + '|' + (o.is || ''); }
// SEG-E (req-3): la firma req-2 no cubre el nombre ni los datos enmascarados: quien supiera el ID podía abrir una solicitud sin sellar, cambiarle el
// nombre y volver a dejarla. sg3 los firma todos. Va junto a sg (las versiones de antes solo miran sg); sin sg3 se acepta como antes
// mientras queden versiones sin ella
function _req3Text(o, to) {
  return 'nexo-req-3|' + JSON.stringify([o.t, _nid(o.from), _nid(to), o.pk, Number(o.ts), o.ic || '', o.is || '', String(o.name || ''), o.ph || '', o.em || '', o.sl === 1 ? 1 : 0]);
}
function bytesToHexL(b) { var s = ''; for (var i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16); return s; }
function _canon(s) { try { return _b64(_unb64(s)) === s; } catch (e) { return false; } } // S21: base64 canónico (re-codificar = lo recibido): una firma/clave con otra codificación no es «nueva»
async function _reqSigOk(o, me, txt, sig) {
  try {
    var sg = sig === undefined ? o.sg : sig;
    if (typeof sg !== 'string' || sg.length > 200 || !crypto.subtle) return false;
    var k = await crypto.subtle.importKey('raw', _unb64(o.pk), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
    return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, k, _unb64(sg), _utf8((txt || _reqSigText)(o, me)));
  } catch (e) { return false; }
}

// S21 (R-2, 3464): una req/acc firmada valía siempre y las veces que llegara (replay de una vieja reaparecía tras rechazar o borrar).
// Frescura: el ts firmado dentro de 7 d (TTL del buzón) y no >10 min a futuro; si no, sgOk=false y, como siempre (ble_links._onNetRequest:
// «su ID sale de su clave y la firma no vale: descartada»), una cuenta nueva (idk) sin firma válida se DESCARTA (a propósito: ni siquiera
// cerca); las cuentas viejas sin idk siguen a la bandeja a mano. Registro persistente (por NET: este buzón) de lo ya ENTREGADO a la bandeja (tope 200 solicitudes, dos apuntes cada una; poda por ts):
// la clave es el HASH DE LO FIRMADO (_reqSigText), no el texto de sg (ECDSA P-256 es maleable: s↔n−s o un base64 no canónico dan otra sg
// válida del mismo contenido); lo repetido se ignora. Al tope: el piso = el ts MÁXIMO desalojado (nunca de ts futuro) y solo vale ts > piso.
// Límites conocidos: cuentas viejas sin idk repetibles (no hay firma que atar); el registro vive en localStorage (se pierde al borrar datos).
var SG_TTL_MS = 7 * 24 * 3600 * 1000, SG_MAX = 400, SG_KEY = 'nexo_req_sg', _sgMem = null;
function _sgLoad() {
  if (_sgMem) return _sgMem;
  var o = null;
  try { o = JSON.parse(localStorage.getItem(SG_KEY) || 'null'); } catch (e) { o = null; }
  _sgMem = { m: (o && o.m && typeof o.m === 'object') ? o.m : {}, floor: (o && Number(o.floor)) || 0 };
  return _sgMem;
}
function _sgSave() { try { localStorage.setItem(SG_KEY, JSON.stringify(_sgMem)); } catch (e) {} }
function _sgFresh(ts, now) { var st = _sgLoad(); ts = Number(ts) || 0; return ts > 0 && now - ts <= SG_TTL_MS && ts - now <= 10 * 60 * 1000 && ts > st.floor; }
function _sgKey(o, me) { var h = sha256(_utf8(_reqSigText(o, me))), r = ''; for (var i = 0; i < h.length; i++) r += (h[i] < 16 ? '0' : '') + h[i].toString(16); return r; }
function _sgSeen(sg) { return Object.prototype.hasOwnProperty.call(_sgLoad().m, sg); }
function _sgNote(sg, ts, now) {
  var st = _sgLoad(), ks;
  st.m[sg] = Number(ts) || now;
  ks = Object.keys(st.m);
  ks.forEach(function(k) { if (now - st.m[k] > SG_TTL_MS + 3600000) delete st.m[k]; });
  ks = Object.keys(st.m).sort(function(x, y) { return st.m[x] - st.m[y]; });
  while (ks.length > SG_MAX) { var k0 = ks.shift(), t0 = st.m[k0]; delete st.m[k0]; if (t0 <= now) st.floor = Math.max(st.floor, t0); } // piso = ts máximo desalojado (uno futuro no lo mueve)
  _sgSave();
}
export function _sgReset() { _sgMem = null; try { localStorage.removeItem(SG_KEY); } catch (e) {} }

// F-176 (dueño 25-12): LO DE LOS 3 DÍAS ANTERIORES, UNA VEZ AL DÍA POR RELÉ. Una solicitud, un «sí» o un aviso de Fénix se manda UNA vez, en la
// etiqueta de ese día, y la app solo escuchaba las de hoy y ayer: con el teléfono apagado más tiempo se perdía, aunque el relé la guarda 7 días.
// Las de antes de ayer se piden al volver, enteras, y quedan hechas cuando el relé termina de contestar (y, si pide identificarse, con ellas
// aceptadas). Hasta el día siguiente no se le firman ni se le piden otra vez: identificarse de más hacía que el relé frenara (F-85, F-170).
var DIA_MS = 86400000, VIEJAS_KEY = 'nexo_req_dias';

export const netReq = {
  // Mi buzón de los días de antes de ayer (hoy y ayer van siempre: reqTags). me = '' con la app oculta: no se escuchan
  _viejasPon(me, tagSk) {
    var k = me + '|' + _day(0);
    if (me && this._viejasK !== k) {
      this._viejasK = k; this._viejasM = new Map();
      for (var o = 2; o <= SOLICITUD_DIAS; o++) this._viejasM.set(_reqTagPub(me, _day(-o)), _reqScalar(me, _day(-o)));
    }
    this.reqViejas = me ? this._viejasM : new Map();
    this.reqViejas.forEach(function(sk, pub) { tagSk.set(pub, sk); });
  },
  _viejasMapa() {
    if (!this._viejasAt) { this._viejasAt = {}; try { var o = JSON.parse(localStorage.getItem(VIEJAS_KEY) || '{}'), y = this; Object.keys(o).forEach(function(u) { if (Date.now() - o[u] < DIA_MS) y._viejasAt[u] = o[u]; }); } catch (e) {} }
    return this._viejasAt;
  },
  // ¿Le tocan a este relé? Las que ya se le pidieron en esta conexión se siguen oyendo mientras dure. Por el internet de un desconocido, nunca (F-124)
  _viejasTocan(r) {
    if (!r || r.paso || !this.reqViejas || !this.reqViejas.size) return false;
    if (r.ws && r.vjWs === r.ws) return true;
    var at = this._viejasMapa()[r.realUrl || r.url] || 0, now = Date.now();
    return !at || at > now || now - at >= DIA_MS;
  },
  // Su filtro, desde el primero de esos días: la marca del relé pudo subir con otras cosas. null = ya contestó, o no van en esta petición
  _viejasFiltro(r, ps) {
    var v = this.reqViejas, l = v && v.size && r.vjOk !== r.ws ? ps.filter(function(t) { return v.has(t); }) : [];
    if (!l.length) return null;
    r.vjWs = r.ws; r.vjSub = r.sub;
    return { kinds: [KIND], '#p': l, since: (Math.floor(Date.now() / DIA_MS) - SOLICITUD_DIAS) * 86400 - 3600 };
  },
  // El relé terminó de contestar esa petición
  _viejasEose(r) {
    if (!r.vjSub || r.vjSub !== r.sub || !this.reqViejas || !this.reqViejas.size) return;
    var ok = r.gw ? r.authOk : r.subOk;
    if (r.authWs === r.ws && r.authCh && !this._unaId(r) && Array.from(this.reqViejas.keys()).some(function(t) { return !(ok && ok.has(t)); })) return;
    r.vjOk = r.ws; r.vjSub = null;
    this._viejasMapa()[r.realUrl || r.url] = Date.now();
    try { localStorage.setItem(VIEJAS_KEY, JSON.stringify(this._viejasAt)); } catch (e) {}
  },

  // S8 (seguridad): vuelve a comprobar una solicitud guardada en la bandeja antes de agregarla (firma sobre lo que llegó + ID que sale de la
  // clave). e = { id, pk, t, ts, ic, is, sg }
  async reqSigCheck(e) {
    if (!e || typeof e.sg !== 'string' || !e.sg) return false;
    var o = { t: e.t === 'acc' ? 'acc' : 'req', from: e.id, pk: e.pk, ts: Number(e.ts) || 0, ic: e.ic || '', is: e.is || '', sg: e.sg };
    if (!(await _reqSigOk(o, this.me()))) return false;
    try { return await nexoIdMatchesPk(_nid(e.id), e.pk); } catch (x) { return false; }
  },
  _isReqTag(x) {
    if (this.reqTags.has(x)) return true;
    var me = this.me(), d = _day(0);
    if (!me) return false;
    if (!this._reqMine || this._reqMine.me !== me || this._reqMine.day !== d) this._reqMine = { me: me, day: d, pubs: [] }; for (var o = 0; !this._reqMine.pubs[SOLICITUD_DIAS]; o++) this._reqMine.pubs.push(_reqTagPub(me, _day(-o)));
    return this._reqMine.pubs.indexOf(x) >= 0;
  },

  // Alta por ID (ronda 2779): llegó algo a mi buzón de solicitudes. Lo descifro con la clave de MI ID (solo quien conoce
  // mi ID completo pudo cifrarlo). Aviso a la app: req = me quieren agregar; acc = aceptaron mi solicitud. La clave que
  // llega NO está verificada en persona: la app deja el contacto "sin verificar" hasta comparar el número de seguridad.
  async _onReq(b64) {
    if (typeof b64 !== 'string') return;
    var o, sealed = false;
    // Seguridad 07-12 (punto 2b): una solicitud SELLADA con mi clave pública (la del enlace de invitación): solo yo la abro, no el relé
    if (b64.indexOf('S1:') === 0) {
      try { o = JSON.parse(await e2eOpenAnon(b64)); sealed = true; } catch (e) { return; }
    } else try {
      var raw = _unb64(b64);
      var key = await crypto.subtle.importKey('raw', _reqAesKey(this.me()), 'AES-GCM', false, ['decrypt']);
      var pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(0, 12) }, key, raw.subarray(12));
      o = JSON.parse(new TextDecoder().decode(new Uint8Array(pt)));
    } catch (e) { return; }
    // 3247 (decisión B): lo sellado tiene que ser para mí (va dentro); sin sellar solo vale lo que no pudo sellarse: una 'req' por ID a
    // secas y lo de Fénix que puede no tener clave (_FX_OPEN). Lo demás sin sellar (una 'acc', los trozos 'rec'…) se descarta.
    if (sealed && o && o.to && _nid(o.to) !== this.me()) return;
    if (o && (o.t === 'kq' || o.t === 'kx')) { await this._onKeyMsg(o); return; } // D1: la clave pública (pública: va sin sellar)
    if (o && (o.t === 'iq' || o.t === 'ir')) { await this._onFicha(o, sealed); return; } // F-222: ¿quién es? y su respuesta (net_req.js)
    if (!sealed && o && !(o.t === 'req' || o.t === 'off' || (o.t === 'fx' && _FX_OPEN[o.k]))) { console.warn('[REQ] ' + String(o.t) + ' sin sellar: descartado'); return; }
    if (o && o.t === 'fx') { this._onFenix(o); return; } // Fénix fase 3: recuperar por internet, aviso y «No fue él» (sendFenix)
    if (!o || (o.t !== 'req' && o.t !== 'acc' && o.t !== 'gone' && o.t !== 'off')) return;
    var from = _nid(o.from);
    if (!/^nx[0-9a-z]{8}$/.test(from) || from === this.me()) return;
    if (typeof o.pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(o.pk)) return;
    if (!_canon(o.pk) || (typeof o.sg === 'string' && o.sg && !_canon(o.sg))) { console.warn('[REQ] ' + from + ': pk/sg no canónico: descartado'); return; }
    // Seguridad 07-12: ¿la firma de su identidad sobre la solicitud es buena? (las builds anteriores no firman: sgOk = false, sigue igual)
    // Prueba destructiva 3247 (zona 3): la firma se comprueba contra o.pk, que viene en el MISMO paquete (auto-certificada): un impostor
    // que conozca el ID firma con SU clave y pasaba. Ahora además el ID tiene que salir de esa clave (cuentas nuevas, nexoIdMatchesPk);
    // si no (cuenta vieja con ID al azar), la firma no prueba nada: sgOk = false (a la bandeja a mano, nunca «clave cambiada» sola).
    // S8 (E-7): idk = el ID sale de la clave (cuenta nueva). Con idk la firma es obligatoria: sin ella (o redirigida a otro, que la rompe)
    // ble_links la descarta; «Sin firma» queda solo para las cuentas viejas (ID al azar, no hay nada que comprobar)
    var sigOk = await _reqSigOk(o, this.me()), idk = false;
    try { idk = await nexoIdMatchesPk(from, o.pk); } catch (e) { idk = false; }
    // SEG-E: la firma de todo (nombre incluido), antes de quitar nada: si viene y no cuadra, alguien la tocó por el camino: fuera
    var f3 = o.sg3 !== undefined;
    if (f3 && !(typeof o.sg3 === 'string' && _canon(o.sg3) && (await _reqSigOk(o, this.me(), _req3Text, o.sg3)))) { console.warn('[REQ] ' + from + ': el nombre o los datos no son los que firmó: descartada'); return; }
    // F-104: el vale va con su firma aparte (sg4). Si viene y no cuadra, lo tocaron: fuera, y la buena entra cuando llegue
    var x4 = o.t === 'req' || o.t === 'acc' ? await leeExtra(o, this.me(), sealed) : null;
    if (x4 === false) { console.warn('[REQ] ' + from + ': su vale no es el que firmó: descartada'); return; } // i18n-ok: registro
    var sgOk = sigOk && idk, nowSg = Date.now();
    var fr = false;
    if (sgOk && !_sgFresh(o.ts, nowSg)) { sgOk = false; fr = true; console.warn('[REQ] ' + from + ': firma fuera de 7 d (o ts futuro): a la bandeja a mano (cuenta vieja) o descartada (idk)'); } // S21
    var sgKey = sgOk ? _sgKey(o, this.me()) : '', sgKey4 = sgKey && x4 ? sgKey + '4' : '', sgKey3 = sgKey && f3 ? sgKey + '3' : '';
    if (sgKey3 && !sgKey4 && _sgSeen(sgKey + '4')) sgKey3 = ''; // ya entró la entera: esta copia es la misma con menos
    // (SEG-E: la firmada entera pasa aunque antes llegara una copia sin esa firma: trae el nombre de verdad)
    if (sgOk && _sgSeen(sgKey) && (sgKey4 ? _sgSeen(sgKey4) : (!sgKey3 || _sgSeen(sgKey3)))) { console.warn('[REQ] ' + from + ': solicitud/aceptación repetida (misma firma): se ignora'); return; } // S21
    // S8 (P-12): sin sellar no cuentan tel./correo/código/secreto (los manda solo una build vieja y cualquiera los lee)
    // (lo firmado se guarda tal cual llegó, sic/sis, solo para re-comprobar la firma al aceptar: nunca da «aceptó tu invitación»)
    var sic = typeof o.ic === 'string' ? o.ic : '', sis = typeof o.is === 'string' ? o.is : '';
    if (!sealed) { delete o.ph; delete o.em; delete o.ic; delete o.is; }
    if (this.ble && typeof this.ble._onNetRequest === 'function') {
      var entro = this.ble._onNetRequest({ fr: fr, n3: f3, n4: !!x4, va: (x4 && x4.va) || null, mc: (x4 && x4.mc) || null, sd: (x4 && x4.sd) || null, id: from, pk: o.pk, name: String(o.name || '').replace(/[<>]/g, '').slice(0, 40), kind: o.t, ph: typeof o.ph === 'string' ? o.ph.replace(/[<>]/g, '').slice(0, 16) : '', em: typeof o.em === 'string' ? o.em.replace(/[<>]/g, '').slice(0, 24) : '', ic: typeof o.ic === 'string' && /^[2-9A-HJ-NP-Z]{8}$/.test(o.ic) ? o.ic : '',
        is: typeof o.is === 'string' && /^\d{39}$/.test(o.is) ? o.is : '', sealed: sealed, sl: o.sl === 1, sgOk: sgOk, sgK: sigOk && !fr && _sgFresh(o.ts, nowSg), idk: idk, sgv: sgOk ? o.sg : '', sic: sgOk ? sic : '', sis: sgOk ? sis : '', ts: Number(o.ts) || 0 });
      if (entro === false) return; // frenada por ir muy seguida: no cuenta como vista
      if (sgKey4 || sgKey3) _sgNote(sgKey4 || sgKey3, o.ts, Date.now()); // una sola: con el vale, la suya vale por las dos
      if (sgOk) _sgNote(sgKey, o.ts, Date.now()); // S21: solo tras entregarla a la bandeja (si _onNetRequest falla, el reintento pasa)
    }
  },

  // D1: llegó una clave pública por el buzón. Primero lo barato (formato, hora, contacto, nonce, tope), luego la firma y el ID, al final
  // guardar la clave. A un no-contacto ni se contesta. Devuelve true si la clave se aceptó (para las pruebas).
  async _onKeyMsg(o) {
    var from = _nid(o.from), now = Date.now(), ble = this.ble;
    if (!/^nx[0-9a-z]{8}$/.test(from) || from === this.me()) return false;
    if (typeof o.pk !== 'string' || !/^[A-Za-z0-9+/=]{80,100}$/.test(o.pk)) return false;
    if (!_canon(o.pk) || (typeof o.sg === 'string' && o.sg && !_canon(o.sg))) return false; // S21 (caso hermano kx)
    if (typeof o.n !== 'string' || !/^[0-9a-f]{32}$/.test(o.n) || typeof o.sg !== 'string' || o.sg.length > 200) return false;
    if (!(Math.abs(now - Number(o.ts)) <= KX_SKEW)) { console.warn('[KX-NET] ' + from + ': hora fuera de ±10 min, descartado'); return false; }
    if (!ble || typeof ble._isKnownSender !== 'function' || !ble._isKnownSender(from)) return false; // no-contacto: nada (ni respuesta)
    var seen = this._kxNonces || (this._kxNonces = new Map());
    seen.forEach(function(t, k) { if (now - t > KX_NONCE_TTL) seen.delete(k); });
    if (seen.has(o.n)) { console.warn('[KX-NET] ' + from + ': nonce repetido, descartado'); return false; }
    var acc = this._kxAcc || (this._kxAcc = new Map());
    if (now - (acc.get(from) || 0) < KX_GAP) return false; // 1 por contacto cada 10 min
    if (!(await _reqSigOk(o, this.me(), _kxSigText))) { console.warn('[KX-NET] ' + from + ': firma mala, descartado'); return false; }
    var idk = false;
    try { idk = await nexoIdMatchesPk(from, o.pk); } catch (e) { idk = false; }
    if (!idk) { console.warn('[KX-NET] ' + from + ': la clave no da su NEXO ID, descartado'); return false; }
    seen.set(o.n, now);
    while (seen.size > KX_NONCE_MAX) seen.delete(seen.keys().next().value);
    acc.set(from, now);
    var ok = typeof ble._noteNetKey === 'function' ? ble._noteNetKey(from, o.pk) : false;
    console.log('[KX-NET] Clave de ' + from + ' por internet (' + o.t + '): ' + (ok ? 'puesta, sin verificar' : 'distinta: aviso de cambio'));
    if (o.t === 'kq') {
      var rh = (this._kxReplies || []).filter(function(t) { return now - t < 3600 * 1000; });
      if (rh.length < KX_REPLY_HORA) { rh.push(now); this.sendKeyMsg(from, 'kx').catch(function() {}); }
      this._kxReplies = rh;
    }
    return ok;
  },

  // D1: mi clave pública al buzón de solicitudes de `to` ('kq' pide la suya). Cifrado con la clave de SU ID (su contenido es público);
  // firmado y ligado a él. Cuenta vieja (mi ID no sale de mi clave): no va (el otro no podría comprobarla). Resuelve true si se publicó.
  async sendKeyMsg(toId, t) { if (this._oidaAun()) await this._oidaLista();
    var to = _nid(toId), me = this.me(), pk = e2eMyPublicKey();
    if (!/^nx[0-9a-z]{8}$/.test(to) || !me || to === me || !pk || !this.online()) return false;
    var idk = false;
    try { idk = await nexoIdMatchesPk(me, pk); } catch (e) { idk = false; }
    if (!idk) return false;
    var o = { v: 1, t: t === 'kx' ? 'kx' : 'kq', from: me, to: to, pk: pk, ts: Date.now(), n: bytesToHexL(_rnd(16)) };
    var sg = null;
    try { sg = await e2eSign(_utf8(_kxSigText(o, to))); } catch (e) { sg = null; }
    if (!sg) return false;
    o.sg = _b64(sg);
    var key = await crypto.subtle.importKey('raw', _reqAesKey(to), 'AES-GCM', false, ['encrypt']);
    var iv = _rnd(12);
    var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, _utf8(JSON.stringify(o))));
    var ev = _event(schnorr.utils.randomSecretKey(), KIND, [['p', _reqTagPub(to, _day(0))], ['expiration', String(Math.floor(Date.now() / 1000) + TTL_MSG)]], _b64(_cat(iv, ct)));
    // CAMBIOS 13:20 (b): el resultado real del relé (lleno, en pausa, sin relés → false y el turno de 10 min se devuelve; sin reintento aquí)
    try { await this._publish(aSuBuzon(ev)); } catch (e) { console.warn('[KX-NET] ' + o.t + ' a ' + to + ' no salió: ' + (e && e.code || e)); return false; }
    console.log('[KX-NET] ' + o.t + ' a ' + to + ' por el buzón');
    return true;
  },

  // Alta por ID (ronda 2779): deja una solicitud ('req') o una aceptación ('acc') en el buzón del ID `to`, cifrada con la
  // clave de ese ID. Lleva mi NEXO ID, mi clave pública (para que el otro pueda encender el canal seguro) y mi nombre.
  // Se conecta a los relés si hace falta. Resuelve cuando un relé la guardó.
  async sendRequest(toId, type, name, extra) { if (this._oidaAun()) await this._oidaLista(); // F-212
    var to = _nid(toId), me = this.me(), pk = e2eMyPublicKey();
    if (!/^nx[0-9a-z]{8}$/.test(to)) throw new Error('ID no válido (debe ser NX y 8 más)');
    if (to === me) throw new Error('Ese es tu propio ID');
    if (!pk) throw new Error('Este teléfono aún no tiene clave de identidad');
    if (!this.online()) { await this.tick(); }
    if (!this.online()) throw Object.assign(new Error('Sin internet para mandar la solicitud'), { code: 'NET_DOWN' });
    var payload = { v: 1, t: type === 'acc' || type === 'gone' || type === 'off' ? type : 'req', // off (dueño 27-12): cancelo la que te mandé (req_cancela.js) · gone (F-90): «para escribirse, los dos tienen que tenerse» (sin_mi.js)
      from: me, pk: pk, name: String(name || '').replace(/[<>]/g, '').slice(0, 40), ts: (type === 'off' && extra && Number(extra.ts)) || Date.now() };
    // #dueño 04-11 (perfil 2b): la solicitud lleva SOLO los datos ENMASCARADOS (tel = últimos dígitos, correo = primeras
    // letras). El buzón se cifra con una clave derivable del ID destino (no es E2E fuerte), así que los datos COMPLETOS
    // NUNCA viajan acá: llegan por el canal seguro recién al aceptar. Enmascarado = reconocer sin regalar el dato.
    // (b) con la clave pública del otro (la de su enlace, o la de su solicitud si dijo sl): SELLADA, el relé no la lee
    // Prueba destructiva 3247 (decisión B): SIEMPRE que se conozca su clave (contacto o su enlace; una 'acc' siempre: su clave vino en su
    // solicitud). Solo una 'req' por ID a secas (sin enlace) no puede, porque aún no hay clave suya que usar.
    var sealTo = (extra && typeof extra.sealTo === 'string' && /^[A-Za-z0-9+/=]{80,100}$/.test(extra.sealTo)) ? extra.sealTo : await this._sealKeyFor(to);
    // S8 (seguridad, P-12): sin sellar va con una clave que sale del ID (cualquiera que lo sepa la abre): entonces solo quién soy (from/pk/
    // name/sg). Tel. y correo enmascarados, el código y el secreto del enlace van SOLO sellados (si no hay clave, no viajan).
    if (sealTo) {
      if (extra && typeof extra.ph === 'string' && extra.ph) payload.ph = extra.ph.slice(0, 16);
      if (extra && typeof extra.em === 'string' && extra.em) payload.em = extra.em.slice(0, 24);
      if (extra && typeof extra.ic === 'string' && /^[2-9A-HJ-NP-Z]{8}$/.test(extra.ic)) payload.ic = extra.ic; // 3129: código de su enlace de invitación
      // Seguridad 07-12 (punto 2): el secreto de 128 bits de su enlace (is)
      if (extra && typeof extra.is === 'string' && /^\d{39}$/.test(extra.is)) payload.is = extra.is;
    }
    payload.sl = 1; // «sé abrir lo sellado»
    try { var sg = await e2eSign(_utf8(_reqSigText(payload, to))); if (sg) payload.sg = _b64(sg); var sg3 = await e2eSign(_utf8(_req3Text(payload, to))); if (sg3) payload.sg3 = _b64(sg3); } catch (e) {}
    // F-104: sin sellar la abre quien sepa el ID: sin vale ni marcas. Una aceptación lo lleva solo si mi solicitud salió sin él (senal_vale.js)
    var ble = this.ble, vale = !!sealTo && (payload.t === 'req' || (payload.t === 'acc' && !!ble && valeFalta(ble, to)));
    if (payload.t === 'req' || vale) await ponExtra(payload, to, { clave: sealTo, mc: payload.t === 'req' && sealTo && this.comunMarcas ? this.comunMarcas(to, payload.ts) : '' });
    vale = vale && !!payload.x4 && !!ble; if (extra && extra.vale && !vale) throw new Error('no se pudo hacer el vale'); // iba solo para eso
    if (vale) valeSale(ble, to);
    var b64;
    payload.to = to; // va dentro del sellado: quien lo abre comprueba que era para él
    if (sealTo) b64 = await e2eSealAnon(sealTo, JSON.stringify(payload));
    else if (payload.t !== 'req' && payload.t !== 'off') throw new Error('Sin la clave de ' + to + ' para sellar la respuesta');
    else {
      var key = await crypto.subtle.importKey('raw', _reqAesKey(to), 'AES-GCM', false, ['encrypt']);
      var iv = _rnd(12);
      var ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, _utf8(JSON.stringify(payload))));
      b64 = _b64(_cat(iv, ct));
    }
    var ev = _event(schnorr.utils.randomSecretKey(), KIND, [['p', _reqTagPub(to, _day(0))], ['expiration', String(Math.floor(Date.now() / 1000) + TTL_MSG)]], b64);
    if (payload.t === 'req' && cancelada(to, payload.ts)) { if (vale) valeNoSalio(ble, to); throw Object.assign(new Error('Solicitud cancelada'), { code: 'CANCELADA' }); } // se canceló mientras se armaba
    var salio; try { salio = await this._publish(aSuBuzon(ev)); } catch (e) { if (vale) valeNoSalio(ble, to); throw e; } if (vale) valeSale(ble, to, true);
    return salio;
  },
  // F-104: mi sello de fecha, si aún no lo tengo, y las señales que toque poner o quitar
  senalPide() { senalRepasa(this).catch(function() {}); valesPendientes(this.ble); return pideFecha(this, e2eMyPublicKey(), e2eIdentidadDesde()); },
};

// ===== F-222 (dueño 27-12: al buscar a alguien por su ID «ya tiene que venir con el nombre y la foto»): LA PREGUNTA Y LA RESPUESTA POR EL BUZÓN DE ESE ID.
// 'iq' = ¿quién eres?, al buzón de solicitudes de ese ID, firmada por quien pregunta. 'ir' = la respuesta, sellada con la clave de quien preguntó: la
// abre solo él. Métodos de NetLink (los une net_link.js); entran por net_req._onReq. Una versión anterior no conoce 'iq' y la ignora.
// - La respuesta vale si la firma la clave de la que sale ese ID, si trae el número de MI pregunta (una vez) y si nadie cambió nada.
// - Contesta también la parte nativa con la app cerrada (NetBgFicha.kt), con una clave suya que la cuenta firma por unos días (rk, ha, cd).
// - Lo de cada uno sale en pedazos: 4 cifras del número y 2 letras del correo. Lo completo no se manda nunca por aquí. Lo vacío no va.
// - Frenos: 50 personas al día quien pregunta; quien contesta, 10 al momento y luego por tandas de una hora hasta 50 al día (otras tantas la parte
//   nativa: 20 y 100, lo aprobado para F-165), y 4 al día por persona. Con «en línea» apagado, solo por tandas. A un bloqueado, nada.
var HORA_MS = 3600000, IDQ_VIVE = SOLICITUD_DIAS * DIA_MS, FUTURO = 10 * 60000;
export var FICHA_PIDE_DIA = 50, FICHA_YA = 10, FICHA_DIA = 50, FICHA_PERSONA = 4, FICHA_REPITE = 10 * 60000;
var PERMISO = 30 * DIA_MS; // lo que vale el permiso; se renueva cada vez que se abre la app
var COLA_MAX = 60, VISTAS_MAX = 400, INTENTOS = 5;
var IDQ_MIAS = 'nexo_idq_mias', IDQ_DE = 'nexo_idq_de';
var ID_NX = /^nx[0-9a-z]{8}$/, PK_64 = /^[A-Za-z0-9+/=]{80,100}$/, NUM_32 = /^[0-9a-f]{32}$/, B64_OK = /^[A-Za-z0-9+/]*={0,2}$/;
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
function _idqForma(o, me) {
  return ID_NX.test(_nid(o.from)) && _nid(o.from) !== me && _nid(o.to) === me && typeof o.pk === 'string' && PK_64.test(o.pk) && _b64(_unb64(o.pk)) === o.pk &&
    typeof o.n === 'string' && NUM_32.test(o.n) && Number(o.ts) > 0 && Number(o.ts) - Date.now() < FUTURO;
}
function _idqCampo(v, max) { return v === undefined || v === '' || (typeof v === 'string' && v.length <= max && B64_OK.test(v)); }
function _idqTexto(b64) { try { return new TextDecoder().decode(_unb64(b64 || '')); } catch (e) { return ''; } }
function _idqLee(k, d) { try { var v = JSON.parse(localStorage.getItem(k) || 'null'); return v && typeof v === 'object' ? v : d; } catch (e) { return d; } }
function _idqPon(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } }
function _idqMias() { var a = _idqLee(IDQ_MIAS, []); return (Array.isArray(a) ? a : []).filter(function(x) { return x && Date.now() - x.at < IDQ_VIVE + DIA_MS && x.at <= Date.now() + FUTURO; }); }

// Lo que ponen las pantallas (busca_gente.js): mia() → { nombre, tel, co, foto }; no(nx) = bloqueado; enLinea(); llega(ficha). Sin ellas no se contesta.
var _de = null;
// encola(o) → true = la parte nativa se queda con esa pregunta (las que no salen al momento: aquí solo se contesta con la app abierta).
export function fichaPuente(o) { _de = o; }

export const netFicha = {
  /** Preguntar quién es. 'va' = ya salió; 'mañana' = tope del día; 'vieja' = mi cuenta es de una versión anterior y no podría comprobarme; 'no' = no salió. */
  async fichaPide(toId) {
    if (this._oidaAun()) await this._oidaLista();
    var to = _nid(toId), me = this.me(), pk = e2eMyPublicKey(); if (!ID_NX.test(to) || !me || to === me || !pk) return 'no';
    if (!(await _suya(me, pk))) return 'vieja';
    var l = _idqMias(), ahora = Date.now(), viva = l.find(function(x) { return x.id === to; });
    if (viva && !viva.ok && ahora - viva.at < FICHA_REPITE) return 'va'; // la de hace un momento sigue preguntada
    if (!viva && l.filter(function(x) { return ahora - x.at < DIA_MS; }).length >= FICHA_PIDE_DIA) return 'mañana';
    if (!this.online()) { try { await this.tick(); } catch (e) {} } if (!this.online()) return 'no';
    var o = { v: 1, t: 'iq', from: me, to: to, pk: pk, ts: ahora,
      n: viva && !viva.ok ? viva.n : Array.from(_rnd(16), function(x) { return ('0' + x.toString(16)).slice(-2); }).join('') }; // sin contestar aún: la misma pregunta otra vez, no una más
    var sg = await e2eSign(_utf8(fichaTexto(o))); if (!sg) return 'no'; o.sg = _b64(sg);
    _idqPon(IDQ_MIAS, [{ id: to, n: o.n, at: ahora }].concat(_idqMias().filter(function(x) { return x.id !== to; })).slice(0, FICHA_PIDE_DIA * (SOLICITUD_DIAS + 1))); // antes de salir: puede contestar al momento
    try {
      var key = await crypto.subtle.importKey('raw', _reqAesKey(to), 'AES-GCM', false, ['encrypt']), iv = _rnd(12);
      await this._fichaSale(to, _b64(_cat(iv, new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, _utf8(JSON.stringify(o)))))));
    } catch (e) { _idqPon(IDQ_MIAS, (viva ? [viva] : []).concat(_idqMias().filter(function(x) { return x.id !== to; }))); return 'no'; }
    console.log('[FICHA] Pregunta a ' + to); return 'va'; // i18n-ok: registro
  },
  _fichaSale(to, b64) {
    return this._publish(aSuBuzon(_event(schnorr.utils.randomSecretKey(), KIND, [['p', _reqTagPub(to, _day(0))], ['expiration', String(Math.floor((Date.now() + IDQ_VIVE) / 1000))]], b64)));
  },
  /** De net_req._onReq: 'iq' o 'ir' ya abierto. */
  async _onFicha(o, sellada) {
    try { if (!_de || !_idqForma(o, this.me())) return; await (o.t === 'ir' ? (sellada ? this._fichaLlega(o) : null) : this._fichaPregunta(o)); } catch (e) { console.warn('[FICHA] ' + ((e && e.name) || 'error')); }
  },

  // ---------- quien contesta ----------
  /** Mi permiso para que conteste la parte nativa con su clave rk: { me, pk, rk, ha, cd } o null. */
  async fichaPermite(rk) {
    var me = this.me(), pk = e2eMyPublicKey(), ha = Date.now() + PERMISO; if (!me || !pk || !PK_64.test(String(rk)) || !(await _suya(me, pk))) return null;
    var cd = await e2eSign(_utf8(fichaPermiso(me, pk, rk, ha))); return cd ? { me: me, pk: pk, rk: rk, ha: ha, cd: _b64(cd) } : null;
  },
  async _fichaPregunta(o) {
    var de = _nid(o.from), k = de + o.n, ahora = Date.now(), e = _idqEstado(), yendo = this._fichaYendo || (this._fichaYendo = new Set());
    if (ahora - Number(o.ts) > IDQ_VIVE || e.v[k] || _de.no(de) || yendo.has(k + o.sg)) return;
    yendo.add(k + o.sg); var vale = false;
    try { vale = (await _firmaVale(o.pk, o.sg, fichaTexto(o))) && (await _suya(de, o.pk)); } finally { yendo.delete(k + o.sg); }
    if (!vale) { console.warn('[FICHA] ' + de + ': la pregunta no la firma ese ID: fuera'); return; } // i18n-ok: registro
    e = _idqEstado(); if (e.v[k]) return;
    if (Object.keys(e.v).filter(function(x) { return x.indexOf(de) === 0 && ahora - e.v[x] < DIA_MS; }).length >= FICHA_PERSONA || e.q.length >= COLA_MAX) return;
    e.v[k] = ahora;
    if (!(_de.enLinea() && e.h.length < FICHA_YA) && _de.encola && await _de.encola({ id: de, pk: o.pk, n: o.n })) { e = _idqEstado(); e.v[k] = ahora; _idqPon(IDQ_DE, e); return; }
    e = _idqEstado(); e.v[k] = ahora; e.q.push({ id: de, pk: o.pk, n: o.n, at: ahora, i: 0 });
    if (!_idqPon(IDQ_DE, e)) return; // sin apuntarla no se contesta: se contestaría dos veces
    await this._fichaContesta();
  },
  /** Las que tocan ahora, de una en una. También con el latido (busca_gente.js). */
  async _fichaContesta() {
    if (this._fichaVa) { this._fichaOtra = true; return; } if (!_de || !this.online() || !_idqEstado().q.length) return;
    this._fichaVa = true;
    try { do {
      this._fichaOtra = false;
      for (var i = 0; i < COLA_MAX; i++) {
        var e = _idqEstado(), ahora = Date.now(), linea = _de.enLinea(), van = e.h.length, hora = function(x) { return Math.floor((x + e.f) / HORA_MS); };
        var s = e.q.find(function(x) { return (linea && van < FICHA_YA && (!x.i || ahora - x.at >= 60000 * x.i)) || (hora(x.at) < hora(ahora) && van < FICHA_DIA); });
        if (!s) break;
        s.i++; s.at = ahora; e.h.push(ahora); if (_de.no(s.id) || s.i > INTENTOS) { e.h.pop(); e.q.splice(e.q.indexOf(s), 1); _idqPon(IDQ_DE, e); continue; }
        if (!_idqPon(IDQ_DE, e)) break;
        var bien = false; try { bien = await this._fichaManda(s); } catch (x) {}
        e = _idqEstado(); if (bien) e.q = e.q.filter(function(x) { return x.n !== s.n || x.id !== s.id; }); else e.h.pop(); _idqPon(IDQ_DE, e);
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
    var de = _nid(o.from), mia = function() { return _idqMias().find(function(x) { return x.id === de && x.n === o.n && !x.ok; }); };
    if (!mia() || _de.no(de) || Date.now() - Number(o.ts) > IDQ_VIVE + DIA_MS) return;
    if (!_idqCampo(o.nm, 400) || !_idqCampo(o.co, 40) || !_idqCampo(o.foto, FICHA_FOTO_MAX) || !(o.tel === undefined || o.tel === '' || /^\d{4}$/.test(o.tel))) return;
    var con = o.pk;
    if (o.rk !== undefined) { // la contestó su parte nativa: con la clave que su cuenta firmó para eso
      if (!PK_64.test(String(o.rk)) || !(Number(o.ha) > Number(o.ts)) || Number(o.ha) - Number(o.ts) > PERMISO + DIA_MS || !(await _firmaVale(o.pk, o.cd, fichaPermiso(de, o.pk, o.rk, o.ha)))) return;
      con = o.rk;
    }
    if (!(await _firmaVale(con, o.sg, fichaTexto(o))) || !(await _suya(de, o.pk))) { console.warn('[FICHA] ' + de + ': la respuesta no es de ese ID: fuera'); return; } // i18n-ok: registro
    if (!mia()) return; // otra copia llegó mientras se comprobaba
    _idqPon(IDQ_MIAS, _idqMias().map(function(x) { return x.id === de && x.n === o.n ? Object.assign({}, x, { ok: 1 }) : x; }));
    console.log('[FICHA] Ya se sabe quién es ' + de); // i18n-ok: registro
    _de.llega({ id: de, pk: o.pk, nombre: _idqTexto(o.nm), tel: o.tel || '', co: _idqTexto(o.co), foto: o.foto || '' });
  },
};
/** v: preguntas vistas (persona + número → cuándo); q: por contestar; h: las contestadas en el último día; f: en qué minuto cambia de hora este teléfono (al azar: que no se vea cuándo está). */
function _idqEstado() {
  var e = _idqLee(IDQ_DE, {}), ahora = Date.now(), v = {};
  Object.keys(e.v || {}).filter(function(k) { return ahora - e.v[k] < IDQ_VIVE + DIA_MS; }).sort(function(a, b) { return e.v[b] - e.v[a]; }).slice(0, VISTAS_MAX).forEach(function(k) { v[k] = e.v[k]; });
  return { v: v, q: (Array.isArray(e.q) ? e.q : []).filter(function(x) { return x && PK_64.test(x.pk) && v[x.id + x.n]; }), h: (Array.isArray(e.h) ? e.h : []).filter(function(x) { return ahora - x < DIA_MS && x <= ahora; }), f: e.f >= 0 ? e.f : (_rnd(2)[0] * 256 + _rnd(1)[0]) * 54 };
}

// Lo que ya sé de alguien a quien busqué por su ID y aún no es contacto, contestado y firmado por su teléfono. Caduca con la solicitud (6 días).
var FICHAS = 'nexo_fichas', FICHAS_MAX = 20, FICHAS_VIVE = 2 * SOLICITUD_DIAS * 86400000; // (cada foto, hasta 11 KB)
function _fichas() { try { var a = JSON.parse(localStorage.getItem(FICHAS) || '[]'); return Array.isArray(a) ? a.filter(function(x) { return x && Date.now() - x.at < FICHAS_VIVE; }) : []; } catch (e) { return []; } }
function _fichasPon(a) { for (var n = Math.min(a.length, FICHAS_MAX); n >= 0; n = n > 1 ? n >> 1 : n - 1) { try { localStorage.setItem(FICHAS, JSON.stringify(a.slice(0, n))); return; } catch (e) {} } } // sin sitio: menos
/** { id, pk, nombre, tel, co, foto, at } o null */
export function fichaDe(id) { var nx = _nid(id); return _fichas().find(function(x) { return x.id === nx; }) || null; }
export function fichaGuarda(f) { var nx = _nid(f.id); _fichasPon([Object.assign({}, f, { id: nx, at: Date.now() })].concat(_fichas().filter(function(x) { return x.id !== nx; }))); }
