// Pruebas en JVM del código Kotlin del plugin que no depende de Android (cifrado en reposo).
// Uso: cd tests/kotlin && gradle --no-daemon test
plugins { kotlin("jvm") version "2.0.21" }
repositories { mavenCentral() }
dependencies { implementation("org.json:json:20240303"); testImplementation(kotlin("test")); testImplementation("info.guardianproject:jtorctl:0.4.5.7") }
kotlin { jvmToolchain(21) }
sourceSets {

    main { kotlin.srcDir("../../plugins/nexo-ble/android/src/main/java/com/nexo/ble").also { kotlin.include("AtRestStore.kt", "OutboxRitmo.kt", "AtRestManifiesto.kt", "LanHub.kt", "LanBeacon.kt", "UnreadBook.kt", "Secp256k1.kt", "WsClient.kt", "NetBg.kt", "NetBgBackoff.kt", "NetOutbox.kt", "OutboxBle.kt", "GwServe.kt", "OutboxDial.kt", "OutboxRid.kt", "BinFrame.kt", "RidToken.kt", "BigFile.kt", "AccountMove.kt", "BgInbox.kt", "TorOnion.kt", "CallDedupe.kt", "SafeJson.kt", "AdvertisedId.kt", "NativeLog.kt", "WriteRetry.kt", "WritePacing.kt", "WdWarm.kt", "XferAwake.kt", "HapticKinds.kt", "UpdateSpec.kt", "FcmWakePolicy.kt", "NetChange.kt", "BgNotifyPolicy.kt", "NotifAvatars.kt", "ExitReasons.kt", "NativeText.kt", "InviteLink.kt", "SharedText.kt", "ReqNotifyPolicy.kt", "RestartPolicy.kt", "NetBgSaved.kt", "NetBgGrp.kt", "ServerFlapPolicy.kt", "MutedChats.kt", "FocusPolicy.kt", "SinAppCore.kt", "SinAppVida.kt", "HalfOpenPolicy.kt", "SilencedPolicy.kt", "ScanBook.kt", "OpenType.kt", "PayloadNet.kt", "TorRoute.kt", "LinkPreview.kt", "NetChunkSpool.kt", "NetForApp.kt", "RelayPolicy.kt", "RutaCalendario.kt", "RutaElegir.kt", "LinkConf.kt", "LinkFsm.kt", "LinkDial.kt", "LinkCore.kt", "LinkHost.kt", "LinkLp.kt", "LinkMemory.kt", "LinkCap.kt", "EstRegla.kt", "ScanPlan.kt", "ScanHub.kt", "LinkRssi.kt", "ConciertoCore.kt", "WdDecide.kt", "CaminoNuevo.kt", "RxScan.kt", "WifiOwners.kt", "FenixOprfNivel.kt", "VideoPlan.kt") } }
}
tasks.test { testLogging { events("passed", "failed"); showStandardStreams = true; exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL } }
