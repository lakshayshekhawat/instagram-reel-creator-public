"""Cuts the main person out of photos, on this PC only. Prints one JSON object.

usage: person_cutout.py <models dir> <jobs.json>    jobs: [{"id", "input", "output"}]
Two passes: a people-only model finds the person, then a sharper general model draws the edge inside that area.
Each cutout gets a white paper border. One without its whole head, or too dark to read, is refused.
A photo with a clear, uncovered face also gives a head alone, for the bobblehead: <output>-head.png.
"""
import gc
import json
import os
import sys

import cv2  # also finds faces, to check that a cutout still has its head
import numpy as np
import onnxruntime as ort
from PIL import Image, ImageOps

MAX_SIDE = 2000
OUT_HEIGHT = 1500
HEAD_GONE = 0.08  # a cutout may lose this much of the head and hair, no more


def session(path):
    opts = ort.SessionOptions()
    opts.intra_op_num_threads = 4
    opts.enable_cpu_mem_arena = False  # this PC has little memory to spare
    return ort.InferenceSession(path, opts, providers=["CPUExecutionProvider"])


def predict(sess, rgb, size, mean, std):
    small = cv2.resize(rgb, (size, size), interpolation=cv2.INTER_AREA).astype(np.float32)
    small = (small / max(float(small.max()), 1e-6) - mean) / std
    out = sess.run(None, {sess.get_inputs()[0].name: small.transpose(2, 0, 1)[None].astype(np.float32)})[0][0, 0]
    out = (out - out.min()) / max(float(out.max() - out.min()), 1e-6)
    return cv2.resize(out, (rgb.shape[1], rgb.shape[0]), interpolation=cv2.INTER_LINEAR)


def largest(mask):
    n, labels, stats, _ = cv2.connectedComponentsWithStats((mask > 0.5).astype(np.uint8), connectivity=8)
    if n < 2:
        return None, None
    k = 1 + int(np.argmax(stats[1:, cv2.CC_STAT_AREA]))
    return (labels == k).astype(np.uint8), stats[k]


def faces_near(detector, rgb, box):
    """Faces that can belong to the person in this box: above or in its top half."""
    x, y, w, h = box
    detector.setInputSize((rgb.shape[1], rgb.shape[0]))
    _, found = detector.detect(rgb[:, :, ::-1].copy())
    out = []
    for f in found if found is not None else []:
        fx, fy, fw, fh = [float(v) for v in f[:4]]
        cx, cy = fx + fw / 2, fy + fh / 2
        if f[-1] >= 0.6 and x - 0.1 * w <= cx <= x + 1.1 * w and y - 0.25 * h <= cy <= y + 0.6 * h and fw > 0.12 * w:
            out.append([int(fx), int(fy), int(fw), int(fh)])
    return out


def is_skin(rgb):
    tone = cv2.cvtColor(rgb, cv2.COLOR_RGB2YCrCb).astype(int)
    return (tone[..., 0] > 70) & (tone[..., 1] > 138) & (tone[..., 1] < 178) & (tone[..., 2] > 85) & (tone[..., 2] < 125)


def around(face, shape, left, up, right, down):
    """A box around a face, measured in face sizes and kept inside the picture: x0, y0, x1, y1."""
    x, y, w, h = face
    return max(0, int(x - left * w)), max(0, int(y - up * h)), min(shape[1], int(x + w + right * w)), min(shape[0], int(y + h + down * h))


def head_missing(alpha, close, face):
    """How much of the head, hair included, is gone from a cutout. close = the same area seen by a closer look at the head."""
    x0, y0, x1, y1 = around(face, alpha.shape, 0.45, 0.7, 0.45, 0)
    head = close[y0:y1, x0:x1] > 0.6
    return float((alpha[y0:y1, x0:x1][head] < 0.4).mean()) if head.any() else 0.0


