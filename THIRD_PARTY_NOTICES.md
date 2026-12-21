# Third-party software in this extension

| Component | Version | Licence | Where |
|---|---|---|---|
| MediaPipe Tasks Vision (`@mediapipe/tasks-vision`), JS bundle and WASM | 1.5.0 | Apache-2.0 | `vendor/mediapipe/` (LICENSE and NOTICE included) |
| BlazeFace short-range face detector model (`blaze_face_short_range.tflite`, float16, v1) | 1 | Apache-2.0 | `models/` |
| exifr | 7.1.3 | MIT | `vendor/exifr/` (LICENSE included) |

Changes made to MediaPipe's bundle at build time (`scripts/vendor.mjs`):
- its usage-metrics logger address is replaced with an inert `data:` URL, so it never sends anything;
- its default WASM download address (a Google CDN) is removed; the extension always loads its own copy;
- the source-map comment is removed.

The detector model card lists surveillance and identity recognition as out of scope. This extension only counts and covers faces; it does not recognise anyone.
