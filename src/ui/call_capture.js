/**
 * call_capture.js — Captura del micrófono de las llamadas (P1·F1c; partido de call_media.js).
 * AudioWorklet (junta él los cuantos de 128 muestras) o, sin él, ScriptProcessor de 512 (≈ 10,7 ms, se juntan aquí); ambos dan lotes de 960
 * muestras (20 ms: múltiplo de 6 y trama Opus) a h.onBlock. Si el worklet falla en plena llamada
 * (processorerror) se pasa al ScriptProcessor 512 en la misma llamada, sin cortarla.
 * h = { ctx, win, mic, stopped(): bool, getSrc(): nodo del micrófono o null, onBlock(Float32Array de 960) }
 */
var CAP_BATCH = 960;                              // P1·F1c: muestras por lote de captura (20 ms a 48 kHz)
// F-210: el lote se junta DENTRO del worklet y sale en la vuelta en que llega su última muestra: 50 avisos por segundo al hilo principal en
// vez de 375 (uno por cada 128 muestras), con el mismo retraso. Si process() revienta, lo que llevaba juntado sale antes de morir.
var WK_SRC = "class P extends AudioWorkletProcessor{constructor(){super();this.b=new Float32Array(" + CAP_BATCH + ");this.n=0;}" +
  "sale(){var f=this.n<this.b.length?this.b.slice(0,this.n):this.b;this.b=new Float32Array(" + CAP_BATCH + ");this.n=0;this.port.postMessage(f,[f.buffer]);}" +
  "process(i){var c=i[0]&&i[0][0];if(c)try{for(var o=0;o<c.length;){var k=Math.min(this.b.length-this.n,c.length-o);" +
  "this.b.set(k===c.length?c:c.subarray(o,o+k),this.n);this.n+=k;o+=k;if(this.n===this.b.length)this.sale();}}" +
  "catch(e){if(this.n)this.sale();throw e;}return true;}}registerProcessor('nx-cap',P);";

export function createCapture(h) {
  var ctx = h.ctx, W = h.win, proc = null;
  var batch = new Float32Array(CAP_BATCH), bn = 0;
  function feed(chunk) {
    if (!bn && chunk.length === CAP_BATCH) { if (!h.stopped()) h.onBlock(chunk); return; } // F-210: el worklet ya lo trae junto: sin copiarlo otra vez
    for (var o = 0; !h.stopped() && o < chunk.length;) {
      var n = Math.min(CAP_BATCH - bn, chunk.length - o);
      batch.set(chunk.subarray(o, o + n), bn); bn += n; o += n; if (bn === CAP_BATCH) { var b = batch; batch = new Float32Array(CAP_BATCH); bn = 0; h.onBlock(b); }
    }
  }
  function attach(node) { // el nodo de captura (worklet o respaldo) ya existe: se le conecta el micrófono y la salida
    proc = node; var s = h.getSrc(); if (s) try { s.connect(proc); } catch (e) {}
    try { proc.connect(ctx.destination); } catch (e) {} // el nodo necesita salida para funcionar (escribe silencio)
  }
  function release(node) { // desconecta un nodo (muerto o al colgar) y cierra su puerto
    try { if (node.port) { node.port.onmessage = null; try { node.port.close(); } catch (e2) {} } } catch (e) {}
    try { var s = h.getSrc(); if (s) try { s.disconnect(node); } catch (e3) {} } catch (e) {}
    try { node.disconnect(); } catch (e) {}
  }
  function fallback512() { // sin AudioWorklet (o si no carga o muere): ScriptProcessor de 512 en vez de 2048
    var sp = ctx.createScriptProcessor(512, 1, 1); h.mic.capture = 'script512';
    sp.onaudioprocess = function(ev) { feed(ev.inputBuffer.getChannelData(0)); }; attach(sp);
  }
  function start() {
    if (ctx.audioWorklet && typeof ctx.audioWorklet.addModule === 'function' && W.AudioWorkletNode && W.Blob && W.URL && W.URL.createObjectURL) {
      var url = null, revoked = false;
      var revoke = function() { if (revoked) return; revoked = true; try { if (W.URL.revokeObjectURL) W.URL.revokeObjectURL(url); } catch (e) {} };
      try { url = W.URL.createObjectURL(new W.Blob([WK_SRC], { type: 'application/javascript' })); } catch (e) { url = null; }
      if (url) {
        h.mic.capture = 'worklet';
        Promise.resolve().then(function() { return ctx.audioWorklet.addModule(url); }).then(function() {
          revoke();
          if (h.stopped()) return;
          var wn = new W.AudioWorkletNode(ctx, 'nx-cap', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
          wn.port.onmessage = function(ev) { if (ev && ev.data) feed(ev.data); };
          wn.onprocessorerror = function() { // el worklet murió en plena llamada: respaldo 512 sin cortarla
            if (proc !== wn) return;
            console.warn('[CALL] AudioWorklet falló en la llamada: ScriptProcessor 512');
            release(wn); proc = null; if (!h.stopped()) fallback512();
          };
          attach(wn);
        }).catch(function(e) {
          revoke();
          console.warn('[CALL] AudioWorklet no carga (' + (e && e.message) + '): ScriptProcessor 512');
          if (!h.stopped() && !proc) fallback512();
        });
      } else fallback512();
    } else fallback512();
  }
  return {
    start: start,
    connectSrc: function(s) { if (proc) try { s.connect(proc); } catch (e) {} }, // micrófono nuevo (reabierto)
    close: function() { if (proc) { var p = proc; proc = null; release(p); } }
  };
}
