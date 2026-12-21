// Service worker: menu items and the toolbar button. It never reads images
// itself; it opens the inspector window and hands over either the image
// address the user right-clicked or a screenshot of the visible tab.

const MENU_INSPECT = "ppi-inspect-image";
const MENU_SCREENSHOT = "ppi-screenshot";

// Screenshots wait here until the inspector window asks for them (a few
// hundred milliseconds). Kept in memory only, never stored.
const captures = new Map();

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
      contexts: ["page", "selection", "link", "image", "video"],
    });
  });
});

function openInspector(params) {
  const url = chrome.runtime.getURL("inspector.html") + "?" + new URLSearchParams(params).toString();
  return chrome.windows.create({ url, type: "popup", width: 1180, height: 860 });
}

async function startScreenshot(tab) {
  // activeTab is granted by the click on our menu item or toolbar button.
  const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
  const id = crypto.randomUUID();
  captures.set(id, { dataUrl, title: tab.title || "", at: Date.now() });
  setTimeout(() => captures.delete(id), 60_000);
  await openInspector({ mode: "screenshot", capture: id });
}

async function handleMenu(info, tab) {
  try {
    if (info.menuItemId === MENU_INSPECT && info.srcUrl) {
      await openInspector({ mode: "image", src: info.srcUrl, page: info.pageUrl || "" });
    } else if (info.menuItemId === MENU_SCREENSHOT && tab) {
      await startScreenshot(tab);
    }
  } catch (err) {
    console.warn("Photo Privacy Inspector:", err);
    await openInspector({ mode: "error", message: String(err?.message || err) });
  }
}
chrome.contextMenus.onClicked.addListener(handleMenu);

// The automated tests cannot click a native menu, so they call the same handlers.
self.__ppiTest = { handleMenu, startScreenshot };

chrome.action.onClicked.addListener(async (tab) => {
  try {
    await startScreenshot(tab);
  } catch (err) {
    await openInspector({ mode: "error", message: String(err?.message || err) });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own extension pages may ask.
  if (sender.id !== chrome.runtime.id || !sender.url?.startsWith(chrome.runtime.getURL(""))) return;
  if (msg?.type === "take-capture") {
    const c = captures.get(msg.id);
    captures.delete(msg.id);
    sendResponse(c ? { ok: true, dataUrl: c.dataUrl, title: c.title } : { ok: false });
  }
});
