import * as T from '../vendor/three.module.min.js';
import {ResortMesh,timber,steel,light,backlit,stone,frost} from './resort-mesh.js';
import {iron,ash,char,brass,gable,lantern,brickwork,pendant,railing} from './resort-details.js';
import {festoon} from './winter-court.js';
import {modelHall} from './village-hall.js';
import {hotelWindows} from './hotel-glass.js';

// A scale interpretation of the resort's cream and glass terraced hotel.
// Local +Z faces the pistes. All elevations are metres above the village
// control point; the ski entrance is a full three storeys above the court.
const wings=[
  // x, z, yaw, entry, width, depth, rooms per side, upper floors, core side
  [-28,  6,-.06, 2.79,41,16,11,5, 1],
  [ 36, -5,-.29,-1.22,39,16,10,6,-1],
  [ -7,-34, .15,-2.27,48,17,13,5,-1],
  [ 47, 42,-.54, 5.28,29,13, 7,4, 1],
];
const half=Math.PI*.5,storey=3.17,plinth=7.12;
const porcelain=stone(0xe8e0cd),plaster=stone(0xfff4dd),granite=stone(0x746960);
const chestnut=timber(0x754634),linen=stone(0xd3bda1),bronze=steel(0x57443c);
const sand=stone(0x907c67),rail=steel(0x718291),slate=steel(0x364352);
const glow=light(0xffd593),signed=backlit(0xebb565);
const both=[-1,1];

// Snow cap, shallow hip and folded edge flashing. The ridge shrinks to a
// point on a square tower. Keep the planes closed at their corners.
function hip(m,w,d,y,rise,cover=.30){
  const a=w*.5,b=d*.5,r=Math.max(0,a-b*.91);
  m.box(0,y-.32,0,w-.32,.31,d-.32,char);
  m.box(0,y-.125,0,w,.25,d,slate);
  m.box(0,y+cover*.5-.01,0,w+.062,cover+.02,d+.062,frost);
  const e=y+cover-.002;
  for(const sign of both){
    m.at(0,0,0,sign<0?Math.PI:0,()=>{
      const l=[-a,e,b],q=[a,e,b],u=[r,e+rise,0],t=[-r,e+rise,0];
      m.triangle(l,q,u,frost);
      if(r>.01)m.triangle(l,u,t,frost);
      m.triangle(q,[a,e,-b],u,frost);
      m.beam(q,u,.083,.075,frost);
      m.beam(l,t,.083,.075,frost);
      m.box(0,y-.112,b+.044,w+.17,.126,.145,iron);
      m.box(a+.049,y-.112,0,.151,.126,d+.17,iron);
      m.box(0,e-.022,b+.011,w+.1,.098,.09,frost);
    });
  }
  if(r>.01)m.box(0,e+rise,0,r*2+.11,.09,.18,frost);
}

function chimney(m,x,y,z){
  m.box(x,y-1.63,z,1.48,3.26,1.15,granite);
  m.box(x,y-.22,z,1.67,.22,1.29,iron);
  for(let i=0;i<3;i++){
    m.box(x,y+.152*i,z,1.41,.084,1.16,bronze);
  }
  m.box(x,y+.19,z,1.17,.51,1.04,iron);
  m.box(x,y+.513,z,1.77,.149,1.345,slate);
  m.box(x,y+.65,z,1.8,.163,1.39,frost);
  m.group.userData.chimney=[x,y+.72,z];
}

// Separate detailed joinery so it can disappear while the silhouette,
// floor plates, room lights and their reflections remain in the valley.
function shop(name,uniforms,seed){
  return {
    base:new ResortMesh(name,uniforms,seed),
    trim:new ResortMesh(name+' / joinery',uniforms,seed+401),
    glass:hotelWindows(uniforms),
  };
}
function finish({base,trim,glass},range=235){
  const block=base.build(),detail=trim.build(),windows=glass.build();
  const lod=new T.LOD();
  lod.addLevel(detail,0);
  lod.addLevel(new T.Group(),range,.09);
  block.add(lod,windows);
  return block;
}
function face({base,trim},x,z,angle,build){
  base.at(x,0,z,angle,()=>trim.at(x,0,z,angle,build));
}

