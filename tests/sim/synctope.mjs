// 02-12 — Sincronía con el chat en el TOPE de 2000 (src/ui/ble_sync.js _floorOf). Diag. S24 3204 23:01: 1566 textos + archivos = archivo
// lleno; el suelo miraba solo los textos (<1900) y no se activaba → la sincronía pedía textos viejos que el tope ya había sacado, al
// guardarlos el tope sacaba otros, y así cada vuelta (avisos de «mensaje nuevo» que no estaban en el chat). Debe activarse el suelo.
// Uso: node synctope.mjs
globalThis.window = globalThis; globalThis.localStorage = { getItem() {}, setItem() {} };
const { _floorOf, syncItems } = await import('../../src/ui/ble_sync.js');
const T0 = 1794000000000, msgs = [];
for (let i = 0; i < 1566; i++) msgs.push({ msgId: 'msg' + (T0 + 600000 * 434 + i * 60000) + 'abcdefgh', content: 't' + i, status: 'delivered' });
const files = []; for (let i = 0; i < 434; i++) files.push({ msgId: 'msg' + (T0 + i * 600000) + 'fffff' + i, attachmentType: 'image' });
const raw = files.concat(msgs), items = syncItems(raw, []);
const f = _floorOf(items, raw), corto = _floorOf(syncItems(msgs.slice(0, 500), []), msgs.slice(0, 500));
const ok = items.length === 1566 && f === T0 && corto === 0;
console.log('SYNCTOPE ' + JSON.stringify({ resultado: ok ? 'OK' : 'FALLO', textos: items.length, guardados: raw.length, suelo: f, suelo_chat_corto: corto }));
