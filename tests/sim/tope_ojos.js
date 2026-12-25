// Para las pruebas de D-13 (tope.js, topegrupo.js, topevisto.js): jsdom no dibuja; esto le da a la app lo que un teléfono sabe de su pantalla. Una foto
// ocupa sitio y está cargada, lo que se observa está a la vista (salvo win.__lejos(el)) y encima de todo está el bloqueo, si lo hay.
'use strict';
module.exports = function ojos(win) {
  win.IntersectionObserver = class {
    constructor(cb) { this.cb = cb; this.s = new Set(); }
    observe(el) { this.s.add(el); win.setTimeout(() => this.s.has(el) && this.cb([{ target: el, isIntersecting: !(win.__lejos && win.__lejos(el)), intersectionRatio: 1 }], this), 0); }
    unobserve(el) { this.s.delete(el); }
    disconnect() { this.s.clear(); }
  };
  let ult = null;
  const P = win.HTMLImageElement.prototype, V = win.HTMLMediaElement.prototype, R = win.Element.prototype.getBoundingClientRect;
  Object.defineProperty(P, 'complete', { configurable: true, get() { return true; } });
  Object.defineProperty(P, 'naturalWidth', { configurable: true, get() { return this.getAttribute('src') ? 200 : 0; } });
  win.Element.prototype.getBoundingClientRect = function () {
    if (!/^(IMG|VIDEO)$/.test(this.tagName) || !this.closest('.message')) return R.call(this);
    ult = this; return { x: 10, y: 10, left: 10, top: 10, right: 210, bottom: 210, width: 200, height: 200 };
  };
  win.document.elementFromPoint = () => win.document.getElementById('nexo-lock') || ult;
  if (!win.URL.createObjectURL) { let n = 0; win.URL.createObjectURL = () => 'blob:prueba/' + (++n); win.URL.revokeObjectURL = () => {}; }
  V.play = function () { return Promise.resolve(); }; V.pause = function () {}; V.load = function () {};
};
