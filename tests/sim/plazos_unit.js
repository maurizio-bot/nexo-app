// F-80b (dueño 23-12, reglas 5 y 6) — PLAZOS de lo mío sin entregar (src/core/late_ts.js), La copia de un mensaje de grupo para un miembro
// (id gm…) sigue SIN plazo: la burbuja del grupo queda en ✓ en cuanto le llega a uno, así que al que falta se le perdería sin que nadie lo viera
// (lectura en frío 23-12). Lo interno del grupo (cambios, estado, reacciones), igual.
// Uso: node plazos_unit.js
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const L = await importSrc('core/late_ts.js'), fallos = [], H = 3600000, now = Date.now();
  const id = (h, p) => (p || 'msg') + (now - h * H) + 'abc';
  const m = (h, x, p) => Object.assign({ msgId: id(h, p), _own: true, status: 'pending', content: 'hola', timestamp: now - h * H }, x);
  const grp = (h, c, x, env) => m(h, Object.assign({ msgId: id(h, 'gm') + '_12345678', hidden: true, content: JSON.stringify(Object.assign({ type: 'nexo_grp', g: 'grabcdefgh', c }, env)) }, x));
  const V = typeof L.vencido === 'function' ? L.vencido : L.vencido24h, S = L.sinAcuseVencido || (() => 'no existe');
  const es = (k, v, q) => { if (v !== q) fallos.push(k + ': ' + v + ', se esperaba ' + q); };
  es('texto de 71 h', V(m(71), now), false); es('texto de 73 h', V(m(73), now), true);
  es('texto de 73 h con «Intentar ya» de hace 1 h', V(m(73, { manualAt: now - H }), now), false);
  es('texto de 200 h con «Intentar ya» de hace 73 h', V(m(200, { manualAt: now - 73 * H }), now), true);
  const foto = { attachmentType: 'image', content: '' };
  es('foto de 23 h', V(m(23, foto), now), false); es('foto de 25 h', V(m(25, foto), now), true);
  es('adjunto dentro del texto, 25 h', V(m(25, { content: '{"type":"attachment","attachmentType":"file","payload":"x"}' }), now), true);
  es('oculto de 71 h', V(m(71, { hidden: true, content: '{"type":"nexo_act","act":"del"}' }), now), false);
  es('oculto de 73 h (3 días para todo, dueño 25-12)', V(m(73, { hidden: true, content: '{"type":"nexo_act","act":"del"}' }), now), true);
  es('copia de grupo de 71 h', V(grp(71, 'hola'), now), false); es('copia de grupo de 73 h', V(grp(73, 'hola'), now), false); es('copia de grupo de 20 días', V(grp(480, 'hola'), now), false);
  es('copia de grupo de 73 h con «Intentar ya»', V(grp(73, 'hola', { manualAt: now }), now), false);
  es('reacción en el grupo de 73 h', V(grp(73, '{"type":"nexo_act","act":"react"}'), now), false);
  es('cambio del grupo de 73 h', V(grp(73, '{"type":"nexo_txt","t":"x","gs":1}'), now), false);
  es('salida del grupo de 73 h', V(grp(73, '{"type":"nexo_txt","t":"x","gl":1}'), now), false);
  es('estado del grupo de 73 h', V(grp(73, '{"type":"nexo_txt","t":""}', null, { s: [1] }), now), false);
  es('✓ sin ✓✓ de 71 h', S(m(71, { status: 'sent' }), now), false); es('✓ sin ✓✓ de 73 h', S(m(73, { status: 'sent' }), now), true);
  es('entregado de 73 h', S(m(73, { status: 'delivered' }), now), false); es('recibido de 73 h', S(m(73, { status: 'sent', _own: false }), now), false);
  es('✓ sin ✓✓ de 73 h con «Intentar ya»', S(m(73, { status: 'sent', manualAt: now }), now), false);
  console.log('PLAZOS ' + JSON.stringify({ prueba: 'plazos_unit', resultado: fallos.length ? 'FALLO' : 'OK', fallos }));
  process.exit(fallos.length ? 1 : 0);
})().catch((e) => { console.log('PLAZOS ' + JSON.stringify({ resultado: 'FALLO', error: String(e && e.stack).slice(0, 400) })); process.exit(1); });
