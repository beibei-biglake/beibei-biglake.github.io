"""Bake rime, bare rock, broadleaf and spruce cover at two metres per texel.
All land cover is procedural art. No satellite imagery, extra DEM or network.
"""
from numba import njit
from scipy import ndimage as nd
import numpy as np
from PIL import Image

from watershed import N, hm, data, noise, work, ramp, log


def expand(src, side=4096):
    # Cell-centred texture on a grid whose very first and last samples are
    # vertices. Match the terrain slippy-map convention in terrain.js.
    scale = (len(src)-1)/side
    return nd.affine_transform(src, [scale,scale], offset=scale*.5, output_shape=(side, side),
                               order=1, mode='nearest')


def pack(field, stem, quality):
    tex = Image.fromarray(field)
    name = data/(stem+'-4k.webp')
    tex.save(name,quality=quality,method=5)
    small = data/(stem+'-2k.webp')
    tex.resize((2048,2048),Image.Resampling.LANCZOS).save(small,quality=quality+3,method=5)
    log(stem, name.stat().st_size, small.stat().st_size)


@njit(cache=True, fastmath=True)
def plant(cover, spruce, rime, seed):
    # Each tree has an individual ellipsoidal crown, snow load and
    # species. Keep the tallest sample for interlocking tree silhouettes.
    np.random.seed(seed)
    n = 4096
    canopy = np.zeros((n,n),np.float32)
    colour = np.zeros_like(canopy)
    family = np.zeros_like(canopy)
    count = 0
    for i in range(1970000):
        z, x = np.random.random()*n, np.random.random()*n
        iz, ix = int(z*.5+.5),int(x*.5+.5)
        if np.random.random() > cover[iz,ix]:
            continue
        needle = np.random.random() < spruce[iz,ix]
        ice = rime[iz,ix]
        size = .81+.54*np.random.random()
        height = size*(11.1 if needle else 8.5)+np.random.random()*3.2
        radius = size*(1.47 if needle else 2.04)
        scale_x = radius*(.72+.61*np.random.random())
        scale_z = radius*(.69+.62*np.random.random())
        value = (.84+np.random.random()*.34)*((67+ice*107) if needle else (102+ice*93))
        count += 1
        for j in range(max(0,int(z-scale_z)),min(n,int(z+scale_z)+1)):
            w = ((j+.5-z)/scale_z)**2
            for k in range(max(0,int(x-scale_x)),min(n,int(x+scale_x)+1)):
                u = ((k+.5-x)/scale_x)**2
                t = u+w
                if t >= 1:
                    continue
                arch = (1.-t)**(.97 if needle else .47)
                h = height*(.48+.52*arch)*(.9+.2*np.random.random())
                if h < canopy[j,k]:
                    continue
                canopy[j,k] = h
                colour[j,k] = value*(.85+.27*arch+.19*(np.random.random()-.5))
                family[j,k] = 1. if needle else 0.
    return canopy, colour, family, count


def regions(height, fields):
    flow = fields['flow']
    hard = fields['hard']
    paths = fields['paths']
    lines = fields['lines']
    dz, dx = np.gradient(nd.gaussian_filter(height,.92),4)
    slope = np.hypot(dz, dx)
    fold = height-nd.gaussian_filter(height,8)
    broad = height-nd.gaussian_filter(height,27)
    frost = noise(134,245)*.27+noise(123,68)*.17+noise(7,14)*.06
    conifer = noise(493,425)*.65+noise(76,112)*.43+noise(12,32)*.21
    open_land = noise(456,235)*.58+noise(631,89)*.42+noise(84,23)*.24
    # Bright frost takes hold on exposed north-facing high shoulders. The
    # brown of leafless crowns survives in the lower, sheltered drainages.
    rime = ramp(height+dz*92+frost*205+broad*2.8,740,1196)
    spruce = ramp(conifer+.78*dz+.29*flow+.19*rime,-.36,1.12)*.94+.025
    clearance = ramp(paths,0,7)*ramp(lines,-2,9)
    rock = ramp(slope+.15*hard+.16*ramp(fold,.1,6)+noise(189,17)*.046,
                .63,.95)*(1-.74*flow)*ramp(paths,0,6)
    valley = 1-ramp(height+open_land*77+fold*1.2,442,572)
    scoured = ramp(open_land+.64*flow+.15*ramp(broad,-15,12),.84,1.59)
    timber = (1-.95*rock)*(1-.92*scoured)*(1-.91*valley)
    timber *= .92+.08*np.tanh(.65*conifer+.34*dz+.15)
    timber *= 1-.34*ramp(height,1290,1460)
    cover = timber*clearance
    # Use the same cover in distant stand placement and in the ground bake.
    mask=np.rint(np.stack([cover,rock,spruce],axis=-1)[::2,::2]*255).astype('u1')
    Image.fromarray(mask).save(data/'woods.png', compress_level=7)
    return cover, spruce, rime, rock, slope, clearance, timber


