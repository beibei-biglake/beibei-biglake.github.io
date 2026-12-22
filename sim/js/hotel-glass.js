import * as T from '../vendor/three.module.min.js';

// A pane is one aperture in the facade. Project the view ray through a
// shallow recess into a little room in window space. The orientation comes
// from the actual facade, including the ends of the wings and the link.
function glass(uniforms){
  const mat=new T.MeshBasicMaterial();
  mat.customProgramCacheKey=()=>'beimei-apertures-1';
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms);
    shader.vertexShader=`
      attribute vec4 room;
      varying vec4 vRoom;
      varying vec3 vHotel,vFront;
      varying vec2 vPane;
    `+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      vHotel=(modelMatrix*vec4(position,1.)).xyz;
      vFront=mat3(modelMatrix)*normal;
      vRoom=room;
      vPane=uv-.5;
    `);
    shader.fragmentShader=`
      varying vec4 vRoom;
      varying vec3 vHotel,vFront;
      varying vec2 vPane;
      uniform vec3 uSunVector;
      uniform float uNight,uDawn;
      uniform sampler2D uWoods;

      float jamb(float x,float radius,float aa){
        return 1.-smoothstep(radius-aa,radius+aa,abs(x));
      }

      vec3 suite(){
        vec2 size=vRoom.xy;
        float seed=vRoom.z;
        // 0 rooms, 1 public galleries & shopfronts, 2 blue stair cores
        float shop=step(.5,vRoom.w),stair=step(1.5,vRoom.w);
        vec3 outwards=normalize(vFront),right=cross(vec3(0.,1.,0.),outwards);
        vec3 eye=cameraPosition-vHotel;
        vec3 v=normalize(eye);
        float facing=max(.016,dot(outwards,v));
        vec2 slope=-vec2(dot(v,right),v.y)/facing;
        vec2 xy=size*vPane;
        float aa=max(.003,max(length(dFdx(xy)),length(dFdy(xy)))*.64);
        float pattern=fract(62.467*seed+.345);
        float lit=step(.587-.174*uNight,seed);
        lit=mix(lit,1.,shop);
        vec3 gold=mix(vec3(1.,.27,.058),vec3(1.,.741,.445),pattern);
        gold=mix(gold,vec3(.50,.78,1.),stair*.72);
        vec3 rad=gold*lit*(.067+.143*uDawn+.856*uNight)*mix(.48+pattern*.905,.711+.633*fract(seed*3.31),shop)*(1.-.48*stair);

        // Intersect side walls, floor or ceiling before the back wall.
        vec2 side=.5*size+vec2(.43,.23);
        vec2 t=(side-sign(slope)*xy)/max(abs(slope),vec2(.0001));
        float back=mix(3.3,5.6,shop);
        float dist=min(min(t.x,t.y),back);
        vec2 p=xy+slope*dist;
        float wall=step(t.x,t.y);
        float rear=step(back,dist);
        vec2 uv=vec2(p.x,p.y)/size;
        float height=uv.y+.5;
        float cone=length(vec2((uv.x+.19)*1.55,uv.y-.19));
        float beam=exp(-2.9*cone);
        float board=step(.88,fract(uv.x*4.5+seed));
        float head=1.-smoothstep(.18,.21,height);
        vec3 end=vec3(.222+1.25*beam-.198*head-.095*board);
        float painting=jamb(uv.x-.165,.185,aa/size.x)*jamb(uv.y-.041,.18,aa/size.y);
        end*=mix(vec3(1.),vec3(.39,.53,.73),painting);
        vec3 sides=vec3(.243+.225*height-.11*step(.93,fract(dist*1.7)));
        vec3 ceiling=vec3(.139+.36*step(0.,p.y));
        vec3 colour=mix(mix(ceiling,sides,wall),end,rear);
        // A hanging pendant and a counter closer to the glass slide
        // across the wall with the camera, independent of the drapes.
        vec2 lamp=(xy+1.64*slope)/size-vec2(pattern*.41-.24,.214);
        float shade=jamb(lamp.y,.041,aa/size.y)*jamb(lamp.x,.069-.32*lamp.y,aa/size.x);
        float halo=exp(-11.*length(lamp));
        float inside=step(1.64,dist);
        colour+=inside*vec3(1.,1.,.83)*(1.24*halo+1.9*shade);
        vec2 shelf=(xy+.97*slope)/size;
        colour*=1.-.56*jamb(shelf.y+.401,.113,.014+aa/size.y)*step(.97,dist);
        float panel=abs(vPane.x+.11*(pattern-.5));
        float closed=mix(.12,.46,pattern)-.116*step(.91,seed);
        float cloth=smoothstep(closed-.022,closed+.004,panel)*(1.-shop);
        float folds=.357+.127*sin(38.*xy.x)+.066*sin(71.*xy.x);
        colour=mix(colour,vec3(folds),cloth);
        colour=mix(colour,vec3(.42),smoothstep(.183,.56,aa));
        vec3 view=colour*rad+vec3(.013,.032,.052)*(.98-uNight*.77);

        // A continuous sky and treeline are shared by adjacent panes.
        vec3 r=reflect(-v,outwards);
        float a=atan(r.x,r.z);
        float ridge=.106+.08*cos(a*5.)+.04*sin(a*13.)+.028*cos(a*21.);
        float woods=texture2D(uWoods,r.xz*.83).r;
        float edge=r.y-ridge-(woods-.5)*.033;
        vec3 sky=mix(vec3(.324,.55,.79),vec3(.038,.17,.36),smoothstep(0.,.6,r.y));
        sky=mix(sky,vec3(.98,.5,.28),uDawn*(1.-smoothstep(.1,.49,r.y)));
        vec3 trees=mix(vec3(.156,.26,.372),vec3(.022,.051,.081),smoothstep(-.245,0.,edge));
        vec3 reflection=mix(trees,sky,smoothstep(-.007,.008,edge));
        reflection=mix(reflection,vec3(.012,.025,.077)+.086*reflection,uNight);
        reflection+=pow(max(0.,dot(r,uSunVector)),115.)*vec3(1.5,1.15,.79)*(1.-uNight);
        float fresnel=pow(1.-min(facing,1.),3.);
        vec3 glass=view*(1.-.69*fresnel)+reflection*(.457+.29*stair+.656*fresnel);
        // A physical reveal under the stone lintel and slim anodized bars.
        vec2 reveal=.5*size-abs(xy+.19*slope);
        float border=smoothstep(.0,.08+aa,min(reveal.x,reveal.y));
        float edgeDist=min(size.x*.5-abs(xy.x),size.y*.5-abs(xy.y));
        float xBar=mix(xy.x,(fract(vPane.x*3.+.5)-.5)*size.x/3.,shop);
        float bars=max(jamb(xBar,.037,aa),jamb(xy.y-.273*size.y,.028,aa));
        bars=max(bars,jamb(edgeDist,.077,aa))*(1.-smoothstep(.051,.46,aa));
        vec3 frame=mix(vec3(.036,.047,.058),vec3(.018,.016,.015),uNight);
        return mix(frame,glass,(1.-bars)*mix(.46,1.,border));
      }
    `+shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight=suite();
      #include <opaque_fragment>
    `);
  };
  return mat;
}

export function hotelWindows(uniforms){
  const mat=glass(uniforms),p=new T.Vector3(),n=new T.Vector3();
  const positions=[],normals=[],uv=[],rooms=[],idx=[];
  return {
    pane(m,x,y,z,w,h,kind=0){
      const offset=positions.length/3;
      const seed=m.random();
      n.set(0,0,1).transformDirection(m.frame);
      for(const [u,v] of [[0,0],[1,0],[1,1],[0,1]]){
        p.set(x+(u-.5)*w,y+(v-.5)*h,z).applyMatrix4(m.frame);
        positions.push(p.x,p.y,p.z);
        normals.push(n.x,n.y,n.z);
        uv.push(u,v);
        rooms.push(w,h,seed,kind);
      }
      idx.push(offset,offset+1,offset+2,offset,offset+2,offset+3);
    },
    build(){
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
      geo.setAttribute('normal',new T.Float32BufferAttribute(normals,3));
      geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
      geo.setAttribute('room',new T.Float32BufferAttribute(rooms,4));
      geo.setIndex(idx);
      geo.computeBoundingSphere();
      const mesh=new T.Mesh(geo,mat);
      mesh.name='Hotel / room interiors and reflected ridges';
      return mesh;
    },
  };
}
