/** S9 (dueño 16-12 07:40): ¿este contacto se agregó SIN la prueba de cerca? Solo contactos nuevos (s9) y con clave: se agregó de cerca → nearPk = su llave;
 *  si la llave de ahora no es la que se vio de cerca (o nunca hubo prueba) y no la verificaste, el chat avisa. Los contactos anteriores a S9 no se tocan. */
export function sinPruebaCerca(c) {
  return !!(c && c.s9 && c.publicKey && c.nearPk !== c.publicKey && c.verified !== c.publicKey);
}
