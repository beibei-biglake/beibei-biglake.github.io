import * as T from '../vendor/three.module.min.js';
import {mergeGeometries} from '../vendor/BufferGeometryUtils.js';
import {ResortMesh,steel,light,stone,timber,backlit,frost} from './resort-mesh.js';
import {dockPoint} from './lift-docks.js';

const dark=steel(0x17293b),black=steel(0x0b1928),blue=steel(0x405569);
const silver=steel(0xabbcca),cedar=timber(0xa85c37),sill=stone(0x626f7c);
const gold=light(0xffdd98),go=light(0x6dffd6),stop=light(0xff3a30);
const paint=0xd82332,tip=0xff9826;
const half=Math.PI/2;

function legend(d,gate){
  return (ctx,w,h)=>{
    const accent=d.chair?'#e42537':'#006eae';
    ctx.scale(w/1040,h/196);
    ctx.fillStyle='#101e2e';ctx.fillRect(0,0,1040,196);
    ctx.fillStyle=accent;ctx.fillRect(8,8,183,180);
    ctx.textAlign='center';ctx.textBaseline='alphabetic';
    ctx.fillStyle='#fffdf1';ctx.font='900 163px Arial';
    ctx.fillText(d.code,99,156);
    const label=gate?'乘车入口':(d.chair?'南楼山':'岗梁')+' '+(d.upper?'上站':'下站');
    ctx.font='900 96px "Microsoft YaHei",sans-serif';ctx.fillText(label,488,110,534);
    ctx.fillStyle='#bbd3df';ctx.font='bold 31px Arial,sans-serif';
    ctx.fillText(gate?'L I F T   E N T R A N C E':d.chair?'N A N L O U   P E A K':'G A N G L I A N G',488,165,512);
    ctx.fillStyle='#395264';ctx.fillRect(784,24,3,149);
    ctx.strokeStyle=ctx.fillStyle=gate?'#64ffcb':'#f3fbff';
    ctx.lineWidth=13;ctx.lineJoin='round';ctx.lineCap='round';
    if(gate){
      for(const x of [860,951]){
        ctx.beginPath();ctx.moveTo(x-34,78);ctx.lineTo(x,112);ctx.lineTo(x+34,78);ctx.stroke();
      }
    }else{
      // Lift symbols remain distinguishable even when the writing is small.
      ctx.beginPath();ctx.moveTo(848,54);ctx.lineTo(956,23);ctx.moveTo(904,38);ctx.lineTo(904,68);ctx.stroke();
      if(d.chair){
        ctx.beginPath();ctx.moveTo(850,80);ctx.lineTo(850,108);ctx.lineTo(958,108);ctx.lineTo(958,80);
        ctx.moveTo(904,61);ctx.lineTo(850,80);ctx.moveTo(904,61);ctx.lineTo(958,80);ctx.stroke();
        for(const x of [879,904,929])ctx.fillRect(x-6,84,12,18);
      }else{
        ctx.beginPath();ctx.roundRect(848,63,112,47,14);ctx.stroke();ctx.fillRect(899,63,10,48);
      }
      ctx.font='bold 38px "Microsoft YaHei",sans-serif';ctx.fillText(d.vehicle,906,166,204);
    }
  };
}

// Four faces use the same artwork, texture and draw call.
function stationSigns(m,d){
  const sign=m.label(0,0,0,7.864,1.479,legend(d,false));
  if(!sign)return;
  const faces=[];
  for(const [x,z,yaw] of [[-6.358,-.938,-half],[6.358,-.938,half],[0,-6.993,Math.PI],[0,5.102,0]]){
    faces.push(sign.geometry.clone().rotateY(yaw).translate(x,6.241,z));
  }
  sign.geometry.dispose();
  sign.geometry=mergeGeometries(faces);
  for(const plane of faces)plane.dispose();
}

