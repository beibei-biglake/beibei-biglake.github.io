import {dressTerrace} from './winter-court.js';
import {timber,stone,steel,light,backlit,frost,interior} from './resort-mesh.js';
import {gable,windowBay,brickwork,ash,char,brass,iron,lantern,pendant,counter,railing} from './resort-details.js';

const both=[-1,1],pine=timber(0x724537),slate=stone(0x534f4c);
const cream=stone(0xe3d5bf),amber=light(0xffc174),band=steel(0x384951);
const back=7.62,front=6.675,side=12.263,ceil=5.406;

// The cafe and ski service desk are real open rooms: the view under the
// eaves can sweep across the seats and through the next pane of glass.
function lounge(m,s){
  m.at(8.396*s,0,0,0,()=>{
    const cafe=s<0;
    m.box(0,2.613,1.268,7.786,5.32,.244,interior(0x7a4629));
    for(let i=-3;i<=3;i++){
      m.box(i*1.038,2.497,1.449,.988,4.87,.136,interior(i%2?0xab6537:0xc49061));
      m.box(i*1.038,4.539,1.542,.863,.098,.114,amber);
    }
    m.box(0,5.058,3.94,7.856,.268,5.531,interior(0x8a5336));
    m.box(0,-.021,3.902,7.856,.155,5.467,interior(0xd19960));
    if(cafe){
      m.box(0,2.416,1.613,5.05,1.502,.181,iron);
      for(let i=-2;i<=2;i++){
        m.box(i*.904,2.838,1.713,.554,.139,.081,backlit(0xebbe86));
        for(let j=0;j<3;j++)m.box(i*.904,2.537-j*.243,1.703,.741,.034,.076,backlit(0xd4bda5));
      }
      counter(m,0,.016,2.865,5.655);
      for(const i of [-1,0,1]){
        const x=i*2.43;
        m.post(x,.516,4.936,.087,1.048,iron);
        m.post(x,1.06,4.936,.604,.108,interior(0xf6be75),1,12);
        for(const dir of both){
          m.box(x+dir*.767,.294,4.894,.437,.555,.625,char);
          m.box(x+dir*.779,.563,4.883,.423,.16,.635,interior(0xa84424));
          m.box(x+dir*.896,.881,4.867,.153,.718,.606,interior(0xad4328));
        }
      }
    }else{
      for(let i=0;i<11;i++){
        const x=i*.416-2.796;
        m.box(x,1.409,2.18,.318,2.484,.338,interior(i%2===0?0x523e30:0x814d2d));
        m.box(x+.083,1.484,2.366,.029,.298,.054,brass);
        m.box(x,2.066,2.355,.136,.085,.053,backlit(0xfbd284));
      }
      counter(m,-.463,.024,4.216,4.45);
      for(let i=0;i<4;i++){
        const x=1.93+i*.354;
        m.box(x,1.326,4.179,.16,2.833,.247,interior(i%2?0x147375:0xea682d),-.112,0,-.157);
      }
    }
    for(const i of [-1,0,1]){
      pendant(m,i*2.365,3.049+(i!==0?.225:0),4.685,4.92,.393);
    }
    windowBay(m,0,2.588,front,7.253,4.196,5,.69,iron,.095);
    for(const end of both){
      m.box(end*3.754,2.651,3.972,.242,5.344,5.45,pine);
    }
  });
}

