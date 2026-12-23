import {turnSample} from './piste-joins.js';
import {formatTrailInfo} from './trail-format.js';

const {min,max,round,abs,hypot}=Math;
const limit=(n,lo=0,hi=1)=>min(hi,max(lo,n));
const color={easy:'#61dfae',intermediate:'#58c3ff',advanced:'#f0f5ff',park:'#caa2ff'};
const font='"Microsoft YaHei", "PingFang SC", sans-serif';
const gold='#ffd077';
const selected={easy:'#53efb6',intermediate:'#49cdff',advanced:'#ff7968'};

// A selected path starts at the turn and runs only down the exit. An
// upstream segment crossing our course must never look like a U-turn.
function routeFromTurn(world,b){
  const p=new Path2D();
  for(let d=-24;d<=26;d+=2){
    const t=turnSample(world,b,d);
    if(d===-24)p.moveTo(t.x,t.z);
    else p.lineTo(t.x,t.z);
  }
  const trail=b.targetTrail,cum=world.trailCumMap.get(trail.id);
  for(let i=1;i<cum.length;i++){
    if(cum[i]<=b.targetEntryDistM+26)continue;
    const pt=trail.points[i];
    p.lineTo(pt[0],pt[2]);
  }
  return p;
}

// A single relief raster shared by the compass, trail chart and result card.
// Gradients are in metres and contours are spaced at 50 m of elevation.
function relief(world){
  const raster=document.createElement('canvas');
  const size=raster.width=raster.height=1024;
  const span=world.manifest.worldSizeM;
  const ctx=raster.getContext('2d',{alpha:false}),image=ctx.createImageData(size,size);
  const heights=world.renderHeights||world.heights;
  const dim=Math.round(Math.sqrt(heights.length));
  const stride=(dim-1)/size,m=span/size;
  const d=image.data;
  for(let j=0;j<size;j++)for(let i=0;i<size;i++){
    const x=limit(round((i+.5)*stride),1,dim-2);
    const y=limit(round((j+.5)*stride),1,dim-2);
    const k=y*dim+x;
    const u=heights[k],dx=heights[k+1]-heights[k-1],dz=heights[k+dim]-heights[k-dim];
    const edge=Math.sqrt(dx*dx+dz*dz);
    const dy=m*2/stride;
    const ramp=limit((u-505)/943);
    const sun=(.641*dx+.714*dz+.318*dy)/Math.sqrt(edge*edge+dy*dy);
    const contour=limit(1-abs(u-50*round(u/50))/max(.45,.52*stride*edge));
    const hill=limit(.13+ramp*.41+sun*.39+contour*.11);
    const t=4*(j*size+i);
    d[t]=8+hill*47;
    d[t+1]=22+hill*68;
    d[t+2]=35+hill*76;
    d[t+3]=255;
  }
  ctx.putImageData(image,0,0);
  return raster;
}
function path(pts,i=2){
  const p=new Path2D();
  p.moveTo(pts[0][0],pts[0][i]);
  for(let j=1;j<pts.length;j++)p.lineTo(pts[j][0],pts[j][i]);
  return p;
}
function route(tr){
  const xs=tr.points.map(p=>p[0]),zs=tr.points.map(p=>p[2]);
  return {tr,p:path(tr.points),x0:min(...xs),x1:max(...xs),z0:min(...zs),z1:max(...zs)};
}
function line(ctx,p,width,ink){
  ctx.strokeStyle=ink;
  ctx.lineWidth=width;
  ctx.stroke(p);
}
function dot(ctx,x,y,r,fill,edge='#092030'){
  ctx.beginPath();
  ctx.arc(x,y,r,0,2*Math.PI);
  ctx.fillStyle=fill;
  ctx.fill();
  ctx.lineWidth=1.5;
  ctx.strokeStyle=edge;
  ctx.stroke();
}
function cursor(ctx,x,y,yaw,r){
  ctx.save();
  ctx.translate(x,y);
  ctx.rotate(yaw);
  ctx.scale(r,r);
  ctx.beginPath();
  ctx.moveTo(0,-1.22);
  ctx.lineTo(.845,.94);ctx.lineTo(0,.578);ctx.lineTo(-.845,.94);
  ctx.closePath();
  ctx.lineJoin='round';ctx.fillStyle='#ff6734';
  ctx.strokeStyle='#071720';ctx.lineWidth=5.7/r;ctx.stroke();
  ctx.strokeStyle='white';ctx.lineWidth=2.9/r;ctx.stroke();ctx.fill();
  ctx.restore();
}

