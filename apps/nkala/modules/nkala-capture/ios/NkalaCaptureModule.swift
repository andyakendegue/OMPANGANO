import ARKit
import AVFoundation
import CoreImage
import CoreMotion
import ExpoModulesCore

/// Capture 360° : ARKit suit la position du téléphone au centimètre ; le LiDAR, s'il existe, mesure la distance des objets.
/// Les images et les poses partent vers la page de capture (pageCapture360.ts). Rien n'est enregistré ni envoyé hors du téléphone.
/// Repère de la page : x à droite, y devant, z en haut. Une pose = axes droite, haut et avant de l'image (9 nombres).
public class NkalaCaptureModule: Module {
  private lazy var suivi = SuiviEspace { [weak self] nom, corps in self?.sendEvent(nom, corps) }

  private lazy var boussole = Boussole { [weak self] a, q in self?.sendEvent("onNord", ["a": a, "q": q]) }

  private lazy var marche = Marche { [weak self] nom, corps in self?.sendEvent(nom, corps) }

  public func definition() -> ModuleDefinition {
    Name("NkalaCapture")
    Events("onPose", "onImage", "onErreur", "onNord", "onMarche", "onAltitude")

    Function("etat") { () -> [String: Bool] in
      ["suivi": ARWorldTrackingConfiguration.isSupported, "lidar": SuiviEspace.lidar]
    }
    AsyncFunction("demarrer") { (promise: Promise) in
      AVCaptureDevice.requestAccess(for: .video) { ok in
        DispatchQueue.main.async {
          guard ok else { promise.reject("CAMERA", "L'accès à l'appareil photo est refusé. Autorisez-le dans les réglages du téléphone."); return }
          self.suivi.demarrer()
          promise.resolve(nil)
        }
      }
    }
    AsyncFunction("arreter") { self.suivi.arreter() }.runOnQueue(.main)
    /// La page a affiché l'image précédente : on peut envoyer la suivante.
    Function("imageAffichee") { self.suivi.imageAffichee() }
    /// Explorateur : grand côté de l'image d'aperçu (pixels), à régler avant de démarrer.
    Function("apercu") { (long: Int) in self.suivi.reglerApercu(long) }
    /// Direction de la caméra par rapport au nord, dix fois par seconde (« onNord » : a en degrés, q = 0 à 3).
    Function("boussole") { (actif: Bool) in self.boussole.regler(actif) }
    /// Guide des espaces marchands : direction de marche et accélération verticale (« onMarche »), écran gardé allumé.
    Function("marche") { (actif: Bool) in
      self.marche.regler(actif)
      DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = actif }
    }
    /// Baromètre, pendant un changement d'étage seulement (« onAltitude » : mètres depuis le départ). Faux : pas de baromètre.
    Function("altitude") { (actif: Bool) -> Bool in self.marche.reglerAltitude(actif) }
    AsyncFunction("photo") { (promise: Promise) in self.suivi.photo(promise) }
    OnDestroy { self.boussole.regler(false); self.marche.regler(false); _ = self.marche.reglerAltitude(false); DispatchQueue.main.async { UIApplication.shared.isIdleTimerDisabled = false }; let s = self.suivi; DispatchQueue.main.async { s.arreter() } }
  }
}

/// Azimut de l'axe de la caméra (et non du haut du téléphone) : juste même quand le téléphone est tenu debout.
final class Boussole {
  private let envoyer: (Double, Int) -> Void
  private let mouvement = CMMotionManager()
  private let file = OperationQueue()
  init(envoyer: @escaping (Double, Int) -> Void) { self.envoyer = envoyer; file.maxConcurrentOperationCount = 1 }

