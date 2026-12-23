import * as THREE from '../vendor/three.module.min.js';
import {RouteSection,RouteProfile,projectReading} from './route-profile.js';
import {MapPicker,MapSighting} from './map-picker.js';
import { formatTrailInfo } from './trail-format.js';

import {frameMap,spreadLabels,mapBounds,missionPath} from './map-layout.js';

const clampPitch=v=>THREE.MathUtils.clamp(v,.28,1.24);

const DIFF_HEX = {
  easy:0x53efb6,intermediate:0x49cdff,advanced:0xff7968,powder:0xffbd63,park:0xc493ff,
};

export class MountainSandbox {
  constructor(scene, camera, domEl, pinsLayer, world, onSelectPin) {
    this.scene = scene;
    this.camera = camera;
    this.domEl = domEl;
    this.pinsLayer = pinsLayer;
    this.world = world;
    this.onSelectPin = onSelectPin;

    this.active = false;
    this.swooping = false;
    this.swoopT = 0;
    this.swoopFromPos = new THREE.Vector3();
    this.swoopFromLook = new THREE.Vector3();
    this.swoopToPos = new THREE.Vector3();
    this.swoopToLook = new THREE.Vector3();
    this.swoopDoneCb = null;

    // 官图朝向轨道参数：站在山脚北侧 (-Z) 朝南 (+Z) 仰望全山，左=+X(南楼山)，右=-X(大顶子山/M索)
    this.target = new THREE.Vector3(380, 760, 260);
    this.reset();

    this.selectedPinId = 'd14-qingyun';
    this.highlightedTrailIds = new Set(['d14-qingyun']);

    this.ribbonGroup = new THREE.Group();
    this.ribbonMap = new Map();
    this.missions=new Map((world.manifest.missions||[]).map(m=>[m.id,missionPath(world,m)]));
    this._build3DTrailRibbons();
    scene.add(this.ribbonGroup);

    this.pinItems = [];
    this._buildDomPins();
    this.picker=new MapPicker();
    this.preview=new MapSighting(pinsLayer);
    for(const pin of this.pinItems){
      if(pin.kind!=='drop')continue;
      const route=this.ribbonMap.get(pin.id);
      if(!route)continue;
      route.meta=pin.meta;
      if(pin.meta.kind!=='powder')route.section=new RouteSection(route.points,world.arJunctionsByTrail.get(pin.id));
    }
    this.profile=new RouteProfile(document.getElementById('sb-quick-list'),loc=>{
      if(!this.active||!this.picker.rect)return;
      if(!loc)return this._preview(null);
      const hit=projectReading(loc,this.camera,innerWidth,innerHeight,this.picker.rect);
      this._preview(hit&&{...hit,id:this.selectedPinId,reading:loc});
      if(!hit)this.profile.show(loc);
    });
    this._bindPointerControls();
  }

