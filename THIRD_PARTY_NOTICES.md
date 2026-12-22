# Third-party software in this extension

| Component | Version | Licence | Where |
|---|---|---|---|
| face-kit (`sightradar-face-kit`) | 0.1.9 | MIT | `vendor/face-kit/face-kit.js`, `vendor/face-kit/lossless.js`, `vendor/face-kit/redact.js` |
| MediaPipe Tasks Vision (bundled in face-kit), JS and WASM | 1.5.0 | Apache-2.0 | `vendor/face-kit/`, `vendor/face-kit/mediapipe/` |
| ONNX Runtime Web (WASM) | 1.31 | MIT | `vendor/face-kit/ort/` |
| YuNet face detector (`yunet_2023mar.onnx`, OpenCV Zoo) | 2023mar | MIT | `vendor/face-kit/models/` |
| BlazeFace full-range face detector (`blaze_face_full_range.tflite`) | 1 | Apache-2.0 | `vendor/face-kit/models/` |
| exifr | 7.1.3 | MIT | `vendor/exifr/` |

Licence texts are in `vendor/face-kit/LICENSES/` and `vendor/exifr/LICENSE`; model details in `vendor/face-kit/MODELS.md`.

Changes made at build time (`scripts/vendor.mjs`):
- MediaPipe's usage-metrics logger address inside `face-kit.js` is replaced with an inert `data:` URL, so it never sends anything (face-kit's network guard blocks it as well);
- MediaPipe's default WASM download address (a Google CDN) is removed; the extension always loads its own copy;
- the source-map comment is removed.

The extension only counts and covers faces; it does not recognise anyone.
