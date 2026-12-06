#!/usr/bin/env node
// Modelo de TRÁFICO A LOS RELÉS (dueño 06-12: «datos reales, no números teóricos»). Simula N usuarios minuto a minuto (pasos de 10 s)
// con las reglas del CÓDIGO de hoy y con las del diseño nuevo, y cuenta los sobres publicados. Primero se VALIDA: con el perfil medido en
// el diagnóstico S24 3229 (05-12 19:34) tiene que salir cerca de lo medido (465 saludos/h). Solo si cuadra, se usa para 50…100 000.
//   node tools/modelo_trafico.cjs            → validación + tabla por tamaño y diseño (10/20/30/60 min)
// Reglas de HOY (citadas del código):
//   - al volver a la app, saludo a TODOS los contactos (net_link.js _helloAll(force), 29-11/01-12; los dormidos en fila, pero salen)
//   - con la app a la vista, saludo cada HELLO_MS = 60 s a cada contacto en línea (net_link_shared.js; p.up = oído hace < UP_MS 150 s)
//   - al abrir el chat / escribir: probe, ≤ 1 cada PROBE_MS = 20 s por contacto (net_link.js probe)
//   - saludo recibido → se contesta si no le saludé hace > 20 s (net_link.js ~473; el nativo en segundo plano también contesta)
//   - cada sobre va a los relés que lee el destinatario (medido: 4–6) → K_RELES
//   - grupo: un sobre por miembro (groups.js sendText: wid = msgId + '_' + nx)
// Diseño NUEVO (propuesta 06-12, con las condiciones del dueño):
//   - un aviso de presencia por persona (reemplazable): al entrar a la app si el último tiene > 2 min, y uno cada 5 min a la vista
//   - saludo directo solo al abrir un chat o enviar, si su presencia tiene > 2 min, y como mucho 1 por contacto y entrada a la app
//     (entrada nueva = volver tras ≥ 10 min fuera); sin contestar saludos
//   - grupo A: igual que hoy (un sobre por miembro); grupo B: un sobre con la llave del grupo para todos
'use strict';

const K_RELES = 5;          // medido: «lee en 4–6 relés»
const STEP = 10;            // s
const DAY_ACTIVE_H = 16;

// Perfiles. «medido» = sale de los diagnósticos (privado diagnosticos/tiempos_conexion.json y el diag. S24 3229).
// «supuesto» = hipótesis de app secundaria (la gente usa WhatsApp primero): dicho así en el informe.
const PERFILES = {
  // medido S24 3229, última hora: ~12 entradas a la app, ~15 min a la vista, 15 de 29 contactos en línea, 117 enviados en el día
  dueno: { entradasH: 12, vistaMinH: 15, msgsDia: 117, grupoFrac: 0.15, chatsPorEntrada: 1.5, fondoEscucha: 0.5 },
  // supuesto (app secundaria): mediana medida de otros usuarios 3–32 enviados/día (7 típico); 12 entradas y 15 min a la vista al DÍA
  normal: { entradasH: 12 / DAY_ACTIVE_H, vistaMinH: 15 / DAY_ACTIVE_H, msgsDia: 10, grupoFrac: 0.3, chatsPorEntrada: 1, fondoEscucha: 0.5 },
};

function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

