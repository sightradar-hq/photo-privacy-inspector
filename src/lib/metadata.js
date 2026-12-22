// Read what a photo file says about itself, with exifr (MIT), on the device.
import exifr from "../vendor/exifr/full.esm.mjs";
import { detectFormat, webpMetadata } from "../vendor/face-kit/lossless.js";

const READ_OPTS = {
  tiff: true,
  ifd0: true,
  exif: true,
  gps: true,
  interop: false,
  ifd1: false,
  xmp: true,
  iptc: true,
  icc: false,
  jfif: false,
  ihdr: true,
  makerNote: false,
  userComment: true,
  mergeOutput: true,
  translateKeys: true,
  translateValues: true,
  reviveValues: true,
  sanitize: true,
};

/**
 * @param {ArrayBuffer|Uint8Array|Blob} input
 * @returns {Promise<{ raw: Record<string, unknown>, summary: Summary }>}
 */
export async function readMetadata(input) {
  const bytes = input instanceof Uint8Array ? input : input instanceof ArrayBuffer ? new Uint8Array(input) : null;
  if (bytes && detectFormat(bytes) === "webp") {
    // exifr does not read WebP: hand it the EXIF chunk (a plain TIFF block) instead.
    const { exif, xmp } = webpMetadata(bytes);
    const r = exif ? await readMetadata(exif.slice()) : { raw: {}, summary: summarise({}, null, 1) };
    if (xmp) {
      const tool = xmp.match(/CreatorTool(?:="|>)([^"<]+)/);
      r.raw.XMP = "present";
      if (tool) r.raw.CreatorTool = tool[1];
      r.summary = summarise({ ...r.rawSource, CreatorTool: tool?.[1] }, r.summary.gps, r.summary.orientation);
    }
    r.summary.fieldCount = Object.keys(r.raw).length;
    delete r.rawSource;
    return r;
  }
  let raw = {};
  try {
    raw = (await exifr.parse(input, READ_OPTS)) || {};
  } catch {
    raw = {};
  }
  delete raw.errors; // exifr's own notes about a damaged block, not photo data
  let gps = null;
  try {
    const g = await exifr.gps(input);
    if (g && Number.isFinite(g.latitude) && Number.isFinite(g.longitude)) gps = g;
  } catch {
    /* no GPS */
  }
  let orientation = 1;
  try {
    orientation = (await exifr.orientation(input)) || 1;
  } catch {
    orientation = 1;
  }
  return { raw: cleanRaw(raw), rawSource: raw, summary: summarise(raw, gps, orientation) };
}

/** Fields that are about privacy, in display order. */
export const PRIVACY_FIELDS = [
  "gps", "camera", "lens", "serial", "date", "software", "owner", "description", "keywords",
];

/**
 * EXIF dates carry no time zone and exifr reads them as local time, so print
 * local time: toISOString would move the hour for everyone outside UTC.
 */
function dateText(d) {
  if (isNaN(d)) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

function str(v) {
  if (v == null) return "";
  if (Array.isArray(v)) return v.map(str).filter(Boolean).join(", ");
  if (v instanceof Date) return dateText(v);
  if (typeof v === "object") {
    if ("value" in v) return str(v.value);
    return "";
  }
  return String(v).replace(/\0+$/, "").trim();
}

function first(raw, ...keys) {
  for (const k of keys) {
    const s = str(raw[k]);
    if (s) return s;
  }
  return "";
}

export function summarise(raw, gps, orientation = 1) {
  const make = first(raw, "Make");
  const model = first(raw, "Model");
  const camera = model && make && model.toLowerCase().startsWith(make.toLowerCase()) ? model : [make, model].filter(Boolean).join(" ");
  const s = {
    gps: gps
      ? {
          latitude: round(gps.latitude, 6),
          longitude: round(gps.longitude, 6),
          altitude: Number.isFinite(raw.GPSAltitude) ? round(raw.GPSAltitude, 1) : null,
        }
      : null,
    camera,
    lens: first(raw, "LensModel", "Lens", "LensMake"),
    serial: first(raw, "BodySerialNumber", "SerialNumber", "LensSerialNumber", "InternalSerialNumber"),
    date: first(raw, "DateTimeOriginal", "CreateDate", "DateTimeDigitized", "ModifyDate", "DateCreated"),
    software: first(raw, "Software", "CreatorTool", "ProcessingSoftware", "HostComputer"),
    owner: first(raw, "Artist", "Creator", "creator", "By-line", "Copyright", "Rights", "OwnerName", "CameraOwnerName"),
    description: first(raw, "ImageDescription", "description", "Caption-Abstract", "UserComment", "title", "Headline"),
    keywords: first(raw, "Keywords", "subject"),
    orientation,
    fieldCount: Object.keys(raw).length,
  };
  return s;
}

function round(n, d) {
  const f = 10 ** d;
  return Math.round(n * f) / f;
}

function cleanRaw(raw) {
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    if (v instanceof Uint8Array || ArrayBuffer.isView(v)) {
      out[k] = `(${v.byteLength} bytes)`;
      continue;
    }
    const s = str(v);
    if (s) out[k] = s.length > 300 ? s.slice(0, 300) + "…" : s;
  }
  return out;
}

/** OpenStreetMap link for the user to click; nothing is requested until they do. */
export function mapLink(gps) {
  const lat = gps.latitude.toFixed(6);
  const lon = gps.longitude.toFixed(6);
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=16/${lat}/${lon}`;
}

export function formatCoords(gps) {
  const ns = gps.latitude >= 0 ? "N" : "S";
  const ew = gps.longitude >= 0 ? "E" : "W";
  return `${Math.abs(gps.latitude).toFixed(5)}° ${ns}, ${Math.abs(gps.longitude).toFixed(5)}° ${ew}`;
}
