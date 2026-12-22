import {ResortMesh,timber,interior,steel,backlit,light,stone,frost} from './resort-mesh.js';
import {windowBay,brickwork,pendant,lantern,railing,gable,counter,ash,char,iron,fir,brass} from './resort-details.js';

const floor=2.087,upper=5.988;
const board=steel(0x233746),steelBlue=steel(0x49637b);
const lamp=light(0xffca71);
const firSiding=[0x976344,0x845136,0xa96b42,0x81472c];
const ivory=0xe5dbc6;
const spacing=12.546;

function lodgeSign(ctx,w,h){
  ctx.scale(w/1620,h/235);
  ctx.fillStyle='#172e3b';ctx.fillRect(0,0,1620,235);
  ctx.fillStyle='#e0b363';ctx.fillRect(26,214,1568,5);
  ctx.strokeStyle='#f0bd69';ctx.lineWidth=18;ctx.lineJoin='round';ctx.lineCap='round';
  ctx.beginPath();ctx.moveTo(57,154);ctx.lineTo(130,68);ctx.lineTo(177,133);
  ctx.moveTo(130,155);ctx.lineTo(211,44);ctx.lineTo(302,155);ctx.lineTo(232,155);
  ctx.lineTo(207,125);ctx.stroke();
  ctx.fillStyle='#fff5e5';ctx.font='900 129px "Microsoft YaHei", sans-serif';
  ctx.fillText('北 大 湖',375,156);
  ctx.fillStyle='#b8975c';ctx.fillRect(915,47,4,122);
  ctx.fillStyle='#ffeecf';ctx.font='bold 73px "Microsoft YaHei",sans-serif';
  ctx.fillText('滑雪服务中心',1019,104);
  ctx.font='bold 32px Arial, sans-serif';ctx.fillStyle='#c9dce5';
  ctx.fillText('B E I D A H U    /    S K I   C E N T E R',1022,164,488);
}

function wingRoom(m,base,second){
  const panel=second?0x895030:0xb18152;
  m.box(0,base+1.746,.954,11.164,3.586,.168,interior(panel));
  m.box(0,base-.111,3.474,11.666,.28,6.582,interior(0xbc824a));
  m.box(0,base+3.61,3.546,11.546,.24,6.824,interior(0x6d4432));
  for(let i=-2;i<=2;i++){
    const x=i*1.992;
    // Individually shaded wall panels and pendant lights remain visible
    // through the glass as the camera moves parallel to the lodge.
    m.box(x,base+1.765,1.139,1.466,1.884,.121,interior(i%2?0x8b482c:0xdb9952));
    m.box(x,base+2.533,1.22,1.563,.079,.191,lamp);
    m.box(x-.893,base+1.824,1.436,.267,3.591,.611,char);
    if(second){
      m.post(x,base+.46,4.056,.102,.91,iron);
      m.post(x,base+.961,4.056,.703,.129,interior(0xefbd71),1,12);
      for(const side of [-1,1]){
        m.box(x+.74*side,base+.308,4.021,.31,.612,.489,ash);
        m.box(x+.84*side,base+.823,4.021,.104,.465,.477,char);
      }
    }else{
      m.box(x,base+.912,2.878,1.742,1.757,.362,interior(i%2?0x355257:0x754d31));
      for(let j=0;j<5;j++){
        m.box(x-.69+j*.343,base+.924,3.095,.29,1.622,.087,interior((i+j)%2?0xb57247:0x926038));
        m.box(x-.72+j*.343,base+1.36,3.15,.136,.059,.032,backlit(0xffe496));
      }
    }
    if(Math.abs(i)%2===0)pendant(m,x,base+2.639,4.715,base+3.599,.315);
  }
}

