import {ResortMesh,timber,interior,steel,backlit,light,stone,frost} from './resort-mesh.js';
import {windowBay,brickwork,pendant,lantern,railing,gable,counter,ash,char,iron,fir,brass} from './resort-details.js';

function cabinSign(ctx,w,h){
  ctx.scale(w/1280,h/278);
  ctx.fillStyle='#193230';ctx.fillRect(0,0,1280,278);
  ctx.lineWidth=4;ctx.strokeStyle='#d9b776';ctx.strokeRect(11,11,1258,256);
  ctx.save();
  ctx.translate(163,145);
  ctx.lineWidth=9;ctx.lineJoin='round';ctx.lineCap='round';
  ctx.beginPath();ctx.arc(0,0,94,0,2*Math.PI);ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-53,3);ctx.lineTo(36,3);ctx.quadraticCurveTo(35,57,-9,53);
  ctx.quadraticCurveTo(-50,53,-53,3);ctx.stroke();
  ctx.beginPath();ctx.moveTo(41,11);ctx.bezierCurveTo(76,6,69,37,35,38);ctx.stroke();
  ctx.beginPath();ctx.moveTo(-62,-18);ctx.lineTo(-24,-57);ctx.lineTo(-6,-42);
  ctx.lineTo(13,-66);ctx.lineTo(52,-19);ctx.stroke();
  ctx.restore();
  ctx.fillStyle='#ffe8ba';
  ctx.font='900 125px "Microsoft YaHei", sans-serif';ctx.textAlign='center';
  ctx.fillText('顶 门 咖 啡',627,161);
  ctx.font='bold 39px Arial, sans-serif';
  ctx.fillStyle='#efd3a2';ctx.fillText('S U M M I T    C O F F E E',625,228);
  ctx.fillStyle='#c7a061';ctx.fillRect(975,57,3,167);
  ctx.font='bold 66px Arial';ctx.fillStyle='#ffdf9f';ctx.fillText('1200',1114,139);
  ctx.font='bold 29px Arial';ctx.fillText('M E T R E S',1116,196);
}

function rack(m){
  for(const x of [-1.41,1.41]){
    m.box(x,.61,0,.136,1.22,.154,ash);
    m.box(x,.069,0,.21,.138,.68,char);
  }
  for(const h of [.201,1.02])m.box(0,h,0,2.93,.144,.144,iron);
  m.box(0,1.27,0,3.09,.091,.189,frost);
  const colours=[0xec502a,0xf1b431,0xf2d489,0x48657c,0x23788a,0x95cab7,0xaa2829,0xe57643];
  for(let j=0;j<8;j++){
    const w=j<3 ? .229:.113;
    const h=j<3?1.43+j*.055:1.69+.07*Math.sin(j);
    const a=-1.11+j*.321;
    m.at(a,0,.235,0,()=>{
      m.box(0,h*.5,0,w,h,.038,colours[j]);
      m.box(0,h-.178,.021,w*.87,.139,.014,0x132d39);
      m.box(0,h-.314,.021,w*.94,.084,.014,0xf4edda);
      for(const f of [h*.32,h*.66]){
        m.box(0,f,.056,w*.84,.104,.121,iron);
        m.box(0,f+.044,.119,w*.84,.046,.071,steel(0xa5b9cc));
      }
      m.ball(0,h,.019,w*.506,.116,.048,colours[j]);
    },m.random(-.11,.11),-.13);
  }
}

function bench(m){
  for(const x of [-.713,.713]) {
    m.box(x,.226,0,.088,.445,.397,iron);
    m.box(x,.643,-.197,.065,.711,.083,iron,-.18);
  }
  for(let j=0;j<4;j++)m.box(0,.485,-.181+j*.121,1.92,.062,.109,fir);
  for(let j=0;j<3;j++)m.box(0,.706+j*.14,-.168-j*.031,1.92,.127,.05,ash,-.18);
  m.box(0,1.074,-.243,1.95,.058,.099,frost);
}

