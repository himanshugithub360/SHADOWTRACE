// Rain as a camera sees it: every drop is a thin motion-blurred streak that only shows where light catches it.
// Drops close to the lens are wide and out of focus, far ones thin out into mist, and each one lands in a new place.
import * as THREE from 'three';

const noise = `float h1(float a,float b){return fract(sin(a*127.1+b*311.7)*43758.5453);}`;
// one instance per drop; the quad's corners are built in the vertex shader
const drops = (count) => {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const seed = new Float32Array(count * 4).map(() => Math.random());
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = count;
  return g;
};

export const makeRain = (small) => {
  const light = {
    tm: { value: 0 },
    px: { value: 900 }, // picture height in pixels, at a distance of 1 with a lens of 1
    a: { value: new THREE.Vector3() }, // the torch beam, from a to b
    b: { value: new THREE.Vector3() },
    on: { value: 0 },
    lamp: { value: new THREE.Vector3() }, // the light above the detective
    lampOn: { value: 1 },
    screen: { value: new THREE.Vector3(1.9, 2.4, 0.7) },
  };
  const falling = new THREE.Mesh(
    drops(small ? 8000 : 22000),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: light,
      vertexShader: `${noise}
attribute vec4 seed;uniform float tm,px,on,lampOn;uniform vec3 a,b,lamp,screen;varying vec2 q;varying vec3 C;varying float soft;
void main(){
  float big=seed.x*seed.x,H=12.,v=mix(6.2,9.4,big);              // big drops fall faster
  float fall=tm*v+seed.y*H*7.,n=floor(fall/H),y=H-(fall-n*H);
  vec2 xz=vec2(h1(n+seed.z*91.,seed.w),h1(n+seed.w*57.,seed.x))*26.;
  xz.x+=(H-y)*.085;                                             // a steady side wind
  xz=mod(xz-cameraPosition.xz+13.,26.)-13.+cameraPosition.xz;   // the shower follows the camera
  vec3 dir=normalize(vec3(.085+(seed.z-.5)*.045+.02*sin(tm*.5+xz.y*.4),-1.,(seed.w-.5)*.05));
  float len=v*mix(.028,.058,seed.w);                             // about a 1/25 s exposure
  vec3 p=vec3(xz.x,y,xz.y)+dir*len*position.y;
  vec3 eye=p-cameraPosition;float z=max(-(viewMatrix*vec4(p,1.)).z,.05);
  float w=mix(.0011,.0024,big),blur=.0055*max(2.6-z,0.);        // near drops lose focus
  float need=1.15*z/(px*projectionMatrix[1][1]*.5);              // never thinner than two pixels: fade instead
  float wide=max(w+blur,need);
  p+=normalize(cross(dir,eye))*wide*position.x;
  // what lights this drop
  vec3 ab=b-a;float t=clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);
  float beam=smoothstep(.10+.95*t,0.,length(p-a-ab*t))*on;
  vec3 l=p-lamp,s=p-screen;
  C=vec3(.14,.16,.185)*mix(.35,1.,smoothstep(9.,1.,y))           // sky glow, strongest near the street
   +vec3(.76,.83,.92)*lampOn*.68/(1.+dot(l,l)*1.1)
   +vec3(.58,.62,.66)*.42/(1.+dot(s,s)*.8)
   +vec3(1.,.9,.76)*beam*2.6;
  float glint=.17+1.15*pow(h1(seed.x*77.,n),7.);                 // most drops are dim, a few catch the light
  C*=glint*min(w*3.6/wide,1.)*mix(1.5,1.,big)*smoothstep(.35,1.1,z)*smoothstep(13.,9.,length(eye.xz))*(1.+z*.16);
  soft=clamp(max(blur/(w+blur)*1.4,need*1.6/wide-.2),0.,1.);q=position.xy;
  gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
      fragmentShader: `varying vec2 q;varying vec3 C;varying float soft;
void main(){
  float x=abs(q.x),core=1.-x*x;
  float lens=mix(.55+.9*smoothstep(.25,.75,x)*(1.-smoothstep(.75,1.,x)),1.,soft); // a drop bends light to its edges
  float ends=smoothstep(0.,.35,q.y)*smoothstep(1.,.55,q.y);
  gl_FragColor=vec4(C*core*lens*ends,1.);
}`,
    }),
  );
  // where drops hit the street: a small crown that jumps up and falls back
  const landing = new THREE.Mesh(
    drops(small ? 260 : 750),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { ...light, ahead: { value: new THREE.Vector3() } },
      vertexShader: `${noise}
attribute vec4 seed;uniform float tm,lampOn;uniform vec3 lamp,screen,ahead;varying vec2 q;varying vec3 C;varying float T,S;
void main(){
  float r=tm*mix(2.4,3.6,seed.x)+seed.y*9.,n=floor(r);T=r-n;S=h1(n,seed.z);
  vec2 xz=vec2(h1(n+seed.z*31.,seed.w),h1(n+seed.w*47.,seed.x))*15.;
  xz=mod(xz-ahead.xz+7.5,15.)-7.5+ahead.xz;
  float k=mix(.045,.10,S);vec3 c=vec3(xz.x,.012,xz.y);
  vec3 side=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));
  vec3 p=c+side*position.x*k+vec3(0.,position.y*k*1.25,0.);
  vec3 l=c-lamp,s=c-screen;float z=-(viewMatrix*vec4(p,1.)).z;
  C=(vec3(.14,.16,.185)+vec3(.76,.83,.92)*lampOn*1.2/(1.+dot(l.xz,l.xz)*.6)+vec3(.58,.62,.66)*.7/(1.+dot(s.xz,s.xz)*.7))
    *smoothstep(.7,1.5,z)*smoothstep(12.,6.,z);
  q=position.xy;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
}`,
      fragmentShader: `${noise}
varying vec2 q;varying vec3 C;varying float T,S;
void main(){
  float c=0.;
  for(int i=0;i<5;i++){float f=float(i),v=(f-2.)*.42*(.7+.6*h1(f,S)),h=.55+.45*h1(f+3.,S);
    vec2 d=q-vec2(v*T*1.5,4.*h*T*(1.-T)*.85+.03);c+=smoothstep(.06,.0,length(d*vec2(1.,.8)));}
  float R=.12+.8*T,e=abs(length(q*vec2(1.,3.4))-R);c+=smoothstep(.10,0.,e)*.55*(1.-T);
  gl_FragColor=vec4(C*c*(1.-T)*(1.-T)*1.5,1.);
}`,
    }),
  );
  falling.frustumCulled = landing.frustumCulled = false;
  return { falling, landing, light, ahead: landing.material.uniforms.ahead.value };
};
