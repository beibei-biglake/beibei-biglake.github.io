import {Vector3} from '../vendor/three.module.min.js';

const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const label=(el,str)=>{if(el.textContent!==str)el.textContent=str};
const decimal=x=>x.toFixed(1);
const km=x=>(x*.001).toFixed(2)+' km';
export const degree=x=>x<-.5?'上坡 '+Math.round(-x)+'°':'坡度 '+Math.max(0,Math.round(x))+'°';

// Horizontal metres, in the same coordinate system as the turn gates.
// Use a 32 m window for grade instead of an unstable single terrain cell.
export class RouteSection {
  constructor(points,nodes=[]){
    this.nodes=nodes;
    this.points=points;
    const metres=this.metres=new Float64Array(points.length);
    let lo=Infinity,hi=-Infinity;
    for(let i=0;i<points.length;i++){
      const [x,y,z]=points[i];
      if(i){
        const a=points[i-1];
        metres[i]=metres[i-1]+Math.hypot(x-a[0],z-a[2]);
      }
      hi=Math.max(y,hi);
      lo=Math.min(y,lo);
    }
    this.lo=lo;
    this.hi=hi;
    this.total=metres.at(-1);
  }
  sample(at){
    const {metres,points}=this;
    let first=0,last=points.length-1;
    while(last-first>1){
      const mid=(last+first)>>1;
      if(metres[mid]>at)last=mid;
      else first=mid;
    }
    const t=clamp((at-metres[first])/Math.max(.0001,metres[last]-metres[first]),0,1);
    const a=points[first],b=points[last];
    return {x:a[0]+(b[0]-a[0])*t,y:a[1]+(b[1]-a[1])*t,z:a[2]+(b[2]-a[2])*t};
  }
  read(at,snap=0){
    let gate=null,gap=Math.max(snap,1);
    for(const n of this.nodes){
      const diff=Math.abs(n.distM-at);
      if(diff<=gap){gate=n;gap=diff}
    }
    const m=clamp(gate&&snap?gate.distM:at,0,this.total);
    const l=Math.max(0,m-16),r=Math.min(this.total,m+16);
    const grade=Math.atan2(this.sample(l).y-this.sample(r).y,r-l)*180/Math.PI;
    return {...this.sample(m),m,grade,gate};
  }
  screenX(m){return 300*m/Math.max(.1,this.total)}
  screenY(y){return 4+36*(this.hi-y)/Math.max(1,this.hi-this.lo)}
  path(){
    return this.points.map((p,i)=>(i?'L':'M')+decimal(this.screenX(this.metres[i]))+' '+decimal(this.screenY(p[1]))).join('');
  }
}

const spot=new Vector3();
export function projectReading(loc,camera,width,height,rect){
  spot.set(loc.x,loc.y+5.4,loc.z).project(camera);
  const x=(1+spot.x)*.5*width,y=(1-spot.y)*.5*height;
  if(x<rect.left||x>rect.right||y<rect.top||y>rect.bottom||spot.z< -1||spot.z>1)return null;
  return {x,y};
}

