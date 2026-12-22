import * as THREE from '../vendor/three.module.min.js';

// Each strip quad is independent. Wrapping the buffer, lifting off or rewinding
// must never draw a long connector back to the previous track.
export class TrailRibbon {
  constructor(scene, contact, world, capacity = 720, imprints=null) {
    this.imprints=imprints;
    this.contact = contact;
    this.height = world.snowHeight || world.getHeight;
    this.capacity = capacity;
    this.lastPos = new THREE.Vector3();
    this.ends = [new Float32Array(9), new Float32Array(9)];
    this.next = new Float32Array(9);
    const geo = this.geometry = new THREE.BufferGeometry();
    const indices = new Uint16Array(capacity * 6);
    for (let i=0; i<capacity; i++) {
      const j = i*4;
      indices.set([j,j+1,j+2, j+1,j+3,j+2],i*6);
    }
    geo.setIndex(new THREE.BufferAttribute(indices,1));
    this.positions = new THREE.BufferAttribute(new Float32Array(capacity*12),3).setUsage(THREE.DynamicDrawUsage);
    this.detail = new THREE.BufferAttribute(new Float32Array(capacity*16),4).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position',this.positions);
    geo.setAttribute('track',this.detail);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        trough: {value:new THREE.Color()}, ridge: {value:new THREE.Color()},
        gain:{value:1}, distanceNow:{value:0}, fadeRange:{value:70},
      },
      vertexShader: `
        attribute vec4 track;
        varying vec4 vTrack;
        void main(){
          vTrack = track;
          gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader: `
        varying vec4 vTrack;
        uniform vec3 trough, ridge;
        uniform float gain, distanceNow, fadeRange;
        void main(){
          float fade = 1.-smoothstep(0.55*fadeRange,fadeRange,distanceNow-vTrack.y);
          float powder = vTrack.w;
          float noise = sin(vTrack.y*21.+sin(vTrack.y*13.))*(.035+powder*.04);
          float u = vTrack.x*2.-1.+noise;
          float rim = 1.-smoothstep(.035,.22+.14*powder,abs(abs(u)-.74));
          float edge = 1.-smoothstep(.02,.32,abs(u+.39));
          float valley = 1.-smoothstep(.22,.83,abs(u));
          float groomed = .38*valley+.57*edge+.95*rim;
          float loose = .71*valley+.11*edge+.53*rim;
          float a = mix(groomed,loose,powder)*vTrack.z*fade;
          gl_FragColor = vec4(mix(trough,ridge,rim), a*gain*(.88+noise*3.));
          #include <colorspace_fragment>
        }`,
      transparent:true, depthWrite:false, side:THREE.DoubleSide,
      polygonOffset:true, polygonOffsetFactor:-1.25, polygonOffsetUnits:-3,
    });
    this.material.forceSinglePass = true;
    const mesh = new THREE.Mesh(geo,this.material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 1;
    scene.add(mesh);
    this.clear();
    this.setLight('day');
  }

  setLight(mode) {
    const u = this.material.uniforms;
    u.trough.value.setHex(mode==='night' ? 0x0e1834 : mode==='morning' ? 0x716488 : 0x456289);
    u.ridge.value.setHex(mode==='night' ? 0x869dc3 : mode==='morning' ? 0xffe8d6 : 0xf7fcff);
  }

  clear() {
    this.imprints?.clear();
    this.count = this.cursor = this.distance = 0;
    this.link = false;
    this.recovery=0;
    this.geometry.setDrawRange(0,0);
    this.material.uniforms.distanceNow.value = 0;
  }

  append(prev, x, z, rx, rz, halfWidth, strength) {
    const next = this.next;
    for (let s=0; s<2; s++) {
      const w = (2*s-1)*halfWidth;
      const px = x+rx*w, pz = z+rz*w;
      next[3*s] = px;
      next[3*s+1] = this.height(px,pz)+0.009;
      next[3*s+2] = pz;
    }
    next[6] = this.distance;
    next[7] = this.link ? strength : 0;
    next[8] = this.powder;
    if (this.link) {
      const k = this.cursor*4;
      for (let j=0; j<4; j++) {
        const row = j<2 ? prev : next, offset = (j%2)*3;
        this.positions.setXYZ(k+j, row[offset], row[offset+1], row[offset+2]);
        this.detail.setXYZW(k+j,j%2,row[6],row[7],row[8]);
      }
      this.cursor = (this.cursor+1)%this.capacity;
      this.count = Math.min(this.count+1,this.capacity);
      this.geometry.setDrawRange(0,this.count*6);
      this.positions.needsUpdate = this.detail.needsUpdate = true;
    }
    prev.set(next);
  }

  update(phys) {
    const c = this.contact, ski = phys.boardType==='ski';
    if (this.board !== phys.boardType) {
      this.clear();
      this.board = phys.boardType;
      this.material.uniforms.fadeRange.value = ski ? 46 : 80;
    }
    this.material.uniforms.gain.value=this.imprints?.target ? .47 : 1;
    // The last recorded point can be more than eight metres away after
    // a jump. A detached stroke already has a gap in it.
    const d=c.center.distanceTo(this.lastPos);
    if(this.link&&d>8)this.clear();
    if(phys.grounded&&c.impact>0){
      this.recovery=Math.abs(c.spin)>.59?c.impact:0;
      this.imprints?.impact(c,ski,phys.inPowderZone,c.impact);
    }else if(this.recovery>0){
      // A rotating landing scuffs a fan into the snow as the board rights
      // itself. Short, fading prints meet the two continuous edges again.
      const force=this.recovery*(1-THREE.MathUtils.smoothstep(c.settleTime,.027,.197));
      if(!phys.grounded||force<.075||Math.abs(c.spin)<.167)this.recovery=0;
      else this.imprints?.impact(c,ski,phys.inPowderZone,.76*force);
    }
    if (!phys.grounded || phys.onBox || phys.crashTimer>0 || Math.abs(c.spin)>.76) {
      this.link = false;
      this.imprints?.detach(-1);
      return;
    }
    this.imprints?.player(phys,c);
    if (this.link && d<0.19) return;
    this.distance += Math.min(d, 2);
    this.material.uniforms.distanceNow.value = this.distance;
    this.lastPos.copy(c.center);
    const rx = c.left.x, rz = c.left.z;
    const x = c.center.x - c.forward.x*0.54;
    const z = c.center.z - c.forward.z*0.54;
    const carve = Math.min(1,Math.abs(c.roll)*2.5);
    const brake = c.brake;
    this.powder = phys.inPowderZone ? 1 : 0;
    const strength = 0.45 + 0.33*carve + 0.16*brake;
    if (ski) {
      for (let i=0; i<2; i++) {
        const off = (i===0 ? 0.154 : -0.154)-c.edge*0.049;
        this.append(this.ends[i],x+rx*off,z+rz*off,rx,rz,0.059+0.064*brake+0.024*this.powder,strength);
      }
    } else {
      const off = -c.edge*0.12*(1-brake);
      this.append(this.ends[0],x+rx*off,z+rz*off,rx,rz,0.142-0.070*carve+0.22*brake+0.077*this.powder,strength);
    }
    this.link = true;
  }
}
