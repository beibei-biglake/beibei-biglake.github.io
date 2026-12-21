from pathlib import Path
import numpy as np,json
from PIL import Image,ImageDraw,ImageFilter
data=Path('../../../../data/sim/beidahu')
base=Path('../terrain-ultra')
H=np.array(Image.open(base/'mountain-height-1025.png').resize((4096,4096)),dtype='f')/65535*1040+400
trails=json.loads((data/'trails.json').read_text('utf8'))['trails']
assert len(trails)==71
mask=Image.open(data/'splatmap.png').getchannel(0).resize((4096,4096))
draw=ImageDraw.Draw(mask)
for t in trails:draw.line([(2048+x/2,2048+z/2) for x,y,z in t['points']],255,width=max(2,round(t['halfWidth']*.9)),joint='curve')
p=np.array(mask.filter(ImageFilter.GaussianBlur(.7)),dtype='f')/255
a=np.array(Image.open(base/'mountain-albedo-detail.png').convert('L').filter(ImageFilter.GaussianBlur(1.15)),dtype='f')
rng=np.random.default_rng(28)
def noise(n):return np.asarray(Image.fromarray(rng.standard_normal((n,n),dtype='f')).resize((4096,4096)),dtype='f')
winter=np.clip((a-100)*.004+.065*noise(132)+.04*noise(25)+.15,.01,.58)
frost=np.clip((H-1100)/265,0,1)**2
frost*=np.clip(.87+noise(230)*.17,.2,1)
snow=1-(1-p)*(1-frost)*(1-winter)
im=Image.fromarray(np.stack([d+(s-d)*snow for d,s in [(85,251),(71,251),(62,252)]],2).astype('u1'))
for n,limit in [(4096,1800000),(2048,750000)]:
    img=im.resize((n,n),Image.Resampling.LANCZOS)
    path=Path(f'mountain-albedo-real-{n//1024}k.webp')
    for q in [88,78,65,48,35]:
        img.save(path,quality=q,method=3)
        if path.stat().st_size<=limit:break
    assert path.stat().st_size<=limit and Image.open(path).size==(n,n)
    print(n,q,path.stat().st_size)
Image.open('mountain-albedo-real-4k.webp').resize((480,480)).save('forest.png')

