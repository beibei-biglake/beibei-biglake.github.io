import * as THREE from '../vendor/three.module.min.js';
import { mergeGeometries } from '../vendor/BufferGeometryUtils.js';

// Local artwork, generated once at load. The narrow gutter is white so that
// the binding and edge vertices can share the deck's material and draw call.
function deckArt(ski) {
  const c = document.createElement('canvas');
  c.width = ski ? 128 : 256;
  c.height = 1024;
  const g = c.getContext('2d');
  const w = c.width, dark = '#092038', light = '#eaf8ff';
  const primary = ski ? '#04cfc7' : '#ff5935';
  const gold = ski ? '#0478cf' : '#ffb126';
  g.fillStyle = dark;
  g.fillRect(0,0,w,1024);
  g.save();
  g.scale(w/256,1);
  function panel(points,fill) {
    g.beginPath();
    for(const [x,y] of points) g.lineTo(x,y);
    g.closePath();
    g.fillStyle=fill;
    g.fill();
  }
  g.fillStyle=primary;
  g.fillRect(0,0,256,180);
  g.fillStyle=gold;
  g.beginPath();g.arc(106,76,53,0,Math.PI*2);g.fill();
  panel([[0,146],[54,85],[94,128],[159,48],[256,157],[256,208],[0,208]],light);
  panel([[0,162],[59,105],[96,156],[160,63],[177,126],[197,99],[256,166],[256,262],[0,262]],dark);
  panel([[0,400],[256,327],[256,525],[0,598]],primary);
  panel([[0,623],[256,550],[256,585],[0,658]],gold);
  panel([[0,845],[256,774],[256,1024],[0,1024]],primary);
  for (const y of [882,905,928]) {
    panel([[0,y],[130,y-44],[256,y-8],[256,y+4],[130,y-32],[0,y+12]],light);
  }
  g.textAlign='center';
  g.fillStyle=light;
  g.font='bold 32px sans-serif';
  g.fillText('BEIDAHU',128,211);
  g.fillStyle=dark;g.font='900 42px sans-serif';g.fillText('1 4 0 5',128,990);
  g.restore();
  g.fillStyle='#fff';
  g.fillRect(0,0,10,12);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy=4;
  return tex;
}