// Simula `nSim` usuarios con `C` contactos cada uno (grafo aleatorio), `mins` minutos. Devuelve sobres por tipo y picos por minuto.
function simular({ nSim, C, perfil, diseno, grupo, mins, grupoTam, seed, forzarPerfil }) {
  const R = rng(seed || 1);
  const P = PERFILES[perfil];
  const T = Math.round(mins * 60 / STEP);
  // grafo: cada uno con C contactos (simétrico aproximado)
  const nb = Array.from({ length: nSim }, () => new Set());
  for (let i = 0; i < nSim; i++) {
    let tries = 0;
    while (nb[i].size < Math.min(C, nSim - 1) && tries++ < C * 20) { const j = Math.floor(R() * nSim); if (j !== i && nb[j].size < C * 1.3) { nb[i].add(j); nb[j].add(i); } }
  }
  const nbA = nb.map((s) => Array.from(s));
  // sesiones: entradas Poisson; duración media = vistaMin / entradas
  const pEntrada = P.entradasH * STEP / 3600;
  const durMedia = Math.max(STEP, (P.vistaMinH * 60) / Math.max(P.entradasH, 0.01));
  const pMsgPorPaso = (P.msgsDia / (P.vistaMinH * DAY_ACTIVE_H * 60 / STEP)); // los mensajes salen con la app a la vista
  const fg = new Array(nSim).fill(0);                 // pasos restantes a la vista
  const fondo = Array.from({ length: nSim }, () => R() < P.fondoEscucha); // su nativo escucha y contesta en segundo plano
  const lastFg = new Array(nSim).fill(-1e9), entradaId = new Array(nSim).fill(0);
  const helloAt = Array.from({ length: nSim }, () => new Map());   // a quién saludé y cuándo (s)
  const heardAt = Array.from({ length: nSim }, () => new Map());   // de quién oí (s)
  const presAt = new Array(nSim).fill(-1e9);                       // diseño nuevo: mi último aviso de presencia
  const dirAt = Array.from({ length: nSim }, () => new Map());     // diseño nuevo: saludo directo por entrada
  const out = { saludo: 0, contesta: 0, presencia: 0, directo: 0, mensaje: 0, ack: 0 };
  const perMin = new Array(Math.ceil(mins)).fill(0);
  const perUserMin = Array.from({ length: nSim }, () => new Array(Math.ceil(mins)).fill(0));
  const pub = (u, tipo, n, t) => { out[tipo] += n; const m = Math.floor(t / 60); perMin[m] += n * K_RELES; perUserMin[u][m] += n * K_RELES; };
  const up = (u, t) => fg[u] > 0 || fondo[u];
  const hello = (u, v, t, tipo) => {
    pub(u, tipo, 1, t); helloAt[u].set(v, t);
    if (!up(v, t)) return;
    heardAt[v].set(u, t);
    // contesta (regla de hoy): si no le saludó hace > 20 s
    if (diseno === 'hoy' && tipo !== 'contesta' && t - (helloAt[v].get(u) || -1e9) > 20) { pub(v, 'contesta', 1, t); helloAt[v].set(u, t); heardAt[u].set(v, t); }
  };
  for (let k = 0; k < T; k++) {
    const t = k * STEP;
    for (let u = 0; u < nSim; u++) {
      const forced = forzarPerfil && u === 0;
      if (fg[u] > 0) fg[u]--;
      // ¿entra a la app?
      if (fg[u] === 0 && R() < (forced ? forzarPerfil.entradasH * STEP / 3600 : pEntrada)) {
        const dur = forced ? forzarPerfil.vistaMinH * 60 / forzarPerfil.entradasH : durMedia;
        fg[u] = Math.max(1, Math.round((-Math.log(1 - R()) * dur) / STEP));
        if (t - lastFg[u] >= 600) entradaId[u]++;
        if (diseno === 'hoy') {
          nbA[u].forEach((v) => { if (t - (helloAt[u].get(v) || -1e9) >= 5) hello(u, v, t, 'saludo'); });
        } else if (t - presAt[u] > 120) { pub(u, 'presencia', 1, t); presAt[u] = t; }
        // abre chats al entrar
        const nch = Math.round(P.chatsPorEntrada * (0.5 + R()));
        for (let c = 0; c < nch && nbA[u].length; c++) {
          const v = nbA[u][Math.floor(R() * nbA[u].length)];
          if (diseno === 'hoy') { if (t - (helloAt[u].get(v) || -1e9) > 20 && t - (heardAt[u].get(v) || -1e9) > 20) hello(u, v, t, 'saludo'); }
          else if (t - presAt[v] > 120 && fg[v] === 0 && dirAt[u].get(v) !== entradaId[u]) { pub(u, 'directo', 1, t); dirAt[u].set(v, entradaId[u]); }
        }
      }
      if (fg[u] > 0) {
        lastFg[u] = t;
        // latido
        if (diseno === 'hoy') {
          nbA[u].forEach((v) => { if (up(v, t) && t - (helloAt[u].get(v) || -1e9) > 60) hello(u, v, t, 'saludo'); });
        } else if (t - presAt[u] >= 300) { pub(u, 'presencia', 1, t); presAt[u] = t; }
        // mensajes
        if (R() < pMsgPorPaso && nbA[u].length) {
          if (R() < P.grupoFrac) {
            const g = Math.min(grupoTam, nbA[u].length + 1);
            const n = grupo === 'B' ? 1 : g - 1;
            pub(u, 'mensaje', n, t);
            out.ack += g - 1; perMin[Math.floor(t / 60)] += (g - 1) * K_RELES; // cada miembro confirma
          } else {
            const v = nbA[u][Math.floor(R() * nbA[u].length)];
            if (diseno === 'nuevo' && t - presAt[v] > 120 && fg[v] === 0 && dirAt[u].get(v) !== entradaId[u]) { pub(u, 'directo', 1, t); dirAt[u].set(v, entradaId[u]); }
            pub(u, 'mensaje', 1, t); out.ack += 1; perMin[Math.floor(t / 60)] += K_RELES;
          }
        }
      }
    }
  }
  const picoUsuario = Math.max(...perUserMin.map((a) => Math.max(...a)));
  return { out, perMin, picoUsuario, perUser0: perUserMin[0] };
}

