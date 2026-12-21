from ring import *
from PIL import ImageFilter
N=4096
def up(a):return np.asarray(Image.fromarray(a).resize((N,N),Image.Resampling.BICUBIC),dtype='f')
rng=np.random.default_rng(43)
def noise(n):return up(rng.standard_normal((n,n),dtype='f'))
def save(c,name):
    im=Image.fromarray(np.clip(c,0,255).astype('u1'))
    im.save(root/(name+'.png'),compress_level=3)
    im.resize((2048,2048),Image.Resampling.LANCZOS).save(root/(name.replace('-4k','')+'-2k.webp'),quality=92,method=3)
H=hm()
assert H.shape==(2049,2049) and meta['worldSizeM']==8192
# Cell-centre alignment with ortho camera (north first).
def expand(a):
    x=np.clip((np.arange(N)+.5)*(len(a)-1)/N,0,len(a)-1.001)
    return sample(a,x[None,:],x[:,None])
original=expand(H)
splat=Image.open(data/'splatmap.png')
mask=expand(np.array(splat.getchannel(0),dtype='f'))/255
forest=expand(np.array(splat.getchannel(1),dtype='f'))/255
trails=json.loads((data/'trails.json').read_text('utf8'))['trails']
assert len(trails)==71
paths=Image.new('L',(N,N))
d=ImageDraw.Draw(paths)
for t in trails:
    pts=[(2048+x/2,2048+z/2) for x,y,z in t['points']]
    d.line(pts,255,width=max(2,round(t['halfWidth']*.88)),joint='curve')
mask=np.maximum(mask,np.array(paths.filter(ImageFilter.GaussianBlur(.8)),dtype='f')/255)
protected=np.array(Image.fromarray(np.ceil(mask*255).astype('u1')).filter(ImageFilter.MaxFilter(7)))>0
gz,gx=np.gradient(original,2)
slope=np.hypot(gx,gz)
rock=np.clip((slope-math.tan(math.radians(32)))*5,0,1)
del gz,gx
fold=noise(392)
fine=noise(1300)
ridge=abs(fold*.77+fine*.23)-.6
edge=np.minimum(np.arange(N),np.arange(N)[::-1]).astype('f')
detail=((.18+.48*rock)*ridge+.055*fine+.023*noise(3096))*np.clip(slope*2,0,1)
detail*=np.clip(np.minimum(edge[:,None],edge[None,:])/24,0,1)
detail[protected]=0
mesh=H[::2,::2].copy()
mesh[1:-1,1:-1]+=detail[4:-1:4,4:-1:4]
np.save(root/'work/mesh.npy',mesh)
print('heights',mesh.shape,mesh.min(),mesh.max(),len(trails),protected.mean(),flush=True)
# Tangent residual over 8m smooth geometry, north = +bitangent.
base=expand(mesh)
dz,dx=np.gradient(original+detail,2)
bz,bx=np.gradient(base,2)
nx=(bx-dx)/np.sqrt(1+bx*bx)
ny=((dz-bz)*(1+bx*bx)-bx*bz*(dx-bx))/np.sqrt((1+bx*bx)*(1+bx*bx+bz*bz))
nz=(1+dx*bx+dz*bz)/np.sqrt(1+bx*bx+bz*bz)
vec=np.stack([nx,ny,nz],axis=2)
vec/=np.linalg.norm(vec,axis=2)[:,:,None]
save(vec*127.5+128,'mountain-normal-4k')
del nx,ny,nz,base,bx,bz,dx,dz,vec
grain=noise(2770)
snow=np.clip(.28+.11*fold+.13*grain+.065*noise(106)+.18*(1-forest),.02,.83)
snow*=1-.73*rock
snow=mask+(1-mask)*snow
color=np.empty((N,N,3),'f')
for i,(dark,stone,white) in enumerate(zip([32,64,72],[48,62,77],[235,245,252])):
    color[:,:,i]=((dark+(stone-dark)*rock)*(1-snow)+white*snow)+(1-mask)*(fine*10+grain*7)

# Blend terrain into the same linear colour used on the inner ring.
inner=np.array([.107,.188,.223])
for i in range(3):
    weight=np.clip(edge/300,0,1)
    fade=np.minimum(weight[:,None],weight[None,:])
    fade=fade*fade*(3-2*fade)
    color[:,:,i]=color[:,:,i]*fade+(1-fade)*255*(1.055*inner[i]**(1/2.4)-.055)
save(color,'mountain-albedo-detail')
Image.fromarray(np.rint((mesh-400)*65535/1040).astype('uint16')).save(root/'mountain-height-1025.png')

