package com.nexo.ble

/**
 * D-3 (dueño 22-12): «Teclado privado». Con la opción puesta, cada campo de escribir de la app le PIDE al teclado que no aprenda de lo que
 * se escribe (IME_FLAG_NO_PERSONALIZED_LEARNING, Android 8+; antes, sin efecto). Es una petición: cada teclado decide si la cumple.
 * Lo lee el WebView de la app (NexoWebView.java) al abrirse el teclado; lo pone el interruptor de Ajustes → Privacidad (setPrivateKeyboard).
 */
object TecladoPrivado {
    private const val NO_APRENDE = 0x1000000 // EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING
    @JvmField @Volatile var on = false
    @JvmStatic fun opciones(ime: Int): Int = if (on) ime or NO_APRENDE else ime
}