function wing(m,side){
  m.at(side*spacing,0,0,0,()=>{
    const d=6.256;
    m.box(0,-1.24,0,11.834,6.32,12.453,stone(0x67615b));
    brickwork(m,0,d,11.87,-2.435,2.346,.21,1.135);
    m.box(0,5.632,-d,11.724,7.941,.339,ash);
    m.box(0,5.794,-1.482,11.65,7.46,4.68,interior(0x693d28));
    for(const upperLevel of [false,true]){
      const base=upperLevel?upper:floor;
      wingRoom(m,base,upperLevel);
      windowBay(m,0,base+1.719,d,10.01,2.687,7,.738,iron,.095);
      m.box(0,base+.118,d,11.673,.399,.374,board);
      for(let j=0;j<3;j++)m.box(0,base+3.294+j*.233,d,11.821,.217,.339,timber(firSiding[j]));
      m.box(0,base+3.192,d+.208,11.795,.095,.348,board);
    }
    for(const x of [-5.287,5.287]){
      m.box(x,5.829,d,.679,7.735,.653,char);
      for(let j=0;j<4;j++)m.box(x-.293+j*.196,5.827,d+.34,.098,7.653,.104,ash);
      m.box(x,3.093,d+.246,.771,1.678,.613,stone(0x8a8176));
      m.box(x,3.97,d+.294,.798,.114,.695,iron);
      m.box(x,4.053,d+.294,.808,.085,.695,frost);
      lantern(m,x,4.697,d+.747,.172);
    }
    // Face the outer side wall sideways. The masonry course passes below
    // the low corner of the slope at the rear.
    m.at(side*5.823,0,0,side*Math.PI*.5,()=>{
      brickwork(m,0,0,12.649,-3.98,2.318,.201,1.319);
      m.box(0,5.988,-.021,12.759,7.688,.31,char);
      for(let i=0;i<36;i++){
        m.box(0,2.454+i*.209,.145,12.639,.198,.068,timber(firSiding[i%4]));
      }
      for(const x of [-4.23,-1.41,1.41,4.23]){
        for(const y of [3.87,7.681]){
          m.box(x,y,.256,2.123,2.149,.152,interior(0xe6a061));
          windowBay(m,x,y,.341,2.134,2.151,2,.61,iron,.082);
        }
      }
    });
    m.at(0,0,-6.462,Math.PI,()=>rear(m,false));
    // Upper balcony. The braces leave a clear view through the lower panes.
    m.box(0,5.657,d+.576,11.101,.421,1.796,char);
    m.box(0,5.909,d+.628,11.157,.132,1.831,frost);
    m.box(0,5.656,d+1.486,11.188,.336,.136,steelBlue);
    m.box(0,5.426,d+1.426,11.178,.063,.094,backlit(0xffc575));
    railing(m,0,5.942,d+1.402,10.917,{panel:1.318,height:.936});
    for(const end of [-1,1]){
      m.at(end*5.406,0,d+.864,Math.PI*.5,()=>railing(m,0,5.942,0,1.191,{height:.936}));
      m.box(end*4.852,5.678,d+1.067,.358,7.901,.391,ash);
      m.beam([end*3.238,2.11,d+1.052],[end*4.83,5.638,d+1.052],.307,.322,fir);
      m.beam([end*4.816,5.696,d+1.03],[end*2.812,9.619,d+1.03],.28,.31,ash);
      m.box(end*4.852,2.284,d+1.036,.508,.864,.508,iron);
      m.box(end*4.852,.289,d+1.059,.752,3.879,.751,stone(0x716b63));
    }
    const eave=9.772,rise=2.327;
    for(const end of [-1,1]){
      const z=end*d;
      const a=[-6.195,eave-.316,z],b=[6.195,eave-.316,z],c=[0,eave+rise-.322,z];
      if(end===-1)m.triangle(b,a,c,char);
      else {
        m.triangle(a,b,c,ash);
        for(let j=-17;j<=17;j++){
          const x=j*.323,h=2.271-Math.abs(x)*.374;
          m.box(x,9.409+h*.5,z+.088,.301,h,.187,timber(firSiding[Math.abs(j)%4]));
        }
      }
    }
    m.box(0,9.562,d+.909,11.857,.4,.403,char);
    for(const end of [-1,1]){
      m.beam([0,11.717,d+.919],[end*5.964,9.567,d+.919],.307,.316,ash);
      m.beam([0,9.629,d+.919],[end*2.665,10.711,d+.919],.184,.189,iron);
    }
    m.box(0,10.67,d+.933,.227,2.107,.225,iron);
    gable(m,0,.287,12.632,15.209,eave,rise,{snow:.453});
    m.fixture(0,4.623,d+1.6,2.856);
    m.fixture(0,8.969,d,2.106);
    // Uneven piles of snow accumulated against the foundation.
    for(let j=0;j<22;j++){
      const x=-5.655+j*.539;
      m.ball(x,.394+(x+side*spacing)*.065,7.356,m.random(.648,1.137),m.random(.29,.674),m.random(.647,1.31));
    }
  });
}

