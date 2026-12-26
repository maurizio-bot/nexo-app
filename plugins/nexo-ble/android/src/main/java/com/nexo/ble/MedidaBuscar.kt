package com.nexo.ble

/**
 * F-165/F-166, medida temporal («Medir para la búsqueda»): lo que sale del número que la persona elige en la hoja de Google es solo si lo hay y
 * si trae país. El número entra aquí y no sale: ni al registro, ni a la app, ni al disco. Pura, sin Android (MedidaBuscarTest).
 */
object MedidaBuscar {
    /** ("elegido" | "cerrada", ¿trae el prefijo del país?) */
    fun numero(n: String?): Pair<String, Boolean> {
        val x = (n ?: "").trim(); if (x.count { it.isDigit() } < 4) return "cerrada" to false
        return "elegido" to x.startsWith("+")
    }
    /** El nombre del fallo y su código. PORQUÉ sin cifras en el nombre: el texto de un error ajeno podría traer el número. */
    fun motivo(nombre: String, codigo: Int): String = (nombre.filter { !it.isDigit() && it != '+' }.trim().take(40) + " " + codigo).trim()
}
