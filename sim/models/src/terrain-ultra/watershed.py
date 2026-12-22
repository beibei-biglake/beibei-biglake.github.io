"""Build visual relief from the resort DEM. Heights in m, Z south, row 0 north.

Keep the measured piste, lift, park, powder and landmark surfaces unmodified.
The game reads the result separately, never through the physics height reader.
"""
import json
import math
import time

import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw
from scipy import ndimage as nd

from ring import root, data, meta, hm

work = root / 'work'
work.mkdir(exist_ok=True)
N = meta['heightmapSize']
span = meta['worldSizeM']
step = span / (N - 1)
trails = json.loads((data / 'trails.json').read_text('utf8'))['trails']
lifts = json.loads((data / 'lifts.json').read_text('utf8'))['lifts']
start = time.perf_counter()


def log(*args):
    print(round(time.perf_counter() - start, 2), *args, flush=True)


def ramp(x, lo, hi):
    t = np.clip((x-lo) / (hi-lo), 0, 1)
    return t*t*(3-2*t)


def noise(seed, metres, n=N):
    size = max(2, round(span/metres))
    arr = np.random.default_rng(seed).standard_normal((size, size), dtype='f')
    return np.array(Image.fromarray(arr).resize((n, n), Image.Resampling.BICUBIC))


def distance_field(lines, kind):
    # Supersample the centreline caps to avoid pinholes at sharp turns.
    k = 3
    img = Image.new('L', (k*N, k*N))
    pen = ImageDraw.Draw(img)
    for line in lines:
        pts = [(round((x+span/2)*k/step), round((z+span/2)*k/step)) for x, _, z in line['points']]
        r = max(3, round((line['halfWidth'] if kind == 'piste' else 11)*k/step))
        pen.line(pts, fill=255, width=2*r+1, joint='curve')
        for x, z in pts:
            pen.ellipse((x-r, z-r, x+r, z+r), fill=255)
    inside = np.array(img)[::k, ::k] > 0
    return nd.distance_transform_edt(~inside).astype('f')*step


def reserve():
    paths = distance_field(trails, 'piste')
    lines = distance_field(lifts, 'cable')
    d = np.minimum(paths, lines)
    axis = np.arange(N, dtype='f')*step - span/2
    x, z = axis[None, :], axis[:, None]
    for place in meta['landmarks'] + meta['peaks']:
        d = np.minimum(d, np.hypot(x-place['x'], z-place['z'])-95)
    p = meta['powderZone']
    a, _, b = p['center']
    d = np.minimum(d, np.hypot(x-a, z-b)-max(p['radiusZ'],p['radiusX'])-48)
    edge = span/2 - np.maximum(abs(x), abs(z))
    # 54 m is more than the diagonal of the coarsest (32 m) grid cell.
    loose = nd.gaussian_filter(d, 1.3)
    mask = ramp(np.minimum(loose, d), 54, 131)*ramp(edge, 8, 166)
    return paths, lines, mask


@njit(cache=True, fastmath=True)
def runoff(h, order, hard):
    """Route water and sediment from high to low. Partition flow over
    downslope neighbours to avoid axis-aligned D8 channels."""
    w = h.shape[0]
    water = np.ones_like(h)
    load = np.zeros_like(h)
    delta = np.zeros_like(h)
    weights = np.empty(9, dtype=np.float32)
    for i in range(order.size-1, -1, -1):
        idx = order[i]
        z = idx // w
        x = idx - w*z
        if z <= 0 or z >= w-1 or x <= 0 or x >= w-1:
            continue
        a = h[z, x]
        total = steep = 0.
        for k in range(9):
            dz, dx = k//3 - 1, k%3 - 1
            s = max(0., (a-h[z+dz,x+dx]) * (.176776695 if dx*dz else .25))
            slope_weight = s*s*s*s
            total += slope_weight
            weights[k] = slope_weight
            steep = max(s, steep)
        if total < 1e-14:
            delta[z,x] = min(load[z,x], .23)
            continue
        vol = water[z,x]
        # Capacity scales with specific discharge and gradient. Soft layers
        # are incised readily. A loss of capacity returns suspended material.
        carry = load[z,x]
        capacity = .126*vol**.72*min(1.2,steep)
        erosion = max(-.42, min(.97, capacity-carry))
        erosion *= (.94-.53*hard[z,x]) if erosion > 0 else .58
        delta[z,x] = -erosion
        carried = max(0., carry+erosion)*.967
        for k in range(9):
            if weights[k] <= 0:
                continue
            share = weights[k]/total
            j,l = z+k//3-1,x+k%3-1
            water[j,l] += share*vol*.982
            load[j,l] += share*carried
    return water, delta


