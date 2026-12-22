import * as T from '../vendor/three.module.min.js';

const vertexShader=`
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;
const accumulate=`
  uniform sampler2D frame;
  uniform float weight;
  varying vec2 vUv;
  void main(){
    // The back buffer already carries the game's exposure and tone curve.
    // Undo the display transfer function for optical integration.
    vec3 c=texture2D(frame,vUv).rgb;
    vec3 linear=mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(vec3(.04045),c));
    gl_FragColor=vec4(linear,weight);
  }
`;
const develop=`
  uniform sampler2D film;
  uniform float grade;
  uniform float ev;
  varying vec2 vUv;
  void main(){
    vec3 c=texture2D(film,vUv).rgb;
    float gain=exp2(ev);
    c*=gain/(1.+max(0.,gain-1.)*c);
    float l=dot(c,vec3(.2126,.7152,.0722));
    if(grade>.5){
      vec2 edge=vUv*2.-1.;
      c=mix(c,vec3(l),.125);
      if(grade<1.5){
        // Copper highlights and softly lifted, blue shadows.
        c=mix(c*vec3(.88,.985,1.06)+vec3(.004,.006,.013),
              c*vec3(1.12,1.02,.87)+vec3(.018,.007,.001),smoothstep(.02,.75,l));
      }else if(grade<2.5){
        vec3 snow=c*vec3(.827,1.04,1.135)+vec3(.003,.01,.017);
        c=mix(snow,c*vec3(1.095,.95,.936),smoothstep(.03,.23,c.r-c.b));
      }else{
        float mono=dot(c,vec3(.26,.64,.10));
        c=vec3(pow(mono,1.17)*1.119+.008)*vec3(.981,1.,1.015);
      }
      c*=1.-.233*smoothstep(.21,2.,dot(edge,edge));
    }
    vec3 display=sRGBTransferOETF(vec4(clamp(c,0.,1.),1.)).rgb;
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))));
    gl_FragColor=vec4(display+(grain-.5)*(grade>.5 ? .011 : .0039),1.);
  }
`;

// No changes to the game's materials or lighting path. In particular, the
// fast first sample uses the very same MSAA resolve and tone mapping as play.
export class PhotoStack{
  constructor(renderer){
    this.renderer=renderer;
    this.half=renderer.extensions.has('EXT_color_buffer_float');
    this.scene=new T.Scene();
    this.ortho=new T.OrthographicCamera(-1,1,1,-1,0,2);
    this.uniforms={frame:{value:null},film:{value:null},weight:{value:1},grade:{value:0},ev:{value:0}};
    const pass=(fragmentShader,options={})=>new T.ShaderMaterial({
      uniforms:this.uniforms,vertexShader,fragmentShader,toneMapped:false,
      depthTest:false,depthWrite:false,blending:T.NoBlending,...options,
    });
    this.stack=pass(accumulate,{
      transparent:true,blending:T.CustomBlending,
      blendEquation:T.AddEquation,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
    });
    this.print=pass(develop);
    this.screen=new T.Mesh(new T.PlaneGeometry(2,2),this.stack);
    this.screen.frustumCulled=false;
    this.scene.add(this.screen);
    this.index=0;
  }
  allocate(w,h){
    if(this.buffer?.width===w&&this.buffer.height===h)return;
    this.release();
    const texture=this.frame=new T.FramebufferTexture(w,h);
    texture.minFilter=texture.magFilter=T.NearestFilter;
    this.buffer=new T.WebGLRenderTarget(w,h,{
      type:this.half?T.HalfFloatType:T.UnsignedByteType,
      magFilter:T.NearestFilter,minFilter:T.NearestFilter,
      depthBuffer:false,stencilBuffer:false,generateMipmaps:false,
    });
    this.uniforms.frame.value=texture;
    this.uniforms.film.value=this.buffer.texture;
  }
  start(w,h,lens,fstop,quality,style,ev){
    this.index=0;
    this.width=w;
    this.height=h;
    this.fstop=fstop;
    this.count=!fstop?1:this.half?quality:Math.min(quality,13);
    this.style=style;
    this.ev=ev;
    this.lens=lens.prepare(w/h);
    this.direct=this.count===1&&style===0&&ev===0;
    if(!this.direct)this.allocate(w,h);
    else this.release();
    if(this.renderer.domElement.width!==w||this.renderer.domElement.height!==h){
      this.renderer.setDrawingBufferSize(w,h,1);
    }
    this.uniforms.grade.value=style;
    this.uniforms.ev.value=ev;
  }
  draw(camera,render,show){
    const {renderer:r,width:w,height:h,lens}=this;
    lens.sample(camera,w,h,this.index,this.count,this.fstop);
    render(this.index);
    this.index++;
    if(this.direct)return;
    const clear=r.autoClear;
    r.copyFramebufferToTexture(this.frame);
    try{
      r.autoClear=this.index===1;
      this.uniforms.weight.value=1/this.index;
      this.screen.material=this.stack;
      r.setRenderTarget(this.buffer);
      r.render(this.scene,this.ortho);
    }finally{
      r.setRenderTarget(null);
      r.autoClear=clear;
    }
    if(show){
      this.screen.material=this.print;
      r.render(this.scene,this.ortho);
    }
  }
  release(){
    this.buffer?.dispose();
    this.frame?.dispose();
    this.buffer=this.frame=null;
    this.uniforms.frame.value=this.uniforms.film.value=null;
  }
  dispose(){
    this.release();
    this.stack.dispose();
    this.print.dispose();
    this.screen.geometry.dispose();
  }
}
