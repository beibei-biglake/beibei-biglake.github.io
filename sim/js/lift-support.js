import * as T from '../vendor/three.module.min.js';
import { ResortMesh, steel, light, frost } from './resort-mesh.js';
import { sheaveRadius, supportFrame } from './lift-path.js';

const galvanised=steel(0xc1d0d6), frame=steel(0x657f90);
const rail=steel(0x32475b), under=steel(0x293443), detail=steel(0x95aebe);
const rubber=0x17222b, signal=0xf5bb2e, wrap=0xef5d1e;
const half=Math.PI/2;

// Keep the moving rollers separate from the fixed yokes and supports.
// A wheel's local X axis points inwards from the box grip, towards the
// tower. Positive Z follows the direction of the cable on both sides.
function sheave(){
  const m=new ResortMesh('Rope sheave',{});
  const r=sheaveRadius;
  m.post(0,0,0,r,.105,rubber,1,24,0,half);
  for(const sign of [-1,1]){
    m.post(.053*sign,0,0,r+.023,.016,rail,1,24,0,half);
    m.post(.066*sign,0,0,r-.012,.012,galvanised,1,24,0,half);
    m.post(.074*sign,0,0,r-.032,.014,rail,1,20,0,half);
    for(let k=0;k<5;k++){
      m.at(0,0,0,0,()=>{
        m.box(.081*sign,.099,0,.022,.144,.037,detail);
      },0,k*2*Math.PI/5);
    }
  }
  m.post(.022,0,0,.074,.243,detail,1,12,0,half);
  m.post(-.101,0,0,.043,.033,under,1,6,0,half);
  m.post(-.121,0,0,.024,.013,signal,1,8,0,half);
  return m.solid.compile();
}

function makeYoke(){
  const m=new ResortMesh('Equaliser',{});
  const y=-(sheaveRadius+.022);
  for(const dir of [-1,1]){
    const z=dir*.535;
    m.box(.195,y-.031,z,.106,.169,.778,frame);
    m.box(.193,y+.037,z,.123,.022,.791,galvanised);
    m.beam([.238,y-.154,0],[.238,y-.078,z],.115,.145,rail);
    m.post(.266,y-.057,z,.089,.26,detail,1,10,0,half);
    m.post(.409,y-.057,z,.061,.039,under,1,6,0,half);
    for(const j of [-1,1]){
      const slot=z+j*.26;
      m.post(.182,y,slot,.057,.19,rail,1,8,0,half);
      m.post(.295,y,slot,.035,.072,galvanised,1,6,0,half);
    }
    m.box(.197,y+.028,.931*dir,.092,.19,.058,signal);
  }
  m.box(.277,y-.116,0,.153,.24,.218,frame);
  m.post(.421,y-.167,0,.12,.36,detail,1,12,0,half);
  m.post(.352,y-.167,0,.084,.415,rail,1,8,0,half);
  return m.solid.compile();
}

// The tower height is allowed to vary. Scale only the tapered column,
// keeping the bearing gauge and the orange impact pad in real metres.
function shaft(){
  const m=new ResortMesh('Tubular support',{});
  m.post(0,7.64,0,.648,15.28,frame,.676,14);
  for(let i=0;i<3;i++){
    const y=3.24+i*5.1,r=.648-y*.013+.049;
    m.post(0,y,0,r,.135,rail,1,14);
    m.post(0,y+.062,0,r+.006,.038,galvanised,1,14);
  }
  return m.solid.compile();
}

function footing(){
  const m=new ResortMesh('Footing',{});
  m.post(0,.38,0,1.102,1.083,0x6c7486,.94,12);
  m.post(0,.952,0,1.063,.094,frost,.977,12);
  m.post(0,1.787,0,.895,1.62,wrap,1,16);
  for(let i=0;i<3;i++){
    m.post(0,1.138+.663*i,0,.912,.062,0x26313d,1,16);
  }
  m.post(0,2.277,0,.906,.103,0xffbd47,1,16);
  m.post(0,2.62,0,.893,.057,frost,.954,16);
  return m.solid.compile();
}

