import {mapProjection,metresLabel,pisteLocation,timingPoint} from './piste-distance.js';
import {TrailChart} from './trail-chart.js';
import {formatTrailInfo} from './trail-format.js';

const $=id=>document.getElementById(id);
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n));
const distance=(p,q)=>Math.hypot(p.x-q.x,p.y-q.y);
const letter=(ctx,text,x,y)=>{
  ctx.strokeStyle='#05121edd';ctx.lineWidth=3;ctx.strokeText(text,x,y);ctx.fillStyle='#f2f6fa';ctx.fillText(text,x,y);
};

export class TopoMinimap {
  constructor(miniCanvas,fullCanvas,world){
    this.miniCanvas=miniCanvas;
    this.fullCanvas=fullCanvas;
    this.mini=miniCanvas.getContext('2d');
    this.full=fullCanvas.getContext('2d');
    this.world=world;
    this.chart=new TrailChart(world);
    this.heading=null;
    this.scale=1;
    this.connect();
  }
  drawMini(phys,ghost){
    if(this.miniCanvas.clientWidth===0)return;
    const ctx=this.mini,w=this.miniCanvas.width;
    const dx=phys.pos.x-(this.prevX||0),dz=phys.pos.z-(this.prevZ||0);
    const snap=this.heading===null||Math.hypot(dx,dz)>18;
    this.prevX=phys.pos.x;this.prevZ=phys.pos.z;
    const target=phys.speed>3?Math.atan2(phys.vel.x,phys.vel.z):phys.heading;
    const delta=target-this.heading;
    this.heading=snap?target:this.heading+.54*Math.atan2(Math.sin(delta),Math.cos(delta));
    const span=310+Math.min(18,phys.speed)*6;
    const view=mapProjection(phys.pos.x,phys.pos.z,80,94,160/span,this.heading);
    ctx.setTransform(w/160,0,0,w/160,0,0);
    this.chart.paint(ctx,160,160,view,phys,ghost,'mini');
  }
  region(width,height){
    const c=this.chart;
    const scale=Math.min((width-54)/(c.endX-c.startX),(height-82)/(c.endZ-c.startZ));
    const factor=this.minimum?this.scale/this.minimum:1;
    this.minimum=Math.max(.019,scale);
    this.scale=factor*this.minimum;
    if(!this.focus){
      this.focus={x:(c.endX+c.startX)/2,z:(c.endZ+c.startZ)/2};
      this.scale=this.minimum;
    }
    this.scale=clamp(this.scale,this.minimum,this.minimum*12);
    const target=this.focus;
    target.x=clamp(target.x,c.startX,c.endX);
    target.z=clamp(target.z,c.startZ,c.endZ);
    this.map=mapProjection(target.x,target.z,width/2,height/2,this.scale);
  }
  drawFull(phys,ghost){
    this.runner=phys;
    this.ghost=ghost;
    this.focus=null;
    this.drawMap();
  }
  drawMap(){
    const {runner:p,full:ctx,fullCanvas:canvas}=this;
    if(!p||canvas.clientWidth===0)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const density=clamp(devicePixelRatio,1.5,2.25);
    const width=Math.round(w*density),height=Math.round(h*density);
    if(canvas.width!==width||canvas.height!==height){
      canvas.width=width;canvas.height=height;
    }
    ctx.setTransform(width/w,0,0,height/h,0,0);
    this.region(w,h);
    this.chart.paint(ctx,w,h,this.map,p,this.ghost,'full');
    const measure=pisteLocation(this.world,p);
    const active=measure.trail;
    const title=formatTrailInfo(active,p.inPowderZone);
    const end=active.points[active.points.length-1];
    const target=timingPoint(this.world,p.activeTrail,p.startElev);
    const along=measure.onPiste?'距道尾 '+metresLabel(measure.remaining):'道外';
    const split=target&&active===p.activeTrail&&measure.onPiste&&!p.finished?
      '　·　预计计时剩余 '+metresLabel(Math.max(0,target.along-measure.along)):'';
    $('chart-meta').textContent=title.display+'　·　'+along+split;
    if(target&&!p.finished){
      const [x,y]=this.map.screen(target.x,target.z);
      ctx.fillStyle='white';ctx.fillRect(x-1,y-24,2,24);
      for(let i=0;i<5;i++)for(let j=0;j<3;j++){
        ctx.fillStyle=(i+j)%2?'#06121e':'white';
        ctx.fillRect(x+i*4,y-24+j*4,4.2,4.2);
      }
    }
    const [x,y]=this.map.screen(end[0],end[2]);
    ctx.strokeStyle='#082033';ctx.lineWidth=6;ctx.strokeRect(x-4,y-4,8,8);
    ctx.strokeStyle='#ffd077';ctx.lineWidth=2;ctx.strokeRect(x-4,y-4,8,8);
    this.drawProfile(measure,target);
    const bar=[2000,1000,500,200,100,50,20,10].find(n=>n*this.scale<Math.min(110,w*.236))||10;
    ctx.strokeStyle='#e9f4ff';ctx.lineWidth=2;ctx.beginPath();
    ctx.moveTo(16,h-19);ctx.lineTo(16,h-14);ctx.lineTo(16+bar*this.scale,h-14);
    ctx.lineTo(16+bar*this.scale,h-19);ctx.stroke();
    ctx.font='bold 12px Arial';ctx.textAlign='left';ctx.lineJoin='round';
    letter(ctx,bar+' m',16,h-24);
    if(w>525)letter(ctx,'山顶朝上  /  50 m 等高线',16,24);
    $('chart-in').disabled=this.scale>=this.minimum*11.99;
    $('chart-out').disabled=this.scale<=this.minimum*1.001;
  }
  drawProfile(measure,target){
    const canvas=$('chart-profile');
    if(!canvas.clientWidth)return;
    const w=canvas.clientWidth,h=canvas.clientHeight;
    const r=2;
    if(canvas.width!==w*r||canvas.height!==h*r){canvas.width=w*r;canvas.height=h*r}
    const ctx=canvas.getContext('2d');
    ctx.setTransform(r,0,0,r,0,0);
    ctx.clearRect(0,0,w,h);
    const {trail,progress}=measure;
    const pts=trail.points,cum=this.world.trailCumMap.get(trail.id);
    const lowest=Math.min(...pts.map(p=>p[1])),highest=Math.max(...pts.map(p=>p[1]));
    const x=t=>14+(w-28)*t,y=value=>27+(h-53)*(highest-value)/Math.max(15,highest-lowest);
    const path=new Path2D();
    let current=pts[0][1];
    for(let i=0;i<pts.length;i++){
      const fraction=cum[i]/cum[cum.length-1];
      path.lineTo(x(fraction),y(pts[i][1]));
      if(fraction<=progress)current=pts[i][1];
    }
    const area=new Path2D(path);
    area.lineTo(x(1),h-19);area.lineTo(x(0),h-19);area.closePath();
    const fill=ctx.createLinearGradient(0,15,0,h);
    fill.addColorStop(0,'#3d899d94');fill.addColorStop(1,'#19425f38');
    ctx.fillStyle=fill;ctx.fill(area);
    ctx.strokeStyle='#92d5fa';ctx.lineWidth=2;ctx.stroke(path);
    ctx.beginPath();ctx.moveTo(x(0),h-19);ctx.lineTo(x(1),h-19);
    ctx.strokeStyle='#bcd6ef49';ctx.lineWidth=1;ctx.stroke();
    ctx.font='600 12px system-ui';ctx.fillStyle='#c5deec';ctx.textAlign='left';
    ctx.fillText('海拔  '+Math.round(pts[0][1])+' m',x(0),15);
    ctx.fillText('起点',x(0),h-3);
    ctx.textAlign='right';
    ctx.fillText(Math.round(pts.at(-1)[1])+' m',x(1),h-3);
    ctx.fillText(metresLabel(trail.lengthM),x(1),15);
    if(target&&trail===this.runner.activeTrail){
      const i=x(target.along/cum.at(-1));
      ctx.strokeStyle='#ffd077';ctx.setLineDash([3,3]);
      ctx.beginPath();ctx.moveTo(i,26);ctx.lineTo(i,h-19);ctx.stroke();
      ctx.setLineDash([]);ctx.fillStyle='#ffd077';
      ctx.font='bold 10px system-ui';
      ctx.fillText('计时点',i-4,35);
    }
    if(measure.onPiste){
      const i=x(progress),j=y(current);
      ctx.lineWidth=2;ctx.strokeStyle='#fff';ctx.fillStyle='#ff753d';
      ctx.beginPath();ctx.arc(i,j,5,0,Math.PI*2);ctx.fill();ctx.stroke();
    }
  }
  drawFinishReplay(canvas,phys){
    if(!canvas)return;
    const w=canvas.width,h=canvas.height;
    const points=phys.activeTrail.points;
    const xs=points.map(p=>p[0]),zs=points.map(p=>p[2]);
    for(const p of phys.breadcrumb){xs.push(p[0]);zs.push(p[1])}
    let x=Math.min(...xs),z=Math.min(...zs);
    const dx=Math.max(...xs)-x,dz=Math.max(...zs)-z;
    const scale=Math.min((w-56)/(dx+32),(h-44)/(dz+32));
    const map=mapProjection(x+dx/2,z+dz/2,w/2,h/2,scale);
    this.chart.paint(canvas.getContext('2d'),w,h,map,phys,null,'result');
  }
  zoom(ratio,u=this.fullCanvas.clientWidth/2,v=this.fullCanvas.clientHeight/2){
    const [x,z]=this.map.world(u,v),s=clamp(this.scale*ratio,this.minimum,this.minimum*12);
    this.focus.x=x+(this.focus.x-x)*this.scale/s;
    this.focus.z=z+(this.focus.z-z)*this.scale/s;
    this.scale=s;
    this.drawMap();
  }
  connect(){
    const el=this.fullCanvas,pointers=new Map();
    $('chart-in').onclick=()=>this.zoom(1.42);
    $('chart-out').onclick=()=>this.zoom(1/1.42);
    $('chart-all').onclick=()=>{this.focus=null;this.drawMap()};
    $('chart-here').onclick=()=>{
      this.focus={x:this.runner.pos.x,z:this.runner.pos.z};
      this.scale=this.minimum*4.4;
      this.drawMap();
    };
    el.addEventListener('wheel',e=>{
      e.preventDefault();
      this.zoom(Math.exp(clamp(-e.deltaY*.002,-.44,.44)),e.offsetX,e.offsetY);
    },{passive:false});
    el.addEventListener('pointerdown',e=>{
      if(pointers.size===2)return;
      el.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId,{x:e.offsetX,y:e.offsetY});
    });
    el.addEventListener('pointermove',e=>{
      const p=pointers.get(e.pointerId);
      if(!p)return;
      const {offsetX:x,offsetY:y}=e;
      const k=this.scale*pointers.size;
      this.focus.x+=(x-p.x)/k;
      this.focus.z+=(y-p.y)/k;
      if(pointers.size===2){
        const q=[...pointers.values()].find(v=>v!==p);
        this.zoom(Math.max(2,distance({x,y},q))/Math.max(2,distance(p,q)),(x+q.x)*.5,(y+q.y)*.5);
      }else this.drawMap();
      p.x=x;p.y=y;
    });
    for(const event of ['pointerup','pointercancel','lostpointercapture']){
      el.addEventListener(event,e=>pointers.delete(e.pointerId));
    }
    new ResizeObserver(()=>this.drawMap()).observe(el);
  }
}
