# Pulse

## Use Pulse in Safari and on your desktop

On the published HTTPS site, open the home page on the desktop to display the Pulse grid. On your iPhone, open `receiver.html`, tap **Start camera**, and aim the rear camera at the full grid, including all four corners. Allow camera access when Safari asks. The hosted pages work without a native app, a certificate profile, or a local server.

## Optical pairing in the local V46 review build

1. Open the receiver on the phone. Add an optional phone name to its pairing QR. On the desktop, tap **Scan phone** and hold the phone screen in front of the desktop webcam.
2. Check that the phone label matches. Select **Decline** if you do not want to allow it.
3. Tap **Start camera** on the phone and point it at the main Pulse grid before the desktop clicks **Allow phone**. The desktop displays that phone's encrypted approval for three seconds, then returns to video. If the phone misses it, select **Hold approval QR until I close it** and click **Resend approval**. Click **Return to video** after the phone shows it was approved.

After both pages load, pairing and video transfer work through the cameras without a network connection. The local review pages must be opened first while you can reach the desktop server. Both pages keep their pairing state in memory until reload.

Each approved device receives the session key encrypted to that phone. The desktop generates a new video key when a phone is removed. Remaining phones can tap **Show pairing QR** again and aim at the grid while the desktop selects **Resend approval** for them. Removing a phone prevents it from decoding later frames, while recordings made with its earlier key remain decodable. The public V38 demo uses the shared development key.

### Publish the two pages

In the repository's **Settings → Pages**, select **GitHub Actions** as the source. Then run **Publish Pulse to GitHub Pages** from Actions on `main`. The deployment contains only the sender, receiver, and their browser assets. GitHub shows the HTTPS URL in the deployment. Private repositories require an eligible GitHub plan, and a Pages site can be publicly accessible even when its source repository is private.

## Local setup and release history

Run start.cmd. It prints the desktop sender and iPhone setup URLs. Existing certificate installation still works. Refresh both apps to load V5.

The sender displays a custom 72 by 72 binary grid with red, green, blue and yellow corner markers. No QR encoder or decoder is loaded. The receiver locates the markers, corrects perspective, samples cells, corrects single-bit errors per 12-bit Hamming codeword, and decrypts the packet. Frames carry 64 by 48 monochrome pixels and a frame number. Full screen, timer, five animations, webcam, live source and held transmitted-frame previews are retained.

## Developer mode

V4 auto-pairs using a public fixed development key. No typing, key controls, or local storage of a secret is used. AES-GCM still detects corrupted packets, but this mode provides no confidentiality or authenticity against anyone with the app code. Do not use it for private data. Restore unique secret-key pairing before production use.

## Stability improvements

Interleave each Hamming codeword across the board, spreading adjacent cell damage over distinct codewords. Refine corner centers at full camera resolution, track small local corner regions after acquisition, and reacquire after repeated failures. Skip already-processed camera timestamps and request 60 fps capture where supported. Image resolution remains 64 by 48. The receiver shows the time since the last new frame during a gap. Protocol metadata is now v4; both ends must refresh together.

## Testing

node test-grid.cjs: real rasterized grid → colored marker detection → cell sampling → authenticated pixel reconstruction; perspective distortion; per-byte single-cell correction; 60 adjacent damaged cells; reduced contrast; tracking reacquisition; fresh nonces; incorrect key and tampering rejection.
node test-timer.cjs: source scenes, exact held transmission preview, startup timing regression.
node test-codec.cjs and node test-numbers.cjs: retained legacy codec tests (legacy formats are not used by the V3 receiver).

The physical iPhone camera link still needs testing. Speed is a target, not a guaranteed received frame rate. Fit all four colored markers in view, use a steady phone, and avoid glare. This fixed-size encrypted grid can be larger than the previously compressed QR for simple scenes; its decoder is simpler but speed improvements must be measured on the phone.

The server exposes only explicitly allowed app files and the public root certificate; .private keys are never served. It listens on 8080 and 8443 until Ctrl+C. Remove the Pulse certificate profile from the phone after testing if no longer needed. Third-party license files remain in vendor and python-libs for retained dependencies.

