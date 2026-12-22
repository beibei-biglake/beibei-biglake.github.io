import { plazaLight } from './resort-light.js';
import * as T from '../vendor/three.module.min.js';
import {ResortMesh,steel,backlit,stone,light,frost} from './resort-mesh.js';

const metal=steel(0x4d6174),rim=steel(0x95acbf),dark=steel(0x1d2e43);
const red=0xe4212d;
const bright=light(0xffdea4),green=light(0x63ffd1);
const led=backlit(0xd6f4ff);
const stationNames={G:'大顶子山',B:'南楼山',K:'九号道',C:'阳光大道',D:'岗梁',H:'北美时光',E:'星光'};

function lineBadge(code,ctx,w,h){
  ctx.scale(w/1216,h/176);
  ctx.fillStyle='#0f2031';ctx.fillRect(0,0,1216,176);
  ctx.fillStyle='#ee383c';ctx.fillRect(10,9,174,158);
  ctx.fillStyle='white';ctx.font='900 139px Arial,sans-serif';
  ctx.textAlign='center';ctx.fillText(code,94,136);
  ctx.fillStyle='#fffbef';ctx.font='800 86px "Microsoft YaHei",sans-serif';
  ctx.fillText(stationNames[code]+' 上站',529,118,619);
  ctx.fillStyle='#92aec0';ctx.fillRect(861,32,3,111);
  ctx.fillStyle='#f0faff';ctx.font='700 45px Arial';ctx.fillText('BEIDAHU',1036,83);
  ctx.fillStyle='#8deec9';ctx.font='bold 27px Arial';ctx.fillText('E  X  I  T     ↓',1036,134);
}

