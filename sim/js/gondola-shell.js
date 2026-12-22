import * as T from '../vendor/three.module.min.js';
import {ResortMesh,steel,light,backlit,frost,interior} from './resort-mesh.js';
import {cabinPivot} from './lift-path.js';

// Coordinates in the cabin frame. +Z points along the ascent, the
// boarding doors face outwards (-X), bearings and pylons are on +X.
const pi=Math.PI;
const scarlet=0xdf1724, cherry=0xa80d22, seal=0x0e1821;
const rubber=0x1b232e, alloy=steel(0xcbd7da), graphite=steel(0x445361);
const black=steel(0x14212a), steelBlue=steel(0x7b909e);
const amber=backlit(0xffaf24), lamp=light(0xfff1c4);
const polar=interior(0xe6e9dd), lining=interior(0x506371);

// An arbitrary sequence of rolled lips and elliptical corners. Split
// adjacent strips to preserve hard reflections between trim and paint.
function skin(m,rows,paint,n=6,inside=false,glass=false){
  const points=[],tri=[],count=4*(n+1);
  for(const [y,x,z,r] of rows){
    for(let k=0;k<4;k++){
      const a=(k===0||k===3?1:-1)*(x-r),b=(k<2?1:-1)*(z-r);
      for(let i=0;i<=n;i++){
        const t=(k+i/n)*pi*.5;
        points.push(a+r*Math.cos(t),y,b+r*Math.sin(t));
      }
    }
  }
  for(let i=0;i<rows.length-1;i++)for(let j=0;j<count;j++){
    const a=i*count+j, b=i*count+(j+1)%count;
    if(inside)tri.push(a,b,a+count,a+count,b,b+count);
    else tri.push(a,a+count,b,a+count,b+count,b);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(points,3));
  g.setIndex(tri);
  g.computeVertexNormals();
  m.primitive(g,0,0,0,1,1,1,paint,0,0,0,glass?m.panes:m.solid);
  g.dispose();
}

function swept(m,points,r,paint,segments=12){
  const path=new T.CatmullRomCurve3(points.map(v=>new T.Vector3(...v)));
  m.shape(new T.TubeGeometry(path,segments,r,8,false),paint);
}

function shell(m,full){
  const n=full?7:2;
  const band=(lo,hi,w,d,r,material)=>skin(m,[[lo,w,d,r],[hi,w,d,r]],material,n);
  const sill=[.608,1.123,1.058,.348],cap=[1.942,1.106,1.046,.341];
  skin(m,[[.039,.96,.873,.256],[.074,1.066,.983,.287],[.109,1.095,1.02,.32],
    [.141,1.101,1.035,.331]],seal,n);
  skin(m,[[.138,1.092,1.029,.33],[.209,1.111,1.044,.337],sill],scarlet,n);
  band(.599,.644,1.128,1.064,.35,alloy);
  band(.644,.698,1.134,1.069,.35,seal);
  if(!full){
    band(.691,1.943,1.11,1.055,.349,interior(0x15394a));
  }else{
    skin(m,[[.676,1.124,1.059,.347],[.84,1.128,1.064,.35],
      [1.448,1.129,1.065,.351],[1.806,1.119,1.057,.345],cap],0x75a7bd,9,false,true);
    band(.185,.723,1.064,1.005,.312,lining);
    skin(m,[[.702,1.132,1.064,.35],[.722,1.056,.998,.31]],seal,n);
    band(.155,.18,1.116,1.05,.341,cherry);
    band(.569,.589,1.126,1.06,.348,cherry);
  }
  band(1.878,1.958,1.12,1.058,.353,seal);
  skin(m,[[1.954,1.118,1.056,.348],[2.048,1.112,1.055,.345],
    [2.084,1.097,1.04,.339]],scarlet,n);
  skin(m,[[2.082,1.096,1.041,.338],[2.113,1.104,1.042,.335],
    [2.172,1.035,.988,.294],[2.19,.934,.906,.284],[2.19,.07,.07,.044]],alloy,n);
  m.box(0,2.161,0,1.596,.062,1.782,steelBlue);
  m.box(0,.11,0,1.884,.154,1.918,black);
  if(!full)return;
  m.box(0,.136,0,2.085,.117,1.735,seal);
  m.box(0,2.142,0,1.732,.08,1.92,alloy);
  m.box(0,2.047,0,1.991,.143,1.871,polar);
  band(1.877,2.073,1.05,.991,.331,polar);
  for(const side of [-1,1]){
    m.box(0,.023,.619*side,1.853,.086,.132,graphite);
    m.box(0,.004,.619*side,1.744,.064,.143,rubber);
    // Tangential paint seam, narrow retroreflectors and corner lamps.
    m.at(0,0,0,side===1?0:pi,()=>{
      m.box(0,.579,1.063,1.576,.017,.008,rubber);
      for(const d of [-1,1]){
        m.box(d*.769,.272,1.052,.112,.077,.032,cherry);
        m.box(d*.769,.268,1.077,.087,.053,.021,amber);
        m.box(d*.747,1.967,1.051,.132,.022,.011,light(0xff5034));
        m.box(d*.77,1.27,1.047,.056,1.247,.062,seal);
        m.box(d*.77,1.27,1.084,.022,1.242,.016,black);
      }
      // Opening upper pane, sealing extrusions and low-profile catches.
      m.box(0,1.681,1.071,1.537,.038,.024,rubber);
      m.box(0,1.696,1.081,1.538,.011,.013,steelBlue);
      for(const d of [-1,1])m.box(.512*d,1.663,1.084,.146,.069,.027,seal);
    });
  }
}

