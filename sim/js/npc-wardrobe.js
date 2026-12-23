import * as THREE from '../vendor/three.module.min.js';

// Shell, yoke, signal colour, bibs, helmet, pack and goggle coating.
const looks = [
  [0xfbb625,0x163a52,0xff7837,0x26324a,0x182e40,0x214363,.91],
  [0x179d92,0xd4eee2,0xfe953c,0x1c3344,0xf7f4e7,0x1a3357,.07],
  [0xd4366a,0x461e44,0xffad81,0xf0e9e1,0xeee8dc,0x472940,.51],
  [0xf4712d,0x3b2434,0xffc647,0x32425b,0x1d3041,0x2d3c56,.82],
  [0x4db4ef,0x123a70,0xffde79,0x172941,0xebe9dc,0x304659,.12],
  [0x8454c7,0x322c55,0xf3a8dd,0x422b51,0xf2f2e6,0x303448,.86],
  [0x71af49,0x162e3a,0xdef28f,0x2d4152,0x182e40,0x293952,.02],
  [0xe8eff0,0x5b758e,0x5fc8de,0x214268,0x173750,0x172944,.64],
  [0xd23046,0xf2e3cc,0xff8047,0x251f32,0x1b2330,0x492436,.92],
  [0x2374c1,0x132847,0x6be0bf,0xb6cbc8,0xece8df,0x1f3558,.08],
  [0xe5c697,0x693e3f,0xff7041,0x233647,0x713e41,0x304151,.12],
  [0x2b5265,0x192d44,0xff9a4c,0xc96f35,0xf1eae2,0x304a5a,.78],
  [0xee6759,0x692b3a,0xf7e195,0x543b4f,0xf3e4d0,0x3a4361,.92],
  [0x73cdc1,0x32405c,0xfbe57a,0x384963,0x223953,0x2b3a57,.05],
  [0x433e73,0xb0c5e6,0xff9078,0x27345b,0xf2ece6,0x282b54,.43],
];
export const jacketColors=looks.map(row=>row[0]);

export function wardrobeFor(id) {
  const row = looks[id%looks.length];
  const v = Math.floor(id/looks.length);
  return {
    // 0 shell, 1 knit helmet cover, 2 action camera.
    helmet:[1,0,2,0,1,0,2,1,0,0,0,2,0,1,0][(id+v*5)%looks.length],
    palette:row, pack: (id*3+v)%7<4,
    cut:(id+v)%3, phase:(id*2.404)%(2*Math.PI),
    height:.953+.0113*((id*7+2)%10),
  };
}

// Cut the stripe in bind space. A stripe over the bicep follows the
// sleeve through a pole plant instead of sliding down with the hand.
const panelsVarying=`
  varying vec4 vJacket;
  varying vec3 vAccent;
`;
const garmentPrint=`
  #include <color_fragment>
  float bandY = vJacket.x;
  float across = vJacket.y;
  float form = vJacket.z;
  float sleeve = vJacket.w;
  float chevron=bandY-1.146-abs(across)*.31;
  float sash=bandY-1.094-across*.415;
  float line= form<1.5 ? chevron : (form<2.5 ? bandY-1.147 : sash);
  line=mix(line,bandY-(form<1.5?1.139:1.083),sleeve);
  float px=max(.0009,.62*fwidth(line));
  if (form>.5) {
    float hem=form<1.5?.025:form<2.5?.035:.047;
    float bar=1.-smoothstep(hem-px,hem+px,abs(line));
    float tape=1.-smoothstep(.007-px,.007+px,abs(line+hem+.023));
    float clear=1.-smoothstep(.024,.088,px);
    vec3 bright=mix(vAccent,vec3(.97,.99,1.),.91);
    diffuseColor.rgb=mix(diffuseColor.rgb,vAccent,bar*.96*clear);
    diffuseColor.rgb=mix(diffuseColor.rgb,bright,tape*clear);
  }
`;

