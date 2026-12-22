import * as T from '../vendor/three.module.min.js';

const {clamp,radToDeg,degToRad}=T.MathUtils;
const v=()=>new T.Vector3();
const arc=Math.PI*(3-Math.sqrt(5));

export const formats=[
  ['原幅',0],['横幅 3:2',1.5],['宽屏 16:9',16/9],['方形 1:1',1],
  ['竖幅 4:5',.8],['竖屏 9:16',9/16],
];
export function photoSize(aspect,longSide,maxPixels=8400000){
  const height=Math.min(longSide/Math.max(1,aspect),Math.sqrt(maxPixels/aspect));
  return [Math.max(1,Math.round(height*aspect)),Math.max(1,Math.round(height))];
}

const offset=v(),forward=v(),right=v(),up=v();

// The mirrored face shield is a skinned surface. Its centroid stays in
// front of the helmet on a hard carve and follows the head through grabs.
export function visorCenter(rig){
  const mesh=rig?.skinnedMesh;
  const kit=mesh?.geometry.attributes._kit;
  if(!kit||!rig.winterKit)return null;
  const center=v(),p=v();
  let count=0;
  for(let i=0;i<kit.count;i++){
    if(Math.round(255*kit.getX(i))!==5)continue;
    mesh.getVertexPosition(i,p);
    center.add(p);
    count++;
  }
  return count?center.multiplyScalar(1/count).applyMatrix4(mesh.matrixWorld):null;
}
const focalLength=(fov,aspect)=>18/Math.tan(degToRad(fov/2))/Math.max(1,aspect);

// The origin stays on the optical axis. Lens shift changes the composition
// without tilting the horizon or moving the subject off the focal plane.
export class PhotoLens{
  constructor(world){
    this.world=world;
    this.target=v();
    this.subject=v();
    this.source=new T.PerspectiveCamera();
    this.camera=new T.PerspectiveCamera();
    this.shift=new T.Vector2();
  }
  open(source,subject,{heading=0,scale=1,seat=false,rider=false,targets=null}={}){
    this.source.copy(source);
    this.subject.copy(subject);
    this.heading=heading;
    this.seat=seat;
    this.rider=rider;
    this.targets=targets;
    this.focusMode=targets?0:2;
    this.scale=scale;
    this.tilt=0;
    this.focusScale=1;
    this.preset(0);
  }
  preset(index){
    const {source,scale}=this;
    this.index=index;
    this.shift.set(0,0);
    this.focusScale=1;
    this.tilt=0;
    const start=source.position;
    const axis=source.getWorldDirection(forward);
    const along=offset.subVectors(this.subject,start).dot(axis);
    if(index===0||this.seat){
      // The score card and tour heading use lens shift. Drop their offsets
      // and the UI-specific zoom when the full image is available.
      this.target.copy(start).addScaledVector(axis,Math.max(.45,along));
      if(this.seat)this.target.copy(start);
      offset.copy(axis).negate();
      this.radius=this.seat?0:Math.max(.45,along);
      this.yaw=Math.atan2(offset.x,offset.z);
      this.elevation=Math.asin(clamp(offset.y,-1,1));
      const original=source.view?.enabled?source.fov:source.getEffectiveFOV();
      this.mm=focalLength(original,source.aspect);
      if(this.seat&&index>0){
        const yaw=[0,.84,-.86,Math.PI][index];
        this.yaw+=yaw;
        this.elevation=0;
        this.mm=17;
      }
    }else{
      this.target.copy(this.subject);
      const action=this.rider;
      this.radius=scale*(action?[0,4.82,6.64,10.81]:[0,.79,.98,1.34])[index];
      this.elevation=action?[0,-.067,.116,.765][index]:[0,-.069,.164,.387][index];
      this.yaw=this.heading+(action?[0,.714,-1.216,2.68]:[0,.08,-.49,.57])[index];
      this.mm=(action?[0,37,46,41]:[0,35,32,32])[index];
    }
    this.mm=clamp(this.mm,8,135);
  }
  rotate(x,y){
    const reach=clamp(42/this.mm,.4,1.4);
    this.yaw+=x*reach;
    this.elevation=clamp(this.elevation+y*reach,-1.26,1.42);
  }
  pan(x,y){
    this.shift.x=clamp(this.shift.x+x,-.48,.48);
    this.shift.y=clamp(this.shift.y+y,-.48,.48);
  }
  magnify(delta){
    this.mm=clamp(this.mm*Math.exp(delta),8,135);
  }
  // Match the long edge of a 36 mm sensor. Retain space for poles when
  // switching to a 9:16 portrait, with a free zoom range for close-ups.
  prepare(aspect){
    const camera=this.camera;
    const {target,radius,elevation,yaw}=this;
    const reach=radius*Math.cos(elevation);
    offset.set(reach*Math.sin(yaw),radius*Math.sin(elevation),reach*Math.cos(yaw));
    const eye=camera.position.copy(target).add(offset);
    if(this.seat){
      forward.set(-Math.cos(elevation)*Math.sin(yaw),-Math.sin(elevation),-Math.cos(elevation)*Math.cos(yaw));
      camera.lookAt(offset.copy(eye).add(forward));
    }else{
      const height=this.world.snowHeight(eye.x,eye.z);
      eye.y=Math.max(height+.274,eye.y);
      camera.lookAt(target);
    }
    camera.rotateZ(degToRad(this.tilt));
    const mm=this.mm;
    camera.fov=radToDeg(2*Math.atan(18/Math.max(1,aspect)/mm));
    camera.aspect=aspect;
    camera.zoom=1;
    camera.near=this.seat ? .049 : .132;
    camera.far=this.source.far;
    camera.clearViewOffset();
    camera.updateMatrixWorld(true);
    camera.getWorldDirection(forward);
    const manual=this.focusMode===2;
    const spot=this.targets?.[this.focusMode]||this.subject;
    const range=this.seat?1.65:offset.subVectors(spot,eye).dot(forward);
    this.focus=clamp((manual?this.focusScale:1)*range,.48,1600);
    return this;
  }
  // Trace a thin lens. Translate both the camera and its image plane, so
  // every ray to an object at the chosen distance lands on the same pixel.
  sample(camera,w,h,i=0,count=1,fstop=0){
    camera.copy(this.camera);
    let x=0,y=0;
    if(i>0&&count>1&&fstop>0){
      const radius=this.mm*.0005/fstop*Math.sqrt((i-.5)/(count-1));
      const theta=i*arc;
      x=Math.cos(theta)*radius;
      y=Math.sin(theta)*radius;
      right.set(1,0,0).applyQuaternion(camera.quaternion);
      up.set(0,1,0).applyQuaternion(camera.quaternion);
      camera.position.addScaledVector(right,x).addScaledVector(up,y);
    }
    const scale=h/(2*this.focus*Math.tan(degToRad(camera.fov/2)));
    camera.setViewOffset(w,h,-this.shift.x*w-x*scale,-this.shift.y*h+y*scale,w,h);
    camera.updateMatrixWorld(true);
  }
}
