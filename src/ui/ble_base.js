/**
 * NEXO — Bluetooth de hoy en el diagnóstico. La cuenta (reconexiones, cortes nuestros, enlace repetido, escaneos) la lleva el NATIVO por
 * día, también con la app cerrada (LinkFsm + ScanHub, sumados en LinkDia); aquí solo se escriben sus líneas. F-92 C33: hasta el 24-12 la
 * app llevaba otra aparte (`nexo_bt_base`, fase 2 paso 0) y lo mismo salía dos veces con dos cifras.
 */
try { localStorage.removeItem('nexo_bt_base'); } catch (e) {} // lo que dejó la versión anterior

/** Un corte NUESTRO (justo antes de pedirlo al nativo): la vista sabe que es nuestro y no da por listo otra vez un enlace que se corta. */
export function baseCut(bi, deviceId) {
  try { if (bi && bi._linkCutAt && !/^(lan|net|wd)/i.test(String(deviceId || ''))) bi._linkCutAt.set((deviceId || '').toString().toLowerCase().replace(/[:-]/g, '').trim(), Date.now()); } catch (e) {}
}

var WHY = { medio_muerto: 'medio muerto', app: 'la app', camara: 'cámara' }; // i18n-ok: texto para el desarrollador

/**
 * M9c (plan §5.7): las medidas de HOY que cuenta el NATIVO (LinkFsm, también con la app cerrada), tal como las da `getLinkStats`:
 * { since, readyMs: [ms…], reconn: { nx: [veces, máx/min] }, cuts: { motivo: n }, dupS: { nx: s }, frozen: { nx: n } }.
 * Devuelve las líneas del diagnóstico (vacío si no hay nada que contar).
 */
