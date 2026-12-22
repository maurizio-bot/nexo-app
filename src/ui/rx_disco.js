// S-29 (22-12): el ✓✓ de lo recibido sale cuando está en el disco, venga por el camino que venga. Lo que se guarda al dibujarlo (render.js: textos por
// trozos y archivos) se apunta aquí, en el mismo registro que usa ble_receive (_rxDurable: id → promesa de true/false), y quien confirma espera.

/** msg se está guardando en el chat cid (p = vaultAppendMessage). */
export function rxGuarda(cid, msg, p) {
  p = Promise.resolve(p);
  var bi = typeof window !== 'undefined' ? window.bleInterface : null, id = msg && (msg.msgId || msg.messageId);
  if (!bi || !id || msg._own) { p.catch(function() {}); return; }
  var m = bi._rxDurable || (bi._rxDurable = new Map());
  if (m.has(id)) { p.catch(function() {}); return; }
  if (bi._rxFallo) bi._rxFallo.delete(id); // se está guardando otra vez
  var q = p.then(function(saved) {
    if (saved == null) return true; // rechazado a propósito (forma de protocolo): se confirma como siempre
    return saved && typeof window.vaultMessagesDurable === 'function' ? window.vaultMessagesDurable(cid) : !!saved;
  }).then(function(ok) { return ok === true; }, function() { return false; });
  m.set(id, q);
  q.then(function(ok) { if (m.get(id) === q) m.delete(id); rxMarca(bi, id, ok); });
}
/** Resultado de guardar id. Si falló: el reenvío entra como nuevo, y se guarda aunque su burbuja ya esté dibujada (render.js mira rxFallo). */
export function rxMarca(bi, id, ok) {
  if (ok) { if (bi._rxFallo) bi._rxFallo.delete(id); return; }
  (bi._rxFallo || (bi._rxFallo = new Set())).add(id);
  if (bi._receivedMessageIds) bi._receivedMessageIds.delete(id);
  console.warn('[ACK] ' + id + ' sin guardar en el disco: no se confirma (el reenvío lo guarda)'); // i18n-ok: registro
}
export function rxFallo(id, bi) {
  bi = bi || (typeof window !== 'undefined' ? window.bleInterface : null);
  return !!(id && bi && bi._rxFallo && bi._rxFallo.has(id));
}
/** done(true) cuando id esté en el disco (o ya, si no es algo que se guarde); done(false) si no se pudo: sin ✓✓, y el reenvío entra como nuevo. */
export function rxTrasGuardar(bi, id, done) {
  if (typeof done !== 'function') return;
  var w = bi && bi._rxDurable && bi._rxDurable.get(id);
  if (!w) { done(!rxFallo(id, bi)); return; }
  w.then(done);
}
/** Llega repetido (su clave ya se gastó) y no se sabe si se guardó: la app pudo morir entre abrirlo y guardarlo. Solo se confirma si está en el chat
 *  (o en un grupo que compartimos); si no, sin ✓✓ y se le pide otra vez con clave nueva. */
export function rxSiLoTengo(bi, from, id, done) {
  if (typeof done !== 'function') return;
  if (bi && bi._rxDurable && bi._rxDurable.has(id)) { rxTrasGuardar(bi, id, done); return; }
  var nx = String(from || '').toLowerCase().trim(), chats = [nx], gs = bi && bi.groups;
  if (/^gm/.test(String(id)) && gs && typeof gs.all === 'function') gs.all().forEach(function(g) { if (g && (g.members || []).indexOf(nx) >= 0) chats.push(g.id); });
  chats.reduce(function(p, cid) {
    return p.then(function(en) {
      return en || window.vaultLoadMessages(cid).then(function(l) { return (l || []).some(function(m) { return (m.msgId || m.messageId || m.id) === id; }) ? cid : ''; }, function() { return ''; });
    });
  }, Promise.resolve('')).then(function(cid) {
    if (cid) return typeof window.vaultMessagesDurable === 'function' ? window.vaultMessagesDurable(cid) : true;
    console.warn('[ACK] ' + id + ' llega repetido y no está guardado: no se confirma y se pide otra vez'); // i18n-ok: registro
    if (typeof window.NEXO_resyncNote === 'function') window.NEXO_resyncNote(nx, id, 'DUP');
    return false;
  }).then(function(ok) { done(ok === true); }, function() { done(false); });
}
