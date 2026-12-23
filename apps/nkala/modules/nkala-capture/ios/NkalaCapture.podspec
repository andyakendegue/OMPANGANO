Pod::Spec.new do |s|
  s.name           = 'NkalaCapture'
  s.version        = '1.0.0'
  s.summary        = 'Capture 360 : position du telephone (ARKit) et profondeur (LiDAR)'
  s.description    = s.summary
  s.license        = 'UNLICENSED'
  s.author         = 'Nkala'
  s.homepage       = 'https://nkala.essaka.engineering'
  s.platforms      = { :ios => '15.1' }
  s.swift_version  = '5.9'
  s.source         = { :path => '.' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.frameworks     = 'ARKit', 'CoreImage', 'AVFoundation', 'CoreMotion'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES', 'SWIFT_COMPILATION_MODE' => 'wholemodule' }
  s.source_files   = '**/*.swift'
end
