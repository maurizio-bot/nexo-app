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

export var NIVELES = [{ lado: 144, fps: 12, kbps: 44 }, { lado: 112, fps: 10, kbps: 20 }, { lado: 80, fps: 8, kbps: 9 }]; // cuadradas: se ven en un círculo, lo de fuera no se manda (los mismos puntos que 160, 128 y 96 a lo largo)
export var MIN_FPS = 5, MIRA_MS = 1000, FLOJO_MS = 4000, VUELVE_MS = 4000, SUBE_MS = 5000;
var NMIN = 2, NMAX = 6, APRIETA_MS = 60, MUCHO_MS = 150, CALMA_MS = 4000, CALMA_MAX_MS = 12000, CUPO_MIN = 0.125, CUPO_INI = 0.25, CUPO_PASO = 0.7, CEDE_MS = 300, CRECE_MS = 1000, ARRANCA_MS = 3000, CRECE_MAX_MS = 8000, DURA_MS = 12000, VUELVE_MAX_MS = 120000, TROZO = 6, KBPS_MAX = 80, USO = 0.75, INI = 1;

/** o: { cap(): bytes que caben por escritura (0 = no se puede), envia(bytes): Promise de { atraso }, camara(): <video> con mi cámara o null, cambia(apagado) } */
export function crearVideoBt(o) {
  var n = NMIN, pend = [], ini = 0, fin = -1, fmt = 0, salioAt = 0, noAntes = 0, cola = [], vN = 0, me;
  var malAt = 0, bajoAt = 0, calma = CALMA_MS, subioAt = 0, cupo = CUPO_INI, prueba = true, cupoAt = 0, calmaC = CRECE_MS;               // cuántas tramas por escritura y qué parte de ella puede llenar la imagen
  var libre = 0, kb = 0, miraAt = 0, salidas = [], nivel = INI, cabeDe = 0, noCabeDe = 0, apagado = false, sitioDe = 0, espera = VUELVE_MS, volvioAt = 0, habia = false, salieron = 0; // tamaño de la imagen
  var enc = null, cv = null, cx = null, tic = 0, cuadroAt = 0, pideK = true, cfg = '', t0 = 0, vivo = false, colgo = false;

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
    /** Ya va en lo más chico y tampoco cabe: si sigue así, se apaga. */
    justa: function() { return !apagado && nivel === NIVELES.length - 1 && !!noCabeDe && miraAt - noCabeDe >= MIRA_MS; },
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
        if (sitioDe && now - sitioDe >= espera) { apagado = false; volvioAt = now; kb = NIVELES[ult].kbps / USO; cupo = CUPO_INI; prueba = true; nivel = ult; pideK = true; sitioDe = noCabeDe = cabeDe = 0; salidas = []; t0 = now + ARRANCA_MS; }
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
    anda: function() { if (vivo || colgo) return; vivo = true; cupo = CUPO_INI; prueba = true; miraAt = 0; t0 = 0; habia = false; salidas = []; pideK = true; tic = setInterval(_reloj, 20); },
    /** La llamada ya va por otro camino, o terminó. Devuelve la voz que esperaba, para que salga por el nuevo. */
    para: function(fin) { // fin: se colgó
      if (fin) colgo = true; // F-279: al parar el micrófono sale la última trama y volvía a echarlo a andar, horas después de colgar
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
    var c = Math.min(v.videoWidth, v.videoHeight), w = Math.max(2, Math.floor(Math.min(NIVELES[nivel].lado, c) / 2) * 2), h = w, kbn = Math.round(me.kbps() / 8) * 8 || 8, q = w + 'x' + h + '@' + kbn;
    if (!cv) { cv = document.createElement('canvas'); cx = cv.getContext('2d'); }
    if (!enc || enc.state === 'closed') { cfg = ''; enc = new window.VideoEncoder({ output: _listo, error: function(e) { console.warn('[CALL] Video por Bluetooth (codificar): ' + (e && e.message)); cfg = ''; enc = null; } }); } // i18n-ok: registro
    if (q !== cfg) { if (cfg.split('@')[0] !== q.split('@')[0]) pideK = true; cfg = q; cv.width = w; cv.height = h; enc.configure({ codec: 'vp8', width: w, height: h, bitrate: kbn * 1000, framerate: NIVELES[nivel].fps, latencyMode: 'realtime', bitrateMode: 'constant' }); }
    cx.drawImage(v, (v.videoWidth - c) / 2, (v.videoHeight - c) / 2, c, c, 0, 0, w, h); // el centro, lo mismo que se ve en mi círculo
    var f = new window.VideoFrame(cv, { timestamp: now * 1000 }); enc.encode(f, { keyFrame: pideK }); f.close(); pideK = false;
  }
  function _listo(c) { if (!vivo || apagado || c.byteLength > 32000) return; var b = new Uint8Array(1 + c.byteLength); b[0] = (c.type === 'key' ? 1 : 0) | (me.justa() ? 2 : 0); c.copyTo(b.subarray(1)); me.imagen(b); }
  return me;
}

/** Quien recibe: junta los trozos en orden. pinta(imagen: [1 = completa, …VP8], justa: quien manda está por quitarla) → false si no se pintó; falta() = pedir una completa */
export function juntaVideoBt(pinta, falta) {
  var x = null, ult = -1, roto = true;
  return function(trozos) {
    trozos.forEach(function(p) {
      if (p.o === 0) x = { n: p.n, got: 0, b: new Uint8Array(p.total) };
      if (!x || x.n !== p.n || x.got !== p.o || p.total !== x.b.length || p.o + p.b.length > p.total) { x = null; roto = true; falta(); return; }
      x.b.set(p.b, p.o); x.got += p.b.length;
      if (x.got < p.total) return;
      var b = x.b, key = (b[0] & 1) === 1, justa = (b[0] & 2) === 2; b[0] &= 1; if (ult >= 0 && x.n !== ((ult + 1) & 65535)) roto = true; ult = x.n; x = null;
      if (key) roto = false;
      if (roto) falta(); else if (pinta(b, justa) === false) roto = true; // no se pintó (en espera): la siguiente se apoyaría en ella · sin la anterior, lo que se apoya en ella no vale
    });
  };
}

