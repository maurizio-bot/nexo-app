/**
 * F13a-2 tubería (diseño v2 docs/diseños_grandes/F13a2_tuberia_nativa.md, APR 06:20 + CONF 06:25 n1–n4): el .enc de un archivo grande
 * sale mientras se cifra. Todo lo de la tubería (bit bp, largo del .enc, nº de registros, token de corrida, «h al final») va SOLO en la
 * meta E2E sellada del mensaje (n1), nunca en la cabecera en claro ni en los avisos 'g?'. El h (SHA-256 del .enc) llega después por una
 * acción E2E ('bh'); sin él el receptor deja el archivo «incompleto» (nunca entregado por tiempo).
 * Funciones puras (sin plugin): las usan send.js, big_file.js, wifi_direct.js y chat_actions.js.
 */
export var BIG_REC_PLAIN = 512 * 1024;      // = BigFile.REC_PLAIN (Kotlin)
export var BIG_REC_OVER = 33;               // [int32 len][last][iv 12][tag 16] = BigFile.REC_OVER
export var BIG_PIPE_MAX = 1024 * 1024 * 1024; // = BigFile.MAX_BYTES: 2048 registros como mucho (c1)

export function bigRecs(size) { return Math.max(1, Math.ceil(Math.max(0, size) / BIG_REC_PLAIN)); }
export function bigEncLen(size) { return size + bigRecs(size) * BIG_REC_OVER; }

function _hexRnd(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return Array.from(a).map(function(b) { return ('0' + b.toString(16)).slice(-2); }).join(''); }

// La parte de la oferta sellada; null si este archivo no puede ir por tubería (tamaño fuera de tope: va en serie como siempre)
export function bigPipeOffer(size) {
  if (!(size >= 0) || size > BIG_PIPE_MAX || Math.floor(size) !== size) return null;
  return { bp: 1, len: bigEncLen(size), recs: bigRecs(size), run: _hexRnd(16), hf: 1 }; // run: 128 bits al azar por preparación (n2, n4)
}

var HEX64 = /^[0-9a-f]{64}$/i, HEXRUN = /^[0-9a-f]{32,128}$/i;
// Del big de la meta E2E al argumento `pipe` del nativo; null = archivo en serie (build vieja o sin tubería) o datos que no cuadran
export function bigPipeArgs(big) {
  if (!big || big.bp !== 1 || typeof big.key !== 'string' || !HEX64.test(big.key)) return null;
  var size = Number(big.size), len = Number(big.len), recs = Number(big.recs);
  if (!(size >= 0) || size > BIG_PIPE_MAX || len !== bigEncLen(size) || recs !== bigRecs(size)) return null;
  if (typeof big.run !== 'string' || !HEXRUN.test(big.run)) return null;
  return { key: big.key, len: len, recs: recs, run: big.run };
}

// Acción E2E con el h del .enc (cuando termina de cifrarse); la manda solo quien envió el archivo
export function bigActH(id, h) { return JSON.stringify({ type: 'nexo_act', act: 'bh', id: id, h: h }); }
export function bigActHOk(act) { return !!act && act.act === 'bh' && /^[A-Za-z0-9_-]{1,64}$/.test(String(act.id || '')) && typeof act.h === 'string' && HEX64.test(act.h); }

// El h nuevo entra en la meta guardada solo si el archivo es de tubería, de ese emisor y aún no tenía h (el primero gana: nunca se cambia)
export function bigMergeH(big, h) {
  if (!big || big.bp !== 1 || (typeof big.h === 'string' && big.h)) return null;
  return Object.assign({}, big, { h: String(h).toLowerCase() });
}
