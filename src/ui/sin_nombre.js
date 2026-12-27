/**
 * sin_nombre.js — F-222 (dueño 27-12: «el ID ya no debe de aparecer… cuando aparece alguien o agrego a alguien, ya debe de aparecer el nombre»):
 * lo que se enseña de quien aún no se sabe el nombre. El Nexbeat ID sale solo en la ficha de esa persona (y en mi perfil), nunca como nombre.
 */
import { t } from './i18n.js';
export var ES_ID = /^nx[0-9a-z]{8}$/i;
export function sinNombre() { return t('alguien_nuevo', 'Alguien nuevo'); }
/** El primer nombre que haya (un ID guardado como nombre no lo es: así entraban los contactos sin nombre); si no, «Alguien nuevo». */
export function nombreO() { for (var i = 0; i < arguments.length; i++) { var s = String(arguments[i] || '').trim(); if (s && !ES_ID.test(s)) return s; } return sinNombre(); }