// An accessible slider over the terrain profile, with an external cursor
// projected onto the same survey line. No new camera or physics state.
export class RouteProfile {
  constructor(parent,track){
    const card=this.card=document.createElement('div');
    this.track=track;
    this.practice=document.getElementById('btn-practice');
    card.className='sb-profile';
    card.hidden=true;
    card.innerHTML=`
      <div class="sb-metrics"><b></b><span></span><span></span></div>
      <div class="sb-section">
        <svg viewBox="0 0 300 46" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="grade-fill" x2="0" y2="1">
            <stop stop-color="currentColor" stop-opacity=".47"/>
            <stop offset="1" stop-color="currentColor" stop-opacity=".05"/>
          </linearGradient></defs>
          <path class="sb-area" fill="url(#grade-fill)"/>
          <path class="sb-line" fill="none" stroke="currentColor" stroke-width="2"/>
          <path class="sb-crossings" fill="none" stroke="white" stroke-width="2.4"/>
          <g class="sb-reading"><path d="M0 0V46" stroke="white" stroke-dasharray="2 2"/>
            <circle r="3.5" fill="currentColor" stroke="white" stroke-width="2"/>
          </g>
        </svg>
        <input type="range" min="0" max="1000" step="1" aria-label="沿雪道查看海拔和坡度">
      </div>`;
    parent.before(card);
    const find=s=>card.querySelector(s);
    this.values=find('.sb-metrics').children;
    this.line=find('.sb-line');
    this.area=find('.sb-area');
    this.gates=find('.sb-crossings');
    this.dot=find('.sb-reading');
    const range=this.input=find('input');
    const follow=e=>{
      if(!this.route||e.pointerType==='touch'&&!e.buttons)return;
      const rect=range.getBoundingClientRect();
      this.seek(clamp((e.clientX-rect.x)/rect.width,0,1),5/Math.max(1,rect.width));
    };
    range.addEventListener('pointermove',follow);
    range.addEventListener('input',()=>this.seek(range.valueAsNumber/1000,.014));
    range.addEventListener('pointerdown',e=>{
      range.setPointerCapture(e.pointerId);
      follow(e);
    });
    range.addEventListener('keydown',e=>{
      if((e.code==='ArrowUp'||e.code==='ArrowDown')&&this.gateCount){
        e.preventDefault();
        const {nodes,total}=this.route.section;
        const here=range.valueAsNumber*total/1000;
        const next=e.code==='ArrowDown'?nodes.find(n=>n.distM>here+3)||nodes[0]:
          [...nodes].reverse().find(n=>n.distM<here-3)||nodes.at(-1);
        this.seek(next.distM/total,.001);
      }
      if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
        e.preventDefault();
        this.seek(clamp((range.valueAsNumber+(e.code==='ArrowLeft'?-12:12))/1000,0,1));
      }
    });
    range.addEventListener('blur',()=>this.stop());
    range.addEventListener('pointerleave',e=>{if(!e.buttons&&!range.matches(':focus-visible'))this.stop()});
    range.addEventListener('pointercancel',()=>this.stop());
  }
  choose(route){
    this.route=route?.section?route:null;
    this.offer(this.route?.section.nodes[0]);
    this.card.hidden=!this.route;
    if(!this.route)return;
    const section=route.section;
    const d=section.path();
    this.card.dataset.level=route.meta.difficulty;
    this.line.setAttribute('d',d);
    this.area.setAttribute('d',d+'L300 46H0Z');
    const gates=section.nodes.map(n=>{
      const x=section.screenX(n.distM),y=section.screenY(section.sample(n.distM).y);
      return 'M'+decimal(x)+' '+decimal(y-3.4)+'v6.8';
    });
    this.gates.setAttribute('d',gates.join(''));
    this.gateCount=gates.length;
    this.input.title=gates.length?'沿曲线查看坡度和分道方向，上下键切换岔口':'沿曲线查看海拔和坡度';
    this.rest();
  }
  offer(node){
    this.gate=node||null;
    this.practice.hidden=!node;
    if(node){
      const m=Math.round(node.distM);
      this.practice.textContent='练习 '+m+' m 岔口';
      this.practice.title='从岔口前出发，不计个人纪录。沿剖面图选择其他岔口';
    }
  }
  rest(){
    const {route}=this;
    if(!route)return;
    const {points}=route.section;
    label(this.values[0],'海拔剖面');
    label(this.values[1],this.gateCount?this.gateCount+' 处岔口':'直达');
    label(this.values[2],Math.round(points[0][1])+' → '+Math.round(points.at(-1)[1])+' m');
    this.dot.style.display='none';
    this.input.value='0';
    this.input.setAttribute('aria-valuetext','起点海拔 '+Math.round(points[0][1])+' 米');
  }
  show(loc){
    if(!this.route)return;
    const s=this.route.section;
    this.dot.style.display='';
    this.dot.setAttribute('transform','translate('+decimal(s.screenX(loc.m))+' 0)');
    this.dot.lastElementChild.setAttribute('cy',decimal(s.screenY(loc.y)));
    const pos=loc.gate?Math.round(loc.m)+' m 岔口':km(loc.m),height='海拔 '+Math.round(loc.y)+' m',slope=degree(loc.grade);
    label(this.values[0],pos);
    label(this.values[1],height);
    label(this.values[2],slope);
    this.input.value=Math.round(loc.m*1000/s.total);
    this.input.setAttribute('aria-valuetext',pos+' '+height+' '+slope);
  }
  seek(fraction,snap=0){
    if(!this.route)return;
    const {section}=this.route;
    const loc=section.read(fraction*section.total,snap*section.total);
    if(loc.gate&&loc.gate!==this.gate)this.offer(loc.gate);
    this.track(loc);
  }
  stop(){this.track(null)}
}
