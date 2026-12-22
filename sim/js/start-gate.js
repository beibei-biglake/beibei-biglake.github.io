import * as T from '../vendor/three.module.min.js';
import {approach} from './start-area.js';
import {ResortMesh,steel,timber,light,backlit,frost} from './resort-mesh.js';
import {paintLines,flags} from './course-markers.js';

const both=[-1,1],span=10.484;
const silver=steel(0xc7d3da),slate=steel(0x213249),black=steel(0x131d29);
const red=0xe4441b,blue=0x095186,navy=0x102539,white=backlit(0xf7f6f1),coral=backlit(0xff5d27);
const mint=light(0xa2e9ff),amber=light(0xffb462),oak=timber(0x995932);

// The junction with D13 and the G terminal are behind this marker. No
// start delay or timing offset: the watch still starts on the first step.
export function startFrame(world){
  const [,,,a,b]=world.heroTrail.points;
  const x=T.MathUtils.lerp(a[0],b[0],.54),z=T.MathUtils.lerp(a[2],b[2],.54);
  const yaw=Math.atan2(a[0]-b[0],a[2]-b[2]);
  const cos=Math.cos(yaw),sin=Math.sin(yaw);
  const wx=(u,v)=>x+u*cos+v*sin;
  const wz=(u,v)=>z-u*sin+v*cos;
  const base=(u,v)=>world.snowHeight(wx(u,v),wz(u,v));
  const y=base(0,0);
  return {x,y,z,cos,sin,yaw,wx,wz,base,half:span-1.304,lintel:6.54,
    floor:(u,v)=>base(u,v)-y};
}

function logo(ctx,w,h){
  // Silk-screen across the front of the wind-permeable race bib.
  ctx.scale(w/1800,h/198);
  ctx.fillStyle='#112c44';
  ctx.fillRect(0,0,1800,198);
  const slash=(x,w,c)=>{
    ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(x,0);ctx.lineTo(x+w,0);
    ctx.lineTo(x+w-85,198);ctx.lineTo(x-85,198);ctx.fill();
  };
  for(const [x,ww,c] of [[-20,421,'#1169b3'],[414,29,'#96edfb'],[455,10,'#fff'],
    [1363,18,'#fff'],[1394,42,'#ffb378'],[1446,461,'#f04a1d']])slash(x,ww,c);
  ctx.textBaseline='middle';ctx.textAlign='center';ctx.fillStyle='#fff';
  ctx.font='italic 900 149px Arial';ctx.fillText('D14',187,103,283);
  ctx.font='italic 900 105px Arial';ctx.fillText('START',1593,104,342);
  ctx.save();ctx.transform(1,0,-.09,1,0,0);
  ctx.font='900 126px "Microsoft YaHei", sans-serif';
  ctx.fillText('青 云 大 道',902,100,788);
  ctx.restore();
  for(const s of both){
    const x=s===1?1268:497;
    for(let j=0;j<5;j++)for(let k=0;k<3;k++){
      if((j+k)%2===0)ctx.fillRect(x+23*k,41+j*23,23.7,23.7);
    }
  }
}

function spanTruss(m){
  for(const d of both){
    for(const y of [6.91,8.616])m.box(0,y,d*.423,2*span,.121,.104,silver);
    for(let i=0;i<22;i++){
      const x=span*(i/11-1),end=x+span/11;
      const y=i%2?8.606:6.92;
      m.beam([x,y,d*.42],[end,15.526-y,d*.42],.063,.069,silver);
      if(i%2===0)m.box(x,7.721,0,.095,1.715,.929,slate);
    }
  }
  m.box(0,7.75,0,18.21,2.012,1.06,navy);
  m.label(0,7.75,.544,18.18,1.995,logo,2048);
  m.box(0,8.791,0,18.435,.137,1.24,slate);
  m.box(0,8.892,0,18.51,.096,1.235,frost);
  m.box(0,6.751,.512,18.318,.06,.08,mint);
  for(const s of both){
    m.box(5.74*s,7.757,-.55,6,1.078,.073,blue);
    m.box(7.9*s,7.772,-.607,1.731,1.089,.079,red);
    for(let i=0;i<3;i++){
      const x=s*(3.542+i*.971);
      for(const j of both)m.beam([x,7.39,-.61],[x+j*.304,7.936,-.61],.105,.081,white);
    }
  }
  m.at(0,7.742,-.554,Math.PI,()=>{
    m.label(0,0,0,5.343,1.762,(c,w,h)=>{
      c.fillStyle='#fcfcfa';c.textAlign='center';
      c.font='italic 900 '+Math.round(h*.514)+'px Arial';c.fillText('BEIDAHU',w*.5,h*.57,w*.956);
      c.font='700 '+Math.round(h*.197)+'px "Microsoft YaHei",sans-serif';c.fillText('北 大 湖   /   1200 M',w*.5,h*.882);
    },768);
  });
  for(const x of [-7.87,-4.182,0,4.182,7.87]){
    m.box(x,6.697,0,1.13,.214,.43,black);
    m.box(x,6.565,.031,.953,.046,.375,mint);
    m.glow(x,6.506,.246,1.066,.67,1);
    m.fixture(x,6.352,.57,2.91);
  }
}