function cafeInterior(m,floor){
  m.box(0,2.71,-3.61,12.44,4.22,.27,interior(0xc58447));
  m.box(0,2.632,-.497,6.63,3.15,.142,interior(0xab6b40));
  m.box(0,4.142,.28,12.41,.185,7.53,interior(0x7b482b));
  m.box(0,1.123,.18,12.52,.083,7.17,interior(0x7d512e));
  for(let i=-3;i<=3;i++)m.box(i*1.74,4.018,0,.185,.201,7.79,char);
  for(const x of [-2.02,0,2.02]){
    m.box(x,3.134,-.4,1.774,.832,.122,interior(0x192623));
    for(let j=0;j<6;j++)m.box(x+m.random(-.15,.09),3.42-j*.1,-.325,m.random(.61,1.46),.024,.02,backlit(0xe4ce9a));
    pendant(m,x,3.09,1.362,4,.222);
  }
  counter(m,-.687,floor,.28,5.12);
  m.box(-1.34,2.498,.21,.833,.59,.473,interior(0x373c42));
  m.box(-1.34,2.597,.453,.695,.073,.02,light(0xf5a044));
  for(const side of [-1,1]){
    for(let i=0;i<4;i++){
      m.box(side*4.414,1.82+i*.606,-2.14,2.203,.089,.69,interior(0x612f1a));
      for(let j=0;j<7;j++){
        m.post(side*4.414+(j-3)*.279,1.996+i*.606,-2,.081,m.random(.17,.339),
          interior([0x893c24,0xf6cf87,0x3f674f,0xe4a35f][(j+i)%4]),.72,7);
      }
    }
    for(let k=0;k<2;k++){
      const x=side*(2.41+k*2.23),z=2.498;
      m.post(x,1.465,z,.072,.681,iron);
      m.post(x,1.862,z,.604,.077,interior(0xd89954),1,16);
      for(const dir of [-1,1]){
        m.box(x+dir*.686,1.433,z,.354,.541,.372,char);
        m.box(x+dir*.86,1.849,z,.084,.583,.429,ash);
      }
      m.post(x+.091,1.99,z,.08,.155,interior(0xffe3b1));
      pendant(m,x,3.225,z,4.07,.291);
    }
    pendant(m,side*4.618,3.324,-.224,4.07,.32);
  }
}

function deck(m,floor){
  brickwork(m,0,3.772,12.9,-1.57,1.043,.243,.782);
  m.box(0,.898,3.984,13.15,.29,5.319,char);
  for(let i=0;i<16;i++)m.box(0,floor-.056,3.674+i*.188,13.21,.112,.18,timber([0xa56841,0xbb7f49,0xab6f45][i%3]));
  m.box(0,.883,6.653,13.32,.303,.23,ash);
  m.box(0,.744,6.661,13.367,.104,.28,iron);
  for(const side of [-1,1]){
    brickwork(m,side*4.333,6.203,4.41,-1.248,.786,.237,.552);
    m.at(side*6.344,0,4.978,side*Math.PI*.5,()=>brickwork(m,0,0,2.472,-1.31,.751,.204,.602));
    railing(m,side*4.351,floor,6.569,4.442,{panel:1.17});
    m.at(side*6.536,0,5.128,Math.PI/2,()=>railing(m,0,floor,0,2.831,{panel:1.12}));
    for(const x of [2.137,4.31,6.419]){
      m.box(side*x,.073,6.353,.337,2.14,.341,char);
      m.beam([side*x,.051,6.36],[side*(x-.77),.79,6.36],.127,.15,ash);
      m.box(side*x,.096,6.386,.418,.152,.429,iron);
    }
    for(const z of [3.72,5.764]){
      m.box(side*6.116,2.572,z,.291,3.372,.339,char);
      m.beam([side*6.119,3.128,z],[side*5.088,4.11,z],.153,.14,ash);
      m.beam([side*6.112,3.151,z],[side*6.112,4.167,z-1.041],.149,.158,ash);
      m.box(side*6.116,1.447,z,.318,.195,.387,iron);
    }
    lantern(m,side*6.134,3.228,6.026,.124);
    m.box(side*4.335,1.128,6.198,4.392,.059,.207,frost);
    m.beam([side*2.144,2.107,6.602],[side*2.144,.664,9.285],.128,.128,ash);
    m.box(side*2.142,-.2,9.123,.19,1.823,.168,iron);
    m.ball(side*2.144,.782,9.104,.155,.087,.157);
    for(let k=0;k<14;k++){
      const x=side*(2.536+.302*k);
      m.ball(x,.096*x-.32+m.random(-.11,.038),m.random(6.52,7.249),m.random(.56,1.019),m.random(.369,.659),m.random(.461,.991));
    }
    for(let k=0;k<9;k++)m.ball(side*6.493,side*.644-.272,.784*k,m.random(.57,.89),.362,m.random(.628,1.16));
  }
  for(let i=0;i<9;i++){
    const top=floor-.166*i,z=6.728+.317*i;
    m.box(0,top-.164,z,4.215,.27,.326,ash);
    m.box(0,top-.03,z+.097,4.313,.074,.282,iron);
    m.box(0,top+.018,z+.035,4.246,.061,.268,frost);
    if(i%2===0)for(const side of [-1,1])m.box(side*1.864,top-.106,z+.17,.198,.053,.025,light(0xffbd62));
  }
  m.at(-4.192,floor,5.219,0,()=>rack(m));
  m.at(3.789,floor,5.17,.1,()=>bench(m));
}

