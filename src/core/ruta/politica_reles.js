// Fase 1 (internet) del contrato de los caminos (docs/CONTRATO_CAMINOS_28-11.md §B.5, decisión del dueño 28-11 «conexiones sólidas, una a la
// vez»): UNA sola política de relés, PURA (sin red, sin reloj propio, sin estado global), que usan la app (net_publish.js) y, copiada línea
// a línea, la parte nativa (RelayPolicy.kt). Las dos se prueban con los MISMOS vectores (tests/vectores/politica_reles.json): si una se
// separa de la otra, falla la prueba de las dos.
// PORQUÉ: hasta la 3167 la app ponía en pausa al relé que limita/castiga y el nativo (app oculta o cerrada) le seguía mandando todo (ignoraba
// el «OK false»): cada sobre más es otra infracción y lleva al «banned» (diag. S24 26-11 y 27-11 23:33). Y la app daba ✓ con que lo guardara
// CUALQUIER relé, aunque fuera uno que el otro no lee (caso S24→S23 27-11 21:53: audios en ✓ que nunca llegaron).

export const LIMITES = Object.freeze({
  RATE_COOL_MS: 20000, RATE_COOL_MAX_MS: 600000,     // «rate-limited / slow down / too many»: 20 s, 40 s … 10 min
  BAN_COOL_MS: 600000, BAN_COOL_MAX_MS: 7200000,     // «banned / restricted / blocked»: 10 min, 20 min … 2 h
  POLICY_COOL_MS: 6 * 3600000,                       // no nos deja publicar (web of trust, pago, prueba de trabajo…): 6 h (lo pesado; tope de lo ligero)
  POLICY_SONDEO_MS: 900000,                          // 29-11: lo LIGERO se vuelve a probar a los 15 min, 30, 60… (nunca 6 h de golpe)
  POLICY_MAX_MS: 7 * 24 * 3600000,                   // 30-11: si sigue diciendo que no, la pausa se dobla hasta 7 días (= ese relé queda para escuchar)
  LIMIT_FORGET_MS: 1800000,                          // sin otro «no» en 30 min, la pausa vuelve a empezar desde abajo
  LIMIT_BURST_MS: 5000,                              // los «no» de una misma ráfaga (sobres que ya iban en camino) cuentan como UNO
  LECTURAS_VIGENCIA_MS: 24 * 3600000,                // un anuncio de «dónde leo» caduca a las 24 h (contrato B.5.1)
  LECTURAS_MAX: 12,                                  // relés que se anuncian / se aceptan de un contacto como mucho
  CUPO_RELE_MIN: 3, CUPO_RELE_MAX: 60,               // 02-12: tope aprendido de sobres/min por relé (3…60; desde 60, sin tope)
  CUPO_RELE_SUBE_MS: 6 * 3600000,                    // sin otro límite, el tope aprendido sube 1 cada 6 h
  CUPO_RELE_VIGENCIA_MS: 7 * 24 * 3600000,           // y se olvida a los 7 días
  CUPO_SALUDO_PARTE: 0.5,                            // los saludos (prioridad baja) usan como mucho la mitad del tope
});