  _makeRibbonGeo(points,halfW,yLift) {
    const pos=[],idx=[],track=[],guides=[];
    let distance=0;
    for(let i=0;i<points.length;i++){
      const p=points[i],a=points[Math.max(0,i-1)],b=points[Math.min(points.length-1,i+1)];
      const dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz)||1;
      const u=-dz*halfW/len,v=dx*halfW/len;
      distance+=Math.hypot(p[0]-a[0],p[2]-a[2]);
      pos.push(p[0]-u,p[1]+yLift,p[2]-v,p[0]+u,p[1]+yLift,p[2]+v);
      track.push(-1,distance,1,distance);
      for(let j=0;j<2;j++)guides.push(dx/len,dz/len);
      if(i>0)idx.push(2*i-2,2*i,2*i-1,2*i-1,2*i,2*i+1);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(track,2));
    geo.setAttribute('guide',new THREE.Float32BufferAttribute(guides,2));
    geo.setIndex(idx);
    return geo;
  }

  _build3DTrailRibbons() {
    this.flow={value:0};
    this.resolution={value:new THREE.Vector2(1,1)};
    const picks=this.world.trails.filter(t=>t.isFeatured||t.isBranch);
    const powder=this.world.manifest.powderZone;
    if(powder){
      const {radiusX,radiusZ,yaw,center}=powder;
      const s=Math.sin(yaw),c=Math.cos(yaw);
      const points=Array.from({length:57},(_,i)=>{
        const a=i*Math.PI/28,u=radiusX*Math.cos(a),v=radiusZ*Math.sin(a);
        const x=center[0]+u*c+v*s,z=center[2]-u*s+v*c;
        return [x,this.world.getHeight(x,z),z];
      });
      picks.push({id:powder.id,points,isFeatured:true,difficulty:'powder'});
    }
    for(const [id,m] of this.missions)picks.push({id,points:m.points,isFeatured:true});
    for(const tr of picks) {
      if(tr.points.length<2)continue;
      const col=tr.isPark?DIFF_HEX.park:DIFF_HEX[tr.difficulty]||0x73cfff;
      if(!tr.isFeatured){
        const pts=tr.points.map(p=>new THREE.Vector3(p[0],p[1]+6,p[2]));
        const mat=new THREE.LineBasicMaterial({color:col,transparent:true,opacity:.263});
        this.ribbonGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),mat));
        continue;
      }
      const marker=new THREE.ShaderMaterial({
        side:THREE.DoubleSide,transparent:true,depthWrite:false,depthTest:false,forceSinglePass:true,
        uniforms:{seconds:this.flow,screenSize:this.resolution,mode:{value:0},tone:{value:new THREE.Color(col)}},
        vertexShader:`
          attribute vec2 guide;
          uniform vec2 screenSize;
          uniform float mode;
          varying vec2 path;
          void main(){
            path=uv;
            vec4 a=projectionMatrix*modelViewMatrix*vec4(position,1.);
            vec4 b=projectionMatrix*modelViewMatrix*vec4(position.x+guide.x,position.y,position.z+guide.y,1.);
            vec2 dir=normalize((b.xy/b.w-a.xy/a.w)*screenSize);
            float width=mode<.5?clamp(screenSize.x*.004,2.7,5.3):clamp(screenSize.x*.0083,6.,11.);
            a.xy-=vec2(-dir.y,dir.x)*uv.x*a.w*width/screenSize;
            gl_Position=a;
          }
        `,
        fragmentShader:`
          varying vec2 path;
          uniform float seconds,mode;
          uniform vec3 tone;
          void main(){
            float edge=abs(path.x);
            float w=min(fwidth(edge),.29);
            float stripe=fract((path.y-72.*seconds+edge*22.)/202.);
            vec3 accent=mix(vec3(1.,.13,.025),vec3(1.,.424,.075),.5+.5*sin(path.y*.0036-seconds*1.2));
            if(mode>1.5)accent=tone;
            accent=mix(accent,vec3(1.),1.-smoothstep(.048,.104,abs(stripe-.5)));
            float fade=1.-smoothstep(.978-w,1.,edge);
            if(mode<.5){
              accent=tone;
              fade*=.84;
            }
            vec3 tint=mix(accent,vec3(.004,.021,.043),smoothstep(.608-w,.725+w,edge));
            gl_FragColor=vec4(tint,fade);
            #include <colorspace_fragment>
          }
        `,
      });
      const hi=new THREE.Mesh(this._makeRibbonGeo(tr.points,0,5.4),marker);
      hi.renderOrder=10;
      this.ribbonGroup.add(hi);
      this.ribbonMap.set(tr.id,{hi,points:tr.points});
    }
  }

  _buildDomPins(){
    this.pinsLayer.replaceChildren();
    const {manifest,featuredTrails}=this.world;
    const add=(kind,id,position,text,description,tone='',meta=null)=>{
      const fixed=kind==='place';
      const wrap=document.createElement('div');
      wrap.className='sb-marker';
      const stem=document.createElement('i');
      const el=document.createElement(fixed?'span':'button');
      const dot=document.createElement('i');
      const tag=document.createElement('b');
      const title=document.createElement('span');
      tag.textContent=text;title.textContent=description;
      el.className='sb-pin sb-pin--'+tone;
      if(!fixed){
        el.type='button';el.dataset.id=id;
        el.title=description;
        el.setAttribute('aria-label',kind==='lift'?text+' '+description:meta.title);
        el.addEventListener('click',e=>{
          e.stopPropagation();
          if(kind==='lift')this.selectLift(id);
          else this.selectDropPoint(id);
        });
        el.append(dot);
      }
      el.append(tag,title);
      stem.className='sb-stem';
      wrap.append(stem,el);
      this.pinsLayer.append(wrap);
      this.pinItems.push({id,el,stem,wrap,kind,meta,title,text,pos:new THREE.Vector3(...position),
        order:this.pinItems.length});
    };
    for(const exit of this.world.liftExits){
      add('lift',exit.id,[exit.stationX,exit.stationY+9,exit.stationZ],exit.liftCode,
        exit.title.split('·').at(-1).trim(),'lift');
    }
    for(const tr of featuredTrails){
      const info=formatTrailInfo(tr);
      const p=tr.points[0];
      const tagline=tr.id==='d14-qingyun'?'从大顶子山滑向奥体中心。沿剖面图查看岔口，提前选好转向。':tr.tagline;
      add('drop',tr.id,[p[0],p[1]+4,p[2]],tr.isPark?'公园':info.code,info.name,info.diffKey,{
        id:tr.id,title:info.display,kind:tr.isPark?'park':'trail',difficulty:info.diffKey,
        lengthM:tr.lengthM,verticalDrop:tr.verticalDrop,startLift:tr.startLift,
        targetBase:tr.targetBase,tagline,
      });
    }
    const pz=manifest.powderZone;
    if(pz)add('drop',pz.id,pz.start,'粉雪','大顶子山','powder',{
      id:pz.id,kind:'powder',difficulty:'powder',title:'大顶子山粉雪区',
      lengthM:420,verticalDrop:185,startLift:'G 索顶门小木屋后侧',
      targetBase:'接回 D14 或 D9 中段',tagline:'雾凇林间的深粉雪，近树穿行可加分。',
    });
    for(const base of manifest.baseAreas){
      add('place',base.id,[base.x,base.y+15,base.z],base.name.split(' ')[1],'','base');
    }
    this.bounds=mapBounds(this.world);
    this.stage=document.getElementById('sb-map-stage');
    this.mode='lifts';
    this.liftId=this.world.liftExits[0]?.id;
    this.reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
    this.layoutObserver=new ResizeObserver(()=>{this.dirty=true});
    this.layoutObserver.observe(this.stage);
  }

  _placeLabels(rect,width,height){
    const tmp=new THREE.Vector3(),markers=[];
    const compact=rect.width<578;
    const tiny=rect.width<382||rect.height<344;
    const dense=rect.width<808||rect.height<411;
    const lift=this.mode==='lifts',mission=this.mode==='missions';
    for(const item of this.pinItems){
      const {kind,id}=item;
      const active=lift?id===this.liftId:id===this.selectedPinId;
      if(kind==='place'?(dense||mission):
        kind==='lift'?!lift:lift||(mission&&!this.highlightedTrailIds.has(id)))continue;
      const path=mission?this.missions.get(this.missionId):null;
      if(path&&id===path.to)tmp.fromArray(path.junction);else tmp.copy(item.pos);
      tmp.project(this.camera);
      if(tmp.z>1||tmp.z< -1)continue;
      const fixed=kind==='place';
      const full=!fixed&&(active||mission||(lift&&!dense))&&!tiny;
      const w=fixed?Math.ceil(item.text.length*12+16):
        (compact?44:52)+(full?item.title.textContent.length*(compact?12:13)+9:0);
      const h=fixed?21:compact?29:32;
      markers.push({item,w,h,full,active,priority:fixed?0:active?4:2,order:item.order,
        ax:(.5+.5*tmp.x)*width,ay:(.5-.5*tmp.y)*height});
    }
    const avoid=[];
    for(const route of this.ribbonMap.values()){
      if(!route.chosen)continue;
      let x=-Infinity,y=-Infinity;
      for(const p of route.points){
        tmp.fromArray(p).project(this.camera);
        const u=(.5+.5*tmp.x)*width,v=(.5-.5*tmp.y)*height;
        if((x-u)**2+(y-v)**2<36)continue;
        x=u;y=v;
        avoid.push({x,y});
      }
    }
    const boxes=this.labelBoxes=spreadLabels(markers,rect,avoid);
    const placed=new Set();
    for(const {item,x,y,w,h,active,ax,ay,full} of boxes){
      const {wrap,stem,el,title}=item;
      placed.add(item);
      wrap.hidden=false;
      title.hidden=!full;
      wrap.classList.toggle('is-selected',active);
      if(item.kind!=='place'){
        el.disabled=mission;
        el.setAttribute('aria-pressed',String(active));
      }
      const length=Math.hypot(y-ay,x-ax);
      const a=Math.atan2(y-ay,x-ax);
      stem.style.cssText='left:'+ax+'px;top:'+ay+'px;width:'+length+'px;transform:rotate('+a+'rad)';
      el.style.cssText='left:'+Math.round(x-w*.5)+'px;top:'+Math.round(y-h*.5)+'px;width:'+w+'px;height:'+h+'px';
    }
    for(const item of this.pinItems)if(!placed.has(item))item.wrap.hidden=true;
  }

  setMode(mode,liftId){
    this._preview(null);
    this.mode=mode;
    if(mode!=='free')this.profile.choose(null);
    if(liftId)this.liftId=liftId;
    this.dirty=true;
  }

  getDropMeta(id) {
    return this.pinItems.find((p) => p.id === id)?.meta || null;
  }

  selectDropPoint(id, highlightIds = null) {
    this._preview(null);
    this.missionId=null;
    this.selectedPinId = id;
    this.highlightedTrailIds = new Set(highlightIds || [id]);
    this._updateRibbonHighlights();
    if(this.mode==='free')this.profile.choose(this.ribbonMap.get(id));
    const meta = this.getDropMeta(id);
    if (meta && this.onSelectPin) this.onSelectPin(meta);
  }

  highlightMission(mission) {
    this.selectedPinId = mission.startTrailId;
    const path=this.missions.get(mission.id);
    this.missionId=mission.id;
    this.highlightedTrailIds=new Set([path.from,path.to]);
    this._updateRibbonHighlights();
  }

  _updateRibbonHighlights() {
    this.dirty=true;
    for(const [id,r] of this.ribbonMap){
      const {hi}=r;
      r.chosen=this.missionId?this.missionId===id:this.highlightedTrailIds.has(id);
      hi.visible=r.chosen||!this.missions.has(id);
      this._emphasis(id,r);
    }
  }

  _emphasis(id,r){
    const emphasis=id===this.preview?.id?2:r.chosen&&!this.preview?.id?1:0;
    r.hi.material.uniforms.mode.value=emphasis;
    r.hi.renderOrder=emphasis===2?12:r.chosen?11:8;
  }

  _preview(hit){
    const old=this.preview.id;
    if(!old&&!hit)return;
    const r=hit&&this.ribbonMap.get(hit.id);
    this.preview.place(hit,r?.meta,this.picker.rect,this.labelBoxes);
    if(this.profile.route===r&&hit?.reading)this.profile.show(hit.reading);
    else if(old===this.selectedPinId)this.profile.rest();
    if(old===this.preview.id)return;
    this.domEl.style.cursor=hit?'pointer':'';
    for(const [id,route] of this.ribbonMap)this._emphasis(id,route);
  }

  reset(){
    this.azimuth=.121;
    this.pitch=.692;
    this.distance=4050;
    this.dirty=true;
  }

  zoom(factor){
    this.distance=THREE.MathUtils.clamp(this.distance*factor,1150,5400);
  }

  enter(defaultSelectId = null) {
    this.active = true;
    this.swooping = false;
    this.ribbonGroup.visible = true;
    this.pinsLayer.hidden = false;
    this.reset();
    this.selectDropPoint(defaultSelectId || this.selectedPinId);
    this.updateCamera(0.016);
  }

  /**
   * 相机从全山沙盘平滑俯冲切入空降点（0.85s 三次缓动）
   */
  swoopTo(destPos, destLook, onComplete, lens=this.camera.fov) {
    this._preview(null);
    this.swoopFromFov=this.camera.fov;
    this.swoopToFov=lens;
    this.active = false;
    this.swooping = true;
    if(this.reduced?.matches){this.exitImmediate();onComplete();return}
    this.swoopT = 0;
    this.swoopFromPos.copy(this.camera.position);
    this.swoopFromLook.copy(this.target);
    this.swoopToPos.copy(destPos);
    this.swoopToLook.copy(destLook);
    this.swoopDoneCb = onComplete;
    this.pinsLayer.hidden = true;
  }

  exitImmediate() {
    this._preview(null);
    this.camera.zoom=1;
    this.camera.clearViewOffset();
    this.offset=null;
    this.active = false;
    this.swooping = false;
    this.ribbonGroup.visible = false;
    this.pinsLayer.hidden = true;
  }

  _bindPointerControls() {
    let down=null,pinchDist=0;
    const clear=()=>{down=null;this._preview(null)};
    this.domEl.addEventListener('pointerdown',e=>{
      if(!this.active||e.button!==0)return;
      if(!e.isPrimary){clear();return}
      const touch=e.pointerType==='touch';
      const hit=this.mode==='missions'?null:this.picker.closest(e.clientX,e.clientY,touch,this.preview.id);
      down={id:e.pointerId,x:e.clientX,y:e.clientY,hit,threshold:touch?9:5,drag:false};
      this._preview(hit);
    });
    window.addEventListener('pointermove',e=>{
      if(!this.active)return;
      if(!down){
        if(this.profile.card.contains(e.target))return;
        const track=e.target===this.domEl&&e.pointerType!=='touch'&&this.mode!=='missions'&&!e.buttons;
        this._preview(track?this.picker.closest(e.clientX,e.clientY,false,this.preview.id):null);
        return;
      }
      if(e.pointerId!==down.id)return;
      const dx=e.clientX-down.x,dy=e.clientY-down.y;
      if(!down.drag&&Math.hypot(dx,dy)<down.threshold)return;
      this._preview(null);
      down.drag=true;
      down.x=e.clientX;
      down.y=e.clientY;
      this.azimuth-=dx*.0055;
      this.pitch=clampPitch(this.pitch+dy*.0045);
    });
    window.addEventListener('pointerup',e=>{
      if(!down||e.pointerId!==down.id)return;
      const pick=this.active&&!down.drag&&down.hit&&this.mode!=='missions'&&
        Math.hypot(e.clientX-down.x,e.clientY-down.y)<down.threshold;
      const id=down.hit?.id;
      clear();
      if(pick)this.pickTrail(id);
    });
    window.addEventListener('pointercancel',clear);
    window.addEventListener('blur',clear);
    this.domEl.addEventListener('pointerleave',()=>{if(!down)this._preview(null)});

    this.domEl.addEventListener(
      'wheel',
      (e) => {
        if (!this.active) return;
        e.preventDefault();
        clear();
        this.distance = Math.max(1150, Math.min(5400, this.distance + e.deltaY * 2.2));
      },
      { passive: false }
    );

    // 手机双指捏合缩放
    this.domEl.addEventListener(
      'touchmove',
      (e) => {
        if (!this.active || e.touches.length !== 2) return;
        const d = Math.hypot(
          e.touches[0].clientX - e.touches[1].clientX,
          e.touches[0].clientY - e.touches[1].clientY
        );
        clear();
        if (pinchDist > 0) {
          this.distance = Math.max(1150, Math.min(5400, this.distance - (d - pinchDist) * 7));
        }
        pinchDist = d;
      },
      { passive: true }
    );
    this.domEl.addEventListener('touchend', () => { pinchDist = 0; }, { passive: true });
  }

  updateCamera(dt) {
    if(!this.reduced?.matches)this.flow.value+=dt;
    const {camera}=this;
    if (this.swooping) {
      this.swoopT=Math.min(1,this.swoopT+dt/.93);
      const t=1-Math.pow(1-this.swoopT,3);
      camera.position.lerpVectors(this.swoopFromPos,this.swoopToPos,t);
      camera.fov=THREE.MathUtils.lerp(this.swoopFromFov,this.swoopToFov,t);
      camera.updateProjectionMatrix();
      const look=new THREE.Vector3().lerpVectors(this.swoopFromLook,this.swoopToLook,t);
      const offset=this.offset;
      if(offset){
        const fraction=1-THREE.MathUtils.smoothstep(t,0,.712);
        camera.zoom=1+(offset.zoom-1)*fraction;
        camera.setViewOffset(innerWidth,innerHeight,offset.dx*fraction,offset.dy*fraction,innerWidth,innerHeight);
      }
      const ground=(this.world.snowHeight||this.world.getHeight)(camera.position.x,camera.position.z);
      camera.position.y=Math.max(camera.position.y,ground+.44+1.14*(1-t));
      camera.lookAt(look);
      this.ribbonGroup.visible=t<.79;
      if (this.swoopT>=1) {
        this.exitImmediate();
        this.swoopDoneCb?.();
      }
      return;
    }
    if(!this.active)return;
    const w=innerWidth,h=innerHeight;
    const key=[this.distance,this.pitch,this.azimuth,w,h].join(':');
    if(!this.dirty&&key===this.lastView)return;
    this.lastView=key;this.dirty=false;
    const rect=this.stage.getBoundingClientRect();
    if(!rect.width||!rect.height){this.dirty=true;return}
    this.resolution.value.set(w,h);
    const pitch=clampPitch(this.pitch+(rect.width<578?.266:0));
    const radius=4225,horiz=Math.cos(pitch)*radius;
    const cx=this.target.x-Math.sin(this.azimuth)*horiz;
    const cz=this.target.z-Math.cos(this.azimuth)*horiz;
    const cy=Math.max(this.world.getHeight(cx,cz)+90,this.target.y+Math.sin(pitch)*radius);
    camera.position.set(cx,cy,cz);
    camera.lookAt(this.target);
    this.offset=frameMap(camera,this.bounds,rect,w,h,this.distance);
    this._placeLabels(rect,w,h);
    this.picker.project(this.ribbonMap,camera,rect,w,h);
  }
}