// Laminated shells with radiused corners. The drive and turning wheel
// below are the working parts of the rope, not a second static replica.
function housing(m,d){
  function layer(w,beg,end,y,h,r,paint,bevel){
    const a=w*.5,back=-beg,front=-end;
    const s=new T.Shape();
    s.moveTo(-a+r,front);s.lineTo(a-r,front);
    s.quadraticCurveTo(a,front,a,front+r);s.lineTo(a,back-r);
    s.quadraticCurveTo(a,back,a-r,back);s.lineTo(-a+r,back);
    s.quadraticCurveTo(-a,back,-a,back-r);s.lineTo(-a,front+r);
    s.quadraticCurveTo(-a,front,-a+r,front);
    const g=new T.ExtrudeGeometry(s,{depth:h,bevelSegments:2,bevelThickness:bevel,bevelSize:bevel,curveSegments:7});
    g.rotateX(-half);g.translate(0,y,0);
    m.shape(g,paint);
  }
  const trim=d.chair?paint:0x0876ae;
  layer(11.89,-6.58,4.72,4.995,.196,1.901,black,.071);
  layer(12.16,-6.69,4.79,5.281,.119,2.013,silver,.057);
  layer(12.33,-6.81,4.92,5.49,1.547,2.176,trim,.107);
  layer(12.47,-6.88,5.01,7.148,.165,2.217,dark,.063);
  layer(12.67,-6.955,5.176,7.411,.201,2.276,frost,.126);
  layer(11.37,-6.431,4.712,7.702,.069,2.431,frost,.095);
  m.box(0,5.852,-.135,.73,2.66,.736,dark);
  stationSigns(m,d);
  for(const x of [-2.21,2.21]){
    m.box(x,7.861,1.081,1.824,.296,1.262,blue);
    m.box(x,8.039,1.081,1.982,.155,1.426,frost);
    for(let j=0;j<11;j++)m.box(x-.74+j*.148,7.88,1.718,.071,.206,.08,black);
  }
  for(const s of [-1,1]){
    m.at(6.296*s,6.241,-.938,s*half,()=>{
      m.box(0,0,0,8.001,1.534,.108,black);
      for(const s of [-1,1]){
        m.box(4.073*s,.005,-.026,.113,1.364,.087,silver);
        m.box(3.999*s,0,.046,.035,1.43,.019,backlit(0xdfedf5));
      }
    });
    for(let k=0;k<5;k++){
      const z=-3.957+k*1.802;
      m.box(s*5.714,4.944,z,.139,.069,1.342,gold);
    }
    // The observation camera tracks outboard on the uphill strand.
    // Cantilever this half of the canopy from the centre drive support.
    if(s===(d.upper?-1:1))for(const k of [-1,1]){
      const z=k<0?-4.714:3.026;
      m.post(6.082*s,2.432,z,.184,5.128,dark,1,12);
      m.post(6.082*s,.718,z,.247,1.552,trim,1,12);
      m.post(6.082*s,1.46,z,.252,.109,tip,1,12);
      m.box(6.082*s,4.853,z,.698,.287,.728,blue);
      m.beam([6.082*s,3.617,z],[6.082*s,4.978,z-1.246*k],.144,.185,silver);
    }
    for(const z of [-5.676,4.108]){
      m.box(2.944*s,4.948,z,1.481,.082,.163,gold);
      m.glow(2.944*s,4.862,z,1.429,.95);
    }
    // The guide rail, rollers and service lights continue out to the lip.
    for(const z of [1.624,2.32,3.019,3.717,4.415]){
      m.post(3.89*s,4.46,z,.181,.145,black,1,12,0,half);
      m.post(4.012*s,4.46,z,.08,.231,silver,1,10,0,half);
    }
    m.box(3.98*s,4.762,2.824,.173,.086,3.864,blue);
    m.box(3.658*s,4.978,4.739,2.329,.207,.235,dark);
    m.box(3.658*s,4.967,4.863,1.242,.102,.028,s>0?stop:go);
  }
  for(const s of [-1,1]){
    m.at(0,6.242,s<0?-6.946:5.055,s<0?Math.PI:0,()=>{
      m.box(0,0,0,7.979,1.519,.073,black);
      for(const s of [-1,1])m.box(3.998*s,0,.047,.036,1.433,.02,silver);
    });
  }
  for(const x of [-3.55,3.55]){
    m.box(x,.023,.147,4.255,.046,6.757,dark);
    m.box(x,.051,.163,4.02,.018,6.617,blue);
    for(let j=0;j<26;j++)m.box(x,.063,j*.257-3.072,4.011,.011,.041,dark);
    for(const s of [-1,1])m.box(x+1.988*s,.075,.187,.092,.018,6.575,tip);
    m.box(x,.076,1.321,3.913,.014,.112,0xf3f4ec);
  }
  m.box(0,2.435,3.846,.778,5.074,.814,blue);
  m.box(0,.737,3.846,.919,1.481,.952,trim);
  m.box(0,1.447,3.846,.94,.124,.981,tip);
  for(const sign of [-1,1])m.beam([0,3.016,3.846],[sign*1.91,4.897,3.846],.272,.265,silver);
  m.fixture(0,3.683,-3.015,7.982);
  m.fixture(0,3.871,2.424,7.844);
}

