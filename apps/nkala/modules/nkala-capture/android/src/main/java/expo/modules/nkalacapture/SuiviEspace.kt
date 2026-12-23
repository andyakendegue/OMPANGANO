package expo.modules.nkalacapture

import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageFormat
import android.graphics.Matrix
import android.graphics.Rect
import android.graphics.YuvImage
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.media.Image
import android.opengl.EGL14
import android.opengl.EGLConfig
import android.opengl.EGLContext
import android.opengl.EGLDisplay
import android.opengl.EGLSurface
import android.opengl.GLES11Ext
import android.opengl.GLES20
import android.os.Handler
import android.os.HandlerThread
import android.util.Base64
import android.view.Surface
import com.google.ar.core.CameraConfig
import com.google.ar.core.CameraConfigFilter
import com.google.ar.core.Config
import com.google.ar.core.Coordinates2d
import com.google.ar.core.Frame
import com.google.ar.core.Session
import com.google.ar.core.TrackingState
import com.google.ar.core.exceptions.CameraNotAvailableException
import com.google.ar.core.exceptions.NotYetAvailableException
import com.google.ar.core.exceptions.SessionPausedException
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import java.io.ByteArrayOutputStream
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/** Image de la caméra copiée hors d'ARCore (l'original doit être rendu aussitôt). */
private class ImageYuv(val l: Int, val h: Int, val nv21: ByteArray)

/**
 * Session ARCore sans affichage : un fil dédié avec un contexte OpenGL hors écran lit les images, les poses et la profondeur.
 * Tous les champs de session ne sont touchés que sur ce fil.
 */
internal class SuiviEspace(private val contexte: Context, private val activite: () -> Activity?, private val longApercu: Int, private val envoyer: (String, Map<String, Any?>) -> Unit) {
  private val fil = HandlerThread("nkala.capture.suivi").apply { start() }
  private val main = Handler(fil.looper)
  private val encodage: ExecutorService = Executors.newSingleThreadExecutor()
  private var session: Session? = null
  private var actif = false
  private var enPause = false
  private var enVol = false
  private var dernierEnvoi = 0L
  private var profondeur = false
  private var capteur = 90
  private val demandes = ArrayList<Pair<Promise, Long>>()
  private var affichage: EGLDisplay = EGL14.EGL_NO_DISPLAY
  private var gl: EGLContext = EGL14.EGL_NO_CONTEXT
  private var surface: EGLSurface = EGL14.EGL_NO_SURFACE
  @Volatile private var ferme = false

  fun demarrer(p: Promise) = poster({ p.reject(CodedException("Capture arrêtée.")) }) {
    try {
      ouvrirGL()
      val t = IntArray(1)
      GLES20.glGenTextures(1, t, 0)
      GLES20.glBindTexture(GLES11Ext.GL_TEXTURE_EXTERNAL_OES, t[0])
      val s = Session(contexte)
      session = s
      choisirCamera(s)
      s.configure(Config(s).apply {
        updateMode = Config.UpdateMode.BLOCKING
        focusMode = Config.FocusMode.AUTO
        planeFindingMode = Config.PlaneFindingMode.DISABLED
        lightEstimationMode = Config.LightEstimationMode.DISABLED
        depthMode = if (profondeur && s.isDepthModeSupported(Config.DepthMode.RAW_DEPTH_ONLY)) Config.DepthMode.RAW_DEPTH_ONLY else Config.DepthMode.DISABLED
        profondeur = depthMode != Config.DepthMode.DISABLED
      })
      s.setCameraTextureName(t[0])
      s.resume()
      actif = true
      main.post(tour)
      p.resolve(null)
    } catch (e: Throwable) {
      fermer()
      p.reject(CodedException(if (e is SecurityException) "L'accès à l'appareil photo est refusé. Autorisez-le dans les réglages du téléphone." else "La caméra n'a pas pu s'ouvrir : ${e.message ?: e.javaClass.simpleName}"))
    }
  }

  fun arreter() { poster { fermer(); ferme = true; encodage.shutdown(); fil.quitSafely() } }
  fun imageAffichee() { poster { enVol = false } }
  fun photo(p: Promise) = poster({ p.reject(CodedException("Capture arrêtée.")) }) {
    if (actif) demandes.add(p to System.currentTimeMillis()) else p.reject(CodedException("Capture arrêtée."))
  }
  fun pause() { poster { if (actif && !enPause) { enPause = true; session?.pause() } } }
  fun reprise() {
    poster {
      if (!actif || !enPause) return@poster
      try { session?.resume(); enPause = false; enVol = false; main.post(tour) } catch (e: CameraNotAvailableException) { erreur("La caméra est utilisée par une autre application.") }
    }
  }

