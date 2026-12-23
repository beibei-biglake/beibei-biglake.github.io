import * as THREE from '../vendor/three.module.min.js';
import {JunctionGuidance,guideLayout,placeGuide,sightRange,steeringCue,turnBearing} from './junction-guidance.js';
import {TurnRibbon,wayColors} from './turn-ribbon.js';
import {turnSample} from './piste-joins.js';

const ns='http://www.w3.org/2000/svg';
const clamp=THREE.MathUtils.clamp;
const direction={left:'左转',right:'右转',straight:'直行'};
const shortLevel={easy:'初级',intermediate:'中级',advanced:'高级',park:'公园',powder:'粉雪'};
const px=x=>Math.round(x*2)*.5;
const text=(el,v)=>{if(el.textContent!==v)el.textContent=v};
const target=new THREE.Vector3();

function createSlot(index,layer,svg,group,toggle,preview){
  const key=index+1;
  const card=document.createElement('button');
  card.type='button';
  card.hidden=true;
  card.className='ar-sign';
  card.setAttribute('aria-keyshortcuts',String(key));
  card.innerHTML=`
    <span class="ar-direction">
      <svg aria-hidden="true" viewBox="0 0 26 26"><path d="M13 23V3m-8 8 8-8 8 8"/></svg>
      <b class="ar-metre"></b>
    </span>
    <span class="ar-copy">
      <span class="ar-primary"><strong></strong><span class="ar-label"></span></span>
      <span class="ar-desc"><i></i><span class="ar-grade"></span><span class="ar-km"></span></span>
    </span>
    <span class="ar-key" aria-hidden="true">${key}</span>`;
  layer.appendChild(card);
  // Retain the same exit during pointer contact; the next junction could
  // have replaced this slot between pointerdown and click at high speed.
  let pressed=null;
  card.addEventListener('pointerdown',e=>{
    pressed=slot.exit;
    card.setPointerCapture(e.pointerId);
  });
  card.addEventListener('click',e=>{
    if(e.detail===0||pressed===slot.exit)toggle(index);
    pressed=null;
    if(e.detail)card.blur();
  });

  const wire=document.createElementNS(ns,'g');
  wire.innerHTML='<path class="ar-trace"/><path class="ar-ray"/><g class="ar-aim"><circle class="ar-hit" r="17" style="fill:transparent;stroke:none"/><circle r="8"/><path d="M0 -4 4 0 0 4 -4 0Z"/></g>';
  svg.appendChild(wire);
  // Pointer previews do not select a route or change the course tracker.
  // The endpoint can be tapped even when the card is far above it.
  const dot=wire.lastElementChild;
  for(const control of [card,dot]){
    control.addEventListener('pointermove',e=>{
      if(e.pointerType==='mouse'&&!e.buttons)preview(slot.exit);
    });
    control.addEventListener('pointerleave',()=>preview(null));
  }
  let mark=null;
  dot.addEventListener('pointerdown',e=>{
    mark=slot.exit;
    dot.setPointerCapture(e.pointerId);
  });
  dot.addEventListener('click',()=>{
    if(mark===slot.exit)toggle(index);
    mark=null;
  });
  const find=sel=>card.querySelector(sel);
  const slot={
    card,wire,measure:find('.ar-metre'),code:find('strong'),title:find('.ar-label'),
    grade:find('.ar-grade'),detail:find('.ar-km'),paths:[wire.children[0],wire.children[1]],
    aim:wire.lastElementChild,strip:new TurnRibbon(group),x:0,y:0,weight:0,
    status:{},exit:null,crest:false,screen:false,
  };
  return slot;
}

function bind(slot,b,i,world){
  const color='#'+(wayColors[b.levelKey]||wayColors.intermediate).toString(16).padStart(6,'0');
  const {info}=b,{card,wire}=slot;
  slot.exit=b;
  card.style.setProperty('--way',color);
  wire.style.setProperty('--way',color);
  slot.liveDir=null;
  slot.deg=null;
  slot.bearing=b.bearing;
  card.dataset.level=b.levelKey;
  text(slot.code,info.code);
  const destination=b.destText.replace('奥体中心','奥体').replace('北美时光','北美')
    .replace('J索酒店群','J索').replace('M索山谷','M索');
  text(slot.title,info.name===info.code?'往'+destination:info.name);
  text(slot.grade,shortLevel[b.levelKey]||info.diffText);
  slot.length=b.lenM<1000?b.lenM+' m':(b.lenM/1000).toFixed(1)+' km';
  slot.hint=`${info.display} · ${info.diffText} · ${slot.length} · 往${b.destText}`;
  // A sighting point just above the actual entry. Visibility is tested
  // against the terrain; no leader or target is drawn through a ridge.
  const p=turnSample(world,b,24);
  slot.mark=new THREE.Vector3(p.x,(world.snowHeight||world.getHeight)(p.x,p.z)+1.2,p.z);
  slot.weight=0;
  slot.screen=slot.crest=false;
  slot.status.key=b.key;
  slot.status.name=b.display;
  slot.status.dir=b.dir;
  slot.status.targetTrailId=b.targetTrailId;
}

