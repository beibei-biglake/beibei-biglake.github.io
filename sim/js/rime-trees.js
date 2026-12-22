import * as THREE from '../vendor/three.module.min.js';

// World units are metres. Near and medium trees share the same underlying
// skeleton and random streams. Only the resolution of each shoot changes.
export const TREE_SPECIES = [
  {name:'birch', height:15.5, width:11, seed:4172},
  {name:'fork', height:17.5, width:12, seed:9101},
  {name:'oak', height:14.5, width:13, seed:6417},
  {name:'fir', height:16.5, width:10, seed:2191},
  {name:'spruce', height:18.5, width:8, seed:7443},
];
const {sin,cos,PI} = Math;
const tau=PI*2;
const V=THREE.Vector3;
export function forestRandom(seed) {
  return (lo=0,hi=1)=>{
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    return lo+(hi-lo)*(seed/4294967296);
  };
}

const noonSnow=0xf2f8ff, shadeSnow=0xb6d3e9;
const colours=new Map();
function rgb(hex) {
  if (!colours.has(hex)) colours.set(hex,new THREE.Color(hex));
  return colours.get(hex);
}

class TreeGeometry {
  constructor(detailed) {
    this.fine=detailed;
    this.sprigs={p:[],c:[],uv:[],i:[]};
    this.p=[]; this.c=[]; this.i=[]; this.surface=[];
  }
  vertex(x,y,z,color,level=1,bark=0) {
    const v=rgb(color);
    this.p.push(x,y,z);
    this.c.push(v.r*level,v.g*level,v.b*level);
    this.surface.push(bark);
  }
  join(offset,n) {
    for(let k=0;k<n;k++) {
      const a=offset+k, b=offset+(k+1)%n;
      this.i.push(a,b,a+n,a+n,b,b+n);
    }
  }
  // A tapered branch with continuous rings, including a narrow strip of
  // snow on the upper side. The strip follows the branch in world space.
  limb(path,radii,hex,segments=5,bark=0,snow=0) {
    const tangent=new V().subVectors(path.at(-1),path[0]).normalize();
    const across=new V(-tangent.z,0,tangent.x);
    if (across.lengthSq()<.0001) across.set(1,0,0);
    across.normalize();
    const up=new V().crossVectors(across,tangent);
    const start=this.p.length/3;
    for(let j=0;j<path.length;j++) {
      const center=path[j], r=radii[j];
      for(let k=0;k<segments;k++){
        const a=tau*k/segments, x=sin(a), y=cos(a);
        const drape=snow && y>.3 && up.y>.25;
        const u=r*x,v=r*y*(drape?1.4:1);
        const brightness=(.91+.08*cos(k*17+j*.3))*(j===0 && !bark ? .73 : 1);
        this.vertex(center.x+u*across.x+v*up.x,center.y+v*up.y,
          center.z+u*across.z+v*up.z, drape ? snow:hex,brightness,drape ? 0:bark);
      }
      if(j)this.join(start+(j-1)*segments,segments);
    }
  }
  // A hanging, flattened fan of needles. A pale, convex overhang rests
  // on the dark underside. The edge of each secondary shoot is independent.
  frond(origin,angle,len,rise,drop,wide,thick,curve,load,inner,tip,shade,primary) {
    const D=this.fine;
    const rows=primary ? (D ? 7:5) : (D ? 4:3);
    const profile=primary ? (D ? BOUGH:SPUR) : (D ? SPUR:LEAF);
    const n=profile.length,base=this.p.length/3;
    const x=cos(angle),z=sin(angle);
    for(let j=0;j<rows;j++){
      const u=j/(rows-1), f=Math.sin(PI*u), bulge=f**.78;
      const w=wide*(.055+.98*bulge+.16*(1-u))*(1.2-.43*u);
      const height=thick*(.15+.82*bulge+.14*(1-u));
      const y=origin.y+u*rise-drop*(1-(1-u)**2)+height*.08;
      const side=curve*u*u;
      const tint=shade*(.65+.33*u+.14*bulge);
      for(let k=0;k<n;k++) {
        const [lateral,h]=profile[k];
        const snow=h>.1 && load>.055;
        const light=h>.61 ? noonSnow : shadeSnow;
        const drift=1+.12*sin(37*u+angle*7+k*.25);
        const d=len*u-.06*wide*h;
        const s=side+w*lateral*drift;
        const v=height*h*(snow?load*drift:1);
        this.vertex(origin.x+x*d-z*s,y+v,origin.z+z*d+x*s,
          snow ? light : h<-.24 ? inner : tip,tint);
      }
      if(j)this.join(base+(j-1)*n,n);
    }
    // Close exposed tips; the root is embedded in the parent shoot.
    const end=base+(rows-1)*n;
    for(let k=1;k<n-1;k++)this.i.push(end,end+k,end+k+1);
  }
  // Slender fork ends avoid a sphere at every twig joint.
  twig(a,b,r,hue,ratio=1) {
    const dx=b.x-a.x, dz=b.z-a.z;
    const len=Math.hypot(dx,dz)||1;
    const x=r*dz/len,z=-r*dx/len;
    const i=this.p.length/3;
    this.vertex(a.x+x,a.y,a.z+z,hue,ratio);
    this.vertex(a.x-x,a.y,a.z-z,hue,ratio);
    this.vertex(a.x-r*dx/len,a.y+r,a.z-r*dz/len,hue,ratio*.83);
    this.vertex(b.x,b.y,b.z,hue,ratio);
    this.i.push(i+1,i,i+3,i+2,i+1,i+3,i,i+2,i+3);
  }
  // Three bent sections following the droop of the shoot. Keep these
  // separate from the opaque boughs so they don't add to the shadow pass.
  spray(p,angle,length,dip,twist,pattern,tint) {
    const x=cos(angle),z=sin(angle), s=this.sprigs,base=s.p.length/3;
    for(let j=0;j<=3;j++){
      const u=j/3;
      const d=length*u;
      const y=p.y-dip*u*(1.35-.35*u);
      const roll=twist*(.67+.33*u);
      for(const side of [-1,1]){
        const w=side*.36*length;
        const lateral=w*cos(roll);
        s.p.push(p.x+d*x-lateral*z,y+w*sin(roll),p.z+d*z+lateral*x);
        s.uv.push((pattern+(side===1 ? .99 : .01))*.5,u);
        const level=tint*(.88+u*.22);
        s.c.push(level,level,level);
      }
      const k=base+j*2;
      if(j)s.i.push(k-2,k-1,k, k,k-1,k+1);
    }
  }
  finish(name) {
    const geo=new THREE.BufferGeometry();
    geo.name=name;
    geo.setAttribute('position',new THREE.Float32BufferAttribute(this.p,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(this.c,3));
    geo.setAttribute('bark',new THREE.Uint8BufferAttribute(this.surface,1));
    geo.setIndex(this.i);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const s=this.sprigs;
    if(s.i.length){
      const sprays=new THREE.BufferGeometry();
      sprays.setAttribute('position',new THREE.Float32BufferAttribute(s.p,3));
      sprays.setAttribute('uv',new THREE.Float32BufferAttribute(s.uv,2));
      sprays.setAttribute('color',new THREE.Float32BufferAttribute(s.c,3));
      sprays.setIndex(s.i);
      sprays.computeVertexNormals();
      sprays.name=name+'-tips';
      geo.userData.sprays=sprays;
    }
    return geo;
  }
}

// Viewed along a branch, x is lateral displacement and y is the normalised
// section height. Negative values form the overhanging needles.
const BOUGH=[[-.85,-.21],[-1,.04],[-.94,.39],[-.62,.78],[0,1],[.62,.78],[.94,.39],[1,.04],[.85,-.21],[0,-.6]];
const SPUR=[[-1,-.08],[-.82,.55],[0,1],[.82,.55],[1,-.08],[0,-.58]];
const LEAF=[[-1,-.12],[0,1],[1,-.12],[0,-.48]];

function conifer(g,spec) {
  const {seed,height}=spec;
  const spruce=spec.name==='spruce', random=forestRandom(seed);
  const trunk=y=>new V(.078*sin(y*.56),y,.055*sin(y*.95));
  const wood=0x694b39, dark=spruce?0x143036:0x183538,leaf=spruce?0x365e57:0x2e5658;
  const stem=[-2.5,0,.4,2.3,5,8,11,13,height-1.25,height-.05];
  g.limb(stem.map(trunk),[.40,.37,.30,.262,.197,.165,.13,.107,.065,.028],wood,g.fine?10:6,1);
  const tiers=spruce ? 16:14;
  for(let level=0;level<tiers;level++){
    const u=level/tiers;
    const count=Math.round((spruce?6.5:7.6)-u*3+random(-.85,.8));
    const crown=(spruce?3.25:4.15)*(1-.89*u)*(.93+.11*sin(PI*u));
    const phase=2.39996*level+random(-.72,.72);
    for(let j=0;j<count;j++){
      const r=forestRandom(seed+level*153617+7219*j);
      const a=phase+(j+r(-.18,.18))*tau/count;
      const len=crown*r(.76,1.13), ca=cos(a), sa=sin(a);
      const z=(spruce?3.15:3.48)+(height-(spruce?3.7:4.02))*u+r(-.32,.31);
      const origin=trunk(z);
      const rise=r(.3,.72)+u*.33,drop=r(.3,.57)*len*(spruce?1.16:1);
      const curve=len*r(-.18,.18),span=len*r(.22,.29),thick=(.14+len*.084)*r(.86,1.22);
      const load=r(.78,1.43),lum=r(.79,1.12)*(.81+.22*u);
      const pos=v=>{
        const run=v*len,bend=curve*v*v;
        return new V(origin.x+run*ca-bend*sa,origin.y+rise*v-drop*v*(2-v),origin.z+run*sa+bend*ca);
      };
      if(g.fine)g.limb([origin,pos(.44),pos(.82)],[.059,.033,.014],wood,4);
      g.frond(origin,a,len,rise,drop,span,thick,curve,load,dark,leaf,lum,true);
      // Two interleaved rows of sprays. Shorter and more upright shoots
      // at the crown, wider fans near the heavily loaded lower tiers.
      if(g.fine){
        for(const side of [-1,1]){
          g.spray(pos(.75),a+side*.23,.48*len,.10*len,side*.83,side<0?0:1,lum);
        }
      }
      const n=level<tiers-4 ? 9:6;
      for(let k=0;k<n;k++){
        const side=k%2 ? -1:1;
        const t=(k+r(.04,.77))/n*.82+.075;
        const lateral=r(.8,1.26);
        const reach=span*(1.38-t*.37)*r(.85,1.25);
        const d=a+side*lateral;
        const rise2=r(-.015,.32)+.10*u,drop2=r(.26,.62)*reach;
        const load2=r()<.14 ? 0:load*r(.74,1.22);
        const width=reach*r(.19,.33);
        if(!g.fine && (k%4<2 || level>tiers-4))continue;
        const base=pos(t);
        base.y-=thick*.13;
        g.frond(base,d,reach,rise2,drop2,width,thick*.65,0,load2,dark,leaf,lum,false);
        if(g.fine){
          const rng=forestRandom(seed+level*2777+j*391+k);
          for(let i=0;i<2;i++){
            const f=i===0 ? .31 : .47;
            const theta=d+(i===0?-1:1)*rng(.12,.59);
            const p=new V(base.x+cos(d)*reach*f,base.y+rise2*f-drop2*f*(2-f)-thick*.16,base.z+sin(d)*reach*f);
            const l=reach*rng(.71,1.04);
            const dip=l*rng(.09,.59);
            g.spray(p,theta,l,dip,(i===0?-1:1)*rng(.36,1.27),rng()>.56 || load2<.55 ? 1 : 0,lum);
          }
        }
      }
    }
  }
  g.limb([trunk(height-1.15),trunk(height-.52),trunk(height)],[.095,.18,.017],noonSnow,6);
}

function hardwood(g,spec){
  const {seed,height}=spec;
  const oak=spec.name==='oak', fork=spec.name==='fork';
  const wood=oak ? 0x6a534a:0xe3daca, twig=oak?0x684d43:0x665953;
  const main=forestRandom(seed);
  const lean=main(-.023,.024), phase=main(0,tau);
  const root=y=>new V(y*lean+.14*sin(.68*y),y,.12*sin(y*.35+phase));
  const split=fork?4.65:oak?3.7:9.1;
  const bark=oak?1:2;
  const baseY=[-2.5,0,.54,2.2,split];
  g.limb(baseY.map(root),[.365,.313,.245,.205,.175],wood,g.fine?10:6,bark);
  const leaders=fork?2:oak?3:1;
  const extend=(a,dir,r,y)=>new V(a.x+r*cos(dir),a.y+y,a.z+r*sin(dir));
  for(let n=0;n<leaders;n++){
    const leader=phase+tau*n/leaders;
    const top=height-.86-n*.44;
    const stem=y=>{
      if(y<=split)return root(y);
      const t=(y-split)/(top-split);
      const off=(oak?2.37:fork?1.94:.41)*t+.2*sin(7*t);
      return extend(root(y),leader,off,0);
    };
    const joints=[],radii=[];
    for(let k=0;k<8;k++){
      joints.push(stem(split+(top-split)*k/7));
      radii.push((fork ? .138 : oak ? .156 : .173)*(1-k/7)+.013);
    }
    g.limb(joints,radii,wood,g.fine?7:5,bark);
    const count=fork?12:oak?9:24;
    for(let j=0;j<count;j++){
      const r=forestRandom(seed+7103*n+4099*j);
      const u=(j+r(-.15,.5))/count;
      const start=(fork || oak) ? split+.12:3.64;
      const y=start+u*(top-start-.41);
      let a=j*2.39996+phase+r(-.42,.46)+leader;
      if(leaders>1 && cos(a-leader)<-.42)a=2*leader+PI-a;
      const spread=(oak?3.75:fork?3.18:4.14)*(1-.67*u)*r(.7,1.11);
      const rise=Math.min(height-y-.24,r(1.84,3.65)+u*.43);
      const joint=stem(y);
      const mid=extend(joint,a,spread*.46,rise*r(.22,.36));
      const end=extend(mid,a+r(-.46,.46),spread*.34,rise*.32);
      const last=extend(end,a+r(-.7,.7),spread*.18,rise*.34);
      const thick=r(.074,.108)*(1-.54*u);
      const tint=(!oak && u<.49) ? 0xa29788:twig;
      g.limb([joint,mid,end,last],[thick,thick*.68,thick*.42,.012],tint,g.fine?5:4,0,noonSnow);
      for(let k=0;k<5;k++){
        const turn=k%2?-1:1;
        const t=k*r(.108,.155)+.24;
        const p=t<.46 ? joint.clone().lerp(mid,t/.46) : t<.8 ?
          mid.clone().lerp(end,(t-.46)/.34):end.clone().lerp(last,(t-.8)/.2);
        const b=a+turn*r(.73,1.31);
        const len=r(.77,1.43)*(1.1-u*.42);
        const q=extend(p,b,len*.68,r(.33,.82));
        const e=extend(q,b+r(-.42,.58),len*.42,r(.51,1.15));
        if(g.fine)g.limb([p,q,e],[thick*.51,.024,.009],twig,4,0,shadeSnow);
        else g.limb([p,q,e],[thick*.55,.031,.013],twig,3);
        if(!g.fine)continue;
        const sprout=forestRandom(seed+n*2017+j*137+k*13);
        for(let m=0;m<5;m++){
          const j0=(m===0 ? p : q).clone().lerp(m===0 ? q : e,m===0 ? .53 : (m-1)*.254);
          const phi=b+(m%2 ? -1:1)*sprout(.56,1.67);
          const h=sprout(.28,.9);
          const tip=extend(j0,phi,sprout(.24,.60),h);
          const colour=sprout()<.22 ? 0xbbc4c9 : twig;
          g.limb([j0,tip],[.018,.007],colour,3);
          const bud=extend(j0.clone().lerp(tip,.64),phi+turn*1.18,.2,h*.56);
          g.twig(j0.clone().lerp(tip,.64),bud,.011,twig);
          g.twig(tip,extend(tip,phi+.65,.17,.27),.01,twig);
        }
      }
    }
  }
}

export function growTree(index,fine=true) {
  const spec=TREE_SPECIES[index];
  const g=new TreeGeometry(fine);
  if (index<3) hardwood(g,spec);
  else conifer(g,spec);
  return g.finish(spec.name+(fine?'-close':'-middle'));
}

// Compact stands of bent stems around the tree wells. They share the same
// branch generator and bark material as the upper canopy.
export function growUnderstory(patch) {
  const g=new TreeGeometry(false);
  const random=forestRandom(6041+patch*88);
  const colour=patch===1 ? 0x67493e:0x735740;
  const count=patch===1 ? 4:2;
  for(let j=0;j<count;j++){
    const a=tau*j/count+random(-.8,.8);
    const d=random(.64,1.5);
    const p=new V(cos(a)*d,-.18,sin(a)*d);
    const height=random(.36,1.04);
    for(let k=0;k<6;k++) {
      const dir=a+k*2.39996;
      const span=random(.23,.69);
      const q=p.clone().add(new V(cos(dir)*span*.51,height*.72,sin(dir)*span*.51));
      const e=p.clone().add(new V(cos(dir)*span,height*random(1,1.49),sin(dir)*span));
      const snow=random()<.53?shadeSnow:0;
      g.limb([p,q,e],[.029,.017,.005],colour,3,0,snow);
      for (const side of [-1,1]){
        const phi=dir+side*.94;
        const tip=q.clone().add(new V(cos(phi)*.24,height*.34,sin(phi)*.24));
        g.twig(q,tip,.016,snow || colour);
        if (patch===1 && random()>.5) {
          const bud=tip.clone().add(new V(.041,.064,.032));
          g.twig(tip,bud,.033,0xa56039);
        }
      }
    }
  }
  return g.finish('Winter understory '+patch);
}