  private fun poster(sinon: () -> Unit = {}, f: () -> Unit) { if (ferme || !main.post(f)) sinon() }
  private fun erreur(m: String) { envoyer("onErreur", mapOf("message" to m)); fermer() }

  private fun fermer() {
    actif = false
    demandes.forEach { it.first.reject(CodedException("Capture arrêtée.")) }
    demandes.clear()
    try { session?.pause() } catch (e: Exception) { }
    session?.close()
    session = null
    if (affichage != EGL14.EGL_NO_DISPLAY) {
      EGL14.eglMakeCurrent(affichage, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_SURFACE, EGL14.EGL_NO_CONTEXT)
      if (surface != EGL14.EGL_NO_SURFACE) EGL14.eglDestroySurface(affichage, surface)
      if (gl != EGL14.EGL_NO_CONTEXT) EGL14.eglDestroyContext(affichage, gl)
      surface = EGL14.EGL_NO_SURFACE; gl = EGL14.EGL_NO_CONTEXT; affichage = EGL14.EGL_NO_DISPLAY
    }
  }

  /** ARCore a besoin d'un contexte OpenGL courant, même sans rien dessiner. */
  private fun ouvrirGL() {
    affichage = EGL14.eglGetDisplay(EGL14.EGL_DEFAULT_DISPLAY)
    val v = IntArray(2)
    check(EGL14.eglInitialize(affichage, v, 0, v, 1)) { "OpenGL indisponible" }
    val c = arrayOfNulls<EGLConfig>(1)
    val n = IntArray(1)
    val choix = intArrayOf(EGL14.EGL_RENDERABLE_TYPE, EGL14.EGL_OPENGL_ES2_BIT, EGL14.EGL_SURFACE_TYPE, EGL14.EGL_PBUFFER_BIT, EGL14.EGL_RED_SIZE, 8, EGL14.EGL_GREEN_SIZE, 8, EGL14.EGL_BLUE_SIZE, 8, EGL14.EGL_NONE)
    check(EGL14.eglChooseConfig(affichage, choix, 0, c, 0, 1, n, 0) && n[0] > 0) { "OpenGL indisponible" }
    gl = EGL14.eglCreateContext(affichage, c[0], EGL14.EGL_NO_CONTEXT, intArrayOf(EGL14.EGL_CONTEXT_CLIENT_VERSION, 2, EGL14.EGL_NONE), 0)
    surface = EGL14.eglCreatePbufferSurface(affichage, c[0], intArrayOf(EGL14.EGL_WIDTH, 1, EGL14.EGL_HEIGHT, 1, EGL14.EGL_NONE), 0)
    check(EGL14.eglMakeCurrent(affichage, surface, surface, gl)) { "OpenGL indisponible" }
  }

  /** Image la plus haute (4:3 de préférence : on voit plus large, donc moins de photos), avec le capteur de profondeur s'il existe. */
  private fun choisirCamera(s: Session) {
    val tous = s.getSupportedCameraConfigs(CameraConfigFilter(s).setFacingDirection(CameraConfig.FacingDirection.BACK))
    val tof = tous.filter { it.depthSensorUsage == CameraConfig.DepthSensorUsage.REQUIRE_AND_USE }
    profondeur = tof.isNotEmpty()
    val c = (tof.ifEmpty { tous }).maxByOrNull {
      val g = it.imageSize
      val carre = abs(g.width.toDouble() / g.height - 4.0 / 3) < 0.05
      min(g.width, 1920).toDouble() + (if (carre && g.width >= 1200) 1000 else 0) - (if (it.fpsRange.upper > 30) 1 else 0)
    }
    if (c != null) s.cameraConfig = c
    val m = contexte.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    capteur = m.getCameraCharacteristics(s.cameraConfig.cameraId).get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 90
  }

  /** Rotation (sens horaire) à donner à l'image du capteur pour qu'elle soit droite à l'écran. */
  private fun rotation(): Int {
    @Suppress("DEPRECATION")
    val ecran = when (activite()?.windowManager?.defaultDisplay?.rotation) { Surface.ROTATION_90 -> 90; Surface.ROTATION_180 -> 180; Surface.ROTATION_270 -> 270; else -> 0 }
    return (capteur - ecran + 360) % 360
  }

  private val tour = object : Runnable {
    override fun run() {
      val s = session ?: return
      if (!actif || enPause) return
      try { image(s, s.update()) }
      catch (e: SessionPausedException) { return }
      catch (e: CameraNotAvailableException) { erreur("La caméra s'est arrêtée."); return }
      catch (e: Exception) { erreur("La capture s'est arrêtée : ${e.message ?: e.javaClass.simpleName}"); return }
      main.post(this)
    }
  }

