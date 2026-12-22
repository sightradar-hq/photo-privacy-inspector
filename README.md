# Photo Privacy Inspector

A free, open-source Chrome and Edge extension. Right-click any image on the web to see what the file gives away, then save a safe copy.

- **EXIF viewer:** camera, lens, serial number, date taken, editing software, owner and copyright fields, plus every other metadata field.
- **GPS check:** shows the coordinates stored in the photo. A map link opens only if you click it; no map is loaded before that.
- **Face count on your device:** finds faces with a small model bundled in the extension, including small faces in group photos.
- **Save without metadata:** removes EXIF, GPS, XMP, IPTC and comments. For JPEG, PNG and WebP the picture data is copied as is, so there is no quality loss. The saved file is re-read to check nothing is left.
- **Blur faces and save:** a soft blur in the shape of the face, pixel blocks or a black box. Hair and background stay sharp. For a sensitive photo use the black box, which keeps nothing of the covered area, or Pixelate. Add, move, resize or delete boxes by hand before you save.
- **Screenshot mode:** click the toolbar button (or "Blur faces in a screenshot of this page") to capture the visible tab, cover the faces and download a PNG. It needs no site permission.

Runs on your device. Photos are not uploaded anywhere. There is no account, no analytics and no remote code. To check it yourself, open DevTools on the extension's window, then the Network tab: the only network request is the download of the image you chose.

![Inspecting a photo: EXIF, GPS and faces](listing/images/1-inspect-exif-gps-faces.png)

## Install

- Chrome Web Store and Edge Add-ons: listings are being prepared.
- From source: download `photo-privacy-inspector-chrome-<version>.zip` from [Releases](https://github.com/sightradar-hq/photo-privacy-inspector/releases), unzip it, open `chrome://extensions`, turn on Developer mode, and click **Load unpacked** on the unzipped folder. Edge: `edge://extensions`, same steps.

## Permissions, and why

| Permission | Why |
|---|---|
| `contextMenus` | Adds "Inspect photo privacy" to the right-click menu on images, and "Blur faces in a screenshot of this page". |
| `activeTab` | Lets screenshot mode capture the tab you are on, only after you click the menu item or the toolbar button. After a right-click on an image it also lets the extension read images hosted by that page's own site. |
| Optional: access to one site (`http://*/*`, `https://*/*`, asked per site) | Some images are hosted by another site that does not let extensions read its files. When that happens, the window asks you to allow reading images from that one site. Nothing is requested at install. You can remove it any time in the extension's details. |

No `<all_urls>` at install, no content scripts, no `downloads` permission (files are saved with a normal download link), no storage of your images.

## How it works

- `src/background.js`: menu items and the toolbar button. It opens the inspector window and hands it the image address or a screenshot through memory, so neither ends up in the browser history.
- `src/inspector.js`: downloads the image bytes, reads metadata with [exifr](https://github.com/MikeKovarik/exifr), draws the editor, and saves files.
- Lossless metadata removal for JPEG, PNG and WebP comes from face-kit (`vendor/face-kit/lossless.js`). Other formats are re-saved by the browser as PNG; an animated picture keeps only its first frame.
- `src/lib/detect.worker.js`: face detection in a module worker with [face-kit](https://github.com/sightradar-hq/face-kit) (MIT): YuNet on overlapping tiles plus BlazeFace full-range, merged, so small faces in group photos are found. The WASM runtimes and models are bundled.
- `src/lib/net-guard.js`: MediaPipe 1.5.0 (inside face-kit) contains a usage logger that would post metrics to a Google endpoint. The build patches its address out of the bundle, face-kit's own guard blocks it, and this guard blocks every request from the detection worker that is not the extension's own files.

Limits: images that exist only inside a page (`blob:` addresses, some chat and photo apps), CSS background images and videos have no file the extension can read. Use the screenshot mode for those.

No cover is a promise that nobody can recognise a person: hair, clothes and the place can still give someone away. Check every photo before you share it.

Faces can be missed when they are tiny, turned away or covered. Always look over the photo and add a box by hand where needed.

## Build and test

```sh
npm install
npm run package          # copies vendor files, builds dist/*.zip for Chrome and Edge
python3 tests/fixtures/make_fixtures.py   # test photos (needs Pillow and piexif)
npm test                 # unit tests + headless Chromium end-to-end tests
```

The end-to-end tests load the built extension in headless Chromium and cover the right-click flow, metadata read and removal (re-read on the saved file), face blur on sample photos, box editing, screenshot mode, the per-site permission prompt, a page with 50 images, 12 MP photos, and a network check: Chromium's net log must show no request from the extension other than the image download. `scripts/ci-test.sh` runs the whole set on a Linux machine. `tests/native/native.mjs` uses real right-clicks and the browser's own permission dialogs on a virtual screen, in Chromium 116 (the oldest supported version), current Chromium and Microsoft Edge. Results: [listing/TEST-EVIDENCE.md](listing/TEST-EVIDENCE.md).

Test photos are synthetic faces; none of the people exist.

## Doing this at scale

The extension is for a few photos. For a whole folder, the free [batch tool on sightradar.com](https://sightradar.com/tools/blur-face?utm_source=tool&utm_medium=chrome-extension&utm_campaign=readme) blurs faces in your browser. For accuracy at scale, finding a person across a whole photo collection, and automation, use the [SightRadar face recognition API](https://sightradar.com/?utm_source=tool&utm_medium=chrome-extension&utm_campaign=readme).

## Licence

MIT, see [LICENSE](LICENSE). Third-party components and their licences are listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Made by the SightRadar team.