function makeDeck(ski) {
  const pieces=[], dark=0x0e1e32, edge=0x99bed0, trim=ski ? 0x40e4da:0xff862d;
  const half=ski ? .865 : .826;
  const sections=64;
  const whiteSample=[.015,.996];
  function piece(geo,hex) {
    const count=geo.attributes.position.count, color=new THREE.Color(hex);
    const rgb=new Float32Array(count*3);
    for(let i=0;i<count;i++) color.toArray(rgb,i*3);
    geo.setAttribute('color',new THREE.BufferAttribute(rgb,3));
    pieces.push(geo.index ? geo.toNonIndexed() : geo);
  }
  function box(x,y,z,w,h,d,angle,hex) {
    const geo=new THREE.BoxGeometry(w,h,d);
    geo.rotateZ(angle);
    geo.translate(x,y,z);
    for(let i=0;i<geo.attributes.uv.count;i++) geo.attributes.uv.setXY(i,...whiteSample);
    piece(geo,hex);
  }
  // Cambered sidecut with a rounded shovel, a thin steel edge and a bevel.
  const sectionsAt=[];
  for(let i=0;i<=sections;i++) {
    const t=i/sections, u=Math.abs(t*2-1), tip=ski && t<.5;
    const r=THREE.MathUtils.clamp((u-(tip ? .89 : .715))/(tip ? .11 : .285),0,1);
    const end=THREE.MathUtils.clamp((u-(tip ? .977 : .84))/(tip ? .023 : .16),0,1);
    const w=(ski ? .052+.016*u*u:.136+.025*u*u)*Math.sqrt(1-.968*end*end);
    const y=r*r*(tip ? .033 : .091);
    const z=half*(2*t-1)+(ski ? .024 : 0);
    sectionsAt.push({t,w,y,z});
  }
  function strip(x0,h0,x1,h1,paint,art=false) {
    const pos=[],uv=[],faces=[];
    for (const {t,w,y,z} of sectionsAt) {
      const j=pos.length/3;
      pos.push(x0*w,y+h0,z,x1*w,y+h1,z);
      if (art) uv.push(0,t,1,t); else uv.push(...whiteSample,...whiteSample);
      if(j>0) faces.push(j-2,j,j-1,j-1,j,j+1);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
    geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
    geo.setIndex(faces);geo.computeVertexNormals();
    piece(geo,paint);
  }
  strip(-.945,.026,.945,.026,0xffffff,true);
  strip(1,0,-1,0,dark);
  for (const s of [-1,1]) {
    strip(s*.945,.026,s,.021,edge);
    strip(s,.021,s,.005,dark);
    strip(s,.005,s,0,edge);
  }
  for (const idx of [0,sections]) {
    const {w,y,z}=sectionsAt[idx];
    box(0,y+.013,z,2*w,.026,.003,0,dark);
  }
  if(ski) {
    box(0,.051,0,.126,.054,.38,0,dark);
    for (const s of [-1,1]) {
      box(0,.085,s*.147,.123,.063,.08,0,edge);
      box(0,.12,s*.155,.091,.015,.063,0,trim);
    }
  } else {
    for (const s of [-1,1]) {
      const z=s*.297;
      box(.002,.051,z,.312,.051,.165,0,dark);
      box(-.142,.142,z,.034,.19,.153,.16,dark);
      box(-.158,.221,z,.031,.026,.146,.16,trim);
      for(const side of [-1,1]) {
        box(-.063,.091,z+side*.081,.165,.067,.019,-.27,dark);
        box(-.055,.101,z+side*.092,.05,.035,.017,0,edge);
        box(.087,.116,z+side*.071,.032,.073,.029,.25,trim);
      }
    }
  }
  const geo=mergeGeometries(pieces);
  const mat=new THREE.MeshStandardMaterial({
    map:deckArt(ski),vertexColors:true,roughness:.35,metalness:.12,side:THREE.DoubleSide,
  });
  const mesh=new THREE.Mesh(geo,mat);
  mesh.castShadow=mesh.receiveShadow=true;
  mesh.name=ski?'BDH ski':'BDH snowboard';
  return mesh;
}

export function fitBoards(rig,night) {
  const skin=rig?.skinnedMesh, root=rig?.bones.board_root;
  if (!root || !skin || !skin.geometry.index || !rig.ready) return;
  const geo=skin.geometry, joints=geo.attributes.skinIndex;
  const index=skin.skeleton.bones.indexOf(root);
  if(index<0 || !joints || geo.attributes.uv || skin.skeleton.bones.length!==37) return;
  // Only drop the original deck faces rigidly weighted to board_root.
  const keep=[], old=geo.index.array;
  for(let k=0;k<old.length;k+=3) {
    if(joints.getX(old[k])===index && joints.getX(old[k+1])===index && joints.getX(old[k+2])===index) continue;
    keep.push(old[k],old[k+1],old[k+2]);
  }
  if (!keep.length || keep.length===old.length) return;
  const deck=makeDeck(rig.isSki);
  geo.setIndex(keep);
  deck.material.onBeforeCompile = shader => {
    shader.uniforms.uNight=night;
    shader.fragmentShader='uniform float uNight;\n'+shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      'outgoingLight += diffuseColor.rgb*(.09+.18*uNight);\n#include <opaque_fragment>'
    );
  };
  if(rig.isSki){
    const second=deck.clone();
    deck.position.x=.154;
    second.position.x=-.154;
    rig.decks=[deck,second];
    root.add(deck,second);
  } else root.add(deck);
}