function ladder(){
  const m=new ResortMesh('Ladder',{});
  for(const s of [-1,1])m.box(s*.235,8.985,.716,.049,12.729,.053,rail,-.011);
  for(let i=0;i<35;i++){
    const y=2.82+.359*i;
    m.box(0,y,.716-(y-8.985)*.011,.518,.036,.041,galvanised);
    if(i%6===1)for(const s of [-1,1])m.box(s*.227,y,.536,.049,.063,.432,rail);
  }
  return m.solid.compile();
}

function crossMember(full) {
  const m=new ResortMesh('Rocker head',{});
  m.post(0,-.931,0,.533,.954,rail,1,12);
  m.post(0,-.351,0,.697,.215,galvanised,1,12);
  m.box(0,-.437,0,6.19,.326,.409,frame);
  for(const side of [-1,1]){
    m.box(0,-.441+side*.185,0,6.128,.052,.499,side>0?galvanised:rail);
    m.beam([side*.312,-1.972,0],[side*1.851,-.558,0],.189,.255,rail);
    m.box(side*2.952,-.406,0,.242,.511,.417,rail);
    if(!full) {
      m.box(side*3.387,-.273,0,.442,.318,1.777,under);
      continue;
    }
    m.box(side*1.329,-.226,0,2.764,.089,.458,frost);
    for(const end of [-1,1]){
      const z=end*.75;
      m.box(side*1.263,-.414,z,2.494,.123,.552,rail);
      for(let k=0;k<12;k++){
        m.box(side*(.146+.205*k),-.33,z,.152,.04,.499,galvanised);
      }
      m.beam([side*.57,-1.162,0],[side*1.153,-.427,z],.087,.104,frame);
      m.beam([side*1.831,-.58,0],[side*2.353,-.413,z],.089,.115,frame);
      m.box(side*1.279,.533,end*.957,2.497,.054,.051,signal);
      m.box(side*1.279,.116,end*.957,2.497,.039,.038,frame);
      for(const x of [.14,1.273,2.436])m.box(side*x,.079,end*.957,.046,.997,.042,signal);
      m.box(side*2.99,-.42,end*.223,.194,.389,.042,galvanised);
    }
  }
  if(full){
    m.post(0,.55,0,.064,1.47,galvanised);
    m.post(0,1.216,0,.124,.077,rail);
    m.post(0,1.325,0,.101,.135,light(0xf64422));
    m.box(0,.717,0,.382,.337,.134,under);
    for(const sign of [-1,1])m.box(0,.724,sign*.072,.333,.29,.024,signal);
  }
  return m.solid.compile();
}