High-FPS sender test: targets 1–120 fps and Max (one transmission per display callback when encryption is idle). Phase-preserving pacing avoids rounding 24 or 45 fps down to a much lower display divisor. The status shows actual completed send fps, separate from target and phone received fps. No encryption queue builds up. Default stays 3 fps. Color transport is unchanged and not implemented.

V5 adaptive color: optional 8-color (RGB 1 bit/channel) images. Full 64x48 palette pixels are byte-run compressed; if runs fit within 384 bytes they are sent at full resolution. Otherwise the sender averages 2x2 source blocks and packs the resulting 32x24 image at 3 bits/pixel (288 bytes). This is a lossy resolution fallback, not lossless compression of arbitrary video. Monochrome mode remains available. A 3-byte mode/length header raises packet length from 416 to 419 bytes, still fitting inside the unchanged 72x72 grid with the same cell size, markers, error correction, and 800x800 canvas. Refresh both sender and V5 receiver together. Developer pairing remains automatic. Color is enabled by default on the sender. The receiver reports the actual reconstructed dimensions. The timer stays white; animation bands use cyan, magenta, yellow and green.

Fresh checkout: install the HTTPS dependency with `python -m pip install --target python-libs -r requirements.txt`, then run start.cmd. Certificates are generated locally and never committed.

V6 receiver layout: fills the visible Safari viewport with two equally sized video panels, stacked in portrait and side by side in landscape. Controls, compact status, and two-line statistics stay on screen. Respects iPhone safe areas and changing browser toolbar height. No transmission protocol change; only refresh the receiver.

V7 perspective tracking: derive colored-square centers from the intersection of their projected diagonals using a simplified boundary convex hull. Area centroids drift under perspective; these projective centers align the homography more accurately. Relaxed marker aspect-ratio limits allow narrower oblique views. Processing stays within small tracked corner regions; full images are not rectified. Added two stronger oblique acquisition/tracking raster tests. Physical lens distortion, blur and insufficient cell resolution still limit steep viewing angles. FPS targets and grid geometry are unchanged; iPhone timing requires measurement. Refresh the V7 receiver (codec is shared, so refresh sender too for matching cached assets).

V8 camera and lens correction: prefers an explicitly named ultrawide/0.5x camera after permission, or applies 0.5 zoom only if the selected track advertises support. The camera selector lists exposed video devices; Safari may not expose the physical ultrawide lens. No digital imitation of 0.5x is used. A Lens warp coefficient (default zero) calibrates residual radial distortion. Four corner markers are undistorted mathematically before homography estimation, and cell sample coordinates are mapped back into the original camera image. This avoids a full-image resampling pass. Native camera view stays raw. Zero is appropriate when the camera pipeline already corrects distortion. Adjust gradually while watching received FPS; the coefficient is not automatically calibrated. Barrel-distorted raster reconstruction test passes. Real camera selection and speed require iPhone testing.

V9 automatic lens warp: removes manual coefficient entry. Tries the last verified radial setting first and at most one alternate coefficient per camera frame. Candidates cover -0.25 to +0.25 with coarse values first and 0.01 refinement. Accepts and retains a setting only after complete authenticated reconstruction; this is a successful decoding setting rather than a physical lens calibration. After tracking failures, marker acquisition resets without forgetting the correction/search progress. Once locked, a successful frame requires one decode attempt. During acquisition, extra attempts may lower FPS. Synthetic unknown barrel-distortion acquisition and lock reuse tests pass; real iPhone lens behavior and timing remain unverified. Refresh receiver to V9. No optical protocol change.

V10 regression recovery: always try zero radial correction first, then the last verified nonzero setting. Only one additional search candidate is tested every fourth failed frame. Failed candidate trials do not overwrite marker tracking; after two failures the next read reacquires markers from scratch. Added regression test recovering straight-on frames from an incorrect saved lens value and stale corner coordinates. Receiver assets have explicit v10 query strings to avoid mixed cached versions. Physical iPhone fault remains to be verified by user.