  private var horodatage = 0L
  private fun image(s: Session, f: Frame) {
    if (f.timestamp == 0L || f.timestamp == horodatage) return
    horodatage = f.timestamp
    val r = rotation()
    val cam = f.camera
    val qualite = if (cam.trackingState == TrackingState.TRACKING) 1 else 0
    // Avant le premier suivi, la pose d'ARCore n'est pas encore dressée à la verticale : la page attend
    if (qualite == 1) dejaSuivi = true
    if (!dejaSuivi) { demandesTropVieilles(); return }
    val p = cam.pose
    val x = p.xAxis; val y = p.yAxis; val z = p.zAxis
    fun neg(v: FloatArray) = FloatArray(3) { -v[it] }
    val (droite, haut) = when (r) { 0 -> x to y; 180 -> neg(x) to neg(y); 270 -> neg(y) to x; else -> y to neg(x) }
    // ARCore : y en haut, z vers l'arrière. Page : z en haut, y devant.
    fun page(v: FloatArray) = listOf(v[0].toDouble(), -v[2].toDouble(), v[1].toDouble())
    val pose = page(droite) + page(haut) + page(neg(z))
    val position = page(p.translation)
    envoyer("onPose", mapOf("p" to pose, "o" to position, "q" to qualite))

    val maintenant = System.currentTimeMillis()
    val photo = demandes.isNotEmpty()
    val attente = maintenant - dernierEnvoi
    if (!photo && !(attente > 55 && (!enVol || attente > 600))) return
    val yuv = try { f.acquireCameraImage().use { copier(it) } } catch (e: NotYetAvailableException) { demandesTropVieilles(); return }
    val corps = optique(f, r)
    if (photo) {
      val promesses = demandes.map { it.first }
      demandes.clear()
      corps["p"] = pose; corps["o"] = position; corps["q"] = qualite
      if (profondeur) corps.putAll(profondeur(f, r, yuv.l, yuv.h))
      encoder({ promesses.forEach { it.reject(CodedException("Photo illisible.")) } }) {
        corps["j"] = jpegPhoto(yuv, r, 1440)
        promesses.forEach { it.resolve(corps) }
      }
    } else {
      enVol = true
      dernierEnvoi = maintenant
      encoder({ imageAffichee() }) { corps["j"] = jpegApercu(yuv, r, longApercu); envoyer("onImage", mapOf("j" to corps["j"], "f" to corps["f"])) }
    }
  }
  private var dejaSuivi = false
  private fun demandesTropVieilles() {
    val limite = System.currentTimeMillis() - 3000
    demandes.filter { it.second < limite }.forEach { it.first.reject(CodedException("Photo indisponible.")); demandes.remove(it) }
  }
  private fun encoder(echec: () -> Unit, f: () -> Unit) {
    try { encodage.execute { try { f() } catch (e: Throwable) { echec() } } } catch (e: java.util.concurrent.RejectedExecutionException) { echec() }
  }

  /** Focale divisée par le grand côté, et écart du centre optique (fraction de l'image, x à droite, y en bas). */
  private fun optique(f: Frame, r: Int): HashMap<String, Any?> {
    val i = f.camera.imageIntrinsics
    val l = i.imageDimensions[0]; val h = i.imageDimensions[1]
    val a = (i.principalPoint[0] / l - 0.5f).toDouble(); val b = (i.principalPoint[1] / h - 0.5f).toDouble()
    val centre = when (r) { 0 -> listOf(a, b); 180 -> listOf(-a, -b); 270 -> listOf(b, -a); else -> listOf(-b, a) }
    return hashMapOf("f" to (i.focalLength[0] / max(l, h)).toDouble(), "c" to centre)
  }

  /** YUV de la caméra → NV21, en respectant les pas de ligne et de pixel de chaque fabricant. */
  private fun copier(im: Image): ImageYuv {
    val l = im.width; val h = im.height
    val out = ByteArray(l * h * 3 / 2)
    val py = im.planes[0].buffer; val pasY = im.planes[0].rowStride
    for (j in 0 until h) { py.position(j * pasY); py.get(out, j * l, l) }
    val u = im.planes[1]; val v = im.planes[2]
    val bu = u.buffer; val bv = v.buffer
    var k = l * h
    for (j in 0 until h / 2) for (i in 0 until l / 2) {
      out[k++] = bv.get(j * v.rowStride + i * v.pixelStride)
      out[k++] = bu.get(j * u.rowStride + i * u.pixelStride)
    }
    return ImageYuv(l, h, out)
  }