// Recessed casements break up the long guest wings. Walk-out pairs share
// actual snow-lined slabs, metal handrails and cool glass fronts.
function guestSide(work,width,count,levels,balconies,tower){
  const {base:m,trim:f,glass:g}=work;
  const spacing=(width-.96)/count;
  const top=plinth+levels*storey;
  for(let i=0;i<count;i++){
    const x=spacing*(i-(count-1)*.5);
    const stack=balconies&&(i%4===1||i%4===2);
    if(tower&&Math.abs(x-tower)<spacing*.8)continue;
    const dark=balconies&&i%4===0;
    if(dark){
      m.box(x,(top+plinth)*.5,.071,spacing-.22,top-plinth,.26,chestnut);
    }
    const faceZ=dark?.21:0;
    const w=spacing*(stack?.828:dark?.644:.712),h=stack?2.43:1.853;
    for(let j=0;j<levels;j++){
      const floor=plinth+j*storey;
      const bottom=floor+(stack?.213:.731),y=bottom+h*.5;
      g.pane(m,x,y,faceZ+.061,w,h);
      f.box(x,bottom-.052,faceZ+.135,w+.23,.136,.323,dark?linen:bronze);
      f.box(x,bottom+h+.041,faceZ+.082,w+.24,.12,.224,dark?char:linen);
      for(const sign of both){
        f.box(x+sign*(w*.5+.039),y,faceZ+.067,.094,h+.13,.182,dark?bronze:porcelain);
      }
      if(stack){
        m.box(x,floor+.06,.564,spacing-.008,.23,1.428,porcelain);
        f.box(x,floor+.191,.932,spacing-.013,.073,.72,frost);
        f.box(x,floor+1.17,1.204,spacing,.079,.093,bronze);
        f.box(x,floor+.311,1.204,spacing,.072,.073,rail);
        f.pane(x,floor+.74,1.21,spacing-.088,.812);
        for(const sign of both){
          const at=x+sign*(spacing*.5-.042);
          f.box(at,floor+.68,1.201,.063,1.01,.083,rail);
          f.box(at,floor+.69,.58,.093,1.092,1.251,porcelain);
          f.box(at,floor+1.25,.58,.132,.074,1.302,frost);
        }
      }else{
        f.box(x,bottom+.036,faceZ+.235,w+.19,.057,.162,frost);
      }
    }
    if(stack){
      m.box(x,top-.07,.555,spacing,.21,1.529,ash);
      f.box(x,top-.162,1.24,spacing,.077,.055,brass);
    }
    if(i>0&&i%4===0){
      m.box(x-spacing*.5,(top+plinth)*.5,.131,.203,top-plinth,.31,plaster);
    }
  }
  // Vertical stone pilasters support a continuous projecting crown.
  for(const side of both){
    m.box(side*(width*.5-.27),(plinth+top)*.5,.092,.526,top-plinth,.24,linen);
  }
  m.box(0,top-.36,.117,width+.23,.212,.38,char);
  m.box(0,top-.46,.12,width+.36,.105,.41,porcelain);
  m.box(0,plinth-.089,.283,width+.73,.26,.919,porcelain);
  m.box(0,plinth+.082,.434,width+.77,.09,.633,frost);
}

