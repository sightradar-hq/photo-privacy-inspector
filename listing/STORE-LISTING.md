# Store listing kit: Chrome Web Store and Edge Add-ons

Everything to paste into the two developer dashboards. Package: `dist/photo-privacy-inspector-chrome-1.1.1.zip` (Chrome) and `dist/photo-privacy-inspector-edge-1.1.1.zip` (Edge); both are built by `npm run package` and attached to the GitHub release.

## Name

`SightRadar Photo Privacy Inspector: EXIF, GPS and face blur` (59 characters; the store limit is 75)

Plain "Photo Privacy Inspector" is already used by an unrelated open-source web app on GitHub, so the store name carries the SightRadar brand. No Chrome Web Store item used the name on 22 Dec 2026.

## Summary (manifest description, 132 characters max)

> Right-click any image to see its EXIF data and GPS location, count faces on your device, then strip metadata or blur faces.

## Category and language

- Chrome Web Store category: **Photos**. Edge Add-ons category: **Photos**.
- Language: English.

## Description

```
See what a photo gives away before you save or share it.

Right-click any image on a web page and choose "Inspect photo privacy". A window shows:
• the GPS position stored in the file, as coordinates, with an OpenStreetMap link you can click (no map loads until you do)
• the camera, lens and serial number, the date taken, the editing software, and owner or copyright fields
• every other EXIF, XMP and IPTC field, in a table
• how many faces are in the photo, found on your device

Then save a safe copy:
• Save without metadata: removes EXIF, GPS, XMP, IPTC and comments. For JPEG, PNG and WebP the picture data is copied as is, so there is no quality loss. The saved file is re-read to check nothing is left.
• Blur faces and save: blur, pixelate or black box. Detected faces are boxed for you; add, move, resize or delete boxes by hand before saving. The copy has no metadata either.

Screenshot mode: click the toolbar button, or right-click a page and choose "Blur faces in a screenshot of this page". The visible part of the tab is captured, faces are found, you adjust the boxes, and you download a PNG. Good for bug reports, slides and social posts.

Private by design
• Runs on your device. Photos are not uploaded anywhere.
• No account, no analytics, no ads, no remote code.
• Minimal permissions: the right-click menu and the current tab when you click. Reading images from a site that blocks extensions needs your OK for that one site, asked only when it happens.
• Open source (MIT): https://github.com/sightradar-hq/photo-privacy-inspector
Check it yourself: open DevTools, then the Network tab. The only request is the image download your browser would make anyway.

Good to know
• Faces can be missed when they are tiny, turned away or covered. Look over the photo and add a box where needed.
• Many social networks remove GPS data when you upload, but personal sites, forums, file shares and messaging downloads often keep it.
• HEIC photos can't be opened by Chrome, so they can't be blurred here.

Many photos at once? The free batch tool at sightradar.com blurs faces and strips GPS from a whole folder in your browser. For accuracy at scale, finding a person across a whole photo collection, and automation, there is the SightRadar face recognition API.

Made by the SightRadar team.
```

## Single purpose statement

```
Shows the privacy-relevant data inside an image (metadata such as GPS location, camera and date, and the faces in it) and saves a copy with that metadata removed or the faces covered.
```

## Permission justifications

| Field | Text to paste |
|---|---|
| `contextMenus` | Adds "Inspect photo privacy (EXIF, GPS, faces)" to the right-click menu on images, and "Blur faces in a screenshot of this page" on pages. These menu items are the extension's main entry points. |
| `activeTab` | Screenshot mode captures the visible part of the current tab with chrome.tabs.captureVisibleTab, only after the user clicks the toolbar button or the menu item. activeTab gives this one-time access without a broad host permission. |
| Optional host permissions (`http://*/*`, `https://*/*`) | Not granted at install. When a user inspects an image from a site that does not allow extensions to read its image files (no CORS header), the extension asks for permission for that one site only (for example https://photos.example.org/*), so it can download that image file and read its metadata on the device. The user can refuse and use screenshot mode instead, and can remove the permission at any time. |
| Remote code | No. All JavaScript and WebAssembly is in the package. The face detection models (YuNet and BlazeFace, via face-kit) are bundled files. |

## Privacy practices tab (Chrome Web Store)

- **What user data do you plan to collect?** Tick nothing. The extension collects no data: no personally identifiable information, health, financial, authentication, personal communications, location, web history, user activity or website content leaves the device.
- Certify all three statements:
  - I do not sell or transfer user data to third parties, outside of the approved use cases.
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
  - I do not use or transfer user data to determine creditworthiness or for lending purposes.
- **Privacy policy URL:** `https://sightradar.com/tools/photo-privacy-inspector#privacy-policy`

## Privacy policy text

Published on the landing page (section "Privacy policy for the extension"). Copy kept here:

```
Photo Privacy Inspector processes images only on your device. When you choose "Inspect photo privacy" on an image, the extension downloads that image from the site that hosts it, the same request your browser makes to show it, and reads its metadata and detects faces inside the extension. Screenshots are taken only when you click the toolbar button or the menu item, held in memory for a few seconds, and never stored or sent.

The extension does not upload images, metadata, face data or screenshots anywhere. It has no analytics, no tracking, no account and no remote code. It stores only your chosen blur style and padding, in the browser's local storage. Files you save go to your own downloads folder.

If you click "Show on OpenStreetMap", the photo's coordinates are sent to openstreetmap.org in that link, because that is what you asked to open. The links to sightradar.com open our website, which has its own privacy policy at https://sightradar.com/privacy.

Questions: privacy@sightradar.com.
```

## Images

All screenshots use synthetic faces (none of these people exist) and made-up metadata.

| File | Size | Use |
|---|---|---|
| `images/1-inspect-exif-gps-faces.png` | 1280x800 | Screenshot 1 |
| `images/2-blur-faces-and-save.png` | 1280x800 | Screenshot 2 |
| `images/3-screenshot-mode-pixelate.png` | 1280x800 | Screenshot 3 |
| `images/4-small-faces-12mp.png` | 1280x800 | Screenshot 4 |
| `images/5-save-without-metadata.png` | 1280x800 | Screenshot 5 |
| `images/promo-small-440x280.png` | 440x280 | Small promo tile (required) |
| `images/promo-marquee-1400x560.png` | 1400x560 | Marquee promo tile (optional) |
| `../src/icons/icon-128.png` | 128x128 | Store icon (Edge: use the same; 300x300 logo below) |

Edge Add-ons also asks for a store logo of at least 300x300: render `assets/icon.svg` (`rsvg-convert -w 300 -h 300 assets/icon.svg -o listing/images/logo-300.png`).

## Links

- Website (homepage URL): `https://sightradar.com/tools/photo-privacy-inspector`
- Support URL: `https://github.com/sightradar-hq/photo-privacy-inspector/issues`
- Support email: `support@sightradar.com`
