import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

const length = 1.111; // Distance from the gloved palm to the carbide tip.
const up = new THREE.Vector3(0,1,0);
const { clamp, smoothstep, lerp } = THREE.MathUtils;

let sharedPoleGeometry;
function poleGeometry() {
  const parts=[];
  const black=0x111e30, alloy=0xbad8e0, blue=0x176495, ice=0x2fe2d7;
  function piece(geometry, tint) {
    const geo=geometry.index ? geometry.toNonIndexed() : geometry;
    geo.deleteAttribute('uv');
    const c=new THREE.Color(tint);
    const color=new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count*3),3);
    for(let i=0;i<color.count;i++) color.setXYZ(i,c.r,c.g,c.b);
    geo.setAttribute('color',color);
    parts.push(geo);
  }
  function shaft(y0,y1,r0,r1,tint,n=12) {
    piece(new THREE.CylinderGeometry(r1,r0,y1-y0,n).translate(0,(y0+y1)*.5,0),tint);
  }
  // Lower spine, short metallic ferrule, shaft graphics and ice rings.
  shaft(-length,-1.076,.0021,.0041,alloy,8);
  shaft(-1.081,-.976,.006,.011,black);
  shaft(-.98,-.92,.008,.0074,alloy);
  shaft(-.92,-.657,.0074,.0081,blue);
  shaft(-.657,-.642,.0081,.0085,ice);
  shaft(-.642,-.632,.0085,.0084,alloy);
  shaft(-.632,-.399,.0084,.0094,black);
  shaft(-.399,-.311,.0094,.0096,ice);
  shaft(-.311,-.122,.0096,.0096,alloy);
  for(let i=0;i<4;i++) shaft(-.49+i*.019,-.48+i*.019,.0094,.0094,alloy);
  // Insulated contoured grip, retaining collar and loop.
  shaft(-.151,-.095,.013,.016,black);
  shaft(-.097,-.088,.017,.027,ice);
  shaft(-.088,-.076,.027,.023,blue);
  shaft(-.076,.067,.023,.021,black);
  shaft(.067,.083,.023,.029,black);
  shaft(.083,.093,.029,.021,ice);
  shaft(.093,.099,.021,.012,black);
  const path=new THREE.CatmullRomCurve3([
    [0,.065,-.018],[-.041,.044,-.054],[-.057,-.012,-.109],[-.046,-.059,-.12],
    [0,-.069,-.133],[.049,-.056,-.111],[.056,-.001,-.09],[.027,.05,-.052],[0,.068,-.019]
  ].map(arr=>new THREE.Vector3(...arr)));
  piece(new THREE.TubeGeometry(path,22,.0063,6,false),black);
  // Open spoked powder basket.
  const foot=-1.044;
  shaft(foot-.014,foot+.012,.013,.014,black);
  piece(new THREE.TorusGeometry(.041,.0053,6,20).rotateX(Math.PI/2).translate(0,foot,0),black);
  for(let i=0;i<4;i++){
    const spoke=new THREE.BoxGeometry(.079,.005,.007);
    spoke.rotateY(i*Math.PI/4).translate(0,foot,0);
    piece(spoke,i===1?ice:black);
  }
  return mergeGeometries(parts);
}

function poleState(arm) {
  return {
    arm, tip:new THREE.Vector3(), point:new THREE.Vector3(),
    direction:new THREE.Vector3(), grip:new THREE.Vector3(),
    lastDrop:0, initialized:false, clearance:0, planted:false, hit:false,
  };
}