function rotateArrow(slot,index,bearing,dt){
  const {card}=slot;
  slot.bearing+=(bearing-slot.bearing)*(dt?1-Math.exp(-20*dt):1);
  const a=slot.bearing;
  const centred=slot.liveDir==='straight'?.131:.087;
  const dir=Math.abs(a)<centred?'straight':a<0?'left':'right';
  const turn=dir==='straight'?0:Math.sign(a)*clamp(Math.abs(a)*180/Math.PI+11,22,109);
  const deg=2*Math.round(turn*.5);
  if(slot.deg!==deg){
    card.style.setProperty('--bearing',deg+'deg');
    slot.deg=deg;
  }
  if(slot.liveDir!==dir){
    slot.liveDir=slot.status.dir=card.dataset.dir=dir;
    const hint=direction[dir]+' · '+slot.hint;
    card.title=hint+'　点击或按 '+(index+1)+' 锁定 / 取消引导';
    card.setAttribute('aria-label',hint+'，锁定引导，快捷键 '+(index+1));
  }
}

function sightline(world,from,to){
  const distance=from.distanceTo(to);
  const n=Math.min(28,Math.max(8,Math.ceil(distance/6)));
  let clearance=Infinity;
  for(let j=1;j<n;j++){
    const f=j/n;
    const y=world.getHeight(from.x+(to.x-from.x)*f,from.z+(to.z-from.z)*f);
    clearance=Math.min(clearance,from.y+(to.y-from.y)*f-y-.3);
    if(clearance<-.5)break;
  }
  return clearance;
}

function pointTo(slot,box,sx,sy,show){
  const {wire,aim,paths,x,y}=slot;
  const visible=show&&sy>y+box.height*.5+12;
  if(slot.screen!==visible||!visible&&wire.style.display!=='none'){
    wire.style.display=visible?'':'none';
    slot.screen=visible;
  }
  if(!visible)return;
  const horizontal=sx-x;
  const x0=px(x+clamp(horizontal*.5,-box.width*.31,box.width*.31));
  const y0=px(y+box.height*.5-1);
  const rise=sy-y0,tail=Math.min(24,rise*.35);
  const d=`M${x0} ${y0}C${x0} ${px(y0+tail)} ${sx} ${px(sy-tail-8)} ${sx} ${sy-6}`;
  if(d!==slot.path){
    slot.path=d;
    for(const path of paths)path.setAttribute('d',d);
    aim.setAttribute('transform','translate('+sx+' '+sy+')');
  }
}

