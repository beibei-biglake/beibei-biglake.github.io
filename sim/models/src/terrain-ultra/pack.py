from ring import *
for name in ('mountain-normal-4k','mountain-lightmap-cycles','mountain-albedo-detail'):
    im=Image.open(root/(name+'.png'))
    assert im.size==(4096,4096)
    base=name.replace('-4k','')
    im.save(root/(base+'-4k.webp'),quality=93,method=3)
    if 'lightmap' in name:im.resize((2048,2048),Image.Resampling.LANCZOS).save(root/(base+'-2k.webp'),quality=94)
    for res in (4096,2048):
        with Image.open(root/(base+('-4k.webp' if res==4096 else '-2k.webp'))) as web:
            assert web.size==(res,res)
            web.load()
raw=(root/'distant-mountains.glb').read_bytes()
size=struct.unpack_from('<I',raw,12)[0]
d=json.loads(raw[20:20+size])
a=d['accessors']
verts=np.frombuffer(raw,'<f4',count=a[0]['count']*3,offset=28+size).reshape(-1,3)
f=np.frombuffer(raw,'<u2',count=a[2]['count'],offset=28+size+d['bufferViews'][2]['byteOffset']).reshape(-1,3)
assert f.max()<len(verts) and len(f)==42496
H=np.asarray(Image.open(root/'mountain-height-1025.png'),dtype='f')*1040/65535+400
edge=verts[:4096]
err=np.max(abs(H[np.rint(edge[:,2]/8+512).astype(int),np.rint(edge[:,0]/8+512).astype(int)]-edge[:,1]))
assert err<.01
print('edge max error',err)
for name in ('ring-preview','cycles-preview'):
    im=Image.open(root/(name+'.png'))
    im.resize((640,360)).save(root/'work'/(name+'.png'))