function wordmark(m){
  m.box(0,4.386,9.022,9.356,1.384,.334,band);
  for(const s of both){
    m.box(0,4.386+s*.69,9.237,9.562,.086,.211,brass);
    m.box(s*4.695,4.386,9.175,.1,1.431,.216,brass);
  }
  m.box(0,5.151,9.188,9.687,.107,.35,frost);
  m.label(0,4.386,9.247,9.131,1.304,(ctx,w,h)=>{
    ctx.fillStyle='#ffe8ba';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+Math.round(h*.62)+'px "Microsoft YaHei",sans-serif';
    ctx.fillText('北 美 时 光',w*.5,h*.364,w*.92);
    ctx.font='bold '+Math.round(h*.168)+'px Arial,sans-serif';
    ctx.fillStyle='#efc387';
    ctx.fillText('B E I M E I     /     S K I    L O D G E',w*.5,h*.815,w*.75);
  });
  for(const s of both){
    m.box(s*7.983,4.702,6.884,4.286,.906,.207,char);
    m.label(s*7.983,4.7,7.003,4.193,.836,(ctx,w,h)=>{
      ctx.fillStyle='#ffeac2';
      ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold '+Math.round(h*.526)+'px "Microsoft YaHei",sans-serif';
      ctx.fillText(s<0?'咖 啡    C A F É':'雪 具    R E N T A L',w*.5,h*.535,w*.91);
    },512);
  }
  // A copper sun with three ridges cut into it.
  m.post(0,6.523,8.867,.984,.165,brass,1,32,Math.PI*.5);
  m.post(0,6.523,8.986,.881,.103,backlit(0xb54329),1,32,Math.PI*.5);
  for(const [x,h,r] of [[.34,.491,.33],[-.33,.659,.381],[.017,.866,.382]]){
    m.triangle([x-r,6.209,9.05],[x+r,6.209,9.05],[x,6.209+h,9.05],backlit(0xffeacf));
  }
}

function lobby({base:m,trim:f,glass:g}){
  m.box(0,2.689,3.779,8.749,5.556,5.58,pine);
  m.box(0,2.671,6.6,8.622,5.492,.265,iron);
  for(let i=-2;i<=2;i++){
    const x=i*1.516;
    g.pane(m,x,2.189,6.746,1.501,4.032,1);
    f.box(x,3.114,6.842,1.5,.126,.145,brass);
  }
  for(const s of both){
    f.box(.188*s,1.367,6.896,.123,.79,.131,brass);
    f.box(3.472*s,1.164,7.04,.316,2.233,.677,char);
    f.box(3.472*s,2.355,7.04,.356,.108,.716,light(0xffe2ad));
    for(const z of [6.98,8.72]){
      m.box(4.184*s,2.258,z,.45,4.67,.477,char);
      brickwork(f,4.187*s,z+.274,.796,.01,1.612,.187,.398);
      m.box(4.184*s,.794,z,.791,1.642,.672,slate);
      f.box(4.184*s,1.63,z,.845,.147,.856,cream);
      f.box(4.184*s,1.74,z,.88,.106,.876,frost);
      m.beam([4.184*s,3.088,z],[3.145*s,4.178,z],.24,.22,ash);
    }
    lantern(f,s*4.184,2.818,9.127,.143);
    m.fixture(s*3.612,3.172,8.985,3.152);
    m.fixture(s*8.21,3.226,6.81,3.277);
    for(let i=0;i<=3;i++){
      const x=(i+1)*1.014*s;
      const peak=8.201-.614*Math.abs(x);
      f.box(x,(peak+4.813)*.5,8.627,.112,peak-4.813,.134,ash);
    }
    m.beam([0,8.288,8.679],[5.541*s,4.735,8.679],.34,.36,char);
    m.beam([0,5.04,8.718],[3.041*s,6.439,8.718],.27,.224,ash);
    f.beam([0,8.324,8.877],[5.497*s,4.866,8.877],.052,.053,amber);
  }
  m.box(0,4.967,8.667,10.312,.489,.457,char);
  m.box(0,6.591,8.643,.348,3.379,.294,char);
  m.triangle([-5.395,4.708,6.564],[5.395,4.708,6.564],[0,8.315,6.564],interior(0x953f1c));
  m.box(0,6.184,6.288,5.294,2.842,.291,char);
  pendant(f,0,5.52,7.34,8.145,.511);
  wordmark(f);
}