// 02-12 (diag. S24 02-12: relay.damus.io 39 castigos en 24 h, «rate-limited: you are noting too much»): damus filtra con noteguard,
// que cuenta los sobres por DIRECCIÓN IP (≈6–8 por minuto; los teléfonos en la misma Wi-Fi comparten la cuenta). Hasta hoy el único
// cupo era global y solo para lo PESADO: los saludos a 27 contactos, los ✓✓ y los reenvíos salían a todos los relés sin mirar cuántos
// llevaba cada uno, y el que limita bajo (damus) nos castigaba una y otra vez. Ahora cada relé tiene su TOPE por minuto: el conocido
// (damus) o el que se aprende al primer «rate-limited» (uno menos de los que nos ACEPTÓ en ese minuto —con otros teléfonos en la misma
// Wi-Fi le cabe menos a cada uno—, nunca más que el tope anterior).
// Un relé lleno no recibe más ese minuto: el sobre va a los demás; los saludos solo usan la mitad del tope (los textos tienen sitio).
export const CUPO_CONOCIDO = Object.freeze({ 'relay.damus.io': 6 });
// El tope de un relé ahora (sobres/min; 0 = sin tope). est = { cap, at } aprendido o null; host = su nombre (relay.damus.io)
export function cupoRele(est, host, now) {
  var base = CUPO_CONOCIDO[host] || 0;
  if (!est || !(est.cap > 0) || !(est.at > 0) || now - est.at > LIMITES.CUPO_RELE_VIGENCIA_MS) return base;
  var cap = est.cap + Math.floor(Math.max(0, now - est.at) / LIMITES.CUPO_RELE_SUBE_MS);
  if (base) cap = Math.min(cap, base);
  return cap >= LIMITES.CUPO_RELE_MAX ? 0 : cap;
}
// Ese relé limitó por ritmo tras ACEPTARNOS `aceptados` sobres en el último minuto: el tope nuevo { cap, at }
// Sin ninguno aceptado (rechaza TODO: castigo, política, o lo gastaron otros) no hay ritmo que aprender: lo cubre la pausa; queda como estaba.
export function aprenderCupo(est, host, aceptados, now) {
  if (!(aceptados >= 1)) return est || null;
  var actual = cupoRele(est, host, now) || LIMITES.CUPO_RELE_MAX;
  var cap = Math.max(LIMITES.CUPO_RELE_MIN, Math.min(actual - 1, (aceptados || 0) - 1));
  return { cap: cap, at: now };
}
// ¿Este «no» es el de un tope de sobres POR MINUTO (noteguard: «you are noting too much»)? Solo ese enseña un tope: otros «rate-limited»
// (p. ej. «too many gift wraps», o uno que rechaza todo lo de una dirección) no dicen cuántos por minuto caben; los cubre la pausa de siempre
// (rechazoreles.js: aprender 4/min de un relé que rechazaba todo dejaba un texto largo en 6 trozos sin caber nunca).
export function topeDeRitmo(msg) { return /noting too much|notes? per minute|too many (notes|events) per/i.test(String(msg || '')); }
// 06-12 (docs/PRESENCIA_RELES.md condición 5, orden del dueño): CUPO CON PRIORIDADES cuando un relé no da más. Parte del tope de cada relé que
// puede usar cada clase: el mensaje, el saludo/aviso de presencia y las ✓✓ (alta) NUNCA se recortan: todo el tope y, si está lleno, esperan
// su sitio; los estados solo se recortan si es grave (pasado el 80 % del tope); la sincronía es lo PRIMERO que se recorta (la mitad; se
// rehace en la siguiente vuelta). Antes la mitad era para el saludo (02-12) y los estados y la sincronía usaban todo el tope.
// 09-12 ((b)8; diag. S24 3260: primal «too many gift wraps» por 597 trozos de archivos): lo PESADO (cada trozo de un archivo que va por
// internet como sobre, «t":"f"») usa como mucho la MITAD del tope: el resto queda para los mensajes, el saludo y las ✓✓ (no espera sitio: el
// trozo que no cabe se reenvía con su ventana).
export const CUPO_PARTE = Object.freeze({ alta: 1, estado: 0.8, sincro: 0.5, pesado: 0.5 });
// Sobres por minuto que puede usar esa clase en un relé con tope `cap` (0 = sin tope)
export function limitePrio(cap, prio) {
  // sin tope conocido, nada se frena (tampoco lo pesado: un freno fijo dejaba sin llegar un archivo de 12 MB, bignet.js). El tope lo enseña
  // el propio relé al decir que no (topeDeRitmo, también el «too many gift wraps» de primal) y desde ahí lo pesado usa la mitad
  if (!cap) return 0;
  var parte = CUPO_PARTE[prio] || 1;
  return parte >= 1 ? cap : Math.max(1, Math.floor(cap * parte));
}
export function cabePrio(enviados, cap, prio) { var l = limitePrio(cap, prio); return !l || enviados < l; }
// ¿Cabe otro sobre en ese relé este minuto? baja = saludo (solo la mitad del tope). (Lo usa la parte nativa y los vectores; la app usa cabePrio.)
export function cabeEnRele(enviados, cap, baja) {
  if (!cap) return true;
  return enviados < (baja ? Math.max(1, Math.floor(cap * LIMITES.CUPO_SALUDO_PARTE)) : cap);
}

// Qué clase de «no» es el texto de un OK false: 'rate', 'ban', 'policy' o '' (no es un límite: duplicado, inválido, falta identificarse…)
export function tipoLimite(msg) {
  var m = String(msg || '');
  if (/^(duplicate|invalid|auth-required|error):/i.test(m)) return '';
  // (la clave de cada sobre es nueva cada vez: «pubkey is not in our web of trust» no se arregla nunca con ese relé)
  // 29-11: palabras ENTERAS («unpaid» ya no casa con «paid»)
  // 30-11 (diag. S24 29-11: relay.damus.io «files on nostr is dumb», 50 castigos en 24 h): un relé que no quiere ARCHIVOS también es política
  if (/web of trust|not in our|\bpolicy\b|pubkey is not|whitelist|allowlist|\bpaid\b|\bpayment\b|^pow:|\bfiles?\b|too (large|big)|max(imum)? (event )?size/i.test(m)) return 'policy';
  if (/banned|^restricted:|^blocked:/i.test(m)) return 'ban';
  if (/rate.?limit|slow down|too many|too fast/i.test(m)) return 'rate';
  return '';
}