const tailored = `
  #include <color_vertex>
  int dye=int(floor(_kit.z*255.+.5));
  int part=int(floor(_kit.w*255.+.5));
  if(dye==1) vColor.rgb=uSuit[0];
  if(dye==2) vColor.rgb=uSuit[1];
  if(dye==3 || dye==9) vColor.rgb=uSuit[2];
  if(dye==4) vColor.rgb=mix(uSuit[1],uSuit[0],.154);
  if(dye==5) vColor.rgb=mix(uSuit[2],vec3(.914,.967,1.),.883);
  if(dye==6 && part==6) vColor.rgb=mix(vec3(.02,.037,.057),uSuit[1],.22);
  if(dye==8) vColor.rgb=uSuit[4];
  if(dye==10) vColor.rgb=mix(uSuit[0],uSuit[4],.11);
  if(dye==11) vColor.rgb=uSuit[3]*(.48+color.g*10.2);
  if(dye==12) vColor.rgb=uSuit[5]*(.54+color.g*8.3);
  vJacket=vec4(position.y,position.x+.8*position.z,0.,float(part==6));
  vAccent=mix(uSuit[2],vec3(1.,.982,.94),uCut==1?.69:.07);
  if(part==12 && dye==6)vColor.rgb=uSuit[1];
  if ((part==5||part==6) && (dye==1||dye==2||dye==4)) {
    vJacket.z=float(uCut+1);
    if(uCut==1 && position.y<1.061) vColor.rgb=mix(uSuit[0],uSuit[1],.79);
    if(uCut==2 && position.y>1.223) vColor.rgb=uSuit[0];
  }
  if(part==9 && dye==3 && uCut!=0) vColor.rgb=uSuit[1];
`;

// All jackets share the same program and change uniform colours when a
// free rig is assigned to another skier, including the tips of both skis.
export function wardrobeUniforms() {
  const colors=Array.from({length:6},()=>new THREE.Color());
  const cut={value:0},blue={value:0};
  return {
    assign(look) {
      for(let i=0;i<colors.length;i++)colors[i].setHex(look.palette[i]);
      blue.value=look.palette[6];
      cut.value=look.cut;
    },
    paint(shader) {
      shader.uniforms.uLensBlue=blue;
      shader.uniforms.uCut=cut;
      shader.uniforms.uSuit={value:colors};
      shader.fragmentShader=panelsVarying+shader.fragmentShader.replace('#include <color_fragment>',garmentPrint);
      shader.vertexShader=panelsVarying+'uniform vec3 uSuit[6]; uniform int uCut;\n'+shader.vertexShader
        .replace('#include <color_vertex>',tailored);
    },
    deck(base,night) {
      const mat=base.clone();
      mat.customProgramCacheKey=()=>'npc-deck-1';
      mat.onBeforeCompile=shader=>{
        shader.uniforms.uDeckColor={value:colors[0]};
        shader.uniforms.uNight=night;
        shader.fragmentShader='uniform vec3 uDeckColor; uniform float uNight;\n'+shader.fragmentShader
          .replace('#include <map_fragment>',`
            #include <map_fragment>
            float dye=smoothstep(.18,.54,max3(diffuseColor.rgb)-min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)));
            diffuseColor.rgb=mix(diffuseColor.rgb,uDeckColor*(.44+.56*max3(diffuseColor.rgb)),dye*.893);`)
          .replace('#include <opaque_fragment>',`
            outgoingLight+=diffuseColor.rgb*(.092+.24*uNight);
            #include <opaque_fragment>`);
      };
      return mat;
    },
  };
}

