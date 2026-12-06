import{b as E,h as S,i as y,k as F,m as M,n as b,t as N}from"./chunk-IC76IUCP.js";import{b as R,c as G,d as H}from"./chunk-P4VNIN2V.js";var v=R(H(),1),a=R(G(),1);var C=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}
`,L=`
uniform float u_time;
uniform vec2 u_resolution;
uniform float u_wave_scale;
uniform float u_variation;
uniform float u_glow;
uniform float u_vignette;
varying vec2 vUv;
float hash(float n) { return fract(sin(n) * 1e4); }
float noise(float x) {
  float i = floor(x);
  float f = fract(x);
  float u = f * f * (3.0 - 2.0 * f);
  return mix(hash(i), hash(i + 1.0), u);
}
void main() {
  vec2 st = gl_FragCoord.xy / u_resolution.xy;
  float yPos = st.y;
  float wave1 = sin(st.x * 3.0 + u_time * 0.5) * 0.1 * u_wave_scale;
  float wave2 = sin(st.x * 5.0 - u_time * 0.3) * 0.05 * u_wave_scale;
  float combinedWave = wave1 + wave2;
  float intensity = smoothstep(0.4, -0.1, yPos + combinedWave);
  float variation = noise(st.x * 2.0 + u_time * 0.1) * 0.5 + 0.5;
  intensity *= variation * 1.5 * u_variation;
  vec3 color = vec3(0.0, 0.02, 0.0);
  vec3 glowColor1 = vec3(0.05, 0.8, 0.2);
  vec3 glowColor2 = vec3(0.0, 1.0, 0.5);
  vec3 finalGlow = mix(glowColor1, glowColor2, st.x + sin(u_time*0.2)*0.5);
  color += finalGlow * pow(intensity, 1.5) * 1.2 * u_glow;
  float vignette = mix(1.0, smoothstep(1.2, 0.5, length(st - vec2(0.5, 0.0))), u_vignette);
  color *= vignette;
  gl_FragColor = vec4(color, 1.0);
}
`;var U={speed:1,waveScale:1,variation:1,glow:1,vignette:1,hue:0};function z({className:c="",...m}){let f=(0,a.useRef)(null),_=(0,a.useRef)(null),l=(0,a.useRef)({...U,...m});return l.current={...U,...m},(0,a.useEffect)(()=>{let i=f.current,w=_.current;if(!i||!w)return;let g=new b,I=new N(-1,1,1,-1,0,1),r=new M({canvas:w,alpha:!0,antialias:!0});r.setPixelRatio(Math.min(window.devicePixelRatio,2));let o={u_time:{value:0},u_resolution:{value:new E(1,1)},u_wave_scale:{value:1},u_variation:{value:1},u_glow:{value:1},u_vignette:{value:1}},d=new y({vertexShader:C,fragmentShader:L,uniforms:o,depthWrite:!1,depthTest:!1}),h=new F(2,2);g.add(new S(h,d));let e=0,s=!0,D=performance.now(),p=()=>{let t=i.getBoundingClientRect();r.setSize(t.width,t.height,!1),o.u_resolution.value.set(t.width,t.height)},u=t=>{let n=l.current;o.u_time.value=(t-D)*.001*n.speed,o.u_wave_scale.value=n.waveScale,o.u_variation.value=n.variation,o.u_glow.value=n.glow,o.u_vignette.value=n.vignette,r.render(g,I),e=s&&!document.hidden?requestAnimationFrame(u):0},x=new ResizeObserver(p),A=new IntersectionObserver(([t])=>{s=t?.isIntersecting??!0,s&&!e&&(e=requestAnimationFrame(u)),!s&&e&&(cancelAnimationFrame(e),e=0)});return x.observe(i),A.observe(i),p(),e=requestAnimationFrame(u),()=>{e&&cancelAnimationFrame(e),x.disconnect(),A.disconnect(),h.dispose(),d.dispose(),r.dispose()}},[]),(0,v.jsx)("div",{ref:f,className:`threeui-background emerald-horizon${c?` ${c}`:""}`,children:(0,v.jsx)("canvas",{ref:_,style:{filter:`hue-rotate(${l.current.hue}deg)`}})})}export{U as EMERALD_HORIZON_DEFAULTS,z as EmeraldHorizonBackground};
