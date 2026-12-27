// F-209 (dueño 26-12, captura del S24): la ÚNICA lista de lo que los teléfonos se dicen entre ellos y no es un mensaje (acuses, saludos, trozos,
// preguntas de un camino…). La usan quien manda, quien recibe, quien guarda y quien pinta: había cuatro copias y a tres les faltaban tipos.
// Un tipo interno nuevo se añade AQUÍ y en ningún otro sitio. Sin dependencias.
var TIPOS = /^(acks?|read_receipt|ping|pong|kx|n[qi]|r[tkqp]|w[qanfxsk]|cq|pv|l[qanx]|y[qankx]|g[qanfr]|vf|f[poqdsvanerkcywzt]|fq[crnp]|ig|o[cr]|chat_meta|chat_chunk|block_ack|file_meta|file_chunk|file_resume)$/;
var CORTOS = /^(c|f|n|a|ba|ss|sr|sd)$/; // los compactos no llevan `type`: en una respuesta (`nexo_txt`), `t` es lo que escribió la persona

export function esInterno(content) {
  if (typeof content !== 'string') return false;
  var s = content.trim();
  if (s.charAt(0) !== '{') return false;
  try {
    var o = JSON.parse(s);
    if (!o || typeof o !== 'object') return false;
    return o.type !== undefined ? typeof o.type === 'string' && TIPOS.test(o.type) : typeof o.t === 'string' && CORTOS.test(o.t);
  } catch (e) { return false; }
}

// Un mensaje RECIBIDO que es solo eso. Lo propio no se mira: lo escribió una persona
export function internoRecibido(m) { return !!m && m._own !== true && !m.attachmentType && !m.deleted && esInterno(m.content || m.text); }

// Recibido y sin decir de quién (ni el grupo): no tiene chat donde ir
export function sinRemitente(m) { return !!m && m._own !== true && !String(m.groupId || m.senderNexoId || m.deviceUUID || m.from || m.sender || '').trim(); }

// La vista previa de la lista se guarda recortada: ¿es el principio de un paquete interno?
export function vistaInterna(s) { var m = /^\{"v":\d+,"type":"([a-z_]+)","/.exec(String(s || '')); return !!m && TIPOS.test(m[1]); }