function seats(m){
  const upholstery=interior(0x24313c),piping=interior(0xc12d2a);
  skin(m,[[.193,1.056,1,.317],[.197,.027,.027,.021]],rubber);
  for(let i=-5;i<=5;i++)m.box(i*.176,.197,0,.018,.008,.932,graphite);
  for(const side of [-1,1])m.at(0,0,0,side<0?pi:0,()=>{
    m.box(0,.425,.734,1.706,.372,.299,lining);
    m.box(0,.555,.74,1.861,.067,.486,rubber);
    for(let i=-1;i<2;i++){
      const x=i*.61;
      m.at(x,0,.717,0,()=>{
        skin(m,[[.575,.282,.208,.046],[.591,.297,.217,.05],[.639,.296,.218,.054],
          [.663,.28,.205,.057],[.669,.01,.01,.009]],upholstery,4);
        for(let e=-1;e<=1;e++){
          m.box(e*.118,.669,.012,.01,.002,.373,lining);
        }
        m.box(0,.604,-.215,.487,.012,.008,piping);
        m.box(0,.802,.202,.6,.369,.083,upholstery,.159);
        m.box(0,.949,.18,.567,.031,.021,piping,.159);
        for(const e of [-1,1])m.box(e*.223,.806,.156,.016,.314,.016,lining,.159);
      });
    }
    // Grab rail behind the bench and overhead grips.
    m.post(0,1.077,.968,.022,1.799,alloy,1,10,0,pi/2);
    for(const e of [-1,1]){
      m.post(.815*e,.925,.968,.023,.325,graphite);
      m.box(.816*e,1.938,.762,.112,.136,.119,polar);
    }
    m.post(0,1.844,.541,.021,1.824,alloy,1,12,0,pi/2);
    for(const e of [-1,1]){
      m.post(.78*e,1.918,.541,.023,.159,alloy);
      m.post(.49*e,1.844,.541,.032,.136,seal,1,8,0,pi/2);
    }
    m.box(0,1.939,.323,1.577,.074,.145,graphite);
    m.box(0,1.895,.323,1.524,.025,.113,lamp);
    for(const e of [-1,1])for(let i=0;i<5;i++){
      m.box(e*.62,1.965,.084+i*.024,.288,.013,.012,black);
    }
  });
}

function doors(m){
  for(const s of [-1,1])m.at(0,0,0,s*pi/2,()=>{
    // Two leaves with vertical chrome protection for each stile.
    for(const e of [-1,1]) {
      const x=e*.641;
      m.box(x,1.032,1.123,.081,1.797,.094,seal);
      m.box(x,1.071,1.177,.023,1.663,.014,steelBlue);
      m.box(x,1.089,1.038,.083,1.765,.063,lining);
      m.box(e*.025,1.049,1.134,.047,1.831,.029,black);
      m.box(e*.025,1.083,1.069,.043,1.701,.034,seal);
      for(const y of [.689,1.811])m.box(e*.353,y,1.14,.57,.034,.033,black);
      if(s<0) {
        m.box(.335*e,.409,1.144,.551,.339,.053,scarlet);
        m.box(.335*e,.601,1.144,.552,.032,.052,alloy);
        m.box(.335*e,.231,1.155,.562,.033,.067,cherry);
        for(const y of [.332,.562,1.84])m.box(x,y,1.19,.105,.063,.063,graphite);
        // Six moulded ski pockets mounted outside the boarding door.
        for(let i=0;i<3;i++){
          const u=e*(.151+i*.184);
          m.box(u,.329,1.246,.159,.262,.166,rubber);
          m.box(u,.424,1.246,.181,.063,.184,seal);
          m.box(u,.448,1.247,.154,.018,.172,steelBlue);
          m.box(u,.458,1.246,.129,.012,.14,seal);
          m.box(u,.299,1.334,.107,.055,.028,graphite);
        }
        m.post(e*.332,.875,1.245,.022,.58,alloy,1,10,0,pi/2);
        for(const k of [.079,.584])m.post(k*e,.875,1.194,.014,.113,alloy,1,8,pi/2);
      }
    }
    m.box(0,.133,1.09,1.48,.063,.214,alloy);
    m.box(0,.144,1.201,1.34,.045,.022,amber);
    m.box(0,1.898,1.117,1.502,.061,.102,graphite);
    m.box(0,1.884,1.173,1.467,.012,.027,alloy);
    m.box(0,1.987,1.118,.239,.044,.025,light(0x70fdda));
  });
}

