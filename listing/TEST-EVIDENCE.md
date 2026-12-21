# Test evidence (headless Chromium on a Linux box, 22 Dec 2026, version 1.1.0 with face-kit 0.1.0)

`scripts/ci-test.sh`: 8 unit tests and 17 end-to-end tests, all passed. Raw numbers below come from `evidence/metrics.json` of that run.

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
  "detectMs": 111,
  "insideMean": 46.32,
  "outsideMean": 0.49
 },
 "blur:pixelate": {
  "faces": 4,
  "detectMs": 136,
  "insideMean": 29.69,
  "outsideMean": 0.47
 },
 "blur:box": {
  "faces": 4,
  "detectMs": 109,
  "insideMean": 97.68,
  "outsideMean": 0.5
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
     136,
     544,
     176,
     237
    ],
    [
     145,
     135,
     145,
     211
    ],
    [
     570,
     98,
     182,
     260
    ],
    [
     589,
     573,
     192,
     263
    ]
   ],
   "size": "900x900",
   "expected": 4,
   "found": 4,
   "detectMs": 124,
   "openToReadyMs": 364,
   "heapMB": 8
  },
  "face-a-gps.jpg": {
   "boxes": [
    [
     230,
     151,
     299,
     430
    ],
    [
     725,
     15,
     59,
     74
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 2,
   "detectMs": 109,
   "openToReadyMs": 392,
   "heapMB": 8
  },
  "face-b-rotated.jpg": {
   "boxes": [
    [
     216,
     156,
     307,
     415
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 1,
   "detectMs": 98,
   "openToReadyMs": 341,
   "heapMB": 10
  },
  "group-progressive.jpg": {
   "boxes": [
    [
     136,
     544,
     176,
     237
    ],
    [
     145,
     135,
     145,
     211
    ],
    [
     570,
     98,
     182,
     260
    ],
    [
     590,
     572,
     191,
     261
    ]
   ],
   "size": "900x900",
   "expected": 4,
   "found": 4,
   "detectMs": 120,
   "openToReadyMs": 375,
   "heapMB": 8
  },
  "face-a-meta.png": {
   "boxes": [
    [
     229,
     151,
     300,
     430
    ],
    [
     724,
     15,
     60,
     75
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 2,
   "detectMs": 112,
   "openToReadyMs": 358,
   "heapMB": 9
  },
  "face-b-meta.webp": {
   "boxes": [
    [
     215,
     156,
     307,
     414
    ]
   ],
   "size": "800x800",
   "expected": 1,
   "found": 1,
   "detectMs": 118,
   "openToReadyMs": 375,
   "heapMB": 11
  },
  "sky.jpg": {
   "boxes": [],
   "size": "800x600",
   "expected": 0,
   "found": 0,
   "detectMs": 106,
   "openToReadyMs": 369,
   "heapMB": 10
  },
  "mosaic-12mp.jpg": {
   "size": "4000x3000",
   "expected": 192,
   "found": 192,
   "detectMs": 788,
   "openToReadyMs": 1052,
   "recall": 1,
   "extraBoxes": 0,
   "heapMB": 10
  },
  "mosaic-12mp-large-faces.jpg": {
   "size": "4000x3000",
   "expected": 48,
   "found": 57,
   "detectMs": 789,
   "openToReadyMs": 1029,
   "recall": 1,
   "extraBoxes": 9,
   "heapMB": 10
  }
 },
 "page50": {
  "pageLoadMsWithExtension": 60,
  "inspectOpenToReadyMs": {
   "median": 364,
   "p95": 397,
   "max": 467
  },
  "detectMs": {
   "median": 111,
   "p95": 125
  },
  "serviceWorkerHeapMB": null
 },
 "screenshot": {
  "faces": 4,
  "detectMs": 143,
  "insideMean": 46.23,
  "outsideMean": 0
 },
 "network": {
  "requestsSeenInNetLog": 162,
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
