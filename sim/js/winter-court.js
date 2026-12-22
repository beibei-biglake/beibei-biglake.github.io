import * as T from '../vendor/three.module.min.js';
import {growTree} from './rime-trees.js';
import {displayDecks} from './ski-rack.js';
import {steel,light,frost,backlit} from './resort-mesh.js';
import {ash,brass,iron,char} from './resort-details.js';

const signs=[-1,1],bulb=light(0xffbd5a),milk=light(0xffeac6);
const patina=steel(0x415351),vinyl=steel(0x943622);

export function rentalStand(m,x,y,z){
  m.at(x,y,z,0,()=>{
    for(const edge of signs){
      const at=edge*1.212;
      m.box(at,.635,-.178,.121,1.289,.162,char);
      m.box(at,.131,-.092,.165,.238,.811,iron);
      m.box(at,1.336,-.181,.2,.078,.204,brass);
      m.ball(at,1.405,-.18,.114,.065,.114);
    }
    m.box(0,.932,-.225,2.577,.193,.137,ash);
    m.box(0,.101,-.011,2.464,.197,.269,patina);
    for(let i=0;i<=6;i++)m.box(-1.11+i*.37,.994,-.102,.033,.074,.342,iron);
    m.box(0,.172,.165,2.598,.203,.104,vinyl);
    m.box(0,.293,.173,2.61,.053,.108,frost);
  });
  displayDecks(m.group,m.uniforms,x,y+.187,z,[
    {dx:-.926,ski:true,tint:0xffca4a,length:.974},
    {dx:-.553,ski:true,tint:0x338eec,length:1.089},
    {dx:-.183,ski:false,tint:0xdf3622},
    {dx:.548,ski:true,tint:0x38b399,length:.911},
    {dx:.925,ski:false,tint:0xffaf47,length:.964},
  ]);
}

export function bench(m,x,y,z,yaw=0){
  m.at(x,y,z,yaw,()=>{
    for(const sign of signs){
      m.box(sign*.859,.276,0,.112,.508,.511,iron);
      m.box(sign*.859,.178,0,.164,.103,.698,patina);
      m.box(sign*.859,.658,-.297,.079,.908,.078,iron,-.143);
      m.box(sign*.922,.714,0,.079,.087,.676,char);
      m.box(sign*.922,.569,.266,.056,.297,.056,iron);
    }
    for(let i=0;i<3;i++){
      m.box(0,.483,-.179+i*.185,2.179,.092,.172,ash);
      m.box(0,.682+i*.16,-.25-i*.021,2.168,.134,.066,ash,-.14);
    }
    m.box(0,1.092,-.289,2.174,.056,.134,frost);
    m.ball(-.589,.537,.018,.523,.028,.253);
    m.ball(.722,.55,-.019,.381,.037,.274);
  });
}

const branchSets=new Map();
function treeGeometry(id){
  if(!branchSets.has(id))branchSets.set(id,growTree(id,false));
  return branchSets.get(id);
}

function bauble(m,x,y,z,r,kind){
  // The gems need a silhouette down to a handful of pixels.
  m.post(x,y-.334*r,z,r,1.27*r,kind,.32,5,Math.PI);
  m.post(x,y+.537*r,z,r,.797*r,kind,.49,5);
  m.glow(x,y,z+.021,10.257*r,.716,kind===milk?.175:0);
}

function spruce(m,x,z,h,species){
  const mesh=new T.Mesh(treeGeometry(species),
    new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide}));
  const wide=species===3?1:.835;
  mesh.name='Café / potted winter fir';
  const radius=h*.281*wide;
  mesh.scale.set(radius/(species===3?4.15:3.25),h/(species===3?16.5:18.5),radius/(species===3?4.15:3.25));
  mesh.position.set(x,.327,z);
  mesh.rotation.y=.631*x;
  mesh.castShadow=mesh.receiveShadow=true;
  m.group.add(mesh);
  m.post(x,.318,z,.386,.601,char,1.245,12);
  m.post(x,.603,z,.509,.101,brass,.984,12);
  m.post(x,.172,z,.43,.071,patina,1,12);
  m.ball(x,.694,z,.466,.111,.46);
  const n=68;
  let last;
  for(let i=0;i<=n;i++){
    const t=i/n,a=t*23.765+z;
    const b=radius*(.904-.79*t)*(.942+.036*Math.cos(7*a));
    const p=[x+Math.cos(a)*b,.31+h*(.151+.779*t)+.074*Math.cos(1.81*a),z+Math.sin(a)*b];
    if(i%3!==2)bauble(m,...p,.038,i%4?bulb:milk);
    else if(i%6===2)m.ball(...p,.069,.089,.069,i%4===2?vinyl:brass);
    if(last)m.beam(last,p,.013,.012,patina);
    last=p;
  }
  const top=.327+h;
  m.post(x,top,z,.017,.565,brass,1,6);
  for(let i=0;i<4;i++){
    const len=i%2?.268:.378;
    m.box(x,top+.108,z,.033,len,.041,milk,0,0,i*Math.PI*.25);
  }
  m.glow(x,top+.111,z+.04,1.241,1);
}

export function festoon(m,a,b,sag,n,step=1){
  let last=a;
  for(let i=1;i<=n;i++){
    const t=i/n,u=1-t;
    const p=[a[0]*u+b[0]*t,a[1]*u+b[1]*t-4*t*u*sag,a[2]*u+b[2]*t];
    m.beam(last,p,.022,.022,iron);
    if(i%step===0&&i!==n){
      m.post(p[0],p[1]-.045,p[2],.035,.106,patina,1,6);
      bauble(m,p[0],p[1]-.134,p[2],.065,i%3===0?milk:bulb);
    }
    last=p;
  }
}

export function dressTerrace(m){
  spruce(m,-11.49,8.49,3.831,3);
  spruce(m,11.44,8.652,3.234,4);
  rentalStand(m,8.176,.036,8.94);
  bench(m,-7.678,.035,7.65);
  for(const s of signs){
    const end=s*12.13;
    m.box(end,4.328,7.332,.091,.102,1.201,char);
    festoon(m,[s*4.197,3.962,8.583],[end,4.342,7.91],.637,19);
    m.box(s*5.818,.438,8.919,.51,.887,.41,iron);
    m.box(s*5.818,.871,8.919,.593,.082,.49,brass);
    m.box(s*5.818,.944,8.919,.606,.082,.508,frost);
    m.box(s*5.818,.624,9.143,.347,.172,.056,backlit(0xd8a258));
  }
}