def bobble_head(crop, alpha, face):
    """The head alone and how well it suits a bobblehead (0 = not at all): big, lit, uncovered and facing the camera."""
    x, y, w, h = face
    skin = is_skin(crop)
    middle = skin[max(0, y + int(h * 0.2)):y + h, max(0, x + int(w * 0.15)):x + int(w * 0.85)]
    if not middle.size or middle.mean() < 0.72 or w < 90:
        return None, 0, None
    bright = float(crop[max(0, y):y + h, max(0, x):x + w].mean())
    yy, xx = np.mgrid[0:alpha.shape[0], 0:alpha.shape[1]]
    # Cut like scissors would: round the hair, and in under the chin.
    cx, cy = x + w / 2, y + h * 0.42
    reach = np.where(yy < cy, 1.25 * h, 0.7 * h)
    shape = np.abs((xx - cx) / (1.0 * w)) ** 2.4 + np.abs((yy - cy) / reach) ** 2.4
    a = alpha * np.clip((1 - shape) * 12, 0, 1)
    keep, box = largest(a)
    if keep is None:
        return None, 0, None
    a = a * cv2.dilate(keep, np.ones((5, 5), np.uint8))
    bx, by, bw, bh = [int(v) for v in box[:4]]
    out = np.dstack([crop, (a * 255).astype(np.uint8)])[by:by + bh, bx:bx + bw]
    k = min(1.0, 640 / out.shape[0])
    if k < 1:
        out = cv2.resize(out, None, fx=k, fy=k, interpolation=cv2.INTER_AREA)
    tone = np.median(crop[max(0, y):y + h, max(0, x):x + w][skin[max(0, y):y + h, max(0, x):x + w]], axis=0)
    score = min(1.0, w / 220) * (1 if 85 < bright < 215 else 0.5)
    return paper_edge(out), round(score, 3), "#" + "".join(f"{int(v):02x}" for v in tone)


def trim_spike(alpha, rgb, face):
    """Takes off a pole or pillar that seems to grow out of the head. A raised hand (skin) stays."""
    x, y, w, h = face
    rows = (alpha > 0.5).sum(axis=1)
    if not rows.any():
        return alpha
    top = int(np.argmax(rows > 0))
    end = top
    while end < y and rows[end] < 0.6 * w:
        end += 1
    if end - top < 0.35 * h:
        return alpha
    part = rgb[top:end][alpha[top:end] > 0.5]
    if is_skin(part[None]).mean() > 0.3:
        return alpha
    out = alpha.copy()
    out[:end] = 0
    return out


def paper_edge(rgba):
    """A white border around the person, like a sticker cut out with scissors."""
    b = max(5, round(rgba.shape[0] * 0.011))
    big = np.pad(rgba, ((b + 3, b + 3), (b + 3, b + 3), (0, 0)))
    a = big[:, :, 3:].astype(np.float32) / 255
    fat = cv2.dilate(big[:, :, 3], cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * b + 1, 2 * b + 1)))
    fat = cv2.GaussianBlur(cv2.medianBlur(fat, 5), (0, 0), 1.1)
    rgb = big[:, :, :3] * a + np.array([255, 253, 248], np.float32) * (1 - a)
    return np.dstack([rgb.astype(np.uint8), fat])


def load(path):
    im = ImageOps.exif_transpose(Image.open(path)).convert("RGB")
    im.thumbnail((MAX_SIDE, MAX_SIDE), Image.LANCZOS)
    return np.array(im)


