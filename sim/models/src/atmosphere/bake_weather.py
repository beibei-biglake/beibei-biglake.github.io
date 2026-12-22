"""Bake a wraparound 3-D cloud field and its four directional light buffers.

All fields are generated. The game evaluates optical depth per camera ray.
Coordinate order on disk: layers of square XZ density grids, bottom first.
"""
from pathlib import Path
from time import perf_counter
import gzip
import struct

import numpy as np
from numba import njit, prange
from scipy import ndimage as nd
from PIL import Image

target=Path(__file__).resolve().parents[2]
span=23400
thickness=1250
width=256
depth=40
fine=72
start=perf_counter()
rng=np.random.default_rng(354022)
light_day=[.86,.30,-.38]
light_dawn=[.95,.16,-.27]


def log(*args):
    print(round(perf_counter()-start,1),*args,flush=True)


def ease(x,lo=0.,hi=1.):
    t=np.clip((x-lo)/(hi-lo),0.,1.)
    return t*t*(3-2*t)


def field(shape,frequency):
    src=rng.standard_normal(frequency,dtype='f')
    return nd.affine_transform(src,np.divide(frequency,shape),output_shape=shape,
                               mode='grid-wrap',order=3)


def clouds():
    size=(depth,width,width)
    def n2(n,m):
        return field((width,width),(n,m))
    def n3(k,n,m):
        return field(size,(k,n,m))
    h=(np.arange(depth,dtype='f')[:,None,None]+.5)/depth
    shelf=.67*n2(4,4)+.43*n2(8,7)+.28*n2(16,11)+.19*n2(35,25)
    order=n2(14,17)
    base=.078+.036*n2(8,9)+.018*order
    chaos=.42*n3(2,9,7)+.35*n3(3,21,18)+.232*n3(5,39,34)+.145*n3(8,75,63)+.069*n3(17,154,131)
    coverage=.606*shelf+.375*order+.80*chaos
    amplitude=.40+.47*ease(.82*shelf+.48*order+.44*chaos,-.2,1.3)
    compactness=ease(coverage,.130,1.13)
    compactness*=ease(h,base,base+.193)*ease(h,amplitude,amplitude-.23)
    # A wind-sheared stratum at the top and a few detached puffs below.
    wisps=n2(19,7)*.63+n2(47,12)*.46+n2(74,19)*.29
    canopy=.47*ease(wisps+.46*chaos,.65,1.83)*ease(h,.72,.86)*ease(h,.991,.84)
    density=np.maximum(compactness,canopy)
    # The camera starts close to the centre of the field. Keep a broken
    # window in the direction of the low winter sun rather than a solid lid.
    x,z=np.meshgrid((np.arange(width,dtype='f')+.5)/width-.5,
                    (np.arange(width,dtype='f')+.5)/width-.5)
    def opening(x0,z0,a,b,tilt):
        radial=np.hypot((x-x0)/a,((z-z0)+tilt*(x-x0))/b)
        return ease(radial+.134*order+.24*chaos,.55,1.4)
    clear=opening(.111,-.054,.122,.082,.26)*opening(.322,-.056,.151,.067,.24)
    density*=.027+.973*clear
    density=ease(density,.018,.945)
    density[0]=0.
    density[-1]=0.
    log('Sky cover',np.round(np.mean(density.max(axis=0)>.1),3),'density',density.mean())
    return np.ascontiguousarray(density,dtype='f')

@njit(cache=True,parallel=True)
def directional(field,sx,sy,sz):
    layers,size,_=field.shape
    lighting=np.ones_like(field)
    footprint=np.empty((size,size),dtype=np.float32)
    dx=sx/(sy*span)*size*thickness/layers
    dz=sz/(sy*span)*size*thickness/layers
    optical=np.sqrt(sx*sx+sy*sy+sz*sz)*thickness/(sy*layers)*.0036
    for z in prange(size):
        for x in range(size):
            for k in range(-1,layers):
                if k>=0 and field[k,z,x]<.0001:
                    continue
                total=0.
                for y in range(k+1,layers):
                    u=x+dx*((y-k) if k>=0 else (y+.5))
                    v=z+dz*((y-k) if k>=0 else (y+.5))
                    i,j=int(np.floor(u)),int(np.floor(v))
                    a,b=u-i,v-j
                    l=field[y,j%size,i%size]*(1-a)+field[y,j%size,(i+1)%size]*a
                    r=field[y,(j+1)%size,i%size]*(1-a)+field[y,(j+1)%size,(i+1)%size]*a
                    total+=l*(1-b)+r*b
                if k<0:
                    footprint[z,x]=np.exp(-total*optical*.72)
                else:
                    depth=(total+.26*field[k,z,x])*optical
                    lighting[k,z,x]=np.exp(-depth*.845)
    return lighting,footprint


