"""Seamless fractured slate, iron stains, feldspar flecks and snow pockets.

Both maps are derived from one synthetic periodic displacement field.
+V in the shader is vertical, while row number increases towards the bottom.
"""
import numpy as np
from numba import njit
from scipy import ndimage as nd
from PIL import Image
from watershed import log, ramp, work, data

size=1536
axis=(np.arange(size,dtype='f')+.5)/size
rng=np.random.default_rng(317)


def noise(n):
    grid=rng.normal(size=(n,n)).astype('f')
    a=(np.arange(size,dtype='f')+.5)*(n/size)
    return nd.map_coordinates(grid, np.broadcast_arrays(a[:,None],a[None,:]),
                              order=3, mode='grid-wrap')


@njit(cache=True)
def cells(u,v,sites):
    # Distance to the two nearest jittered fracture centres. The bisector
    # is the common boundary of two different, slightly inclined slabs.
    h,w=sites.shape[:2]
    out=np.empty((3,len(u),len(u)),dtype=np.float32)
    for j in range(len(v)):
        for i in range(len(u)):
            x,z=u[j,i]*w,v[j,i]*h
            ix,iz=int(np.floor(x)),int(np.floor(z))
            d0=d1=100.
            planar=identity=0.
            for k in range(9):
                a,b=ix+k%3-1,iz+k//3-1
                site=sites[b%h,a%w]
                dx,dz=x-a-site[0],z-b-site[1]
                d=dx*dx+dz*dz
                if d<d0:
                    d1=d0
                    d0=d
                    planar=(site[2]-.5)+dx*(site[3]-.5)+dz*(site[4]-.57)
                    identity=site[2]
                elif d<d1:
                    d1=d
            out[0,j,i]=np.sqrt(d1)-np.sqrt(d0)
            out[1,j,i]=planar
            out[2,j,i]=identity
    return out


def fracture():
    flow=noise(4)*.013+noise(13)*.0038+noise(29)*.0017
    grit=noise(43)*.56+noise(91)*.24+noise(186)*.135+noise(398)*.071+noise(972)*.038
    shift=flow+grit*.0019
    u=axis[None,:]+shift*.76+.042*np.sin(axis[:,None]*np.pi*2)
    v=axis[:,None]+shift*.41+.032*np.sin(axis[None,:]*np.pi*2)+.0014*grit
    a,b,identity=cells(u,v,rng.uniform(.13,.87,(11,6,5)).astype('f'))
    c,d,_=cells(u+flow*.11,v,rng.uniform(.05,.95,(19,24,5)).astype('f'))
    fine=noise(125)*.74+noise(250)*.41+noise(570)*.28+noise(1256)*.19
    join=ramp(a+grit*.026,0,.12)
    chip=ramp(c+fine*.048,.005,.14)
    # Slightly tilted beds split at different heights inside each block.
    bedding=v*35+identity*2.7+grit*.14+fine*.045
    bed=abs(np.sin(np.pi*bedding))
    vein=ramp(bed,.025,.28)
    influence=ramp(noise(5)+.45*noise(12),-.81,1.05)
    rock=.127*b+.073*join+.048*d+.03*chip+.026*grit+fine*.0048+.024*vein*influence
    rock=nd.gaussian_filter(rock,.95,mode='wrap')
    spacing=13.6/size
    gz=(np.roll(rock,-1,0)-np.roll(rock,1,0))/(2*spacing)
    gx=(np.roll(rock,-1,1)-np.roll(rock,1,1))/(2*spacing)
    n=np.stack((-.68*gx,.68*gz,np.ones_like(gz)),axis=-1)
    n/=np.linalg.norm(n,axis=2)[:,:,None]
    exposure=nd.gaussian_filter(rock,8,mode='wrap')-rock
    # Thin pockets on upward ledges. Break up uninterrupted lines of snow.
    flake=ramp(nd.gaussian_filter(n[:,:,1],1.6,mode='wrap')+fine*.074+.21*influence,.48,.84)
    snow=np.maximum(flake,nd.gaussian_filter(flake,2.11,mode='wrap')*.9)
    cavity=ramp(exposure,-.044,.058)
    metal=ramp(1.2*noise(12)+noise(32)+.87*fine,.6,2.)
    rough=ramp(noise(214)+.6*noise(729)+grit,-1.19,1.12)
    value=65+51*identity+grit*17+fine*12+19*(rough-.5)
    value*=.69+.21*join+.10*chip-.22*(1-vein)*influence
    value*=1.14-.53*cavity
    streak=1-ramp(abs(noise(8)+.3*grit+.165*fine),.018,.092)
    value+=streak*(26+39*rough)
    diffuse=np.empty_like(n)
    for k,(base,stain,ice) in enumerate([(-4,23,205),(0,8,220),(4,-10,239)]):
        diffuse[:,:,k]=(value+base+stain*metal)*(1-snow)+(ice+fine*9)*snow
    n=n*(1-snow[:,:,None]*.48)+np.array([0,.21,.55],dtype='f')*snow[:,:,None]
    n/=np.linalg.norm(n,axis=2)[:,:,None]
    for name,field,q in [('granite',diffuse,91),('granite-normal',n*127+128,88)]:
        im=Image.fromarray(np.rint(np.clip(field,0,255)).astype('u1'))
        f=data/(name+'.webp')
        im.save(f,quality=q,method=4)
        im.resize((640,640),Image.Resampling.LANCZOS).save(work/(name+'.png'))
        log(name,f.stat().st_size)


if __name__=='__main__':
    fracture()
