package com.nexo.ble

/**
 * F-166: el número que la persona escoge en la hoja de Google, tal como lo dé el teléfono: con «+» o sin él. Aquí solo se limpia; la forma única la
 * saca la app (src/core/numero.js), la misma para quien busca. Pura, sin Android (BuscaNumeroTest).
 */
object BuscaNumero {
    /** Cifras, y «+» si venía delante; null = no es un número. PORQUÉ el tope: 15 cifras como mucho en el mundo, más lo que se añade al marcar. */
    fun crudo(n: String?): String? {
        val x = (n ?: "").trim(); if (x.length > 60) return null
        val c = x.mapNotNull { Character.digit(it, 10).takeIf { d -> d >= 0 } }.joinToString("")
        return if (c.length !in 7..20) null else if (x[0] == '+' || x[0] == '\uFF0B') "+$c" else c
    }
}
