import * as T from '../vendor/three.module.min.js';
import {ResortMesh,steel,light} from './resort-mesh.js';
import {cabinPivot} from './lift-path.js';

const alloy=steel(0xc3cfd9),rail=steel(0x70869b),night=steel(0x1c2e42);
const red=0xd92639,edge=0xff5943,rubber=0x162234,seat=0x34475a;
const white=0xf7ead4,amber=light(0xffab39);
const hingeY=1.297,hingeZ=-.464;
export const chairSeat=i=>(i-2.5)*.648;

// A shallow moulded shell with a rolled edge. Use a smooth profile on
// the coloured bolsters rather than subdividing the entire carrier.
function pad(m,x,y,z,w,h,d,paint,pitch){
  const r=.064,a=w*.5-r,b=h*.5-r;
  const s=new T.Shape();
  s.moveTo(-a,-b-r);
  s.lineTo(a,-b-r);s.quadraticCurveTo(a+r,-b-r,a+r,-b);
  s.lineTo(a+r,b);s.quadraticCurveTo(a+r,b+r,a,b+r);
  s.lineTo(-a,b+r);s.quadraticCurveTo(-a-r,b+r,-a-r,b);
  s.lineTo(-a-r,-b);s.quadraticCurveTo(-a-r,-b-r,-a,-b-r);
  const geo=new T.ExtrudeGeometry(s,{depth:d,bevelSegments:2,bevelSize:.016,bevelThickness:.018,curveSegments:3});
  geo.translate(0,0,-d/2);
  m.at(x,y,z,0,()=>m.shape(geo,paint),0,pitch);
}

function frame(full,axle){
  const m=new ResortMesh('B / six seats');
  // Cranked hanger, then a pair of side bows clear of the headrests.
  m.beam([0,axle,0],[0,2.65,-.55],.149,.147,alloy);
  m.beam([0,2.66,-.55],[0,2.255,-.6],.144,.143,night);
  m.box(0,2.261,-.6,2.834,.152,.144,alloy);
  m.box(0,.428,-.011,4.004,.147,.497,night);
  m.box(0,1.028,-.52,3.977,.68,.099,red,-.119);
  for(const s of [-1,1]){
    const x=2.021*s;
    m.beam([1.352*s,2.26,-.6],[x,1.847,-.477],.142,.14,alloy);
    m.beam([x,1.879,-.481],[x,.445,-.237],.131,.132,rail);
    m.beam([x,.443,-.26],[x,.449,.222],.109,.137,night);
  }
  if(!full){
    m.box(0,.802,-.21,3.87,.688,.414,rubber);
    return m.solid.compile();
  }
  for(const s of [-1,1]){
    const x=s*2.021;
    m.beam([.07*s,2.824,-.503],[.607*s,2.27,-.601],.051,.057,rail);
    m.post(.128*s,2.35,-.614,.069,.09,night,1,10,0,Math.PI/2);
    m.post(x,hingeY,hingeZ,.125,.175,night,1,16,0,Math.PI/2);
    m.post(x+.094*s,hingeY,hingeZ,.077,.028,alloy,1,16,0,Math.PI/2);
    m.box(x,.755,-.105,.124,.09,.646,rubber);
    m.post(x,.595,.15,.042,.316,alloy);
    m.post(x,.571,-.234,.084,.141,night,1,12,0,Math.PI/2);
    m.box(1.918*s,.991,-.507,.111,.69,.127,red,-.119);
    m.box(1.925*s,1.291,-.562,.075,.083,.118,amber,-.119);
  }
  m.box(0,2.273,-.48,.538,.24,.108,night);
  m.box(0,2.299,-.685,1.104,.215,.039,night);
  m.box(0,2.297,-.71,.881,.058,.018,white);
  m.box(0,.54,-.436,3.989,.202,.158,red);
  m.box(0,.566,-.528,3.977,.036,.019,edge);
  m.box(0,.713,-.572,3.91,.116,.067,night);
  m.box(0,1.132,-.593,2.314,.394,.043,red);
  for(let j=0;j<6;j++){
    const x=chairSeat(j);
    pad(m,x,.928,-.419,.589,.835,.115,rubber,-.157);
    pad(m,x,.969,-.353,.506,.62,.057,seat,-.157);
    pad(m,x,.512,-.057,.586,.548,.112,seat,Math.PI/2);
    m.box(x,.484,.239,.539,.059,.034,red);
    m.box(x,1.28,-.404,.466,.063,.055,red,-.157);
    m.box(x,1.283,-.369,.135,.015,.02,white,-.157);
    for(const s of [-1,1]){
      m.box(x+s*.235,.934,-.314,.018,.506,.031,rail,-.157);
      m.box(x+s*.213,.598,.001,.011,.008,.309,rail);
    }
    m.box(x,.331,.012,.148,.071,.44,rail);
    m.box(x,.337,-.244,.154,.103,.087,alloy);
    for(const s of [-1,1])m.post(x+.061*s,.33,.241,.016,.026,alloy,1,6,Math.PI/2);
  }
  return m.solid.compile();
}

function restraint(){
  const m=new ResortMesh('B / restraint');
  m.at(0,-hingeY,-hingeZ,0,()=>{
    for(const s of [-1,1]){
      const x=s*2.032;
      m.beam([x,hingeY,hingeZ],[x,.861,.388],.079,.079,alloy);
      m.beam([x,.866,.382],[1.95*s,.835,.424],.079,.079,night);
    }
    m.post(0,.842,.414,.046,3.928,rail,1,12,0,Math.PI/2);
    for(let j=0;j<6;j++){
      const x=chairSeat(j);
      m.post(x,.842,.414,.064,.546,rubber,1,12,0,Math.PI/2);
      m.box(x,.841,.482,.328,.069,.032,red);
      m.box(x,.846,.499,.167,.016,.005,white);
      m.beam([x,.808,.421],[x,.035,.453],.042,.047,alloy);
      m.box(x,.031,.452,.491,.037,.071,rubber);
      for(const s of [-1,1])m.box(x+.227*s,.031,.453,.053,.043,.075,amber);
    }
  });
  return m.solid.compile();
}

export function chairFleet(add,fleet,metal,dockPivot){
  const count=fleet.filter(c=>c.route.chair).length;
  if(!count)return;
  const near=add(frame(true,cabinPivot),metal,count,'B / open chairs');
  const far=add(frame(false,cabinPivot),metal,count,'B / distant chairs');
  const shed=add(frame(true,dockPivot),metal,1,'B / standby chair');
  const bar=add(restraint(),metal,count,'B / moving restraints');
  const hinge=new T.Matrix4(),matrix=new T.Matrix4();
  return {
    put(car){
      const row=car.parked?shed:car.detailed?near:far;
      row.setMatrixAt(row.count++,car.matrix);
      if(!car.detailed)return;
      // Keep the restraint raised on the return and through both platforms.
      const end=car.route.path[car.route.endUphill].seconds;
      const progress=car.parked?0:Math.min(car.time,end-car.time);
      const angle=-1.43*(1-T.MathUtils.smoothstep(progress,1.6,4.8));
      hinge.makeRotationX(angle).setPosition(0,hingeY,hingeZ);
      bar.setMatrixAt(bar.count++,matrix.multiplyMatrices(car.matrix,hinge));
    },
    get count(){return near.count+far.count+shed.count;},
    get near(){return near.count+shed.count;},
  };
}