// The low carriers need an overhead bank of compression rollers on the
// rising throat. Follow each strand independently, including the slight
// lateral offset at a change of line bearing.
function guides(m,d,line){
  for(const strand of [-1,1]){
    const start=d.upper?(strand<0?line.endUphill:line.startDownhill)
      :(strand<0?0:line.endDownhill);
    const direction=(d.upper?1:-1)*strand;
    const out=d.upper?-strand:strand;
    let prev;
    for(let k=4;k<=11;k++){
      const p=line.path[start+k*direction].point;
      const x=(p.x-d.stationX)*d.cos-(p.z-d.stationZ)*d.sin;
      const z=(p.x-d.stationX)*d.sin+(p.z-d.stationZ)*d.cos;
      const y=p.y-d.stationY;
      const axle=[x+out*.257,y+.437,z];
      const girder=[x+out*.286,y+.834,z];
      m.post(x,y+.437,z,.263,.163,black,1,12,0,half);
      m.post(x+out*.113,y+.437,z,.178,.115,silver,1,12,0,half);
      m.post(x+out*.193,y+.437,z,.097,.419,blue,1,10,0,half);
      m.beam(axle,girder,.109,.112,silver);
      if(prev){
        m.beam(prev,girder,.252,.214,blue);
        m.beam([prev[0],prev[1]+.123,prev[2]],[girder[0],girder[1]+.123,z],.277,.057,frost);
        m.beam([prev[0],prev[1]-.157,prev[2]],axle,.077,.079,blue);
      }else m.beam([girder[0],5.576,4.33],girder,.298,.335,blue);
      if(k===9){
        m.beam([out*1.615,6.966,4.962],girder,.34,.297,dark);
        m.beam([out*1.584,5.493,4.771],girder,.217,.211,silver);
      }
      if(k===11)m.box(girder[0],girder[1],z,.376,.28,.205,tip);
      prev=girder;
    }
  }
}