def main(models, jobs_file):
    with open(jobs_file, encoding="utf-8") as f:
        jobs = json.load(f)
    results, found = {}, {}
    detector = cv2.FaceDetectorYN.create(os.path.join(models, "face_detection_yunet_2023mar.onnx"), "", (320, 320), 0.6)
    people = session(os.path.join(models, "u2net_human_seg.onnx"))
    for j in jobs:
        try:
            rgb = load(j["input"])
            rough = predict(people, rgb, 320, np.array([0.485, 0.456, 0.406]), np.array([0.229, 0.224, 0.225]))
            blob, box = largest(rough)
            if blob is None or box[cv2.CC_STAT_AREA] < rgb.shape[0] * rgb.shape[1] * 0.01:
                results[j["id"]] = {"ok": False, "why": "no person found"}
                continue
            box = [int(v) for v in box[:4]]
            faces = faces_near(detector, rgb, box)
            # Dark hair in front of leaves can hide the head from the first model: add the area around the face.
            lost = [f for f in faces if blob[max(0, f[1]):f[1] + f[3], max(0, f[0]):f[0] + f[2]].mean() < 0.7]
            for fx, fy, fw, fh in lost:
                cv2.ellipse(blob, (fx + fw // 2, fy + int(fh * 0.4)), (int(fw * 0.95), int(fh * 1.05)), 0, 0, 360, 1, -1)
            if lost:
                x, y, w, h = cv2.boundingRect(blob)
                box = [x, y, w, h]
            close = None
            x0, y0, x1, y1 = around(max(faces, key=lambda f: f[2]), rgb.shape, 2.2, 1, 2.8, 2.2) if faces else (0, 0, rgb.shape[1], rgb.shape[0])
            if x1 - x0 < 0.7 * rgb.shape[1]:  # in a close-up the first look was already close
                close = np.zeros(rgb.shape[:2], np.float32)
                close[y0:y1, x0:x1] = predict(people, rgb[y0:y1, x0:x1], 320, np.array([0.485, 0.456, 0.406]), np.array([0.229, 0.224, 0.225]))
            found[j["id"]] = (rough, blob, box, faces, close)
        except Exception as err:  # one unreadable photo must not stop the others
            results[j["id"]] = {"ok": False, "why": str(err)[:160]}
    del people
    gc.collect()
    edges = session(os.path.join(models, "isnet-general-use.onnx")) if found else None
    for j in jobs:
        if j["id"] not in found:
            continue
        try:
            rgb = load(j["input"])
            h, w = rgb.shape[:2]
            rough, blob, (x, y, bw, bh), faces, close = found[j["id"]]
            mx, my = int(bw * 0.18) + 12, int(bh * 0.08) + 12
            x0, y0, x1, y1 = max(0, x - mx), max(0, y - my), min(w, x + bw + mx), min(h, y + bh + my)
            crop = rgb[y0:y1, x0:x1]
            fine = predict(edges, crop, 1024, np.array([0.5, 0.5, 0.5]), np.array([1.0, 1.0, 1.0]))
            reach = max(9, int(max(bw, bh) * 0.045)) | 1
            near = cv2.dilate(blob, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (reach, reach)))[y0:y1, x0:x1]
            person = blob[y0:y1, x0:x1]
            alpha = fine * near
            both = np.logical_and(alpha > 0.5, person > 0).sum()
            overlap = float(both / max(1, np.logical_or(alpha > 0.5, person > 0).sum()))
            used = "fine"
            if overlap < 0.6:  # the sharper model picked something else: keep the people-only edge
                alpha, used = rough[y0:y1, x0:x1], "rough"
            if faces:
                fx, fy, fw, fh = max(faces, key=lambda f: f[2])
                face = (fx - x0, fy - y0, fw, fh)
                alpha = trim_spike(alpha, crop, face)
            keep, box = largest(alpha)
            if keep is None:
                results[j["id"]] = {"ok": False, "why": "no clear edge"}
                continue
            alpha = alpha * cv2.dilate(keep, np.ones((7, 7), np.uint8))
            alpha = np.clip((alpha - 0.25) / 0.6, 0, 1)
            cx, cy, cw, ch = [int(v) for v in box[:4]]
            covered = [float(alpha[max(0, fy - y0):fy - y0 + fh, max(0, fx - x0):fx - x0 + fw].mean()) for fx, fy, fw, fh in faces]
            if faces and max(covered) < 0.7:
                results[j["id"]] = {"ok": False, "why": "the head was lost"}
                continue
            missing = head_missing(alpha, close[y0:y1, x0:x1], face) if close is not None else 0.0
            if missing > HEAD_GONE:
                results[j["id"]] = {"ok": False, "why": "part of the head was cut off", "headMissing": round(missing, 3)}
                continue
            if np.percentile(crop.mean(axis=2)[alpha > 0.5], 90) < 100:
                results[j["id"]] = {"ok": False, "why": "too dark"}
                continue
            pad = 6
            cx0, cy0, cx1, cy1 = max(0, cx - pad), max(0, cy - pad), min(alpha.shape[1], cx + cw + pad), min(alpha.shape[0], cy + ch + pad)
            out = np.dstack([crop, (alpha * 255).astype(np.uint8)])[cy0:cy1, cx0:cx1]
            k = min(1.0, OUT_HEIGHT / out.shape[0])
            if k < 1:
                out = cv2.resize(out, (max(1, round(out.shape[1] * k)), OUT_HEIGHT), interpolation=cv2.INTER_AREA)
            im = Image.fromarray(paper_edge(out))
            im.save(j["output"])
            head, score, tone = bobble_head(crop, alpha, face) if len(faces) == 1 else (None, 0, None)
            if head is not None:
                hi = Image.fromarray(head)
                hi.save(j["output"][:-4] + "-head.png")
                head = {"score": round(score * overlap, 3), "skin": tone, "width": hi.width, "height": hi.height}
            results[j["id"]] = {
                "ok": True, "edge": used, "overlap": round(overlap, 3), "width": im.width, "height": im.height, "pixels": ch, "headMissing": round(missing, 3), "head": head,
                # A person cut by the photo's edge has a straight side there, so they are drawn standing off the bottom.
                "cutBottom": bool(y0 + cy + ch >= h - 8), "cutSide": bool(x0 + cx <= 8 or x0 + cx + cw >= w - 8),
            }
        except Exception as err:
            results[j["id"]] = {"ok": False, "why": str(err)[:160]}
    print(json.dumps(results))


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
