/**
 * video_bt.js — videollamada por Bluetooth con video chico de verdad (dueño 27-12: «o es video o no es video»). Se apaga con VIDEO_BT en voz_bt.js.
 * La voz y el video viajan en la MISMA escritura, en binario: el video no añade escrituras, solo llena el hueco que deja la voz, que va siempre delante.
 * Si el enlace no da, primero se juntan más tramas de voz por escritura (2, 4 o 6: el micrófono las da de dos en dos; menos hueco para el video), luego la imagen llena menos de cada
 * escritura (cupo: por la radio una escritura llena tarda más, y la voz va dentro o detrás) y con eso baja el tamaño de la imagen; con
 * menos de MIN_FPS imágenes por segundo se apaga el video y se dice, y vuelve solo cuando hay sitio. Nunca fotos sueltas.
 * Cada escritura es un paquete 'm' de la llamada: se cifra y se sella igual que la voz (calls.js _sendPacket). Formato de lo de dentro: voz_bt.js mezclaArma.
 * Medidas del banco: nexo-private docs/LLAMADA_SOLO_BLUETOOTH_27-12.md.
 */
import { leeVoz, armaVoz, mezclaArma, SUELTA_MS, ESPERA_MAX_MS } from './voz_bt.js';

export var NIVELES = [{ lado: 160, fps: 12, kbps: 44 }, { lado: 128, fps: 10, kbps: 20 }, { lado: 96, fps: 8, kbps: 9 }];
export var MIN_FPS = 5, MIRA_MS = 1000, FLOJO_MS = 4000, VUELVE_MS = 4000, SUBE_MS = 5000;
var NMIN = 2, NMAX = 6, APRIETA_MS = 60, MUCHO_MS = 150, CALMA_MS = 4000, CALMA_MAX_MS = 12000, CUPO_MIN = 0.125, CUPO_INI = 0.25, CUPO_PASO = 0.7, CEDE_MS = 300, CRECE_MS = 1000, ARRANCA_MS = 3000, CRECE_MAX_MS = 8000, DURA_MS = 12000, VUELVE_MAX_MS = 120000, TROZO = 6, KBPS_MAX = 80, USO = 0.75, INI = 1;