// Half-round weather cowling over the return sheave. Keep the throat
// shallow on the cable side so carriers can enter on a steep first span.
function driveHouse(){
  const m=new ResortMesh('Return drive',{}),red=0xd7122c;
  const cold=light(0xffebbd);
  function hood(r,front,y,h,paint,bevel=.045){
    const path=new T.Shape();
    path.moveTo(-r,-front);
    path.lineTo(-r,0);
    path.absarc(0,0,r,Math.PI,0,true);
    path.lineTo(r,-front);
    path.closePath();
    const geo=new T.ExtrudeGeometry(path,{depth:h,bevelEnabled:true,
      bevelSegments:2,bevelThickness:bevel,bevelSize:bevel,curveSegments:18});
    geo.rotateX(-half);
    geo.translate(0,y,0);
    m.shape(geo,paint);
  }
  m.post(0,.69,0,.677,.864,under,1,16);
  hood(4.531,.652,1.04,.114,under);
  hood(4.602,.699,1.226,.529,red);
  hood(4.633,.714,1.842,.119,galvanised);
  hood(4.569,.682,2.023,.065,frost,.079);
  // Roof access hatch and a weather-sealed strip of louvres.
  m.box(0,2.177,-1.482,3.811,.183,1.983,frame);
  m.box(0,2.283,-1.482,3.936,.137,2.165,frost);
  m.box(0,1.483,.772,5.449,.52,.154,under);
  for(let i=-1;i<=1;i++)m.box(0,1.475+i*.115,.863,5.276,.047,.123,detail,.39);
  for(const d of [-1,1]){
    m.box(d*2.74,1.477,.812,.104,.537,.082,frame);
    m.box(d*3.527,1.381,.819,1.237,.057,.031,cold);
    m.box(d*3.527,1.512,.809,1.237,.115,.046,under);
    m.box(d*3.127,1.519,.841,.254,.063,.031,signal);
    // Galvanised torque brace and ladder landing on the mast.
    m.beam([0,-3.115,0],[d*1.549,-1.184,0],.146,.217,rail);
    m.box(d*1.614,-1.115,0,.135,.126,1.294,detail);
    m.box(d*1.611,-.809,-.607,.067,.656,.058,signal);
    m.box(d*1.611,-.528,0,.048,.061,1.248,signal);
    m.box(d*1.611,-.809,.607,.067,.656,.058,signal);
    for(const s of [-1,1]){
      m.box(d*1.266,-.532,.604*s,.687,.049,.051,signal);
      m.box(d*1.142,.906,s*.136,1.862,.183,.106,frame,0,0,d*.066);
      m.box(d*2.336,.933,-.112+s*.324,1.279,.147,.092,detail);
    }
    m.box(d*2.168,2.137,-3.218,.086,.075,.613,rail,-.018,0,.125);
    m.post(d*1.192,.887,-.135,.297,.23,rail,1,14);
    m.post(d*2.716,2.347,-1.061,.069,.622,frame);
    m.post(d*2.716,2.623,-1.061,.153,.052,under);
    m.post(d*2.716,2.726,-1.061,.117,.161,light(0xff4933),.83,12);
    m.box(d*1.874,2.298,-1.479,.068,.074,2.258,rail);
    m.post(d*.798,-1.11,0,.095,1.771,frame,1,10,0,half);
    m.box(d*.912,.917,-.91,.646,.17,.768,under);
  }
  for(let i=0;i<20;i++){
    const a=(.5+i)*Math.PI/20-half;
    m.at(0,0,0,a,()=>{
      m.box(0,1.256,-4.645,.722,.069,.057,rail);
      if(i%2===1)m.box(0,1.171,-4.589,.469,.046,.091,cold);
      if(i>6&&i<13)m.box(0,1.592,-4.668,.41,.155,.046,0xffecda,0,0,.474);
    });
  }
  m.box(0,-1.205,0,3.42,.191,1.376,rail);
  for(let i=-6;i<=6;i++)m.box(i*.24,-1.078,0,.187,.078,1.314,detail);
  m.post(0,-.837,0,.694,.617,under,1,16);
  return m.solid.compile();
}

// Rigid portal with the same saddle and roller assembly as a regular tower.
// Keep the diagonal ties below both passing cabins, including their ski racks.
function portal(p){
  const m=new ResortMesh('Park / cable crossing',{});
  const top=-6.781;
  const [a,b]=p.crossing,span=b.side-a.side,mid=(b.side+a.side)/2;
  for(const {side:x,foot} of p.crossing){
    const y=foot-p.anchor;
    const h=top-y;
    m.post(x,y+h*.5,0,.737,h,frame,.79,14);
    m.post(x,y+.431,0,1.297,1.216,detail,.96,12);
    m.post(x,y+1.824,0,1.031,2.504,wrap,.945,14);
    for(let j=0;j<3;j++)m.post(x,y+1.472+j*.667,0,1.039-.016*j,.151,under,1,14);
    m.post(x,y+3.068,0,.98,.144,frost,.942,14);
    for(let i=1;i<=3;i++)m.post(x,y+h*i*.25,0,.808-.039*i,.157,rail,1,14);
    const dir=Math.sign(mid-x);
    m.beam([x,top-5.428,0],[x+dir*3.986,top-1.961,0],.382,.388,frame);
    m.box(x,top-1.923,0,1.757,.351,2.035,rail);
    m.box(x,top-.139,0,1.767,.413,2.024,rail);
  }
  for(const s of [-1,1]){
    const z=s*.741;
    for(const y of [top,top-1.985]){
      m.box(mid,y,z,span+1.464,.232,.351,frame);
      m.box(mid,y+.124,z,span+1.496,.093,.44,galvanised);
      m.box(mid,y-.127,z,span+1.496,.093,.44,rail);
    }
    for(let i=0;i<16;i++){
      const x=a.side+span*i/16,next=x+span/16;
      const low=(i%2)?top-1.985:top,high=(i%2)?top:top-1.985;
      m.beam([x,low,z],[next,high,z],.181,.192,detail);
      m.box(x,top-.994,z,.129,2.084,.186,rail);
      m.box(x,top-1.99,0,.186,.198,1.736,frame);
    }
    m.box(0,top-.94,z*1.32,7.123,1.612,.17,under);
    for(const dir of [-1,1])for(let k=0;k<4;k++){
      m.box(dir*(2.887-k*.516),top-.956,z*1.461,.292,1.211,.084,k===3?wrap:signal,0,0,-.32);
    }
    m.box(0,top-.98,z*1.465,.937,.267,.091,galvanised);
  }
  m.post(0,-3.841,0,.592,6.17,frame,.887,14);
  m.post(0,top+.174,0,.788,.35,rail,1,14);
  m.post(0,-3.72,0,.608,.17,detail,1,14);
  for(const s of [-1,1])m.beam([0,-3.98,0],[s*2.43,top,0],.298,.321,rail);
  m.box(0,top,0,6.68,.197,1.661,frame);
  return m.solid.compile();
}