// Service elevation and exposed downhill basement. Lower windows sit
// above the snow line even on the uphill side of the building.
function rear(m,centre){
  const width=centre?13.648:11.949;
  const w=width*.5;
  brickwork(m,0,0,width,-4.197,2.116,.181,1.046);
  m.box(0,5.711,-.191,width,7.851,.417,char);
  for(let i=0;i<26;i++)m.box(0,2.191+i*.289,.062,width,.282,.17,timber(firSiding[(i*7)%4]));
  for(const s of [-1,1]) {
    m.box(s*(w-.151),5.684,.12,.318,8.216,.31,iron);
    m.box(s*(w-.151),5.691,.29,.204,8.247,.088,ash);
  }
  m.box(0,5.92,.127,width,.336,.413,char);
  m.box(0,6.134,.184,width,.138,.424,frost);
  m.box(0,2.105,.184,width,.093,.417,frost);
  for(const i of [-1,0,1]){
    const x=i*width*.307;
    for(const y of [3.967,7.842]){
      m.box(x,y,.204,2.678,2.033,.147,interior(i===0?0x725339:0xde975c));
      windowBay(m,x,y,.315,2.681,2.052,3,.621,iron,.084);
      m.box(x,y-.969,.555,2.86,.075,.22,frost);
      m.box(x,y+.998,.458,2.921,.168,.442,iron);
      m.box(x,y+1.116,.476,2.976,.132,.479,frost);
    }
    if(!centre||i!==0){
      m.box(x,.459,.183,2.067,1.223,.141,steelBlue);
      for(let j=0;j<8;j++)m.box(x,.019+j*.128,.277,1.932,.063,.104,iron,.38);
    }
  }
  if(centre){
    m.box(0,-.749,.123,5.947,3.983,.209,board);
    for(let i=0;i<12;i++)m.box(0,-2.531+i*.312,.247,5.654,.288,.066,steelBlue);
    m.box(0,1.568,.604,6.562,.249,2.028,char);
    m.box(0,1.759,.604,6.655,.21,2.083,frost);
    for(const s of [-1,1])lantern(m,s*3.494,.811,.534,.166);
  }
}

