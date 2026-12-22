import * as THREE from '../vendor/three.module.min.js';

// One instanced contact pass plus one pooled wake for all nearby skiers.
export class NpcWake {
  constructor(group,count) {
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

    const slots=count*16;
    this.pos=new THREE.BufferAttribute(new Float32Array(slots*3),3).setUsage(THREE.DynamicDrawUsage);
    this.puffs=new THREE.BufferAttribute(new Float32Array(slots*2),2).setUsage(THREE.DynamicDrawUsage);
    this.life=new Float32Array(slots);
    this.speed=new Float32Array(slots*3);
    this.cursor=0;
    this.lastTail=Array.from({length:count},()=>new THREE.Vector3());
    this.tail=new THREE.Vector3();
    const buffer = new THREE.BufferGeometry();
    buffer.setAttribute('position',this.pos);
    buffer.setAttribute('puff',this.puffs);
    this.color={value:new THREE.Color(0xe5f4ff)};
    const snow = new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{tint:this.color},
      vertexShader:`
        attribute vec2 puff;
        varying float alpha;
        void main(){
          vec4 p=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*p;
          float size=360.*projectionMatrix[1][1]*puff.y/max(1.,-p.z);
          gl_PointSize=clamp(size,1.,76.);
          alpha=puff.x*smoothstep(.65,2.,-p.z)*smoothstep(.5,2.,size);
        }`,
      fragmentShader:`
        uniform vec3 tint;
        varying float alpha;
        void main() {
          vec2 uv=gl_PointCoord*2.-1.;
          float a=1.-smoothstep(0.,1.,dot(uv,uv));
          gl_FragColor=vec4(tint,alpha*a*a);
          #include <colorspace_fragment>
        }`,
    });
    this.points=new THREE.Points(buffer,snow);
    this.points.frustumCulled=false;
    this.points.renderOrder=3;
    group.add(this.points);
  }

  reset(){
    this.shadows.count=0;
    this.life.fill(0);
    for(const tail of this.lastTail) tail.set(0,0,0);
    this.puffs.array.fill(0);
    this.points.visible=false;
  }

  update(dt) {
    this.shadows.count=0;
    this.shadows.instanceMatrix.needsUpdate=true;
    let active=false;
    for(let i=0;i<this.life.length;i++){
      if(this.life[i]<=0) continue;
      const t=this.life[i]=Math.max(0,this.life[i]-dt);
      const j=i*3;
      this.pos.array[j]+=this.speed[j]*dt;
      this.pos.array[j+1]+=this.speed[j+1]*dt;
      this.pos.array[j+2]+=this.speed[j+2]*dt;
      this.speed[j+1]-=dt*3.4;
      this.puffs.setXY(i,1.57*t*t,(.96-t*1.07)*(.96+.18*Math.sin(i*2.73)));
      active ||= t>0;
    }
    this.points.visible=active;
    this.puffs.needsUpdate=this.pos.needsUpdate=true;
  }

  follow(ag,dt) {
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
    if(ag.hop>.025 || strength<.09) {
      previous.copy(tail);
      ag.emit=0;
      return;
    }
    const rate=dt*strength*54;
    ag.emit+=rate;
    while (ag.emit>=1) {
      ag.emit--;
      const i=this.cursor,j=i*3;
      this.cursor=(i+1)%this.life.length;
      const sign=Math.sign(c.roll);
      const edge=ag.isSki ? (i%2 ? .15 : -.15) : -sign*.116;
      const kick=sign*strength*(1.35+1.2*Math.sin(i*3.8));
      const lift=.49+strength*(.86+.48*Math.sin(i*1.37));
      const l=c.left, n=c.normal, f=c.forward;
      // Place each puff at its sub-frame crossing of the emission interval.
      // At 30 fps two emissions in one tick would otherwise form dotted lines.
      const a=ag.emit/rate;
      this.pos.setXYZ(i,tail.x+(previous.x-tail.x)*a+l.x*edge,
        tail.y+(previous.y-tail.y)*a+l.y*edge+.08,tail.z+(previous.z-tail.z)*a+l.z*edge);
      this.speed[j]=l.x*kick+n.x*lift;
      this.speed[j+1]=l.y*kick+n.y*lift;
      this.speed[j+2]=l.z*kick+n.z*lift;
      this.life[i]=.38+.12*Math.cos(i*3.37);
      this.puffs.setXY(i,.34,.43);
      this.points.visible=true;
    }
    previous.copy(tail);
  }
}
