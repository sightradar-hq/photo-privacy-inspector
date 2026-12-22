# Store listing kit: Chrome Web Store and Edge Add-ons

Everything to paste into the two developer dashboards. Package: `dist/photo-privacy-inspector-chrome-1.2.1.zip` (Chrome) and `dist/photo-privacy-inspector-edge-1.2.1.zip` (Edge); both are built by `npm run package` and attached to the GitHub release.

## Name

`SightRadar Photo Privacy Inspector: EXIF and face blur` (54 characters; the store limit is 75). It comes from the manifest and cannot be edited in the dashboards.

Plain "Photo Privacy Inspector" is already used by an unrelated open-source web app on GitHub, so the store name carries the SightRadar brand. No Chrome Web Store item used the name on 22 Dec 2026. The two features after the colon say what it does; don't add more, because both stores reject names that read like a keyword list.

## Summary (manifest description, 132 characters max)

> Right-click any image to see its EXIF data and GPS location, count faces on your device, then strip metadata or blur faces.

## Category and language

- Chrome Web Store category: **Art & Design** (Google's description of it is "viewing, editing, organizing, and sharing images and photos … capturing screenshots"; the old "Photos" category no longer exists).
- Edge Add-ons category: **Photos** if the list still offers it, else the closest one for images or productivity.
- Language: English.

## Description: Chrome Web Store

```
See what a photo gives away before you save or share it.

Right-click any image on a web page and choose "Inspect photo privacy". A window shows:
• the GPS position stored in the file, as coordinates, with an OpenStreetMap link you can click (no map loads until you do)
• the camera, lens and serial number, the date taken, the editing software, and owner or copyright fields
• every other EXIF, XMP and IPTC field, in a table
• how many faces are in the photo, found on your device

Then save a safe copy:
• Save without metadata: removes EXIF, GPS, XMP, IPTC and comments. For JPEG, PNG and WebP the picture data is copied as is, so there is no quality loss. The saved file is re-read to check nothing is left. Only the colour profile and, for a sideways photo, the note that turns it upright stay, so the picture looks the same.
• Blur faces and save: a soft blur that follows the face, pixel blocks or a black box. Detected faces are marked for you; add, move, resize or delete boxes by hand before saving. The copy has no metadata either.

Screenshot mode: click the toolbar button, or right-click a page and choose "Blur faces in a screenshot of this page". The visible part of the tab is captured, faces are found, you adjust the boxes, and you download a PNG. Good for bug reports, slides and social posts.

Private by design
• Runs on your device. Photos are not uploaded anywhere.
• No account, no analytics, no ads, no remote code.
• Minimal permissions: the right-click menu, and the current tab when you click. Reading an image that another site hosts and does not share with extensions needs your OK for that one site, asked only when it happens.
• Open source (MIT): https://github.com/sightradar-hq/photo-privacy-inspector
Check it yourself: open DevTools on the extension's window, then the Network tab. The only network request is the download of the image you chose.

Good to know
• Faces can be missed when they are tiny, turned away or covered. Look over the photo and add a box where needed.
• Many social networks remove GPS data when you upload, but personal sites, forums, file shares and messaging downloads often keep it.
• Chrome cannot display HEIC and TIFF photos, so you see their metadata but cannot blur them here.
• The blur is made to look natural. For a sensitive photo use the black box or Pixelate. No cover is a promise that nobody can recognise a person: hair, clothes and the place can still give someone away. Check every photo before you share it.
• Animated pictures are saved as a still picture when you cover faces.
• Images that exist only inside a page (some chat and photo apps) have no file to read. Use the screenshot mode for those.

Many photos at once? The free batch tool at sightradar.com blurs faces and strips GPS from a whole folder in your browser. For accuracy at scale, finding a person across a whole photo collection, and automation, there is the SightRadar face recognition API.

Made by the SightRadar team.
```

## Description: Edge Add-ons

Microsoft's policy 1.1.2 says a listing must not mention other browsers. Paste the text above with this one change, and check that the word "Chrome" is nowhere in it:

- Replace the HEIC line with: `• Microsoft Edge cannot display HEIC and TIFF photos, so you see their metadata but cannot blur them here.`
- Everything else stays the same; the rest names no browser.

Search terms for Edge (at most 7 terms, 21 words): `exif viewer`, `photo metadata`, `gps location`, `blur faces`, `remove metadata`, `screenshot blur`, `photo privacy`

Notes for certification (Edge, Publish page):

```
No account or server is needed. To test: open any web page with a photo, right-click the photo and choose "Inspect photo privacy (EXIF, GPS, faces)". A window shows the metadata and marks faces. "Save without metadata" and "Blur faces and save" download a file. Click the toolbar button on any web page to cover faces in a screenshot. If an image is hosted by another site that does not share it, the window asks for permission for that one site; the screenshot mode works without it. Face detection runs inside the extension with bundled WebAssembly and model files; nothing is loaded from the network.
```

## Single purpose statement

```
Shows the privacy-relevant data inside an image (metadata such as GPS location, camera and date, and the faces in it) and saves a copy with that metadata removed or the faces covered.
```

## Permission justifications

| Field | Text to paste |
|---|---|
| `contextMenus` | Adds "Inspect photo privacy (EXIF, GPS, faces)" to the right-click menu on images, and "Blur faces in a screenshot of this page" to the right-click menu on pages. These menu items are the extension's main entry points. |
| `activeTab` | Screenshot mode captures the visible part of the current tab with chrome.tabs.captureVisibleTab, only after the user clicks the toolbar button or the menu item. After a right-click on an image, the same one-time access lets the extension read an image hosted by the page's own site. activeTab gives this without a broad host permission. |
| Optional host permissions (`http://*/*`, `https://*/*`) | Not granted at install. Images can come from any site, so the pattern is broad, but the extension never asks for all sites. When a user inspects an image hosted by another site that does not share its image files (no CORS header), the extension asks for permission for that one site only (for example https://photos.example.org/*), so it can download that image file and read its metadata on the device. The user can refuse and use screenshot mode instead, and can remove the permission at any time. |
| Remote code | No. All JavaScript and WebAssembly is in the package. The face detection models (YuNet and BlazeFace, via face-kit) are bundled files. |

## Privacy practices tab (Chrome Web Store; Edge has the same fields on its Privacy page)

- **What user data do you plan to collect?** Tick **Website content** only, and nothing else. The extension reads the image or screenshot the user picks. It never leaves the device, but Google's User Data FAQ (question 3) says handling must be disclosed "even when data is processed or stored locally on a user's device and is not transmitted to external servers or third parties". The privacy policy says the same.
- Certify all three statements:
  - I do not sell or transfer user data to third parties, outside of the approved use cases.
  - I do not use or transfer user data for purposes that are unrelated to my item's single purpose.
  - I do not use or transfer user data to determine creditworthiness or for lending purposes.
- **Remote code:** choose "No, I am not using remote code".
- **Trader status** (account page): Google asks whether you are a trader. A trader is anyone who acts for a business; the listing links to a paid product. Only the account owner can answer. Google verifies a trader's legal name and contact details and shows them to users.
- **Privacy policy URL:** `https://sightradar.com/tools/photo-privacy-inspector#privacy-policy`

## Privacy policy text

Published on the landing page (section "Privacy policy for the extension"). Copy kept here:

```
Photo Privacy Inspector handles one kind of data: the content of the images and screenshots you choose to open in it, including the metadata inside them (such as GPS position, camera and date) and the faces in them. It uses this only to show you what the image gives away and to save the copy you ask for. All of this happens on your device.

When you choose Inspect photo privacy on an image, the extension downloads that image from the site that hosts it and reads it inside the extension. If you gave it permission for that site, the site's cookies are sent with that download, as they are when the page itself loads the image. Screenshots are taken only when you click the toolbar button or the menu item. They are held in memory while the window is open and never stored.

The extension does not upload images, metadata, face data or screenshots, to us or to anyone else. We receive nothing. It has no analytics, no tracking, no account and no remote code. It covers faces; it does not recognise people. It stores your chosen blur style and padding in the browser's local storage, and keeps the address of the image you opened for as long as its window is open. Files you save go to your own downloads folder.

You control access: you can refuse the permission for a site, remove it at any time on the extension's details page in your browser, and delete everything the extension stored by removing the extension.

If you click Show on OpenStreetMap, the photo's coordinates are sent to openstreetmap.org in that link, because that is the page you asked to open. Links to sightradar.com open our website, which is covered by the SightRadar privacy policy at https://sightradar.com/privacy.

The use of information received from Google APIs will adhere to the Chrome Web Store User Data Policy, including the Limited Use requirements.

Questions: privacy@sightradar.com.
```

## Images

All screenshots use synthetic faces (none of these people exist) and made-up metadata.

| File | Size | Use |
|---|---|---|
| `images/1-inspect-exif-gps-faces.png` | 1280x800 | Screenshot 1 |
| `images/2-blur-faces-and-save.png` | 1280x800 | Screenshot 2 |
| `images/3-screenshot-mode-pixelate.png` | 1280x800 | Screenshot 3 |
| `images/4-many-faces-black-box.png` | 1280x800 | Screenshot 4 |
| `images/5-save-without-metadata.png` | 1280x800 | Screenshot 5 |
| `images/promo-small-440x280.png` | 440x280 | Small promo tile (optional, shown in search and category pages) |
| `images/promo-marquee-1400x560.png` | 1400x560 | Marquee promo tile (optional) |
| `../src/icons/icon-128.png` | 128x128 | Store icon (Edge: use the same; 300x300 logo below) |

Edge Add-ons also asks for a logo (300x300 recommended): `images/logo-300.png`. Its screenshots may be 1280x800 as well (6 at most), and the two promo tiles have the same sizes.

## Links

- Website (homepage URL): `https://sightradar.com/tools/photo-privacy-inspector`
- Support URL: `https://github.com/sightradar-hq/photo-privacy-inspector/issues`
- Support email: `support@sightradar.com`
