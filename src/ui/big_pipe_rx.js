/**
 * F13a-2 tubería, receptor: llega el h (SHA-256 del .enc) de un archivo grande que se mandó mientras se cifraba ({type:'nexo_act',
 * act:'bh', id, h}, E2E, de quien lo envió). Se guarda en la meta del mensaje (solo si es de tubería, de ese emisor y aún sin h: el
 * primero gana) y se pasa al nativo (bigSetH), que instala el .part si ya estaba entero esperándolo, o lo guarda para cuando acabe
 * de llegar. Si el mensaje aún no llegó, el nativo lo guarda igual (por emisor e id) y la meta lo toma al llegar la oferta.
 */
import { bigBigDe } from './big_file.js';
import { vaultSetMessageFields } from '../vault/vault_manager.js';
import { bigActHOk, bigMergeH } from './big_pipe.js';

function _plugin() { return (typeof window !== 'undefined' && window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.NexoBLE) || null; }
function _nid(x) { return String(x || '').toLowerCase().trim(); } // como big_file.js (el nativo nombra el .part con él)

// d (pruebas): { lookup(from, id), save(from, id, patch), plugin }
export function bigOnActH(senderId, act, d) {
  d = d || {};
  if (!bigActHOk(act)) return Promise.resolve('no válido');
  var from = _nid(senderId), id = String(act.id), h = String(act.h).toLowerCase();
  if (!from) return Promise.resolve('sin emisor');
  var look = d.lookup || bigBigDe, save = d.save || vaultSetMessageFields, pl = d.plugin || _plugin();
  return Promise.resolve(look(from, id)).catch(function() { return null; }).then(function(r) {
    if (r && r.own) return 'propio';
    if (r && r.big && r.big.bp !== 1) return 'no es de tubería'; // i18n-ok: motivo de registro
    if (r && r.big && r.big.h) return 'ya tenía h';
    var nb = r && r.big ? bigMergeH(r.big, h) : null;
    var guardar = nb ? Promise.resolve(save(from, id, { metaMerge: { big: nb } })).catch(function() {}) : Promise.resolve();
    return guardar.then(function() {
      if (!pl || typeof pl.bigSetH !== 'function') return nb ? 'guardado' : 'sin oferta aún';
      return Promise.resolve(pl.bigSetH({ id: id, from: from, h: h })).catch(function() {}).then(function() { return nb ? 'guardado' : 'sin oferta aún'; });
    });
  });
}