export function supports(routes,add,material){
  const towers=routes.flatMap(r=>r.towers);
  const batches={};
  function register(name,geo,count=towers.length){
    batches[name]=add(geo,material,count,name);
  }
  register('Return drives',driveHouse(),routes.length*2);
  register('Masts',shaft());
  const crossings=towers.filter(t=>t.crossing);
  for(const [i,p] of crossings.entries()){
    p.bridge='Park span '+i;
    register(p.bridge,portal(p),1);
  }
  register('Pads',footing());
  register('Ladders',ladder());
  register('Heads',crossMember(true));
  register('Distant',crossMember(false));
  register('Equalisers',makeYoke(),towers.length*2);
  register('Rollers',sheave(),towers.length*8);
  const radius=sheaveRadius+.022;
  const drop=new T.Matrix4().makeTranslation(0,-radius,0);
  const spin=new T.Matrix4(),m=new T.Matrix4();
  for(const route of routes)for(const p of route.towers){
    const elevation=p.anchor-p.foot;
    p.center=new T.Vector3(p.x,p.foot+elevation*.5,p.z);
    p.base=new T.Matrix4().makeRotationY(p.yaw).setPosition(p.x,p.foot,p.z);
    p.matrix=p.base.clone().scale(new T.Vector3(1,(elevation-.488)/15.28,1));
    p.head=p.base.clone().setPosition(p.x,p.anchor,p.z);
    if(!p.saddles.length){
      p.wheel=p.head.clone();
      if(p!==route.towers[0])p.wheel.multiply(new T.Matrix4().makeRotationY(Math.PI));
    }
    // Equalisers share a common pivot. Each sheave contacts its own
    // cable segment even if adjacent spans have different inclinations.
    p.rollerFrames=p.saddles.map(node=>({
      frame:supportFrame(route,node),
      turns:route.cruise/sheaveRadius,
      wheels:[-.795,-.275,.275,.795].map(z=>supportFrame(route,node,z).multiply(drop)),
    }));
  }
  function put(name,mt){
    const mesh=batches[name];
    mesh.setMatrixAt(mesh.count++,mt);
  }
  return {
    put(p,eye,time){
      const d2=eye.distanceToSquared(p.center);
      if(p.bridge)put(p.bridge,p.head);
      else{
        put('Masts',p.matrix);
        if(d2<445**2)put('Pads',p.base);
        if(d2<131**2)put('Ladders',p.matrix);
      }
      if(p.wheel){put('Return drives',p.wheel);return;}
      if(d2>=162**2){put('Distant',p.head);return;}
      put('Heads',p.head);
      for(const side of p.rollerFrames){
        put('Equalisers',side.frame);
        spin.makeRotationX(side.turns*time);
        for(const wheel of side.wheels)put('Rollers',m.multiplyMatrices(wheel,spin));
      }
    },
    count:()=>crossings.reduce((n,p)=>n+batches[p.bridge].count,batches.Masts.count),
  };
}