V11 test mode: retains 0.5x/ultrawide camera preference, but explicitly disables radial correction and automatic warp search. Receiver calls the normal grid decoder with lens=0. Perspective correction remains active. Label reads Lens warp: off. Refresh receiver to V11. Actual 0.5x lens availability still depends on cameras Safari exposes.

V12 recovery release: restored codec, receiver camera capture, receiver layout, styles, and grid tests from ac7eb94 (V6, before ultrawide and all later warp experiments). Standard rear-camera preference, no forced 0.5x and no radial warp search/correction. Keeps adaptive color, automatic developer pairing and both phone views fitting on screen. Version V12 identifies this rollback; versioned receiver assets force refreshed code. Existing sender high-FPS controls remain compatible.

V13 full RGB option: 24-bit RGB image values, not an 8-color palette. Tries lossless RGB run-length coding at 64x48, then 32x24 and 16x12 averaged resolutions; detailed frames fall back to 12x9 raw RGB (324 bytes). Thus all RGB values are available but spatial detail is adaptive and downsampling is lossy. Grid size, optical format capacity, automatic developer pairing and the restored standard rear camera remain unchanged. Added animated Color gradient test scene. Refresh both ends to V13.

V14 smarter RGB compression: PNG-style Paeth spatial prediction followed by bounded-window LZ dictionary references. Decoder validates reference distances, lengths and exact output size. Tries the prediction codec at each existing adaptive resolution before RGB runs/fallback. No extra visual layer, no larger canvas or cells, no change to packet capacity. Exact 64x48 gradient regression fits in 184 bytes versus 9216 uncompressed RGB bytes; existing fallback was 12x9. This increases retained detail for compressible scenes, not the maximum 64x48 source resolution. Random data still falls back to 12x9. Sender compression adds CPU work; real phone FPS must be measured. Refresh both ends to receiver V14. Camera remains the working pre-warp setup.

Webcam UX: Use webcam requests video only, switches to Full RGB automatically, and shows Webcam - full RGB. Stop webcam or choosing a test scene releases capture. Camera startup errors appear beside the preview rather than being overwritten by transmission status. Browser permission must be allowed on localhost. Receiver V14 remains compatible; camera access and physical webcam fidelity require user testing.

V15 defaults: 45 grid updates/sec, Full RGB, gradient fallback, automatic webcam attempt on page load (browser may require a click/permission). Detailed RGB frames are compressed without reducing resolution and split over up to 25 authenticated grids; receiver only displays complete 64x48 frames. Part hold defaults to 500ms so the camera can read each part. Thus a worst-case 25-part image needs at least 12.5 seconds and may be lost if any part is missed. This is full-resolution transport, not 45 completed RGB video frames/sec; that would exceed this fixed grid link. Part hold can be shortened for faster receivers. No retransmission acknowledgments exist. Both pages must refresh to V15.

Sender update: removed Part hold control and artificial dwell. Every completed send advances to the next multipart packet at the target send cadence. Receiver V15 remains compatible. Full-frame reception still requires all parts; high send rates may outrun the camera and reduce complete image delivery.

V16 defaults to Fast color. Each 32×24 frame is independently encoded in one grid (338 image bytes), with 3-bit luminance using the frame’s brightness range and 4-bit chroma channels shared across 4×4 blocks. With independent frames, missing a grid only drops that image. The 45 FPS target remains selectable and the receiver reports completed images per second. Full RGB multipart remains available. Refresh both pages to use Fast color.

V17 Fast color preserves local brightness detail by storing a separate luminance range for each 8×6 tile. Frames still use one grid at 32×24 with a 368-byte image payload. The receiver can also decode V16 Fast color frames. Refresh both pages for the detail improvement.
V18 defaults to 36 by 27 Detail color and a 35 grid FPS target. Detail color fits each frame in one grid at 383 bytes by sharing chroma across 9 by 9 blocks. The 32 by 24 Fast color option reuses smaller chroma blocks for finer color detail. Refresh both pages for the new mode.