function fmt(n) { return n >= 1e6 ? (n / 1e6).toFixed(1) + ' M' : n >= 1e4 ? Math.round(n / 1e3) + ' k' : String(Math.round(n)); }

// ---- 1) VALIDACIÓN contra lo medido (S24 3229): 29 contactos, el dueño con su hora medida, el resto «normal» ----
const val = [];
for (let s = 1; s <= 20; s++) {
  const r = simular({ nSim: 30, C: 29, perfil: 'normal', diseno: 'hoy', grupo: 'A', mins: 60, grupoTam: 26, seed: s, forzarPerfil: PERFILES.dueno });
  val.push(r);
}
// saludos que salen del usuario 0 (el dueño) en la hora: se cuentan aparte con una corrida dedicada (sus sobres / K_RELES)
const salDueno = val.map((r) => r.perUser0.reduce((a, b) => a + b, 0) / K_RELES);
salDueno.sort((a, b) => a - b);
console.log('VALIDACIÓN (diag. S24 3229, medido: 465 saludos/h; ~580 sobres/h en total):');
console.log('  modelo, sobres del dueño en 1 h (20 corridas): mediana ' + Math.round(salDueno[10]) + ', de ' + Math.round(salDueno[0]) + ' a ' + Math.round(salDueno[19]));

// ---- 2) Tabla por tamaño ----
const TAM = [50, 200, 500, 1000, 10000, 50000, 100000];
const VENT = [10, 20, 30, 60];
const NSIM_MAX = 1500;
console.log('\nTRÁFICO A LOS RELÉS (perfil «normal»: app secundaria; 50 contactos c/u, o N−1 si son menos; grupos de 26; ×' + K_RELES + ' relés por sobre)');
for (const caso of [{ d: 'hoy', g: 'A' }, { d: 'nuevo', g: 'A' }, { d: 'nuevo', g: 'B' }]) {
  console.log('\n== diseño ' + caso.d + (caso.d === 'nuevo' ? ' · grupos ' + (caso.g === 'A' ? 'un sobre por miembro' : 'un sobre para todos') : '') + ' ==');
  console.log('usuarios | publicaciones en 10 / 20 / 30 / 60 min (todas, en los relés) | por usuario/h | pico de 1 usuario/min');
  for (const N of TAM) {
    const nSim = Math.min(N, NSIM_MAX), C = Math.min(N - 1, 50);
    const r = simular({ nSim, C, perfil: 'normal', diseno: caso.d, grupo: caso.g, mins: 60, grupoTam: 26, seed: 7 });
    const esc = N / nSim;
    const acc = (m) => r.perMin.slice(0, m).reduce((a, b) => a + b, 0) * esc;
    const porU = acc(60) / N;
    console.log(String(N).padStart(8) + ' | ' + VENT.map((m) => fmt(acc(m))).join(' / ') + ' | ' + porU.toFixed(1) + ' | ' + r.picoUsuario);
  }
}
