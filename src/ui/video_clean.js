/**
 * NEXO — Limpiador de MP4/MOV (P3·F3, c1 de la revisora): antes de mandar un vídeo ORIGINAL (sin pasar por la recodificación) se le
 * quitan los datos de ubicación y de aparato que lleva la cámara. Recorre las cajas (atoms) ISO-BMFF y borra:
 *   moov/udta (aquí viven ©xyz = GPS y el modelo del teléfono), moov/meta (keys/ilst de Apple, loci), udta y meta dentro de cada
 *   trak/mdia/minf, y las cajas uuid (XMP) de moov y de primer nivel, además de meta/uuid sueltas de primer nivel.
 * Al quitar bytes antes de mdat, mdat se desplaza: se resta ese delta en TODOS los stco/co64 (el desplazamiento de cada chunk es el
 * de SU mdat). Si algo no cuadra (no es MP4/MOV, cajas rotas, vídeo fragmentado, un chunk fuera de todo mdat, tablas truncadas)
 * se devuelve null y NADIE manda el original: el que llama sigue el camino normal (previa recodificada).
 * Pistas de metadatos temporizados (hdlr 'meta', mebx/gpmd/camm: el GPS va dentro de mdat) → null (r2).
 * También se usa sobre lo que devuelve la recodificación nativa (Media3 conserva la ubicación del original en su salida).
 */
var CONT = { moov: 1, trak: 1, mdia: 1, minf: 1, stbl: 1 };
var DROP = { udta: 1, meta: 1, uuid: 1 };
var TOP_DROP = { meta: 1, uuid: 1 };

function rd32(b, o) { return ((b[o] * 16777216) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]) >>> 0; }
function wr32(b, o, v) { b[o] = (v >>> 24) & 255; b[o + 1] = (v >>> 16) & 255; b[o + 2] = (v >>> 8) & 255; b[o + 3] = v & 255; }
function fourcc(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }

// Lista las cajas de b[s..e) o null si no cuadran exactamente (tamaños, 64 bits, «hasta el final»)
function listBoxes(b, s, e) {
  var out = [], p = s;
  while (p < e) {
    if (e - p < 8) return null;
    var sz = rd32(b, p), h = 8;
    if (sz === 1) {
      if (e - p < 16) return null;
      var hi = rd32(b, p + 8);
      if (hi > 0x1fffff) return null;
      sz = hi * 4294967296 + rd32(b, p + 12); h = 16;
    } else if (sz === 0) sz = e - p;
    if (sz < h || p + sz > e) return null;
    out.push({ type: fourcc(b, p + 4), start: p, end: p + sz, hdr: h });
    p += sz;
  }
  return out;
}

// Reconstruye una caja contenedora sin lo que se borra. Devuelve un nodo {type, kids|raw, size} o null; registra stco/co64 en `tabs`.
function build(b, box, tabs, st, depth) {
  if (depth > 8) return null;
  if (CONT[box.type]) {
    var kids = listBoxes(b, box.start + box.hdr, box.end);
    if (!kids) return null;
    var nk = [], size = 8;
    for (var i = 0; i < kids.length; i++) {
      var k = kids[i];
      if (DROP[k.type]) { st.removed += k.end - k.start; continue; }
      var n = build(b, k, tabs, st, depth + 1);
      if (!n) return null;
      nk.push(n); size += n.size;
    }
    return { type: box.type, kids: nk, size: size };
  }
  var raw = b.subarray(box.start + box.hdr, box.end);
  // r2 (4): pista de metadatos temporizados (el GPS de algunas cámaras va DENTRO de mdat, no en moov/udta): no se puede quitar
  // sin reescribir las muestras → se devuelve null (el que llama usa la previa recodificada). hdlr 'meta' o entradas mebx/gpmd/camm.
  if (box.type === 'hdlr' && raw.length >= 12 && fourcc(raw, 8) === 'meta') st.timed = true;
  if (box.type === 'stsd' && raw.length >= 16) {
    var sp = 8, sn = rd32(raw, 4);
    for (var si = 0; si < sn && sp + 8 <= raw.length; si++) {
      var ssz = rd32(raw, sp), sty = fourcc(raw, sp + 4);
      if (sty === 'mebx' || sty === 'gpmd' || sty === 'camm') st.timed = true;
      if (ssz < 8) break;
      sp += ssz;
    }
  }
  if (box.type === 'stco' || box.type === 'co64') {
    var w = box.type === 'stco' ? 4 : 8;
    if (raw.length < 8) return null;
    var cnt = rd32(raw, 4);
    if (raw.length !== 8 + cnt * w) return null;
    raw = new Uint8Array(raw); // copia: se parchea
    tabs.push({ raw: raw, w: w, count: cnt });
  }
  return { type: box.type, raw: raw, size: 8 + raw.length };
}

function emit(n, out, pos) {
  wr32(out, pos, n.size);
  for (var i = 0; i < 4; i++) out[pos + 4 + i] = n.type.charCodeAt(i);
  var p = pos + 8;
  if (n.kids) { for (var j = 0; j < n.kids.length; j++) p = emit(n.kids[j], out, p); }
  else { out.set(n.raw, p); p += n.raw.length; }
  return p;
}

