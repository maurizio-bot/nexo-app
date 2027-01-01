// Gemelo de TrozosBt.kt y TrozosDormida.kt (F-37 y F-68): lo que llega en trozos sin la app se guarda en el buzón y se confirma.
// Las reglas (topes, sellos, reintentos, huecos) se prueban en el Kotlin de verdad (SinAppCoreTest, TrozosDormidaTest); aquí, lo que ve el otro teléfono.
'use strict';
const LOTE = 4, ESPERA_MS = 150, HUECOS_MS = 1500, PLAZO_MS = 1500, VALE_MS = 2000;
const parece = (j) => j.length < 105536 && (j.includes('"t":"f"') || j.includes('"t":"c"'));
const conDatos = (cab, datos) => (!datos || !datos.length || !cab.endsWith('}') || !parece(cab)) ? cab : cab.slice(0, -1) + ',"d":"' + Buffer.from(datos).toString('base64') + '"}';
function rangos(tiene, hasta) { const o = []; for (let i = 0; i < hasta; i++) { if (!tiene(i)) continue; let f = i; while (f + 1 < hasta && tiene(f + 1)) f++; o.push(f > i ? i + '-' + f : '' + i); i = f; } return o.join(','); }

class TrozosBt {
  // h: { guarda(link, trozos), guardados(msgId), manda(link, json), entero(link, info), integro?(msgId, a, n, info) }
  constructor(h) { this.h = h; this.abiertos = new Map(); this.hechos = new Map(); this.fuera = new Set(); this.pedido = new Map(); this.malos = new Map(); }
  _nack(link, m, r) { this.h.manda(link, JSON.stringify({ v: 2, t: 'n', m, r, bf: 1 })); }
  _ba(link, m, n, hay) { const o = { v: 2, t: 'ba', m, r: hay ? rangos((i) => hay.has(i), n) : (n <= 1 ? '0' : '0-' + (n - 1)), n, bf: 1 }; if (!hay) o.f = 1; this.h.manda(link, JSON.stringify(o)); }
  llega(link, json, info, sello) {
    let o; try { o = JSON.parse(json); } catch (e) { return false; }
    const { t, m, i, n } = o, a = o.a || '';
    if ((t !== 'c' && t !== 'f') || !m || !(i >= 0) || !(n > 0) || i >= n) return false;
    if (o.dt && !this.h.porPuente) return false; // el nativo de antes de F-251: ni lo apunta
    if (o.dt && (i !== 0 || !info || !info.paso || !info.paso.trozo || !/^H/.test(a) || !o.sh)) { if (i === 0) this.fuera.add(m); return false; }
    if (this.h.integro && /^H/.test(a) && (['data', 'idx', 'total', 'from', 'type', 'msgId'].some((x) => x in o) || !Number.isInteger(i) || !Number.isInteger(n) || typeof o.d !== 'string' || !o.d || ('k' in o && typeof o.k !== 'string') || ('ro' in o && !(o.ro > 0)))) return true; // SelloMarcas.limpio
    if (i === 0) {
      if (!info || !sello || !info.from || info.msgId !== m || o.tp === 'fenix') { this.fuera.add(m); return false; }
      if (this.hechos.has(m)) { this._ba(link, m, this.hechos.get(m)); this.h.entero(link, info); return true; }
      const sellado = !!this.h.integro && /^H/.test(a);
      if ((sellado && !o.dt && !o.s3) || (this.malos.get(m) || 0) >= 3) { this.fuera.add(m); return false; }
      let e = this.abiertos.get(m);
      if (!e || e.a !== a || e.n !== n) {
        e = { m, a, n, link, info, hay: new Set(), cola: new Map(), huecosAt: 0 };
        this.h.guardados(m).forEach((j) => { const x = JSON.parse(j); if ((x.a || '') === a && x.n === n) e.hay.add(x.i); });
        if (!e.hay.size && o.ro) { this.h.manda(link, JSON.stringify({ v: 2, t: 'n', m, r: '0', bf: 1, z: 1 })); return true; }
      }
      this.fuera.delete(m); e.link = link; e.sellado = sellado; (e.links = e.links || new Set()).add(link); this.abiertos.set(m, e);
    }
    const e = this.abiertos.get(m);
    if (!e) {
      if (this.hechos.has(m)) this._ba(link, m, n);
      else if (!this.fuera.has(m) && Date.now() - (this.pedido.get(m) || 0) > HUECOS_MS) { this.pedido.set(m, Date.now()); this._nack(link, m, '0'); }
      return true;
    }
    if (e.link !== link || e.a !== a || e.n !== n) return true;
    if (!e.hay.has(i) && !e.cola.has(i)) e.cola.set(i, json); // el primero de cada número, como el Kotlin
    if (e.cola.size >= LOTE || e.hay.size + e.cola.size >= n) this._vuelca(e);
    else if (!e.espera) e.espera = setTimeout(() => { e.espera = 0; if (this.abiertos.get(m) === e) this._vuelca(e); }, ESPERA_MS);
    return true;
  }
  _vuelca(e) {
    if (e.cola.size) { this.h.guarda(e.link, [...e.cola.values()]); e.cola.forEach((_, i) => e.hay.add(i)); e.cola.clear(); }
    if (e.hay.size === e.n && e.sellado && !this.h.integro(e.m, e.a, e.n, e.info)) {
      this.abiertos.delete(e.m); this.malos.set(e.m, (this.malos.get(e.m) || 0) + 1); e.links.forEach((l) => this._nack(l, e.m, e.n <= 1 ? '0' : '0-' + (e.n - 1))); return;
    }
    if (e.hay.size === e.n) { this.abiertos.delete(e.m); this.hechos.set(e.m, e.n); this._ba(e.link, e.m, e.n); this.h.entero(e.link, e.info); return; }
    this._ba(e.link, e.m, e.n, e.hay);
    const tope = Math.max(-1, ...e.hay) + 1, faltan = rangos((i) => !e.hay.has(i), tope);
    if (faltan && Date.now() - e.huecosAt > HUECOS_MS) { e.huecosAt = Date.now(); this._nack(e.link, e.m, faltan); }
  }
}