@njit(cache=True, parallel=True)
def creep(h, hard):
    """Downslope talus transport. Each pair exchanges equal signed volume."""
    w = len(h)
    delta = np.zeros_like(h)
    for z in prange(1, w-1):
        for x in range(1, w-1):
            sum_height = 0.
            for k in range(9):
                j,l = z+k//3-1, x+k%3-1
                if z==j and x==l:
                    continue
                slope = .59+.165*(hard[j,l]+hard[z,x])
                spacing = 5.65685 if j!=z and l!=x else 4.
                diff = h[j,l]-h[z,x]
                sum_height += math.copysign(max(0.,abs(diff)-slope*spacing),diff)
            delta[z,x] = .102*sum_height
    return delta


def carve(raw, mask):
    # Preserve broad watersheds from the survey, displace tributaries by a
    # correlated field, then let the streams select their own courses.
    broad = nd.gaussian_filter(raw, 10.5)
    clean = nd.gaussian_filter(raw, 1.43)
    slope = np.hypot(*np.gradient(clean, step))
    mass = ramp(slope+.11*ramp(raw, 640, 1150), .07, .49)
    stratum = .72*noise(353, 254)+.33*noise(716, 98)+.2*noise(11, 32)
    hard = ramp(stratum, -.87, .96)
    distortion = noise(2, 96)*3.2+noise(5, 35)*1.06+noise(9, 15)*.32
    divide = (clean-broad)*.64+(raw-clean)*.24
    # Vary the strength of the ridges instead of adding a uniform height offset.
    folds = (1.28-abs(noise(12, 70)+.39*noise(14, 33)))*2.07
    surface = clean+mass*(distortion+folds+np.clip(divide,-4,4))
    sum_flow = np.zeros_like(raw)
    for i in range(7):
        order = np.argsort(surface.ravel())
        water, cut = runoff(surface, order, hard)
        flow = ramp(np.log1p(water), 2.42, 6.7)
        sum_flow += flow/7
        catchment = nd.gaussian_filter(flow, 2.4)
        # Incise widened valleys, with a much narrower active channel.
        fluvial = .55*cut+.45*nd.gaussian_filter(cut,.9)
        fluvial -= mass*(flow*.61+catchment*.98)*(.8-.45*hard)
        surface += fluvial + creep(surface, hard)
        log('Runoff', i+1, 'peak flow', round(float(water.max()), 1))
    delta = surface-raw
    delta -= .74*nd.gaussian_filter(delta, 19)
    delta = nd.gaussian_filter(delta, .59)*mask
    delta = 15.8*np.tanh(delta/15.8)
    # A signed 8-bit grid at 8 m matches the highest in-game geometry. Keep
    # full precision at 4 m for the normals and surface classification.
    packed = np.rint(delta[::2,::2]*8).astype('i2')
    return delta, packed, sum_flow, hard

def build():
    raw = hm()
    assert N == 2049 and step == 4 and len(trails)==71 and raw.shape == (N,N)
    paths, lines, mask = reserve()
    log('Fixed area', round(100*np.mean(mask==0),1), '%')
    delta, packed, flow, hard = carve(raw, mask)
    assert np.all(packed[mask[::2,::2] == 0] == 0)
    log('Relief percentiles (m)', np.round(np.percentile(delta,[0,2,25,75,98,100]),2))
    np.savez(work/'watershed.npz', delta=delta, packed=packed, flow=flow,
             hard=hard, mask=mask, paths=paths, lines=lines)
    Image.fromarray((packed+128).astype('u1')).save(data/'relief.png', compress_level=9)
    # North-up 16 bit metres over the manifest elevation range, available
    # as interchange inputs for an external terrain editor.
    for label, h in [('original',raw), ('sculpt',raw+delta)]:
        q = (h-meta['minElevM'])/(meta['maxElevM']-meta['minElevM'])
        Image.fromarray(np.rint(65535*np.clip(q,0,1)).astype('uint16')).save(work/(label+'.png'))
    for label, h in [('channels',flow),('erosion-mask',mask)]:
        Image.fromarray(np.rint(h*255).astype('u1')).save(work/(label+'.png'))
    log('OK')


if __name__ == '__main__':
    build()
