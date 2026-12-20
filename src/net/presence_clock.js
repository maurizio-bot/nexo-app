// F1 E1 (diseño APR + CONF g1–g6, docs/diseños_grandes/F1_oir_al_otro.md): «¿lo oí hace poco?» por RELOJ REAL, sin timers (el SO los congela en
// 2.º plano y el estado se queda «en línea» horas: diags 3536 17/18-12, #42/#20/#48). PURO. Solo ORDENA el ruteo (qué camino va primero):
// nunca aborta envíos en cola ni baja caminos ni cambia texto/íconos de presencia (dueño 20-12: la única señal al usuario son las palomitas).
export var OIDO_NET_MS = 300000;     // 3 avisos de 100 s: un aviso perdido no lo da por callado (#27/#32/#35: caídas a ~200–300 s con renovación tardía)
export var FUTURO_MS = 5000;         // g1: una trama «del futuro» (reloj del par adelantado / repetida) no vale como oída

/** ¿Lo oí hace menos de `ms`? rx = ms de la última trama autenticada oída; deaf = mis ratos sin relés (no cuentan en su contra). g2: reloj atrás → no. */
export function oidoFresco(rx, now, deaf, ms) {
  if (!(rx > 0) || !(now >= rx)) return false;
  return now - rx - Math.max(0, deaf || 0) < (ms > 0 ? ms : OIDO_NET_MS);
}

/** g1: ¿esta trama renueva lo oído? Solo si es MÁS NUEVA que la anterior y no del futuro (una repetida/vieja no renueva). */
export function renuevaOido(prev, t, now) {
  return t > 0 && t > (prev || 0) && t <= now + FUTURO_MS;
}

/** El hecho para el ruteo: con internet «vivo» pero sin oírlo y OTRO camino listo, internet va detrás (sigue de respaldo y por el buzón). */
export function netDetras(netVivo, oido, otroListo) { return !!netVivo && !oido && !!otroListo; }