export function cabinPaint(uniforms){
  const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.34,metalness:.12});
  mat.customProgramCacheKey=()=>'resort-cabin-1';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader='varying vec3 shell;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      shell=position;
    `);
    shader.fragmentShader='varying vec3 shell; uniform float uNight,uDawn;\n'+shader.fragmentShader
      .replace('#include <opaque_fragment>',`
        float windowBand=step(.81,shell.y)*step(shell.y,1.701);
        float glass=windowBand*step(.095,diffuseColor.b)*step(diffuseColor.r,diffuseColor.b*.68);
        float shine=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),2.);
        float glare=smoothstep(.93,1.67,shell.y+.24*shell.x);
        vec3 reflected=mix(vec3(.013,.037,.067),vec3(.105,.365,.546),glare);
        reflected=mix(reflected,vec3(.36,.208,.154),uDawn*glare*.68);
        reflected=mix(reflected,vec3(.464,.216,.064)*(.41+.66*glare),uNight);
        outgoingLight+=diffuseColor.rgb*vec3(.265,.172,.122)*(.64+.8*uNight);
        outgoingLight=mix(outgoingLight,reflected,glass*.79);
        outgoingLight+=vec3(.21,.244,.293)*shine*(.33+glass);
        #include <opaque_fragment>
      `);
  };
  return mat;
}

function decorate(m){
  // Service wall behind the boarding lanes covers the uphill retaining cut.
  m.box(0,1.839,-4.644,12.325,4.028,.284,dark);
  for(const side of [-1,1]){
    const x=3.551*side;
    m.box(x,1.934,-4.469,2.798,3.824,.154,steel(0x121b23));
    m.box(x,3.567,-.517,.109,.179,8.395,metal);
    m.box(x,3.669,-.517,.236,.117,8.395,rim);
    m.box(side*4.947,1.769,-4.397,.134,3.59,.155,red);
    for(let i=0;i<7;i++){
      m.box(x,1.492+i*.171,-4.367,2.667,.093,.046,metal);
    }
    for(let j=0;j<4;j++){
      const x1=side*(.677+j*1.386);
      m.box(x1,3.999,1.313,.296,.127,6.681,metal);
      m.box(x1,3.92,1.313,.117,.041,6.188,bright);
    }
    m.box(side*5.724,2.429,3.539,.571,2.041,.072,dark);
    m.box(side*5.724,2.429,3.581,.091,1.89,.035,led);
    m.box(side*5.724,1.209,3.612,.877,.131,.099,bright);
    for(let j=0;j<3;j++){
      const u=(2.544+j*1.158)*side;
      m.box(u,1.243,3.858,.187,.126,.729,metal);
      m.box(u,1.258,4.228,.182,.089,.052,green);
      m.glow(u,1.258,4.273,.87,.77,1);
    }
    // Guard and low crash pad at the exposed edge of the boarding platform.
    m.box(side*6.36,.421,3.741,.369,.85,4.022,red);
    m.box(side*6.36,.866,3.741,.383,.133,4.076,frost);
    for(let j=0;j<4;j++){
      const z=j*1.244+1.781;
      m.post(side*6.33,1.166,z,.048,.703,rim);
    }
    m.box(side*6.336,1.531,3.697,.097,.083,4.133,metal);
    m.box(side*6.336,1.592,3.697,.099,.074,4.131,frost);
    m.fixture(side*3.826,3.265,2.256,2.178);
    m.glow(side*4.817,3.917,4.432,2.081,.704);
    m.box(side*4.352,4.154,5.045,2.63,.104,.24,led);
  }
  m.box(0,1.846,-4.439,3.848,3.756,.117,metal);
  for(let i=-4;i<=4;i++)m.box(i*.417,1.851,-4.361,.081,3.871,.129,dark);
  m.box(0,3.075,-4.267,2.867,.147,.081,bright);
  m.box(0,3.857,4.694,9.621,.212,.124,dark);
  m.box(0,3.765,4.757,9.403,.062,.074,bright);
  for(const x of [-1.156,0,1.156]){
    for(const s of [-1,1])m.beam([x,3.467,4.776],[x+s*.178,3.647,4.776],.067,.058,green);
  }
}

export function addTerminal(parent,st,world,slots,uniforms,paint,pools){
  const code=st.liftCode[0];
  const m=new ResortMesh('Terminal '+code,uniforms);
  const at=(x,z)=>world.getHeight(st.stationX+x*st.cos+z*st.sin,st.stationZ-x*st.sin+z*st.cos)-st.stationY;
  const bottom=Math.min(-.654,at(-6.8,6)-.63,at(6.8,6)-.63);
  m.box(0,bottom*.5-.084,0,13.527,-bottom-.112,11.982,stone(0x636466));
  m.box(0,-.272,0,13.624,.201,12.025,metal);
  for(const s of [-1,1]){
    for(let i=-2;i<=2;i++){
      m.box(s*6.784,bottom*.5,i*2.754,.092,-bottom,.246,metal);
    }
  }
  if(slots?.liftStation){
    const shell=slots.liftStation.clone();
    shell.position.y=-.274;
    m.group.add(plazaLight(shell,uniforms,1.14));
  }else{
    m.box(0,4.78,0,13.52,1.511,10.221,red);
    m.box(0,5.61,0,13.748,.19,10.463,frost);
    for(const side of [-1,1])m.box(side*6.263,2.01,0,.708,4.068,9.739,metal);
  }
  decorate(m);
  m.box(0,4.828,5.351,6.997,1.033,.182,dark);
  m.box(0,5.385,5.363,7.146,.118,.395,frost);
  m.label(0,4.829,5.447,6.864,.995,(ctx,w,h)=>lineBadge(code,ctx,w,h),1216);
  // A parked car rides the station's lower carrying rail. Its grip height
  // matches the GLB. Leave the centre and both exit lanes unobstructed.
  if(slots?.liftCabinParts?.length)for(const part of slots.liftCabinParts){
    const cabin=new T.Mesh(part.geometry,paint);
    cabin.name='Docked cabin '+code;
    cabin.castShadow=cabin.receiveShadow=true;
    cabin.position.set(-3.55,.621,1.581);
    m.group.add(cabin);
  }
  const terminal=m.build();
  terminal.position.set(st.stationX,st.stationY,st.stationZ);
  terminal.rotation.y=st.exitYaw;
  parent.add(terminal);
  pools.add(terminal,35,[
    {x:0,z:4.63,rx:7.448,rz:9.821,spread:.18,power:1.191,mullions:7},
    {x:0,z:2.718,rx:5.623,rz:6.826,power:.762},
  ],[[0,-2.13,13.447,7.44,2.688,.815]]);
  return terminal;
}
