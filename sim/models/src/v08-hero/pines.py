from pathlib import Path
src=Path(__file__).resolve().parent
base=(src.parent/'winter.py').read_text(encoding='utf-8-sig')
exec(base[:base.index('def tree(')])
root=src
exec(base[base.index('bpy.ops.wm.read_factory_settings'):base.index('for index,(name')])
for index,height in enumerate((16.5,18.5)):
    name='pine-hd-'+str(index+1)
    limit=3600
    v,f,colors=[],[],[]
    r=random.Random(734+index).uniform
    loft([(0,0,0,.35,.32),(.04,0,.65,.26,.27),(0,0,7,.19,.18),(.04,.06,13,.11,.1),(0,0,height-.85,.04,.04)],'845f4b',10)
    for i in range(10):
        colors[i]='a48062' if i%3 else '684936'
    layers=10 if index else 8
    for j in range(layers):
        u=j/layers
        number=6 if index else 8 if j<4 else 7
        for i in range(number):
            t=2.398*j+i*tau/number+r(-.18,.18)
            length=(2.86 if index else 4.32)*(1-.74*u)*r(.85,1.1)
            z=3.73+(height-4.15)*u+r(-.38,.38)
            k=len(v)
            lean=r(-.16,.16)
            for step,(a,h,w,d) in enumerate([(.01,.7,.12,.27),(.28,.27,.355,.81),(.62,-.1,.32,.65),(.89,-.22,.201,.48),(1,-.235,.079,.17)]):
                for m in range(6):
                    angle=(m+.5)*tau/6
                    side=(w*cos(angle)+lean*a*a)*length
                    run=length*a-.31*sin(angle)*d
                    up=z+h*(1.35+.31*length)+d*sin(angle)*(1-.3*u)
                    v.append(V((run*cos(t)-side*sin(t),run*sin(t)+side*cos(t),up)))
                    if step:
                        b=k+6*step
                        n=(m+1)%6
                        f.append((b-6+m,b-6+n,b+n,b+m))
                        colors.append([W,'e6f5ff','c3def1','49737c','315965','bedcee'][m] if step<4 else [W,W,'d6eefe','8fb7c9','82abbf','d1e6f3'][m])
            f.extend([tuple(range(k,k+6)),tuple(range(k+24,k+30))])
            colors.extend(['6e95a1','d7ecfa'])
    loft([(0,0,height-2.13,.54,.55),(.02,.04,height-1.45,.46,.48),(-.06,.04,height-.51,.23,.22),(0,.06,height,.05,.06)],W,8)
    code=base[base.index('    scale=height/max'):base.index('cam=add(')]
    code=code.replace('for l in face.loop_indices:', 'face.use_smooth=True\n        for l in face.loop_indices:').replace('index-2.5','index-.5').replace('*2,0,1.13-row*2.22','*2,0,1.13-row*2.22')
    exec('if True:\n'+code)
exec(base[base.index('cam=add('):].replace('12.2','4.6').replace('1536','1040').replace('576','1040').replace('samples=24','samples=6').replace('src/winter.png','pines-hd-preview.png'))
