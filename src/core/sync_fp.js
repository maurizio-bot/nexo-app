// La huella de 8 cifras de un id con la que se comparan los chats (ble_sync.js) y se apunta lo que escribí (vault_mios.js, F-24)
function _fnv(s) { var h = 0x811c9dc5; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h >>> 0; }
export function syncFp(id) { return ('0000000' + _fnv(String(id)).toString(16)).slice(-8); }
