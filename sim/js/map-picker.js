import {RouteSection,degree} from './route-profile.js';
import {Vector3} from '../vendor/three.module.min.js';

// Cache projected segments only when orbit, zoom or viewport changes.
// Coordinates and tolerances are CSS pixels, independent of WebGL resolution.
export class MapPicker {
  constructor(){
    this.segments=[];
    this.point=new Vector3();
  }
  project(routes,camera,rect,width,height){
    const list=this.segments,p=this.point;
    this.rect=rect;
    let index=0;
    for(const [id,r] of routes){
      if(!r.meta)continue;
      if(!r.section&&r.meta.kind!=='powder')r.section=new RouteSection(r.points);
      let x,y,valid=false,i=0;
      for(const point of r.points){
        p.fromArray(point);
        p.y+=5.4;
        p.project(camera);
        const inside=p.z>=-1&&p.z<1;
        const u=(1+p.x)*.5*width,v=(1-p.y)*.5*height;
        if(valid&&inside){
          const dx=u-x,dy=v-y,dd=dx*dx+dy*dy;
          if(dd>.0001){
            const item=list[index]||(list[index]={});
            item.x=x;item.y=y;item.dx=dx;item.dy=dy;item.inv=1/dd;
            item.id=id;
            item.index=i;
            item.section=r.section;
            index++;
          }
        }
        x=u;y=v;valid=inside;i++;
      }
    }
    list.length=index;
  }
  closest(x,y,touch,previous){
    const r=this.rect;
    if(!r||x<r.left||x>r.right||y<r.top||y>r.bottom)return null;
    const radius=touch?17:10;
    let best=null,score=Infinity,fraction=0;
    for(const s of this.segments){
      const t=Math.max(0,Math.min(1,((x-s.x)*s.dx+(y-s.y)*s.dy)*s.inv));
      const cx=s.x+t*s.dx,cy=s.y+t*s.dy;
      const d=(x-cx)**2+(y-cy)**2;
      if(d>radius*radius)continue;
      // At crossings, a one-pixel hand tremor shouldn't swap two routes.
      const cost=d-(s.id===previous?5:0);
      if(cost<score){
        best=s;
        fraction=t;
        score=cost;
      }
    }
    if(!best)return null;
    const {id,x:ax,y:ay,dx,dy,section,index}=best;
    const result={id,x:ax+fraction*dx,y:ay+fraction*dy};
    if(section){
      const m=section.metres;
      result.reading=section.read(m[index-1]+fraction*(m[index]-m[index-1]));
    }
    return result;
  }
}

const level={easy:'初级',intermediate:'中级',advanced:'高级',park:'公园',powder:'粉雪'};
// A pointer can be right under a station. Try all quadrants, score the
// actual rectangles and favour the previous one until a label is in danger.
export function placeReading(hit,rect,boxes,previous,expanded,size=196){
  const {x,y}=hit;
  const w=Math.min(size,rect.width-6),h=expanded?77:58;
  const options=[[19,-h-20],[-w-19,-h-20],[19,18],[-w-19,18],
    [-w/2,-h-35],[-w/2,37],[32,-h/2],[-w-32,-h/2]];
  // Recover a short path around crowded starts, not just an empty box.
  for(const d of [45,79,111,149]){
    for(const shift of [-w+34,-w*.5,-34]){
      options.push([shift,-d-h],[shift,d]);
    }
    for(const shift of [-h-12,-h*.5,12]){
      options.push([-w-d,shift],[d,shift]);
    }
  }
  for(const [a,b] of boxes.map(p=>[p.x-x,p.y-y])){
    for(const left of [-w-18,18,-w*.5]){
      options.push([left,b-h-25],[left,b+25]);
    }
    if(Math.abs(a)<w+32){
      options.push([a-w-62,-h*.5],[a+62,-h*.5]);
    }
  }
  let best;
  for(let i=0;i<options.length;i++){
    const [a,b]=options[i];
    const left=Math.max(rect.left+2,Math.min(rect.right-w-2,x+a));
    const top=Math.max(rect.top+2,Math.min(rect.bottom-h-2,y+b));
    const u=Math.max(left,Math.min(left+w,x)),v=Math.max(top,Math.min(top+h,y));
    const length=Math.hypot(x-u,y-v);
    let cost=(i===previous?-24:0)+Math.abs(left-a-x)+Math.abs(top-b-y)+Math.min(i*3,25)+length;
    if(best&&cost>=best.cost)continue;
    if(length<14)cost+=5000;
    for(const other of boxes){
      const dx=Math.min(left+w,other.x+other.w*.5+4)-Math.max(left,other.x-other.w*.5-4);
      const dy=Math.min(top+h,other.y+other.h*.5+4)-Math.max(top,other.y-other.h*.5-4);
      if(dx>0&&dy>0)cost+=dx*dy*(other.active?2:1)+74;
      if(best&&cost>best.cost)break;
      // A separating axis test keeps the leader from crossing a name.
      const ox=other.x-(u+x)*.5,oy=other.y-(v+y)*.5;
      const rx=other.w*.5+1,ry=other.h*.5+1;
      if(Math.abs(ox)<rx+Math.abs(x-u)*.5&&Math.abs(oy)<ry+Math.abs(y-v)*.5&&
        Math.abs(ox*(y-v)-oy*(x-u))<=rx*Math.abs(y-v)+ry*Math.abs(x-u)){
        cost+=220;
      }
    }
    if(!best||cost<best.cost)best={i,cost,left,top,w,h,length,angle:Math.atan2(v-y,u-x)};
  }
  if(size>162&&best.cost>100){
    const small=placeReading(hit,rect,boxes,previous,expanded,162);
    if(small.cost+26<best.cost)return small;
  }
  return best;
}

