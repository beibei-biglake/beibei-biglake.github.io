// Metres per second in the game's east/up/south frame. A broad front moves
// across the slopes, with shorter ripples superimposed on the valley breeze.
// Props and particles use the CPU path, instanced vegetation shares the GLSL.
export function sampleWind(out,x,y,z,t){
  const altitude=Math.min(1,Math.max(0,(y-490)/900));
  const front=.071*x+.028*z-.51*t;
  const eddy=.059*z-.023*x+.32*t;
  const pulse=.207*x+.088*z-1.489*t;
  const strength=(3.02+altitude*2.81)*(1+.214*Math.sin(front)+.127*Math.sin(eddy)+.096*Math.cos(pulse));
  const angle=.373+.128*Math.sin(eddy+.76)+.091*Math.cos(front*.64);
  return out.set(Math.cos(angle)*strength,.147*Math.cos(eddy+pulse)+.084*Math.sin(front),Math.sin(angle)*strength);
}

export const windShader=`
  vec2 mountainWind(vec3 p,float t){
    float altitude=clamp((p.y-490.)/900.,0.,1.);
    float front=.071*p.x+.028*p.z-.51*t;
    float eddy=.059*p.z-.023*p.x+.32*t;
    float pulse=.207*p.x+.088*p.z-1.489*t;
    float speed=(3.02+altitude*2.81)*(1.+.214*sin(front)+.127*sin(eddy)+.096*cos(pulse));
    float angle=.373+.128*sin(eddy+.76)+.091*cos(front*.64);
    return vec2(cos(angle),sin(angle))*speed;
  }
`;
