package expo.modules.nkalacapture

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import kotlin.math.atan2

/**
 * Marche en intérieur, sans caméra : direction de marche et accélération verticale, 50 fois par seconde, envoyées par paquets de 10.
 * Rien n'est enregistré ; les pas sont comptés par la page (packages/noyau/src/espaces.ts, CompteurPas). Aucune autorisation demandée.
 */
internal class Marche(private val envoyer: (String, Map<String, Any>) -> Unit) : SensorEventListener {
  private var capteurs: SensorManager? = null
  private var barometre: SensorManager? = null
  private val m = FloatArray(9)
  private var oriente = false
  private var precision = 0
  private val paquet = ArrayList<Double>()
  private var dernier = 0L
  private var depart = Double.NaN
  private val pression = object : SensorEventListener {
    override fun onSensorChanged(e: SensorEvent) {
      val h = SensorManager.getAltitude(SensorManager.PRESSURE_STANDARD_ATMOSPHERE, e.values[0]).toDouble()
      if (depart.isNaN()) depart = h
      envoyer("onAltitude", mapOf("h" to h - depart))
    }
    override fun onAccuracyChanged(c: Sensor?, precision: Int) {}
  }

  fun regler(contexte: Context, actif: Boolean) {
    arreter()
    if (!actif) return
    val s = contexte.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    val rotation = s.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR) ?: return
    val acceleration = s.getDefaultSensor(Sensor.TYPE_LINEAR_ACCELERATION) ?: return
    capteurs = s
    s.registerListener(this, rotation, 20_000)
    s.registerListener(this, acceleration, 20_000)
  }
  fun arreter() { capteurs?.unregisterListener(this); capteurs = null; paquet.clear(); oriente = false }

  fun reglerAltitude(contexte: Context, actif: Boolean): Boolean {
    barometre?.unregisterListener(pression); barometre = null; depart = Double.NaN
    if (!actif) return false
    val s = contexte.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    val p = s.getDefaultSensor(Sensor.TYPE_PRESSURE) ?: return false
    barometre = s
    return s.registerListener(pression, p, SensorManager.SENSOR_DELAY_UI)
  }

  override fun onSensorChanged(e: SensorEvent) {
    if (e.sensor.type == Sensor.TYPE_ROTATION_VECTOR) {
      SensorManager.getRotationMatrixFromVector(m, if (e.values.size > 4) e.values.copyOf(4) else e.values)
      oriente = true; precision = e.accuracy.coerceIn(0, 3)
      return
    }
    // Certains téléphones mesurent bien plus vite que demandé : on garde une mesure toutes les 20 ms
    if (!oriente || e.timestamp - dernier < 17_000_000L) return
    dernier = e.timestamp
    // Repère : x à l'est, y au nord, z en haut
    paquet.add((m[6] * e.values[0] + m[7] * e.values[1] + m[8] * e.values[2]).toDouble())
    if (paquet.size < 10) return
    // Direction de marche : haut du téléphone et dos du téléphone réunis, juste à plat comme debout
    val a = Math.toDegrees(atan2((m[1] - m[2]).toDouble(), (m[4] - m[5]).toDouble()))
    envoyer("onMarche", mapOf("a" to if (a < 0) a + 360 else a, "q" to precision, "v" to paquet.toList()))
    paquet.clear()
  }
  override fun onAccuracyChanged(c: Sensor?, precision: Int) {}
}