function hanger(m,full,axle){
  const neck=[[-.652,axle,.001],[-.652,axle-.324,0],[-.652,2.76,0],[-.59,2.55,0],[-.38,2.403,0],[.082,2.292,0]];
  if(full){
    swept(m,neck,.104,alloy,17);
    // Black elastomer mounts isolate the roof from the carrier.
    for(const s of [-1,1]){
      m.box(0,2.206,s*.508,1.687,.064,.116,rubber);
      m.box(0,2.253,s*.508,1.676,.047,.101,steelBlue);
      m.box(s*.232,2.283,0,.174,.068,1.149,graphite);
      for(const j of [-1,1]){
        m.post(s*.231,2.341,j*.49,.038,.061,alloy,1,6);
        m.box(s*.706,2.216,.517*j,.162,.064,.143,frost);
      }
    }
    m.box(.012,2.319,0,.657,.171,.342,steelBlue);
    m.post(0,2.356,0,.117,.491,railBlue,1,14,pi/2);
    for(const j of [-1,1]){
      m.post(0,2.356,j*.259,.087,.042,alloy,1,14,pi/2);
      m.post(0,2.356,j*.289,.039,.042,black,1,6,pi/2);
      m.beam([-.652,2.745,j*.056],[-.166,2.342,.113*j],.086,.058,steelBlue);
    }
    m.post(-.652,axle-.324,0,.123,.073,black,1,16);
    m.post(-.652,axle-.417,0,.107,.075,scarlet,1,16);
    for(let i=0;i<4;i++)m.post(-.652,axle-.517-.026*i,0,.108,.011,rubber,1,12);
    m.post(-.652,axle,0,.132,.274,graphite,1,14,0,pi/2);
    m.post(-.799,axle,0,.089,.071,alloy,1,12,0,pi/2);
    m.post(-.84,axle,0,.052,.041,black,1,6,0,pi/2);
    // Wind-scoured snow on the leading edge of the roof.
    for(const sign of [-1,1]){
      m.ball(0,2.174,sign*.859,.788,.042,.119,frost);
      for(let j=0;j<5;j++)m.box(.47+j*.053,2.198,sign*.187,.022,.025,.25,rubber);
    }
  }else{
    m.beam(neck[0],neck[2],.174,.162,steelBlue);
    m.beam(neck[2],neck[5],.17,.181,steelBlue);
    m.box(-.313,axle,0,.76,.127,.162,graphite);
  }
}

const railBlue=steel(0x293c4b);
export function gripMesh(){
  const m=new ResortMesh('Detachable grip',{});
  m.post(0,.031,0,.069,.521,railBlue,1,12,pi/2);
  for(const sign of [-1,1]){
    m.box(0,.052,.257*sign,.142,.142,.071,alloy);
    m.box(-.067,.099,.148*sign,.185,.112,.083,steelBlue);
    m.post(-.041,.115,.275*sign,.05,.096,black,1,10,0,pi/2);
    m.post(-.201,.183,.26*sign,.083,.129,seal,1,12,0,pi/2);
    m.post(-.276,.183,.26*sign,.056,.059,alloy,1,10,0,pi/2);
    m.beam([-.14,.094,.058*sign],[-.172,.193,.253*sign],.067,.05,graphite);
    m.beam([-.617,.103,.085*sign],[-.125,.147,.149*sign],.048,.052,alloy);
  }
  m.post(-.348,.021,0,.069,.599,alloy,1,12,0,pi/2);
  m.box(-.318,.104,0,.482,.084,.145,steelBlue);
  m.post(-.228,.211,0,.044,.447,graphite,1,12,0,pi/2);
  for(let j=0;j<10;j++)m.post(-.103-j*.035,.211,0,.065,.017,black,1,10,0,pi/2);
  m.post(-.502,.026,0,.111,.062,railBlue,1,12,0,pi/2);
  m.post(-.394,.206,0,.062,.093,amber,1,12,0,pi/2);
  m.post(-.54,.032,0,.094,.138,steelBlue,1,10,0,pi/2);
  return m.solid.compile();
}

export function gondolaShell(full=true,axle=cabinPivot){
  const m=new ResortMesh('Panoramic gondola',{});
  shell(m,full);
  if(full){
    seats(m);
    doors(m);
  }else{
    for(const d of [-1,1]){
      for(const s of [-1,1])m.box(d*.77,1.269,s*1.057,.056,1.241,.046,black);
      m.box(d*1.114,1.041,0,.053,1.768,.069,seal);
      m.box(0,1.992,d*1.053,1.385,.033,.031,scarlet);
    }
  }
  hanger(m,full,axle);
  return {hull:m.solid.compile(),glass:full?m.panes.compile():null};
}
