"""Encode the sky-only Cycles pass from canopy_gi.py."""
import numpy as np
from PIL import Image
from watershed import data,work,log

img = Image.open(work/'sky-bounce.png')
assert img.size == (4096,4096)
stats = np.array(img, dtype='f')/255
log('Sky luminance percentiles', np.percentile(((stats[:,:,1]+.055)/1.055)**2.4,[1,10,50,90,99]))
for size in [2,4]:
    target = data/('canopy-gi-%dk.webp' % size)
    level = img if size==4 else img.resize((2048,2048),Image.Resampling.LANCZOS)
    level.save(target,quality=85, method=4)
    log(target.name,target.stat().st_size)