  func regler(_ actif: Bool) {
    mouvement.stopDeviceMotionUpdates()
    guard actif, mouvement.isDeviceMotionAvailable else { return }
    // Le nord vrai demande la position ; sinon le nord magnétique (environ un degré d'écart au Gabon)
    lancer(CMMotionManager.availableAttitudeReferenceFrames().contains(.xTrueNorthZVertical) ? .xTrueNorthZVertical : .xMagneticNorthZVertical)
  }
  private func lancer(_ repere: CMAttitudeReferenceFrame) {
    guard CMMotionManager.availableAttitudeReferenceFrames().contains(repere) else { return }
    mouvement.deviceMotionUpdateInterval = 0.1
    mouvement.startDeviceMotionUpdates(using: repere, to: file) { [weak self] d, erreur in
      guard let self else { return }
      if d == nil, erreur != nil, repere == .xTrueNorthZVertical {
        DispatchQueue.main.async { guard self.mouvement.isDeviceMotionActive else { return }; self.mouvement.stopDeviceMotionUpdates(); self.lancer(.xMagneticNorthZVertical) }
        return
      }
      guard let d else { return }
      // Repère : x au nord, y à l'ouest, z en haut. La caméra regarde vers -z du téléphone.
      let r = d.attitude.rotationMatrix
      let a = atan2(r.m32, -r.m31) * 180 / .pi
      self.envoyer(a < 0 ? a + 360 : a, max(0, Int(d.magneticField.accuracy.rawValue) + 1))
    }
  }
}

/// Marche en intérieur, sans caméra : 50 mesures par seconde, envoyées par paquets de 10. Rien n'est enregistré ; les pas sont
/// comptés par la page (packages/noyau/src/espaces.ts, CompteurPas).
final class Marche {
  private let envoyer: (String, [String: Any]) -> Void
  private let mouvement = CMMotionManager()
  private let altimetre = CMAltimeter()
  private let file = OperationQueue()
  private var paquet: [Double] = []
  init(envoyer: @escaping (String, [String: Any]) -> Void) { self.envoyer = envoyer; file.maxConcurrentOperationCount = 1 }

  func regler(_ actif: Bool) {
    mouvement.stopDeviceMotionUpdates()
    file.addOperation { self.paquet = [] }
    guard actif, mouvement.isDeviceMotionAvailable, CMMotionManager.availableAttitudeReferenceFrames().contains(.xMagneticNorthZVertical) else { return }
    mouvement.deviceMotionUpdateInterval = 0.02
    mouvement.startDeviceMotionUpdates(using: .xMagneticNorthZVertical, to: file) { [weak self] d, _ in
      guard let self, let d else { return }
      let g = d.gravity, a = d.userAcceleration
      self.paquet.append(-(a.x * g.x + a.y * g.y + a.z * g.z) * 9.81)
      guard self.paquet.count >= 10 else { return }
      // Direction de marche : haut du téléphone et dos du téléphone réunis, juste à plat comme debout
      let r = d.attitude.rotationMatrix
      let cap = atan2(r.m32 - r.m22, r.m21 - r.m31) * 180 / .pi
      self.envoyer("onMarche", ["a": cap < 0 ? cap + 360 : cap, "q": max(0, Int(d.magneticField.accuracy.rawValue) + 1), "v": self.paquet])
      self.paquet = []
    }
  }

  func reglerAltitude(_ actif: Bool) -> Bool {
    altimetre.stopRelativeAltitudeUpdates()
    // iOS ferme l'application si l'explication manque dans Info.plist
    guard actif, CMAltimeter.isRelativeAltitudeAvailable(), Bundle.main.object(forInfoDictionaryKey: "NSMotionUsageDescription") != nil else { return false }
    altimetre.startRelativeAltitudeUpdates(to: file) { [weak self] d, _ in
      if let d { self?.envoyer("onAltitude", ["h": d.relativeAltitude.doubleValue]) }
    }
    return true
  }
}

final class SuiviEspace: NSObject, ARSessionDelegate {
  static var lidar: Bool { ARWorldTrackingConfiguration.supportsFrameSemantics(.sceneDepth) }

  private let envoyer: (String, [String: Any]) -> Void
  private let session = ARSession()
  private let file = DispatchQueue(label: "nkala.capture.suivi")
  private let encodage = DispatchQueue(label: "nkala.capture.images", qos: .userInitiated)
  private let contexte = CIContext(options: [.cacheIntermediates: false])
  // Lus et modifiés sur `file` seulement
  private var actif = false
  private var enVol = false
  private var dernierEnvoi: TimeInterval = 0
  private var longApercu: CGFloat = 640
  private var demandes: [Promise] = []
  private var ecran: UIInterfaceOrientation = .portrait

