import { platformHeight } from './platform-cut.js';
import * as THREE from '../vendor/three.module.min.js';

// Render-only. Physics and replay positions remain in the original heightfield.
// Bucket the triangles of each raised piste once. Intersections use the visible
// (upper) surface, not whichever trail happened to be loaded first.
export function snowHeightSampler(world, geometry, gridStep) {
  const v = geometry.attributes.position.array, idx = geometry.index.array;
  const buckets = new Map();
  const cell = 8, half = world.manifest.worldSizeM / 2;
  const key = (i, j) => i * 65536 + j;
  for (let t = 0; t < idx.length; t += 3) {
    const a = 3 * idx[t], b = 3 * idx[t + 1], c = 3 * idx[t + 2];
    const left = Math.floor(Math.min(v[a], v[b], v[c]) / cell);
    const right = Math.floor(Math.max(v[a], v[b], v[c]) / cell);
    const near = Math.floor(Math.min(v[a+2], v[b+2], v[c+2]) / cell);
    const far = Math.floor(Math.max(v[a+2], v[b+2], v[c+2]) / cell);
    for (let i = left; i <= right; i++) for (let j = near; j <= far; j++) {
      const id = key(i, j);
      if (!buckets.has(id)) buckets.set(id, []);
      buckets.get(id).push(t);
    }
  }
  return (x, z) => {
    // Match terrain.js's two triangles per quad, including quality changes.
    const step = gridStep();
    let y=platformHeight(world,x,z,terrainHeight(world,x,z,step,half),true);
    const bucket = buckets.get(key(Math.floor(x/cell), Math.floor(z/cell)));
    if (!bucket) return y;
    for (const t of bucket) {
      const a = 3 * idx[t], b = 3 * idx[t+1], c = 3 * idx[t+2];
      const bx = v[b]-v[a], bz = v[b+2]-v[a+2], cx = v[c]-v[a], cz = v[c+2]-v[a+2];
      const det = bx*cz - bz*cx;
      if (det >= -1e-8) continue; // back-facing or degenerate
      const dx = x-v[a], dz = z-v[a+2];
      const s = (dx*cz - dz*cx) / det, r = (dz*bx - dx*bz) / det;
      if (s < -1e-6 || r < -1e-6 || s+r > 1.000001) continue;
      y = Math.max(y, v[a+1] + (v[b+1]-v[a+1])*s + (v[c+1]-v[a+1])*r);
    }
    return y;
  };
}

export function terrainHeight(world,x,z,step,half=world.manifest.worldSizeM/2){
  const sample=world.renderHeight||world.getHeight;
  const x0 = Math.floor((x + half) / step) * step - half;
  const z0 = Math.floor((z + half) / step) * step - half;
  const u = (x - x0) / step, w = (z - z0) / step;
  const bY = sample(x0 + step, z0), cY = sample(x0, z0 + step);
  const original=u + w <= 1
    ? sample(x0, z0) * (1-u-w) + bY*u + cY*w
    : sample(x0+step, z0+step) * (u+w-1) + bY*(1-w) + cY*(1-u);
  const detail=step===8?world.banks:world.shoulders?.step===step?world.shoulders:null;
  const y=detail?detail.altitude(x,z,original):original;
  return platformHeight(world,x,z,y);
}

const up = new THREE.Vector3(0, 1, 0);
export class SnowContact {
  constructor() {
    this.normal = up.clone();
    this.forward = new THREE.Vector3();
    this.left = new THREE.Vector3();
    this.basis = new THREE.Matrix4();
    this.ground = new THREE.Quaternion();
    this.center = new THREE.Vector3();
    this.target = new THREE.Vector3();
    this.reset();
  }

  reset() {
    this.fresh = true;
    this.roll = this.skid = this.impact = this.drop = this.slide = 0;
    this.spin = this.landingYaw = this.settleTime = this.fall = this.sag = 0;
    this.side = 1;
    this.wasGrounded = true;
  }