function office(m){
  m.at(8.075,0,-.113,0,()=>{
    m.box(0,-.475,0,3.431,1.557,5.191,sill);
    m.box(0,1.664,0,3.153,2.935,4.953,cedar);
    m.box(0,3.227,0,3.926,.342,5.716,dark);
    m.box(0,3.541,0,4.056,.308,5.833,frost);
    for(const side of [-1,1]){
      for(const lateral of [false,true]){
        const n=lateral?4:3,w=lateral?4.911:3.116;
        m.at(lateral?1.584*side:0,0,lateral?0:2.485*side,lateral?side*half:side<0?Math.PI:0,()=>{
          m.box(0,2.068,.025,w,1.667,.075,dark);
          m.box(0,1.186,.061,w+.112,.1,.199,silver);
          m.box(0,1.264,.108,w+.14,.076,.176,frost);
          for(let i=0;i<n;i++)m.pane(((i+.5)/n-.5)*w,2.097,.077,w/n-.091,1.391);
          for(let i=0;i<2*n;i++)m.box(((i+.5)/(2*n)-.5)*w,.682,.031,.038,.885,.039,timber(0x773a29));
          m.box(0,3.023,.161,w*.809,.056,.081,gold);
          m.glow(0,2.974,.222,1.465,.9);
        });
      }
      for(const end of [-1,1])m.box(side*1.557,1.627,end*2.441,.134,2.917,.159,dark);
    }
    // Metal door, timber slats, window mullions and a radio antenna.
    m.at(1.639,0,1.734,half,()=>{
      m.box(0,1.302,.064,1.134,2.606,.14,dark);
      m.box(0,1.223,.162,.953,2.431,.061,blue);
      m.pane(0,1.726,.207,.762,1.083);
      m.box(-.339,1.143,.24,.048,.279,.104,silver);
      m.box(0,.179,.213,.796,.178,.045,silver);
    });
    for(let i=-3;i<=3;i++)m.box(1.636,2.562,i*.591,.111,.058,.492,backlit(0xffd08c));
    m.post(.9,4.194,.663,.036,1.777,dark);
    m.post(.9,5.053,.663,.073,.106,stop);
  });
}

function queue(m,d,surface){
  // Facing the incoming traverse, with three channels leading around
  // the bullwheel. All visible feet are anchored to the groomed surface.
  const y=surface(1.7,-13.6),accent=d.chair?paint:0x0378c5;
  m.at(1.7,y,-13.6,half,()=>{
    m.box(0,3.192,0,5.756,1.106,.251,dark);
    m.label(0,3.192,.134,5.636,1.059,legend(d,true),832);
    m.box(0,3.809,0,5.924,.16,.507,frost);
    m.box(0,2.624,0,5.616,.064,.178,gold);
    for(const s of [-1,1]){
      m.box(2.653*s,1.238,0,.149,3.193,.183,dark);
      m.box(2.653*s,.541,0,.261,1.551,.268,accent);
      m.box(2.653*s,1.249,0,.281,.12,.292,tip);
    }
    for(let i=0;i<4;i++){
      const x=(i-1.5)*1.51;
      m.box(x,.492,0,.205,1.521,1.125,blue);
      m.box(x,1.243,0,.222,.087,1.166,silver);
      m.box(x,.948,.212,.287,.497,.869,accent);
      m.box(x,1.321,.413,.268,.214,.34,dark);
      m.box(x,1.365,.588,.204,.045,.068,go);
      m.box(x,.521,.573,.106,.217,.045,black);
      if(i<3){
        m.box(x+.482,.762,.31,.86,.067,.078,silver);
        m.box(x+.788,.762,.31,.248,.086,.085,tip);
        m.box(x+.752,2.427,0,.709,.327,.146,dark);
        for(const s of [-1,1])m.box(x+.752+.089*s,2.427,.084,.229,.065,.037,go,0,0,s*.497);
        m.glow(x+.752,2.422,.124,.867,.88,1);
      }
    }
  });
  function rail(points,band){
    let last;
    for(const [x,z] of points){
      const y=surface(x,z);
      m.post(x,y+.408,z,.057,1.537,silver,1,8);
      m.post(x,y+.538,z,.067,.852,band,1,8);
      m.post(x,y+1.197,z,.082,.091,tip,1,8);
      m.ball(x,y+1.253,z,.08,.032,.08,frost);
      if(last){
        m.beam(last,[x,y+.984,z],.037,.164,band);
      }
      last=[x,y+.984,z];
    }
  }
  for(const s of [-1,1]){
    rail([[2.9,-13.6+2.66*s],[5.5,-13.6+2.88*s],[8.6,-13.6+3.333*s],[11.6,-13.6+4.27*s]],accent);
    rail([[.5,-13.6+2.4*s],[-3.5-2.4*s,-13.6+2.4*s],[-3.5-2.4*s,-10.3],[-3.5-2.4*s,-7.05]],accent);
  }
  rail([[6.112,3.123],[6.112,-1.522],[6.112,-4.938],[4.905,-7.082],[2.518,-7.81],[.194,-7.81]],blue);
  m.fixture(1.7,y+2.394,-13.6,5.92);
}

