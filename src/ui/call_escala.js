/**
 * call_escala.js — F-256 (dueño 28-12: videollamada fluida y de buena calidad sin gastar de más, también en teléfonos baratos). En una videollamada
 * de dos por conexión directa (mismo Wi-Fi, Aware, Wi-Fi Direct o internet directo) el tamaño y las imágenes por segundo los decide lo que ESTE
 * teléfono tarda de verdad en comprimir y lo que el OTRO tarda en abrir y pintar, no la gama. Si no alcanza baja el tamaño antes que la fluidez.
 * Techo: lado largo 640 y 24 por segundo (de ahí para arriba en un teléfono ya no se nota). Por relés, Tor, en grupo, con la pantalla compartida o
 * por Bluetooth, o con el chip de vídeo encendido (sus turnos comparan a igual tamaño), no manda esto: lo de siempre (call_video_q.js, video_bt.js).
 * Lógica pura, sin DOM: el reloj entra por fuera.
 */
// cuesta: lo que tarda cada imagen frente a la de 480 (medido, banco del 28-12; la de 640 se reparte entre más núcleos)
export var ESCALA = [
  { lado: 640, fps: 24, kbps: 800000, cuesta: 1.45 },
  { lado: 480, fps: 24, kbps: 660000, cuesta: 1 },
  { lado: 360, fps: 24, kbps: 370000, cuesta: 0.55 },
  { lado: 240, fps: 24, kbps: 170000, cuesta: 0.3 },
  { lado: 240, fps: 12, kbps: 100000, cuesta: 0.3 }
];
export var ESC_EMPIEZA = 2;                      // gasta más o menos lo que la de antes (480 a 15): sube si sobra, baja si falta
var ULT = ESCALA.length - 1;
var LLENO = 0.7, SOBRA = 0.45;                   // parte del tiempo entre imágenes que se va en trabajarlas: por encima baja; si al subir quedaría por debajo, sube
var MAL_MS = 2000, PRIMERA_MS = 5000, OTRA_MS = 30000, OTRA_MAX_MS = 240000, FALLO_MS = 60000, RED_MS = 6000, JUSTA_MS = 12000, RED_VUELVE_MS = 10000, RED_FALLO_MS = 15000, VENTANA_MS = 3000, MIN_MEDIDAS = 10, PRUEBA_MS = 60000, HUECO_MS = 1000;
export var BATERIA_BAJA = 20;

var TIBIO = [37, 39, 42], ENFRIA = 1.5;         // °C de la batería: de cada uno para arriba, un escalón menos; vuelve cuando baja 1,5 más (sin ir y venir)
/** Dueño 28-12 («que no caliente de más el teléfono ni drene la batería»): se afloja por la temperatura, antes de que Android avise. antes: lo que había. */
export function pisoTemp(temp, antes) {
  if (typeof temp !== 'number') return 0;
  var p = 0; TIBIO.forEach(function(g, i) { if (temp >= g - (antes > i ? ENFRIA : 0)) p = i + 1; });
  return p;
}
/** Hasta dónde deja subir el teléfono: calor (Android ThermalStatus) y batería. */
export function pisoEnergia(s) {
  if (!s) return 0;
  var t = typeof s.thermal === 'number' ? s.thermal : 0, p = t >= 3 ? 4 : t >= 2 ? 3 : t >= 1 ? 2 : 0;
  if (typeof s.level === 'number' && s.level <= BATERIA_BAJA && !s.charging) p = Math.max(p, 2);
  return p;
}
function _peso(e) { return e.cuesta * e.fps; }

/** Lo que cuesta cada imagen: entra() al darla, sale() al tenerla, con su marca de tiempo (id). F-279 (S24 y Vivo 1-01: 22 min en 180x240): sin ella, una
 *  que el codificador o el decodificador se salta dejaba a todas las siguientes emparejadas con la anterior: una de cada 50 ya parecía «no da para más». */
