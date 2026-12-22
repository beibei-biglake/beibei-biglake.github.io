import * as T from '../vendor/three.module.min.js';
import {ResortMesh,steel,light,stone,backlit,frost} from './resort-mesh.js';
import {launchers,finishRibbons,splitTimer} from './finish-ribbons.js';
import {raceClock} from './race-clock.js';

const both=[-1,1];
const graphite=steel(0x202f40),silver=steel(0xc1cfda),metal=steel(0x8198aa);
const blue=0x0e344f,ink=0x102235,signal=0xe13c25,scarlet=0xbb2025;
const white=backlit(0xf2f0e7),accent=backlit(0xff6326),ice=light(0xa3eaff);

// The stopwatch can stop at the finish altitude, well before the end
// vertex in the base area. Leave room for the chase camera to pass too.
export function finishFrame(world){
  const trail=world.heroTrail,pts=trail.points;
  const first=pts.findIndex(p=>p[1]<=trail.finishElevM+1.83);
  const i=Math.max(2,Math.min(pts.length-3,first<0?pts.length-3:first));
  const [x,,z]=pts[i],u=pts[i-2],v=pts[i+2];
  const yaw=Math.atan2(u[0]-v[0],u[2]-v[2]);
  return {x,z,y:world.getHeight(x,z)+.269,yaw,cos:Math.cos(yaw),sin:Math.sin(yaw),
    halfSpan:trail.halfWidth+3.265,index:i};
}

function podium(m,x){
  m.box(x,-.033,0,3.482,3.367,3.406,stone(0x717a82));
  m.box(x,1.658,0,3.578,.316,3.388,graphite);
  for(const a of both)for(const b of both){
    m.post(x+a*1.137,6.384,b*.921,.158,10.346,metal,.864,8);
    m.post(x+a*1.137,1.982,b*.921,.269,.502,graphite,1,8);
  }
  for(let i=0;i<4;i++){
    const y=1.734+i*2.347;
    for(const s of both){
      const a=x+s*1.137;
      m.beam([a,y,-.92],[a,y+2.347,.92],.144,.144,silver);
      m.beam([a,y,.92],[a,y+2.347,-.92],.126,.124,metal);
      m.box(a,y+.04,0,.18,.168,2.15,metal);
    }
    m.box(x,y+.08,0,2.41,.131,1.904,graphite);
  }
  m.box(x,3.053,0,3.588,3.677,3.594,scarlet);
  m.box(x,3.184,0,3.664,2.94,3.658,signal);
  m.box(x,1.98,0,3.732,.234,3.725,white);
  m.box(x,2.36,0,3.732,.111,3.725,blue);
  m.box(x,4.649,0,3.703,.144,3.676,graphite);
  m.box(x,4.966,0,3.608,.178,3.617,frost);
  m.post(x,4.976,0,1.336,.24,ink,1,8);
  m.box(x,11.22,0,3.357,.426,2.946,graphite);
  m.box(x,11.587,0,3.474,.305,3.053,frost);
  m.post(x,11.869,0,.304,.34,metal);
  m.post(x,12.247,0,.242,.437,light(0xff4026));
  m.glow(x,12.44,.112,2.89,.85);
  m.ball(x,12.563,0,.34,.16,.341);
}

function truss(m,span){
  const w=2*span,step=w/26;
  for(const side of both){
    const z=.921*side;
    m.box(0,8.174,z,w+.33,.22,.223,metal);
    m.box(0,11.234,z,w+.33,.242,.234,silver);
    for(let j=0;j<26;j++){
      const x=-span+j*step,end=x+step;
      const y0=j%2?11.19:8.227,y1=19.42-y0;
      m.beam([x,y0,z],[end,y1,z],.177,.173,silver);
      m.box(x,9.691,z,.123,3.057,.118,metal);
      if(side===1){
        m.box(x,8.193,0,.134,.14,1.896,silver);
        m.beam([x,8.197,j%2?.928:-.928],[end,8.197,j%2?-.928:.928],.094,.102,metal);
        m.box(x,11.222,0,.169,.179,2.064,graphite);
      }
    }
    m.box(0,11.362,z,w+.532,.113,.31,frost);
    m.beam([side*(span-.527),5.143,z],[side*(span-4.733),8.177,z],.277,.291,graphite);
    m.beam([side*(span-.613),6.253,z],[side*(span-3.317),8.177,z],.119,.132,silver);
  }
}

function signText(m,x,y,z,w,h,title,size,tint='#fcf8ef',tilt=false){
  m.label(x,y,z,w,h,(ctx,a,b)=>{
    ctx.fillStyle=tint;ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font=(tilt?'italic ':'')+'900 '+Math.floor(b*size)+'px Arial, "Microsoft YaHei", sans-serif';
    ctx.fillText(title,a*.5,b*.53,a*.963);
  },w>7?1024:512);
}