export class TrailChart{
  constructor(world){
    this.world=world;
    this.relief=relief(world);
    this.trails=world.trails.filter(t=>t.points.length>1).map(route);
    this.lifts=world.lifts.filter(t=>t.points.length>1).map(route);
    this.transfers=(world.transferLanes||[]).map(route);
    this.worldSize=world.manifest.worldSizeM;
    this.startX=Math.min(...this.trails.map(t=>t.x0));
    this.endX=Math.max(...this.trails.map(t=>t.x1));
    this.startZ=Math.min(...this.trails.map(t=>t.z0));
    this.endZ=Math.max(...this.trails.map(t=>t.z1));
  }
  paint(ctx,w,h,projection,phys,ghost,mode){
    const {world}=this,mini=mode==='mini',full=mode==='full';
    const {a,b,scale,tx,ty,screen}=projection;
    const [x,z]=projection.world(w/2,h/2);
    const radius=hypot(w,h)/scale*.505;
    const visible=r=>r.x0<x+radius&&r.x1>x-radius&&r.z0<z+radius&&r.z1>z-radius;
    const active=phys.currentTrail?.points?phys.currentTrail:phys.activeTrail;
    ctx.save();
    ctx.fillStyle='#0a1b29';
    ctx.fillRect(0,0,w,h);
    ctx.save();
    ctx.transform(a,b,-b,a,tx,ty);
    const span=this.worldSize;
    ctx.drawImage(this.relief,-span/2,-span/2,span,span);
    ctx.lineJoin=ctx.lineCap='round';
    const width=1/scale;
    ctx.setLineDash([width*3,width*4]);
    for(const r of this.lifts)if(visible(r))line(ctx,r.p,width*(mini?1.12:1.45),'#ff997d99');
    ctx.setLineDash([]);
    let focus=null;
    for(const r of this.trails){
      if(!visible(r))continue;
      if(r.tr===active||r.tr.id===active.id){focus=r;continue}
      const tr=r.tr;
      const lane=mini?2.42:!full?1.46:tr.isFeatured?2.9:1.88;
      ctx.globalAlpha=mini ? .86 : tr.isFeatured ? .97 : .59;
      line(ctx,r.p,width*(lane+1.5),'#0c1a25d4');
      line(ctx,r.p,width*lane,color[tr.isPark?'park':tr.difficulty]||color.intermediate);
    }
    ctx.globalAlpha=1;
    const transfer=phys.transfer?.lane;
    for(const r of this.transfers){
      if(!visible(r))continue;
      if(r.tr===transfer)focus=r;
      else line(ctx,r.p,width*(mini?1.73:1.27),'#9eeac4b3');
    }
    if(focus){
      line(ctx,focus.p,width*(full?7.7:6.32),'#101921');
      line(ctx,focus.p,width*(full?4.8:4.1),gold);
    }
    const pin=(full||mini)&&phys.tracker?.pin;
    if(pin){
      if(this.guide!==pin){
        this.guide=pin;
        this.selectedPath=routeFromTurn(world,pin);
      }
      line(ctx,this.selectedPath,width*7.5,'#081621');
      line(ctx,this.selectedPath,width*5,selected[pin.levelKey]||gold);
      ctx.setLineDash([width*3,width*4]);
      line(ctx,this.selectedPath,width*1.6,'#0c1b32');
      ctx.setLineDash([]);
    }
    const history=phys.breadcrumb;
    if(history.length>1){
      const trace=path(history,1);
      line(ctx,trace,width*4.1,'#381e28');
      line(ctx,trace,width*2.8,'#ff7a58');
    }
    ctx.restore();
    const [px,py]=screen(phys.pos.x,phys.pos.z);
    this.notes(ctx,w,h,screen,phys,active,mode,px,py);
    if(ghost?.ghostVisible){
      const [gx,gy]=screen(ghost.ghostPos.x,ghost.ghostPos.z);
      dot(ctx,gx,gy,4.88,'#4af0eb','#fff');
    }
    if(mini){
      const north=Math.atan2(b,-a);
      ctx.save();
      ctx.translate(w*.5,h*.5);
      ctx.strokeStyle='#d1f0ff61';
      for(let i=0;i<24;i++){
        ctx.rotate(Math.PI/12);
        ctx.beginPath();
        ctx.moveTo(0,h*.494);ctx.lineTo(0,h*(i%3===2 ? .448 : .472));ctx.stroke();
      }
      ctx.fillStyle='#fff';ctx.textAlign='center';ctx.textBaseline='middle';
      ctx.font='bold 10px Arial';
      ctx.shadowColor='#091826';ctx.shadowBlur=3;
      ctx.fillText('N',Math.sin(north)*w*.399,Math.cos(north)*h*.399);
      ctx.restore();
    }
    cursor(ctx,px,py,Math.atan2(a*Math.sin(phys.heading)-b*Math.cos(phys.heading),
      -b*Math.sin(phys.heading)-a*Math.cos(phys.heading)),mini?8.1:full?10.3:7.8);
    ctx.restore();
  }
  notes(ctx,w,h,screen,phys,active,mode,px,py){
    const {world}=this;
    const mini=mode==='mini',full=mode==='full',small=full&&w<560;
    const blocked=[[px-15,py-15,px+15,py+15]];
    if(full)blocked.push([w-(small?154:190),0,w,small?45:58],[0,h-47,small?87:128,h]);
    ctx.textAlign='center';ctx.textBaseline='middle';
    function label(text,x,y,ink,large=false,lift=false){
      if(!text||x<0||y<0||x>w||y>h)return false;
      const size=mini?10.5:small?11:large?14:lift?10.5:12;
      ctx.font=(large?'bold ':'650 ')+size+'px '+font;
      const tw=ctx.measureText(text).width+10,th=size+6;
      const frames=[[0,0],[0,-15],[0,16],[tw*.55+5,0],[-tw*.55-5,0]];
      for(const [cx,cy] of frames){
        const x0=x+cx-tw/2,y0=y+cy-th/2,x1=x0+tw,y1=y0+th;
        if(x0<3||y0<3||x1>w-3||y1>h-3)continue;
        if(mini&&hypot(abs(x+cx-w*.5)+tw*.5,abs(y+cy-h*.5)+th*.5)>w*.436)continue;
        if(blocked.some(b=>x0<b[2]+3&&x1>b[0]-3&&y0<b[3]+3&&y1>b[1]-3))continue;
        blocked.push([x0,y0,x1,y1]);
        if(cx||cy){
          ctx.strokeStyle=ink;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+cx,y+cy);ctx.stroke();
        }
        ctx.fillStyle=large?'#092131f5':'#071522df';
        ctx.strokeStyle=ink;ctx.lineWidth=lift ? .65 : 1;
        ctx.beginPath();ctx.roundRect(x0,y0,tw,th,large?6:4);ctx.fill();ctx.stroke();
        ctx.fillStyle=ink;ctx.fillText(text,x+cx,y+cy+.6);
        return true;
      }
      return false;
    }
    const pin=phys.tracker?.pin;
    if(pin&&(full||mini)){
      const m=turnSample(world,pin,mini?48:Math.min(230,pin.lenM*.35));
      const title=pin.info.code||pin.info.name;
      label(title,...screen(m.x,m.z),selected[pin.levelKey]||gold,true);
    }
    if(full||mini)for(const {tr:{dock}} of this.transfers){
      const [x,y]=screen(dock.gate.x,dock.gate.z);
      if(x<0||x>w||y<0||y>h)continue;
      const color=dock.chair?'#ff928b':'#79d9ff';
      dot(ctx,x,y,3.5,color,'#fff');
      label(dock.code+(mini?'索':'索下站'),x,y-15,color,true,true);
    }
    if(full){
      for(const b of world.manifest.baseAreas){
        if(small&&active.points.at(-1)&&Math.hypot(b.x-active.points.at(-1)[0],b.z-active.points.at(-1)[2])>519)continue;
        const [x,y]=screen(b.x,b.z);
        dot(ctx,x,y,4,'#effbff');
        label(b.name.replace(/^Base-\d+\s*/,'').split(' ')[0],x,y+17,'#e4f5ff',true);
      }
      for(const peak of world.manifest.peaks){
        const [x,y]=screen(peak.x,peak.z);
        ctx.fillStyle=gold;
        ctx.beginPath();ctx.moveTo(x-6,y+3);ctx.lineTo(x,y-7);ctx.lineTo(x+6,y+3);ctx.fill();
        label(small?peak.name.split(' ')[0]:peak.name.split('/')[0].trim(),x,y-23,gold,true);
      }
      for(const r of this.trails){
        if(r.tr===pin?.targetTrail||(small||!r.tr.isFeatured)&&r.tr!==active)continue;
        const t=r.tr,info=formatTrailInfo(t);
        const ink=t===active?gold:color[t.difficulty]||color.intermediate;
        for(const pct of [.59,.38,.21,.75,.083,.914]){
          const m=t.points[round((t.points.length-1)*pct)];
          if(label(info.code||info.name,...screen(m[0],m[2]),ink))break;
        }
      }
    }
    const branches=world.arJunctionsByTrail?.get(active.id)||[];
    for(const j of world.junctions){
      const [x,y]=screen(j.x,j.z);
      if(!full||x<0||y<0||x>w||y>h||hypot(x-px,y-py)<16)continue;
      if(blocked.some(b=>x>b[0]-6&&x<b[2]+6&&y>b[1]-6&&y<b[3]+6))continue;
      const done=phys.visitedJunctions.has(j.id);
      dot(ctx,x,y,3.8,done?'#4adda4':'#102131',done?'#c1ffe5':gold);
      blocked.push([x-4,y-4,x+4,y+4]);
    }
    if(mini){
      const codes=new Set(pin?[pin.info.code||pin.info.name]:[]);
      for(const node of branches)for(const br of node.branches){
        const code=br.display.split('-')[0];
        if(codes.size>=2||codes.has(code)||code.length>4)continue;
        const [x,,z]=br.entryAnchor;
        if(label(code,...screen(x,z),color[br.levelKey]||'#fff'))codes.add(code);
      }
    }else if(full&&!small){
      for(const {tr} of this.lifts){
        if(!/^[A-Z]{1,2}$/.test(tr.name))continue;
        const p=tr.points[Math.floor(tr.points.length/2)];
        label(tr.name+'索',...screen(p[0],p[2]),'#ffb494',false,true);
      }
    }
  }
}
