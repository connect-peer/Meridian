import{b as i,h as O,i as P,k as T,m as C,n as G,t as D}from"./chunk-IC76IUCP.js";import{b as F,c as I,d as V}from"./chunk-P4VNIN2V.js";var m=F(V(),1),n=F(I(),1);var L=`
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position, 1.0);
}
`,N=`
uniform float uTime;
uniform vec2 uResolution;
uniform vec2 uMouse;
uniform float uGridScale;
uniform float uMouseAmount;
uniform float uPulseSpeed;
uniform float uRadius;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution.xy;
  float aspect = uResolution.x / uResolution.y;
  uv.x *= aspect;
  uv += uMouse * uMouseAmount;
  vec2 grid = fract(uv * uGridScale);
  vec2 id = floor(uv * uGridScale);
  float dist = length(grid - vec2(0.5));
  float pulse = sin(uTime * uPulseSpeed + id.x * 0.05 + id.y * 0.05) * 0.5 + 0.5;
  float radius = 0.08 + pulse * uRadius;
  float alpha = smoothstep(radius, radius - 0.05, dist);
  vec2 center = vec2(0.5 * aspect, 0.5);
  float depthFade = smoothstep(1.2, 0.1, length(uv - center));
  vec3 color = vec3(0.0, 0.9, 1.0) * pulse;
  gl_FragColor = vec4(color, alpha * depthFade * uOpacity);
}
`;var U={speed:1,gridScale:60,mouseAmount:.04,pulseSpeed:.4,radius:.15,opacity:.35,hue:0};function q({className:p="",...f}){let h=(0,n.useRef)(null),R=(0,n.useRef)(null),c=(0,n.useRef)({...U,...f});return c.current={...U,...f},(0,n.useEffect)(()=>{let r=h.current,a=R.current;if(!r||!a)return;let s=new C({canvas:a,antialias:!0,alpha:!0});s.setPixelRatio(Math.min(window.devicePixelRatio,2));let g=new G,S=new D(-1,1,1,-1,.1,10);S.position.z=1;let o={uTime:{value:0},uResolution:{value:new i},uMouse:{value:new i},uGridScale:{value:60},uMouseAmount:{value:.04},uPulseSpeed:{value:.4},uRadius:{value:.15},uOpacity:{value:.35}},A=new T(2,2),w=new P({uniforms:o,vertexShader:L,fragmentShader:N,transparent:!0,depthWrite:!1});g.add(new O(A,w));let E=new i,d=new i,u=0,l=!0,b=performance.now(),M=e=>{let t=a.getBoundingClientRect();d.x=(e.clientX-t.left)/Math.max(1,t.width)*2-1,d.y=-((e.clientY-t.top)/Math.max(1,t.height)*2-1)},_=()=>{let e=r.getBoundingClientRect();s.setSize(e.width,e.height,!1),o.uResolution.value.set(e.width,e.height)},v=e=>{let t=c.current;E.lerp(d,.05),o.uTime.value=(e-b)*.001*t.speed,o.uMouse.value=E,o.uGridScale.value=t.gridScale,o.uMouseAmount.value=t.mouseAmount,o.uPulseSpeed.value=t.pulseSpeed,o.uRadius.value=t.radius,o.uOpacity.value=t.opacity,s.render(g,S),u=l&&!document.hidden?requestAnimationFrame(v):0},x=new ResizeObserver(_),y=new IntersectionObserver(([e])=>{l=e?.isIntersecting??!0,l&&!u&&(u=requestAnimationFrame(v)),!l&&u&&(cancelAnimationFrame(u),u=0)});return x.observe(r),y.observe(r),a.addEventListener("pointermove",M,{passive:!0}),_(),u=requestAnimationFrame(v),()=>{u&&cancelAnimationFrame(u),x.disconnect(),y.disconnect(),a.removeEventListener("pointermove",M),A.dispose(),w.dispose(),s.dispose()}},[]),(0,m.jsx)("div",{ref:h,className:`threeui-background dot-matrix${p?` ${p}`:""}`,children:(0,m.jsx)("canvas",{ref:R,style:{filter:`hue-rotate(${c.current.hue}deg)`}})})}export{U as DOT_MATRIX_DEFAULTS,q as DotMatrixBackground};