// ¿Este «no» habla del EVENTO (su tamaño, su tipo, quién lo firma) y no de nuestro ritmo? Entonces, si el evento era pesado, solo se
// pausa lo pesado. Un «rate-limited» o un «banned» son por la cuenta de sobres de la dirección: esos pausan TODO, sea cual sea el evento.
export function soloDelEvento(msg) { return tipoLimite(msg) === 'policy' || /^(blocked|restricted):/i.test(String(msg || '')); }

// F-162: cuánto pide esperar el propio relé en su «no» (ms; 0 = no lo dice), como mucho la pausa más larga de ritmo
export function esperaPedida(msg) {
  var m = /\b(?:in|after|wait|for|retry[- ]after:?)\s+(\d{1,5})\s*(ms|s|secs?|seconds?|m|mins?|minutes?|h|hours?)\b/i.exec(String(msg || '')); if (!m) return 0;
  var u = m[2].toLowerCase(), k = u === 'ms' ? 1 : u[0] === 's' ? 1000 : u[0] === 'm' ? 60000 : 3600000;
  return Math.min(Number(m[1]) * k, LIMITES.RATE_COOL_MAX_MS);
}

// La pausa que toca para el n-ésimo «no» seguido de ese tipo (ms). pesado: el «no» fue a un evento PESADO (trozo de archivo o sobre grande).
// 29-11 (diag. S24 28-11 15:24: «todos en pausa 14959 s» con internet bueno; 4 h sin poder publicar ni un ✓✓): un «no» de política a
// lo LIGERO (texto, ✓✓, saludo) ya no calla al relé 6 h de golpe: se vuelve a probar a los 15 min y, si sigue diciendo que no, 30, 60… 6 h.
export function pausaMs(kind, n, pesado) {
  n = Math.max(1, n || 1);
  // 30-11 (diag. S24 29-11: damus castigaba lo pesado una y otra vez; offchain.pub «not in web of trust» ×3): un «no» de política que se
  // repite ya no se queda en 6 h: se dobla hasta 7 días. Lo pesado: 6 h, 12, 24… Lo ligero: 15 min, 30, 60… Así ese relé queda para escuchar.
  if (kind === 'policy') return Math.min((pesado ? LIMITES.POLICY_COOL_MS : LIMITES.POLICY_SONDEO_MS) * Math.pow(2, Math.min(n - 1, 30)), LIMITES.POLICY_MAX_MS);
  if (kind === 'ban') return Math.min(LIMITES.BAN_COOL_MS * Math.pow(2, n - 1), LIMITES.BAN_COOL_MAX_MS);
  if (kind === 'rate') return Math.min(LIMITES.RATE_COOL_MS * Math.pow(2, n - 1), LIMITES.RATE_COOL_MAX_MS);
  return 0;
}

// Un relé dijo «no» (msg) a las `now`: el estado de su pausa tras ese «no». prev = { kind, n, at, hasta } o null. Devuelve null si el «no»
// no es un límite (el estado queda como estaba). pesado (29-11): el «no» fue a un evento pesado; esa pausa se lleva APARTE (prev es la
// pausa de lo pesado) y solo frena lo pesado: un trozo de archivo rechazado por tamaño no debe callar los textos ni los ✓✓.
export function anotarLimite(prev, msg, now, pesado) {
  var kind = tipoLimite(msg); if (!kind) return null;
  var p = prev || {};
  // 28-11 (diag. Roberto 09:46 «banned … 37.ª vez: 7200 s» con ×35 iguales en el mismo instante; S24 09:44 relay.primal.net «210.ª vez»): los
  // sobres que ya iban en camino cuando llegó el primer «no» no son infracciones nuevas nuestras: la pausa no se dobla por cada uno.
  if (p.kind === kind && now >= (p.at || 0) && now < (p.hasta || 0) && now - (p.at || 0) < LIMITES.LIMIT_BURST_MS) return pesado ? { kind: kind, n: p.n || 1, at: p.at, hasta: p.hasta, rafaga: true, pesado: true } : { kind: kind, n: p.n || 1, at: p.at, hasta: p.hasta, rafaga: true };
  // 29-11: el olvido cuenta desde el FIN de la pausa (antes desde el inicio: una pausa de más de 30 min empezaba siempre de cero al volver)
  var n = (p.kind === kind && now - Math.max(p.hasta || 0, p.at || 0) < LIMITES.LIMIT_FORGET_MS) ? (p.n || 0) + 1 : 1;
  var out = { kind: kind, n: n, at: now, hasta: now + pausaMs(kind, n, pesado) };
  if (pesado) out.pesado = true;
  return out;
}

