# Native Pulse for iPhone

Pulse opens the front and rear cameras in one AVFoundation MultiCam session. The front camera feeds a 52×52 color optical grid. The rear camera looks at that grid on the mirrored TV and passes the camera image through Pulse's calibrated optical decoder. The app bundles the codec and interface locally and does not use the desktop server.

## Install and try on an iPhone

1. Open [Pulse.xcodeproj](Pulse.xcodeproj) from a checkout of the full repository in Xcode on a Mac. The build bundles the shared codec and CSS from the checkout.
2. Select the Pulse target in **Signing & Capabilities** and choose your development team. If Xcode reports the bundle identifier is unavailable for that team, set a unique identifier.
3. Select your physical iPhone and run the Pulse scheme. The app targets iOS 17 or later and checks if the phone supports the selected front/rear camera pair. The simulator cannot test camera capture.
4. Allow camera access. On the iPhone, turn on **Screen Mirroring** from Control Center and select the TV. Return to Pulse, tap **Start both cameras**, and aim the rear camera at the complete TV grid.
5. The front preview, rear preview, and decoded image appear beside the grid. Scroll below for the send rate and received FPS.

The sender starts at 20 grid updates per second. Once a TV is connected, the playback rate depends on camera exposure, AirPlay, TV processing, and optical decoding. Check both live previews and the received image during a real test. No camera frames are sent to a network server by the app.

## Build check

On a Mac with Xcode:

```sh
xcodebuild -project ios/Pulse.xcodeproj -scheme Pulse -destination 'generic/platform=iOS' CODE_SIGNING_ALLOWED=NO build
```

A device build without signing checks compilation only. Test both cameras and mirroring with a signed build on the iPhone.