export function buildSummitCafe(uniforms){
  const m=new ResortMesh('Summit Coffee',uniforms);
  const floor=1.144;
  m.box(0,-.282,0,12.21,2.791,7.388,stone(0x655d54));
  deck(m,floor);
  cafeInterior(m,floor);
  for(const side of [-1,1]){
    const x=3.624*side;
    windowBay(m,x,2.731,3.751,4.73,2.384,4,.73,char,.086);
    for(let j=0;j<3;j++)m.box(x,1.179+.152*j,3.748,4.853,.145,.274,j===1?ash:char);
    for(const x0 of [1.17,6.12]){
      m.box(x0*side,2.663,3.842,.235,3.074,.274,ash);
      m.box(x0*side,1.367,3.842,.269,.466,.299,iron);
    }
    m.box(.568*side,1.483,3.808,1.111,.684,.172,char);
    m.box(.568*side,3.799,3.808,1.111,.556,.172,char);
    for(const r of [.061,1.056])m.box(r*side,2.592,3.839,.127,2.951,.163,char);
    m.pane(.563*side,2.681,3.9,.877,1.661);
    m.fixture(side*1.37,2.904,4.29,1.361);
    m.fixture(side*6.13,3.115,6.03,1.849);
    for(const hh of [1.756,2.611,3.284])m.box(.563*side,hh,3.939,1.034,.067,.078,char);
    m.box(.165*side,2.265,4.024,.048,.521,.096,brass);
    m.box(1.371*side,2.873,4.026,.086,.285,.242,iron);
    lantern(m,1.371*side,2.904,4.124);
    m.at(side*6.15,0,0,Math.PI*.5*side,()=>{
      brickwork(m,0,0,7.55,-1.4,1.288);
      for(let i=0;i<16;i++){
        const y=1.328+i*.179;
        const length=(y<1.98||y>3.81)?7.49:1.291;
        if(length>6)m.box(0,y,0,length,.174,.262,i%3?ash:fir);
        else for(const end of [-1,1])m.box(end*3.111,y,0,length,.174,.253,i%3?ash:fir);
      }
      windowBay(m,0,2.858,.042,5.048,1.879,4,.706,iron,.094);
      // Leave the side glazing open to the tables and bar.
      m.box(0,3.907,-.174,5.088,.097,.084,interior(0xe79850));
      for(const x of [-2.311,0,2.311])m.box(x,2.644,.192,.173,3.214,.18,char);
    });
  }
  m.box(0,2.829,-3.732,12.361,3.157,.209,ash);
  m.box(0,4.087,3.91,12.55,.276,.38,char);
  for(const end of [-1,1]){
    const z=end*3.778;
    const a=[-6.58,4.142,z],b=[6.58,4.142,z],c=[0,7.288,z];
    if(end<0)m.triangle(b,a,c,char);
    else {
      m.triangle(a,b,c,timber(0x714021));
      for(let j=-22;j<=22;j++){
        const x=j*.277,h=3.073-Math.abs(x)*.48;
        if(h>.01)m.box(x,4.161+h*.5,z+.064,.263,h,.113,timber([0x9e6035,0x8a4e31,0xb0743c][Math.abs(j)%3]));
      }
      // Inset louvres allow warm air to leave beneath the ridge.
      for(let row=0;row<5;row++){
        const wide=2.06-row*.367;
        m.box(0,5.796+row*.151,z+.129,wide,.106,.122,char);
        m.box(0,5.799+row*.151,z+.217,wide,.071,.118,timber(0xad6b3e),.21);
      }
    }
  }
  m.fixture(0,4.887,5.959,1.49);
  m.fixture(0,1.313,7.569,1.772);
  // Bargeboards, ties and the exposed king-post truss shelter the deck.
  m.box(0,4.252,5.785,12.52,.339,.357,char);
  m.box(0,4.404,5.785,12.94,.088,.391,ash);
  for(const dir of [-1,1]){
    m.beam([6.225*dir,4.314,5.79],[0,7.148,5.79],.238,.268,ash);
    m.beam([4.683*dir,4.287,5.79],[1.674*dir,6.365,5.79],.137,.158,fir);
    m.box(3.394*dir,4.963,5.797,.179,1.46,.201,char);
    m.box(3.394*dir,4.259,5.981,.22,.312,.069,iron);
    for(const j of [-1,1])m.post(3.394*dir,4.259+j*.086,6.029,.036,.05,brass,1,6,Math.PI/2);
    for(let j=1;j<14;j++){
      const v=j/14;
      const y=7.28-2.99*v;
      m.ball(dir*7.12*v,y,6.423,.044,.061,.044,light(0xffc362));
      m.glow(dir*7.12*v,y,6.476,.599,.758);
    }
    m.beam([dir*7.12,4.29,6.423],[0,7.28,6.423],.025,.023,iron);
    m.box(1.876*dir,4.817,5.797,.094,1.24,.149,iron);
    pendant(m,dir*4.29,3.744,5.091,4.794,.214);
  }
  m.box(0,5.737,5.743,.211,2.639,.224,char);
  m.box(0,4.92,6,4.882,1.146,.225,brass);
  m.label(0,4.918,6.118,4.782,1.04,cabinSign,1280);
  for(const x of [-1.732,0,1.732]){
    m.box(x,5.56,6.161,.238,.074,.279,iron);
    m.box(x,5.503,6.221,.189,.043,.146,light(0xffde8b));
    m.glow(x,5.497,6.304,.901,.51);
  }
  gable(m,0,.734,14.66,10.999,4.522,3.114,{snow:.415});
  // Masonry flue opening is the emitter for the wind-borne smoke.
  const X=3.789,Z=-1.618;
  m.box(X,7.298,Z,.852,2.831,.868,stone(0x745344));
  for(let j=0;j<8;j++){
    m.box(X,6.744+j*.24,Z,.866,.216,.878,stone([0x975d44,0x8a5741,0x755448][j%3]));
  }
  m.box(X,8.591,Z,1.027,.179,1.052,iron);
  m.box(X,8.714,Z,1.009,.094,1.037,frost);
  m.post(X,8.953,Z,.271,.521,iron);
  m.post(X,9.244,Z,.442,.171,iron,.346,12);
  m.group.userData.chimney=[X,9.18,Z];
  return m.build();
}

export const cafeLights=[
  {x:-3.77,z:5.135,rx:4.778,rz:8.56,spread:.37,mullions:7,power:1.48},
  {x:3.77,z:5.135,rx:4.778,rz:8.56,spread:.37,mullions:7,power:1.48},
  {x:0,z:8.319,rx:3.365,rz:6.813,power:1.226},
  ...[-1,1].map(s=>({x:s*6.485,z:2.321,rx:4.028,rz:6.563,power:.67})),
];

export const cafeCover=[
  [0,1,12.8,10.96,1.88,.905],
  [0,7.36,4.08,2.51,.95,.548],
  [-6.412,6.378,.429,.447,.73,.63],
  [6.412,6.378,.429,.447,.73,.63],
];
