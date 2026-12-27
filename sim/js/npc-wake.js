import {looseSnow} from './loose-snow.js';
import * as THREE from '../vendor/three.module.min.js';

// All forty skiers share the same three draws: contacts, dust and ice.
export class NpcWake {
  constructor(group,count,light,air) {
    const geo = new THREE.PlaneGeometry(1,1);
    geo.rotateX(-Math.PI/2);
    const mat = new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,
      vertexShader:`
        varying vec2 st;
        void main(){
          st=uv*2.-1.;
          gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        varying vec2 st;
        void main(){
          float shade = 1.-smoothstep(0.,1.,dot(st,st));
          gl_FragColor=vec4(.05,.097,.18,.42*shade*shade);
        }`,
    });
    this.shadows = new THREE.InstancedMesh(geo,mat,count);
    this.shadows.frustumCulled=false;
    this.shadows.renderOrder=2;
    this.shadows.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    group.add(this.shadows);
    this.transform=new THREE.Object3D();

    this.lastTail=Array.from({length:count},()=>new THREE.Vector3());
    this.tail=new THREE.Vector3();
    this.snow=looseSnow(group,light,air,count*30,count*18);
    this.serial=0;
  }

  reset(){
    this.shadows.count=0;
    this.snow.clear();
    this.serial=0;
    for(const tail of this.lastTail)tail.set(0,0,0);
  }

  update(dt){
    this.shadows.count=0;
    this.shadows.instanceMatrix.needsUpdate=true;
    this.snow.update(dt);
  }

  follow(ag,dt,distance,landed,density=1) {
    const c=ag.contact;
    const d=this.transform;
    d.position.copy(c.center).addScaledVector(c.normal,.018);
    d.quaternion.copy(c.ground);
    const scale=1/(1+ag.hop*.95);
    d.scale.set((ag.isSki?1.13:.91)*scale,1,2.36*scale);
    d.updateMatrix();
    this.shadows.setMatrixAt(this.shadows.count++,d.matrix);
    const previous=this.lastTail[ag.id];
    const tail=this.tail.copy(c.center).addScaledVector(c.forward,-.68);
    if (previous.distanceToSquared(tail)>2.25) previous.copy(tail);
    const strength=Math.min(1,Math.abs(c.roll)*3.4*ag.style.sprayScale);
    if(ag.hop>.025 || (!landed&&strength<.085)){
      previous.copy(tail);
      ag.emit=0;
      return;
    }
    const detail=1-THREE.MathUtils.smoothstep(distance,17,58);
    const rate=dt*strength*(63+264*detail)*density;
    ag.emit+=rate;
    const extra=landed?Math.ceil((14+21*detail)*density):0;
    const count=Math.floor(ag.emit);
    ag.emit-=count;
    const l=c.left,n=c.normal,f=c.forward;
    for(let k=0;k<count+extra;k++){
      const phase=(++this.serial*3.88322)%67;
      const impact=k>=count;
      const sign=impact?((k%2)*2-1):Math.sign(c.roll);
      const chip=detail>.02 && Math.sin(phase*2.73)<.75*detail-.56;
      const edge=ag.isSki?((this.serial%2 ? .154:-.154)-.049*sign):-.116*sign;
      const load=impact ? .72:strength;
      const kick=sign*load*(3.41+1.64*Math.sin(phase*5.79));
      const lift=(.43+load*(1.971+1.115*Math.sin(phase*1.37)))*(chip?1.29:1);
      const height=.043;
      const a=impact?0:(ag.emit+count-k-1)/rate;
      const shift=impact ? .659+.54*Math.cos(phase*2.6):.044;
      const x=tail.x+(previous.x-tail.x)*a+l.x*edge+n.x*height+f.x*shift;
      const y=tail.y+(previous.y-tail.y)*a+l.y*edge+n.y*height+f.y*shift;
      const z=tail.z+(previous.z-tail.z)*a+l.z*edge+n.z*height+f.z*shift;
      const vx=l.x*kick+n.x*lift,vy=l.y*kick+n.y*lift,vz=l.z*kick+n.z*lift;
      const flake=.5+.5*Math.cos(phase*.738);
      if(chip){
        this.snow.chips.add(x,y,z,vx,vy,vz,n,height,.008+.014*flake,.836,phase,.536+.21*flake,dt*a);
      }else{
        const radius=(.172+.229*flake)*(1.19-.19*detail);
        this.snow.dust.add(x,y,z,vx,vy,vz,n,height,radius,.369-.103*detail,phase,.456+.227*flake,dt*a);
      }
    }
    previous.copy(tail);
  }
}
