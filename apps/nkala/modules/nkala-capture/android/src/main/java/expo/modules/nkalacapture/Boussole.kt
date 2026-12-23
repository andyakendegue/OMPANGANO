package expo.modules.nkalacapture

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import kotlin.math.atan2

/** Azimut de l'axe de la caméra (et non du haut du téléphone) : juste même quand le téléphone est tenu debout. Nord magnétique (environ un degré d'écart au Gabon). */
internal class Boussole(private val envoyer: (Double, Int) -> Unit) : SensorEventListener {
  private var capteurs: SensorManager? = null
  private val m = FloatArray(9)
  private var dernier = 0L

  fun regler(contexte: Context, actif: Boolean) {
    arreter()
    if (!actif) return
    val s = contexte.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    val v = s.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: return
    capteurs = s
    s.registerListener(this, v, SensorManager.SENSOR_DELAY_UI)
  }
  fun arreter() { capteurs?.unregisterListener(this); capteurs = null }

  override fun onSensorChanged(e: SensorEvent) {
    if (e.timestamp - dernier < 90_000_000L) return
    dernier = e.timestamp
    SensorManager.getRotationMatrixFromVector(m, if (e.values.size > 4) e.values.copyOf(4) else e.values)
    // Repère : x à l'est, y au nord, z en haut. La caméra regarde vers -z du téléphone.
    val a = Math.toDegrees(atan2(-m[2].toDouble(), -m[5].toDouble()))
    envoyer(if (a < 0) a + 360 else a, e.accuracy.coerceIn(0, 3))
  }
  override fun onAccuracyChanged(c: Sensor?, precision: Int) {}
}
