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
  // L5 (dueño 01-12): al deslizar, lo que se descubre detrás dice «Quitar de la lista» y, pasado el punto, «Suelta para quitar»
  {
    const { JSDOM } = require('jsdom');
    const dom = new JSDOM('<div id="l"><div class="ble-contact-row" id="r"></div></div>');
    global.document = dom.window.document; global.getComputedStyle = dom.window.getComputedStyle; global.innerWidth = 360;
    const row = document.getElementById('r');
    Object.defineProperty(row, 'offsetWidth', { value: 360 });
    lv.attachRowSwipe(row, 'nx0000000d');
    const tev = (type, x) => { const e = new dom.window.Event(type, { bubbles: true, cancelable: true }); e.touches = x == null ? [] : [{ clientX: x, clientY: 100 }]; row.dispatchEvent(e); };
    tev('touchstart', 60); tev('touchmove', 100);
    const { t } = await importSrc('ui/i18n.js');
    const rv = document.querySelector('.nx-lv-reveal');
    r.L5_texto = !!rv && rv.textContent === t('lv_swipe', 'Quitar de la lista') && !/limin/i.test(rv.textContent);
    tev('touchmove', 250);
    r.L5_suelta = !!rv && rv.textContent === t('lv_swipe_go', 'Suelta para quitar') && rv.classList.contains('nx-lv-pass');
    tev('touchend');
  }
  const ok = Object.keys(r).filter((k) => k !== 'prueba').every((k) => r[k] === true);
  r.resultado = ok ? 'OK' : 'FALLA';
  console.log('LISTAVISTA ' + JSON.stringify(r));
  process.exit(0);
})().catch((e) => { console.error('LISTAVISTA FALLO:', e && e.stack); process.exit(1); });