function column(m,f,s){
  const center=span*s,y=f.floor(center,0);
  const pad=s===-1?blue:red;
  m.at(center,0,0,0,()=>{
    for(const a of both)for(const d of both){
      m.post(a*.61,4.565,d*.705,.094,9.54,silver);
      m.post(a*.61,8.7,d*.705,.138,.472,slate);
    }
    for(let j=0;j<5;j++){
      const h=2.114+1.33*j;
      for(const a of both){
        m.beam([-.605,h,a*.704],[.605,h+1.33,a*.704],.079,.069,slate);
        m.beam([.605,h,a*.704],[-.605,h+1.33,a*.704],.063,.064,silver);
        m.beam([a*.61,h,-.698],[a*.61,h+1.33,.698],.065,.067,silver);
        m.box(0,h,a*.709,1.38,.105,.088,slate);
        m.box(a*.607,h,0,.108,.072,1.531,silver);
      }
    }
    m.box(0,8.943,0,1.77,.253,1.989,black);
    m.box(0,9.121,0,1.89,.139,2.123,frost);
    m.box(0,5.611,.818,1.473,5.483,.187,navy);
    m.box(.638*s,5.637,.933,.168,5.427,.094,pad);
    for(let k=0;k<3;k++){
      const h=5.209+k*.872;
      for(const a of both)m.beam([a*.433-.08*s,h,.94],[-.08*s,h+.441,.94],.192,.066,k===2?white:coral);
    }
    for(let k=0;k<6;k++)m.box(-.08*s,3.559+k*.197,.938,.832,.067,.078,pad);
    m.box(0,1.193+y,0,2.287,3.207,2.273,pad);
    m.box(0,2.836+y,0,2.306,.135,2.311,navy);
    for(const d of both){
      for(const h of [.46,.582,2.236])m.box(0,y+h,1.154*d,2.184,.086,.052,white);
      m.box(d*1.145,1.586+y,.211,.04,.11,1.681,white);
    }
    m.box(0,1.427+y,1.146,1.753,1.14,.049,navy);
    for(const a of both)for(let j=0;j<3;j++){
      const h=1.121+y+.293*j;
      m.beam([-.462*s,.167*a+h,1.18],[.48*s,h+.167*a,1.18],.041,.026,slate);
    }
    m.label(0,1.426+y,1.209,1.746,1.121,(c,w,h)=>{
      c.font='italic 900 '+Math.round(h*.671)+'px Arial';c.fillStyle='#fff';c.textAlign='center';
      c.fillText('D14',w*.475,h*.731,w*.87);
    },256);
    for(let i=0;i<9;i++){
      const x=m.random(-1.18,1.18),z=m.random(1.106,1.31);
      m.ball(x,f.floor(center+x,z)-.023,z,m.random(.18,.482),m.random(.067,.198),m.random(.119,.354));
    }
    // The light cluster sits above the crash pad, facing the approach.
    m.box(-s*.964,3.934,.757,.661,1.992,.569,black);
    for(const h of [3.282,3.921,4.56]){
      m.post(-s*.964,h,1.065,.293,.094,slate,1,16,Math.PI/2);
      m.post(-s*.964,h,1.134,.236,.055,0x07131d,1,16,Math.PI/2);
      m.box(-s*.964,h+.299,1.128,.617,.042,.434,black,-.061);
    }
  });
}

