// Fase 2 de Bluetooth, paso 3: GEMELO para el simulador de plugins/nexo-ble/.../LinkCap.kt (el tope de enlaces Bluetooth: 6 enlaces,
// 4 «por estar cerca», a quién se desaloja; docs/PLAN_BLUETOOTH_28-11.md §5.3 «Tope»). Es linkPlan / linkTrim de src/ui/ble_linkmgr.js
// (3276, dueño 22-11) tal cual, con la prioridad ya en número: OCUPADO 4 > PENDIENTE 3 > CHAT 2 > CERCA 1 > PASO 0.
// La app real lo tiene en el nativo; aquí lo usa el plugin simulado para decidir lo mismo. Los dos corren los vectores
// tests/vectores/link_cap.json (linkcapvec.js aquí, LinkCapTest.kt en Kotlin): si se cambia uno sin el otro, fallan.
// Sin estado: solo decide con lo que le pasan.
'use strict';

const CONF = { CAP_LINKS: 6, CAP_NEAR: 4, LINK_IDLE_MS: 120000, LINK_FRESH_MS: 15000, LINK_WAIT_MS: 30000 };
const PRIO = { OCUPADO: 4, PENDIENTE: 3, CHAT: 2, CERCA: 1, PASO: 0 };

// La prioridad de un contacto a partir de lo que pasa con él (igual que _prio de la app)
const prio = (busy, pending, chat, contact) => (busy ? 4 : pending ? 3 : chat ? 2 : contact ? 1 : 0);
// ¿Ese enlace es de un contacto? (si no se dice: lo es quien tiene prioridad ≥ CERCA)
const isContact = (l) => (l.contact === undefined ? (l.prio || 0) >= 1 : !!l.contact);
// La prioridad con la que cuenta un enlace: de CHAT para arriba, la que se pide; por debajo manda si es de un contacto (CERCA) o no (PASO)
const prioOf = (l) => { const p = l.prio || 0; return p >= 4 ? 4 : p >= 2 ? p : isContact(l) ? 1 : 0; };

// Un enlace tal como lo mira el tope (lo que hacía _linkList): recién abierto = aún no listo, o abierto hace < 15 s;
// callado desde = lo último oído o, si nada, cuando se abrió
function link(key, p, contact, ready, openedAt, heardAt, now, nx, role) {
  return { key, prio: p, contact: !!contact, fresh: !ready || (openedAt > 0 && now - openedAt < CONF.LINK_FRESH_MS), lastAt: Math.max(heardAt || 0, openedAt || 0), nx: nx || '', role: role || '' };
}

// El menos importante que se puede cerrar entre los de prioridad < maxPrio (a igual prioridad, el que lleva más tiempo callado)
function victim(links, maxPrio) {
  let best = null;
  for (const l of links) {
    const p = prioOf(l);
    if (p >= maxPrio || p >= 4 || l.fresh) continue;
    if (!best || p < prioOf(best) || (p === prioOf(best) && (l.lastAt || 0) < (best.lastAt || 0))) best = l;
  }
  return best;
}

// ¿Se puede abrir un enlace nuevo? links = los que hay (abiertos o conectando): { key, prio, contact, fresh, lastAt }.
// want = { prio, manual }. opts = { cap, near, waiting, addOpen }. Devuelve { allow, close: [key], why, hold }.
function plan(links, want, opts) {
  const o = opts || {}, cap = o.cap > 0 ? o.cap : CONF.CAP_LINKS, cmax = o.near > 0 ? o.near : CONF.CAP_NEAR;
  const n = links.length, wantPrio = (want && want.prio) || 0;
  // quien pide: OCUPADO cuenta como PENDIENTE (la app nunca pidió con más); a mano = intención del usuario
  let wp = wantPrio >= 3 ? 3 : wantPrio > 0 ? wantPrio : 0;
  if (want && want.manual) wp = 3;
  const hold = wantPrio >= 2;
  const dice = (allow, close, why, h) => ({ allow, close, why, hold: !!h });
  if (wp >= 2) {
    if (n < cap) return dice(true, [], 'hay sitio');
    const v = victim(links, wp);
    return v ? dice(true, [v.key], 'desaloja a ' + (isContact(v) ? 'un contacto callado' : 'una conexión de paso')) : dice(false, [], 'todos los enlaces están ocupados', hold);
  }
  if (wp === 1) {
    const normales = links.filter(isContact).length;
    if (normales < cmax && n < cap - 1) return dice(true, [], 'hay sitio');
    return dice(false, [], normales >= cmax ? 'ya hay ' + normales + ' contactos enlazados: a demanda' : 'el hueco libre es para quien tenga pendientes');
  }
  // de paso (Jump, puente): solo con dos huecos libres (uno queda para un contacto con pendientes) y sin nadie esperando
  if (o.addOpen) return dice(true, [], '«Agregar» abierto: las reparte el relevo');
  if (o.waiting) return dice(false, [], 'hay un contacto esperando enlace');
  return n < cap - 1 ? dice(true, [], 'hay sitio') : dice(false, [], 'sin hueco para conexiones de paso');
}

// Repaso: qué enlaces soltar ahora. Por encima del tope, el menos importante; y los contactos «por estar cerca» de sobra que llevan
// más de idleMs callados (el más callado primero). Con «Agregar» abierto no se suelta nada. opts = { cap, near, idleMs, addOpen }.
function trim(links, now, opts) {
  const o = opts || {};
  if (o.addOpen) return [];
  const cap = o.cap > 0 ? o.cap : CONF.CAP_LINKS, cmax = o.near > 0 ? o.near : CONF.CAP_NEAR, idle = o.idleMs > 0 ? o.idleMs : CONF.LINK_IDLE_MS;
  const rest = links.slice(), out = [];
  const drop = (l) => { out.push(l.key); rest.splice(rest.indexOf(l), 1); };
  while (rest.length > cap) { const v = victim(rest, 4); if (!v) break; drop(v); }
  for (;;) {
    const calm = rest.filter((l) => prioOf(l) === 1);
    if (calm.length <= cmax) break;
    let old = null;
    for (const l of calm) if (!l.fresh && now - (l.lastAt || 0) > idle && (!old || (l.lastAt || 0) < (old.lastAt || 0))) old = l;
    if (!old) break;
    drop(old);
  }
  return out;
}

// ¿Toca el repaso? Solo con los enlaces casi llenos (como la app: con menos de tope − 1 ni se mira)
const trimDue = (n, cap) => n >= (cap > 0 ? cap : CONF.CAP_LINKS) - 1;

module.exports = { CONF, PRIO, prio, prioOf, link, plan, trim, trimDue };