/** o: { cap(): bytes que caben por escritura (0 = no se puede), envia(bytes): Promise de { atraso }, camara(): <video> con mi cámara o null, cambia(apagado) } */
export function crearVideoBt(o) {
  var n = NMIN, pend = [], ini = 0, fin = -1, fmt = 0, salioAt = 0, noAntes = 0, cola = [], vN = 0, me;
  var malAt = 0, bajoAt = 0, calma = CALMA_MS, subioAt = 0, cupo = CUPO_INI, prueba = true, cupoAt = 0, calmaC = CRECE_MS;               // cuántas tramas por escritura y qué parte de ella puede llenar la imagen
  var libre = 0, kb = 0, miraAt = 0, salidas = [], nivel = INI, cabeDe = 0, noCabeDe = 0, apagado = false, sitioDe = 0, espera = VUELVE_MS, volvioAt = 0, habia = false, salieron = 0; // tamaño de la imagen
  var enc = null, cv = null, cx = null, tic = 0, cuadroAt = 0, pideK = true, cfg = '', t0 = 0, vivo = false;

  function _suelta(now) { // la cola está larga: se espera, y fuera la voz vieja que pase de NMAX tramas (sin espera no se tira ninguna)
    if (now >= noAntes) return false;
    var de = pend.length - NMAX; if (de > 0) { pend = pend.slice(de); ini += de; me.soltadas += de; }
    return true;
  }
  function _emite(now) {
    var cap = o.cap(); if (!cap) return null;
    var voz = pend.length ? armaVoz(fmt, ini, pend) : new Uint8Array(0), sitio = Math.min(cap - 3 - voz.length, cap * cupo), trozos = [];
    ini += pend.length; pend = []; libre += Math.max(0, (apagado ? cap - 3 - voz.length : sitio) - TROZO);
    while (cola.length && sitio > TROZO + 20) {
      var x = cola[0], k = Math.min(sitio - TROZO, x.b.length - x.o);
      trozos.push({ n: x.n, o: x.o, total: x.b.length, b: x.b.subarray(x.o, x.o + k) }); x.o += k; sitio -= TROZO + 2 + k;
      if (x.o >= x.b.length) { cola.shift(); salidas.push(now); me.mandadas++; }
    }
    if (!voz.length && !trozos.length) return null;
    salioAt = now;
    return mezclaArma(voz, trozos);
  }
  function _sale(now) { var b = _emite(now); if (b) { me.escrituras++; Promise.resolve(o.envia(b)).then(function(r) { if (r) me.atraso(r.atraso, Date.now()); }, function() {}); } return b; }

  me = {
    soltadas: 0, mandadas: 0, escrituras: 0, saltadas: 0,
    apagado: function() { return apagado; },
    tramas: function() { return n; },
    lado: function() { return NIVELES[nivel].lado; },
    texto: function() { return ', video por Bluetooth: ' + (apagado ? 'apagado (no cabe)' : NIVELES[nivel].lado + ' px') + ', ' + me.mandadas + ' imágenes en ' + me.escrituras + ' escrituras, sitio ' + Math.round(kb) + ' kb/s, ' + n + ' tramas de voz por escritura, imagen hasta el ' + Math.round(cupo * 100) + ' %' + (me.soltadas ? ', voz vieja soltada ' + me.soltadas : ''); }, // i18n-ok: registro
    /** Lo que dijo el nativo: ms que lleva esperando lo primero de la cola. */
    atraso: function(ms, now) {
      if (typeof ms !== 'number' || !(ms >= 0)) return;
      if (ms >= APRIETA_MS) {
        prueba = false;
        if (now - subioAt >= (ms >= MUCHO_MS ? 150 : 400)) {
          if (bajoAt && now - bajoAt < 3000) calma = Math.min(CALMA_MAX_MS, calma * 2); // se acababa de aflojar y no cabía: la próxima, más tarde
          if (cupoAt && now - cupoAt < 3000) calmaC = Math.min(CRECE_MAX_MS, calmaC * 2);
          // Primero 4 tramas por escritura (aún cabe imagen); luego cede la imagen, hasta la cuarta parte; al final, 6. Con la cola ya larga, todo a la vez
          if (ms >= MUCHO_MS) { cupo = ms >= CEDE_MS ? 0 : n === NMAX ? Math.max(CUPO_MIN, cupo * CUPO_PASO) : Math.min(cupo, CUPO_INI); n = NMAX; }
          else if (n < 4) n += 2; else if (cupo > CUPO_INI * 1.1) cupo *= CUPO_PASO; else if (n < NMAX) n = NMAX; else cupo = Math.max(CUPO_MIN, cupo * CUPO_PASO);
          subioAt = now;
        }
        malAt = now;
      } else if (cupo < 1 && !apagado) { // al empezar, de poco a más y deprisa: un enlace justo no arranca con la cola llena
        if (now - Math.max(malAt, cupoAt) >= (prueba ? 400 : calmaC)) { cupo = Math.min(1, Math.max(CUPO_MIN, cupo / CUPO_PASO)); cupoAt = now; }
      } else if (n > NMIN) { if (now - Math.max(malAt, bajoAt) >= (apagado ? 2000 : calma)) { n -= 2; bajoAt = now; } } else if (now - malAt > CALMA_MAX_MS) { calma = CALMA_MS; calmaC = CRECE_MS; }
      if (ms >= SUELTA_MS) noAntes = Math.max(noAntes, now + Math.min(ESPERA_MAX_MS, ms - MUCHO_MS));
    },
    /** Un paquete de voz del micrófono. true = va por aquí; false = no es de los que se juntan (que salga como siempre). */
    voz: function(b, now) {
      if (b && b[0] !== fmt && b[1]) { fmt = b[0]; fin = -1; pend = []; }
      var p = leeVoz(b, Math.max(0, fin)); if (!p) return false;
      var f = p.ini + p.tramas.length, cont = fin >= 0 && f > fin && p.ini <= fin;
      if (!cont) pend = [];
      if (!pend.length) ini = cont ? fin : p.ini;
      pend = pend.concat(p.tramas.slice(cont ? fin - p.ini : 0)); fin = f; // las repetidas, fuera: el Bluetooth ya reenvía lo que se pierde
      if (!_suelta(now) && pend.length >= n) _sale(now);
      return true;
    },
    /** En silencio no llega voz del micrófono: el video sigue al mismo paso. */
    toca: function(now) { if (now >= noAntes && now - salioAt >= n * 20 + 25 && (cola.length || pend.length)) _sale(now); },
    /** Una imagen ya comprimida. */
    imagen: function(b) { cola.push({ n: vN = (vN + 1) & 65535, b: b, o: 0 }); },
    completa: function() { pideK = true; },
    /** ¿Cabe otra imagen ya? */
    hueco: function() { return cola.reduce(function(s, x) { return s + x.b.length - x.o; }, 0) <= o.cap(); },
    /** Cada segundo: cuánto sitio deja la voz, y con eso el tamaño, o apagarlo. con = mi cámara da imagen */
    mira: function(now, con) {
      if (!miraAt) { miraAt = now; libre = 0; return; }
      var dt = now - miraAt; if (dt < MIRA_MS) return;
      var k = libre * 8 / dt; kb = kb && !apagado ? kb * 0.6 + k * 0.4 : k; libre = 0; miraAt = now;
      if (con && !habia) { salidas = []; t0 = now + ARRANCA_MS; noCabeDe = 0; } habia = con; // la primera es completa (varias escrituras) y el sitio empieza en poco: la cámara acaba de volver: sus imágenes se cuentan desde ahora
      if (me.escrituras === salieron && now - malAt > CRECE_MS) { cupo = Math.max(cupo, CUPO_MIN); if (apagado) kb = Math.max(kb, NIVELES[NIVELES.length - 1].kbps * 1.3 / USO); } salieron = me.escrituras; // nada que mandar (sin micrófono): nadie dice cómo va el enlace; que se pueda volver a probar
      while (salidas.length && now - salidas[0] > FLOJO_MS) salidas.shift();
      var u = kb * USO, antes = apagado, ult = NIVELES.length - 1;
      if (apagado) {
        if (u >= NIVELES[ult].kbps && n < NMAX) sitioDe = sitioDe || now; else sitioDe = 0;
        if (sitioDe && now - sitioDe >= (n === NMIN ? VUELVE_MS : espera)) { apagado = false; volvioAt = now; kb = NIVELES[ult].kbps / USO; cupo = CUPO_INI; prueba = true; nivel = ult; pideK = true; sitioDe = noCabeDe = cabeDe = 0; salidas = []; t0 = now + ARRANCA_MS; }
      } else {
        if (u < NIVELES[nivel].kbps * 0.85) noCabeDe = noCabeDe || now; else noCabeDe = 0;
        if (nivel > 0 && u >= NIVELES[nivel - 1].kbps * 1.1) cabeDe = cabeDe || now; else cabeDe = 0;
        if (noCabeDe && now - noCabeDe >= 1500 && nivel < ult) { nivel++; noCabeDe = 0; } else if (cabeDe && now - cabeDe >= SUBE_MS) { nivel--; cabeDe = 0; }
        t0 = t0 || now;
        var poco = con && now - t0 >= FLOJO_MS && salidas.length * 1000 / FLOJO_MS < MIN_FPS;
        if (poco && nivel < ult) { nivel++; salidas = []; t0 = now; } else if (poco || (nivel === ult && now >= t0 && noCabeDe && now - noCabeDe >= FLOJO_MS)) { apagado = true; cola = []; espera = volvioAt && now - volvioAt < DURA_MS ? Math.min(VUELVE_MAX_MS, espera * 2) : VUELVE_MS; } // volvió y no cupo: la próxima, más tarde (no encender y apagar a cada rato)
      }
      if (apagado !== antes) { console.log('[CALL] Video por Bluetooth: ' + (apagado ? 'no cabe, solo voz' : 'vuelve a caber')); if (o.cambia) o.cambia(apagado); } // i18n-ok: registro
    },
    kbps: function() { return Math.max(8, Math.min(KBPS_MAX, Math.round(kb * USO) || NIVELES[nivel].kbps)); },
    activo: function() { return vivo; },
    /** Empieza (o sigue) por Bluetooth: cámara, codificador y reloj. */
    anda: function() { if (vivo) return; vivo = true; cupo = CUPO_INI; prueba = true; miraAt = 0; t0 = 0; habia = false; salidas = []; pideK = true; tic = setInterval(_reloj, 20); },
    /** La llamada ya va por otro camino, o terminó. Devuelve la voz que esperaba, para que salga por el nuevo. */
    para: function(fin) { // fin: se colgó
      if (!vivo && !pend.length) return null;
      if (apagado && !fin) { apagado = false; sitioDe = 0; nivel = NIVELES.length - 1; kb = 0; if (o.cambia) o.cambia(false); } // por el otro camino, la imagen de siempre
      vivo = false; clearInterval(tic); cola = []; cfg = '';
      try { if (enc && enc.state !== 'closed') enc.close(); } catch (e) {} enc = null;
      var r = pend.length ? armaVoz(fmt, ini, pend) : null; pend = []; fin = -1; return r;
    }
  };

  function _reloj() {
    var now = Date.now(), v = o.camara(); me.toca(now);
    me.mira(now, !!v);
    if (!v || apagado || now - cuadroAt < 1000 / NIVELES[nivel].fps - 10) return;
    cuadroAt = now;
    if (!me.hueco() || (enc && enc.encodeQueueSize > 0)) { me.saltadas++; return; }
    try { _comprime(v, now); } catch (e) { cfg = ''; }
  }
  function _comprime(v, now) {
    var k = Math.min(1, NIVELES[nivel].lado / Math.max(v.videoWidth, v.videoHeight)), w = Math.max(2, Math.round(v.videoWidth * k / 2) * 2), h = Math.max(2, Math.round(v.videoHeight * k / 2) * 2), kbn = Math.round(me.kbps() / 8) * 8 || 8, q = w + 'x' + h + '@' + kbn;
    if (!cv) { cv = document.createElement('canvas'); cx = cv.getContext('2d'); }
    if (!enc || enc.state === 'closed') { cfg = ''; enc = new window.VideoEncoder({ output: _listo, error: function(e) { console.warn('[CALL] Video por Bluetooth (codificar): ' + (e && e.message)); cfg = ''; enc = null; } }); } // i18n-ok: registro
    if (q !== cfg) { if (cfg.split('@')[0] !== q.split('@')[0]) pideK = true; cfg = q; cv.width = w; cv.height = h; enc.configure({ codec: 'vp8', width: w, height: h, bitrate: kbn * 1000, framerate: NIVELES[nivel].fps, latencyMode: 'realtime', bitrateMode: 'constant' }); }
    cx.drawImage(v, 0, 0, w, h);
    var f = new window.VideoFrame(cv, { timestamp: now * 1000 }); enc.encode(f, { keyFrame: pideK }); f.close(); pideK = false;
  }
  function _listo(c) { if (!vivo || apagado || c.byteLength > 32000) return; var b = new Uint8Array(1 + c.byteLength); b[0] = c.type === 'key' ? 1 : 0; c.copyTo(b.subarray(1)); me.imagen(b); }
  return me;
}

/** Quien recibe: junta los trozos en orden. pinta(imagen: [1 = completa, …VP8]) → false si no se pintó; falta() = pedir una completa */
export function juntaVideoBt(pinta, falta) {
  var x = null, ult = -1, roto = true;
  return function(trozos) {
    trozos.forEach(function(p) {
      if (p.o === 0) x = { n: p.n, got: 0, b: new Uint8Array(p.total) };
      if (!x || x.n !== p.n || x.got !== p.o || p.total !== x.b.length || p.o + p.b.length > p.total) { x = null; roto = true; falta(); return; }
      x.b.set(p.b, p.o); x.got += p.b.length;
      if (x.got < p.total) return;
      var b = x.b, key = b[0] === 1; if (ult >= 0 && x.n !== ((ult + 1) & 65535)) roto = true; ult = x.n; x = null;
      if (key) roto = false;
      if (roto) falta(); else if (pinta(b) === false) roto = true; // no se pintó (en espera): la siguiente se apoyaría en ella · sin la anterior, lo que se apoya en ella no vale
    });
  };
}