function checks(m,x,y,z,count,size){
  for(let i=0;i<count;i++){
    for(let j=0;j<4;j++){
      const light=(i+j)%2;
      m.box(x+(i+.5-count*.5)*size,y+(j-1.5)*size,z,size+.004,size+.004,.044,light?white:ink);
    }
  }
}

function finishFace(m,span,back){
  // Deep rolled metal box at the centre with two stretched fabric wings.
  m.box(0,9.727,1.194,12.945,3.88,.595,graphite);
  m.box(0,9.714,1.496,12.547,3.528,.133,0x071019);
  m.box(0,11.731,1.115,13.253,.268,1.28,metal);
  m.box(0,11.934,1.085,13.39,.207,1.438,frost);
  m.box(0,8.009,1.609,12.475,.097,.127,accent);
  m.box(0,11.414,1.619,12.475,.101,.152,accent);
  for(const s of both){
    const x=s*span;
    m.box(s*6.128,9.714,1.579,.182,3.47,.221,signal);
    m.box(s*12.83,9.724,1.096,12.733,2.868,.227,s>0?signal:blue);
    m.box(s*19.91,9.724,1.107,1.489,2.845,.243,graphite);
    checks(m,s*19.912,9.724,1.243,2,.704);
    m.box(s*13.551,8.226,1.055,14.288,.177,.583,graphite);
    m.box(s*13.557,11.231,1.052,14.334,.184,.58,graphite);
    m.box(s*13.545,11.396,1.057,14.314,.156,.593,frost);
    for(const dir of both){
      m.box(s*13.552,9.725+1.373*dir,1.258,14.287,.073,.07,white);
    }
    const k=span-3.859;
    m.box(s*k,9.736,1.11,4.484,2.729,.203,signal);
    signText(m,s*k,9.72,1.23,4.256,2.178,'D14',.891,'#fffdf4',true);
    m.box(x,8.091,1.238,2.89,6.006,.428,graphite);
    m.box(x,8.046,1.481,2.778,5.914,.097,blue);
    m.box(x,10.898,1.59,2.769,.123,.092,ice);
    m.box(x,5.179,1.596,2.782,.123,.087,ice);
    m.box(x,3.393,1.881,3.181,1.411,.137,scarlet);
    signText(m,x,3.38,1.976,3.115,1.245,'D14',.91,'#fffdf4',true);
    // Route mark on the tower. White mountain profiles clear the fence.
    for(const [u,w,h] of [[-.648,.497,.911],[.576,.543,1.083],[.017,.644,1.421]]){
      m.triangle([x+u-w,8.588,1.592],[x+u+w,8.588,1.592],[x+u,8.588+h,1.592],white);
    }
    signText(m,x,7.84,1.642,2.548,.96,'北大湖',.782);
    signText(m,x,7.076,1.639,2.479,.512,'BEIDAHU',.85,'#c6f6ff',true);
    for(let i=0;i<3;i++){
      const a=5.72+i*.313;
      m.beam([x-.78,a+.297,1.622],[x,a,1.622],.15,.074,i===0?accent:white);
      m.beam([x+.78,a+.297,1.622],[x,a,1.622],.15,.074,i===0?accent:white);
    }
    for(const r of both){
      m.box(x+1.424*r,8.128,1.574,.091,5.899,.145,metal);
    }
  }
  signText(m,-12.815,9.66,1.264,11.963,2.525,back?'北 大 湖':'青 云 大 道',.779);
  signText(m,12.715,9.626,1.273,11.451,2.774,back?'BEIDAHU':'FINISH',.918,'#fffdf5',true);
}

function flood(m,x){
  const s=Math.sign(x);
  m.at(x,0,0,0,()=>{
    m.box(0,8.091,.006,.383,.296,2.766,graphite);
    m.box(0,7.75,0,.205,.851,.234,metal);
    m.at(0,7.41,0,s*.401,()=>{
      m.box(0,0,0,1.58,.238,1.093,graphite);
      for(let row=0;row<3;row++)for(let col=0;col<5;col++){
        const u=(col-2)*.29,v=(row-1)*.293;
        m.box(u,-.136,v,.227,.084,.234,ice);
      }
      m.glow(0,-.244,.11,5.403,1.682,.862);
      m.glow(0,-.248,.176,1.773,1.83,.625);
    },s*.256,-.267);
  });
}

// Local coordinates are metres from the finish gantry. The decks step
// above the outer berm, leaving a full metre outside the trail boundary.
export const terraces=[
  [3,8.5,2.41],[8.5,14.1,3.04],[14.1,18.88,3.57],[18.88,23.36,4.09],
];

