# Pulse V5 — encrypted optical video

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
