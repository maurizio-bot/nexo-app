/**
 * F-38 (dueño 26-12): UN enlace sostenido por Wi-Fi Aware con el contacto que está al lado, sin red Wi-Fi. El nativo (AwareEnlace.kt) monta
 * la red y conecta por ella el mismo LanHub del Wi-Fi local: para la app es un enlace «lan:» más, con su comprobación cifrada (lv/lw) y sus
 * acuses. ENCENDIDO (dueño 27-12), y solo si los dos lo anuncian (kx aw: 2); localStorage nexo_aware_enlace = '0' lo apaga (se lee al usarlo).
 *
 *  - Se abre al mandar un texto con Bluetooth directo y sin enlace local ya hecho. Ese texto NO espera: sale por Bluetooth.
 *  - El acuerdo va por Bluetooth con los paquetes de los caminos (yq, yk, ya, yn, yx) y k: 'ae'; una versión sin esto no contesta a esa k.
 *  - Se cierra tras SIN_USO_MS sin nada de la app (el latido no cuenta); nunca en llamada ni con una transferencia por él. Al colgar, a los COLGAR_MS.
 *  - Una videollamada sin Wi-Fi ni internet lo abre (paraVideo): suena ya por Bluetooth y la imagen entra al estar listo. Si se cae a mitad,
 *    la llamada sigue por Bluetooth y se vuelve a abrir.
 *  - F-255 (dueño 28-12): en una llamada, si alguno no tiene Aware (o no se monta), el mismo enlace va por Wi-Fi Direct (act.m 'wd'; WdEnlace.kt; lo
 *    anuncia kx we: 1). Solo para llamadas: un texto no monta un grupo. Si cae, sigue por Bluetooth y vuelve cuando está estable; si cae seguido,
 *    cada vez espera más (CAE_MS). Con el Wi-Fi apagado en este teléfono se avisa una vez por llamada (llamada_wifi.js); al encenderlo, sube solo.
 *  - Los archivos por Aware van primero: si uno necesita la radio, el enlace se quita (alTomar); lo que iba por él sigue por Bluetooth.
 */
import { e2eSealControl, e2eOpenControl, e2ePeerC1 } from '../vault/e2e_proto.js';