export class MapSighting {
  constructor(parent){
    this.marker=document.createElement('div');
    this.marker.className='sb-trace';
    this.marker.innerHTML='<em></em><i></i><span><b></b><small></small><small></small></span>';
    this.top=this.marker.querySelector('b');
    this.label=this.marker.lastElementChild;
    this.lead=this.marker.firstElementChild;
    this.lead.className='sb-leader';
    this.lead.hidden=true;
    parent.prepend(this.lead);
    [this.measure,this.local]=this.marker.querySelectorAll('small');
    this.marker.hidden=true;
    parent.append(this.marker);
  }
  place(hit,meta,rect,boxes=[]){
    if(!hit){
      this.marker.hidden=this.lead.hidden=true;
      this.id=null;
      this.index=null;
      return;
    }
    const p=hit.reading;
    if(this.id!==hit.id||this.gate!==p?.gate){
      this.gate=p?.gate;
      this.index=null;
      this.id=hit.id;
      this.marker.hidden=this.lead.hidden=false;
      this.marker.dataset.level=this.lead.dataset.level=meta.difficulty;
      this.top.textContent=meta.title.replace('-','  ');
      this.measure.classList.toggle('sb-exits',!!this.gate);
      this.measure.textContent=(level[meta.difficulty]||'雪道')+'　'+
        (meta.lengthM/1000).toFixed(2)+' km　↓ '+meta.verticalDrop+' m';
      if(this.gate){
        const arrows={left:'↖',right:'↗',straight:'↑'};
        this.top.textContent=meta.title.split('-')[0]+' · '+Math.round(this.gate.distM)+' m 岔口';
        const items=[...this.gate.branches].sort((a,b)=>a.bearing-b.bearing);
        this.measure.replaceChildren(...items.map(b=>{
          const route=document.createElement('strong');
          route.dataset.level=b.levelKey;
          route.textContent=arrows[b.dir]+b.info.display.replace('-',' ');
          return route;
        }));
      }
    }
    this.local.hidden=!p;
    if(p)this.local.textContent='海拔 '+Math.round(p.y)+' m　'+degree(p.grade);
    const box=placeReading(hit,rect,boxes,this.index,!!p);
    this.index=box.i;
    this.marker.classList.toggle('sb-small',box.w<178);
    this.label.style.cssText='left:'+Math.round(box.left-hit.x)+'px;top:'+Math.round(box.top-hit.y)+
      'px;width:'+box.w+'px;height:'+box.h+'px';
    this.lead.style.cssText='width:'+box.length+'px;transform:translate('+hit.x+'px,'+hit.y+'px) rotate('+box.angle+'rad)';
    this.marker.style.transform='translate3d('+Math.round(hit.x)+'px,'+Math.round(hit.y)+'px,0)';
  }
}
