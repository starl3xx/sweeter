#!/usr/bin/env python3
"""The app icon in layers, for macOS 26 and later: an Icon Composer document
(safari/Sweeter/Sweeter/AppIcon.icon) made from the icon's painting
(design/sweeter-icon-art.png). The system draws it in its own shape and
light, and in the Dark, Tinted and Clear looks a flat picture can't follow.
Xcode (26 and later) also draws from it the flat pictures that earlier
systems show, so the app's icon at every size comes from here.

  scripts/icons.sh    runs this after the flat icon (scripts/bird.sh layers)

Two layers, each the full 1024 px square, framed as the flat icon frames the
painting in its squircle (the same zoom):
  bird      the bird alone, cut off the sky by bird.matte; for the Dark look,
            without the sky's light on its outline; for Tinted and Clear, in
            light grays
  sky       the painting's sky with the bird lifted out; for the Dark,
            Tinted and Clear looks, the same sky by night (its light and the
            shadow under the bird kept, its blues turned to deep indigo)
"""
import json
import os
import shutil
import sys

import cv2
import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bird  # noqa: E402

ICON = os.path.join(bird.ROOT, 'safari', 'Sweeter', 'Sweeter', 'AppIcon.icon')
SIZE = 1024
ZOOM = SIZE * 1.12 / 1254          # design/sweeter-icon.swift's zoom, on the full square
OFF = -SIZE * 0.06

# The night sky: the painting's sky from its darkest (the shadow under the
# bird) to its lightest (the glow at the top left), as these colors.
NIGHT = [(0.00, (0.035, 0.040, 0.120)), (0.35, (0.070, 0.085, 0.230)),
         (0.70, (0.125, 0.150, 0.380)), (1.00, (0.330, 0.400, 0.760))]


def sky_alone(art, master):
    """The painting with the bird filled in by the sky around it."""
    clear = master[..., 3] < 0.02
    sky = art.copy()
    for s in (120, 60, 30, 12):
        est = bird.fill(art, clear, s)
        ok = cv2.GaussianBlur(clear.astype(np.float32), (0, 0), s) > 0.02
        sky[~clear & ok] = est[~clear & ok]
    sky[clear] = art[clear]
    return sky


def night(sky):
    lum = sky @ np.array([0.299, 0.587, 0.114], np.float32)
    lo, hi = np.percentile(lum, 0.5), np.percentile(lum, 99.8)
    t = np.clip((lum - lo) / (hi - lo), 0, 1)
    stops = [s for s, _ in NIGHT]
    return np.dstack([np.interp(t, stops, [c[i] for _, c in NIGHT]) for i in range(3)]).astype(np.float32)


def framed(img, border):
    M = np.float32([[ZOOM, 0, OFF], [0, ZOOM, OFF]])
    return cv2.warpAffine(img, M, (SIZE, SIZE), flags=cv2.INTER_AREA, borderMode=border)


def group(name, layer):
    return {'layers': [dict(layer, name=name, glass=False)], 'name': name, 'specular': False,
            'shadow': {'kind': 'none', 'opacity': 0.5}, 'translucency': {'enabled': False, 'value': 0.5}}


def main():
    art = np.asarray(Image.open(bird.ART).convert('RGB')).astype(np.float32) / 255
    # The rim light stays for the day sky it was painted on.
    master = bird.matte(rim=False)
    sky = sky_alone(art, master)

    def cut(m):
        pm = framed(np.dstack([m[..., :3] * m[..., 3:], m[..., 3]]), cv2.BORDER_CONSTANT)
        a = pm[..., 3:4]
        return np.concatenate([np.where(a > 1e-4, pm[..., :3] / np.maximum(a, 1e-4), 0), a], -1)

    if os.path.isdir(ICON):
        shutil.rmtree(ICON)
    os.makedirs(os.path.join(ICON, 'Assets'))
    bird.save_png(cut(master), os.path.join(ICON, 'Assets', 'bird.png'))
    # By night that light would be a pale fringe: dimmed, as the loader's bird.
    dark = cut(bird.matte())
    bird.save_png(dark, os.path.join(ICON, 'Assets', 'bird-dark.png'))
    # Tinted and Clear keep only light and dark: the bird a light figure
    # (its mid pinks lifted, its eye left dark) on the night sky.
    lum = (dark[..., :3] @ np.array([0.299, 0.587, 0.114], np.float32)) ** 0.55
    bird.save_png(np.dstack([lum, lum, lum, dark[..., 3]]), os.path.join(ICON, 'Assets', 'bird-tinted.png'))
    bird.save_png(framed(sky, cv2.BORDER_REPLICATE), os.path.join(ICON, 'Assets', 'sky.png'))
    bird.save_png(framed(night(sky), cv2.BORDER_REPLICATE), os.path.join(ICON, 'Assets', 'sky-dark.png'))
    doc = {
        'fill': {'automatic-gradient': 'srgb:0.49412,0.75294,0.98039,1.00000'},
        # Front to back.
        'groups': [
            group('bird', {'image-name-specializations': [{'value': 'bird.png'}, {'appearance': 'dark', 'value': 'bird-dark.png'},
                                                          {'appearance': 'tinted', 'value': 'bird-tinted.png'}]}),
            group('sky', {'image-name-specializations': [{'value': 'sky.png'}, {'appearance': 'dark', 'value': 'sky-dark.png'},
                                                         {'appearance': 'tinted', 'value': 'sky-dark.png'}]}),
        ],
        'supported-platforms': {'squares': ['macOS']},
    }
    with open(os.path.join(ICON, 'icon.json'), 'w') as fh:
        json.dump(doc, fh, indent=2)
        fh.write('\n')
    print('wrote', os.path.relpath(ICON, bird.ROOT))


if __name__ == '__main__':
    main()