// Timber timing hut on a level platform. Sills, railings and treads
// are measured from the same deck as the two course officials.
function booth(m){
  m.at(-14.184,0,-.513,0,()=>{
    for(const s of both)for(const u of [-1,0,1]){
      m.box(s*2.012,-.532,u*2.725+.692,.193,1.594,.193,black);
      m.box(s*2.012,-.164,u*2.725+.692,.234,.284,.234,silver);
    }
    for(const z of [-2.14,.715,3.467])m.box(0,.121,z,4.716,.276,.273,slate);
    for(let j=0;j<30;j++)m.box(0,.292,-2.269+j*.208,4.719,.122,.202,oak);
    m.box(0,1.014,-.44,4.254,1.31,3.69,navy);
    for(let i=0;i<9;i++)m.box(0,1.044+i*.153-.62,1.436,4.198,.141,.098,i===6?red:oak);
    m.box(0,2.114,-2.189,4.22,1.926,.172,oak);
    for(let i=0;i<3;i++){
      const x=(i-1)*1.389;
      m.box(x,2.184,1.262,1.417,1.287,.062,0x152937);
      m.pane(x,2.228,1.378,1.302,1.082);
      m.box(x,2.84,1.433,1.395,.134,.131,red);
      m.box(x,1.617,1.461,1.423,.114,.334,black);
    }
    for(const x of [-2.086,-.695,.695,2.086])m.box(x,2.269,1.419,.105,1.418,.162,slate);
    for(const s of both){
      m.at(2.074*s,2.227,-.324,s*Math.PI/2,()=>{
        for(const i of [-1,1]){
          m.box(.871*i,0,-.049,1.694,1.458,.115,0x172535);
          m.pane(.871*i,0,.063,1.555,1.129);
        }
        for(const x of [-1.702,0,1.702])m.box(x,.03,.109,.174,1.425,.184,slate);
        m.box(0,-.599,.132,3.508,.094,.251,black);
        m.box(0,.638,.117,3.602,.132,.249,red);
      });
      m.box(s*2.191,1.762,3.379,.139,2.874,.139,slate);
      m.beam([s*2.181,2.249,3.375],[s*2.181,3.217,2.391],.117,.116,silver);
      m.box(s*2.171,.836,2.718,.086,.078,2.547,black);
      m.box(s*2.174,1.295,2.71,.121,.104,2.624,oak);
      m.box(s*2.164,1.357,2.797,.11,.046,2.507,frost);
      m.post(s*1.709,3.065,2.009,.214,.271,black,1.411);
      m.post(s*1.709,2.914,2.009,.188,.059,amber);
      m.glow(s*1.709,2.834,2.009,1.647,1.035);
      m.fixture(s*1.709,2.744,2.126,2.17);
    }
    m.box(0,3.252,.646,4.955,.271,6.486,slate);
    m.box(0,3.59,.692,5.103,.474,6.641,red);
    m.box(0,3.961,.695,5.2,.275,6.749,frost);
    m.box(0,3.554,4.042,4.41,.623,.135,navy);
    m.label(0,3.547,4.121,4.353,.595,(c,w,h)=>{
      c.fillStyle='white';c.textAlign='center';
      c.font='bold '+Math.round(h*.623)+'px "Microsoft YaHei",sans-serif';
      c.fillText('赛 道 服 务   /   PATROL',w*.5,h*.745,w*.931);
    },768);
    for(const z of [-1.519,-1.117]){
      m.post(-1.485,4.655,z,.037,1.766,silver);
      m.post(-1.485,5.629,z,.052,.259,red);
    }
    for(let k=0;k<3;k++){
      const y=.253-.179*k,z=4.076+k*.333;
      m.box(.483,y,z,2.955,.176,.348,oak);
      m.box(.483,y+.081,z+.122,2.955,.037,.109,0xf4b34b);
    }
    m.box(-1.611,.865,3.677,1.023,1.029,.126,red);
    m.box(-1.611,.865,3.75,.765,.235,.027,white);
    m.box(-1.611,.865,3.75,.235,.765,.027,white);
  });
}