/** @returns {{data: Uint8Array, removed: number}|null} el MP4 sin metadatos (misma base) o null si no se reconoce / no cuadra. */
export function mp4Clean(u8) {
  try {
    if (!u8 || u8.length < 16) return null;
    var tops = listBoxes(u8, 0, u8.length);
    if (!tops || !tops.length || tops[0].type !== 'ftyp') return null;
    var moovs = tops.filter(function(x) { return x.type === 'moov'; }), mdats = tops.filter(function(x) { return x.type === 'mdat'; });
    if (moovs.length !== 1 || !mdats.length) return null;
    if (tops.some(function(x) { return x.type === 'moof' || x.type === 'mfra'; })) return null; // fragmentado: otro formato de offsets
    var st = { removed: 0, timed: false }, tabs = [], items = [];
    for (var i = 0; i < tops.length; i++) {
      var t = tops[i];
      if (TOP_DROP[t.type]) { st.removed += t.end - t.start; continue; }
      if (t.type === 'moov') {
        var n = build(u8, t, tabs, st, 0);
        if (!n || n.size >= 4294967296) return null;
        items.push({ node: n, size: n.size });
      } else items.push({ raw: u8.subarray(t.start, t.end), size: t.end - t.start, old: t.type === 'mdat' ? t : null });
    }
    if (st.timed) return null;
    // posiciones nuevas de cada mdat
    var pos = 0, ranges = [];
    items.forEach(function(it) { if (it.old) ranges.push({ s: it.old.start, e: it.old.end, delta: pos - it.old.start }); pos += it.size; });
    var total = pos;
    for (var a = 0; a < tabs.length; a++) {
      var tb = tabs[a];
      for (var c = 0; c < tb.count; c++) {
        var o = 8 + c * tb.w, v;
        if (tb.w === 4) v = rd32(tb.raw, o);
        else { var hi = rd32(tb.raw, o); if (hi > 0x1fffff) return null; v = hi * 4294967296 + rd32(tb.raw, o + 4); }
        var rg = null;
        for (var q = 0; q < ranges.length; q++) if (v >= ranges[q].s && v < ranges[q].e) { rg = ranges[q]; break; }
        if (!rg) return null;
        var nv = v + rg.delta;
        if (nv < 0) return null;
        if (tb.w === 4) { if (nv >= 4294967296) return null; wr32(tb.raw, o, nv); }
        else { wr32(tb.raw, o, Math.floor(nv / 4294967296)); wr32(tb.raw, o + 4, nv >>> 0); }
      }
    }
    var out = new Uint8Array(total), p = 0;
    items.forEach(function(it) { if (it.node) p = emit(it.node, out, p); else { out.set(it.raw, p); p += it.size; } });
    if (p !== total) return null;
    return { data: out, removed: st.removed };
  } catch (e) { return null; }
}

/** Lectura de un Blob a bytes (Blob.arrayBuffer si existe; si no, FileReader). */
export function blobBytes(blob) {
  if (blob && typeof blob.arrayBuffer === 'function') return blob.arrayBuffer().then(function(ab) { return new Uint8Array(ab); });
  return new Promise(function(resolve, reject) {
    var r = new FileReader();
    r.onload = function() { resolve(new Uint8Array(r.result)); };
    r.onerror = function() { reject(new Error('lectura')); };
    r.readAsArrayBuffer(blob);
  });
}

/** Un vídeo MP4/MOV sin ubicación ni datos de aparato, o null si no se pudo limpiar con seguridad. Nunca rechaza. */
// r2 (5): tope de lo que se copia a memoria para limpiar = el original más grande que cabe por el camino Wi-Fi (WD_MAX_B64_BYTES
// 30 000 000 de base64 en media_limits.js → ×3/4 en bytes). Más grande: null sin leer nada (el que llama sigue con la previa).
export var CLEAN_MAX_BYTES = Math.floor(30000000 * 3 / 4);
export function cleanVideoBlob(blob) {
  if (!blob || !(blob.size > 0) || blob.size > CLEAN_MAX_BYTES) return Promise.resolve(null);
  return blobBytes(blob).then(function(u8) {
    var r = mp4Clean(u8);
    return r ? new Blob([r.data], { type: blob.type || 'video/mp4' }) : null;
  }).catch(function() { return null; });
}

/** P3·S3 (#3, CONF d1–d4): video para un ESTADO. El de nuestro editor (nace del codificador, sin metadatos) va tal cual; el de la
 *  galería, limpio (sin ubicación ni aparato) o, si no se puede limpiar, { recodificar: true }: el original crudo nunca sale de aquí. */
export function estadoVideoLimpio(blob, propio) {
  if (propio) return Promise.resolve({ blob: blob });
  return cleanVideoBlob(blob).then(function(c) { return c ? { blob: c } : { recodificar: true }; }, function() { return { recodificar: true }; });
}

/** ¿Cabe el original (en base64) en lo que aguanta el camino y en el tope de vídeo? */
export function originalFits(size, maxB64, hdMaxB64) {
  var b64 = Math.ceil(size / 3) * 4;
  return b64 > 0 && b64 <= maxB64 && b64 <= hdMaxB64;
}
