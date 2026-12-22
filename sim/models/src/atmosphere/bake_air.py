"""Integrate single scattering above the winter resort for its two solar angles.
The runtime sky interpolates by elevation and relative azimuth. Distances in km.
"""
from pathlib import Path
from math import sqrt, pi, cos, sin, exp
import numpy as np
from numba import njit, prange
from PIL import Image

root=Path(__file__).resolve().parents[2]
radius=6360.
top=radius+86.
observer=radius+1.
beta=np.array([[.0058,.0136,.0331],[.0021,.0021,.0021],[.00052,.00143,.00011]])
solar=np.array([1.,.967,.913])


@njit(cache=True,inline='always')
def density(height):
    return exp(-height/7.99),exp(-height/1.24),max(0.,1.-abs(height-24.)/15.)


@njit(cache=True,inline='always')
def to_air(r,dot):
    return sqrt(dot*dot+top*top-r*r)-dot


@njit(cache=True)
def path_to_sun(r,dot):
    end=to_air(r,dot)
    air=aerosol=absorb=0.
    t=0.
    for i in range(20):
        offset=((i+1)/20.)**2*end
        s=(offset+t)*.5
        h=sqrt(r*r+s*(s+2*dot))-radius
        if h<0:
            return 1.e9,1.e9,1.e9
        a,b,c=density(h)
        air+=a*(offset-t)
        aerosol+=b*(offset-t)
        absorb+=c*(offset-t)
        t=offset
    return air,aerosol,absorb

@njit(cache=True,parallel=True)
def scattering(sun_y):
    width=257
    height=129
    lut=np.zeros((height,width,3),dtype=np.float32)
    for j in prange(height):
        y=(j/(height-1))**2
        d=observer*y
        end=to_air(observer,d)
        for i in range(width):
            # Dot product between the camera ray and the sun vector.
            mu=sqrt((1.-y*y)*(1.-sun_y*sun_y))*cos(i*pi/(width-1))+y*sun_y
            phase=.75*(1.+mu*mu)/(4*pi)
            g=.695
            mie=(1.-g*g)/(4*pi*(1.+g*g-2*g*mu)**1.5)
            prev=air=aerosol=absorb=0.
            for k in range(64):
                nxt=((k+1)/64.)**1.55*end
                step=nxt-prev
                t=(prev+nxt)*.5
                r=sqrt(observer*observer+t*(t+2*d))
                a,b,c=density(r-radius)
                view=(air+a*step*.5,aerosol+b*step*.5,absorb+c*step*.5)
                toward=path_to_sun(r,observer*sun_y+t*mu)
                for ch in range(3):
                    tau=0.
                    for m in range(3):
                        tau+=beta[m,ch]*(view[m]+toward[m])
                    power=phase*a*beta[0,ch]+.866*mie*b*beta[1,ch]
                    lut[j,i,ch]+=step*solar[ch]*exp(-tau)*power
                air+=a*step
                aerosol+=b*step
                absorb+=c*step
                prev=nxt
    return lut


def lightmap():
    values=[]
    for sun in [(.86,.3,-.38),(.95,.16,-.27)]:
        y=sun[1]/sqrt(sum(k*k for k in sun))
        r=scattering(y)
        print('Atmosphere',round(y,3),np.round(r[[0,32,64,96,128],128,:],4),flush=True)
        # Store a square root curve to preserve precision in dim channels.
        values.append(np.sqrt(np.clip(r*7.2,0.,1.)))
    img=np.rint(255*np.vstack(values)).astype('u1')
    Image.fromarray(img).save(root/'airlight.png',compress_level=9)


if __name__=='__main__':
    lightmap()
