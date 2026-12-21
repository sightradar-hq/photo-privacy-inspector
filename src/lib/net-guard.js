// Network guard for the detection worker. Import it before MediaPipe.
//
// MediaPipe Tasks Vision 1.5.0 has a built-in usage logger that POSTs metrics
// to a Google endpoint every 60 seconds (no image data, but still a request we
// do not want). The build script also patches that URL out of the bundle; this
// guard is the second lock: inside the worker, fetch, XMLHttpRequest,
// sendBeacon and WebSocket refuse anything that is not the extension's own
// files (or an in-memory blob:/data: URL).

const ORIGIN = self.location.origin;
const blocked = [];

function allowed(url) {
  try {
    const u = new URL(String(url), self.location.href);
    if (u.protocol === "blob:" || u.protocol === "data:") return true;
    return u.origin === ORIGIN;
  } catch {
    return false;
  }
}

function note(url) {
  blocked.push(String(url));
  console.warn("Photo Privacy Inspector blocked a network request from the detector:", String(url));
}

const realFetch = self.fetch.bind(self);
self.fetch = (input, init) => {
  const url = typeof input === "string" || input instanceof URL ? input : input?.url;
  if (!allowed(url)) {
    note(url);
    return Promise.reject(new TypeError("Blocked by the extension's network guard"));
  }
  return realFetch(input, init);
};

if (self.XMLHttpRequest) {
  const open = self.XMLHttpRequest.prototype.open;
  const send = self.XMLHttpRequest.prototype.send;
  self.XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__ppiBlocked = !allowed(url);
    if (this.__ppiBlocked) note(url);
    return open.call(this, method, this.__ppiBlocked ? "data:," : url, ...rest);
  };
  self.XMLHttpRequest.prototype.send = function (...args) {
    if (this.__ppiBlocked) {
      queueMicrotask(() => this.dispatchEvent(new ProgressEvent("error")));
      return;
    }
    return send.apply(this, args);
  };
}

if (self.navigator?.sendBeacon) {
  const beacon = self.navigator.sendBeacon.bind(self.navigator);
  self.navigator.sendBeacon = (url, data) => {
    if (!allowed(url)) {
      note(url);
      return false;
    }
    return beacon(url, data);
  };
}

if (self.WebSocket) {
  const WS = self.WebSocket;
  self.WebSocket = function (url, protocols) {
    if (!allowed(url)) {
      note(url);
      throw new DOMException("Blocked by the extension's network guard", "SecurityError");
    }
    return new WS(url, protocols);
  };
}

export function blockedRequests() {
  return [...blocked];
}
