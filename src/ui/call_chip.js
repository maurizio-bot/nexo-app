/**
 * call_chip.js — F-210 (dueño 26-12): la videollamada con el CHIP de vídeo del teléfono (H.264) y la medida para decidir si se queda.
 * Se anuncia 'h264' en los códecs de la oferta y la respuesta (como 'opus2') solo si este teléfono comprime Y abre por chip; una versión anterior
 * no lo dice y nunca recibe H.264 (sigue VP8). Cada imagen dice su formato en su primer byte: 0/1 = VP8 (diferencia/completa), 2/3 = H.264.
 * Un fallo del chip en cualquiera de los dos (error, o ~2 s sin sacar imágenes) → VP8 para lo que queda de llamada, sin cortar.
 * MEDIDA: en llamadas directas se turnan los dos formatos cada TURNO_MS por el reloj de la llamada (los dos teléfonos a la vez, sin mensajes) y se
 * suma la corriente de la batería con cada uno. Para quitar los turnos y dejar el chip siempre: TURNO_MS = 0.
 * 26-12: medido en dos teléfonos, el chip ahorra 1,4-1,6 %: CHIP_ON = false (no se anuncia, todo VP8). Los mismos turnos comparan ahora la PANTALLA normal
 * con la de 60 Hz, solo con la videollamada a la vista (nativo callHz: PluginPantalla.kt). Es una medida, no el arreglo.
 */
export var CHIP_ON = false;
export function chipOn() { return CHIP_ON || window.NEXO_CHIP === true; } // NEXO_CHIP: solo las pruebas
export var TURNO_MS = 120000;
var CALLA_MS = 2000, CORTE_MS = 1000, DEC_ERR_MAX = 3, PREGUNTA_MS = 1500;
var LEE_MS = 10000, LEE_CARGANDO_MS = 60000, ASIENTA_MS = 8000;
var H264 = 'avc1.42E01E'; // baseline 3.0: hasta 720x480 a 30

/** Lo que se pide al codificador. annexb: cada imagen completa lleva dentro sus parámetros (el otro abre con ella sola). */
export function chipEnc(w, h, bitrate, fps) {
  return { codec: H264, avc: { format: 'annexb' }, width: w, height: h, bitrate: bitrate, framerate: fps, latencyMode: 'realtime', hardwareAcceleration: 'prefer-hardware' };
}
export function chipDec() { return { codec: H264, hardwareAcceleration: 'prefer-hardware', optimizeForLatency: true }; }

var _de = null, _pide = null, _ok = false, _dice = '';
/** ¿Comprime y abre por chip? Una sola vez por arranque; si el teléfono no contesta, no. (VP8 por chip: solo para el diagnóstico.) */
export function chipPregunta() {
  var E = window.VideoEncoder, D = window.VideoDecoder;
  if (_pide && _de === E) return _pide;
  _de = E; _ok = false; _dice = 'este teléfono no tiene WebCodecs de vídeo'; // i18n-ok: diagnóstico
  if (!chipOn() || typeof E !== 'function' || typeof D !== 'function') return (_pide = Promise.resolve(false));
  var una = function(C, cfg) { try { return Promise.resolve(C.isConfigSupported(cfg)).then(function(r) { return !!(r && r.supported); }).catch(function() { return false; }); } catch (e) { return Promise.resolve(false); } };
  var tope = null, reloj = new Promise(function(ok) { tope = setTimeout(function() { ok(null); }, PREGUNTA_MS); });
  var vp8 = { codec: 'vp8', hardwareAcceleration: 'prefer-hardware' };
  return (_pide = Promise.race([Promise.all([una(E, chipEnc(384, 512, 400000, 15)), una(D, chipDec()),
    una(E, Object.assign({ width: 360, height: 480, bitrate: 400000, framerate: 15, latencyMode: 'realtime' }, vp8)), una(D, vp8)]), reloj]).then(function(r) {
    clearTimeout(tope);
    var s = function(x) { return x ? 'sí' : 'no'; };
    _ok = !!(r && r[0] && r[1]);
    _dice = r ? 'H.264 por chip comprime ' + s(r[0]) + ' y abre ' + s(r[1]) + ', VP8 por chip comprime ' + s(r[2]) + ' y abre ' + s(r[3]) : 'el teléfono no contestó'; // i18n-ok: diagnóstico
    return _ok;
  }));
}