// The blue stair landing projects past the cream guest wing and crosses
// its cornice. The glazed sides are also visible from the chairlift.
function stair(work,x,z,levels,back,lower){
  const {base:m,trim:f,glass:g}=work;
  const high=plinth+storey*levels+1.44,w=4.03,d=3.95;
  m.box(x,high*.5-.34,z,w,high+.68,d,bronze);
  m.box(x,-.353-lower*.5,z,w+.26,lower+.112,d+.26,granite);
  for(const side of [-1,0,1]){
    face(work,x+side*w*.5,z+(side===0?(back?-d:d)*.5:0),side?half*side:back?Math.PI:0,()=>{
      const span=side===0?3.551:3.362;
      for(let k=0;k<2+levels;k++){
        const floor=k<2?3.56*k:plinth+storey*(k-2);
        const h=k<2?3.56:storey;
        g.pane(m,0,floor+h*.5,.093,span,h-.247,2);
        m.box(0,floor+.045,.113,span+.33,.176,.267,rail);
        for(const sign of both)f.box(span*.174*sign,floor+h*.5,.132,.061,h-.04,.11,rail);
      }
      for(const sign of both){
        m.box(sign*(span*.5+.098),high*.5,.117,.18,high+.22,.252,porcelain);
      }
      m.box(0,high-.611,.184,span+.3,.16,.298,brass);
      f.box(0,high-.434,.188,span+.166,.055,.312,signed);
    });
  }
  m.at(x,0,z,0,()=>hip(m,5.29,5.25,high+.32,1.62,.208));
}

function shops(work,width,cols,foundation,front,tower){
  const {base:m,trim:f,glass:g}=work;
  const bay=(width-.92)/cols;
  m.box(0,1.716,.042,width+.13,3.75,.477,chestnut);
  m.box(0,5.318,.071,width+.134,3.203,.403,sand);
  for(let j=0;j<cols;j++){
    const x=(j+.5-cols*.5)*bay;
    if(tower&&Math.abs(x-tower)<bay*.76)continue;
    for(const k of [0,1]){
      const y=k===0?1.697:5.393;
      g.pane(m,x,y,.326,bay-.356,k?2.31:2.931,1);
      for(const sign of both)f.box(x+sign*(bay*.5-.118),y,.326,.164,k?2.756:3.39,.238,iron);
    }
    if(foundation>6.4||!front)g.pane(m,x,-1.924,.057,bay-.929,1.095,0);
    if(foundation>8.8&&!front)g.pane(m,x,-5.407,.062,bay-1.217,1.6,2);
    if(j%2===0){
      f.box(x,3.285,.529,bay-.381,.074,.546,bronze);
      f.box(x,3.25,.732,bay-.654,.036,.045,signed);
    }
  }
  m.box(0,3.673,.331,width+1.08,.419,1.071,bronze);
  m.box(0,3.937,.632,width+1.177,.134,.533,frost);
  m.box(0,-.041,.213,width+.755,.29,.813,granite);
  if(foundation>4.7)m.box(0,-3.26,.097,width+.366,.307,.42,sand);
  for(let i=0;i<=cols;i++){
    const x=(i-cols*.5)*bay;
    if(front&&Math.abs(x)<2.43 || tower&&Math.abs(x-tower)<1.92)continue;
    m.box(x,3.532,.291,.455,7.03,.632,linen);
    m.box(x,.503,.4,.573,1.073,.731,granite);
    m.box(x,1.092,.441,.629,.149,.734,porcelain);
    if(i%2===0){
      f.box(x,2.412,.655,.24,1.256,.156,bronze);
      f.box(x,2.401,.75,.114,.907,.094,glow);
      f.glow(x,2.379,.878,2.464,.73);
    }
  }
}

