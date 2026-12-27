// F-210 (gasto en llamada): el AudioWorklet del micrófono mandaba un aviso al hilo principal por cada 128 muestras (375 por segundo) y
// allí se juntaban de 960 en 960. Ahora las junta el propio worklet: 50 avisos por segundo, con el mismo retraso y las mismas muestras.
// Corre el código REAL de src/ui/call_capture.js, y dentro el código REAL del worklet (el que viaja en el Blob), con un nodo de mentira.
// Uso: node micjunta.js [dir_build]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const raiz = process.argv[2] && fs.existsSync(path.join(process.argv[2], 'src/ui/call_capture.js')) ? process.argv[2] : path.join(__dirname, '../..');
const src = fs.readFileSync(path.join(raiz, 'src/ui/call_capture.js'), 'utf8').replace(/^export /gm, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const Q = 128, LOTE = 960, RATE = 48000;

async function monta() {
  const o = { msgs: 0, lotes: [], cuando: [], quantum: 0, parado: false, transferidos: 0 };
  let codigo = '', Clase = null;
  const W = {
    Blob: class { constructor(p) { codigo = p.join(''); } }, URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} },
    AudioWorkletNode: class {
      constructor() {
        const nodo = this; this.port = { onmessage: null, close() {} };
        this.proc = new Clase();
        this.proc.port.postMessage = (data, tr) => { // como el navegador: lo transferido deja de ser de quien lo manda; lo demás se copia
          const d = structuredClone(data, tr ? { transfer: tr } : undefined); o.msgs++; if (tr && tr.length) o.transferidos++;
          if (nodo.port.onmessage) nodo.port.onmessage({ data: d });
        };
        o.nodo = this;
      }
      connect() {} disconnect() {}
    }
  };
  const ctx = { destination: {}, audioWorklet: { addModule: () => { vm.runInNewContext(codigo, { AudioWorkletProcessor: class { constructor() { this.port = {}; } }, registerProcessor: (n, C) => { Clase = C; }, Float32Array }); return Promise.resolve(); } },
    createScriptProcessor(n) { o.sp = { n, connect() {}, disconnect() {} }; return o.sp; } };
  o.mic = {};
  const crea = new Function('console', src + '\nreturn createCapture;')({ warn() {}, log() {} });
  o.cap = crea({ ctx, win: W, mic: o.mic, stopped: () => o.parado, getSrc: () => ({ connect() {}, disconnect() {} }), onBlock: (b) => { o.lotes.push(b); o.cuando.push(o.quantum); } });
  o.cap.start(); await sleep(20);
  // el navegador reutiliza SU memoria de entrada en cada vuelta: quien no copie se queda con las muestras de después
  const mem = new Float32Array(Q);
  o.graba = (m) => { mem.set(m); o.quantum++; return o.nodo.proc.process([[mem]]); };
  return o;
}
const rampa = (n) => Float32Array.from({ length: n }, (_, k) => (k + 1) / 100000);
const seguidas = (lotes, r, hasta) => { let k = 0; for (const l of lotes) for (const x of l) if (x !== r[k++]) return false; return k === hasta; };

(async () => {
  const r = {}, ok = {};
  { // 2 s de micrófono: avisos por segundo, muestras y retraso
    const o = await monta(), N = 2 * RATE, R = rampa(N);
    for (let k = 0; k < N; k += Q) o.graba(R.subarray(k, k + Q));
    r.avisos_por_s = o.msgs / 2; r.lotes_por_s = o.lotes.length / 2;
    ok.J1_un_aviso_por_lote = o.msgs === 100;
    ok.J2_ni_pierde_ni_repite = o.lotes.length === 100 && o.lotes.every((l) => l.length === LOTE) && seguidas(o.lotes, R, N);
    // el lote n sale en la MISMA vuelta en que llega su última muestra (como cuando se juntaban fuera)
    ok.J3_mismo_retraso = o.cuando.every((q, i) => q === Math.ceil((i + 1) * LOTE / Q));
    ok.J4_sin_copiar = o.transferidos === o.msgs;
    ok.J5_lotes_propios = new Set(o.lotes.map((l) => l.buffer)).size === o.lotes.length;
  }
  { // sin entrada (micrófono reabriéndose) no manda nada, no muere y no pierde lo que llevaba
    const o = await monta(), R = rampa(LOTE + Q);
    for (let k = 0; k < 640; k += Q) o.graba(R.subarray(k, k + Q));
    ok.J6_sin_entrada_sigue = o.nodo.proc.process([[]]) === true && o.nodo.proc.process([]) === true && o.lotes.length === 0;
    for (let k = 640; k < LOTE + 64; k += Q) o.graba(R.subarray(k, k + Q));
    ok.J7_y_no_pierde = o.lotes.length === 1 && seguidas(o.lotes, R, LOTE);
  }
  { // el worklet muere en plena llamada con un lote a medias: lo que llevaba llega y el ScriptProcessor 512 sigue detrás, sin hueco
    const o = await monta(), R = rampa(4096), M = 1280;
    for (let k = 0; k < M; k += Q) o.graba(R.subarray(k, k + Q));
    let murio = false; try { o.nodo.proc.process([[{ get length() { throw new Error('muere'); }, slice() { throw new Error('muere'); } }]]); } catch (e) { murio = true; }
    if (murio) o.nodo.onprocessorerror({});
    for (let k = M; o.sp && k + 512 <= R.length; k += 512) o.sp.onaudioprocess({ inputBuffer: { getChannelData: () => R.subarray(k, k + 512) } });
    const n = Math.floor((M + Math.floor((R.length - M) / 512) * 512) / LOTE);
    ok.J8_respaldo_sin_hueco = murio && o.mic.capture === 'script512' && o.sp.n === 512 && o.lotes.length === n && seguidas(o.lotes, R, n * LOTE);
  }
  { // al colgar ya no entra nada
    const o = await monta(); o.parado = true; for (let k = 0; k < 16; k++) o.graba(rampa(Q));
    ok.J9_colgada_nada = o.lotes.length === 0;
  }
  r.fallan = Object.keys(ok).filter((k) => !ok[k]); r.resultado = r.fallan.length ? 'FALLO' : 'OK';
  console.log('MICJUNTA ' + JSON.stringify(r));
  process.exit(r.fallan.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
