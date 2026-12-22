// Keep the athlete in the unobscured part of the lens. A principal-point
// shift avoids rotating away from the rider on portrait screens.
export function resultPanel(camera,film,photo){
  const get=id=>document.getElementById(id);
  const root=get('finish-overlay'),score=get('result-score'),path=get('result-path');
  const pause=get('result-pause'),expand=get('result-expand'),details=get('result-details');
  const status=get('result-film-label'),speed=get('result-film-speed');
  const fill=get('result-film-fill'),rewatch=get('result-rewatch');
  const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let held=false;

  function fit(){
    if(!film.active)return;
    if(score.hidden){
      camera.clearViewOffset();
      return;
    }
    const w=window.innerWidth,h=window.innerHeight;
    const box=score.getBoundingClientRect();
    const dock=box.left<w*.29;
    const dx=dock?0:(w-box.left)*.484;
    const dy=dock?Math.min(h*.253,(h-box.top-44)*.458):0;
    camera.setViewOffset(w,h,dx,dy,w,h);
  }
  const observer=new ResizeObserver(fit);
  observer.observe(score);
  function showScore(show){
    score.hidden=!show;
    expand.textContent=show?'收起成绩':'显示成绩';
    expand.setAttribute('aria-expanded',String(show));
    fit();
  }
  function showRoute(show){
    path.hidden=!show;
    details.textContent=show?'收起路线':'查看路线';
    details.setAttribute('aria-expanded',String(show));
    fit();
  }
  function sync(){
    pause.textContent=!film.playing?'重播':held?'播放':'暂停';
    status.textContent=!film.playing?'冲线定格':held?'回放暂停':'冲线回放';
  }
  function play(skip=false){
    held=false;
    film.play(skip);
    fit();
    sync();
  }
  function toggle(){
    if(!film.playing)play();
    else {held=!held;sync()}
  }
  pause.addEventListener('click',toggle);
  expand.addEventListener('click',()=>showScore(score.hidden));
  details.addEventListener('click',()=>showRoute(path.hidden));
  rewatch.addEventListener('click',()=>play());
  get('result-photo').addEventListener('click',()=>{
    camera.clearViewOffset();
    try {photo(film.tape.view)} finally {fit()}
  });
  return {
    open(phys){
      root.hidden=false;
      const active=film.begin(phys);
      get('result-film').hidden=rewatch.hidden=!active;
      showScore(true);
      showRoute(innerWidth>940&&innerHeight>755);
      score.scrollTop=0;
      if(active)play(!!reduced?.matches);
    },
    close(){
      film.close();
      root.hidden=true;
    },
    resize(){
      if(!film.active)return;
      film.fit();
      fit();
    },
    key(e){
      if(e.code==='Escape'){
        e.preventDefault();
        if(score.hidden)showScore(true);
        else get('btn-fin-continue').click();
      }else if(film.active&&e.code==='Space'&&!e.repeat&&!e.target.closest?.('button')){
        e.preventDefault();
        toggle();
      }
    },
    frame(dt,density){
      if(!film.active)return null;
      const playing=film.playing;
      const p=film.frame(held?0:dt,density);
      if(playing!==film.playing)sync();
      fill.style.transform='scaleX('+film.progress.toFixed(4)+')';
      const kmh=Math.round(p.speed*3.6)+' km/h';
      if(speed.textContent!==kmh)speed.textContent=kmh;
      return p;
    },
  };
}
