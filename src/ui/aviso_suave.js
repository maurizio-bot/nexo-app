/**
 * F-202 (dueño 26-12: «un sonido corto y muy leve… si estoy activo en un chat no… cuando el teléfono tiene la aplicación abierta, pero no se está
 * usando», y sin gastar procesador): con Nexbeat a la vista y sin tocarse, lo que llega suena una vez. No hay relojes ni revisiones: cada toque
 * apunta su hora y solo se mira cuando LLEGA un mensaje. Silenciados y ocultos los descarta notify.js antes de llamar aquí.
 */
export var SIN_USO_MS = 30000;  // nadie toca la pantalla ni escribe desde hace esto
export var ENTRE_MS = 60000;    // y como mucho uno por minuto, lleguen los que lleguen

/** opts: { modo: () => Promise<{mode, dnd}>, ocupado: () => bool (llamada, grabando u oyendo algo), toca: () => void } */
export function creaSuave(opts) {
  var uso = Date.now(), ultimo = 0;
  var usa = function() { uso = Date.now(); };
  if (typeof document !== 'undefined') {
    ['pointerdown', 'input'].forEach(function(n) { document.addEventListener(n, usa, { capture: true, passive: true }); });
    document.addEventListener('visibilitychange', usa); // al abrirla entra de golpe lo atrasado: no es momento de sonar
  }
  return function() {
    var ahora = Date.now(), quieto = ahora - uso;
    if (quieto < SIN_USO_MS || (ultimo > 0 && ahora - ultimo >= 0 && ahora - ultimo < ENTRE_MS) || opts.ocupado()) return false;
    ultimo = ahora;
    Promise.resolve(opts.modo()).then(function(r) { if (r && !r.dnd && r.mode === 'normal' && !opts.ocupado()) opts.toca(); }).catch(function() {}); // en vibración, silencio o No molestar, nada
    return true;
  };
}

/** Dos notas suaves, 0,3 s; se hacen al momento, sin archivo que cargar, y al acabar no queda nada encendido. */
export function notaSuave() {
  var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  try {
    var c = new AC(), t0 = c.currentTime + 0.02, fin = function() { if (c.state !== 'closed') Promise.resolve(c.close()).catch(function() {}); };
    [[784, 0], [1175, 0.09]].forEach(function(n, i) {
      var o = c.createOscillator(), g = c.createGain(), t = t0 + n[1];
      o.type = 'sine'; o.frequency.value = n[0];
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
      o.connect(g); g.connect(c.destination); if (i) o.onended = fin; o.start(t); o.stop(t + 0.21);
    });
    setTimeout(fin, 1500); // si el teléfono no dejó arrancar el audio
  } catch (e) {}
}