export class ArGuides {
  constructor(world,p,layer,scene,canvas,touchLayer){
    this.touchLayer=touchLayer;
    this.world=world;
    this.p=p;
    this.layer=layer;
    this.nav=new JunctionGuidance(world,p);
    this.group=new THREE.Group();
    this.group.name='AR · piste options';
    scene.add(this.group);
    this.clock=0;
    this.trailOut=new TurnRibbon(this.group);
    this.turn=null;
    this.markers=[];
    this.debug={totalBranches:0,rejectedOccluded:0,rejectedScreen:0};
    const svg=document.createElementNS(ns,'svg');
    svg.setAttribute('aria-hidden','true');
    layer.replaceChildren(svg);
    this.slots=[0,1].map(i=>createSlot(i,layer,svg,this.group,index=>this.select(index),
      exit=>this.preview(exit)));
    this.bindSnow(canvas);
    this.hide();
  }
  preview(exit){
    if(this.layer.hidden||this.hover===exit||this.p.tracker.pin)return;
    this.hover=exit;
    this.draw(this.camera,this.quality,0,false);
  }
  bindSnow(canvas){
    if(!canvas)return;
    const ray=new THREE.Raycaster(),cursor=new THREE.Vector2(),results=[];
    let down=null;
    canvas.addEventListener('pointerdown',e=>{
      down=null;
      // A touch on the piste is reserved for edge control. The AR cards
      // and their endpoint markers remain available for a deliberate tap.
      if(e.button!==0||e.pointerType==='touch'||this.layer.hidden||!this.camera)return;
      const rect=canvas.getBoundingClientRect();
      cursor.set((e.clientX-rect.left)*2/rect.width-1,1-(e.clientY-rect.top)*2/rect.height);
      ray.setFromCamera(cursor,this.camera);
      let score=Infinity;
      for(let i=0;i<this.nav.exits.length;i++){
        const slot=this.slots[i];
        const hit=slot.strip.pick(ray,results);
        if(!hit||Math.abs(hit.uv.x)>=score)continue;
        if(sightline(this.world,this.camera.position,hit.point)<-.46)continue;
        score=Math.abs(hit.uv.x);
        down={i,exit:slot.exit,id:e.pointerId,x:e.clientX,y:e.clientY};
      }
    });
    canvas.addEventListener('pointerup',e=>{
      if(down&&down.id===e.pointerId&&this.nav.exits[down.i]===down.exit&&
        Math.hypot(e.clientX-down.x,e.clientY-down.y)<7)this.select(down.i);
      down=null;
    });
    canvas.addEventListener('pointercancel',()=>{down=null});
  }
  tapEdge(key){
    const slot=this.slots.find(s=>s.exit===this.p.tracker.pin);
    this.nav.tapEdge(key,slot?.cue&&!this.layer.hidden?slot.liveDir:null);
  }
  select(index){
    this.hover=null;
    if(this.layer.hidden||!this.nav.toggle(index))return false;
    this.draw(this.camera,this.quality,0,false);
    return true;
  }
  hide(reset=true){
    this.nav.tap=null;
    this.hover=null;
    this.group.visible=false;
    this.layer.hidden=true;
    this.markers.length=0;
    this.debug.totalBranches=this.debug.rejectedOccluded=this.debug.rejectedScreen=0;
    if(reset){
      this.nav.clear();
      this.turn=null;
      this.trailOut.mesh.visible=false;
    }
  }
  update(camera,dt,snap,input,quality){
    const {p,nav}=this;
    const {tracker}=p;
    if(this.spawn!==tracker.spawn){
      this.spawn=tracker.spawn;
      this.hide();
    }
    const prior=nav.node;
    if(prior&&p.currentTrail?.id!==prior.trailId){
      const taken=nav.exits.find(b=>b.targetTrail===p.currentTrail);
      if(taken&&Math.abs(nav.along-taken.hostDistM)<34){
        // Leave a little paint down the new route after the sign hands
        // over to the next junction. Use the outgoing centreline now.
        this.turn=taken;
        this.turnTime=0;
      }
    }
    const steer=Number(input.right)-Number(input.left)||(Math.abs(p.leanAngle)>.17?Math.sign(p.leanAngle):0);
    const next=nav.update(dt,steer);
    if(next!==prior||steer)this.hover=null;
    this.clock+=dt;
    if(!next&&!this.layer.hidden){
      this.hide(false);
      for(const s of this.slots)s.strip.mesh.visible=false;
    }
    if(this.turn){
      const b=this.turn;
      const distance=(tracker.course?.along??0)-b.targetEntryDistM;
      this.turnTime+=dt;
      if(b.targetTrail!==p.currentTrail||distance>68||this.turnTime>3.6||p.crashTimer>0||
        next&&next.distM-nav.along<60){
        this.turn=null;
        this.trailOut.mesh.visible=false;
      }else{
        const alpha=1-THREE.MathUtils.smoothstep(this.turnTime,.65,3.6);
        this.trailOut.draw(this.world,b,0,-distance,.72,alpha,this.clock,quality);
      }
    }
    this.group.visible=!!(next||this.turn);
    if(!next)return;
    this.camera=camera;
    this.quality=quality;
    this.draw(camera,quality,dt,snap||next!==prior||this.layer.hidden);
  }
  draw(camera,quality,dt,snap){
    const {world,slots,nav,debug,markers}=this,{exits,suggested,along}=nav;
    const {pin}=this.p.tracker;
    const focus=pin||this.hover||nav.focus;
    const w=window.innerWidth,h=window.innerHeight;
    this.layer.hidden=false;
    this.group.visible=true;
    camera.updateMatrixWorld();
    const resize=!this.box||this.box.w!==w||this.box.h!==h||markers.length!==exits.length;
    if(resize){
      this.box=guideLayout(w,h,exits.length);
      this.layer.style.setProperty('--sign-w',this.box.width+'px');
      this.layer.style.setProperty('--sign-h',this.box.height+'px');
    }
    const box=this.box;
    debug.totalBranches=markers.length=exits.length;
    debug.rejectedOccluded=debug.rejectedScreen=0;
    for(let i=0;i<slots.length;i++){
      const slot=slots[i],{card,wire,strip,status}=slot,b=exits[i];
      if(!b){
        if(!card.hidden){
          card.hidden=true;
          wire.style.display='none';
          slot.screen=false;
          strip.mesh.visible=false;
        }
        continue;
      }
      const fresh=resize||snap||slot.exit!==b;
      if(slot.exit!==b)bind(slot,b,i,world);
      if(card.hidden)card.hidden=false;
      const left=b.hostDistM-along;
      const dist=Math.max(0,Math.round(left));
      rotateArrow(slot,i,turnBearing(this.p,b,slot.mark,left),fresh?0:dt);
      const on=focus===b,locked=pin===b;
      const selected=locked?'pinned':on?'aimed':focus?'secondary':'';
      if(card.dataset.focus!==selected){
        card.dataset.focus=selected;
        wire.classList.toggle('ar-on',on);
        card.setAttribute('aria-pressed',String(locked));
      }
      const near=left<34;
      const steering=on||!focus;
      const far=left>145;
      const phase=near?'turn':far?'far':'approach';
      if(card.dataset.phase!==phase)card.dataset.phase=phase;

      target.copy(slot.mark).project(camera);
      const sx=px((1+target.x)*w*.5),sy=px((1-target.y)*h*.5);
      const inView=target.z>0&&target.z<1&&sx>10&&sx<w-10&&sy>15&&sy<h*.77;
      if(inView){
        const clearance=sightline(world,camera.position,slot.mark);
        if(fresh||Math.abs(clearance)>.18)slot.crest=clearance<0;
      }else slot.crest=false;
      if(slot.crest)debug.rejectedOccluded++;
      if(!inView)debug.rejectedScreen++;
      const anchor=inView&&!slot.crest;
      const targetPosition=placeGuide(box,exits,i,anchor?sx:w*.5,anchor?sy:h*.53);
      const response=fresh?1:1-Math.exp(-dt*13);
      slot.x+=(targetPosition.x-slot.x)*response;
      slot.y+=(targetPosition.y-slot.y)*response;
      const pos='translate3d('+Math.round(slot.x-box.width*.5)+'px,'+Math.round(slot.y-box.height*.5)+'px,0)';
      if(slot.transform!==pos){
        slot.transform=pos;
        card.style.transform=pos;
      }
      const factor=clamp((sightRange+3-left)/15,.45,1)*clamp((left+nav.hold)/7,.12,1);
      const opacity=+(factor*(steering?1:pin?.64:.84)).toFixed(2);
      if(slot.alpha!==opacity){
        card.style.opacity=wire.style.opacity=String(opacity);
        slot.alpha=opacity;
      }
      text(slot.measure,dist>2?dist+' m':'入口');
      const detail=locked
        ?steeringCue(left,this.p.speed,this.p.grounded,slot.liveDir,this.touchLayer?.hidden===false)
        :b===suggested?'任务路线':slot.crest?'坡后':near?direction[slot.liveDir]:slot.length;
      const cue=locked&&detail!=='已锁定';
      if(cue!==slot.cue){
        slot.cue=cue;
        card.classList.toggle('ar-steer',cue);
      }
      text(slot.detail,detail);
      pointTo(slot,box,sx,sy,anchor);
      const weight=locked?1:on?.85:focus?0:.36;
      slot.weight+=(weight-slot.weight)*(fresh||!dt?1:1-Math.exp(-dt*18));
      const lane=exits.length===1?0:i?1:-1;
      strip.draw(world,b,lane,left,slot.weight,factor*(steering?1:pin?.18:.43),this.clock,quality);
      Object.assign(status,{distM:dist,sx,sy,opacity,isFar:far,anchored:slot.screen,
        x:Math.round(slot.x),y:Math.round(slot.y),locked,highlighted:on,crest:slot.crest});
      markers[i]=status;
    }
  }
}