// F-241 (dueño 28-12): dos círculos, arriba el otro y abajo yo; un marco esfumado, pegado al borde de toda la pantalla, dice cómo va la conexión con la que me
// llega su imagen: azul muy buena, amarillo no es la mejor, rojo antes de que se quite. Sale de lo que llega (tamaño y ritmo de las imágenes, y el aviso de quien manda), no
// del camino. Los colores son los del símbolo del camino en el chat (nexo_theme.css).
export var AROS = { azul: '0,80,255', amarillo: '255,200,97', rojo: '239,68,68' };
export function mideAro() {
  var ll = [], chicaAt = 0, justaAt = 0, col = '', candidato = '', desde = 0, t0 = 0, vuelve = false;
  return {
    llega: function(now, l, justa) { if (!t0 || now - ll[ll.length - 1] > 3000) { vuelve = !!t0; t0 = now; ll = []; candidato = ''; col = vuelve ? 'rojo' : ''; } ll.push(now); if (ll.length > 60) ll.shift(); if (l && l <= NIVELES[NIVELES.length - 1].lado) chicaAt = now; if (justa) justaAt = now; }, // las dos medidas de arriba son lo bueno del Bluetooth; en lo más chico, amarillo
    color: function(now) {
      if (!ll.length) return '';
      var u = ll.filter(function(t) { return now - t <= 2000; }).length / 2, calla = now - ll[ll.length - 1], arranca = now - t0 < 2500;
      var c = (justaAt && now - justaAt < 1500) || calla > 900 || (!arranca && u < MIN_FPS) ? 'rojo' : now - chicaAt > 1500 && (arranca || u >= 8) ? 'azul' : 'amarillo';
      if (arranca && c === 'rojo' && !vuelve) c = 'amarillo'; // tras un corte se vuelve en rojo hasta que la imagen se sostiene: una suelta que quedaba en la cola no es «muy buena»
      if (!col || c === col) { col = c; candidato = ''; return col; }
      if (c !== candidato) { candidato = c; desde = now; }
      if (now - desde >= (c === 'rojo' ? 300 : 1500)) { col = c; candidato = ''; } // a peor se dice ya; a mejor, cuando se sostiene
      return col;
    }
  };
}
/** Los dos círculos (clase nc-bt de la pantalla de llamada) y el marco de la pantalla (color '' = fuera). */
export function pintaAro(el, video, color) {
  if (!document.getElementById('nexo-btaro-style')) {
    var st = document.createElement('style'), P = '#nexo-call-screen.nc-bt:not(.nc-appmini):not(.nc-pipwin):not(.nc-minimized)', Q = 'html:not(.nx-pip) ' + P; st.id = 'nexo-btaro-style';
    st.textContent = '@media (min-width:301px){' + Q + '{--d:min(58vw,27vh,260px);--x1:50%;--x2:50%;--y1:28%;--y2:60%}' +
      'html.nc-split:not(.nx-pip) ' + P + '{--d:min(36vw,20vh);--x1:27%;--x2:73%;--y1:42%;--y2:42%}' +
      Q + ' .call-remote-video.nc-full,' + Q + ' .call-local-video.nc-pip{position:absolute;inset:auto;left:calc(var(--x1) - var(--d)/2)!important;top:calc(var(--y1) - var(--d)/2)!important;width:var(--d);height:var(--d);box-sizing:border-box;border:2px solid rgba(255,255,255,.35);border-radius:50%;object-fit:cover;transition:none}' +
      Q + ' .call-local-video.nc-pip{left:calc(var(--x2) - var(--d)/2)!important;top:calc(var(--y2) - var(--d)/2)!important}' +
      Q + ' .nc-btaro{display:block}}' +
      '@media (min-width:301px) and (orientation:landscape){' + Q + '{--d:min(36vw,50vh,260px);--x1:28%;--x2:72%;--y1:46%;--y2:46%}}' +
      '.nc-btaro{display:none;position:absolute;inset:0;z-index:2;pointer-events:none;--c:' + AROS.azul + '}' +
      '.nc-btaro::before{content:"";position:absolute;inset:0;box-shadow:inset 0 0 3px 1px rgb(var(--c)),inset 0 0 14px 2px rgba(var(--c),.75)}' +
      '.nc-btaro::after{content:"";position:absolute;inset:0;box-shadow:inset 0 0 38px 6px rgba(var(--c),.6);animation:nxBtMarco 3s ease-in-out infinite alternate}' + // respira: solo opacidad
      '@keyframes nxBtMarco{0%{opacity:.35}100%{opacity:1}}' +
      '@media (prefers-reduced-motion:reduce){.nc-btaro::after{animation:none}}';
    document.head.appendChild(st);
  }
  var a = el.querySelector('.nc-btaro');
  if (!color || !video || !video.classList.contains('nc-full') || !el.classList.contains('nc-bt') || el.classList.contains('nc-novideo')) { if (a) a.remove(); return; }
  if (!a) { a = document.createElement('div'); a.className = 'nc-btaro'; a.setAttribute('aria-hidden', 'true'); }
  if (a.parentNode !== el) el.appendChild(a);
  if (a.dataset.color !== color) { a.dataset.color = color; a.style.setProperty('--c', AROS[color]); }
}