// Timber truss and low, snow-laden portico stand clear of the hotel facade.
function entrance(work,span,depth,grade,sign){
  const {base:m,trim:f,glass:g}=work;
  const w=span*.5,post=w-.68,lip=depth-.61,high=4.58;
  const landing=depth-.87;
  m.box(0,.049,landing*.5,span-.21,.32,landing,granite);
  m.box(0,-grade*.5,landing*.5,span-.354,grade,landing-.112,granite);
  // Each step tucks beneath the previous tread and down into the snow.
  for(let i=0;i<Math.ceil((grade+.34)/.168);i++){
    const z=landing+.18+i*.32;
    f.box(0,-.054-i*.168,z,span-.294,.218,.406,i%2?granite:stone(0x847c71));
    f.box(0,.057-i*.168,z+.157,span-.277,.031,.104,frost);
  }
  m.box(0,1.864,.423,span-1.09,3.656,.339,iron);
  for(let i=-1;i<=1;i++){
    const dx=(span-1.48)/3;
    g.pane(m,i*dx,1.796,.627,dx-.078,3.155,1);
    f.box(i*dx,2.72,.672,dx-.09,.109,.115,brass);
  }
  for(const s of both){
    f.box(s*.145,1.46,.743,.073,.916,.088,brass);
    f.box(s*(w-1.135),2.193,.677,.144,3.96,.236,char);
    for(const zi of [1.042,lip-.33]){
      const x=s*post;
      m.box(x,2.274,zi,.371,4.17,.394,char);
      m.box(x,.782,zi,.682,1.23,.694,granite);
      f.box(x,1.371,zi,.738,.101,.778,sand);
      f.box(x,1.469,zi,.726,.095,.76,frost);
      m.beam([x,3.046,zi],[x-s*1.153,4.196,zi],.206,.216,ash);
      m.beam([x,3.016,zi],[x,4.211,zi+(zi<2?1:-1)*1.062],.23,.203,char);
      if(zi>2)lantern(f,x,2.397,zi+.434,.131);
    }
    m.fixture(s*(post-.41),2.749,lip-.12,2.635);
    m.box(s*post,4.042,depth*.5,.376,.471,depth-.093,char);
    m.beam([0,high+1.756,lip],[s*(w-.171),high-.43,lip],.277,.22,ash);
    f.beam([0,high+1.756,lip+.182],[s*(w-.171),high-.43,lip+.182],.063,.06,signed);
    m.beam([s*(w-.912),4.174,lip],[s*.321,5.798,lip],.252,.186,chestnut);
  }
  m.box(0,4.002,lip,span-.133,.382,.298,chestnut);
  m.box(0,5.089,lip,.231,2.503,.24,char);
  gable(f,0,depth*.5,span+.89,depth+.324,high,2.249,{snow:.281,icicles:false});
  // Retain the canopy silhouette at distance, even past the joinery LOD.
  for(const s of both){
    const r=(span+.89)*.25;
    m.box(s*r,high+1.050,depth*.5,Math.hypot(r*2,2.249),.152,depth,slate,0,0,-s*Math.atan2(2.249,r*2));
  }
  pendant(f,0,3.79,depth*.5,6.61,.41);
  m.box(0,3.564,lip+.207,span-.94,.966,.179,iron);
  f.box(0,3.064,lip+.283,span-.902,.048,.147,brass);
  f.box(0,4.075,lip+.278,span-.902,.05,.115,brass);
  f.label(0,3.563,lip+.319,span-1.04,.87,(ctx,w,h)=>{
    ctx.fillStyle='#ffedc3';ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+Math.round(h*.72)+'px "Microsoft YaHei",sans-serif';
    ctx.fillText(sign,w*.5,h*.532,w*.947);
  });
}

