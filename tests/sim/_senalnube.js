// F-104: el servicio de verdad (push-sender/cloudflare/worker.js) con los objetos de Cloudflare de mentira. No es una prueba.
'use strict';
const path = require('path'), { pathToFileURL } = require('url');
module.exports = async function nube(ajustes) {
  const W = await import(pathToFileURL(path.join(__dirname, '../../push-sender/cloudflare/worker.js')).href);
  const objs = new Map(), env = Object.assign({ WAKE_KEY: Buffer.alloc(32, 7).toString('base64'), SENAL_ANTES_HASTA: '2026-11-25' }, ajustes), gasto = { filas: 0, objetos: 0, lee: 0 };
  const obj = (id) => {
    if (!objs.has(id)) {
      const m = new Map(), o = { m, alarma: null };
      const st = { get: async (k) => { gasto.lee++; return structuredClone(m.get(k)); }, put: async (k, v) => { gasto.filas++; m.set(k, structuredClone(v)); }, delete: async (k) => { if (m.has(k)) gasto.filas++; return m.delete(k); },
        list: async (q) => { const l = [...m].filter(([k]) => k.startsWith((q && q.prefix) || '')).sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, (q && q.limit) || Infinity); gasto.lee += l.length; return new Map(structuredClone(l)); },
        getAlarm: async () => o.alarma, setAlarm: async (t) => { gasto.filas++; o.alarma = Number(t); }, deleteAlarm: async () => { o.alarma = null; } };
      o.g = new W.WakeGuard({ storage: st }, env); objs.set(id, o);
    }
    return objs.get(id);
  };
  env.WAKE_GUARD = { idFromName: (n) => n, get: (id) => ({ fetch: (u, init) => { gasto.objetos++; return obj(id).g.fetch(new Request(u, init)); } }) };
  // como la petición simple de la app: texto plano, con la IP que pone Cloudflare
  const pide = (cuerpo, ip) => W.default.fetch(new Request('https://w.test/', { method: 'POST', headers: { 'CF-Connecting-IP': ip || '10.0.0.1' }, body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo) }), env, { waitUntil() {} });
  const guardado = () => [...objs].map(([id, o]) => id + ' ' + JSON.stringify([...o.m])).join('\n');
  return { W, env, objs, gasto, pide, guardado };
};