export function crearReloj() {
  var dentro = [], l = [], ult = 0; // ult: cuándo salió la última
  return {
    entra: function(now, id) { dentro.push({ at: now, id: id }); if (dentro.length > 60) dentro.shift(); },
    sale: function(now, id) {
      var k = 0, antes = ult; ult = now; if (id !== undefined) while (k < dentro.length && dentro[k].id !== id) k++;
      if (k >= dentro.length) return; // de antes de limpiar
      // parte 3 (S24 y S23 1-01): si la conexión se para, lo atrasado llega junto; esperar turno detrás de otra no es trabajo de esta
      l.push({ at: now, ms: now - Math.max(dentro[k].at, antes) }); dentro.splice(0, k + 1); if (l.length > 120) l.shift();
    },
    limpia: function() { dentro = []; l = []; },
    esperan: function() { return dentro.length; },
    /** Parte del tiempo ocupada (0-1 o más); -1 si aún no hay bastantes medidas. fps: las que se piden, o 0 = las que de verdad pasan. */
    carga: function(now, fps) {
      l = l.filter(function(x) { return now - x.at <= VENTANA_MS; });
      if (l.length < MIN_MEDIDAS) return -1;
      var s = 0; l.forEach(function(x) { s += x.ms; });
      var f = fps || (l.length - 1) * 1000 / Math.max(1, l[l.length - 1].at - l[0].at);
      return s / l.length * f / 1000;
    }
  };
}