class TrozosDormida {
  constructor(pregunta, atiende, vuelve, confirmado) { this.confirmado = confirmado; this.vuelve = vuelve; this.dejados = new Map(); this.pregunta = pregunta; this.atiende = atiende; this.cola = []; this.vivaAt = 0; }
  llega(t) {
    // Kotlin F-217 (vuelve): dejado a la app hace ≥ 3 s y vuelve a llegar
    if (this.vuelve && t.entero && !t.repaso && Date.now() - (this.dejados.get(t.info.from + '|' + t.info.msgId) || Infinity) >= 3000) { this.atiende(t); return; }
    if (this.congelada) { this.atiende(t); return; }
    if (!t.entero && !this.preguntando && Date.now() - this.vivaAt <= VALE_MS) return;
    // Kotlin F-273 (respalda): a los 500 ms, si la app no mandó su ✓✓, el nativo
    if (this.confirmado && t.entero) { const r = () => { const k = t.info.from + '|' + t.info.msgId; if (!this.confirmado(t)) this.atiende(t); else if (!this.dejados.has(k)) this.dejados.set(k, Date.now()); }; if (t.repaso) r(); else setTimeout(r, 500); }
    else this.cola.push(t);
    if (this.preguntando) return;
    const v = this.preguntando = {};
    this.pregunta(() => { this.congelada = false; this.preguntando = null; this.vivaAt = Date.now(); this.cola.forEach((x) => { const k = x.entero && x.info.from + '|' + x.info.msgId; if (k && !this.dejados.has(k)) this.dejados.set(k, Date.now()); }); this.cola = []; });
    setTimeout(() => { if (this.preguntando !== v) return; this.preguntando = null; this.congelada = true; const l = this.cola; this.cola = []; l.forEach((x) => this.atiende(x)); }, PLAZO_MS);
  }
}
// Los trozos de los envíos que están enteros en el buzón (BuzonTrozos.mira)
function enteroDe(box) {
  const g = new Map(), de = (c) => { if (!parece(c)) return null; const o = JSON.parse(c); return o.m + '|' + (o.a || '') + '|' + o.n; };
  box.forEach((x) => { const k = de(x.c); if (k) g.set(k, (g.get(k) || new Set()).add(JSON.parse(x.c).i)); });
  return new Set(box.map((x) => x.c).filter((c) => { const k = de(c); return k && g.get(k).size === JSON.parse(c).n; }));
}
module.exports = { enteroDe, TrozosBt, TrozosDormida, parece, conDatos };
