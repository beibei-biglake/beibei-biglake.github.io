import * as T from '../vendor/three.module.min.js';

// Round the total before splitting at a minute boundary. The LED board,
// finish card and personal best always show the same tenth.
export function timeTenths(seconds){
  const units=Math.max(0,Math.round(seconds*10));
  const minutes=Math.floor(units/600);
  return minutes+':'+String(Math.floor(units/10)%60).padStart(2,'0')+'.'+units%10;
}

export function raceResult(time,rival){
  const delta=Math.round(time*10)-Math.round(rival.bestTime*10);
  const gap=delta===0?'同时冲线':(delta<0?'领先':'落后')+(Math.abs(delta)/10).toFixed(1)+' 秒';
  return gap+'　·　'+rival.nick+' '+timeTenths(rival.bestTime);
}

const digits=[
  'abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg','abc','abcdefg','abcdfg',
];
const inactive=new T.Color(0x341e1a),off=new T.Color(0x1a1f24);
const running=new T.Color(0xffc15b),cool=new T.Color(0x7de3ff),flash=new T.Color(0xfff0d6);

// Real seven-segment faces, shared by both directions of the truss.
// Update a few hundred RGB values on a tenth change. No canvas uploads.
export function raceClock(){
  const pos=[],index=[],slots=[];
  function face(points,id,key){
    const start=pos.length/3;
    for(const [x,y] of points)pos.push(x,y,0);
    for(let j=2;j<points.length;j++)index.push(start,start+j-1,start+j);
    slots.push({id,key,start,length:points.length});
  }
  function bar(x,y,vertical,id,key){
    const shape=[[-.553,0],[-.45,-.1],[.45,-.1],[.553,0],[.45,.1],[-.45,.1]];
    face(shape.map(([a,b])=>{
      const v=y+(vertical?a:b);
      return [x+(vertical?-b:a)+v*.063,v];
    }),id,key);
  }
  for(const [i,x] of [-4.552,-2.94,-1.328,.863,2.475,4.585].entries()){
    bar(x,1.173,false,i,'a');
    bar(x+.58,.588,true,i,'b');
    bar(x+.58,-.588,true,i,'c');
    bar(x,-1.173,false,i,'d');
    bar(x-.58,-.588,true,i,'e');
    bar(x-.58,.588,true,i,'f');
    bar(x,0,false,i,'g');
  }
  for(const [x,y] of [[-.245,.48],[-.293,-.48],[3.477,-1.102]]){
    face([[-.137,-.132],[.137,-.132],[.137,.132],[-.137,.132]].map(([u,v])=>[x+u,y+v]),-1,'');
  }
  const geo=new T.BufferGeometry();
  const rgb=new T.BufferAttribute(new Float32Array(pos.length),3);
  rgb.setUsage(T.DynamicDrawUsage);
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('color',rgb);
  geo.setIndex(index);
  const mat=new T.MeshBasicMaterial({vertexColors:true,toneMapped:false});
  const front=new T.Mesh(geo,mat);
  front.name='D14 / LED race timer';
  const back=front.clone();
  back.rotation.y=Math.PI;
  let last=null;
  function show(sec,lit=false){
    const marks=sec===null?'------':timeTenths(sec).replace(/[:.]/g,'').padStart(6,' ').slice(-6);
    const id=marks+(lit?'*':'');
    if(id===last)return;
    last=id;
    for(const group of slots){
      const ch=marks[group.id];
      const on=group.id<0||(ch==='-'?group.key==='g':digits[ch]?.includes(group.key));
      const col=on?(lit?flash:sec===null?cool:running):(ch===' '?off:inactive);
      for(let j=group.start;j<group.start+group.length;j++)rgb.setXYZ(j,col.r,col.g,col.b);
    }
    rgb.needsUpdate=true;
  }
  show(null);
  return {front,back,show};
}
