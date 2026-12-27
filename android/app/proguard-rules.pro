# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Uncomment this to preserve the line number information for
# debugging stack traces.
#-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

# 27-12 (tienda, FALTA 12): lo que hay que guardar cuando se reduzca el código (R8). HOY NO HACE NADA: minifyEnabled sigue en false.
# Al activarlo: solo quitar lo que no se usa, sin cambiar nombres ni optimizar, y sin shrinkResources (hay recursos buscados por nombre).
# Que no falte nada lo comprueba tools/codigo_dentro.py en el CI.
-dontobfuscate
-dontoptimize
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,SourceFile,LineNumberTable

# Los plugins de Capacitor: se cargan por el nombre de capacitor.plugins.json y sus métodos se buscan por la anotación
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keep class * extends com.getcapacitor.Plugin { *; }

# Tor: libtor.so busca por su nombre estos campos y métodos; sin ellos Tor no arranca
-keep class org.torproject.jni.** { *; }
-keep class net.freehaven.tor.control.** { *; }

# Fotos AVIF: métodos que pone libcoder.so
-keepclasseswithmembers,includedescriptorclasses class com.radzivon.bartoshyk.avif.coder.** { native <methods>; }
