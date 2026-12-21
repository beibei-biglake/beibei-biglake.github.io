from pathlib import Path
import numpy as np, json, math, struct, urllib.request, concurrent.futures
from PIL import Image, ImageDraw
root=Path(__file__).resolve().parent
data=root.parents[3]/'data/sim/beidahu'
meta=json.loads((data/'manifest.json').read_text('utf8'))
def hm():
    a=np.array(Image.open(data/'heightmap.png'),dtype='f')
    return meta['minElevM']+(a[:,:,0]*256+a[:,:,1])*(meta['maxElevM']-meta['minElevM'])/65535
def sample(a,x,z):
    i=x.astype('i');j=z.astype('i')
    u=(x-i).astype('f');v=(z-j).astype('f')
    return (1-v)*((1-u)*a[j,i]+u*a[j,i+1])+v*((1-u)*a[j+1,i]+u*a[j+1,i+1])
def ring():
    lat,lon=meta['centerLatLon']
    def merc(x,z):
        return ((lon+x/(111319.488*math.cos(math.radians(lat)))+180)/360*2048,(1-np.arcsinh(np.tan(np.radians(lat-z/111132.954)))/math.pi)*1024)
    x0,z0=map(int,merc(-18400,-18400));x1,z1=map(int,merc(18400,18400))
    cache=root/'work';cache.mkdir(exist_ok=True)
    def fetch(t):
        x,y=t
        path=cache/f'{x}-{y}.png'
        for host in ['https://s3.amazonaws.com/elevation-tiles-prod','https://elevation-tiles-prod.s3.amazonaws.com']:
            if path.exists():break
            try:path.write_bytes(urllib.request.urlopen(f'{host}/terrarium/11/{x}/{y}.png',timeout=12).read())
            except OSError:continue
        a=np.array(Image.open(path),dtype='f')
        return a[:,:,0]*256+a[:,:,1]+a[:,:,2]/256-32768
    with concurrent.futures.ThreadPoolExecutor(6) as pool:
        tiles=list(pool.map(fetch,[(x,y) for y in range(z0,z1+1) for x in range(x0,x1+1)]))
    a=np.vstack([np.hstack(tiles[k:k+x1-x0+1]) for k in range(0,len(tiles),x1-x0+1)])
    print('tiles',len(tiles),a.shape,flush=True)
    def height(x,z):
        u,v=merc(x,z)
        return sample(a,(u-x0)*256-.5,(v-z0)*256-.5)
    H=hm()
    def perimeter(n):
        u=np.arange(n)*2./n-1
        x=np.r_[u,np.ones(n),-u,-np.ones(n)]
        return x,np.roll(x,n)
    x,z=perimeter(1024)
    h=np.r_[H[0,:-1:2],H[:-1:2,-1],H[-1,:0:-2],H[:0:-2,0]]
    verts=[np.c_[x*4096,h,z*4096]]
    x,z=perimeter(128)
    delta=h[::8]-height(x*4096,z*4096)
    faces=[]
    for j in range(1,39):
        t=(j/38)**1.55
        r=4096+(18000/np.hypot(x,z)-4096)*t
        y=height(x*r,z*r)+delta*np.exp(-(r-4096)/180)
        verts.append(np.c_[x*r,y,z*r])
        k=4096+(j-1)*512
        for i in range(512):
            b=k+i;c=k+(i+1)%512
            if j==1:
                for d in range(8):
                    m=8*i+d
                    faces.append((m,(m+1)%4096,b if d<4 else c))
                faces.append((8*i+4,c,b))
            else:faces.extend([(b-512,c-512,b),(c-512,c,b)])
    v=np.vstack(verts).astype('<f4')
    f=np.array(faces,dtype='<u2')
    normal=np.cross(v[f[:,1]]-v[f[:,0]],v[f[:,2]]-v[f[:,0]])
    assert normal[:,1].min()>0
    n=np.zeros_like(v)
    for col in f.T:np.add.at(n,col,normal)
    n/=np.linalg.norm(n,axis=1)[:,None]
    sun=np.clip(n@[-.68,.45,.57],0,1)
    snow=np.clip((v[:,1]-750)/600,0,1)
    col=np.clip(np.array([.048,.102,.145])+sun[:,None]*[.18,.214,.22]+snow[:,None]*[.19,.22,.25],0,1)
    weight=np.clip((np.max(abs(v[:,[0,2]]),axis=1)-4096)/1200,0,1)[:,None]
    col=weight*col+(1-weight)*[.107,.188,.223]
    rgba=np.c_[col*255,np.full(len(v),255)].astype('u1')
    chunks=[v.tobytes(),rgba.tobytes(),f.tobytes()]
    views=[];buf=b''
    for chunk in chunks:
        views.append(dict(buffer=0,byteOffset=len(buf),byteLength=len(chunk)))
        buf+=chunk
    access=[dict(bufferView=0,componentType=5126,count=len(v),type='VEC3',min=v.min(0).tolist(),max=v.max(0).tolist()),dict(bufferView=1,componentType=5121,count=len(v),type='VEC4',normalized=True),dict(bufferView=2,componentType=5123,count=f.size,type='SCALAR')]
    doc=dict(asset=dict(version='2.0',copyright=meta['attribution']),scene=0,scenes=[dict(nodes=[0])],nodes=[dict(mesh=0)],meshes=[dict(primitives=[dict(attributes=dict(POSITION=0,COLOR_0=1),indices=2,material=0)])],materials=[dict(pbrMetallicRoughness=dict(metallicFactor=0,roughnessFactor=1))],accessors=access,bufferViews=views,buffers=[dict(byteLength=len(buf))])
    js=json.dumps(doc).encode();js+=b' '*(-len(js)%4)
    out=root/'distant-mountains.glb'
    out.write_bytes(struct.pack('<4sII I4s',b'glTF',2,28+len(js)+len(buf),len(js),b'JSON')+js+struct.pack('<I4s',len(buf),b'BIN\0')+buf)
    raw=out.read_bytes()
    assert struct.unpack_from('<4sII',raw)==(b'glTF',2,len(raw)) and len(raw)<=800000
    print('ring',len(f),len(raw),v.min(0),v.max(0))
if __name__=='__main__':ring()