function guestWing(i,uniforms){
  const [x,z,yaw,y,width,depth,rooms,levels,core]=wings[i];
  const set=shop('北美时光 / '+String.fromCharCode(65+i),uniforms,481+277*i);
  const {base:m}=set;
  const eave=plinth+levels*storey,lower=[6.4,8.7,12.32,6.47][i];
  const a=width*.5,b=depth*.5;
  const front=i===1?0:core*(rooms-1)*(width-.96)/rooms*.5;
  m.box(0,-lower*.5-.02,0,width,lower+.22,depth,granite);
  m.box(0,plinth*.5,0,width-.025,plinth,depth-.025,sand);
  m.box(0,plinth+(eave-plinth)*.5,0,width,eave-plinth,depth,[porcelain,plaster,linen,porcelain][i]);
  m.box(0,eave-.12,0,width+.42,.24,depth+.48,char);
  m.box(0,eave-1.588,0,width+.037,3.151,depth+.046,i===1?chestnut:timber(0x996447));
  hip(m,width+2.1,depth+1.99,eave+.42,i===2?2.326:3.175);
  chimney(m,-core*(a-6.3),eave+3.739,-2.154);
  if(i!==3){
    m.box(core*(a-7.232),eave+2.506,-2.86,5.677,1.937,4.286,bronze);
    m.box(core*(a-7.232),eave+3.534,-2.86,5.866,.244,4.545,frost);
  }
  for(const s of both){
    const shaft=s===(i===1?-1:1)?(front||-core*(rooms-1)*(width-.96)/rooms*.5):0;
    face(set,0,s*b,s===1?0:Math.PI,()=>{
      guestSide(set,width,rooms,levels,s===1,shaft);
      shops(set,width,rooms,lower,s===1,shaft);
      if(s===1)entrance(set,8.286,4.612,[1.501,.69,2.46,.75][i],i===0?'北 美 时 光':'B E I D A H U');
    });
    face(set,s*a,0,s*half,()=>{
      const n=depth<14?3:4;
      guestSide(set,depth,n,levels,false,0);
      shops(set,depth,n,lower,false,0);
    });
    if(shaft)stair(set,shaft*s,s*(b+.813),levels,s<0,lower);
  }
  const root=finish(set);
  root.position.set(x,y,z);
  root.rotation.y=yaw;
  return root;
}

// Top of the run and the hotel entrance differ by eleven metres.
// This enclosed sloping link crosses at the first guest landing.
function skywalk(uniforms){
  const set=shop('北美时光 / Upper passage',uniforms,4076);
  const {base:m,trim:f,glass:g}=set;
  const span=12.828,walk=3.465,drop=.981;
  const tilt=-Math.atan2(drop,span);
  m.at(0,0,0,0,()=>{
    m.box(0,-.177,0,walk+.477,.432,span,bronze);
    m.box(0,1.46,0,walk-.28,2.922,span-.237,iron);
    m.box(0,2.848,0,walk+.421,.39,span,bronze);
    m.box(0,3.056,0,walk+.678,.28,span,slate);
    m.box(0,3.278,0,walk+.695,.257,span,frost);
    for(const s of both){
      m.at(walk*.5*s,0,0,s*half,()=>{
        for(let i=0;i<6;i++){
          const dx=(i-2.5)*span/6;
          g.pane(m,dx,1.379,-.058,span/6-.095,2.508,1);
          m.box(dx-span/12,1.402,.071,.106,2.833,.216,bronze);
        }
        m.box(0,1.041,.026,span,.129,.205,char);
        m.box(0,2.772,.062,span,.219,.208,ash);
        m.box(0,-.037,.189,span,.047,.112,signed);
      });
    }
  },0,tilt);
  for(const s of both){
    const x=s*1.312;
    f.box(x,-6.813,0,.404,13.261,.616,bronze);
    f.box(x,-11.432,0,.753,4.552,.936,granite);
    f.box(x,-9.082,0,.93,.23,1.09,linen);
    f.box(x,-8.93,0,.979,.096,1.127,frost);
    f.beam([x,-3.196,0],[x,-.311+drop*.227,2.92],.366,.348,bronze);
    f.beam([x,-3.196,0],[x,-.311-drop*.227,-2.92],.366,.348,bronze);
    lantern(f,x,-8.157,.538,.137);
  }
  const passage=finish(set);
  passage.position.set(-10.584,13.575,23.252);
  return passage;
}