V22 adds Four-level color at 48×40. The 72×72 grid transmits both authenticated halves at once using four brightness levels per cell. Calibration swatches above and below the grid measure the levels and adapt the thresholds to brightness changes. The sender defaults to 30 grid updates per second. Use the receiver FPS counter to measure completed images. Two-grid color and Light color remain available for comparison.

V23 defaults to Square color at 48×48. A center crop uses the camera’s shorter side and scales it to a square. Each image fits into one calibrated four-level grid. The 48×40 rectangular mode remains available. Refresh both pages for V23.

V24 defaults to Richer square color. The 48 by 48 webcam crop uses 4 by 4 chroma blocks instead of 6 by 4, increasing color sample count by 50 percent. The same calibrated four-level grid carries one complete frame at the same 30 FPS send target. Square color stays available for comparison.

V25 adds Square Full RGB as an optional 48 by 48 mode. It preserves each cropped pixel’s 24-bit RGB values, uses lossless compression when smaller, and sends up to ten calibrated four-level grids per image. At 30 received grids per second, a ten-grid image caps playback at three complete images per second before losses. Richer square color remains the one-grid default. Refresh both pages.

V26 defaults to Square RGB palette at 48 by 48. Each 12 by 12 tile gets four RGB565 colors chosen from the source, and each pixel carries its own two-bit palette index. The 704-byte image fits in one calibrated four-level grid. The exact Square Full RGB option remains available for comparison. Refresh both pages.

V27 runs receiving work on fresh video frame callbacks where supported, with animation-frame polling as a fallback. It samples cell centers first and retries with three samples per cell when needed. Error correction avoids per-byte allocations, and the received FPS counter includes recent time spent holding an image. The 48 by 48 palette, grid, and 30 FPS send target are unchanged. Refresh both pages.

V28 restores the V26 camera scheduling, marker tracking, three-sample grid scan, and decoder after a V27 detection regression on the iPhone. The 48 by 48 Square RGB palette mode and its wire format remain supported. Refresh both pages.

V29 adds Detail RGB palette at 52 by 52, with 740 image bytes per grid. It shares palettes across eight regions to fit more pixels without adding grids. Additional left and right brightness references let the receiver adjust its thresholds across each row when the camera sees different brightness on either side. The original center references support earlier senders. The 30 FPS sender target and the 48 by 48 comparison mode are available. Software tests show recovery under simulated uneven lighting; iPhone throughput requires measurement.

V30 defaults to 20 send FPS. Four black alignment marks in the side margins provide an alternate perspective transform when colored-corner decoding fails. The phone keeps the better transform after an authenticated decode and can fall back for older grids. The receiver starts with its normal rear camera. If the browser exposes a specifically named ultrawide camera, the camera menu allows selecting it and returns to the regular rear camera if opening the ultrawide fails. Refresh both pages.

V31 phone and TV sender: open sender.html over the same trusted HTTPS address as the phone receiver. The live source and complete grid share the first screen. Scroll to camera controls, video settings, and transmission statistics. iPhone Screen Mirroring displays this page on the TV. Keep the sender open and scan the mirrored grid using Pulse Receiver on a second device.

V32 one-phone loopback: open sender.html?loopback=1 on trusted HTTPS and mirror the iPhone to the TV. Start both cameras under Controls. The front camera supplies frames and the rear camera reads the mirrored grid using the existing optical decoder. The page reports when a browser ends or mutes either stream. If iOS restricts simultaneous capture, Capture then scan captures and holds a front image, releases the front camera, and scans the mirrored grid with the rear camera on the same page. This fallback is a still-image test. See WebKit issue 264288 for the Safari camera restriction.

V33 one-phone mode shows the front camera, rear camera, and received image beside the square optical grid in landscape. Each camera reports its status and can be tested independently. Live dual capture still depends on WebKit; if Safari interrupts a camera, the front panel shows the last available image when possible. Capture then scan remains available on one iPhone.