export function fitPoles(rig, night) {
  if (!rig?.poleArms) return null;
  const root=rig.bones.board_root;
  const poles=rig.poleArms.map(poleState);
  const material=new THREE.MeshStandardMaterial({
    vertexColors:true,metalness:.23,roughness:.373,
  });
  material.onBeforeCompile = shader => {
    shader.uniforms.uNight=night;
    shader.fragmentShader='uniform float uNight;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight+=diffuseColor.rgb*(.16+.37*uNight);\n#include <opaque_fragment>'
    );
  };
  sharedPoleGeometry ??= poleGeometry();
  const mesh=new THREE.InstancedMesh(sharedPoleGeometry, material, poles.length);
  mesh.name='Alpine poles';
  mesh.frustumCulled=false;
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  root.add(mesh);

  const m=new THREE.Matrix4(), turn=new THREE.Quaternion();
  const forward=new THREE.Vector3(), normal=new THREE.Vector3(), flat=new THREE.Vector3();
  const axis=new THREE.Vector3(), unit=new THREE.Vector3(1,1,1);
  function update(world, phys, contact, dt) {
    root.updateWorldMatrix(true,false);
    const transform=root.matrixWorld;
    const surface=world.snowHeight || world.getHeight;
    const height=transform.getMaxScaleOnAxis();
    normal.copy(up).transformDirection(transform);
    const tuck=rig.smTuck*(1-rig.smAir);
    const ride=smoothstep(phys.speed,0,6);
    for(let i=0;i<poles.length;i++) {
      const p=poles[i], arm=p.arm, s=arm.side;
      const outside=Math.max(0,rig.smLean*s);
      p.grip.copy(arm.socket).applyMatrix4(transform);
      // At full inclination the outside hand crosses the centreline.
      // Sweep its basket out to clear the shin. In a tuck carry both
      // baskets high and nearly parallel to the fall line.
      const width=clamp(.349+.156*arm.inside+.438*outside+.225*arm.windup
          +.066*rig.smBrake+.171*rig.smAir+.095*tuck,.19,.93);
      forward.set(s*width,0,-Math.sqrt(1-width*width));
      flat.copy(forward).transformDirection(transform);
      const clear=(.091*ride+.081*arm.inside+.053*outside+.059*arm.release
          +.647*tuck+.148*rig.smBrake+.078*rig.landSquash)*(1-arm.touch);
      const airLift=rig.smAir*(.322+s*.103);
      const target=clamp(arm.socket.y+contact.lift-clear-airLift,.08,length-.018);
      let drop=p.initialized ? lerp(p.lastDrop,target,1-Math.exp(-dt*27)) : target;
      if(arm.touch>.01) drop=lerp(drop,target,arm.touch);
      function locate(down) {
        const run=Math.sqrt(Math.max(0,length*length-down*down));
        p.point.copy(p.grip).addScaledVector(flat,run*height).addScaledVector(normal,-down*height);
        return p.point.y-surface(p.point.x,p.point.z);
      }
      // Solve for pitch, never length. Re-sample at the new pole tip
      // because changing pitch also moves it along the slope.
      const attempt=phys.grounded && (arm.touch>.02 || ride<.46);
      const contactGap=clear*clamp(normal.y,.04,1);
      let gap=locate(drop);
      if(attempt) {
        const error=gap-contactGap;
        drop=clamp(drop+error*clamp(normal.y,.24,1)/height,-.39,length-.026);
      }
      // Limit angular travel towards the snow. This prevents a tip
      // snapping through an almost vertical pose just after a jump.
      if (p.initialized) {
        const last=Math.asin(clamp(p.lastDrop/length,-1,1));
        const aim=Math.asin(clamp(drop/length,-1,1));
        drop=length*Math.sin(clamp(aim,last-dt*6.8,last+dt*5.9));
      }
      gap=locate(drop);
      if (gap<0) {
        // A concave bump can sit above the local contact tangent.
        // Bracket a clear position even if this spans two triangles.
        let hi=drop, lo=Math.max(-length+.005,hi+Math.min(-.027,gap*1.5));
        for (let n=0; n<5 && locate(lo)<0; n++) {
          lo=Math.max(-length+.005,lo-.086*(1<<n));
        }
        for(let n=0;n<10;n++) {
          const mid=(lo+hi)*.5;
          if(locate(mid)<0) hi=mid;
          else lo=mid;
        }
        drop=lo;
        gap=locate(drop);
      }
      p.lastDrop=drop;
      p.initialized=true;
      p.clearance=gap;
      const contactNow=phys.grounded && arm.touch>.76 && gap<.017;
      p.hit=contactNow && !p.planted;
      p.planted=contactNow;
      p.tip.copy(p.point);
      const run=Math.sqrt(Math.max(0,length*length-drop*drop));
      p.direction.copy(forward).multiplyScalar(run).addScaledVector(up,-drop);
      axis.copy(p.direction).normalize().negate();
      turn.setFromUnitVectors(up,axis);
      mesh.setMatrixAt(i,m.compose(arm.socket,turn,unit));
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
  return {
    mesh, poles, update,
    reset() { for (const p of poles) p.initialized=p.planted=p.hit=false; },
  };
}
