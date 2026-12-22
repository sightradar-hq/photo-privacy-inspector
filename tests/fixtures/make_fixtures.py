"""Builds test photos with known metadata from the synthetic sample faces.

Run: python3 tests/fixtures/make_fixtures.py  (needs Pillow and piexif)
Writes tests/fixtures/generated/. The people in the samples are synthetic.
"""
import io, os, struct, zlib, json
from PIL import Image
import piexif

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "generated")
os.makedirs(OUT, exist_ok=True)

GPS = {  # 48.858370 N, 2.294481 E (a public landmark), 35 m
    piexif.GPSIFD.GPSLatitudeRef: b"N",
    piexif.GPSIFD.GPSLatitude: ((48, 1), (51, 1), (30132, 1000)),
    piexif.GPSIFD.GPSLongitudeRef: b"E",
    piexif.GPSIFD.GPSLongitude: ((2, 1), (17, 1), (40132, 1000)),
    piexif.GPSIFD.GPSAltitudeRef: 0,
    piexif.GPSIFD.GPSAltitude: (35, 1),
}

def exif_bytes(orientation=1, gps=True):
    zeroth = {
        piexif.ImageIFD.Make: b"TestCam",
        piexif.ImageIFD.Model: b"TestCam X100",
        piexif.ImageIFD.Software: b"PhotoTest 2.1",
        piexif.ImageIFD.Artist: b"Test Owner",
        piexif.ImageIFD.Copyright: b"(c) Test Owner",
        piexif.ImageIFD.Orientation: orientation,
        piexif.ImageIFD.ImageDescription: b"Synthetic test photo",
    }
    exif = {
        piexif.ExifIFD.DateTimeOriginal: b"2026:07:14 18:30:05",
        piexif.ExifIFD.BodySerialNumber: b"SN-0042-TEST",
        piexif.ExifIFD.LensModel: b"TestLens 35mm",
    }
    d = {"0th": zeroth, "Exif": exif, "GPS": GPS if gps else {}, "1st": {}, "thumbnail": None}
    return piexif.dump(d)

XMP = (b'http://ns.adobe.com/xap/1.0/\x00<?xpacket begin="" id="W5M0MpCehiHzreSzNTczkc9d"?>'
       b'<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">'
       b'<rdf:Description xmlns:xmp="http://ns.adobe.com/xap/1.0/" xmp:CreatorTool="XmpTestTool 9"/>'
       b'</rdf:RDF></x:xmpmeta><?xpacket end="w"?>')
IPTC = b"Photoshop 3.0\x008BIM\x04\x04\x00\x00\x00\x00\x00\x0f\x1c\x02\x50\x00\x0bTest Byline\x00"

def seg(marker, payload):
    return bytes([0xFF, marker]) + struct.pack(">H", len(payload) + 2) + payload

def add_jpeg_extras(data):
    # insert XMP (APP1), IPTC (APP13) and a comment after SOI+APP0/APP1, and trailing junk after EOI
    extra = seg(0xE1, XMP) + seg(0xED, IPTC) + seg(0xFE, b"secret comment")
    return data[:2] + extra + data[2:] + b"TRAILING-EXIF-LIKE-DATA Exif\x00\x00"

def save_jpeg(img, name, orientation=1, extras=True, quality=90):
    buf = io.BytesIO()
    img.convert("RGB").save(buf, "JPEG", quality=quality, exif=exif_bytes(orientation))
    data = buf.getvalue()
    if extras:
        data = add_jpeg_extras(data)
    open(os.path.join(OUT, name), "wb").write(data)

group = Image.open(os.path.join(HERE, "group.webp")).convert("RGB")
face_a = Image.open(os.path.join(HERE, "face-a.webp")).convert("RGB")
face_b = Image.open(os.path.join(HERE, "face-b.webp")).convert("RGB")

save_jpeg(group, "group-gps.jpg")
save_jpeg(face_a, "face-a-gps.jpg")
# Stored rotated: the pixels are turned 90° left, orientation 6 says rotate right to show.
save_jpeg(face_b.transpose(Image.ROTATE_90), "face-b-rotated.jpg", orientation=6)
# Progressive JPEG
buf = io.BytesIO(); group.save(buf, "JPEG", quality=88, progressive=True, exif=exif_bytes())
open(os.path.join(OUT, "group-progressive.jpg"), "wb").write(add_jpeg_extras(buf.getvalue()))

# PNG with tEXt, iTXt and eXIf
def png_chunk(t, data):
    return struct.pack(">I", len(data)) + t + data + struct.pack(">I", zlib.crc32(t + data) & 0xFFFFFFFF)
