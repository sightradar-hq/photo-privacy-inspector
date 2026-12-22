// Service worker: menu items and the toolbar button. It never reads images
// itself; it opens the inspector window and hands over either the image
// address the user right-clicked or a screenshot of the visible tab. Both go
// through memory, not through the window's own address, so they do not end up in
// the browser history and a large embedded (data:) image is not cut off.

const MENU_INSPECT = "ppi-inspect-image";
const MENU_SCREENSHOT = "ppi-screenshot";

// Jobs wait here until the inspector window asks for them (a few hundred
// milliseconds). Kept in memory only, never stored.
const jobs = new Map();

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_INSPECT,
      title: "Inspect photo privacy (EXIF, GPS, faces)",
      contexts: ["image"],
    });
    chrome.contextMenus.create({
      id: MENU_SCREENSHOT,
      title: "Blur faces in a screenshot of this page",
      // Not on images: one item keeps "Inspect photo privacy" at the top level of the
      // image menu instead of inside a submenu. The toolbar button works everywhere.
      contexts: ["page", "selection", "video"],
    });
  });
});

function openInspector(job) {
  const id = crypto.randomUUID();
  jobs.set(id, job);
  setTimeout(() => jobs.delete(id), 60_000);
  const url = chrome.runtime.getURL("inspector.html") + "?" + new URLSearchParams({ mode: job.mode, job: id }).toString();
  return chrome.windows.create({ url, type: "popup", width: 1180, height: 860 });
}

async function startScreenshot(tab) {
  // activeTab is granted by the click on our menu item or toolbar button.
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  await openInspector({ mode: "screenshot", dataUrl });
}

/** The browser's own errors here are about API names; say what the user can do instead. */
function captureError(err) {
  console.warn("Photo Privacy Inspector:", err);
  return "The browser does not let extensions capture this page. That is so for its own settings pages, the extension store and files on your computer. Open a normal web page and try again.";
}

async function handleMenu(info, tab) {
  try {
    if (info.menuItemId === MENU_INSPECT && info.srcUrl) {
      await openInspector({ mode: "image", src: info.srcUrl });
    } else if (info.menuItemId === MENU_SCREENSHOT && tab) {
      await startScreenshot(tab);
    }
  } catch (err) {
    await openInspector({ mode: "error", message: info.menuItemId === MENU_SCREENSHOT ? captureError(err) : String(err?.message || err) });
  }
}
chrome.contextMenus.onClicked.addListener(handleMenu);

// The automated tests cannot click a native menu, so they call the same handlers.
self.__ppiTest = { handleMenu, startScreenshot };

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await startScreenshot(tab);
  } catch (err) {
    await openInspector({ mode: "error", message: captureError(err) });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own extension pages may ask.
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) return;
  if (msg?.type === "take-job") {
    const job = jobs.get(msg.id);
    jobs.delete(msg.id);
    sendResponse(job ? { ok: true, job } : { ok: false });
  }
});