  init(envoyer: @escaping (String, [String: Any]) -> Void) {
    self.envoyer = envoyer
    super.init()
    session.delegate = self
    session.delegateQueue = file
  }

  func demarrer() {
    let c = ARWorldTrackingConfiguration()
    c.worldAlignment = .gravity
    c.planeDetection = []
    if Self.lidar { c.frameSemantics = .sceneDepth }
    lireEcran()
    NotificationCenter.default.removeObserver(self)
    NotificationCenter.default.addObserver(self, selector: #selector(ecranTourne), name: UIDevice.orientationDidChangeNotification, object: nil)
    file.async { self.actif = true; self.enVol = false; self.dernierEnvoi = 0 }
    session.run(c, options: [.resetTracking, .removeExistingAnchors])
  }

  func arreter() {
    NotificationCenter.default.removeObserver(self)
    session.pause()
    file.async {
      self.actif = false
      self.demandes.forEach { $0.reject("ARRET", "Capture arrêtée.") }
      self.demandes = []
    }
  }

  func reglerApercu(_ long: Int) { file.async { self.longApercu = CGFloat(min(1280, max(320, long))) } }
  func imageAffichee() { file.async { self.enVol = false } }
  func photo(_ p: Promise) { file.async { if self.actif { self.demandes.append(p) } else { p.reject("ARRET", "Capture arrêtée.") } } }

  @objc private func ecranTourne() { DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { self.lireEcran() } }
  private func lireEcran() {
    let scene = UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first { $0.activationState != .background }
    let o = scene?.interfaceOrientation ?? .portrait
    file.async { self.ecran = o == .unknown ? .portrait : o }
  }

  func session(_ session: ARSession, didUpdate frame: ARFrame) {
    guard actif else { return }
    let o = ecran, m = frame.camera.transform
    var qualite = 0
    if case .normal = frame.camera.trackingState { qualite = 1 }
    let x = m.columns.0, y = m.columns.1, z = m.columns.2
    let droite: simd_float4, haut: simd_float4
    switch o {
    case .landscapeRight: droite = x; haut = y
    case .landscapeLeft: droite = -x; haut = -y
    case .portraitUpsideDown: droite = -y; haut = x
    default: droite = y; haut = -x
    }
    // ARKit : y en haut, z vers l'arrière. Page : z en haut, y devant.
    func page(_ v: simd_float4) -> [Double] { [Double(v.x), Double(-v.z), Double(v.y)] }
    let pose = page(droite) + page(haut) + page(-z), position = page(m.columns.3)
    envoyer("onPose", ["p": pose, "o": position, "q": qualite])

    if !demandes.isEmpty {
      let promesses = demandes
      demandes = []
      var r = optique(frame.camera, o)
      r["p"] = pose; r["o"] = position; r["q"] = qualite
      if let d = frame.sceneDepth { profondeur(d, o).forEach { r[$0.key] = $0.value } }
      let image = frame.capturedImage
      encodage.async {
        guard let j = self.jpeg(image, o, 1440, 0.9) else { promesses.forEach { $0.reject("IMAGE", "Photo illisible.") }; return }
        r["j"] = j
        promesses.forEach { $0.resolve(r) }
      }
      return
    }
    // Aperçu : 24 images par seconde au plus, une seule en route (relance si la page n'a pas répondu)
    let attente = frame.timestamp - dernierEnvoi
    if attente > 0.04 && (!enVol || attente > 0.6) {
      enVol = true
      dernierEnvoi = frame.timestamp
      let r = optique(frame.camera, o), image = frame.capturedImage, long = longApercu
      encodage.async {
        guard let j = self.jpeg(image, o, long, 0.55) else { return }
        self.envoyer("onImage", ["j": j, "f": r["f"] ?? 0])
      }
    }
  }

  func session(_ session: ARSession, didFailWithError error: Error) { envoyer("onErreur", ["message": "La caméra s'est arrêtée : \(error.localizedDescription)"]) }
  func sessionShouldAttemptRelocalization(_ session: ARSession) -> Bool { true }

  /// Focale divisée par le grand côté, et écart du centre optique (fraction de l'image, x à droite, y en bas).
  private func optique(_ c: ARCamera, _ o: UIInterfaceOrientation) -> [String: Any] {
    let l = c.imageResolution.width, h = c.imageResolution.height
    let a = Double(CGFloat(c.intrinsics.columns.2.x) / l - 0.5), b = Double(CGFloat(c.intrinsics.columns.2.y) / h - 0.5)
    let centre: [Double]
    switch o {
    case .landscapeRight: centre = [a, b]
    case .landscapeLeft: centre = [-a, -b]
    case .portraitUpsideDown: centre = [b, -a]
    default: centre = [-b, a]
    }
    return ["f": Double(CGFloat(c.intrinsics.columns.0.x) / max(l, h)), "c": centre]
  }

  private func jpeg(_ image: CVPixelBuffer, _ o: UIInterfaceOrientation, _ long: CGFloat, _ qualite: CGFloat) -> String? {
    let sens: CGImagePropertyOrientation
    switch o {
    case .landscapeRight: sens = .up
    case .landscapeLeft: sens = .down
    case .portraitUpsideDown: sens = .left
    default: sens = .right
    }
    let e = min(1, long / CGFloat(max(CVPixelBufferGetWidth(image), CVPixelBufferGetHeight(image))))
    let ci = CIImage(cvPixelBuffer: image).oriented(sens).transformed(by: CGAffineTransform(scaleX: e, y: e))
    let cle = CIImageRepresentationOption(rawValue: kCGImageDestinationLossyCompressionQuality as String)
    return contexte.jpegRepresentation(of: ci, colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!, options: [cle: qualite])?.base64EncodedString()
  }

  /// Distances en millimètres, une mesure sur quatre, dans le sens de l'écran ; 0 = mesure peu sûre.
  private func profondeur(_ d: ARDepthData, _ o: UIInterfaceOrientation) -> [String: Any] {
    let carte = d.depthMap
    guard CVPixelBufferGetPixelFormatType(carte) == kCVPixelFormatType_DepthFloat32 else { return [:] }
    CVPixelBufferLockBaseAddress(carte, .readOnly)
    defer { CVPixelBufferUnlockBaseAddress(carte, .readOnly) }
    guard let base = CVPixelBufferGetBaseAddress(carte) else { return [:] }
    let l = CVPixelBufferGetWidth(carte), h = CVPixelBufferGetHeight(carte), pas = CVPixelBufferGetBytesPerRow(carte)
    var sur: UnsafeMutableRawPointer?, pasSur = 0
    if let c = d.confidenceMap { CVPixelBufferLockBaseAddress(c, .readOnly); sur = CVPixelBufferGetBaseAddress(c); pasSur = CVPixelBufferGetBytesPerRow(c) }
    defer { if let c = d.confidenceMap { CVPixelBufferUnlockBaseAddress(c, .readOnly) } }
    let paysage = o == .landscapeRight || o == .landscapeLeft
    let dw = (paysage ? l : h) / 4, dh = (paysage ? h : l) / 4
    var z = [Int](repeating: 0, count: dw * dh)
    for j in 0..<dh {
      for i in 0..<dw {
        let u = (Double(i) + 0.5) / Double(dw), v = (Double(j) + 0.5) / Double(dh)
        let a: Double, b: Double
        switch o {
        case .landscapeRight: a = u; b = v
        case .landscapeLeft: a = 1 - u; b = 1 - v
        case .portraitUpsideDown: a = 1 - v; b = u
        default: a = v; b = 1 - u
        }
        let x = min(l - 1, Int(a * Double(l))), y = min(h - 1, Int(b * Double(h)))
        if let s = sur, s.load(fromByteOffset: y * pasSur + x, as: UInt8.self) < UInt8(ARConfidenceLevel.medium.rawValue) { continue }
        let m = base.load(fromByteOffset: y * pas + x * 4, as: Float32.self)
        if m.isFinite && m > 0 && m < 20 { z[j * dw + i] = Int(m * 1000) }
      }
    }
    return ["z": z, "dw": dw, "dh": dh]
  }
}