function footing({base:m,trim:f,glass:g}){
  const h=17.62;
  m.box(0,-h*.5,-.477,side*2,h,front+back,slate);
  m.box(0,-.168,1.095,25.726,.396,17.99,stone(0x988979));
  m.box(0,-4.416,7.935,25.571,8.336,4.194,slate);
  // Each riser returns into the bank even on the coarsest snow mesh.
  for(let j=0;j<11;j++){
    const z=10.207+j*.307;
    f.box(0,-1.254-j*.162,z,10.794,2.51,.336,slate);
    f.box(0,.007-j*.162,z+.104,10.837,.051,.167,frost);
    if(j<4)f.box(0,-.044-j*.162,z+.185,10.831,.028,.044,backlit(0xf4be71));
  }
  for(const s of both){
    railing(f,s*9.326,.028,9.954,6.642,{height:.948,panel:1.658});
    m.box(9.28*s,.078,9.929,6.983,.112,.603,frost);
  }
  // Exposed retaining face becomes three winter gardens below the hall.
  m.at(0,0,-back,Math.PI,()=>{
    for(let j=0;j<3;j++){
      const level=-3.386-j*3.624;
      m.box(0,level-.214,.243,25.686,.386,.89,cream);
      m.box(0,level+.023,.512,25.795,.102,.435,frost);
      for(let i=-3;i<=3;i++){
        const x=i*3.368;
        g.pane(m,x,level+1.626,.09,2.724,2.756,1);
      }
    }
    for(let i=0;i<=7;i++){
      const x=(i-3.5)*3.368;
      m.box(x,-5.926,.223,.475,13.839,.63,sandstone);
      m.box(x,-4.44,.529,.198,8.376,.117,char);
    }
  });
}
const sandstone=stone(0xb79b77);

export function modelHall(work){
  const {base:m,trim:f,glass:g}=work;
  footing(work);
  m.box(0,2.681,-3.11,24.406,5.443,8.957,pine);
  m.box(0,ceil-.145,-.492,25.467,.316,15.337,ash);
  for(const s of both){
    lounge(f,s);
    m.box(s*8.313,2.498,1.246,7.829,5.01,.188,pine);
    m.box(s*8.313,.24,front,7.997,.51,.286,slate);
    m.box(s*8.313,4.879,front,8.04,.645,.279,ash);
    m.box(s*8.34,4.51,front+.128,8.071,.067,.52,iron);
    m.box(s*12.106,2.67,3.926,.332,5.39,5.266,char);
    m.box(s*12.072,2.628,front,.615,5.415,.607,pine);
    m.box(s*12.072,1.014,front,.968,2.073,.892,slate);
    m.box(s*12.072,2.127,front,1.063,.152,1.038,cream);
    lantern(f,s*12.072,3.05,front+.501,.137);
    m.at(s*side,0,-.546,Math.PI*.5*s,()=>{
      m.box(0,1.981,-.058,14.397,6.955,.274,sandstone);
      for(let i=-1;i<=1;i++){
        g.pane(m,i*4.336,2.647,.167,3.842,3.712,1);
        if(s>0)for(let j=0;j<3;j++)g.pane(m,i*4.336,-1.919-j*3.467,.145,3.645,2.369);
      }
      for(const level of [0,-3.67,-7.176,-10.72]){
        m.box(0,level,.145,14.522,.226,.632,cream);
      }
    });
  }
  m.at(0,0,-back,Math.PI,()=>{
    for(let i=-3;i<=3;i++){
      g.pane(m,i*3.368,2.736,.079,2.873,3.838,1);
      m.box((i-.5)*3.368,2.72,.172,.282,5.247,.45,ash);
    }
  });
  // Long ridge across the hill, shorter cross gable facing the ski run.
  m.at(0,0,-.45,Math.PI*.5,()=>gable(m,0,0,17.269,27.577,5.77,2.485,{snow:.407,icicles:false}));
  gable(m,0,5.612,11.85,7.357,5.26,3.582,{snow:.399});
  for(const s of both)m.triangle([s*12.186,5.349,-.45+s*8.237],[s*12.186,5.349,-.45-s*8.237],[s*12.186,8.136,-.45],char);
  lobby(work);
  dressTerrace(f);
}