// Juntar las pausas que conoce cada ejecutor (app y nativo): por relé, la que dure más (nunca se acorta una pausa por juntarlas).
// a, b: { url: { kind, n, at, hasta } }. Las vencidas hace más de LIMIT_FORGET_MS se olvidan.
export function juntarPausas(a, b, now) {
  var out = {};
  [a || {}, b || {}].forEach(function(m) {
    Object.keys(m).forEach(function(u) {
      var x = m[u]; if (!x || typeof x.hasta !== 'number') return;
      if (now - Math.max(x.hasta, x.at || 0) > LIMITES.LIMIT_FORGET_MS) return;
      var y = out[u];
      if (!y || x.hasta > y.hasta || (x.hasta === y.hasta && (x.n || 0) > (y.n || 0))) out[u] = { kind: String(x.kind || ''), n: x.n || 1, at: x.at || 0, hasta: x.hasta };
    });
  });
  return out;
}

// El anuncio de «dónde leo» de un contacto, ya limpio: solo los relés que también conozco (pool: los míos de siempre, los de reserva y el
// propio). PORQUÉ del filtro: un contacto (o quien le robe la clave) no puede hacerme abrir relés suyos ni mandar mis sobres a uno que no
// conozco (lo mismo que T-R1 con los punteros de archivo). Sin cruce con lo mío, o caducado: null (= no sé dónde lee: como hoy).
export function lecturasDe(anuncio, pool, now) {
  if (!anuncio || !Array.isArray(anuncio.lee) || typeof anuncio.at !== 'number') return null;
  if (now - anuncio.at > LIMITES.LECTURAS_VIGENCIA_MS || anuncio.at - now > 600000) return null;
  var p = pool || [], out = [];
  anuncio.lee.slice(0, LIMITES.LECTURAS_MAX).forEach(function(u) { if (typeof u === 'string' && p.indexOf(u) >= 0 && out.indexOf(u) < 0) out.push(u); });
  return out.length ? out : null;
}

// A qué relés publicar un sobre para un contacto (contrato B.5.2: «publicar donde el otro lee»). relays: [{ url, abierto, hasta, soloLeer,
// puente, hastaPesado }] en el orden de mi lista. pesado (29-11): el sobre es pesado: además de la pausa general cuenta la de lo pesado. lee: sus lecturas (lecturasDe) o null. Devuelve:
//   { publicar: [urls], pausados: [urls], motivo }  — motivo:
//   'suyos'        publicar en los suyos que tengo abiertos y sin pausa (también los que yo solo escucho: un relé de reserva que escucho
//                  y él lee es justo donde hay que dejarlo);
//   'sin_anuncio'  no sé dónde lee: los míos abiertos sin pausa que no son solo de escucha (como hasta la 3167);
//   'en_pausa'     los suyos (o, sin anuncio, todos los míos) abiertos están en pausa: pendiente sin mandar nada (no sumar infracciones);
//   'ninguno_suyo' ninguno de los suyos está abierto ahora: pendiente sin mandar (un ✓ en un relé que no lee mentiría).
//   'sin_reles'    nada abierto.
export function destinos(relays, lee, now, pesado) {
  var abiertos = (relays || []).filter(function(r) { return r && r.abierto && !r.puente; });
  if (!abiertos.length) return { publicar: [], pausados: [], motivo: 'sin_reles' };
  var enPausa = function(r) { return !!((r.hasta && r.hasta > now) || (pesado && r.hastaPesado && r.hastaPesado > now)); };
  var cand = lee ? abiertos.filter(function(r) { return lee.indexOf(r.url) >= 0; }) : abiertos.filter(function(r) { return !r.soloLeer; });
  var libres = cand.filter(function(r) { return !enPausa(r); }), pausados = cand.filter(enPausa).map(function(r) { return r.url; });
  if (libres.length) return { publicar: libres.map(function(r) { return r.url; }), pausados: pausados, motivo: lee ? 'suyos' : 'sin_anuncio' };
  if (pausados.length) return { publicar: [], pausados: pausados, motivo: 'en_pausa' };
  return { publicar: [], pausados: [], motivo: lee ? 'ninguno_suyo' : 'sin_reles' };
}

// ¿Este OK da ✓? (contrato B.5.2: «✓ solo si lo aceptó uno de su lista»). Sin anuncio, cualquiera de los míos (como hoy).
export function daGuardado(url, lee) { return !lee || lee.indexOf(url) >= 0; }