function atrium(m){
  const z=8.118;
  m.at(0,0,-8.139,Math.PI,()=>rear(m,true));
  m.box(0,-1.123,0,13.682,6.339,16.308,stone(0x625748));
  brickwork(m,0,z,13.75,-.993,2.135,.239,1.097);
  m.box(0,6.823,-4.399,13.48,9.673,6.26,interior(0x9e6839));
  m.box(0,floor-.054,3.601,13.333,.113,9.315,interior(0xa98763));
  m.box(0,10.299,3.392,13.273,.256,9.851,interior(0x69462e));
  for(const side of [-1,1]){
    m.box(side*6.59,6.397,0,.429,8.767,16.227,ash);
    m.box(side*6.696,6.007,7.329,.653,7.82,2.107,char);
    m.box(side*6.358,6.184,z+.25,.463,8.267,.596,iron);
    m.box(side*6.328,6.226,z+.526,.228,8.264,.143,fir);
    for(const x of [1.472,4.753]){
      m.box(x*side,6.163,.546,.335,8.376,.341,interior(0x7b553e));
      m.box(x*side,6.152,.781,.081,8.336,.086,light(0xffcd7c));
    }
    counter(m,side*3.212,floor,1.972,4.037);
    m.box(side*4.883,upper-.201,2.408,3.394,.407,7.224,ash);
    railing(m,side*4.895,upper,5.919,3.201,{dusted:false});
    for(let j=0;j<3;j++)pendant(m,side*4.957,8.517,1.732+j*1.756,10.234,.252);
    // Short outboard panes beside the revolving doors.
    windowBay(m,side*4.772,3.868,z,2.827,3.386,2,.781,iron,.116);
    const top=10.372;
    m.beam([side*6.276,5.568,z+.468],[side*4.321,top,z+.468],.281,.238,ash);
    m.fixture(side*5.738,4.394,z+.821,1.609);
  }
  for(let j=0;j<21;j++){
    const y=floor+(j+1)*(upper-floor)/21;
    const x=3.951+j*.096;
    m.box(x,y,4.612-j*.215,1.579,.169,.316,interior(0x955830));
  }
  // Pendant chandelier with two suspended rings and staggered glass drops.
  for(const level of [0,1]){
    const radius=level?1.347:2.374;
    const y=level?7.532:8.955;
    const at=(i,H)=>[Math.cos(i*Math.PI/12)*radius,H,4.43+Math.sin(i*Math.PI/12)*radius];
    for(let j=0;j<24;j++){
      const p=at(j,y),q=at(j+1,y);
      m.beam(p,q,.102,.081,brass);
      m.beam(at(j,y-.061),at(j+1,y-.061),.068,.056,lamp);
      if(j%6===0)m.beam(p,at(j,10.301),.027,.027,iron);
      if(j%3===0){
        const l=m.random(.246,.65);
        m.post(p[0],p[1]-.09-l*.5,p[2],.051,l,lamp,1,7);
        m.glow(p[0],y-.19,p[2]+.078,.893,.704);
      }
    }
  }
  windowBay(m,0,8.056,z,12.612,4.458,9,.472,iron,.113);
  const bay=2.173;
  for(const k of [-1,0,1]){
    const x=k*bay;
    m.box(x,5.191,z,bay,.815,.238,interior(0x8c683e));
    for(const side of [-1,1]){
      const a=x+side*bay*.245;
      m.pane(a,3.448,z+.033,1.041,2.645);
      m.box(a,2.271,z+.093,1.061,.24,.109,iron);
      m.box(a,4.756,z+.114,1.083,.109,.118,iron);
      m.box(a,3.267,z+.125,1.062,.112,.083,backlit(0xf5dec0));
      m.box(x+side*.041,3.449,z+.156,.062,2.578,.148,iron);
      m.box(x+side*.189,3.331,z+.286,.036,.621,.061,brass);
    }
    m.box(x+1.075,3.45,z+.046,.163,2.739,.343,board);
    m.box(x,4.904,z+.288,2,.035,.129,light(0xffd787));
  }
  const rise=3.843, eave=10.224;
  for(const end of [-1,1]){
    const f=end*8.09;
    const a=[-7.11,9.956,f],b=[7.11,9.956,f],c=[0,13.806,f];
    if(end<0)m.triangle(b,a,c,char);
    else m.triangle(a,b,c,interior(0xcd8e49));
  }
  for(let j=-12;j<=12;j++){
    const x=j*.522, h=3.601-Math.abs(x)*.537;
    m.box(x,10.142+h*.5,z+.053,.166,h,.197,ash);
  }
  m.box(0,10.138,z+.602,13.326,.335,.391,char);
  m.box(0,10.042,z+.811,13.331,.073,.058,backlit(0xffc770));
  for(const s of [-1,1]){
    m.beam([s*6.682,10.179,z+.618],[0,13.692,z+.618],.392,.341,ash);
    m.beam([s*4.478,10.164,z+.618],[0,12.805,z+.618],.207,.253,char);
    m.beam([s*6.452,10.267,z+.876],[0,13.777,z+.876],.083,.067,backlit(0xffd389));
    m.beam([s*6.39,9.217,z+.68],[s*4.878,10.201,z+.68],.253,.251,fir);
  }
  m.box(0,11.889,z+.619,.32,3.542,.366,iron);
  gable(m,0,.471,14.933,18.224,eave,rise,{snow:.48});
}

