import com.nexo.ble.BgInbox
import com.nexo.ble.NetBg
import com.nexo.ble.NetChunkSpool
import com.nexo.ble.NetForApp
import java.io.File

// F-73: recoger y confirmar en el acto (la app que lo guarda enseguida), para las pruebas que solo miran qué se entrega
internal fun NetForApp.drain(): List<String> = da().also { guardado(it.red) }.evs
internal fun NetForApp.Companion.drainFile(dir: File): List<String> = daFile(dir).also { guardadoFile(dir, it.red) }.evs
internal fun BgInbox.drain(): List<BgInbox.Item> = da().also { guardado(it.second) }.first
internal fun NetChunkSpool.drain(): List<String> = da().also { guardado(it.second) }.first
internal fun NetBg.drainForApp(): List<String> = daForApp().also { guardadoForApp(it.red, it.trozos) }.evs
