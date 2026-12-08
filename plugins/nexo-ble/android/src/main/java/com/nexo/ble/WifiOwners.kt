package com.nexo.ble

// Arreglos 3247 (zona 6): UN solo WifiLock («nexo:net») para todo el proceso, con dueños contados. Antes la app (wifiLockHold) y la
// escucha sin la app (NetBgHome.wifiHold) tenían cada una el suyo con la misma etiqueta, y el de la app no se soltaba al destruirse la
// actividad (ni se cancelaba el «tomarlo a los 3 s» de goBackground): la Wi-Fi quedaba despierta a alta potencia sin nadie que la
// usara. Aquí solo la cuenta (pura, probada en JVM: WifiOwnersTest); quién toma y suelta el lock de verdad es WifiShared.
internal class WifiOwners {
    enum class Act { ACQUIRE, RELEASE, NONE }
    private val owners = LinkedHashSet<String>()

    @Synchronized fun hold(owner: String, on: Boolean): Act {
        val before = owners.isNotEmpty()
        if (on) owners.add(owner) else owners.remove(owner)
        val after = owners.isNotEmpty()
        return when {
            !before && after -> Act.ACQUIRE
            before && !after -> Act.RELEASE
            else -> Act.NONE
        }
    }
    @Synchronized fun who(): Set<String> = owners.toSet()
}