/** Sube y baja un escalón. o: { cambia(escalon|null, texto), avisa(tope) }: null = deja de mandar esto; avisa: lo que el otro no debe pasar. */
export function crearEscala(o) {
  var n = ESC_EMPIEZA, viva = false, energia = 0, tibio = 0, datos = 0, otro = 0, mal = -1, bien = -1, espera = PRIMERA_MS, subidaAt = -Infinity, redAt = -Infinity, redMin = 0, lleno = -1, pedidas = -1, malaAt = -Infinity, muestra = null;
  var mio = 0, rMal = -1, rBien = -1, rEspera = OTRA_MS, rSubidaAt = -Infinity, rAt = -Infinity, rPone = 0;
  var tx = crearReloj(), rx = crearReloj();
  function piso() { return Math.min(ULT, Math.max(energia, tibio, datos, otro)); }
  function pon(i, por) {
    if (i === n) return;
    n = i; mal = bien = -1; tx.limpia();
    o.cambia(ESCALA[n], 'lado ' + ESCALA[n].lado + ' a ' + ESCALA[n].fps + ' fps (' + por + ')');
  }
  /** ¿La conexión se está llenando? red: { rtt, n, lleno, pedidas } (n: cuántas medidas van; los dos últimos, cuentas que solo crecen).
   *  F-279: la ida y vuelta se mide cada ~5 s y un solo tropiezo de un segundo ya bajaba un escalón; con uno cada medio minuto, la imagen acababa en 180x240
   *  y ahí se quedaba, con la conexión buena. Una cola llena baja al momento; lo demás, solo si se repite. */
  function redMal(now, red) {
    var r = Number(red.rtt), m = false, otra = false, k = red.n === undefined ? r : red.n;
    if (r > 0) { redMin = redMin ? Math.min(redMin, r) : r; if (r > Math.max(redMin * 3, redMin + 200)) { m = true; otra = k !== muestra; } }
    muestra = k;
    var llena = lleno >= 0 && red.lleno > lleno;
    if (pedidas >= 0 && red.pedidas - pedidas > 5) { m = otra = true; pedidas = red.pedidas; }
    if (otra) { if (now - malaAt <= JUSTA_MS && now - malaAt >= 500) llena = true; malaAt = now; }
    if (now - redAt >= RED_MS) { lleno = red.lleno || 0; pedidas = red.pedidas || 0; } // una bajada necesita unos segundos para notarse
    return llena ? 2 : m ? 1 : 0;
  }
  var e = {
    activa: function() { return viva; },
    nivel: function() { return n; }, ahora: function() { return ESCALA[n]; },
    tope: function() { return mio; },
    tx: tx, rx: rx,
    energia: function(s) { if (s) { energia = pisoEnergia(s); tibio = pisoTemp(s.temp, tibio); } },
    delOtro: function(i) { i = Math.floor(Number(i)); otro = i > 0 ? Math.min(ULT, i) : 0; },
    /** red: null = por aquí no manda; red.datos: alguno de los dos va con datos móviles. x: { cola, quieta } (codificador atascado; en miniatura: no se sube) */
    tick: function(now, red, x) {
      if (!red) { if (viva) { viva = false; mal = bien = -1; tx.limpia(); lleno = pedidas = -1; redMin = 0; malaAt = -Infinity; muestra = null; o.cambia(null, 'como siempre'); } return; }
      datos = red.datos ? 1 : 0; // con datos móviles de uno de los dos, 480 como mucho (dueño 28-12: la nítida, solo por Wi-Fi)
      if (!viva) { viva = true; n = Math.max(ESC_EMPIEZA, piso()); espera = PRIMERA_MS; tx.limpia(); o.cambia(ESCALA[n], 'lado ' + ESCALA[n].lado + ' a ' + ESCALA[n].fps + ' fps (empieza)'); return; }
      if (n < piso()) { pon(piso(), otro >= piso() ? 'el otro no puede con más' : datos >= piso() ? 'datos móviles' : 'calor o batería'); return; } // al momento // i18n-ok: registro
      var c = tx.carga(now, ESCALA[n].fps), enRed = redMal(now, red), falta = x.cola || c > LLENO;
      // recién subido y no cupo: la próxima vez tarda más; si llevaba rato bien, se vuelve a probar pronto (F-279: la espera se doblaba sin fin)
      if (enRed === 2 && now - redAt >= RED_MS && n < ULT) { redAt = now; malaAt = -Infinity; espera = now - subidaAt < RED_FALLO_MS ? Math.min(OTRA_MAX_MS, Math.max(RED_VUELVE_MS, espera) * 2) : RED_VUELVE_MS; pon(n + 1, 'conexión justa'); return; }
      if (falta) {
        bien = -1; if (mal < 0) mal = now;
        else if (now - mal >= MAL_MS && n < ULT) {
          if (now - subidaAt < FALLO_MS) espera = Math.min(OTRA_MAX_MS, Math.max(OTRA_MS, espera) * 2); // recién subido y no pudo: la próxima vez tarda más
          pon(n + 1, 'este teléfono no da para más'); // i18n-ok: registro
        }
        return;
      }
      mal = -1;
      if (x.quieta || enRed || n <= piso() || c < 0 || c * _peso(ESCALA[n - 1]) / _peso(ESCALA[n]) > SOBRA) { bien = -1; return; }
      if (bien < 0) bien = now;
      else if (now - bien >= espera) { subidaAt = now; espera = Math.max(OTRA_MS / 3, espera); pon(n - 1, 'sobra'); }
    },
    /** Lo que me cuesta abrir y pintar lo suyo. lado: el largo de lo que llega; cola: lo que espera el decodificador. oculta: la app está detrás. */
    recibe: function(now, lado, cola, oculta) {
      // F-279: detrás el sistema la frena y las imágenes se amontonan: eso no dice lo que este teléfono puede; tras un hueco, se mide de nuevo
      var falto = now - rAt, hueco = falto > HUECO_MS; rAt = now; if (hueco) rPone = now + Math.min(falto, RED_MS); // lo que se paró, para ponerse al día
      if (oculta || hueco) { rMal = -1; if (oculta) rBien = -1; rx.limpia(); return; }
      var c = rx.carga(now, 0);
      if (now >= rPone && (c > LLENO || cola > 3)) {
        if (rMal < 0) { rMal = now; return; }
        if (now - rMal >= MAL_MS / 2) rBien = -1; // un tropiezo más corto no borra lo que lleva bien (parte 3: 6 min en 360 por eso)
        if (now - rMal < MAL_MS || mio >= ULT) return;
        var i = 0; while (i < ULT && ESCALA[i].lado > lado) i++;
        if (now - rSubidaAt < FALLO_MS) rEspera = Math.min(OTRA_MAX_MS, rEspera * 2);
        rMal = -1; rx.limpia(); mio = Math.min(ULT, Math.max(mio, i) + 1); o.avisa(mio);
        return;
      }
      rMal = -1;
      if (!mio) { rBien = -1; return; }
      if (c < 0 || cola > 1) return;
      // F-279: si no está claro que lo siguiente cabe, se prueba igual, más tarde (si no puede, baja en 2 s y la próxima prueba tarda el doble): lo que tarda
      // una imagen es sobre todo espera, no tamaño, y con la cuenta sola se quedaba abajo toda la llamada
      if (rBien < 0) rBien = now;
      else if (now - rBien >= (c * _peso(ESCALA[mio - 1]) / _peso(ESCALA[mio]) > SOBRA ? Math.max(PRUEBA_MS, rEspera) : rEspera)) { rBien = -1; rSubidaAt = now; rx.limpia(); mio--; o.avisa(mio); }
    }
  };
  return e;
}
