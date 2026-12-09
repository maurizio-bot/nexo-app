/**
 * game_saves.js — Partidas de 2 jugadores que sobreviven a cerrar la app (dueño 08-12: «cuando se salga de una partida se pueda retomar
 * o seguir del puntaje»). Conecta 4 y Tetris versus guardaban sus partidas solo en memoria: al cerrar la app (o si Android la mataba) la
 * partida se perdía y las jugadas que llegaban después ya no cuadraban. Ahora cada módulo guarda sus partidas con el plugin (cifrado en
 * reposo, igual que las estadísticas de juegos) y las recupera al arrancar. Se guardan las vivas y las últimas terminadas.
 */
var KEEP_DONE = 12;   // terminadas que se conservan (para aceptar el aviso de fin con puntos que llega tarde)

function _pl() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }

// games: { gid: g }. toPlain(g) → objeto plano o null. Escritura agrupada (no en cada jugada): `soon` espera un poco.
export function makeGameSaver(file, games, toPlain) {
  var timer = null;
  function write() {
    timer = null;
    var pl = _pl(); if (!pl || typeof pl.saveToFile !== 'function') return;
    var live = [], done = [];
    Object.keys(games).forEach(function(k) { var g = games[k]; if (!g) return; (g.over ? done : live).push(k); });
    done.sort(); done = done.slice(-KEEP_DONE);   // los gid empiezan con la hora: los últimos son los más recientes
    var out = {};
    live.concat(done).forEach(function(k) { try { var o = toPlain(games[k]); if (o) out[k] = o; } catch (e) {} });
    try { pl.saveToFile({ filename: file, content: JSON.stringify({ v: 1, games: out }) }).catch(function() {}); } catch (e) {}
  }
  return {
    now: function() { if (timer) { clearTimeout(timer); timer = null; } write(); },
    soon: function(ms) { if (!timer) timer = setTimeout(write, ms || 1500); },
  };
}

// Carga y entrega cada partida guardada a fromPlain(gid, o) (que valida y decide). No pisa partidas que ya estén en memoria.
export function loadGameSaves(file, games, fromPlain) {
  var pl = _pl();
  if (!pl || typeof pl.loadFromFile !== 'function') return Promise.resolve(0);
  return pl.loadFromFile({ filename: file }).then(function(r) {
    var o = null; try { o = r && r.exists && r.content ? JSON.parse(r.content) : null; } catch (e) { o = null; }
    if (!o || o.v !== 1 || !o.games || typeof o.games !== 'object') return 0;
    var n = 0;
    Object.keys(o.games).slice(0, 200).forEach(function(gid) {
      if (games[gid] || typeof gid !== 'string' || gid.length > 48) return;
      try { var g = fromPlain(gid, o.games[gid]); if (g) { games[gid] = g; n++; } } catch (e) {}
    });
    return n;
  }).catch(function() { return 0; });
}
