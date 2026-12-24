"""Cuts one object out of a photo, on this PC only, and gives it a white paper edge. Prints one JSON object.

usage: object_cutout.py <models dir> <input> <output.png>
Refused: nothing clear found, several separate things, an object cut off by the photo's edge, or one that is too small to look sharp.
"""
import json
import os
import sys

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter, ImageOps

OUT = 900
Image.MAX_IMAGE_PIXELS = 60_000_000


def no(why):
    print(json.dumps({"ok": False, "why": why}))
    sys.exit(0)


models, source, target = sys.argv[1:4]
im = ImageOps.exif_transpose(Image.open(source)).convert("RGB")
opts = ort.SessionOptions()
opts.intra_op_num_threads = 4
opts.enable_cpu_mem_arena = False
net = ort.InferenceSession(os.path.join(models, "isnet-general-use.onnx"), opts, providers=["CPUExecutionProvider"])
x = (np.asarray(im.resize((1024, 1024), Image.LANCZOS), np.float32) / 255 - 0.5).transpose(2, 0, 1)[None]
m = net.run(None, {net.get_inputs()[0].name: x})[0][0, 0]
if float(m.max() - m.min()) < 0.3:
    no("nothing clear")
m = (m - m.min()) / (m.max() - m.min())
a = np.asarray(Image.fromarray((m * 255).astype("uint8")).resize(im.size, Image.LANCZOS), np.float32) / 255
a = np.clip((a - 0.35) / 0.4, 0, 1)

solid = (a > 0.5).astype(np.uint8)
n, labels, stats, _ = cv2.connectedComponentsWithStats(solid, connectivity=8)
if n < 2:
    no("nothing clear")
areas = stats[1:, cv2.CC_STAT_AREA]
k = 1 + int(np.argmax(areas))
if areas.max() < 0.85 * areas.sum():
    no("several things")
if not 0.04 < areas.max() / solid.size < 0.85:
    no("too small or fills the photo")
soft = ((a > 0.2) & (a < 0.8)).sum() / max(1, int(areas.max()))
if soft > 0.16:
    no("blurred edge")
W, H = im.size
left, top, w, h = (int(v) for v in stats[k][:4])
mine = labels == k
edges = [mine[:, :3].any(axis=1).mean(), mine[:, -3:].any(axis=1).mean(), mine[:3].any(axis=0).mean(), mine[-3:].any(axis=0).mean()]
if max(edges) > 0.04:
    no("cut off by the edge")
if max(w, h) < 380:
    no("not sharp enough")
near = cv2.dilate(mine.astype(np.uint8), np.ones((9, 9), np.uint8)) > 0
rgba = im.convert("RGBA")
rgba.putalpha(Image.fromarray((a * near * 255).astype("uint8")))
rgba = rgba.crop((left, top, left + w, top + h))
s = OUT / max(rgba.size)
rgba = rgba.resize((max(1, round(rgba.width * s)), max(1, round(rgba.height * s))), Image.LANCZOS)

P = 40
c = Image.new("RGBA", (rgba.width + 2 * P, rgba.height + 2 * P))
c.paste(rgba, (P, P))
f = c.getchannel("A").point(lambda v: 255 if v > 90 else 0).filter(ImageFilter.MaxFilter(3))
for _ in range(5):
    f = f.filter(ImageFilter.GaussianBlur(2)).point(lambda v: 255 if v > 40 else 0)
f = f.filter(ImageFilter.GaussianBlur(1.1))
out = Image.new("RGBA", c.size)
shade = Image.new("RGBA", c.size, (20, 15, 10, 0))
shade.putalpha(f.filter(ImageFilter.GaussianBlur(9)).point(lambda v: int(v * 0.38)))
out.alpha_composite(shade.transform(c.size, Image.AFFINE, (1, 0, -3, 0, 1, -12)))
paper = Image.new("RGBA", c.size, (255, 253, 248, 0))
paper.putalpha(f)
out.alpha_composite(paper)
out.alpha_composite(c)
out.save(target)
print(json.dumps({"ok": True, "width": out.width, "height": out.height}))