function plazaLights(uniforms,world,origin){
  const m=new ResortMesh('北美时光 / Courtyard lanterns',uniforms,6955);
  const ground=(x,z)=>world.getHeight(x+origin.x,z+origin.z)-origin.y;
  const sources=[];
  // Give each pole a buried foot. The spacing of the luminaires stays
  // regular along a cable even where the two ends meet different grades.
  function pole(x,z,height){
    const y=ground(x,z),top=y+height;
    m.post(x,y-1,z,.275,4.076,granite,.893,8);
    m.post(x,y+1.046,z,.328,.198,iron,.86,8);
    m.post(x,y+1.152,z,.283,.073,frost,1,8);
    m.post(x,y+height*.5+.51,z,.108,height-1.014,iron,.62,8);
    m.post(x,top-.096,z,.216,.17,brass,.8,8);
    m.post(x,top+.195,z,.208,.501,glow,1.31,6);
    m.post(x,top+.527,z,.414,.212,iron,.191,8);
    m.post(x,top+.648,z,.425,.168,frost,.275,8);
    m.glow(x,top+.247,z+.236,3.44,1.176);
    m.glow(x,top+.247,z-.236,3.44,1.176);
    sources.push({x,z,rx:5.1,rz:5.1,power:1.17});
    return [x,top-.236,z];
  }
  const line=[[-36,22],[-19,23],[-2.16,20],[14.6,19],[31.57,16]];
  const nodes=line.map(([x,z])=>pole(x,z,5.536));
  for(let j=1;j<nodes.length;j++)festoon(m,nodes[j-1],nodes[j],1.037,24);
  const rear=[[-39,-9],[-21,-11],[-2,-13],[12,-9]].map(([x,z])=>pole(x,z,5.776));
  for(let j=1;j<rear.length;j++)festoon(m,rear[j-1],rear[j],1.147,28);
  const group=m.build();
  const lod=new T.LOD();
  lod.name='Winter lights';
  lod.addLevel(group,0);
  lod.addLevel(new T.Group(),315,.1);
  return {lod,sources};
}

// Two forecourts face a steep bank. Keep the 16–32 m terrain chords
// below their doors, just as at the upper stations. No pistes cross here.
export function villageCuts(world){
  const site=world.manifest.landmarks.find(p=>p.id==='beimei-village');
  if(!site)return [];
  const y=world.getHeight(site.x,site.z);
  return [0,3].map(i=>{
    const [x,z,yaw,height,,depth]=wings[i];
    const sin=Math.sin(yaw),cos=Math.cos(yaw),v=depth*.5-.716;
    return {court:true,sin,cos,stationY:y+height-.158,
      stationX:site.x+x+sin*v,stationZ:site.z+z+cos*v};
  });
}

export function buildVillage(world,site,uniforms,pools){
  const village=new T.Group();
  village.name='北美时光度假小镇';
  village.position.set(site.x,world.getHeight(site.x,site.z),site.z);
  wings.forEach((wing,i)=>{
    const building=guestWing(i,uniforms),w=wing[4],d=wing[5],v=d*.5;
    village.add(building);
    pools.add(building,w+42,[
      {x:0,z:v+4.49,rx:8.943,rz:6.976,power:1.746,spread:.184,mullions:3},
      {x:0,z:v+.22,rx:w*.67,rz:4.756,power:1.129,mullions:wing[6]},
    ],[[0,0,w,d,4.521,.89],[0,v+1.905,7.94,4.53,3.004,.742]]);
  });
  const reception=shop('北美时光 / Ski hall',uniforms,3955);
  modelHall(reception);
  chimney(reception.base,9.188,8.818,-1.749);
  const hall=finish(reception,295);
  hall.position.set(-4,14.06,36.45);
  village.add(hall);
  village.skiHall=hall;
  pools.add(hall,52,[
    {x:0,z:10.777,rx:7.054,rz:7.838,power:1.932,spread:.405,mullions:3},
    {x:9,z:9.047,rx:5.86,rz:7.446,power:1.46,mullions:4},
    {x:-9,z:9.047,rx:5.86,rz:7.446,power:1.46,mullions:4},
    {x:0,z:-8.41,rx:14.056,rz:7.754,power:1.088,mullions:6},
  ],[[0,0,25,15.97,5.522,.877],[0,7.671,24.41,4.016,2.789,.5]]);
  const link=skywalk(uniforms);
  village.add(link);
  pools.add(link,27,[{x:0,z:.38,rx:5.197,rz:4.661,power:1.109}],
    [[0,0,3.4,13.19,4.378,.411]]);
  const court=plazaLights(uniforms,world,village.position);
  village.add(court.lod);
  pools.add(court.lod,102,court.sources);
  return village;
}