// Six little instanced attributes hold the six fabrics and three fit
// options. This keeps one draw per sport with no atlas or texture fetch.
export function dressCrowd(mesh,list,night,packs=true) {
  // The packless seated rig reserves a vertex attribute for sleeve weights.
  const fabrics=packs?6:5;
  const {geometry,material}=mesh;
  const tmp=new THREE.Color();
  const attrs=[],colors=[];
  const fitted=new Array(list.length);
  function assign(k,look){
    if(fitted[k]===look)return;
    fitted[k]=look;
    for(let i=0;i<fabrics;i++){
      tmp.setHex(look.palette[i]);
      const extra=i===0?look.cut:i===1?Number(look.pack):i===2?look.palette[6]:i===3?look.phase:i===4?look.helmet:0;
      colors[i].setXYZW(k,tmp.r,tmp.g,tmp.b,extra);
      colors[i].needsUpdate=true;
    }
  }
  let panels=tailored.replaceAll('uCut','int(fit0.a)');
  if(!packs)panels=panels.replaceAll('uSuit[5]','uSuit[1]');
  for(let i=0;i<fabrics;i++){
    const data=new THREE.InstancedBufferAttribute(new Float32Array(list.length*4),4);
    colors.push(data);
    geometry.setAttribute('fit'+i,data);
    attrs.push('attribute vec4 fit'+i+';');
    panels=panels.replaceAll('uSuit['+i+']','fit'+i+'.rgb');
  }
  list.forEach((entry,k)=>assign(k,entry.look));
  const header='attribute vec4 _kit;\n';
  const hideExtras=`
    #include <project_vertex>
    int garmentCode=int(_kit.w*255.+.5);
    if( (garmentCode==8 && fit1.a<.5) ||
        (garmentCode==12 && fit4.a!=1.) ||
        (garmentCode==13 && fit4.a!=2.) ) gl_Position=vec4(2.,2.,2.,1.);
  `;
  material.customProgramCacheKey=()=>'npc-lod-2-'+fabrics;
  material.onBeforeCompile=shader=>{
    shader.uniforms.uNpcNight=night;
    shader.vertexShader=panelsVarying+header+attrs.join('\n')+'\n'+shader.vertexShader
      .replace('#include <color_vertex>',panels+`
        if(abs(_kit.x*255.-5.)<.5) vJacket.z=-1.-fit2.a;
        float deep=1.-smoothstep(.022,.177,max3(vColor.rgb));
        vColor.rgb+=vec3(.007,.012,.019)*deep;
        vColor.rgb*=mix(.47,1.,_kit.y);
      `)
      .replace('#include <project_vertex>',hideExtras);
    shader.fragmentShader=panelsVarying+'uniform float uNpcNight;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',garmentPrint)
      .replace('#include <opaque_fragment>',`
        float rim=1.-abs(dot(normal,normalize(vViewPosition)));
        outgoingLight+=diffuseColor.rgb*(.219+.137*uNpcNight);
        outgoingLight+=vec3(.048,.069,.11)*rim*rim*(1.-.53*uNpcNight);
        // A small curved mirror, without the full close-up terrain probe.
        if(vJacket.z<-.5){
          float blue=-1.-vJacket.z;
          vec3 ray=(vec4(reflect(-normalize(vViewPosition),normal),0.)*viewMatrix).xyz;
          vec3 low=mix(vec3(1.,.42,.11),vec3(.11,.78,1.19),blue);
          vec3 high=mix(vec3(.57,.046,.119),vec3(.07,.136,.87),blue);
          outgoingLight=mix(low,high,smoothstep(-.28,.44,ray.y))*(.93-.61*uNpcNight);
          outgoingLight+=vec3(.45,.55,.63)*(1.-smoothstep(.0,.139,abs(ray.y-.12)))+.12*rim;
        }
        #include <opaque_fragment>
      `);
  };
  const depth=mesh.customDepthMaterial=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  depth.customProgramCacheKey=()=>'npc-lod-depth-2';
  depth.onBeforeCompile=shader=>{
    shader.vertexShader=header+'attribute vec4 fit1,fit4;\n'+shader.vertexShader.replace('#include <project_vertex>',hideExtras);
  };
  return assign;
}
