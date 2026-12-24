/**
 * Sello del nombre: quien escribe a un contacto (que quizá no lo tiene, o ya no) pone junto a su nombre `nf`, hecho con la clave de la pareja sobre el id del
 * mensaje, de quién, para quién y el nombre tal cual va. Quien lo recibe sin tenerlo en sus contactos sabe la clave (la que abrió el mensaje):
 * si no cuadra o falta (versión anterior), la solicitud enseña su Nexbeat ID en vez de un nombre que pudo cambiar un teléfono de en medio.
 */
import { _normId, _getBLEContacts } from './ble_helpers.js';
import { e2eAckTag } from '../vault/e2e_crypto.js';

function campos(id, autor, destino, nombre) { return ['nom', id, _normId(autor), _normId(destino), nombre].join('|'); }

// '' = no se puede. Siempre que se puede, también si ya me tenía: puede haber vuelto a una copia de antes
export function nfPone(id, de, para, nombre) {
  var nx = _normId(para), c = id && nombre && (_getBLEContacts() || []).find(function(x) { return _normId(x.nexoId || x.deviceUUID) === nx; });
  if (!c || !c.publicKey) return Promise.resolve('');
  return e2eAckTag(c.publicKey, campos(id, de, nx, String(nombre))).then(function(s) { return s || ''; }, function() { return ''; });
}

// El que trae lo que va de paso, para volver a ponerlo tal cual
export function nfLee(nf) { return typeof nf === 'string' && /^[A-Za-z0-9+/=]{16}$/.test(nf) ? nf : ''; }
// Nombre corto del primer trozo, sin partir un emoji (al guardarse en el teléfono cambiaría)
export function nomTrozo(f) { var s = (f || 'NEXO').substring(0, 12); return /[\ud800-\udbff]$/.test(s) ? s.substring(0, 11) : s; }

// El nombre si es el que puso quien tiene esa clave; si no, ''
export function nfVale(nf, clave, id, de, yo, nombre) {
  if (!nombre || !id || !clave || typeof nf !== 'string' || nf.length !== 16) return Promise.resolve('');
  return e2eAckTag(clave, campos(id, de, yo, String(nombre))).then(function(s) { return s && s === nf ? String(nombre) : ''; }, function() { return ''; });
}
