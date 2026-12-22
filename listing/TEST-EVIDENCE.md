# Test evidence for version 1.2.1 (face-kit 0.1.9), 22 December 2026

All photos are synthetic faces with made-up metadata.

## The released package

The unzipped Chrome package, served with the extension's own content security policy and a stand-in for `chrome.runtime` and `chrome.permissions`, in a Chromium-based browser on a Mac (time zone India). 21 checks, all passed:

- metadata, GPS and the date exactly as in the file; 4 of 4 faces in a group photo, all 192 small faces in a 12 MP photo, and 9 more boxes on blurred people behind them or on nothing
- save without metadata for JPEG, PNG and WebP, with the test strings gone from the file; a rotated PNG stays upright
- blur and save; no blurred copy can be saved before faces are marked or while they are being looked for
- draw, move, resize and remove boxes by mouse and by keyboard; the cover follows a moved face
- Pixelate always uses the larger blocks, in the saved file too
- one file for a double click
- clear messages for SVG drawings, empty files, missing images and images that exist only inside a page
- site permission refused, then allowed; screenshot mode
- accessibility (axe): no violations on the photo and permission views, light and dark
- 717 requests in the run: all GET, all to the local test server

`node --test tests/unit/*.test.mjs`: 9 of 9 passed on Linux.

## Real clicks in real browsers

`tests/native/native.mjs` on a virtual screen, with a build of 1.2.0. Since then only the face finder's cut-off and the look of the cover changed (face-kit 0.1.7 to 0.1.9); the menus, permissions, downloads and page handling did not.

| Case | Chromium 116 (oldest supported) | Chromium 161 | Microsoft Edge 159 |
|---|---|---|---|
| Right-click a plain, lazy, `srcset`, embedded (`data:`), iframe or overlaid image | opens | opens | opens |
| Right-click an image inside a link | opens | opens | menu item shown, not clicked by the script |
| CSS background or page: screenshot from the page menu | opens | opens | menu item shown, not clicked by the script |
| Page with a strict content policy | opens | opens | opens |
| Image on another site that blocks extensions: the browser's own dialog, refused, then allowed | works | works | works |
| Service worker asleep, then a right-click | opens | opens | opens |
| Browser restarted: menu and permission still there | yes | yes | yes |

## The released 1.2.1 package with real clicks

A second, independent run on 22 December 2026 with the public 1.2.1 downloads. Installed through the extensions page ("Load unpacked"), used with real mouse and keyboard, files saved to the normal downloads folder. Chromium 161 and Microsoft Edge 159, both on Linux: the same result in both.

- Right-click on an image, right-click on a page (Edge), and the toolbar button: all open the window.
- Image on another site: the browser's own dialog, refused (nothing is read, a clear message), then allowed.
- Saved files checked from the outside: Blur, Pixelate and Black box on 10 faces, JPEG, PNG and WebP, a sideways photo, a file with a second picture inside, 24 megapixels. No planted text, GPS, thumbnail or second picture was left in any saved file, and the face detail was gone. The clean copy has exactly the same pixels as the original.
- No face found: saving is off until a box is drawn; a drawn box is covered.
- Browser network log: the only requests of the extension are downloads of the chosen images.
- The package built again from the tag has the same 33 files.

## End-to-end suites

`tests/e2e/extension.spec.mjs` (17 tests) and `newuser.spec.mjs` (21 tests) ran in headless Chromium during the development of 1.2.0. The first passed in full. In the second, 19 passed and the two accessibility tests found a missing main heading, which was then added; the accessibility checks above are on the released package. All 21 fail on version 1.1.1.