// H10 passes the station about 77 m to its north. The roof is below
// the skier's sightline, so mark the turn on the left shoulder of H10.
function zhuifengSign(m,d,height){
  const dx=53,dz=-58;
  const u=dx*d.cos-dz*d.sin,v=dx*d.sin+dz*d.cos;
  m.at(u,height(u,v),v,0,()=>{
    m.post(0,1.44,0,.124,4.27,blue);
    m.post(0,.62,0,.234,1.74,paint);
    m.post(0,1.31,0,.239,.12,tip);
    m.box(0,3.32,0,6.43,1.695,.169,black);
    m.box(0,4.202,0,6.534,.113,.298,frost);
    m.label(0,3.32,.104,6.32,1.58,(ctx,w,h)=>{
      ctx.scale(w/896,h/224);
      ctx.fillStyle='#102437';ctx.fillRect(0,0,896,224);
      ctx.strokeStyle='#9fffe2';ctx.lineWidth=24;
      ctx.lineCap=ctx.lineJoin='round';
      ctx.beginPath();ctx.moveTo(181,171);ctx.lineTo(59,50);
      ctx.moveTo(59,147);ctx.lineTo(59,50);ctx.lineTo(157,50);ctx.stroke();
      ctx.fillStyle='#e42537';ctx.fillRect(236,15,194,194);
      ctx.fillStyle='#fff';ctx.textAlign='center';
      ctx.font='900 178px Arial';ctx.fillText('B',333,177);
      ctx.font='900 97px "Microsoft YaHei",sans-serif';
      ctx.fillText(d.title,664,119,404);
      ctx.fillStyle='#c1d8ea';ctx.font='bold 46px "Microsoft YaHei",sans-serif';
      ctx.fillText(d.vehicle+'  ·  乘车入口',664,187,395);
    },896);
  });
}

export function addLiftPlatform(parent,world,d,uniforms,pools,line){
  const m=new ResortMesh(d.code+(d.upper?' / unload':' / boarding'),uniforms);
  function height(x,z){
    const p=dockPoint(d,x,z);
    return world.snowHeight(p.x,p.z)-d.stationY;
  }
  housing(m,d);
  guides(m,d,line);
  if(!d.upper){
    office(m);
    queue(m,d,height);
    if(d.chair)zhuifengSign(m,d,height);
  }
  // At a distance retain the roof, legs and office in one small mesh.
  const far=new ResortMesh('Terminal skyline',uniforms);
  far.box(0,6.122,-.94,12.164,2.117,11.77,d.chair?paint:0x097aad);
  far.box(0,7.408,-.94,12.715,.529,12.154,frost);
  far.box(0,5.964,d.upper?4.988:-6.863,7.898,1.356,.165,dark);
  far.box(0,2.417,3.846,.798,5.06,.84,blue);
  if(!d.upper){
    far.box(8.114,1.528,0,3.24,3.284,5.047,cedar);
    far.box(8.114,3.414,0,3.972,.499,5.674,frost);
    far.box(1.7,3.169,-13.6,.325,1.06,5.725,dark);
  }
  const group=new T.LOD();
  group.name=m.group.name;
  group.addLevel(m.build(),0);
  group.addLevel(far.build(),468,.085);
  group.position.set(d.stationX,d.stationY,d.stationZ);
  group.rotation.y=d.yaw;
  parent.add(group);
  const bulbs=[{x:0,z:-.57,rx:8.8,rz:8.052,power:1.085}];
  if(!d.upper)bulbs.push({x:8.62,z:-.31,rx:5.291,rz:6.114,power:1.174,mullions:4},
    {x:2.415,z:-13.6,rx:4.651,rz:4.595,power:.815});
  pools.add(group,44,bulbs,[[0,-1.031,13.041,12.122,2.524,.881]]);
  return group;
}
