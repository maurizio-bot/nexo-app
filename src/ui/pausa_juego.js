/**
 * Pausa a mano de los juegos de dos en vivo (dueño 24-12: «en todos los juegos debe de haber un botón de pausa»): la capa, el botón ⏸ y el
 * 3-2-1. La usan duelo.js (tenis, laberinto) y tetris_versus.js; cada uno decide cuándo se para y se lo dice al otro.
 */
import { t } from './i18n.js';

function _el(tag, cls, txt) { var e = document.createElement(tag); e.className = cls; if (txt !== undefined) e.textContent = txt; return e; }
function _boton(cls, txt, fn) { var b = _el('button', cls, txt); b.type = 'button'; b.addEventListener('click', function(e) { e.preventDefault(); e.stopPropagation(); fn(); }); return b; }
/** ⏸ de 44 px, arriba a la izquierda, frente a la ✕. */
export function botonPausa(fn) { var b = _boton('duelo-p', '⏸', fn); b.setAttribute('aria-label', t('game_pause', 'Pausa')); return b; }
/** «Cerrar» arriba a la derecha mientras se juega: abajo está el pulgar (dueño 24-12). Con texto: ninguna «x» en pantalla (dueño 03-12). */
export function botonCerrar(fn) { return _boton('duelo-x', t('chat_close', 'Cerrar'), fn); }
/** Tetris: jugando, los botones van arriba y no hay pie; al terminar, al revés. true si cambió (hay que volver a medir el tablero). */
export function pieAlFinal(ov, fin) { var ya = ov.classList.contains('juego-fin'); ov.classList.toggle('juego-fin', !!fin); return ya !== !!fin; }
/** La capa encima del juego. o = null la quita; { texto, sigue: fn } con «Reanudar»; { texto, nueva: fn } con «Nueva partida»; { num } la cuenta, que deja
 *  pasar el dedo: si naciera en la capa, al quitarla el juego ya no lo oiría. */
export function capaPausa(cont, o) {
  var v = cont && cont.querySelector('.pausa-capa'), k = o ? [o.texto || '', o.num || '', !!o.sigue, !!o.nueva].join('|') : '';
  if (v && o && v._k === k) return;
  if (v) v.remove();
  if (!cont || !o) return;
  v = _el('div', 'pausa-capa'); v._k = k; v.setAttribute('role', 'status');
  if (o.num) { v.style.pointerEvents = 'none'; v.appendChild(_el('div', 'pausa-num', String(o.num))); } else v.appendChild(_el('div', 'pausa-txt', o.texto));
  if (o.sigue) v.appendChild(_boton('tetris-again pausa-sigue', t('game_resume', '▶ Reanudar'), o.sigue));
  if (o.nueva) v.appendChild(_boton('tetris-close pausa-nueva', t('chat_ttt_new_game', 'Nueva partida'), o.nueva));
  cont.appendChild(v);
}
/** 3-2-1 al reanudar. g.cuenta va de 3 a 0; pinta() en cada número y al final. */
export function cuentaAtras(g, pinta) {
  paraCuenta(g); g.cuenta = 3;
  g.cuentaT = setInterval(function() { if (--g.cuenta <= 0) paraCuenta(g); pinta(); }, 1000);
}
export function paraCuenta(g) { clearInterval(g.cuentaT); g.cuentaT = null; g.cuenta = 0; }
