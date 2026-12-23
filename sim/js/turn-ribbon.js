import * as THREE from '../vendor/three.module.min.js';
import {turnSample} from './piste-joins.js';

export const wayColors={easy:0x53efb6,intermediate:0x49cdff,advanced:0xff7968,powder:0xffbd63,park:0xc493ff};
const vertexShader=`
  varying vec2 paint;
  void main(){
    paint=uv;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
  }
`;

// Distances in metres. The paint stays anchored as the camera turns. Only
// light travels down the arrows, so they still indicate direction at rest.
const fragmentShader=`
  uniform vec3 tint;
  uniform float clock,opacity,weight,remaining;
  varying vec2 paint;
  void main(){
    float a=abs(paint.x);
    float s=paint.y;
    float start=mix(-24.,-93.,weight);
    float fade=smoothstep(start,start+14.,s)*(1.-smoothstep(50.,78.,s));
    fade*=smoothstep(2.,13.,remaining+s);
    float edge=max(.006,fwidth(a)*.65);
    float r=1.-smoothstep(.72-edge,.92+edge,a);
    float rails=1.-smoothstep(.034,.056+edge,abs(a-.73));
    float along=s+a*2.9;
    float u=abs(mod(along+5.,8.4)-4.2);
    float aa=max(.06,fwidth(along)*.58);
    float arrow=(1.-smoothstep(.40-aa,.50+aa,u))*(1.-smoothstep(.46-edge,.48+edge,a));
    float backing=(1.-smoothstep(.58-aa,.78+aa,u))*(1.-smoothstep(.52-edge,.56+edge,a));
    float sweep=pow(max(0.,.5+.5*cos((s-clock*12.)*.245)),3.);
    vec3 ink=vec3(.006,.025,.062);
    vec3 pad=mix(ink,tint,.16+.33*weight+.16*sweep);
    vec3 pointer=mix(tint,vec3(.94,1.,1.),.78+.22*sweep);
    vec3 rgb=mix(pad,ink,backing*.88);
    rgb=mix(rgb,tint,rails);
    rgb=mix(rgb,pointer,arrow);
    float body=(.32+.26*weight+.12*sweep)*r;
    float alpha=max(body,max(rails*.96,max(backing*.84,arrow)));
    gl_FragColor=vec4(rgb,alpha*fade*opacity);
    #include <colorspace_fragment>
  }
`;

const start=-94,rows=231,cols=5;
// Fit a five-column strip to the rendered mesh, including the snow overlay.
// Only rebuilt on a new decision or terrain detail change.
export function traceTurn(world,b,lane,positions,uv){
  const ground=world.snowHeight||world.getHeight;
  let k=0,j=0;
  for(let row=0;row<rows;row++){
    const s=Math.max(start+row*.75,-b.hostDistM);
    const t=turnSample(world,b,s);
    const shift=lane*1.96*THREE.MathUtils.smootherstep(17-s,0,24);
    for(let col=0;col<cols;col++){
      const v=2*col/(cols-1)-1,across=shift+v*2.24;
      const x=t.x-t.tz*across,z=t.z+t.tx*across;
      positions[k++]=x;
      positions[k++]=ground(x,z)+.073;
      positions[k++]=z;
      uv[j++]=v;
      uv[j++]=s;
    }
  }
}

export class TurnRibbon {
  constructor(group){
    const geometry=new THREE.BufferGeometry(),indices=[];
    for(let row=1;row<rows;row++)for(let col=1;col<cols;col++){
      const i=row*cols+col;
      indices.push(i-cols-1,i-cols,i-1,i-1,i-cols,i);
    }
    geometry.setIndex(indices);
    geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(rows*cols*3),3));
    geometry.setAttribute('uv',new THREE.BufferAttribute(new Float32Array(rows*cols*2),2));
    this.uniforms={clock:{value:0},opacity:{value:0},weight:{value:0},remaining:{value:0},tint:{value:new THREE.Color()}};
    const material=new THREE.ShaderMaterial({
      uniforms:this.uniforms,vertexShader,fragmentShader,transparent:true,side:THREE.DoubleSide,
      depthTest:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      toneMapped:false,forceSinglePass:true,
    });
    this.mesh=new THREE.Mesh(geometry,material);
    this.mesh.visible=false;
    this.mesh.name='Snow · turn guide';
    this.mesh.renderOrder=2;
    group.add(this.mesh);
  }

  // The snow and the cursor use the same UV coordinates. Geometry extends
  // beyond the visible paint for fades, so reject the transparent ends.
  pick(ray,results){
    if(!this.mesh.visible||this.uniforms.opacity.value<.075)return null;
    const min=-24-69*this.uniforms.weight.value+3;
    const remaining=this.uniforms.remaining.value;
    results.length=0;
    ray.intersectObject(this.mesh,false,results);
    for(const hit of results){
      const {x,y}=hit.uv;
      if(Math.abs(x)<.95&&y>min&&y<69&&remaining+y>5)return hit;
    }
    return null;
  }

  draw(world,b,lane,left,emphasis,alpha,clock,quality){
    this.mesh.visible=alpha>.01&&left<145;
    if(!this.mesh.visible)return;
    if(b!==this.exit||quality!==this.quality||lane!==this.lane){
      this.exit=b;
      this.quality=quality;
      this.lane=lane;
      const g=this.mesh.geometry,{position,uv}=g.attributes;
      traceTurn(world,b,lane,position.array,uv.array);
      position.needsUpdate=uv.needsUpdate=true;
      g.computeBoundingSphere();
      this.uniforms.tint.value.setHex(wayColors[b.levelKey]||wayColors.intermediate);
    }
    this.uniforms.clock.value=clock;
    this.uniforms.remaining.value=left;
    this.uniforms.weight.value=emphasis;
    this.uniforms.opacity.value=alpha*(1-THREE.MathUtils.smoothstep(left,85,145));
  }
}
