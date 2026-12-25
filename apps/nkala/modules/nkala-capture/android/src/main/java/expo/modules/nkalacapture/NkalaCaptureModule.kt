package expo.modules.nkalacapture

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.view.WindowManager
import com.google.ar.core.ArCoreApk
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * Capture 360° sur Android : ARCore suit la position du téléphone au centimètre ; un capteur de profondeur (ToF), s'il existe,
 * mesure la distance des objets. Même interface et même repère que la version iPhone (ios/NkalaCaptureModule.swift).
 * Rien n'est enregistré ni envoyé hors du téléphone (aucune ancre Cloud).
 */
class NkalaCaptureModule : Module() {
  private val contexte: Context get() = appContext.reactContext ?: throw CodedException("Application fermée.")
  private var suivi: SuiviEspace? = null
  private var longApercu = 640
  private val boussole = Boussole { a, q -> sendEvent("onNord", mapOf("a" to a, "q" to q)) }
  private var boussoleVoulue = false
  private val marche = Marche { nom, corps -> sendEvent(nom, corps) }
  private var marcheVoulue = false
  private fun ecranAllume(actif: Boolean) {
    val a = appContext.currentActivity ?: return
    a.runOnUiThread { if (actif) a.window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) else a.window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
  }

  /** Un capteur de profondeur à l'arrière : l'équivalent du LiDAR (la profondeur calculée par mouvement est trop imprécise ici). */
  private fun profondeur(): Boolean = try {
    val m = contexte.getSystemService(Context.CAMERA_SERVICE) as CameraManager
    m.cameraIdList.any { id ->
      val c = m.getCameraCharacteristics(id)
      c.get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_BACK &&
        c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES)?.contains(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES_DEPTH_OUTPUT) == true
    }
  } catch (e: Exception) { false }

  override fun definition() = ModuleDefinition {
    Name("NkalaCapture")
    Events("onPose", "onImage", "onErreur", "onNord", "onMarche", "onAltitude")

    // Le premier appel lance la vérification de Google ; « verification » = réponse pas encore connue
    Function("etat") {
      val d = try { ArCoreApk.getInstance().checkAvailability(contexte) } catch (e: Exception) { ArCoreApk.Availability.UNKNOWN_ERROR }
      mapOf(
        "suivi" to (d == ArCoreApk.Availability.SUPPORTED_INSTALLED),
        "verification" to d.isTransient,
        "installer" to (d == ArCoreApk.Availability.SUPPORTED_NOT_INSTALLED || d == ArCoreApk.Availability.SUPPORTED_APK_TOO_OLD),
        "lidar" to profondeur()
      )
    }
    // Ouvre la fiche « Services Google Play pour la RA » (demande du système) ; vrai si déjà installé
    AsyncFunction("installer") {
      val a = appContext.currentActivity ?: throw CodedException("Application en arrière-plan.")
      ArCoreApk.getInstance().requestInstall(a, true) == ArCoreApk.InstallStatus.INSTALLED
    }.runOnQueue(expo.modules.kotlin.functions.Queues.MAIN)

    AsyncFunction("demarrer") { promise: Promise ->
      suivi?.arreter()
      val s = SuiviEspace(contexte, { appContext.currentActivity }, longApercu) { nom, corps -> sendEvent(nom, corps) }
      suivi = s
      s.demarrer(promise)
    }
    AsyncFunction("arreter") { suivi?.arreter(); suivi = null }
    Function("imageAffichee") { suivi?.imageAffichee() }
    // Explorateur : grand côté de l'aperçu (800 au plus, redressé point par point), puis direction de la caméra par rapport au nord
    Function("apercu") { long: Int -> longApercu = long.coerceIn(320, 800) }
    Function("boussole") { actif: Boolean -> boussoleVoulue = actif; boussole.regler(contexte, actif) }
    // Guide des espaces marchands : direction de marche et accélération verticale (« onMarche »), écran gardé allumé
    Function("marche") { actif: Boolean -> marcheVoulue = actif; marche.regler(contexte, actif); ecranAllume(actif) }
    // Baromètre, pendant un changement d'étage seulement (« onAltitude » : mètres depuis le départ). Faux : pas de baromètre
    Function("altitude") { actif: Boolean -> marche.reglerAltitude(contexte, actif) }
    AsyncFunction("photo") { promise: Promise ->
      val s = suivi
      if (s == null) promise.reject(CodedException("Capture arrêtée.")) else s.photo(promise)
    }
    // Un seul programme peut tenir la caméra : elle est rendue dès que l'application passe à l'arrière-plan
    OnActivityEntersBackground { suivi?.pause(); if (boussoleVoulue) boussole.regler(contexte, false); if (marcheVoulue) marche.regler(contexte, false) }
    OnActivityEntersForeground { suivi?.reprise(); if (boussoleVoulue) boussole.regler(contexte, true); if (marcheVoulue) marche.regler(contexte, true) }
    OnDestroy { boussole.arreter(); marche.arreter(); appContext.reactContext?.let { marche.reglerAltitude(it, false) }; suivi?.arreter(); suivi = null }
  }
}