export var AE_SIN_USO_MS = 60000;
export var AE_MONTAR_MS = 45000;   // de la oferta a la conexión: acuerdo, encontrarse y enlace de datos
export var AE_COLGAR_MS = 4000;    // tras colgar: lo justo para que salga lo que esperaba
export var AE_VIDEO_MS = 25000;    // si en esto no está, se avisa (la llamada sigue con la voz)
export var AE_ACUSE_MS = 8000;     // sin 'yk' en esto: el otro duerme o no lo entiende
export var AE_GRANDE_MAL_MS = 600000; // un archivo grande falló por el enlace: los siguientes, por los otros caminos este rato
export var AE_ALTERNA_MS = 15000;  // en una llamada, Aware sin montar en esto y con Wi-Fi Direct posible: se pasa a él
export var AE_ESTABLE_MS = 3000;   // tras una caída en la llamada: arriba este rato antes de volver a él
var CAE_MS = [3000, 8000, 20000, 45000], CAE_SANO_MS = 60000; // espera para reabrir, según cuántas caídas seguidas (con menos de CAE_SANO_MS arriba)
var RONDA_MS = 10000;              // en una llamada sin enlace: cada cuánto se mira si ya se puede (la radio la tenía un archivo, el Bluetooth no estaba listo…)
var OFERTA_MS = 6000;              // piden Wi-Fi Direct y su llamada aún no ha llegado: lo que se espera por ella
var AVISO_MS = 2500;               // la llamada lleva esto por Bluetooth con mi Wi-Fi apagado: se dice
var CONTROL = /^\{[^{]{0,80}"type":"(l[pvw]|o[cr]|r[tkqp]|cq|kx)"/; // comprobaciones del enlace y avisos de fondo (rutas, calidad, claves): no son uso (LanHub.fondo, igual)

function _nid(id) { return (id || '').toString().toLowerCase().trim(); }
function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _fases(f) { return Object.keys(f).map(function(k) { return k + ' ' + f[k]; }).join(' · '); }
function _fk(nx, m) { return m === 'wd' ? 'wd:' + nx : nx; } // un fallo de Aware no castiga a Wi-Fi Direct, ni al revés
function _id() { var a = new Uint8Array(12); crypto.getRandomValues(a); return 'ae' + Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }

export class AwareEnlace {
  /** aw: el camino Aware de archivos (CaminoNuevo): quién puede, qué enlace es directo y si la radio está ocupada; castigo(código, n) → ms */
  constructor(ble, aw, castigo) {
    this.ble = ble; this.aw = aw; this.castigo = castigo;
    this.pares = new Set();      // NEXO ID que anuncian aw: 2
    this.directos = new Set();   // NEXO ID que anuncian we: 1 (F-255)
    this._vistas = new Set();    // llamadas ya atendidas en _alLlamar (la que vuelve de «en espera» avisa otra vez que está activa)
    this._caidas = {};           // nx → { n, at }: caídas seguidas
    this.act = null;             // { id, nx, m: 'aw'|'wd', dir: 'out'|'in', dev, t0, uso, visto, t }
    this.failUntil = {}; this._racha = {}; this._sinGrandes = {}; this._wifiHasta = {};
    this.sinUsoMs = AE_SIN_USO_MS;
    this._esperan = [];          // paraVideo: a quien avisar cuando el enlace queda listo o se suelta
    this.cuenta = { n: 0, mal: 0, cod: '', montar: 0, textos: 0, wd: 0, fases: {}, malF: '', vf: 0, vfA: 0, vfMs: 0, big: 0, bigMs: 0 }; // diagnóstico
    var self = this;
    if (typeof window !== 'undefined' && window.addEventListener) ['nexo:call', 'nexo:call2'].forEach(function(n) { window.addEventListener(n, function(e) { self._alLlamar(e && e.detail); }); });
  }
  on() { try { return localStorage.getItem('nexo_aware_enlace') !== '0'; } catch (e) { return false; } }
  markPeer(nx, si, directo) { nx = _nid(nx); if (!nx) return; [[this.pares, si], [this.directos, directo]].forEach(function(x) { if (x[1]) x[0].add(nx); else x[0].delete(nx); }); }
  _wd() { return (this.ble && this.ble.wifiDirect) || null; }
  /** ¿Este teléfono puede llevar el enlace por Wi-Fi Direct? (tenerlo; que ahora se pueda lo mira _directoOk) */
  directoAqui() { var wd = this._wd(); return this.on() && !!wd && typeof wd.supported === 'function' && wd.supported(); }
  _directoOk() { var wd = this._wd(); return this.directoAqui() && !!wd.status.granted && wd.status.wifiOn !== false && !wd.turno && !wd.incoming.size; }
  /** ¿El enlace es ahora de Wi-Fi Direct? (wifi_direct.js: la radio está ocupada) */
  enDirecto() { return !!(this.act && this.act.m === 'wd'); }
  // Una llamada (también sonando) con nx: puede usar Wi-Fi Direct
  _llamando(nx) { var b = this.ble; return [b.calls, b.calls2].some(function(x) { var c = x && x.call; return !!c && _nid(c.nx) === nx && c.state !== 'ended'; }); }
  _lan(nx) { var b = this.ble; return (b && b.lan && b.lan.links && b.lan.links.get(nx)) || null; }
  _clave(dev, nx) { var a = this.ble && this.ble.ackSystem; return (a && a._peerKey(dev, nx)) || null; }
  _ctl(dev, obj) { obj.v = 1; obj.k = 'ae'; obj.from = _nid(this.ble.localNexoId); return this.ble._sendMessageNative(dev, JSON.stringify(obj), null); }

  /** ¿El enlace local con nx va por Aware? (y no por el Wi-Fi) */
  va(nx) { var l = this._lan(_nid(nx)); return !!(l && l.aw); }
  /** ¿Quedó listo después de t? (la llamada dejó el de antes: por el nuevo, los dos vuelven a él) */
  nuevoDesde(t) { return !t || !!(this.act && this.act.listoAt > t && Date.now() - this.act.listoAt >= AE_ESTABLE_MS); }
  /** Archivos grandes (big_file.js): van por el enlace solo si no hay Wi-Fi local ni Wi-Fi Direct, y antes que por Bluetooth */
  grandeOk(nx) { return !((this._sinGrandes[_nid(nx)] || 0) > Date.now()); }
  grandeMal(nx, why) {
    this._sinGrandes[_nid(nx)] = Date.now() + AE_GRANDE_MAL_MS;
    console.warn('[AWARE] Un archivo grande con ' + nx + ' por el enlace no pasa (' + why + '): sigue por otro camino'); // i18n-ok: registro
  }
  paraGrande(nx) { if (this.on() && this.grandeOk(nx)) this.alMandar(nx); }
  _grandeAhora(nx) {
    var st = (this.ble.bigFiles && this.ble.bigFiles.st) || {};
    return Object.keys(st).some(function(k) { var x = st[k]; return !!x && x.via === 'lan' && (x.state === 'sending' || x.state === 'receiving') && _nid(x.nx) === nx; });
  }

  // Una llamada con ese contacto por este enlace (o que aún no ha elegido camino). Las demás no lo necesitan
  _llamadaAqui(nx) {
    var b = this.ble, g = b.gcall;
    try {
      if ([b.calls, b.calls2].some(function(x) { var c = x && x.call; return !!c && _nid(c.nx) === nx && (!c.camino || c.camino === 'lan'); })) return true;
      return !!(g && g.gc && g.gc.legs && g.gc.legs.has(nx) && /^lan:/.test(String(g._link(nx))));
    } catch (e) { return false; }
  }

  // ¿Lo usa ahora algo que no se puede cortar? (una llamada o una transferencia por este enlace)
  fijo() {
    var a = this.act, b = this.ble;
    if (!a || !a.visto) return false;
    if (this._llamadaAqui(a.nx)) return true;
    if (this._grandeAhora(a.nx)) return true; // va por otro socket: ni el acuse ni LanHub lo ven
    try { var k = b.ackSystem; return !!(k && typeof k.hasActiveTransferOn === 'function' && k.hasActiveTransferOn('lan:' + a.nx)); } catch (e) { return false; }
  }
  // Un archivo va a usar Aware: el enlace deja la radio. false = no se puede cortar ahora
  cede() {
    if (!this.act) return true;
    if (this.fijo()) return false;
    this.cierra('la radio la pide un archivo'); // i18n-ok: registro
    return true;
  }

  /** Sale un texto para nx: si se puede y no hay enlace local, se abre (después de que el texto salga por donde iba). */
  alMandar(nx) {
    var self = this;
    nx = _nid(nx);
    if (self.act && self.act.nx === nx) self.act.corto = false; // tras una llamada siguen escribiendo: el plazo de siempre
    if (!self.on() || self.act) return;
    if (self.pares.has(nx) || (self.directos.has(nx) && self._enLlamada(nx))) setTimeout(function() { self.abre(nx); }, 0);
  }
  // ¿Se puede abrir ahora con nx? { dev: el Bluetooth por el que se acuerda, m: por dónde va el enlace }, o null. gesto: lo pide la persona (no
  // espera al castigo de un fallo anterior). llamada: puede ir por Wi-Fi Direct. sin: el camino que acaba de fallar
  _puede(nx, gesto, llamada, sin) {
    var self = this, aw = self.aw, b = self.ble, dev = typeof b._bleReadyFor === 'function' ? b._bleReadyFor(nx) : null, l = self._lan(nx), pl = _plugin();
    if (!self.on() || !pl || typeof pl.caminoSend !== 'function' || !dev || !aw._directReady(dev) || (l && l.up && !(this._lanSobra(nx) && this._lanVaMal(nx)))) return null;
    if (aw.turno || aw.incoming.size || aw._wifiOff(nx) || !self._clave(dev, nx)) return null;
    var va = function(m) { return m !== sin && (gesto || !((self.failUntil[_fk(nx, m)] || 0) > Date.now())); };
    if (aw.ok && self.pares.has(nx) && va('aw')) return { dev: dev, m: 'aw' };
    if (llamada && self.directos.has(nx) && self._directoOk() && va('wd')) return { dev: dev, m: 'wd' };
    return null;
  }
  // F-263 (dueño 28-12): en una llamada, un Wi-Fi local que va mal no impide subir al enlace directo. La llamada ya salió de él (va por Bluetooth o por
  // internet) y no lleva ningún archivo: se deja cuando los dos ya se pusieron de acuerdo, y vuelve si el enlace no se monta o se cierra
  _lanSobra(nx) {
    var b = this.ble, l = this._lan(nx), k = b.ackSystem;
    if (!l || !l.up || l.aw || this._grandeAhora(nx) || (k && typeof k.hasActiveTransferOn === 'function' && k.hasActiveTransferOn('lan:' + nx))) return false;
    return [b.calls, b.calls2].some(function(x) { var c = x && x.call; return !!c && _nid(c.nx) === nx && c.state === 'active' && !!c.camino && c.camino !== 'lan'; });
  }
  _lanVaMal(nx) { var cal = this.ble.calidad; return !!(cal && typeof cal.malo === 'function' && cal.malo(nx, 'lan')); }
  _dejaLan(a) { var l = this._lan(a.nx), lan = this.ble.lan; if (l && l.up && !l.aw && typeof lan.aparta === 'function') { a.sinLan = true; lan.aparta(a.nx, AE_MONTAR_MS); } }
  /** Videollamada sin otro camino para la imagen: ¿la puede llevar el enlace? (montándose ya con nx, o se puede abrir) */
  puedeVideo(nx) { nx = _nid(nx); var a = this.act; return a && a.nx === nx ? this.on() : !!this._puede(nx, true, true) && !(a && this.fijo()); }
  /** Lo abre (o espera al que se está abriendo) y dice si quedó listo: true / false */
  paraVideo(nx) {
    var self = this; nx = _nid(nx);
    if (!self.puedeVideo(nx)) return Promise.resolve(false);
    return new Promise(function(ok) {
      var x = { nx: nx, ok: function(v) { clearTimeout(x.t); self._esperan = self._esperan.filter(function(y) { return y !== x; }); ok(v); } };
      if (self.act && self.act.nx === nx && self.act.visto) { ok(true); return; }
      x.pon = function() { clearTimeout(x.t); x.t = setTimeout(function() { x.ok(false); }, AE_VIDEO_MS); }; x.pon();
      self._esperan.push(x);
      if (self.act && self.act.nx !== nx) self.cierra('lo pide una videollamada'); // i18n-ok: registro
      if (!self.act && !self.abre(nx, true, true)) x.ok(false);
    });
  }
  _avisa(nx, v) { this._esperan.filter(function(x) { return x.nx === nx; }).forEach(function(x) { x.ok(v); }); }
  // Una llamada en curso con nx, vaya por donde vaya: si el enlace se cae, se vuelve a abrir (la imagen no cabe por Bluetooth)
  _enLlamada(nx) { var b = this.ble; return [b.calls, b.calls2].some(function(x) { var c = x && x.call; return !!c && _nid(c.nx) === nx && c.state === 'active'; }); }
  _otraVez(nx, ms) { var self = this; setTimeout(function() { if (self._enLlamada(nx)) self.alMandar(nx); }, ms); }
  /** Se colgó (ble_callroute.js): si nada más lo usa, la radio se apaga enseguida, no al plazo de sin uso */
  alColgar() { var a = this.act; if (a && !a.visto && a.m === 'wd' && !this._llamando(a.nx)) { this.cierra('colgaron mientras se montaba'); return; } // i18n-ok: registro
    if (a && a.visto && !this.fijo()) { a.corto = true; this._vigila(a); } }
  abre(nx, gesto, llamada, sin) {
    llamada = llamada || this._enLlamada(nx); // de voz: el grupo, al contestar (sonando, un teléfono lento ya tiene bastante, y puede que no contesten)
    var self = this, p = self.act ? null : self._puede(nx, gesto, llamada, sin);
    if (!p) return false;
    var dev = p.dev, a = self._toma({ id: _id(), nx: nx, m: p.m, dir: 'out', dev: dev });
    a.acuse = setTimeout(function() { if (self.act === a && !a.oido) self._falla(a, 'sin respuesta', 'CN_NO_ANSWER'); }, AE_ACUSE_MS); // i18n-ok: registro
    self._ctl(dev, p.m === 'wd' ? { type: 'yq', id: a.id, m: 'wd' } : { type: 'yq', id: a.id }).catch(function(e) { self._falla(a, e && e.message, 'CN_NO_ANSWER'); });
    return true;
  }
  // a.f: cuánto tardó cada fase, en ms (diagnóstico; sin datos de nadie)
  _toma(a) { var l = this._lan(a.nx); a.conLan = !!(l && l.up && !l.aw); a.t0 = a.uso = Date.now(); a.f = {}; this.act = a; this._vigila(a); return a; }
  _suelta(a, sigue) { clearTimeout(a.t); clearTimeout(a.acuse); if (this.act === a) this.act = null; if (a.sinLan) this.ble.lan.libera(a.nx); if (!sigue) this._avisa(a.nx, false); }
  _nativo(a) { var pl = _plugin(); if (pl && typeof pl.caminoCancel === 'function') { try { pl.caminoCancel({ k: a.m, enlace: 1, transferId: a.id }).catch(function() {}); } catch (e) {} } }

  // En una llamada, Aware que no se monta deja paso a Wi-Fi Direct
  _otro(a) { return a.m === 'aw' && a.dir === 'out' && this._llamando(a.nx) && this.directos.has(a.nx) && this._directoOk(); }
  _plazo(a) { return a.corto ? Math.min(AE_COLGAR_MS, this.sinUsoMs) : this.sinUsoMs; }
  // Un solo reloj, puesto para cuando toca mirar: montar tiene su plazo; ya montado, SIN_USO_MS desde el último uso
  _vigila(a) {
    var self = this, falta = (a.visto ? a.uso + self._plazo(a) : a.t0 + (self._otro(a) ? AE_ALTERNA_MS : AE_MONTAR_MS)) - Date.now();
    clearTimeout(a.t);
    a.t = setTimeout(function() {
      if (self.act !== a) return;
      if (!a.visto) { self._falla(a, 'no se montó', a.m === 'wd' ? 'WD_TIMEOUT' : 'AW_NDP'); return; } // i18n-ok: registro
      if (a.wifi && !self.fijo()) { self.cierra('ya hay Wi-Fi local'); return; } // i18n-ok: registro
      if (Date.now() - a.uso < self._plazo(a) || self.fijo()) { if (self.fijo()) a.uso = Date.now(); self._vigila(a); return; }
      self.cierra('sin uso'); // i18n-ok: registro
    }, Math.max(50, falta));
  }
  /** Algo de la app fue o vino por el enlace local con nx (lan.js). Solo apunta la hora. */
  uso(nx, content, llega) {
    var a = this.act, k = this.cuenta, now = Date.now(), t = content || '';
    if (!a || a.nx !== nx || CONTROL.test(t)) return;
    if (a.visto && t.startsWith('{"type":"vf"')) {
      if (llega && !a.f.imagen && /"k":"v"/.test(t.slice(0, 120) + t.slice(-20))) a.f.imagen = Math.max(1, now - a.listoAt); // la primera, desde que está listo
      if (now - k.vfA < 5000) k.vfMs += now - k.vfA; // rato con voz o imagen: para la velocidad
      k.vfA = now; k.vf += Math.round(t.length * 0.75); // lo cifrado viaja en binario (LanCorto)
    } else if (a.visto) k.textos++;
    a.uso = now;
    // Hay Wi-Fi local y el enlace va mal: en plena llamada se pasa a él (mientras, Bluetooth)
    if (a.wifi && now - (a.miraAt || 0) > 5000) { a.miraAt = now; var cal = this.ble.calidad, self = this; if (cal && typeof cal.malo === 'function' && cal.malo(nx, 'lan')) setTimeout(function() { if (self.act === a) self.cierra('va mal y hay Wi-Fi local'); }, 0); } // i18n-ok: registro
  }
  /** big_file.js: un archivo grande acabó por el enlace */
  grandeListo(nx, bytes, ms) { if (this.va(nx)) { this.cuenta.big += bytes || 0; this.cuenta.bigMs += Math.max(1, ms || 0); } }
  /** Diagnóstico: si hubo enlace, qué viajó y a qué velocidad. Lo que mide es de este arranque de la app */
  resumen() {
    var k = this.cuenta, r = [], mb = function(n) { return (n / 1e6).toFixed(1) + ' MB'; }, vel = function(n, ms) { return (n * 8 / 1000 / Math.max(1, ms)).toFixed(1) + ' Mb/s'; };
    if (!this.on()) return 'enlace apagado'; // i18n-ok: texto del diagnóstico
    r.push(k.n ? 'enlaces ' + k.n + ' (el último, listo en ' + k.montar + ' s)' + (this.act && this.act.visto ? ', uno abierto' : '') : 'sin enlaces'); // i18n-ok: texto del diagnóstico
    if (k.wd) r.push('por Wi-Fi Direct ' + k.wd); // i18n-ok: texto del diagnóstico
    if (k.mal) r.push('no se montó ' + k.mal + ' (' + k.cod + '; ' + k.malF + ')'); // i18n-ok: texto del diagnóstico
    ['aw', 'wd'].forEach(function(m) { if (k.fases[m]) r.push((m === 'wd' ? 'Direct' : 'Aware') + ' en ms: ' + _fases(k.fases[m])); }); // i18n-ok: texto del diagnóstico
    if (k.textos) r.push('mensajes y avisos ' + k.textos); // i18n-ok: texto del diagnóstico
    if (k.vf) r.push('llamadas ' + mb(k.vf) + ' a ' + vel(k.vf, k.vfMs)); // i18n-ok: texto del diagnóstico
    if (k.big) r.push('archivos ' + mb(k.big) + ' a ' + vel(k.big, k.bigMs)); // i18n-ok: texto del diagnóstico
    return r.join(', ');
  }
  /** lan.js: el enlace local con nx ya está comprobado. aw: va por la red de Aware (lo dice el nativo); si no, es el Wi-Fi de siempre y este sobra */
  listo(nx, aw) {
    var a = this.act;
    if (!a || a.nx !== nx) return;
    if (!aw && a.conLan && !a.visto) return; // F-263: es el que va mal, comprobado otra vez
    if (!aw) { this.cierra('ya hay Wi-Fi local'); return; } // i18n-ok: registro
    if (a.visto) return;
    a.visto = true; a.uso = a.listoAt = Date.now(); clearTimeout(a.acuse); a.f.total = a.listoAt - a.t0;
    if (a.dir === 'out') this.cuenta.fases[a.m] = a.f; // las del que lo abre: son las que lleva enteras
    this.cuenta.n++; this.cuenta.montar = Math.round((a.uso - a.t0) / 100) / 10;
    if (a.m === 'wd') this.cuenta.wd++;
    delete this.failUntil[_fk(nx, a.m)]; delete this._racha[_fk(nx, a.m)];
    console.log('[AWARE] Enlace ' + (a.m === 'wd' ? 'por Wi-Fi Direct ' : '') + 'con ' + nx + ' listo en ' + Math.round((Date.now() - a.t0) / 100) / 10 + ' s: los textos van por él'); // i18n-ok: registro
    this._vigila(a);
    this._avisa(nx, true);
  }
  /** lan.js: el contacto se ve en el mismo Wi-Fi local, que va antes: el enlace sobra (en cuanto no lleve nada que no se pueda cortar).
   *  Una vez cada 10 min: si por ese Wi-Fi no se llegan (red que aísla), no se cierra y abre sin parar. */
  hayWifi(nx) {
    var a = this.act;
    if (!a || a.nx !== nx || !a.visto || a.wifi || (this._wifiHasta[nx] || 0) > Date.now()) return;
    this._wifiHasta[nx] = Date.now() + 600000;
    if (this.fijo()) a.wifi = true; else this.cierra('ya hay Wi-Fi local'); // i18n-ok: registro
  }
  /** lan.js: cayó la conexión por Aware con nx: no vuelve sola; en una llamada se vuelve a abrir */
  caido(nx) { var a = this.act; if (!a || a.nx !== nx || !a.visto) return;
    var k = this._caidas[nx], now = Date.now(), n = k && now - a.listoAt < CAE_SANO_MS ? k.n + 1 : 0;
    this._caidas[nx] = { n: n };
    var ms = CAE_MS[Math.min(n, CAE_MS.length - 1)];
    ['aw', 'wd'].forEach(function(m) { var f = _fk(nx, m); this.failUntil[f] = Math.max(this.failUntil[f] || 0, now + ms); }, this); // hasta entonces, tampoco la ronda
    this._suelta(a); this._nativo(a); this._otraVez(nx, ms + 50);
  }
  /** Se cierra y se avisa al otro; lo pendiente sigue por Bluetooth (lan.js, al caer la conexión) */
  cierra(why, callado) {
    var a = this.act; if (!a) return;
    console.log('[AWARE] Cierro el enlace con ' + a.nx + ': ' + why); // i18n-ok: registro
    this._suelta(a);
    this._nativo(a);
    if (!callado) this._ctl(a.dev, { type: 'yx', id: a.id }).catch(function() {});
  }
  _falla(a, why, code) {
    if (this.act !== a) return;
    console.warn('[AWARE] Enlace ' + (a.m === 'wd' ? 'por Wi-Fi Direct ' : '') + 'con ' + a.nx + ': ' + why + ' (' + code + '); todo sigue por Bluetooth'); // i18n-ok: registro
    var otro = this._otro(a) && code !== 'CN_BUSY' && code !== 'CN_NO_ANSWER';
    this._suelta(a, otro); this._nativo(a);
    this._ctl(a.dev, { type: a.dir === 'in' ? 'yn' : 'yx', id: a.id, code: code }).catch(function() {});
    if (a.dir === 'in') return;
    this.cuenta.mal++; this.cuenta.cod = String(code || '').slice(0, 20); a.f.total = Date.now() - a.t0; this.cuenta.malF = (a.m === 'wd' ? 'Direct ' : 'Aware ') + _fases(a.f);
    if (code === 'CN_BUSY') { this._otraVez(a.nx, 10000); return; }
    var f = _fk(a.nx, a.m), n = this._racha[f] = (this._racha[f] || 0) + 1, ms = Math.max(60000, this.castigo(code, n));
    this.failUntil[f] = Date.now() + ms;
    if (otro) {
      if (this.abre(a.nx, true, true, 'aw')) { this._esperan.forEach(function(x) { if (x.nx === a.nx) x.pon(); }); return; }
      this._avisa(a.nx, false);
    }
    this._otraVez(a.nx, ms + 500);
  }

  // ----- la llamada (F-255) -----
  // Contestaron: si al sonar no se pudo (su app dormía), se prueba ya, sin esperar al castigo; el que recibe, un poco después (si no, los dos a la vez)
  _alLlamar(c) {
    var self = this;
    if (!c || c.state !== 'active' || self._vistas.has(c.id)) return;
    self._vistas.add(c.id); if (self._vistas.size > 20) self._vistas.delete(self._vistas.values().next().value);
    var nx = _nid(c.nx);
    setTimeout(function() { if (self._enLlamada(nx)) self._yaPuede(nx); }, c.dir === 'out' ? 300 : 4000);
    setTimeout(function() { self._miraWifi(nx, c.id); }, AVISO_MS);
    var ronda = setInterval(function() {
      if (![self.ble.calls, self.ble.calls2].some(function(x) { return x && x.call && x.call.id === c.id; })) { clearInterval(ronda); return; }
      if (!self.act && self._enLlamada(nx)) self.alMandar(nx);
      var wd = self._wd(); if (wd && wd.status && wd.status.wifiOn === false) self._miraWifi(nx, c.id); // pasó a Bluetooth más tarde
    }, RONDA_MS);
  }
  _yaPuede(nx) { if (this.act) return; [nx, _fk(nx, 'wd')].forEach(function(f) { delete this.failUntil[f]; }, this); this.alMandar(nx); }
  // Mi Wi-Fi o el suyo se encendió (wifi_tarjeta.js): en una llamada se sube solo; el mío se apagó a mitad: se dice. Android tarda un poco en tener listas sus radios
  wifiListo(on) {
    var self = this, b = self.ble, k = b.caminos, wd = self._wd();
    if (self._avisoWifi && wd && wd.status && wd.status.wifiOn !== false) self._avisoWifi.yaHayWifi();
    [b.calls, b.calls2].forEach(function(x) {
      var c = x && x.call, nx = c && _nid(c.nx); if (!c) return;
      if (!on) { setTimeout(function() { self._miraWifi(nx, c.id); }, AVISO_MS); return; }
      setTimeout(function() { Promise.resolve(k && k.alDia ? k.alDia() : null).then(function() { if (self._enLlamada(nx)) self._yaPuede(nx); }); }, 1500);
    });
  }
  // La llamada va por Bluetooth, mi Wi-Fi está apagado y encendiéndolo subiría: se dice en su pantalla, una vez por llamada
  _miraWifi(nx, id) {
    var self = this, b = self.ble, wd = self._wd(), k = b.caminos;
    var c = [b.calls, b.calls2].map(function(x) { return x && x.call; }).filter(function(y) { return y && y.id === id; })[0];
    if (!c || c.state !== 'active' || c.camino !== 'ble' || !wd || !wd.status || !self.on()) return;
    var ae = k && k.status && k.status.aware && k.status.aware.has && self.pares.has(nx);
    if (!ae && !(self.directoAqui() && self.directos.has(nx))) return;
    Promise.resolve(wd._refreshStatus()).then(function(st) {
      if (!st || st.wifiOn !== false || !self._enLlamada(nx)) return null;
      return import('./llamada_wifi.js').then(function(M) { self._avisoWifi = M; M.avisaWifi(id); });
    }).catch(function() {});
  }

  /** Acuerdo (llega por Bluetooth, k: 'ae') */
  handle(p, dev) {
    var self = this, a = self.act, id = String(p.id || '').slice(0, 64), nx = self.aw._nexoOf(dev);
    if (!self.on() || !id || !nx || _nid(p.from) !== nx || self.aw._notDirect(dev)) return true;
    if (p.type === 'yq') { self._ofrecen(id, nx, dev, p.m === 'wd' ? 'wd' : 'aw'); return true; }
    if (!a || a.id !== id || a.nx !== nx) return true;
    if (p.type === 'yx') { self.cierra('lo cerró el otro', true); return true; } // i18n-ok: registro
    if (a.dir === 'in') return true;
    a.oido = true;
    if (p.type === 'yn') self._falla(a, 'el otro no puede ahora', p.code === 'CN_BUSY' ? 'CN_BUSY' : 'CNP_OTHER'); // i18n-ok: registro
    else if (p.type === 'ya' && !a.creds) { a.creds = true; a.f.acuerdo = Date.now() - a.t0; self._entra(a, p.c); }
    return true;
  }
  _entra(a, c) {
    var self = this, pk = self._clave(a.dev, a.nx);
    if (!pk) { self._falla(a, 'sin su clave', 'CN_NO_KEY'); return; } // i18n-ok: registro
    e2eOpenControl('ya', a.nx, _nid(self.ble.localNexoId), c, { fromPub: pk, id: a.id, c1: e2ePeerC1(a.nx) }).then(function(r) {
      if (self.act !== a) return null;
      if (r.obj.ms >= 0) a.f['montar el otro'] = Math.round(Number(r.obj.ms)); // i18n-ok: texto del diagnóstico
      self._dejaLan(a);
      return _plugin().caminoSend(a.m === 'wd' ? { k: 'wd', enlace: 1, transferId: a.id, nx: a.nx, ssid: r.obj.ssid, pass: r.obj.pass, port: r.obj.port }
        : { k: 'aw', enlace: 1, transferId: a.id, nx: a.nx, svc: r.obj.svc, pass: r.obj.pass });
    }).then(function(x) { var n = (x && x.fases) || {}; Object.keys(n).forEach(function(k) { if (typeof n[k] === 'number') a.f[k] = n[k]; }); }).catch(function(e) { self._falla(a, e && e.message, (e && e.code) || 'CN_OTHER'); });
  }
  _ofrecen(id, nx, dev, m, desde) {
    // Wi-Fi Direct, solo para una llamada con él: sin ella no se enciende la radio (su aviso puede llegar un poco después que esto)
    if (m === 'wd' && !this._llamando(nx)) {
      var yo = this, t0 = desde || Date.now();
      if (Date.now() - t0 > OFERTA_MS) { this._pideWd = 0; this._ctl(dev, { type: 'yn', id: id, code: 'CN_BUSY' }).catch(function() {}); return; }
      if (!desde) { if (this._pideWd > Date.now()) return; this._pideWd = t0 + OFERTA_MS; } // uno a la vez
      setTimeout(function() { yo._ofrecen(id, nx, dev, m, t0); }, 250);
      return;
    }
    if (m === 'wd') this._pideWd = 0;
    var self = this, aw = self.aw, me = _nid(self.ble.localNexoId), l = self._lan(nx), mio = self.act, pl = _plugin();
    var no = function(code) { self._ctl(dev, { type: 'yn', id: id, code: code }).catch(function() {}); };
    // Las credenciales abren una red de este teléfono: solo para un contacto con su clave guardada, y cifradas para él
    var key = self._clave(dev, nx);
    if (!key || !(typeof self.ble._contactKey === 'function' && self.ble._contactKey(nx)) || !(m === 'wd' ? self.directoAqui() : aw.ok) || !pl || typeof pl.caminoHost !== 'function') { no('CNP_OTHER'); return; }
    if ((l && l.up && !self._lanSobra(nx)) || aw.turno || aw.incoming.size) { no('CN_BUSY'); return; }
    if (m === 'wd' && !self._directoOk()) { no(aw._wifiOff(nx) || !self._wd().status.granted ? 'CNP_OTHER' : 'CN_BUSY'); return; }
    if (mio) {
      // Los dos lo pidieron a la vez: sigue el del NEXO ID menor
      if (mio.nx !== nx || mio.dir !== 'out' || me < nx) { no('CN_BUSY'); return; }
      self._suelta(mio); self._nativo(mio);
    }
    var a = self._toma({ id: id, nx: nx, m: m, dir: 'in', dev: dev });
    self._ctl(dev, { type: 'yk', id: id }).catch(function() {});
    pl.caminoHost({ k: m, enlace: 1, transferId: id, nx: nx }).then(function(cr) {
      if (self.act !== a) { self._nativo(a); return null; }
      return e2eSealControl('ya', me, nx, key, m === 'wd' ? { ssid: cr.ssid, pass: cr.pass, port: cr.port, ms: cr.ms } : { svc: cr.svc, pass: cr.pass, ms: cr.ms }, { id: id }).then(function(c) { return self._ctl(dev, { type: 'ya', id: id, c: c }); }).then(function() { if (self.act === a) self._dejaLan(a); });
    }).catch(function(e) { self._falla(a, e && e.message, (e && e.code) || 'CN_OTHER'); });
  }
}