/** Medidas para el chip: los dos lados múltiplos de 16 (hay chips que fallan con otros), con la forma de la cámara y cerca de lim. null: no cabe. */
export function chipMedida(sw, sh, lim) {
  var largo = Math.max(sw, sh), r = Math.min(sw, sh) / largo, mejor = null;
  for (var L = 16 * Math.floor(Math.min(largo, lim * 1.1) / 16); L >= 16 && L >= lim * 0.85; L -= 16) {
    var c = Math.max(16, Math.round(L * r / 16) * 16), e = Math.abs(c / L - r) / r, d = Math.abs(L - lim);
    if (!mejor || e < mejor.e - 1e-6 || (Math.abs(e - mejor.e) <= 1e-6 && d < mejor.d)) mejor = { L: L, c: c, e: e, d: d };
  }
  return mejor && mejor.e < 0.05 ? (sw >= sh ? { w: mejor.L, h: mejor.c } : { w: mejor.c, h: mejor.L }) : null;
}

/** Corriente de la batería en mA (Android la da en µA; algunos Samsung en mA: menos de 20 mA en una videollamada no puede ser). */
export function aMa(x) { var a = Math.abs(Number(x)); return !a || a >= 2147483647 ? null : a < 20000 ? a : a / 1000; }
function _pl() { return (window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _lee() {
  var p = _pl();
  return p && typeof p.getPowerStatus === 'function' ? Promise.resolve(p.getPowerStatus({ corriente: true })) : Promise.resolve(null);
}
/** ¿La pantalla de la llamada se ve entera? (ni minimizada, ni en la ventanita, ni con la app detrás) */
function _aLaVista() {
  if (document.visibilityState !== 'visible') return false;
  var el = document.getElementById('nexo-call-screen'), tiene = function(x) { return el.classList.contains(x); };
  return !!el && el.isConnected && !document.documentElement.classList.contains('nx-pip') && !['nc-minimized', 'nc-gone', 'nc-appmini', 'nc-pipwin'].some(tiene);
}
function _n(x, d) { return x.toFixed(d).replace('.', ','); }

/**
 * Lo del chip en UNA llamada. o (null: grupo, sin chip): desde() → inicio de la llamada (0: aún no), directa() → ¿va por Wi-Fi o internet directo?,
 * aviso() → decirle al otro que siga en VP8.
 */
export function crearChip(o) {
  var par = false, fuera = '', rxMal = false, rxErr = 0, dir = false, dirAt = -Infinity, cerrado = false;
  var tx = { pend: 0, ult: 0 }, rx = { pend: 0, ult: 0 };
  var F = [{ img: 0, by: 0, t: [] }, { img: 0, by: 0, t: [] }], fallos = [], cond = {}; // [normal, chip]
  var leeAt = 0, leyendo = false, cargando = false, desdeFmt = 0, fmtMide = -1, ultima = 0, temp = null, tramoT = null;

  // Pantalla por turnos. on: 60 Hz pedidos · no: por qué el teléfono no la acepta · sorda: Hz reales aunque se pidió 60 · camAt: última imagen mía
  var hz = { on: false, no: '', sorda: 0, camAt: 0, reloj: null };
  function pide60(q) {
    if (q === hz.on) return;
    hz.on = q;
    try { Promise.resolve(_pl().callHz({ hz: q ? 60 : 0 })).then(function(r) { if (q && r && r.ok === false) { hz.no = r.por || 'sin motivo'; hz.on = false; } }).catch(function(e) { if (q) { hz.no = (e && e.message) || 'error'; hz.on = false; } }); } catch (e) { hz.no = 'error'; hz.on = false; } // i18n-ok: diagnóstico
  }
  function seVe(now) { return now - hz.camAt < 3000 && _aLaVista(); }
  function miraHz() {
    var now = Date.now(), t0 = o && !cerrado && !hz.no ? o.desde() : 0;
    pide60(!!t0 && seVe(now) && Math.floor((now - t0) / TURNO_MS) % 2 === 1);
  }
  function arrancaHz() {
    if (hz.reloj || !TURNO_MS) return;
    hz.reloj = setInterval(miraHz, 1000);
    document.addEventListener('visibilitychange', miraHz); window.addEventListener('nexo:callMin', miraHz);
  }
  function sueltaHz() {
    pide60(false);
    if (!hz.reloj) return;
    clearInterval(hz.reloj); hz.reloj = null;
    document.removeEventListener('visibilitychange', miraHz); window.removeEventListener('nexo:callMin', miraHz);
  }

  // Entra una imagen y no sale ninguna en CALLA_MS, con imágenes entrando seguidas (una pausa no cuenta)
  function entra(x, now) { if (!x.pend || now - x.ult > CORTE_MS) x.pend = now; x.ult = now; }
  function calla(x, now) { return !!x.pend && now - x.ult <= CORTE_MS && now - x.pend >= CALLA_MS; }
  function saca(por) {
    if (!fuera) { fuera = por; fallos.push(por); console.warn('[CALL] Vídeo por chip fuera (' + por + '): sigue el formato normal'); } // i18n-ok: registro
    tx.pend = 0;
  }
  function avisa() { try { if (o && o.aviso) o.aviso(); } catch (e) {} }
  function cierraTramo() { if (fmtMide >= 0 && tramoT != null && temp != null) F[fmtMide].t.push(temp - tramoT); tramoT = temp; }

  var chip = {
    par: function(co) { par = /(^|,)h264(,|$)/.test(String(co || '')); },
    /** ¿La imagen que se manda ahora va en H.264? */
    quiere: function(now) {
      if (!o || !par || !_ok || fuera) return false;
      if (calla(tx, now)) { chip.fallaTx('no saca imágenes'); return false; } // i18n-ok: registro
      var t0 = o.desde();
      if (!t0) return false;
      if (now - dirAt >= 1000) { dirAt = now; dir = !!o.directa(); }
      return dir && !(TURNO_MS && Math.floor((now - t0) / TURNO_MS) % 2);
    },
    fallaTx: function(por) { saca('al comprimir: ' + por); avisa(); },
    entraTx: function(now) { entra(tx, now); },
    saleTx: function(chipo, bytes) { if (chipo) tx.pend = 0; F[chipo ? 1 : 0].img++; F[chipo ? 1 : 0].by += bytes; },
    nuevoTx: function() { tx.pend = 0; },
    /** ¿Puedo abrir H.264? (aunque lo mío haya vuelto a VP8, lo suyo llega así hasta que se entera) */
    abre: function() { return _ok && !rxMal; },
    entraRx: function(now) { entra(rx, now); },
    saleRx: function() { rx.pend = 0; },
    /** El chip falló al abrir. true: ya no se usa más. */
    fallaRx: function(por, ya) {
      rx.pend = 0;
      if (!ya && ++rxErr < DEC_ERR_MAX) return false;
      rxMal = true; saca('al abrir: ' + por); avisa(); return true;
    },
    callaRx: function(now) { return calla(rx, now); },
    /** El otro no puede: normal los dos. */
    delOtro: function() { saca('lo dice el otro'); }, // i18n-ok: registro
    /** grupo: lo que sale va a todos los tramos: normal */
    suelta: function() { chip.cierra(); o = null; },

    /** Una lectura de la corriente cada LEE_MS como mucho. e: { chip, rx: -1 nada | 0 | 1, nivel, chico } */
    mide: function(now, e) {
      if (!o || !o.desde() || cerrado) return;
      var pant = !chipOn(), f = e.chip ? 1 : 0; // pant: se compara la pantalla (1 = 60 Hz), no el formato
      if (pant) {
        var pl = _pl(); if (!pl || typeof pl.callHz !== 'function') return;
        hz.camAt = now; arrancaHz();
        f = hz.no || !_aLaVista() ? -1 : hz.on ? 1 : 0;
      }
      if (f !== fmtMide) { cierraTramo(); fmtMide = f; desdeFmt = now; ultima = now; }
      if (pant ? f < 0 : !par || !_ok || fuera || !dir) return;
      if (!TURNO_MS || leyendo || now - leeAt < (cargando ? LEE_CARGANDO_MS : LEE_MS)) return; // sin los dos formatos no hay nada que comparar: no se lee
      leeAt = now; leyendo = true;
      Promise.resolve().then(_lee).then(function(s) {
        leyendo = false;
        if (!s || cerrado || f !== fmtMide) return;
        cargando = !!s.charging;
        if (typeof s.temp === 'number') { temp = s.temp; if (tramoT == null) tramoT = temp; }
        var ma = cargando ? null : aMa(s.ua), dt = Math.min(now - ultima, 1.5 * LEE_MS); ultima = now;
        // Fuera: recién cambiado, o los dos sentidos con formato distinto
        if (ma == null || now - desdeFmt < ASIENTA_MS || (!pant && e.rx >= 0 && e.rx !== f)) return;
        if (pant && f && s.hz > 61) { hz.sorda = Math.round(s.hz); return; } // pedida y no hizo caso: no son 60 Hz
        if (pant && !f && s.hz) hz.normal = Math.round(s.hz);
        // Solo se comparan tramos iguales: mismo nivel de calor, tamaño y con o sin imagen del otro
        var k = (e.nivel ? 'calidad rebajada ' + e.nivel : 'calidad entera') + (e.chico ? ', en miniatura' : '') + (e.rx < 0 ? ', sin imagen del otro' : ''); // i18n-ok: diagnóstico
        var c = cond[k] || (cond[k] = [{ ms: 0, q: 0 }, { ms: 0, q: 0 }]);
        c[f].ms += dt; c[f].q += ma * dt;
      }).catch(function() { leyendo = false; });
    },

    /** La línea del final (una). */
    texto: function() {
      var mej = '', m = -1, tot = 0;
      Object.keys(cond).forEach(function(k) { var c = cond[k], v = Math.min(c[0].ms, c[1].ms) * 1e4 + c[0].ms + c[1].ms; if (v > m) { m = v; mej = k; } });
      var c = cond[mej] || [{ ms: 0, q: 0 }, { ms: 0, q: 0 }], gm = function(x) { return x.ms ? x.q / x.ms : 0; };
      var uno = function(x) { return x.ms ? Math.round(gm(x)) + ' mAh/h en ' + _n(x.ms / 60000, 1) + ' min' : 'sin medir'; };
      var tt = function(x) { if (!x.t.length) return '—'; var s = x.t.reduce(function(a, b) { return a + b; }, 0) / x.t.length; return (s > 0 ? '+' : '') + _n(s, 1); };
      if (!chipOn()) return 'Pantalla por turnos: 60 Hz ' + uno(c[1]) + ' · normal ' + uno(c[0]) + // i18n-ok: diagnóstico
        (c[0].ms && c[1].ms ? ' (a 60 Hz gasta ' + _n(Math.abs(gm(c[1]) / gm(c[0]) - 1) * 100, 1) + ' % ' + (gm(c[1]) < gm(c[0]) ? 'menos' : 'más') + '; ' + mej + ')' : '') +
        (hz.normal ? ' · normal = ' + hz.normal + ' Hz' : '') + (hz.no ? ' · el teléfono no la acepta: ' + hz.no : '') + (hz.sorda ? ' · pedida, siguió a ' + hz.sorda + ' Hz' : ''); // i18n-ok: diagnóstico
      F.forEach(function(x) { tot += x.img; });
      return 'Vídeo por formato: chip ' + uno(c[1]) + ' · normal ' + uno(c[0]) + // i18n-ok: diagnóstico
        (c[0].ms && c[1].ms ? ' (el chip gasta ' + _n(Math.abs(gm(c[1]) / gm(c[0]) - 1) * 100, 1) + ' % ' + (gm(c[1]) < gm(c[0]) ? 'menos' : 'más') + '; ' + mej + ')' : '') +
        (F[0].t.length || F[1].t.length ? ' · temperatura por tramo: chip ' + tt(F[1]) + ' °C, normal ' + tt(F[0]) + ' °C' : '') +
        (tot ? ' · imágenes ' + F[1].img + ' y ' + F[0].img + ' · KB ' + Math.round(F[1].by / 1024) + ' y ' + Math.round(F[0].by / 1024) : '') +
        ' · fallos: ' + (fallos.length ? fallos.join('; ') : 'ninguno') + (rxErr && !rxMal ? ' (al abrir, sueltos ' + rxErr + ')' : '') +
        ' · ' + (_dice || 'sin preguntar') + (par ? '' : ' · el otro no lo admite'); // i18n-ok: diagnóstico
    },
    cierra: function() {
      if (cerrado || !o) return;
      cierraTramo(); cerrado = true; var turnos = chipOn() || !!hz.reloj; sueltaHz();
      if (turnos && o.desde() && (F[0].img || F[1].img)) console.log('[CALL] ' + chip.texto()); // i18n-ok: registro
    }
  };
  return chip;
}
