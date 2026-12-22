"""Bake the 18 km outer slopes as concentric Terrarium elevation profiles.

Data: Mapzen Terrain Tiles on AWS (https://registry.opendata.aws/terrain-tiles/).
See https://github.com/tilezen/joerd/blob/master/docs/attribution.md.
This is the same geographic projection as ring.py, sampled more densely.
"""
import concurrent.futures
from io import BytesIO
import math
import urllib.request
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as nd

from watershed import work, meta, data, hm, log, ramp
from ring import sample

zoom = 12
side = 2**zoom
radius = 18000
half = meta['worldSizeM']/2
inner_n = 1024
edge_n = 512
rows = 168
lat, lon = meta['centerLatLon']


def merc(x,z):
    u = (lon+x/(111319.488*math.cos(math.radians(lat)))+180)*side/360
    v = (1-np.arcsinh(np.tan(np.radians(lat-z/111132.954)))/math.pi)*side/2
    return u, v


def tile(pair):
    x,y = pair
    cache = work/('terrain-%d-%d-%d.png' % (zoom,x,y))
    if cache.exists():
        img = Image.open(cache)
    else:
        prefix = 'elevation-tiles-prod'
        hosts = ['https://s3.amazonaws.com/'+prefix,'https://'+prefix+'.s3.amazonaws.com',
                 'https://'+prefix+'-eu.s3.amazonaws.com']
        for host in hosts:
            try:
                url = f'{host}/terrarium/{zoom}/{x}/{y}.png'
                with urllib.request.urlopen(url,timeout=16) as response:
                    b = response.read()
                img = Image.open(BytesIO(b))
                img.load()
                assert img.size == (256,256) and img.mode in ('RGB','RGBA')
                cache.write_bytes(b)
                break
            except (OSError, AssertionError) as e:
                log('Terrain', x, y, e)
        else:
            raise RuntimeError(f'Missing tile {x},{y}')
    a = np.asarray(img,dtype='f')
    h = a[:,:,0]*256 + a[:,:,1] + a[:,:,2]/256 - 32768
    assert np.isfinite(h).all()
    return h


def terrain():
    x0,z0 = map(int,merc(-radius-301,-radius-301))
    x1,z1 = map(int,merc(radius+301,radius+301))
    width = x1-x0+1
    keys = [(x,z) for z in range(z0,z1+1) for x in range(x0,x1+1)]
    log('Profiles use',len(keys),'tiles at zoom',zoom)
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        tiles = list(pool.map(tile,keys))
    arr = np.vstack([np.hstack(tiles[k:k+width]) for k in range(0,len(keys),width)])
    log('Range DEM',arr.shape,float(arr.min()),float(arr.max()))
    def height(x,z):
        u,v = merc(x,z)
        return sample(arr,(u-x0)*256-.5,(v-z0)*256-.5)
    return height

def build():
    from watershed import runoff, noise
    from catchment_light import trace
    height = terrain()
    size = 2049
    extent = radius+180
    scale = 2*extent/(size-1)
    axis = np.linspace(-extent,extent,size,dtype='f')
    raw = height(axis[None,:],axis[:,None])
    low = nd.gaussian_filter(raw,6)
    mid = nd.gaussian_filter(raw,1.4)
    steep = np.hypot(*np.gradient(mid,scale))
    # Mild relief enhancement, same watershed rules as the central tile.
    def field(seed,metres):
        return noise(seed,metres*half/extent,size)
    mass = ramp(steep,.02,.35)
    corr = .49*(raw-low)+field(16,250)*9+field(24,122)*3.1+field(154,67)*1.68
    base = raw+mass*corr
    hard = ramp(field(191,405),-.94,.95)
    for i in range(3):
        water,delta = runoff(base*(4/scale),np.argsort(base.ravel()),hard)
        flow = ramp(np.log1p(water),2.26,6.16)
        cut = mass*(flow*2.4+nd.gaussian_filter(flow,1.25)*4.8)
        base += delta*3.8-cut
    relief = nd.gaussian_filter(base-raw,.52)
    terrain_h = raw+relief-.64*nd.gaussian_filter(relief,11)
    # Generate soft occlusion for both solar presets. Store it as vertex
    # colours so the distant landscape needs no extra visibility sampler.
    sky = []
    for x,y,z in [(.86,.30,-.38),(.95,.16,-.27)]:
        angle = trace(terrain_h*(4/scale),x,z,np.geomspace(2.4,391,44,dtype='f'))
        slope = y/math.hypot(x,z)
        sky.append(nd.gaussian_filter(1-ramp(angle,slope-.044,slope+.044),.86))
    dz,dx = np.gradient(terrain_h,scale)
    timber = np.clip(.4+field(231,372)*.161+field(316,137)*.127+field(669,64)*.038+
                     .16*dz-.1*flow, 0,1)
    norm = 1/np.sqrt(1+dx*dx+dz*dz)
    bands = np.stack([.5-.5*dx*norm,.5-.5*dz*norm,timber],axis=-1)
    img = Image.fromarray(np.rint(bands*255).astype('u1'))
    img.resize((2048,2048),Image.Resampling.LANCZOS).save(data/'range-normal.webp',quality=92,method=4)

    def project(src,x,z):
        return sample(src,(x+extent)/scale,(z+extent)/scale)
    u = np.arange(edge_n)*2./edge_n-1
    vx = np.r_[u,np.ones(edge_n),-u,-np.ones(edge_n)]
    vz = np.roll(vx,edge_n)
    H = hm()
    rim = np.r_[H[0,:-1:4], H[:-1:4,-1], H[-1,:0:-4], H[:0:-4,0]]
    adjust = rim-project(terrain_h,vx*half,vz*half)
    # Decimetre-scale grading along a polar grid; the result is constant
    # width on disk, with the highest density along the visible inner edge.
    t = np.arange(1,rows+1)[:,None]/rows
    r = half+(radius/np.hypot(vx,vz)-half)*t*(.252+.748*t)
    wx,wz = r*vx,r*vz
    y = project(terrain_h,wx,wz)+adjust*np.exp(-(r-half)/218)
    q = np.rint(y*4).astype('u2')
    assert 0 < y.min() < y.max() < 16383
    rgb = np.empty((rows,edge_n*4,3),'u1')
    rgb[:,:,0]=q>>8
    rgb[:,:,1]=q&255
    sunlight = [np.rint(project(vis,wx,wz)*15).astype('u1') for vis in sky]
    rgb[:,:,2]=(sunlight[0]<<4)+sunlight[1]
    Image.fromarray(rgb).save(data/'range.png',compress_level=9)
    log('Foothills', y.shape, 'm',float(y.min()),float(y.max()),
        'normal', (data/'range-normal.webp').stat().st_size,
        'profiles', (data/'range.png').stat().st_size)


if __name__=='__main__':
    build()