def albedo(h, fields):
    cover, spruce, rime, stone, slope, clearance, timber = regions(h,fields)
    canopy, crown, family, count = plant(cover, spruce, rime, 8337)
    log('Forest cover, rock, trees', round(cover.mean(),3), round(stone.mean(),3), count)
    # Diffuse gaps and fine branch shadows within the canopy. Shadows cast
    # across the valley are dynamic in the runtime mountain material.
    shade = nd.gaussian_filter(canopy,2.1)
    occlusion = ramp(shade-canopy, -5,9)
    frost = expand(rime)
    clear = expand(clearance)
    forest = expand(timber)*clear
    ice = expand(fields['flow'])
    n = noise(92,7,4096)*.74+noise(15,2.8,4096)*.47
    joint = expand(h)*.84+noise(116,59,4096)*1.28+n*.61
    seams = abs(np.sin(joint*.646+.65*np.sin(joint*.166)))
    bed = ramp(expand(stone)+n*.145+.13*seams-.045,.14,.86)*clear
    grain = n*11 + 19*seams - 7
    seam = ramp(ice+.12*n,.34,.98)*ramp(expand(slope),.18,.52)
    crust = 226 + 15*frost + 9*n + seam*22
    # Snow remains visible between deciduous branches. The ground underneath
    # an evergreen stand receives less skylight.
    ground = crust*(1-forest*(.19+.39*occlusion)) + grain*.46
    value = ground*(1-bed)+(81+grain*2.11+frost*27)*bed
    leaf = ramp(canopy,0,4.8)
    value += leaf*(crown-value)*(.82+.155*family)
    # One shared texture, with cool green spruce, warm twig and graphite
    # outcrop regions. All colours are sRGB, linearized by the GPU sampler.
    tone = (1-family)*leaf*(1-.84*frost)
    purple = frost*leaf
    sky = (1-leaf)*(1-bed)*clear
    pic = np.empty((4096,4096,3),np.uint8)
    for channel,(bare,pine,tint,cap,rock) in enumerate([
            (8,-17,1,-10,6),(-1,4,5,-4,3),(-8,7,11,9,2)]):
        a = value+tone*bare+family*pine+purple*tint+sky*cap+bed*rock
        pic[:,:,channel] = np.clip(a,8,254).astype('u1')
    # Keep the near trail area free of any distant tree shapes.
    pack(pic, 'winter-cover', 84)
    return canopy, stone

def normals(raw, h, fields, canopy, stone):
    mesh = raw[::2,::2]+fields['packed'].astype('f')*.125
    # Normal map contains only the residual above the rendered geometry.
    dz, dx = np.gradient(expand(mesh),2)
    ice = expand(ramp(fields['paths'],0,14))
    grain = .124*noise(44,6,4096)+.074*noise(99,3.4,4096)
    fracture = abs(noise(15,12,4096)*.72+noise(47,26,4096)*.28)
    detail = grain+expand(stone)*(.93*fracture+grain*2.12)
    detail += .186*nd.gaussian_filter(canopy,.63)
    tz, tx = np.gradient(expand(h)+ice*detail,2)
    nx = (dx-tx)/np.sqrt(1+dx*dx)
    ny = ((tz-dz)*(1+dx*dx)-dx*dz*(tx-dx))/np.sqrt((1+dx*dx)*(1+dx*dx+dz*dz))
    nz = (1+tx*dx+tz*dz)/np.sqrt(1+dx*dx+dz*dz)
    norm = np.sqrt(nx*nx+ny*ny+nz*nz)
    tex = np.empty((4096,4096,3),'u1')
    for i,v in enumerate([nx,ny,nz]):
        tex[:,:,i] = np.clip(np.rint(128+127*v/norm),0,255).astype('u1')
    pack(tex, 'winter-normal', 83)


def build():
    raw = hm()
    fields = np.load(work/'watershed.npz')
    h = raw+fields['delta']
    canopy,stone = albedo(h, fields)
    normals(raw, h, fields, canopy, stone)
    log('OK')


if __name__=='__main__':
    build()