buf = io.BytesIO(); face_a.save(buf, "PNG"); png = buf.getvalue()
iend = png.rfind(b"IEND") - 4
ex = exif_bytes()[6:]  # eXIf holds the TIFF part without "Exif\0\0"
png = png[:33] + png_chunk(b"eXIf", ex) + png_chunk(b"tEXt", b"Author\x00Test Owner") + png_chunk(b"iTXt", b"XML:com.adobe.xmp\x00\x00\x00\x00\x00" + XMP[29:]) + png[33:]
open(os.path.join(OUT, "face-a-meta.png"), "wb").write(png)

# WebP with EXIF + XMP
buf = io.BytesIO(); face_b.save(buf, "WEBP", quality=90, exif=exif_bytes(), xmp=XMP[29:]); open(os.path.join(OUT, "face-b-meta.webp"), "wb").write(buf.getvalue())

# TIFF with EXIF + GPS: Chrome cannot display it, the metadata must still show
face_a.save(os.path.join(OUT, "face-a-gps.tif"), "TIFF", exif=exif_bytes())

# No faces, no metadata
Image.new("RGB", (800, 600), (90, 140, 200)).save(os.path.join(OUT, "sky.jpg"), "JPEG", quality=90)

# 12 MP group mosaic: 8 x 6 tiles of the group photo (4 synthetic people each) = 192 faces.
tile = group.resize((500, 500), Image.LANCZOS)
big = Image.new("RGB", (4000, 3000))
for r in range(6):
    for c in range(8):
        big.paste(tile, (c * 500, r * 500))
save_jpeg(big, "mosaic-12mp.jpg", extras=False, quality=88)
# Larger faces mosaic: 4 x 3 of 1000 px tiles = 48 faces in 12 MP
tile2 = group.resize((1000, 1000), Image.LANCZOS)
big2 = Image.new("RGB", (4000, 3000))
for r in range(3):
    for c in range(4):
        big2.paste(tile2, (c * 1000, r * 1000))
save_jpeg(big2, "mosaic-12mp-large-faces.jpg", extras=False, quality=88)

# 50 distinct images for the page test (varied crops and sizes, each with GPS)
os.makedirs(os.path.join(OUT, "page50"), exist_ok=True)
srcs = [group, face_a, face_b]
for i in range(50):
    im = srcs[i % 3]
    s = 400 + (i * 37) % 500
    im2 = im.resize((s, s), Image.LANCZOS)
    buf = io.BytesIO(); im2.save(buf, "JPEG", quality=85, exif=exif_bytes())
    open(os.path.join(OUT, "page50", f"img{i:02d}.jpg"), "wb").write(buf.getvalue())
html = ["<!doctype html><meta charset=utf-8><title>50 images</title><style>img{width:180px;height:180px;object-fit:cover;margin:4px}</style>"]
for i in range(50):
    html.append(f'<img src="img{i:02d}.jpg" alt="test {i}">')
open(os.path.join(OUT, "page50", "index.html"), "w").write("\n".join(html))

# A photo stored rotated as PNG: browsers turn it upright from its eXIf chunk
buf = io.BytesIO(); face_b.crop((0, 0, 800, 600)).transpose(Image.ROTATE_90).save(buf, "PNG"); png = buf.getvalue()
open(os.path.join(OUT, "face-b-rotated.png"), "wb").write(png[:33] + png_chunk(b"eXIf", exif_bytes(orientation=6)[6:]) + png[33:])
# Animated GIF, AVIF (if this Pillow can), a JPEG with stray bytes between headers, an empty file, an SVG and a web page
group.resize((300, 300)).save(os.path.join(OUT, "animated.gif"), save_all=True, append_images=[face_a.resize((300, 300))], duration=200, loop=0)
try:
    group.save(os.path.join(OUT, "group.avif"), "AVIF", quality=80)
except Exception as e:
    print("no AVIF fixture:", e)
d = open(os.path.join(OUT, "face-a-gps.jpg"), "rb").read()
at = 4 + struct.unpack(">H", d[4:6])[0]
open(os.path.join(OUT, "damaged.jpg"), "wb").write(d[:at] + b"\0\0\0" + d[at:])
open(os.path.join(OUT, "cut-off.jpg"), "wb").write(d[: len(d) * 6 // 10])
open(os.path.join(OUT, "empty.jpg"), "wb").close()
open(os.path.join(OUT, "logo.svg"), "w").write('<?xml version="1.0"?><!-- c --><svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><circle cx="40" cy="40" r="30"/></svg>')
open(os.path.join(OUT, "login.html"), "w").write("<!doctype html><title>Log in</title>")

json.dump({"group-gps.jpg": 4, "face-a-gps.jpg": 1, "face-b-rotated.jpg": 1, "group-progressive.jpg": 4,
           "face-a-meta.png": 1, "face-b-meta.webp": 1, "sky.jpg": 0, "mosaic-12mp.jpg": 192, "mosaic-12mp-large-faces.jpg": 48},
          open(os.path.join(OUT, "expected-faces.json"), "w"), indent=1)
print("fixtures written to", OUT)
