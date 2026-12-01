// Dueño 01-12: lista de chats con forma propia. L1 deslizar a la derecha QUITA de la lista hasta un mensaje nuevo (recibido o mandado);
// L2 ARCHIVAR (desde el ⋮) lo saca de la lista, lo SILENCIA siempre (calla también la parte nativa) y, al desarchivar, quita el silencio
// solo si lo puso el archivado; L3 la cajita muestra solo los archivados y cuenta lo no leído de ellos; L4 buscando salen los quitados
// pero no los archivados. Uso: node listavista.js [dir_build]
'use strict';
const { importSrc } = require('./srcmod');
(async () => {
  const r = { prueba: 'listavista' };
  global.window = global; global.CustomEvent = class { constructor(n, o) { this.type = n; this.detail = o && o.detail; } }; global.dispatchEvent = () => true; global.addEventListener = () => {};
  const lv = await importSrc('ui/contacts_listview.js');
  const mute = await importSrc('ui/chat_mute.js');
  const id = (c) => c.id;
  const now = Date.now();
  const rows = [{ id: 'nx0000000a', lastMessageAt: now - 1000, unreadCount: 0 }, { id: 'nx0000000b', lastMessageAt: now - 2000, unreadCount: 3 }, { id: 'nx0000000c', lastMessageAt: 0, unreadCount: 0 }];
  const ids = (a) => a.map((c) => c.id).join(',');
  lv.hideRow('nx0000000a');
  r.L1_quitado = ids(lv.listViewFilter(rows, id, false)) === 'nx0000000b,nx0000000c';
  r.L4_buscando_sale = ids(lv.listViewFilter(rows, id, true)).indexOf('nx0000000a') >= 0;
  rows[0].lastMessageAt = Date.now() + 5; // llega (o se manda) un mensaje
  r.L1_vuelve_con_mensaje = ids(lv.listViewFilter(rows, id, false)).indexOf('nx0000000a') >= 0;
  r.L1_y_se_olvida = ids(lv.listViewFilter(rows, id, false)).indexOf('nx0000000a') >= 0;
  lv.setArchived('nx0000000b', true);
  r.L2_fuera_de_la_lista = ids(lv.listViewFilter(rows, id, false)) === 'nx0000000a,nx0000000c';
  r.L2_silenciado = mute.isMuted('nx0000000b');
  rows[1].lastMessageAt = Date.now() + 10;
  r.L2_mensaje_no_lo_saca = ids(lv.listViewFilter(rows, id, false)).indexOf('nx0000000b') < 0;
  r.L4_buscando_no_salen_archivados = ids(lv.listViewFilter(rows, id, true)).indexOf('nx0000000b') < 0;
  const box = lv.archivedUnread(rows, id);
  r.L3_cajita = box.any === true && box.unread === 3;
  lv.setArchivedView(true);
  r.L3_vista_solo_archivados = ids(lv.listViewFilter(rows, id, false)) === 'nx0000000b';
  lv.setArchived('nx0000000b', false);
  r.L2_desarchivar_quita_silencio = !mute.isMuted('nx0000000b');
  r.L3_vista_se_cierra_sin_archivados = lv.archivedView() === false;
  mute.setMuted('nx0000000c', 0); lv.setArchived('nx0000000c', true); lv.setArchived('nx0000000c', false);
  r.L2_respeta_silencio_previo = mute.isMuted('nx0000000c');
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLA';
  console.log('LISTAVISTA ' + JSON.stringify(r));
  process.exit(0);
})().catch((e) => { console.error('LISTAVISTA FALLO:', e && e.stack); process.exit(1); });