function markings(f,paint,cloth,m){
  const dye=[.962,.163,.055],sky=[.042,.33,.698];
  for(const s of both){
    for(let j=0;j<6;j++){
      const z=1.073+j*2.715;
      paint.stripe(f,s*(8.176+z*.269),z,s*(8.563+z*.269),z+1.441,.207,s<0?sky:dye);
    }
    for(const z of [4.12,11.763,-6.942]){
      const x=s*(z<0?10.881:9.518+.267*z),y=f.floor(x,z);
      const h=z>8?4.936:5.625;
      m.post(x,y+h*.5-.196,z,.037,h+.396,slate,.756);
      m.post(x,y+.472,z,.162,1.221,s>0?red:blue,.927);
      for(const d of [.791,.958])m.post(x,y+d,z,.158,.075,white);
      cloth.add(f.wx(x,z),f.base(x,z),f.wz(x,z),s,h,s<0?1:0);
    }
    for(let k=0;k<4;k++){
      const x=s*(4.987+k*.87);
      paint.stripe(f,x-.29,.09,x+.348,.09,.61,k%2?dye:sky);
    }
  }
  paint.stripe(f,-8.934,.614,8.934,.614,.125,dye);
  paint.stripe(f,-8.934,-.415,8.934,-.415,.125,sky);
  for(let j=0;j<3;j++)for(const s of both)
    paint.stripe(f,s*1.143,6.53+1.554*j,0,5.611+1.554*j,.33,j===0?dye:sky);
}

function starter(group){
  const geo=new T.CircleGeometry(.228,20);
  const lights=new T.InstancedMesh(geo,new T.MeshBasicMaterial({toneMapped:false}),6);
  const place=new T.Matrix4();
  for(let i=0;i<6;i++)lights.setMatrixAt(i,place.makeTranslation((i<3?-1:1)*(span-.964),3.282+i%3*.639,1.169));
  const go=new T.Color(0x58ffd5),ready=new T.Color(0xffba1f),off=new T.Color(0x18273b);
  const current=new T.Color();
  lights.name='D14 / Approach signals';
  group.add(lights);
  return (t,remaining)=>{
    const lit=remaining<12?3:remaining<17?2:remaining<22?1:0;
    for(let i=0;i<6;i++){
      const j=2-i%3;
      if(lit===3)current.copy(go);
      else if(j<lit)current.copy(ready);
      else if(j===lit)current.copy(off).lerp(ready,.54+.453*Math.sin(t*5.63));
      else current.copy(off);
      lights.setColorAt(i,current);
    }
    lights.instanceColor.needsUpdate=true;
  };
}

export function makeStartGate(world,uniforms,material,pools){
  const f=startFrame(world);
  world.startArea=approach(f);
  const m=new ResortMesh('D14 / 顶门出发区',uniforms,207);
  const paint=paintLines(),cloth=flags(uniforms);
  spanTruss(m);
  for(const s of both)column(m,f,s);
  booth(m);
  markings(f,paint,cloth,m);
  const gate=m.build(),signal=starter(gate);
  gate.rotation.y=f.yaw;
  gate.position.set(f.x,f.y,f.z);
  const group=new T.Group();
  group.add(gate,cloth.mesh(),paint.build(material));
  pools.add(gate,53,[
    ...[-8,-4,0,4,8].map(x=>({x,z:.8,rx:5.6,rz:7.482,power:1.221})),
    {x:-13.71,z:3.93,rx:5.51,rz:5.084,power:1.49},
  ],[[-14.161,.21,4.776,6.312,2.379,.879],
    ...both.map(s=>[s*span,0,2.063,2.263,2.109,.811])]);
  function update(t,camera,runner){
    if(camera&&camera.position.distanceToSquared(gate.position)>480**2)return;
    cloth.update(t);
    const p=runner?.pos;
    const dz=p?(p.x-f.x)*f.sin+(p.z-f.z)*f.cos:99;
    const dx=p?(p.x-f.x)*f.cos-(p.z-f.z)*f.sin:99;
    signal(t,Math.abs(dx)<14&&dz>-14?dz:99);
  }
  update(0);
  return {gate,group,frame:f,update};
}