function stands(m,side){
  for(const [i,[lo,hi,y]] of terraces.entries()){
    const w=hi-lo-.024,z=(lo+hi)/2;
    const flag=i%2===0;
    m.at(30.312*side,y,z,-side*Math.PI/2,()=>{
      m.box(0,-1.48,0,w,2.643,4.35,stone(0x565e69));
      m.box(0,-.174,0,w,.246,4.455,graphite);
      m.box(0,-.071,0,w,.142,4.464,frost);
      for(const b of both){
        for(const u of [-.486,0,.486]){
          m.box(u*w,.45,2.113*b,.071,1.02,.067,metal);
          m.box(u*w,.074,2.113*b,.163,.148,.147,graphite);
        }
        m.box(0,.426,2.113*b,w,.038,.046,silver);
        m.box(0,.905,2.113*b,w,.056,.076,silver);
        m.box(0,.939,2.113*b,w,.019,.078,frost);
      }
      // A stretched banner, hem, and reflective trail arrows facing down.
      m.box(0,-.065,2.199,w-.104,1.119,.087,backlit(flag?blue:0xb82817));
      m.box(0,-.521,2.254,w-.122,.035,.036,flag?accent:white);
      m.box(0,.432,2.254,w-.124,.026,.032,flag?white:ink);
      m.box(0,.354,2.254,w-.123,.021,.034,white);
      for(let j=0;j<3;j++){
        const x=side*(w*.48-.386-j*.252);
        for(const b of both)m.beam([x,.25*b-.063,2.278],[x-.179*side,-.063,2.278],.082,.037,j===2&&flag?accent:white);
      }
      signText(m,-side*.455,-.09,2.261,w-1.746,.788,flag?'BEIDAHU':'青 云 大 道',flag?.746:.648,'#fffdf6',flag);
      if(i===0||i===terraces.length-1){
        const end=i===0?-side:side;
        for(const h of [.31,.63,.899])m.box(end*w*.483,h,0,.087,.069,4.218,metal);
        m.box(end*w*.483,.526,0,.082,.978,.074,graphite);
      }
      if(i>0){
        const step=(y-terraces[i-1][2])/3;
        for(let j=0;j<2;j++){
          m.box(-side*(w*.5+.172+.35*j),-step*(j+1.5),-1.182,.372,step,1.389,graphite);
          m.box(-side*(w*.5+.172+.35*j),-step*(j+1),-1.182,.376,.064,1.394,frost);
        }
      }
    });
  }
}

function buildSpan(m,frame){
  const span=frame.halfSpan;
  truss(m,span);
  for(const x of launchers){
    m.box(x,8.126,-1.13,.74,.211,.577,graphite);
    m.post(x,7.835,-1.187,.176,.409,metal,1,10);
    m.post(x,7.628,-1.198,.233,.114,signal,1,10);
    m.post(x,7.564,-1.211,.191,.038,ink,1,10);
  }
  for(const s of both){
    podium(m,s*span);
    stands(m,s);
    m.at(0,0,0,s===1?0:Math.PI,()=>finishFace(m,span,s<0));
    for(const x of [7.299,18.363,24.791])flood(m,x*s);
    for(const z of both){
      m.box(s*6.519,9.697,z*1.205,.11,3.912,.859,graphite);
      m.box(s*span,1.846,z*1.808,3.772,.117,.083,graphite);
      m.box(s*span,4.712,z*1.793,3.767,.14,.135,silver);
    }
    m.fixture(s*span,4.966,2.148,2.86);
    m.fixture(s*span,4.966,-2.148,2.86);
  }
}

export function makeFinishGate(world,uniforms,snow){
  const frame=finishFrame(world);
  const m=new ResortMesh('D14 / 青云大道计时门',uniforms,558);
  buildSpan(m,frame);
  const group=m.build(),clock=raceClock();
  clock.front.position.set(0,9.732,1.604);
  clock.back.position.set(0,9.732,-1.604);
  const ribbons=finishRibbons(),timer=splitTimer(frame);
  group.add(clock.front,clock.back,ribbons.mesh);
  group.position.set(frame.x,frame.y,frame.z);
  group.rotation.y=frame.yaw;
  snow.uniforms.uFinishLine.value.set(frame.x,frame.z,frame.cos,frame.sin);
  const pools=[],cover=[];
  for(const s of both){
    for(const x of [5.763,16.573,23.322]){
      pools.push({x:s*x,z:1.94,rx:9.851,rz:10.483,power:1.327});
    }
    cover.push([s*frame.halfSpan,0,3.111,3.526,3.515,.894]);
  }
  snow.pools.add(group,86,pools,cover);
  function update(t,camera,runner){
    if(camera&&camera.position.distanceToSquared(group.position)>500**2){
      ribbons.seek(-1);
      return t;
    }
    const racing=runner&&runner.activeTrail?.id===world.heroTrail.id&&runner.elapsedSec>0;
    clock.show(racing?runner.elapsedSec:null,racing&&runner.finished);
    const seconds=racing?timer.sample(t,runner):t;
    ribbons.seek(racing?timer.age(seconds):-1);
    return seconds;
  }
  return {group,frame,update};
}