@njit(cache=True, parallel=True)
def worley(sites,n):
    m=len(sites)
    out=np.empty((n,n,n),dtype=np.float32)
    for k in prange(n):
        for j in range(n):
            for i in range(n):
                x,z,y=i*m/n,j*m/n,k*m/n
                a,b,c=int(x),int(z),int(y)
                near=4.
                for t in range(27):
                    p,q,r=a+t%3-1,b+(t//3)%3-1,c+t//9-1
                    v=sites[r%m,q%m,p%m]
                    d=(x-p-v[0])**2+(z-q-v[1])**2+(y-r-v[2])**2
                    near=min(near,d)
                out[k,j,i]=np.sqrt(near)
    return out


def detail():
    shape=(fine,)*3
    a=worley(rng.random((6,6,6,3),dtype='f'),fine)
    b=worley(rng.random((14,14,14,3),dtype='f'),fine)
    c=field(shape,(5,5,5))*.114+field(shape,(18,18,18))*.083+field(shape,(32,32,32))*.037
    return np.clip(.54+c+(.49-a)*.613+(.53-b)*.382,0.,1.)


def cirrus():
    # Two differently oriented ice-crystal plumes with fine wisps. Warp the coordinates before the fine striations.
    size=1024
    shape=(size,size)
    def layer(n,m):
        return field(shape,(n,m))
    z,x=np.indices(shape,dtype='f')
    bend=layer(5,4)*32+layer(14,9)*5+layer(39,19)*2.8
    comb=layer(46,6)*.52+layer(102,13)*.46+layer(242,23)*.29+layer(412,74)*.22
    comb+=.16*layer(819,183)+.33*layer(16,8)
    def warp(arr,xi,zi):
        return nd.map_coordinates(arr,[zi,xi],mode='grid-wrap',order=3)
    feather=warp(comb,x+bend*1.8,z+bend*.82)
    sky=layer(5,4)*.66+layer(12,9)*.42+layer(29,18)*.29
    upper=ease(feather+.84*sky,-.43,1.71)*ease(sky,-.84,.57)
    sweep=ease(warp(comb,x+bend*.48,z+.44*bend)+sky*.4,-.85,1.6)
    tile=np.stack([upper,sweep,.55*upper+.45*sweep],axis=2)
    Image.fromarray(np.rint(tile*255).astype('u1')).save(target/'cirrus.webp',quality=93,method=5)


def bake():
    rho=clouds()
    log('Computing direct and diffuse visibility')
    day,daylight=directional(rho,*light_day)
    dawn,morning=directional(rho,*light_dawn)
    sky=np.exp(-.14*np.cumsum(rho[::-1],axis=0)[::-1])
    volume=np.stack([rho,day,dawn,sky],axis=-1)
    volume[rho<.002]=0.
    # Premultiply energy, so interpolation near an empty voxel preserves
    # thin silver linings without a dark fringe.
    volume[:,:,:,1:]*=rho[:,:,:,None]
    detail_field=detail()
    shadow=nd.gaussian_filter(np.stack([daylight,morning],axis=2),(.991,.991,0),mode='wrap')
    log('Mean shadow transmission',shadow.mean((0,1)))
    # BA store two continuous fields for irregular thermal inversions.
    shape=(width,width)
    fold=.61*field(shape,(6,5))+.34*field(shape,(14,12))+.18*field(shape,(30,27))
    curls=.51*field(shape,(9,8))+.42*field(shape,(24,17))+.23*field(shape,(56,39))+.17*field(shape,(94,83))
    shadow=np.dstack((shadow,ease(fold,-1.49,1.49),ease(curls,-1.45,1.45)))
    chunks=[struct.pack('<4I',2,width,depth,fine)]
    for a in [volume,detail_field,shadow]:
        b=np.rint(a*255).astype('u1').tobytes()
        chunks.append(b)
    dest=target/'winter-air.bin'
    dest.write_bytes(gzip.compress(b''.join(chunks),compresslevel=7,mtime=0))
    log('Volume bytes',dest.stat().st_size)
    cirrus()
    log('Cirrus bytes',(target/'cirrus.webp').stat().st_size)


if __name__=='__main__':
    bake()
