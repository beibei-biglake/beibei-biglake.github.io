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
      let x,y,valid=false;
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
            index++;
          }
        }
        x=u;y=v;valid=inside;
      }
    }
    list.length=index;
  }
  closest(x,y,touch,previous){
    const r=this.rect;
    if(!r||x<r.left||x>r.right||y<r.top||y>r.bottom)return null;
    const radius=touch?17:10;
    let best=null,score=Infinity;
    for(const s of this.segments){
      const t=Math.max(0,Math.min(1,((x-s.x)*s.dx+(y-s.y)*s.dy)*s.inv));
      const cx=s.x+t*s.dx,cy=s.y+t*s.dy;
      const d=(x-cx)**2+(y-cy)**2;
      if(d>radius*radius)continue;
      // At crossings, a one-pixel hand tremor shouldn't swap two routes.
      const cost=d-(s.id===previous?5:0);
      if(cost<score){
        best={id:s.id,x:cx,y:cy};
        score=cost;
      }
    }
    return best;
  }
}

const level={easy:'初级',intermediate:'中级',advanced:'高级',park:'公园',powder:'粉雪'};
export class MapSighting {
  constructor(parent){
    this.marker=document.createElement('div');
    this.marker.className='sb-trace';
    this.marker.innerHTML='<i></i><span><b></b><small></small></span>';
    this.top=this.marker.querySelector('b');
    this.measure=this.marker.querySelector('small');
    this.marker.hidden=true;
    parent.append(this.marker);
  }
  place(hit,meta,rect){
    if(!hit){
      this.marker.hidden=true;
      this.id=null;
      return;
    }
    if(this.id!==hit.id){
      this.id=hit.id;
      this.marker.hidden=false;
      this.marker.dataset.level=meta.difficulty;
      this.top.textContent=meta.title.replace('-','  ');
      this.measure.textContent=(level[meta.difficulty]||'雪道')+'　'+
        (meta.lengthM/1000).toFixed(2)+' km　↓ '+meta.verticalDrop+' m';
    }
    this.marker.classList.toggle('west',hit.x>rect.right-206);
    this.marker.classList.toggle('below',hit.y<rect.top+80);
    this.marker.style.transform='translate3d('+Math.round(hit.x)+'px,'+Math.round(hit.y)+'px,0)';
  }
}