function porch(m){
  // Snow-capped cantilever canopy with a protected drop-off and a wide,
  // unobstructed centre for the approach from Qingyun Avenue.
  m.box(0,5.538,10.084,13.331,.493,4.345,board);
  m.box(0,5.856,10.132,13.554,.249,4.396,frost);
  m.box(0,5.281,10.171,13.099,.135,4.184,fir);
  for(let j=-4;j<=4;j++){
    m.box(j*1.463,5.117,10.087,.187,.241,4.307,ash);
    m.box(j*1.463,4.987,10.561,.083,.04,2.815,lamp);
  }
  for(const side of [-1,1]){
    const x=side*5.633;
    m.box(x,3.303,11.375,.461,3.639,.459,char);
    m.box(x,2.347,11.374,.687,1.421,.694,steelBlue);
    m.box(x,3.088,11.377,.748,.122,.744,brass);
    m.beam([x,3.709,11.361],[x-side*1.399,5.218,11.361],.326,.31,ash);
    m.beam([x,3.709,11.361],[x,5.218,9.511],.326,.311,ash);
    lantern(m,x,4.099,11.724,.155);
    m.fixture(x,4.153,11.779,1.897);
  }
  m.box(0,5.873,12.293,11.626,1.775,.341,brass);
  m.box(0,6.789,12.276,11.677,.136,.459,frost);
  m.label(0,5.872,12.47,11.531,1.678,lodgeSign,1620);
  m.fixture(0,6.511,11.94,2.648);
  m.box(0,1.514,10.196,13.978,1.107,4.382,stone(0x89857e));
  m.box(0,2.08,10.237,14.171,.085,4.516,frost);
  for(let j=0;j<11;j++){
    const z=12.431+j*.445,y=2.065-j*.176;
    m.box(0,y-.155,z,14.263,.296,.535,stone(0x747675));
    m.box(0,y+.037,z,14.314,.092,.534,frost);
    for(const x of [-5.492,-2.401,2.401,5.492])m.box(x,y-.052,z+.276,.354,.051,.021,lamp);
    if(j===2||j===5)for(const side of [-1,1])m.glow(side*2.402,y-.051,z+.329,1.259,.651);
  }
  for(const x of [-6.948,-3.576,3.576,6.948]){
    // The right-hand rail reaches the uphill snow earlier than the left.
    const n=Math.round(7.436-x*.201);
    for(let i=0;i<=n;i+=2)m.post(x,2.594-i*.176,12.316+i*.445,.043,1.018,iron,1,8);
    m.beam([x,3.094,12.299],[x,3.094-n*.176,12.299+n*.445],.086,.086,ash);
    m.beam([x,3.141,12.299],[x,3.141-n*.176,12.299+n*.445],.073,.062,frost);
  }
}

function forecourt(m){
  for(const side of [-1,1]){
    for(let i=0;i<3;i++){
      const x=side*(8.392+i*3.001),z=11.211+i*.818;
      const y=.632+x*.065;
      m.post(x,y+.383,z,.114,1.474,board,1,8);
      m.post(x,y+1.078,z,.121,.283,lamp,1,8);
      m.post(x,y+1.256,z,.131,.112,iron,1,8);
      m.ball(x,y+1.325,z,.14,.066,.134);
      m.glow(x,y+1.139,z+.12,1.943,.951);
    }
  }
}

export function buildOlympicLodge(uniforms){
  const m=new ResortMesh('Olympic Ski Center',uniforms,1808);
  wing(m,-1);
  wing(m,1);
  atrium(m);
  porch(m);
  forecourt(m);
  return m.build();
}

export const lobbyLights=[
  {x:0,z:12.889,rx:8.842,rz:10.352,power:1.65,mullions:6,spread:.31},
  ...[-1,1].flatMap(s=>[
    {x:s*spacing,z:7.683,rx:7.414,rz:10.933,power:1.162,mullions:7,spread:.18},
    {x:s*5.681,z:11.329,rx:3.669,rz:5.756,power:.878},
    ...[0,1,2].map(i=>({x:s*(8.392+i*3.001),z:11.211+i*.818,rx:2.789,rz:2.899,power:.549})),
  ]),
];

export const lobbyCover=[
  [0,0,37.156,14.641,2.467,.891],
  [0,1.879,14.224,19.501,1.812,.845],
  ...[-1,1].map(s=>[s*5.634,11.379,.51,.51,1.607,.694]),
];
