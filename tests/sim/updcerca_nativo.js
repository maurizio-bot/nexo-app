// F-109: el método nativo updCerca (PluginUpdCerca.kt) simulado para las pruebas de la página, con las reglas de UpdPedidos y UpdCaja (que tienen
// sus propias pruebas en tests/kotlin). La «APK» es un archivo con una cabecera {version, firma}; como en bigBegin, aquí va sin cifrar, con su clave.
'use strict';
const crypto = require('crypto');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const apk = (version, bytes, firma) => { const b = Buffer.alloc(bytes, 7); b.write(JSON.stringify({ version, firma: firma || 'nexbeat' }) + '\n'); return b; };
const lee = (b) => { try { return JSON.parse(b.slice(0, 200).toString('latin1').split('\n')[0]); } catch (e) { return null; } };

module.exports = function (native, pl, version) {
  const u = { tarda: 0, mayus: false, apk: null, pedido: null, lista: null, instaladas: 0, borraLista() { u.lista = null; } };
  const big = () => (native.big = native.big || new Map());
  const no = (reason) => ({ ok: false, reason });
  const modos = {
    estado: () => ({ ok: true, puedoPasar: !!u.apk, size: u.apk ? u.apk.length : 0, lista: u.lista ? u.lista.version : 0, pedida: u.pedido ? u.pedido.id : '' }),
    pedir: (a) => { if (!a.from) return no('contacto'); u.pedido = { de: a.from, id: 'upd-' + crypto.randomBytes(16).toString('hex') }; return { ok: true, id: u.pedido.id }; },
    oferta: (a) => {
      const p = u.pedido; if (!p || p.de !== a.from || p.id !== a.id || !(a.size > 0 && a.size <= 150 * 1048576) || (p.sha && p.sha !== a.sha)) return no('no_pedida');
      p.size = a.size; p.sha = a.sha; return { ok: true };
    },
    recibida: async (a) => {
      if (!/^[0-9a-f]{64}$/.test(a.key)) return no('clave'); // como BigFile.key
      const p = u.pedido, b = big().get(a.id); if (!p || !p.sha || p.de !== a.from || p.id !== a.id) return no('no_pedida');
      u.pedido = null; big().delete(a.id); u.abriendo = a.id;
      if (u.tarda) await new Promise((r) => setTimeout(r, u.tarda)); // comprobando…
      if (u.abriendo !== a.id) return no('cancelada');
      const c = b && Buffer.concat(b.parts), m = c && lee(c);
      if (!c || sha(c) !== p.sha) return no('hash');
      if (b.key !== a.key) return no('descifrar');
      if (!m || m.firma !== 'nexbeat') return no('firma');
      if (m.version <= version) return no('version');
      u.lista = { version: m.version, sha: sha(c) }; return { ok: true, version: m.version };
    },
    preparar: (a) => { if (!u.apk) return no('no_se_puede_pasar'); const key = crypto.randomBytes(32).toString('hex'); big().set(a.id, { key, parts: [u.apk], done: true }); return { ok: true, key: u.mayus ? key.toUpperCase() : key, sha: sha(u.apk), size: u.apk.length }; },
    instalar: () => { if (!u.lista) return no('missing'); u.instaladas++; return { ok: true }; },
    quitar: (a) => { if (u.pedido && u.pedido.id === a.id) u.pedido = null; if (u.abriendo === a.id) u.abriendo = null; big().delete(a.id); if (native.bigPartial) native.bigPartial.delete(a.id); return { ok: true }; },
  };
  pl.updCerca = async (a) => { native.calls.push({ name: 'updCerca', args: a, t: Date.now() }); await new Promise((r) => setTimeout(r, 20)); return modos[a.mode] ? modos[a.mode](a) : no('modo'); };
  // el nativo tampoco abre canal a lo no pedido (updCercaNoCanal)
  ['bigServe', 'bigServeL2'].forEach((k) => { const f = pl[k]; pl[k] = (a) => (/^upd-/.test(a.id) && !(u.pedido && u.pedido.id === a.id && u.pedido.de === a.from && u.pedido.sha === a.sha) ? Promise.reject(new Error('no_pedida')) : f(a)); });
  return u;
};
module.exports.apk = apk; module.exports.sha = sha;
