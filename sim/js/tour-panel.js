import {tourStops} from './tour.js';
import {formatTrailInfo} from './trail-format.js';

const get=id=>document.getElementById(id);
const pad=i=>String(i).padStart(2,'0');

export function tourPanel(tour,callbacks){
  const root=get('sandbox-ui'),panel=get('tour'),show=get('tour-show');
  const launch=get('tour-actions'),pause=get('tour-pause');
  const more=get('sb-more');
  const curtain=document.createElement('div');
  curtain.className='tour-dissolve';
  panel.prepend(curtain);
  let fading=false,shade=0;
  function crossfade(level){
    if(shade===level)return;
    shade=level;
    curtain.style.opacity=level.toFixed(3);
  }
  get('tour-total').textContent=pad(tourStops.length);
  const steps=tourStops.map((s,i)=>{
    const btn=document.createElement('button');
    btn.type='button';
    btn.setAttribute('aria-label','查看'+s.title);
    btn.title=pad(i+1)+'　'+s.title;
    btn.append(document.createElement('i'));
    btn.addEventListener('click',()=>tour.choose(i));
    get('tour-steps').append(btn);
    return btn;
  });
  const sync=()=>{
    pause.setAttribute('aria-label',tour.paused?'继续漫游':'暂停漫游');
    pause.classList.toggle('paused',tour.paused);
    show.hidden=!tour.clean;
    panel.hidden=tour.clean;
    root.classList.toggle('is-clear',tour.clean);
  };
  function clean(flag){
    more.open=false;
    tour.clean=flag;
    sync();
    if(flag)document.activeElement?.blur();
  }
  function hold(){
    tour.paused=!tour.paused;
    sync();
  }
  tour.onChange=stop=>{
    fading=false;
    crossfade(0);
    const route=tour.world.featuredTrails.find(t=>t.id===stop.route);
    const {code,name,diffText}=formatTrailInfo(route);
    const own=name===stop.title;
    const title=get('tour-title');
    title.textContent=stop.title;
    if(!tour.paused&&!tour.clean&&!tour.reduced?.matches){
      title.getAnimations().forEach(a=>a.cancel());
      title.animate([
        {opacity:.12,transform:'translateY(8px) skewX(-7deg)'},
        {opacity:1,transform:'translateY(0) skewX(-7deg)'},
      ],{duration:390,easing:'cubic-bezier(.19,.7,.2,1)'});
    }
    get('tour-details').textContent=stop.guest?'雪友跟拍　·　'+name+'　·　慢动作':[own?null:name,diffText,(route.lengthM/1000).toFixed(2)+' km',
      '落差 '+Math.round(route.verticalDrop)+' m'].filter(Boolean).join('　·　');
    get('tour-code').textContent=code;
    get('tour-go-label').textContent='从 '+code+' 开滑';
    const race=stop.id==='park';
    get('tour-ride-label').textContent=stop.guest?'换个雪友':race?'挑战试滑员':'乘 '+stop.lift+' 索';
    get('tour-ride').querySelector('use').setAttribute('href',stop.guest?'#ic-camera':race?'#ic-peak':'#ic-cab');
    get('tour-count').textContent=pad(tour.index+1);
    for(const [i,btn] of steps.entries()){
      btn.setAttribute('aria-pressed',String(i===tour.index));
      btn.firstChild.style.transform='scaleX(0)';
    }
    sync();
  };
  const prev=()=>tour.choose(tour.index-1),next=()=>tour.choose(tour.index+1);
  get('tour-prev').addEventListener('click',prev);
  get('tour-next').addEventListener('click',next);
  pause.addEventListener('click',hold);
  get('tour-clean').addEventListener('click',()=>clean(true));
  window.addEventListener('click',e=>{
    // A single tap anywhere in the clean view brings its controls back.
    if(tour.active&&tour.clean&&!panel.contains(e.target)&&!e.target.closest?.('dialog'))clean(false);
  });
  get('tour-go').addEventListener('click',()=>callbacks.go(tour.stop.route));
  get('tour-map').addEventListener('click',()=>callbacks.map(tour.stop));
  get('tour-ride').addEventListener('click',()=>{
    if(tour.stop.guest){
      const next=tour.index+1;
      tour.choose(tourStops[next]?.guest?next:tourStops.findIndex(stop=>stop.guest));
    }else if(tour.stop.id==='park')callbacks.race();
    else callbacks.ride(tour.stop.lift);
  });
  return {
    open(key,options){
      root.classList.add('is-tour');
      more.open=false;
      tour.open(key,options);
    },
    close(){
      if(!tour.active)return;
      tour.close();
      root.classList.remove('is-tour','is-clear');
      show.hidden=panel.hidden=true;
    },
    step(dt,density){
      const reading=launch.matches(':hover,:focus-within')||more.open;
      const previous=tour.stop;
      const delta=tour.step(dt,density,reading);
      if(previous!==tour.stop)fading=true;
      const age=tour.elapsed;
      if(age>.32)fading=false;
      const shadeIn=fading?Math.max(0,1-age/.32):0;
      const shadeOut=reading?0:Math.max(0,1-(tour.stop.duration-age)/.21);
      crossfade(tour.clean||tour.paused||tour.reduced?.matches?0:.93*Math.max(shadeIn,shadeOut));
      steps[tour.index].firstChild.style.transform='scaleX('+tour.progress.toFixed(4)+')';
      return delta;
    },
    key(e){
      if(e.defaultPrevented||e.metaKey||e.altKey||e.ctrlKey)return false;
      switch(e.code){
        case 'ArrowRight':next();break;
        case 'ArrowLeft':prev();break;
        case 'Space':
          if(e.target.closest?.('button,summary,a'))return false;
          if(!e.repeat)hold();break;
        case 'KeyH':if(!e.repeat)clean(!tour.clean);break;
        case 'KeyM':callbacks.map(tour.stop);break;
        case 'Escape':if(tour.clean)clean(false);else callbacks.map(tour.stop);break;
        default:return false;
      }
      e.preventDefault();
      return true;
    },
  };
}
