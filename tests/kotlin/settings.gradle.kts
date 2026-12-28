// 28-12: Maven Central contestó «429» a las máquinas del CI y dos revisiones salieron rojas sin correr una prueba. Primero su copia oficial (Google); los de siempre, detrás
pluginManagement { repositories { maven("https://maven-central.storage-download.googleapis.com/maven2/"); gradlePluginPortal(); mavenCentral() } }
rootProject.name = "nexo-kotlin-tests"
