# Test evidence (headless Chromium on a Linux box, 22 Dec 2026)

`scripts/ci-test.sh`: 10 unit tests and 17 end-to-end tests, all passed. Raw numbers below come from `evidence/metrics.json` of that run.

```json
{
 "clean:group-gps.jpg": {
  "inBytes": 173401,
  "outBytes": 172561,
  "pixelDiff": 0,
  "status": "Saved group-gps-no-metadata.jpg (copied without re-compressing). Checked: no EXIF, GPS, XMP or IPTC left."
 },
 "clean:group-progressive.jpg": {
  "inBytes": 150075,
  "outBytes": 149235,
  "pixelDiff": 0,
  "status": "Saved group-progressive-no-metadata.jpg (copied without re-compressing). Checked: no EXIF, GPS, XMP or IPTC left."
 },
 "clean:face-b-rotated.jpg": {
  "inBytes": 101940,
  "outBytes": 101136,
  "pixelDiff": 0,
  "status": "Saved face-b-rotated-no-metadata.jpg (copied without re-compressing). Checked: no EXIF, GPS, XMP or IPTC left."
 },
 "clean:face-a-meta.png": {
  "inBytes": 846309,
  "outBytes": 845532,
  "pixelDiff": 0,
  "status": "Saved face-a-meta-no-metadata.png (copied without re-compressing). Checked: no EXIF, GPS, XMP or IPTC left."
 },
 "clean:face-b-meta.webp": {
  "inBytes": 63818,
  "outBytes": 63098,
  "pixelDiff": 0,
  "status": "Saved face-b-meta-no-metadata.webp (copied without re-compressing). Checked: no EXIF, GPS, XMP or IPTC left."
 },
 "blur:blur": {
  "faces": 4,
  "detectMs": 288,
  "insideMean": 42.55,
  "outsideMean": 0.53
 },
 "blur:pixelate": {
  "faces": 4,
  "detectMs": 269,
  "insideMean": 25.4,
  "outsideMean": 0.52
 },
 "blur:box": {
  "faces": 4,
  "detectMs": 275,
  "insideMean": 96.29,
  "outsideMean": 0.56
 },
 "editor": {
  "movedBox": {
   "x": 200,
   "y": 120,
   "w": 120,
   "h": 100
  },
  "insideMean": 142.78683390022624
 },
 "faces": {
  "group-gps.jpg": {
   "boxes": [
    [
     555,
     135,
     221,
     220
    ],
    [
     138,
     167,
     182,
     181
    ],
    [
     128,
     592,
     200,
     200
    ],
    [
     575,
     613,
     200,
     207
    ]
   ],
   "size": "900x900",
   "expected": 4,
   "found": 4,
   "detectMs": 289,
   "openToReadyMs": 556,
   "heapMB": 8
  },
  "face-a-gps.jpg": {
   "boxes": [
    [
     590,
     172,
     55,
     54
    ],
    [
     215,
     226,
     351,
     351
    ],
    [
     42,
     301,
     54,
     54
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 3,
   "detectMs": 273,
   "openToReadyMs": 529,
   "heapMB": 10
  },
  "face-b-rotated.jpg": {
   "boxes": [
    [
     213,
     229,
     348,
     348
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 1,
   "detectMs": 308,
   "openToReadyMs": 534,
   "heapMB": 9
  },
  "group-progressive.jpg": {
   "boxes": [
    [
     506,
     61,
     91,
     91
    ],
    [
     555,
     134,
     221,
     220
    ],
    [
     138,
     168,
     182,
     180
    ],
    [
     128,
     594,
     199,
     198
    ],
    [
     577,
     615,
     200,
     207
    ]
   ],
   "size": "900x900",
   "expected": 4,
   "found": 5,
   "detectMs": 310,
   "openToReadyMs": 589,
   "heapMB": 8
  },
  "face-a-meta.png": {
   "boxes": [
    [
     590,
     172,
     53,
     53
    ],
    [
     215,
     226,
     350,
     350
    ],
    [
     43,
     303,
     52,
     52
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 3,
   "detectMs": 315,
   "openToReadyMs": 523,
   "heapMB": 9
  },
  "face-b-meta.webp": {
   "boxes": [
    [
     211,
     226,
     350,
     350
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 1,
   "detectMs": 307,
   "openToReadyMs": 545,
   "heapMB": 11
  },
  "sky.jpg": {
   "boxes": [],
   "size": "800x600",
   "expected": 0,
   "found": 0,
   "detectMs": 194,
   "openToReadyMs": 495,
   "heapMB": 10
  },
  "mosaic-12mp.jpg": {
   "size": "4000x3000",
   "expected": 192,
   "found": 185,
   "detectMs": 517,
   "openToReadyMs": 823,
   "recall": 0.964,
   "extraBoxes": 0,
   "heapMB": 11
  },
  "mosaic-12mp-large-faces.jpg": {
   "size": "4000x3000",
   "expected": 48,
   "found": 48,
   "detectMs": 513,
   "openToReadyMs": 737,
   "recall": 1,
   "extraBoxes": 0,
   "heapMB": 10
  }
 },
 "page50": {
  "pageLoadMsWithExtension": 103,
  "inspectOpenToReadyMs": {
   "median": 492,
   "p95": 658,
   "max": 693
  },
  "detectMs": {
   "median": 245,
   "p95": 364
  },
  "serviceWorkerHeapMB": null
 },
 "screenshot": {
  "faces": 4,
  "detectMs": 636,
  "insideMean": 41.6,
  "outsideMean": 0
 },
 "network": {
  "requestsSeenInNetLog": 164,
  "extensionRequestsToFixtureServer": 73,
  "extensionRequestsLeavingTheMachine": [],
  "extensionNonGetRequests": [],
  "fixtureServerRequests": 128,
  "fixtureServerUploads": [],
  "browserBackgroundNotFromExtension": [
   "GET http://clients2.google.com/time/1/current (initiator: not an origin)",
   "GET https://www.google.com/async/folae (initiator: not an origin)",
   "POST https://chrome.cloudflare-dns.com/dns-query (initiator: not an origin)",
   "GET https://dns.google/dns-query (initiator: not an origin)"
  ]
 }
}
```