  update(p, world, dt, articulated = false) {
    const height = world.snowHeight || world.getHeight;
    const {x,z} = p.pos;
    const ski = p.boardType === 'ski', grounded = p.grounded;
    const fresh = this.fresh || Math.hypot(x-this.center.x,z-this.center.z) > 8;
    const filter = rate => fresh ? 1 : 1 - Math.exp(-rate * dt);
    const pressure = THREE.MathUtils.clamp(p.speed / 5, 0, 1);
    const lean = p.leanAngle;
    // Latch the braking side at low lean, so the board cannot flip through
    // the fall line as the turn relaxes and the control crosses zero.
    if (Math.abs(lean) > 0.11 && p.brakeAmount < 0.25) this.side = Math.sign(lean);
    const braking = grounded ? p.brakeAmount * pressure : 0;
    const yawTarget = -this.side * braking * (ski ? 0.29 : 0.94);
    this.skid += (yawTarget - this.skid) * filter(10);
    // The physical board keeps its landing direction. Small residual twists
    // are absorbed over a short settling window, while a deliberate 180° or
    // larger airborne rotation is discarded instead of being replayed on the
    // snow as a forced turn.
    if (fresh) this.spin = this.landingYaw = this.settleTime = 0;
    if (!grounded) {
      this.spin = p.airSpinAngle;
      this.settleTime = 0;
    } else {
      if (!this.wasGrounded) {
        // Physics clears airSpinAngle in the same fixed step that marks the
        // landing. Keep the last airborne contact spin as a fallback so a
        // small twist can settle naturally instead of disappearing in one
        // frame. Large rotations are still discarded below.
        const landingAngle = Math.abs(p.airSpinAngle || 0) > .001 ? p.airSpinAngle : this.spin;
        const wrapped = Math.atan2(Math.sin(landingAngle || 0), Math.cos(landingAngle || 0));
        this.landingYaw = Math.abs(wrapped) < .88 ? wrapped : 0;
        this.settleTime = 0;
      }
      this.settleTime += dt;
      this.landingYaw *= Math.exp(-14 * dt);
      this.spin = this.landingYaw;
    }
    this.fall += ((p.crashTimer > 0 ? 1 : 0)-this.fall)*filter(p.crashTimer > 0 ? 17 : 8);
    this.slide+=((p.boxSlide||0)-this.slide)*filter(24);
    const yaw = p.heading + this.spin + this.skid + this.slide*1.416;
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const y = height(x,z);
    this.air = grounded ? 0 : Math.max(0,p.pos.y-(world.supportHeight||world.getHeight)(x,z));
    this.center.set(x,y,z);
    // Fit the support plane through nose and tail, and sample across the
    // edge pair. The terrain grid is rarely aligned with the direction of travel.
    const length = ski ? .72 : .62;
    const width = ski ? .215 : .155;
    const tail = height(x-sin*length,z-cos*length);
    const nose = height(x+sin*length,z+cos*length);
    const across = (height(x-cos*width,z+sin*width) - height(x+cos*width,z-sin*width))/(2*width);
    const along = (tail-nose)/(2*length);
    this.target.set(along*sin+across*cos,1,along*cos-across*sin).normalize();
    // On concave joins take up the gap between a straight deck and a bent surface.
    const gap = THREE.MathUtils.clamp((tail+nose)*.5-y,0,.06);
    this.sag += (gap-this.sag)*filter(32);
    // Clear the steep backside of a take-off without pitching the
    // airborne board down to match an edge it is no longer riding.
    if(!grounded)this.target.lerp(up,THREE.MathUtils.smoothstep(this.air,.03,.39)).normalize();
    this.normal.lerp(this.target,filter(grounded?34:14)).normalize();
    this.forward.set(sin, -(this.normal.x*sin + this.normal.z*cos) / this.normal.y, cos).normalize();
    this.left.crossVectors(this.normal,this.forward).normalize();
    this.ground.setFromRotationMatrix(this.basis.makeBasis(this.left,this.normal,this.forward));
    const rollTarget = grounded ? lean*(ski ? (articulated ? 0.66 : 0.22) : 0.73)*(1-0.64*braking)
      + this.side*braking*(ski ? 0.04 : 0.21) : lean*0.26;
    this.roll += (rollTarget - this.roll)*filter(21);
    this.edge = Math.sign(this.roll) * Math.min(1,Math.abs(this.roll)*8);
    this.brake = braking;
    this.impact = !fresh && grounded && !this.wasGrounded ? THREE.MathUtils.clamp(this.drop/7,0.24,1) : 0;
    this.drop = grounded ? 0 : -p.vel.dot(this.normal);
    this.wasGrounded = grounded;
    this.fresh = false;
    // Support the downhill edge, not the middle of the base.
    this.lift = (ski ? (articulated && grounded ? 0.058 : 0.205) : 0.145)*Math.abs(Math.sin(this.roll)) + .008 + this.sag*this.normal.y;
  }
}
