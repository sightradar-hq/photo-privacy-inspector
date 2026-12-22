# Test evidence for version 1.2.0 (face-kit 0.1.7), 22 December 2026

All photos are synthetic faces with made-up metadata.

## The released package

The unzipped Chrome package, served with the extension's own content security policy and a stand-in for `chrome.runtime` and `chrome.permissions`, in a Chromium-based browser on a Mac (time zone India). 19 checks, all passed:

- metadata, GPS and the date exactly as in the file; 4 of 4 faces in a group photo, 192 of 192 small faces in a 12 MP photo
- save without metadata for JPEG, PNG and WebP, with the test strings gone from the file; a rotated PNG stays upright
- blur and save; no blurred copy can be saved before faces are marked or while they are being looked for
- draw, move, resize and remove boxes by mouse and by keyboard; the cover follows a moved face
- one file for a double click
- clear messages for SVG drawings, empty files, missing images and images that exist only inside a page
- site permission refused, then allowed; screenshot mode
- accessibility (axe): no violations on the photo and permission views, light and dark
- 680 requests in the run: all GET, all to the local test server

`node --test tests/unit/*.test.mjs`: 8 of 8 passed on Linux.

## Real clicks in real browsers

`tests/native/native.mjs` on a virtual screen, with a build of 1.2.0 from before the blur moved to face-kit 0.1.7. The menus, permissions, downloads and page handling have not changed since.

| Case | Chromium 116 (oldest supported) | Chromium 161 | Microsoft Edge 159 |
|---|---|---|---|
| Right-click a plain, lazy, `srcset`, embedded (`data:`), iframe or overlaid image | opens | opens | opens |
| Right-click an image inside a link | opens | opens | menu item shown, not clicked by the script |
| CSS background or page: screenshot from the page menu | opens | opens | menu item shown, not clicked by the script |
| Page with a strict content policy | opens | opens | opens |
| Image on another site that blocks extensions: the browser's own dialog, refused, then allowed | works | works | works |
| Service worker asleep, then a right-click | opens | opens | opens |
| Browser restarted: menu and permission still there | yes | yes | yes |

## End-to-end suites

`tests/e2e/extension.spec.mjs` (17 tests) and `newuser.spec.mjs` (21 tests) ran in headless Chromium during development. The first passed in full. In the second, 19 passed and the two accessibility tests found a missing main heading, which was then added; the accessibility checks above are on the released package. All 21 fail on version 1.1.1.
