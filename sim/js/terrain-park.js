import * as T from '../vendor/three.module.min.js';
import {installParkSurface} from './park-surface.js';
import {ResortMesh,steel,backlit,light,frost} from './resort-mesh.js';

const both=[-1,1],pi=Math.PI;
const ink=0x0d2440,red=0xf34622,steelBlue=steel(0x25405d),silver=steel(0xbacdda);
const accent=backlit(0xfe632e),white=backlit(0xf7f8f0),teal=0x019eaa;
const {smoothstep}=T.MathUtils;

// One indexed mesh with the same corduroy, light pools, directional shadows
// and displaced snow as the piste below it. Absolute UVs keep ridges aligned.
function snowGeometry(features){
  const points=[],indices=[],uv=[],course=[],tint=[];
  for(const f of features){
    const jump=f.type==='jump';
    const half=f.width*.5,d=f.length*.5;
    const side=half+f.bank;
    const columns=jump?58:26;
    const samples=jump?84:26;
    const sections=jump?[[-d,d+f.back]]:[[-d-f.apron,-d],[d,d+f.exit]];
    for(const [from,to] of sections){
      for(let j=0;j<=samples;j++){
        const z=from+(to-from)*(j/samples);
        for(let k=0;k<=columns;k++){
          const x=side*(2*k/columns-1),y=f.ground(x,z);
          const n=points.length/3;
          if(j&&k)indices.push(n-columns-2,n-1,n,n-columns-2,n,n-columns-1);
          points.push(f.wx(x,z),y-.003,f.wz(x,z));
          uv.push(-x,z+48+f.index*50);
          course.push(-f.cos,f.sin,0);
          const bank=smoothstep(Math.abs(x),half,side);
          const rim=1-smoothstep(Math.abs(half-.36-Math.abs(x)),.062,.23);
          const lip=1-smoothstep(Math.abs(z-d+.19),.114,.245);
          const dye=jump?Math.max(rim*smoothstep(z,-d,-d+1.22),lip*(1-bank)):0;
          tint.push((1-.32*bank)*(1-.953*dye),(1-.215*bank)*(1-.584*dye),1-.104*bank);
        }
      }
    }
  }
  const geo=new T.BufferGeometry(),attr=(key,data,n)=>geo.setAttribute(key,new T.Float32BufferAttribute(data,n));
  attr('position',points,3);attr('uv',uv,2);attr('color',tint,3);attr('course',course,3);
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export function buildTerrainPark(world,material,uniforms){
  const park=installParkSurface(world);
  if(!park)return null;
  const group=new T.Group();
  group.name='奥体 / Freestyle park';
  const deck=new T.Mesh(snowGeometry(park.features),material);
  deck.receiveShadow=deck.castShadow=true;
  group.add(deck);
  const hardware=new ResortMesh('Park / 01 – 05',uniforms,8701);
  const cloth=flags(uniforms);
  const paint=paintLines();
  for(const f of park.features){
    if(f.type==='box')buildBox(hardware,f);
    else buildLip(hardware,f);
    featureSigns(hardware,f,cloth,paint);
  }
  decorateLine(world,hardware,cloth,paint);
  const signs=hardware.build();
  group.add(signs,cloth.mesh(),paint.build(material));
  group.update=cloth.update;
  return group;
}

function buildBox(m,f){
  const half=f.width*.5,d=f.length*.5;
  const bend=f.style==='rainbow';
  const shades=[0x2346a3,0x3466cd,0x079daa,0x65b83e,0xf7c126,0xfc7b22,0xe74420,0xa93346];
  const count=bend?48:26;
  const depth=f.length/count;
  // The running skin, steel edge extrusion and ribs all follow the same
  // longitudinal profile. Small overlaps seal joints between the sections.
  m.at(f.x,0,f.z,f.yaw,()=>{
    for(let i=0;i<count;i++){
      const a=i*depth-d,b=a+depth,c=(a+b)/2;
      const y0=f.ground(0,a),y1=f.ground(0,b);
      const z=c,y=(y0+y1)/2,pitch=-Math.atan2(y1-y0,depth);
      const span=Math.hypot(y1-y0,depth)+.006;
      const color=bend?shades[Math.floor(i*shades.length/count)]:teal;
      const base=f.base(0,c),thickness=y-base;
      m.box(0,base+thickness*.5-.113,z,f.width-.115,thickness+.093,depth+.007,ink);
      m.box(0,y-.056,z,f.width-.022,.105,span,0x286489,pitch);
      m.box(0,y-.024,z,f.width-.177,.044,span,0x9fd5e1,pitch);
      m.box(0,y-.01,z,.084,.018,span,bend?color:0x226c96,pitch);
      for(const s of both){
        const x=s*(half-.061);
        m.box(x,y-.032,z,.123,.064,span,silver,pitch);
        m.box(x+s*.03,y-.173,z,.079,.201,span,color,pitch);
        m.box(x+s*.025,y-.091,z,.095,.021,span,white,pitch);
        m.box(x,y-.31,z,.083,.056,span,steelBlue,pitch);
        m.box(s*(half-.178),y-.012,z,.046,.021,span,color,pitch);
        if(i%4===0){
          m.box(x,base+thickness*.5-.164,z,.093,thickness-.099,.054,steelBlue);
          m.post(x,y-.124,z,.021,.107,silver,1,6,0,pi/2);
        }
        if(i%5===1)m.box(x,y-.142,z,.087,.074,depth*.64,white,pitch);
        if(i%3===1)m.box(s*.433,y-.012,z,.026,.019,depth*.328,0xd7f5ff,pitch);
      }
    }
  });
}

function buildLip(m,f){
  const w=f.width*.5,d=f.length*.5;
  m.at(f.x,0,f.z,f.yaw,()=>{
    for(const side of both){
      const x=(w+.306)*side,z=d-.15;
      const y=f.ground(x,z);
      m.post(x,y+.85,z,.035,2.27,steelBlue,.77);
      m.post(x,y+.451,z,.126,1.24,red,.94);
      m.post(x,y+1.297,z,.043,.681,accent);
      m.post(x,y+1.656,z,.059,.19,white);
      for(let i=0;i<3;i++)m.post(x,y+.462+i*.174,z,.129-i*.001,.067,white,.985);
      m.post(x,y+1.889,z,.056,.163,light(0xff8448));
      m.glow(x,y+1.959,z,.726,.76);
      m.ball(x,y+.128,z,.237,.168,.306);
    }
  });
}

// Batched surface dye. Project short strips onto the piste every 30 cm
// so paint stays flush at a breakover. The skier's shadow falls over them.
function paintLines(){
  const p=[],uv=[],color=[],course=[],indices=[];
  function stripe(f,x0,z0,x1,z1,width,shade){
    const dx=x1-x0,dz=z1-z0,length=Math.hypot(dx,dz);
    const count=Math.ceil(length/.29);
    const tx=-dz*width/(length*2),tz=dx*width/(length*2);
    for(let i=0;i<=count;i++){
      const a=x0+i/count*dx,b=z0+i/count*dz,n=p.length/3;
      for(const s of both){
        const x=a+s*tx,z=b+s*tz;
        p.push(f.wx(x,z),f.base(x,z)+.012,f.wz(x,z));
        uv.push(-x,z);course.push(-f.cos,f.sin,0);color.push(...shade);
      }
      if(i)indices.push(n-2,n-1,n,n-1,n+1,n);
    }
  }
  function build(mat){
    const geo=new T.BufferGeometry(),set=(k,d,n)=>geo.setAttribute(k,new T.Float32BufferAttribute(d,n));
    set('position',p,3);set('color',color,3);set('course',course,3);set('uv',uv,2);
    geo.setIndex(indices);geo.computeVertexNormals();geo.computeBoundingSphere();
    const mesh=new T.Mesh(geo,mat);
    mesh.receiveShadow=true;
    return mesh;
  }
  return {stripe,build};
}

const blueDye=[.066,.423,.859],vermillion=[.95,.194,.064];
function arrow(paint,f,x,z,size,color){
  for(const s of both)paint.stripe(f,x+s*size,z,x,z+size*.92,size*.34,color);
}
function featureSigns(m,f,cloth,paint){
  const jump=f.type==='jump',d=f.length*.5;
  const caption=jump?f.size:f.style==='rainbow'?'ARC':'BOX';
  const tone=jump?red:teal;
  const base=jump?f.width*.5+2.57:4.243;
  for(const s of both){
    const x=s*base,z=-d-1.48;
    cloth.add(f.wx(x,d),f.base(x,d),f.wz(x,d),s,jump?4.68:3.718,jump?0:1);
    const y=f.base(x,z);
    m.at(f.wx(x,z),y,f.wz(x,z),f.yaw+pi,()=>{
      m.post(0,1.18,0,.058,2.73,steelBlue);
      m.post(0,.42,0,.145,1.12,tone);
      m.post(0,.872,0,.151,.086,white);
      m.box(0,1.987,0,1.12,1.433,.237,ink);
      m.box(0,2.579,.134,1.128,.214,.053,tone);
      m.box(0,1.523,.134,.872,.036,.044,accent);
      m.box(0,2.736,0,1.157,.127,.329,frost);
      m.label(0,2.083,.164,1.04,1.152,(ctx,w,h)=>{
        ctx.textAlign='center';
        ctx.fillStyle='white';
        ctx.font='italic 900 '+Math.round(h*(jump?.714:.384))+'px Arial';
        ctx.fillText(caption,w*.47,h*(jump?.785:.643),.94*w);
        ctx.font='bold '+Math.round(h*.127)+'px Arial';
        ctx.fillText('0'+(f.index+1)+'  /  05',w*.5,h*.993);
      },256);
    });
    const side=s*(jump?f.width*.5-.55:f.width*.5);
    for(let j=0;j<5;j++){
      const approach=-d-(jump?2.72:4.92)-j*2.84;
      paint.stripe(f,side,approach,side,approach+1.822,.21,blueDye);
    }
    if(jump){
      const end=f.size==='S'?18:f.size==='M'?27:34;
      paint.stripe(f,side*1.26,d+7,side*1.26,d+end,.22,blueDye);
      for(let t=10;t<=end;t+=5)paint.stripe(f,side*1.26,t+d,side*1.26+s*.65,t+d,.15,blueDye);
    }
  }
  for(let i=0;i<3;i++)arrow(paint,f,0,-d-6.87-i*1.16,.852,jump?vermillion:blueDye);
}

function flags(light){
  const position=[],uv=[],index=[],kind=[],clock={value:0};
  const add=(x,y,z,s,h,style)=>{
    const w=.194*h;
    for(let i=0;i<=16;i++){
      const t=i/16;
      for(let j=0;j<=3;j++){
        const u=j/3;
        const n=position.length/3;
        const bend=t**5;
        const tail=h*(.178+t*.822)+.233*u*(1-t);
        const edge=(u+.28*bend)*w*(1-.14*t-.751*t**13);
        position.push(x+s*edge,y+tail,z+.122*t*t+.071*u);
        uv.push(u,t);kind.push(style);
        if(i&&j)index.push(n-5,n-4,n-1,n-1,n-4,n);
      }
    }
  };
  const mesh=()=>{
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',new T.Float32BufferAttribute(position,3));
    geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
    geo.setAttribute('gear',new T.Float32BufferAttribute(kind,1));
    geo.setIndex(index);
    geo.computeBoundingSphere();
    const material=new T.ShaderMaterial({
      uniforms:{clock,uNight:light.uNight,uDawn:light.uDawn},
      side:T.DoubleSide,toneMapped:false,
      vertexShader:`
        uniform float clock;
        attribute float gear;
        varying vec2 tc;
        varying vec3 col;
        void main(){
          vec3 p=position;
          float phase=clock*4.83-position.x*.195+p.z*.477-uv.x*5.8+uv.y*3.;
          float curl=.86*sin(phase)+.32*sin(phase*2.13);
          p.z+=(.218+.109*curl)*uv.x+.121*sin(clock*1.7+p.z*.391)*uv.y*uv.y;
          p.x+=.053*curl*uv.x;
          tc=uv;
          col=mix(vec3(1.,.273,.063),vec3(.027,.692,.722),gear)*(.942+.143*cos(phase));
          gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        }
      `,
      fragmentShader:`
        uniform float uNight,uDawn;
        varying vec2 tc;
        varying vec3 col;
        void main(){
          vec3 ink=vec3(.065,.132,.195);
          float y=tc.y+.073*tc.x;
          vec3 tint=mix(col,ink,step(.817,y));
          if(min(tc.x,1.-tc.x)<.042||tc.y<.038)tint=ink;
          float stripe=tc.y+.158*abs(tc.x-.5);
          float tick=mod(stripe,.119);
          if(tc.x>.188&&tc.x<.812&&stripe>.364&&stripe<.72&&tick<.058)tint=vec3(.99);
          if(y>.77&&y<.812)tint=vec3(.99);
          tint*=mix(vec3(.978),vec3(.56,.66,.822),uNight);
          tint*=mix(vec3(1.),vec3(1.,.849,.777),uDawn);
          gl_FragColor=vec4(tint,1.);
        }
      `,
    });
    const fabric=new T.Mesh(geo,material);
    fabric.name='Freestyle / teardrop pennants';
    return fabric;
  };
  return {add,mesh,update:seconds=>{clock.value=seconds}};
}

function decorateLine(world,m,cloth,paint){
  const {yaw,start}=world.manifest.parkZone;
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  const wx=(x,z)=>start[0]+x*cos+z*sin;
  const wz=(x,z)=>start[2]-x*sin+z*cos;
  const base=(x,z)=>world.terrainPark.bare(wx(x,z),wz(x,z));
  const frame={sin,cos,wx,wz,base};
  const at=(x,z,fn)=>m.at(wx(x,z),base(x,z),wz(x,z),yaw+pi,fn);
  at(0,17.85,()=>{
    for(const s of both){
      const x=s*7.433;
      for(const b of both)for(const a of both)m.post(x+b*.317,2.842,a*.334,.058,6.81,silver);
      for(let j=0;j<5;j++){
        const y=j*.987+1;
        m.beam([x-.317,y,.334],[x+.317,y+.987,.334],.08,.08,steelBlue);
        m.beam([x+.317,y,.334],[x-.317,y+.987,.334],.08,.08,steelBlue);
        m.box(x,y,0,.81,.106,.81,steelBlue);
      }
      m.box(x,.888,0,1.685,3.314,1.62,ink);
      m.box(x,1.139,0,1.714,2.12,1.662,red);
      m.box(x,2.29,0,1.737,.143,1.699,white);
      for(let j=0;j<3;j++)m.box(x,1.39-j*.286,.852,1.288,.116,.048,white,0,0,-.224*s);
      m.post(x,6.613,0,.298,.227,steelBlue);
      m.post(x,6.969,0,.176,.534,light(0xff4817));
      m.glow(x,7.173,0,1.22,.88);
      m.ball(x,7.261,0,.201,.153,.187);
    }
    m.box(0,5.526,0,16.31,1.776,1.08,ink);
    m.box(0,6.473,0,16.48,.164,1.24,frost);
    m.box(0,4.674,.581,16.196,.091,.117,accent);
    m.box(0,4.56,.128,12.629,.067,.116,light(0xeaf8ff));
    m.label(0,5.585,.559,16.176,1.59,(ctx,w,h)=>{
      ctx.fillStyle='#ff5829';
      for(const s of both){
        ctx.save();
        ctx.translate((.5+s*.396)*w,0);
        ctx.transform(1,0,-.31,1,.23*h,0);
        for(let i=-1;i<=1;i++)ctx.fillRect((i*.508-.164)*h,.102*h,.31*h,.794*h);
        ctx.restore();
      }
      ctx.fillStyle='#ffffff';ctx.textAlign='center';
      ctx.font='italic 900 '+Math.floor(h*.662)+'px Arial';
      ctx.fillText('B E I D A H U   /   P A R K',w*.5,h*.667,.58*w);
      ctx.font='800 '+Math.round(h*.168)+'px "Microsoft YaHei", sans-serif';
      ctx.fillText('北 大 湖    ·    奥 体 地 形 公 园',w*.5,h*.916);
    },1536);
  });
  const pole=(x,z,h)=>{
    const baseY=base(x,z);
    m.post(wx(x,z),baseY+h*.5-.14,wz(x,z),.036,h+.451,steelBlue,.804);
    m.post(wx(x,z),baseY+.462,wz(x,z),.122,1.132,teal);
    m.post(wx(x,z),baseY+.86,wz(x,z),.129,.074,white);
  };
  for(const f of world.terrainPark.features){
    const jump=f.type==='jump';
    for(const s of both){
      const x=s*(jump?f.width*.5+2.57:4.243),z=f.length*.5;
      const h=jump?4.68:3.718;
      m.post(f.wx(x,z),f.base(x,z)+h*.5-.143,f.wz(x,z),.031,h+.435,steelBlue,.762);
      m.post(f.wx(x,z),f.base(x,z)+.392,f.wz(x,z),.106,1.01,ink);
    }
  }
  for(const s of both){
    for(const z of [12,23,81,131,182,228,289]){
      const x=s*(z===289?10.7:9.64);
      const h=z===289?6.3:4.62;
      pole(x,z,h);
      cloth.add(wx(x,z),base(x,z),wz(x,z),-s,h,z===289?0:1);
    }
    for(let z=25;z<291;z+=6.8){
      const x=s*10.26;
      paint.stripe(frame,x,z,x,z+3.283,.181,blueDye);
    }
    at(s*9.24,289,()=>{
      m.post(0,2.263,0,.096,5.6,steelBlue);
      m.box(0,3.734,0,2.254,1.531,.261,ink);
      m.box(0,4.574,0,2.428,.182,.39,frost);
      m.box(0,3.193,.138,2.083,.163,.043,red);
      m.label(0,3.881,.148,2.092,.893,(ctx,w,h)=>{
        ctx.fillStyle='#f7feff';ctx.textAlign='center';ctx.font='italic 900 '+Math.floor(h*.787)+'px Arial';
        ctx.fillText('FINISH',w*.477,h*.815,w*.934);
      },256);
    });
  }
  for(let k=0;k<9;k++)paint.stripe(frame,(k-4)*2.01-.842,289,(k-4)*2.01+.842,289,.414,vermillion);
}