export function linkStatsLines(st, nameOf) {
  var out = [];
  try {
    if (!st || typeof st !== 'object') return out;
    var nm = function(nx) { try { return typeof nameOf === 'function' ? nameOf(nx) : '…' + String(nx).slice(-4); } catch (e) { return '…' + String(nx).slice(-4); } };
    var hh = function(t) { var d = new Date(t); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); };
    var s1 = function(ms) { return (Math.round(ms / 100) / 10) + ' s'; };
    var rd = (st.readyMs || []).map(Number).filter(function(x) { return x >= 0; });
    var rc = st.reconn || {}, cut = st.cuts || {}, dup = st.dupS || {}, fr = st.frozen || {};
    var sc = st.scan && typeof st.scan === 'object' && (st.scan.porHora > 0 || st.scan.negados > 0 || st.scan.hoy > 0) ? st.scan : null, sr = st.sinRed && typeof st.sinRed === 'object' ? st.sinRed : {};
    var sd = Object.keys(sr).filter(function(d) { return /^\d{4}-\d\d-\d\d$/.test(d) && Array.isArray(sr[d]); }).sort().reverse().slice(0, 7);
    if (!rd.length && !Object.keys(rc).length && !Object.keys(cut).length && !Object.keys(dup).length && !Object.keys(fr).length && !sc && !sd.length) return out;
    out.push('  medido por el nativo' + (st.since ? ' desde ' + hh(st.since) : '') + ':'); // i18n-ok: texto para el desarrollador
    if (rd.length) {
      var so = rd.slice().sort(function(a, b) { return a - b; });
      out.push('  de conectado a listo: mediana ' + s1(so[Math.floor(so.length / 2)]) + ', máx ' + s1(so[so.length - 1]) + ' (' + so.length + ' veces)'); // i18n-ok
    }
    var rk = Object.keys(rc).sort(function(a, b) { return rc[b][0] - rc[a][0]; }), rn = rk.reduce(function(s, x) { return s + (rc[x][0] || 0); }, 0);
    out.push('  reconexiones (< 10 min): ' + rn + (rk.length ? ' · ' + rk.slice(0, 8).map(function(x) { return nm(x) + ' ' + rc[x][0] + ' (máx ' + rc[x][1] + '/min)'; }).join(' · ') : '')); // i18n-ok
    var ck = Object.keys(cut).sort(), cn = ck.reduce(function(s, x) { return s + cut[x]; }, 0);
    out.push('  cortes nuestros de enlaces listos: ' + cn + (ck.length ? ' (' + ck.map(function(x) { return (WHY[x] || x.replace(/_/g, ' ')) + ' ' + cut[x]; }).join(', ') + ')' : '')); // i18n-ok
    var dk = Object.keys(dup).filter(function(x) { return dup[x] > 0; }).sort(function(a, b) { return dup[b] - dup[a]; });
    if (dk.length) out.push('  enlace repetido: ' + dk.reduce(function(s, x) { return s + dup[x]; }, 0) + ' s (' + dk.slice(0, 8).map(function(x) { return nm(x) + ' ' + dup[x] + ' s'; }).join(', ') + ')'); // i18n-ok
    if (sc) { // M1c (§5.7): escaneos de TODO el proceso; el máximo en 30 s debe ser ≤ 4 (5 si lo pidió el usuario)
      var pq = sc.porQuien && typeof sc.porQuien === 'object' ? Object.keys(sc.porQuien).map(function(k) { return k + ' ' + sc.porQuien[k]; }).join(', ') : '';
      out.push('  escaneos (todo el proceso): ' + (sc.hoy > 0 ? 'hoy ' + sc.hoy + ' (máx ' + (sc.hoyMax || 0) + ' en 30 s) · ' : '') + (sc.en30 || 0) + ' en 30 s, máx ' + (sc.max30 || 0) + ' · ' + (sc.porHora || 0) + ' en la última hora' + (pq ? ' (' + pq + ')' : '') + // i18n-ok
        // M1c paso B: «negados» = peticiones que esperaron su turno (cupo, transferencia, fallo de Android); el plan las arranca solo después
        (sc.negados ? ' · esperaron su turno ' + sc.negados + (sc.ultimoNo ? ' (último: ' + sc.ultimoNo + ')' : '') : '') + (sc.bloqueo ? ' · bloqueado: ' + sc.bloqueo : '') + // i18n-ok
        (sc.piden ? ' · piden ahora: ' + String(sc.piden).toLowerCase() : '') + (sc.xfer ? ' · con transferencia' : '')); // i18n-ok: texto para el desarrollador
    }
    if (sd.length) out.push('  buscando contactos sin internet (app oculta o cerrada): ' + sd.map(function(d) { return d.slice(5) + ' ' + (sr[d][0] | 0) + ' escaneos en ' + (sr[d][1] | 0) + ' min'; }).join(' · ')); // i18n-ok: F-BTSINRED-c
    var fk = Object.keys(fr);
    if (fk.length) out.push('  congelados ahora: ' + fk.slice(0, 8).map(function(x) { return nm(x) + ' ×' + fr[x]; }).join(', ')); // i18n-ok
  } catch (e) {}
  return out;
}

/**
 * M9c (§5.7 «y en el resumen diario»): copia corta de las medidas del nativo para guardarla en el día (usage_stats) — la última foto del
 * día manda (el nativo cuenta el día entero, también lo de antes de reiniciarse). Solo números y la cola del NEXO ID; topes para no engordar el almacenamiento.
 * null si no hay nada contado.
 */
export function linkStatsCompact(st) {
  if (!st || typeof st !== 'object' || !linkStatsLines(st).length) return null;
  var tail = function(nx) { return String(nx).slice(-4); };
  var pick = function(o, n) { var r = {}; Object.keys(o || {}).slice(0, n).forEach(function(k) { r[tail(k)] = o[k]; }); return r; };
  var cuts = {}; Object.keys(st.cuts || {}).slice(0, 12).forEach(function(k) { cuts[k] = st.cuts[k]; });
  return { since: Number(st.since) || 0, readyMs: (st.readyMs || []).map(Number).filter(function(x) { return x >= 0; }).slice(-60),
    reconn: pick(st.reconn, 12), cuts: cuts, dupS: pick(st.dupS, 12), frozen: pick(st.frozen, 12),
    scan: st.scan && typeof st.scan === 'object' ? { en30: st.scan.en30 | 0, max30: st.scan.max30 | 0, porHora: st.scan.porHora | 0, negados: st.scan.negados | 0, hoy: st.scan.hoy | 0, hoyMax: st.scan.hoyMax | 0 } : undefined, sinRed: st.sinRed && typeof st.sinRed === 'object' ? st.sinRed : undefined };
}
