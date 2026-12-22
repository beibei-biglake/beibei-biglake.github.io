import * as THREE from '../vendor/three.module.min.js';

const glow = {
  transparent:true, blending:THREE.AdditiveBlending, depthWrite:false, toneMapped:false,
};

// Perceptual bloom for the four LED panels in the GLB (one point batch).
// Keep the depth test so a tree, ridge, or a skier can cover the emitter.
function lampBloom(poles,uSnowfall) {
  const positions=[],directions=[];
  for (const p of poles) {
    const s=Math.sin(p.yaw), c=Math.cos(p.yaw);
    for(const k of [-3,-1,1,3]){
      const x=k*.44;
      positions.push(p.lampX+c*x,p.lampY+.04*Math.abs(k),p.lampZ-s*x);
      directions.push(s*.82,-.57,c*.82);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('aim',new THREE.Float32BufferAttribute(directions,3));
  return new THREE.Points(geo,new THREE.ShaderMaterial({
    ...glow,
    uniforms:{uSnowfall},
    vertexShader:`
      uniform float uSnowfall;
      attribute vec3 aim;
      varying float power;
      void main() {
        vec3 sight=cameraPosition-position;
        float d=max(1.,length(sight));
        float direct=clamp(dot(aim,sight/d),0.,1.);
        power=(.22+.56*direct+.39*direct*direct)*(1.-smoothstep(300.,1200.,d));
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
        float haze=d*.00158*uSnowfall*uSnowfall;
        power*=(1.+uSnowfall*.36)*exp(-haze*haze);
        gl_PointSize=clamp((3450.+1620.*uSnowfall)/d,5.,244.);
      }`,
    fragmentShader:`
      varying float power;
      void main() {
        vec2 uv=abs(gl_PointCoord*2.-1.);
        float r=length(uv);
        float glint=exp(-uv.y*75.-uv.x*3.6);
        float halo=.18*exp(-r*4.4)+.52*exp(-r*r*51.);
        float flare=.67*exp(-r*r*370.)+.19*glint;
        gl_FragColor=vec4(mix(vec3(1.,.78,.51),vec3(1.,.97,.91),exp(-r*5.)),
          (halo+flare)*power*(1.-smoothstep(.75,1.,r)));
      }`,
  }));
}

// Cross sections along the actual lamp-to-snow axis, expanded perpendicular
// to the camera in the vertex shader. All cones share one mesh.
function lightShafts(poles,uSnowfall) {
  const positions=[], coords=[], axes=[], faces=[];
  const segments=10;
  for (const p of poles) {
    const dx=p.poolX-p.lampX, dy=p.poolY-p.lampY, dz=p.poolZ-p.lampZ;
    for (let j=0;j<=segments;j++) {
      const i=positions.length/3, u=j/segments;
      for (const side of [-1,1]) {
        positions.push(p.lampX,p.lampY,p.lampZ);
        axes.push(dx,dy,dz);
        coords.push(side,u);
      }
      if (j) faces.push(i-2,i-1,i, i,i-1,i+1);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('axis',new THREE.Float32BufferAttribute(axes,3));
  geo.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2));
  geo.setIndex(faces);
  const mat=new THREE.ShaderMaterial({
    ...glow, side:THREE.DoubleSide,
    uniforms:{uSnowfall},
    vertexShader:`
      uniform float uSnowfall;
      attribute vec3 axis;
      varying vec3 beam;
      void main(){
        vec3 dir=normalize(axis);
        vec3 sight=cameraPosition-position;
        vec3 edge=cross(dir,normalize(sight));
        float face=length(edge);
        vec3 offset=edge/max(.04,face)*uv.x*(1.05+uv.y*12.);
        vec3 p=position+axis*uv.y+offset;
        float dist=length(sight);
        beam=vec3(uv, smoothstep(.07,.40,face)*(1.-smoothstep(85.,310.,dist)));
        beam.z*=1.+1.06*uSnowfall;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      varying vec3 beam;
      void main(){
        float fall=exp(-beam.y*2.5)*(1.-smoothstep(.5,1.,beam.y));
        float haze=exp(-3.8*beam.x*beam.x);
        float start=smoothstep(.0,.032,beam.y);
        gl_FragColor=vec4(1.,.876,.678, .38*fall*start*haze*beam.z);
      }`,
  });
  mat.forceSinglePass=true;
  const mesh=new THREE.Mesh(geo,mat);
  mesh.frustumCulled=false;
  return mesh;
}

// Sub-pixel lights follow surveyed lift approaches and the low terminal
// areas. Cull them up close, where individual buildings can be resolved.
function valleyLights(world,uSnowfall) {
  const positions=[], colors=[];
  let seed=1502;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const terminals=[];
  function add(x,z,h,lit) {
    positions.push(x,world.getHeight(x,z)+h,z);
    const k=random();
    colors.push(lit,k<.8 ? .68: .92,k<.8 ? .33:.88);
  }
  for(const lift of world.lifts) {
    const points=lift.points;
    if(!points?.length) continue;
    const bottom=points[0][1]<points.at(-1)[1]?points[0]:points.at(-1);
    const [x,y,z]=bottom;
    for(const [px,py,pz] of points) {
      if (py<810) add(px,pz,8,.77);
    }
    if(y>660 || terminals.some(([a,b])=>Math.hypot(a-x,b-z)<88)) continue;
    terminals.push([x,z]);
    for(let row=0;row<9;row++){
      const offsetX=(random()-.5)*170, offsetZ=(random()-.5)*155;
      const count=3+Math.floor(random()*8);
      for(let j=0;j<count;j++) {
        const wx=x+offsetX+j*6, wz=z+offsetZ+j*1.3;
        if(Math.abs(world.getHeight(wx,wz)-y)<24 && random()>.17)
          add(wx,wz,5+row%3*2,.72+.28*random());
      }
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('lamp',new THREE.Float32BufferAttribute(colors,3));
  const mat=new THREE.ShaderMaterial({
    ...glow,
    uniforms:{uSnowfall},
    vertexShader:`
      uniform float uSnowfall;
      attribute vec3 lamp;
      varying vec4 tint;
      void main(){
        vec4 p=viewMatrix*vec4(position,1.);
        float d=-p.z;
        tint=vec4(lamp, smoothstep(140.,420.,d)*(1.-smoothstep(1700.,3600.,d)));
        float optical=d*.00156*uSnowfall*uSnowfall;
        tint.a*=exp(-optical*optical);
        gl_PointSize=clamp(8.-d*.0025,2.,7.);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec4 tint;
      void main(){
        vec2 v=gl_PointCoord-.5;
        float r2=dot(v,v);
        gl_FragColor=vec4(tint.rgb,tint.a*(exp(-96.*r2)+.23*exp(-14.*r2)));
      }`,
  });
  return new THREE.Points(geo,mat);
}

// A small volume of ice crystals is fixed in world space. Wrap around
// the camera only beyond its fade range, so flakes cannot stick to the lens.
function iceCrystals(lightMap,uSnowfall) {
  const data=[];
  let seed=471;
  for(let j=0;j<1650;j++) {
    for(let i=0;i<3;i++)data.push(36*((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(data,3));
  const material=new THREE.ShaderMaterial({
    ...glow,
    uniforms:{uSnowfall,time:{value:0},lightMap:{value:lightMap.tex},area:{value:lightMap.uv}},
    vertexShader:`
      uniform float time,uSnowfall;
      varying vec3 grain;
      void main(){
        float seed=fract(position.x*.61+position.y*3.55);
        vec3 offset=vec3(.51,-.43-seed*.36,.11)*time;
        offset.x+=sin(time*.6+position.z)*.44;
        vec3 delta=mod(position+offset-cameraPosition+18.,36.)-18.;
        vec3 world=cameraPosition+delta;
        vec4 view=viewMatrix*vec4(world,1.);
        float d=length(delta);
        float flash=pow(max(0.,cos(time*3.4+seed*59.)),6.);
        grain=vec3(world.xz,smoothstep(1.8,4.8,d)*(1.-smoothstep(9.,17.,d))*(.33+.61*flash));
        grain.z*=1.-.83*uSnowfall;
        gl_PointSize=clamp(19./max(1.,d)+seed*1.2,1.,5.);
        gl_Position=projectionMatrix*view;
      }`,
    fragmentShader:`
      varying vec3 grain;
      uniform vec4 area;
      uniform sampler2D lightMap;
      void main(){
        float lamp=texture2D(lightMap,(grain.xy-area.xy)*area.zw).r;
        float disc=1.-smoothstep(.03,.5,length(gl_PointCoord-.5));
        gl_FragColor=vec4(.98,.97,.93,disc*grain.z*(.05+.83*lamp));
      }`,
  });
  const pts=new THREE.Points(geo,material);
  pts.frustumCulled=false;
  return pts;
}

export function addResortNight(group,world,poles,map,uSnowfall={value:0}) {
  const ice=iceCrystals(map,uSnowfall);
  group.add(lampBloom(poles,uSnowfall),lightShafts(poles,uSnowfall),valleyLights(world,uSnowfall),ice);
  return {
    update(dt) {
      if (group.visible) ice.material.uniforms.time.value+=dt;
    },
    setDetail(dense) { ice.visible=dense; },
  };
}