  private fun texte(b: Bitmap, qualite: Int): String {
    val o = ByteArrayOutputStream()
    b.compress(Bitmap.CompressFormat.JPEG, qualite, o)
    return Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP)
  }

  /** Photo : pleine définition, redressée. */
  private fun jpegPhoto(y: ImageYuv, r: Int, long: Int): String {
    val o = ByteArrayOutputStream()
    YuvImage(y.nv21, ImageFormat.NV21, y.l, y.h, null).compressToJpeg(Rect(0, 0, y.l, y.h), 95, o)
    val b = BitmapFactory.decodeByteArray(o.toByteArray(), 0, o.size())
    val e = min(1f, long.toFloat() / max(y.l, y.h))
    val d = Bitmap.createBitmap(b, 0, 0, b.width, b.height, Matrix().apply { postScale(e, e); postRotate(r.toFloat()) }, true)
    return texte(d, 92)
  }

  /** Aperçu : on ne lit que les points utiles, déjà tournés (bien plus rapide que décoder l'image entière). */
  private fun jpegApercu(y: ImageYuv, r: Int, long: Int): String {
    val e = min(1f, long.toFloat() / max(y.l, y.h))
    val debout = r == 90 || r == 270
    val w = ((if (debout) y.h else y.l) * e).toInt(); val h = ((if (debout) y.l else y.h) * e).toInt()
    val px = IntArray(w * h)
    val nv = y.nv21; val base = y.l * y.h
    for (j in 0 until h) for (i in 0 until w) {
      val cx = when (r) { 0 -> i * y.l / w; 180 -> y.l - 1 - i * y.l / w; 270 -> y.l - 1 - j * y.l / h; else -> j * y.l / h }
      val cy = when (r) { 0 -> j * y.h / h; 180 -> y.h - 1 - j * y.h / h; 270 -> i * y.h / w; else -> y.h - 1 - i * y.h / w }
      val lu = nv[cy * y.l + cx].toInt() and 255
      val c = base + (cy shr 1) * y.l + (cx and 1.inv())
      val v = (nv[c].toInt() and 255) - 128; val u = (nv[c + 1].toInt() and 255) - 128
      val rr = (lu + ((359 * v) shr 8)).coerceIn(0, 255)
      val gg = (lu - ((88 * u + 183 * v) shr 8)).coerceIn(0, 255)
      val bb = (lu + ((454 * u) shr 8)).coerceIn(0, 255)
      px[j * w + i] = -0x1000000 or (rr shl 16) or (gg shl 8) or bb
    }
    return texte(Bitmap.createBitmap(px, w, h, Bitmap.Config.ARGB_8888), 60)
  }

  /** Distances en millimètres sur 48 × 64 points, dans le sens de l'écran ; 0 = mesure absente ou peu sûre. */
  private fun profondeur(f: Frame, r: Int, l: Int, h: Int): Map<String, Any> {
    val debout = r == 90 || r == 270
    val dw = if (debout) 48 else 64; val dh = if (debout) 64 else 48
    val pts = FloatArray(dw * dh * 2)
    for (j in 0 until dh) for (i in 0 until dw) {
      val u = (i + 0.5f) / dw; val v = (j + 0.5f) / dh
      val a = when (r) { 0 -> u; 180 -> 1 - u; 270 -> 1 - v; else -> v }
      val b = when (r) { 0 -> v; 180 -> 1 - v; 270 -> u; else -> 1 - u }
      pts[(j * dw + i) * 2] = a * l; pts[(j * dw + i) * 2 + 1] = b * h
    }
    // L'image et la carte de profondeur n'ont pas toujours le même cadrage : ARCore fait la correspondance
    val uv = FloatArray(pts.size)
    f.transformCoordinates2d(Coordinates2d.IMAGE_PIXELS, pts, Coordinates2d.TEXTURE_NORMALIZED, uv)
    return try {
      f.acquireRawDepthImage16Bits().use { d ->
        f.acquireRawDepthConfidenceImage().use { s ->
          val pd = d.planes[0]; val ps = s.planes[0]
          val bd = pd.buffer.order(java.nio.ByteOrder.LITTLE_ENDIAN)
          val z = ArrayList<Int>(dw * dh)
          for (k in 0 until dw * dh) {
            val a = uv[2 * k]; val b = uv[2 * k + 1]
            var mm = 0
            if (a in 0f..1f && b in 0f..1f) {
              val x = min(d.width - 1, (a * d.width).toInt()); val y = min(d.height - 1, (b * d.height).toInt())
              val sx = min(s.width - 1, (a * s.width).toInt()); val sy = min(s.height - 1, (b * s.height).toInt())
              val sur = ps.buffer.get(sy * ps.rowStride + sx * ps.pixelStride).toInt() and 255
              if (sur >= 128) mm = bd.getShort(y * pd.rowStride + x * pd.pixelStride).toInt() and 0xFFFF
            }
            z.add(if (mm in 1..19999) mm else 0)
          }
          mapOf("z" to z, "dw" to dw, "dh" to dh)
        }
      }
    } catch (e: NotYetAvailableException) { emptyMap() }
  }
}
