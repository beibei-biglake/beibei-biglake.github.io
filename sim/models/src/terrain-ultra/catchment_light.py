"""Horizon visibility over the sculpted DEM for the two solar presets."""
import numpy as np
import math
from scipy import ndimage as nd
from PIL import Image
from numba import njit, prange
from watershed import work, data, hm, ramp, log


@njit(cache=True, parallel=True, fastmath=True)
def trace(h, dx, dz, distances):
    size = len(h)
    slopes = np.zeros_like(h)
    length = math.hypot(dx,dz)
    ux,uz = dx/length, dz/length
    for iz in prange(size):
        for ix in range(size):
            high = 0.
            for n in distances:
                x = ix+n*ux
                z = iz+n*uz
                if x<0 or z<0 or x>=size-1 or z>=size-1:
                    break
                i,j = int(x),int(z)
                a,b = x-i,z-j
                p = h[j,i]*(1-a)+h[j,i+1]*a
                q = h[j+1,i]*(1-a)+h[j+1,i+1]*a
                s = (p+(q-p)*b-h[iz,ix]-1.1)/(4*n)
                high = max(high, s)
            slopes[iz,ix] = high
    return slopes


def make_light():
    result = np.load(work/'watershed.npz')
    height = hm()+result['delta']
    samples = np.geomspace(6,1400,50,dtype='f')
    channels=[]
    for x,y,z in [(.86,.30,-.38), (.95,.16,-.27)]:
        tangent = y/math.hypot(x,z)
        angle = trace(height, x, z, samples)
        light = nd.gaussian_filter(1-ramp(angle,tangent-.041,tangent+.041),.98)
        log('Sun visibility',round(float(light.mean()),3))
        channels.append(light)
    # Occlusion by the opposite valley wall. Avoid multiplying the usual
    # per-normal cosine term into the result twice on a uniform incline.
    occlusion = np.zeros_like(height)
    distances = np.geomspace(2,410,23,dtype='f')
    for i in range(6):
        a = math.pi*i/6
        x,z = math.cos(a),math.sin(a)
        lo = trace(height, x, z, distances)
        hi = trace(height, -x, -z, distances)
        occlusion += (lo*lo/(1+lo*lo)+hi*hi/(1+hi*hi))/12
    sky = nd.gaussian_filter(1-ramp(occlusion,.015,.24),1.28)
    log('Sky visibility',round(float(sky.mean()),3))
    channels.append(sky)
    rgb=np.rint(255*np.stack(channels,axis=-1)).astype('u1')
    img=Image.fromarray(rgb).resize((2048,2048), Image.Resampling.LANCZOS)
    img.save(data/'horizon.webp',quality=95, method=5)
    log('Horizon', (data/'horizon.webp').stat().st_size)


if __name__=='__main__':
    make_light()
