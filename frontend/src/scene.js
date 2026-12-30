// The street of giant phones. draw() paints one moment of the story:
//   p  scene: 0 street, 1 clues, 2 the clock, mood and people, 3 report
//   k  progress inside scene 2, 0 to 1
//   wk the walk at the start, 0 to 1
//   tm seconds, for rain and small movements
//   score how far the report's number has counted up, 0 to 1
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import fontUrl from '@fontsource-variable/instrument-sans/files/instrument-sans-latin-wght-normal.woff2?url';
import { makeRain } from './rain.js';
import { loadDetective, makeDetective } from './detective.js';
import { LOOK, glsl } from './look.js';

const SCORE = 93;

const PAINT = { AIR: LOOK.air, LAMP: LOOK.lamp, ACC: LOOK.accent, STONE: LOOK.stone };
const paint = (code) =>
  code.replace(/\b(AIR|LAMP|ACC|STONE)\(([.\d]+)\)/g, (_, name, k) => glsl(THREE, PAINT[name], +k));

export async function createScene(canvas, { small = false, onStarted = () => {} } = {}) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.debug.checkShaderErrors = import.meta.env.DEV; // the check makes visitors wait for the graphics card
  const S = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(36, 16 / 9, 0.05, 100),
    v = (...a) => new THREE.Vector3(...a);
  S.background = new THREE.Color(LOOK.night);
  S.fog = new THREE.FogExp2(new THREE.Color(LOOK.air).multiplyScalar(0.04), 0.03);
  S.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  S.environmentIntensity = 0.16;
  const gl = r.getContext(),
    pixel = new Uint8Array(4),
    finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the graphics card
  finish();
  onStarted(); // the slowest single step, starting the graphics card, is over
  const mn = Math.min,
    mx = Math.max;
  // ---- world, drawn twice for the floor reflection
  const tl = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' }),
    T = {};
  const partsReady = loadDetective('/detective.bin');
  await Promise.all(
    [
      'chat',
      'clue',
      'who',
      'report',
      'secret',
      'inbox',
      'call',
      'voice',
      'typing',
      'k1',
      'k2',
      'k3',
      'pa',
      'pb',
      'pc',
    ].map(async (n) => {
      const t = (T[n] = new THREE.Texture(await tl.loadAsync(`/screens/${n}.webp`)));
      t.flipY = false; // already turned while decoding
      t.needsUpdate = true;
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = small ? 4 : 16;
    }),
  );
  const parts = await partsReady;
  const shp = (w, h, q) => {
      const s = new THREE.Shape(),
        x = -w / 2,
        y = -h / 2;
      s.moveTo(x + q, y);
      s.lineTo(x + w - q, y);
      s.absarc(x + w - q, y + q, q, -Math.PI / 2, 0);
      s.lineTo(x + w, y + h - q);
      s.absarc(x + w - q, y + h - q, q, 0, Math.PI / 2);
      s.lineTo(x + q, y + h);
      s.absarc(x + q, y + h - q, q, Math.PI / 2, Math.PI);
      s.lineTo(x, y + q);
      s.absarc(x + q, y + q, q, Math.PI, Math.PI * 1.5);
      return s;
    },
    PW = 2.76,
    PH = 5.7,
    flat = (w, h, q) => {
      const G = new THREE.ShapeGeometry(shp(w, h, q), 24),
        p = G.attributes.position;
      for (let i = 0; i < p.count; i++) G.attributes.uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
      return G;
    };
  const bodyG = new THREE.ExtrudeGeometry(shp(PW + 0.14, PH + 0.14, 0.46), {
      depth: 0.2,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 6,
      curveSegments: 24,
    }).translate(0, 0, -0.26),
    scrG = flat(PW, PH, 0.4),
    islG = flat(0.72, 0.2, 0.1),
    glassG = flat(PW + 0.14, PH + 0.14, 0.46);
  const clock = { value: 0 }; // shared by every phone
  const metal = new THREE.MeshStandardMaterial({ color: '#9aa3a5', metalness: 1, roughness: 0.3, envMapIntensity: 5 });
  const phone = (a, b, c) => {
    const G = new THREE.Group(),
      u = {
        A: { value: T[a] },
        B: { value: T[b || a] },
        C: { value: T[c || a] },
        hit: { value: new THREE.Vector2(0.5, 0.5) },
        R: { value: 0 },
        m: { value: 0 },
        dim: { value: 1 },
      };
    u.tm = clock;
    G.u = u;
    G.add(new THREE.Mesh(bodyG, metal));
    const gl = new THREE.Mesh(glassG, new THREE.MeshBasicMaterial({ color: '#020303' }));
    gl.position.z = -0.005;
    const s = new THREE.Mesh(
      scrG,
      new THREE.ShaderMaterial({
        uniforms: u,
        vertexShader:
          'varying vec2 w;varying float z;void main(){w=uv;vec4 p=modelViewMatrix*vec4(position,1.);z=-p.z;gl_Position=projectionMatrix*p;}',
        fragmentShader:
          paint(`varying vec2 w;varying float z;uniform sampler2D A,B,C;uniform vec2 hit;uniform float R,m,dim,tm;
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
// rain on the glass: xy how the drop bends the picture, z how much drop there is
vec3 drop(vec2 g,float keep,float size){vec2 i=floor(g),c=vec2(.3)+.4*vec2(h2(i),h2(i+7.));float r=size*(.45+.55*h2(i+3.));vec2 d=fract(g)-c;float k=smoothstep(r,r*.55,length(d))*step(keep,h2(i+11.));return vec3(d/r*k,k);}
vec3 glass(vec2 p){vec3 n=drop(p*vec2(24.,50.),.86,.22);
float col=floor(p.x*13.),sp=.05+.09*h2(vec2(col,1.)),f=p.y*2.3+tm*sp+h2(vec2(col,5.))*9.;vec2 g=vec2(p.x*13.,f);float x=fract(g.x)-.5-.16*sin(p.y*31.+col*3.),on=step(.80,h2(vec2(col,floor(f))));
float y=fract(f);vec2 d=vec2(x*1.,(y-.3)*2.9);float k=smoothstep(.2,.1,length(d))*on;n+=vec3(d/.2*k,k);
float trail=smoothstep(.07,.0,abs(x))*step(.3,y)*smoothstep(1.,.3,y)*on;n+=vec3(x/.07*trail*.5,0.,trail*.25);return n;}
void main(){vec3 n=glass(w);vec2 q=clamp(w-n.xy*vec2(.009,.0044),0.,1.);vec3 a=texture2D(A,q).rgb,b=texture2D(B,q).rgb,c=texture2D(C,q).rgb;
float d=length((w-hit)*vec2(1.,2.065));float k=R>0.?smoothstep(R,R*.86,d):0.;float hal=R>0.?exp(-pow(d/(R*1.7),2.))*.1:0.;
vec3 o=a*(dim*mix(vec3(.8,.88,1.),vec3(1.),step(.75,dim))+hal*LAMP(1.2));
o=mix(o,b*vec3(.97,.9,.87)*(1.02-.25*d/max(R,.01)),k);o=mix(o,c*.86,m);
o+=n.z*pow(max(dot(n.xy,vec2(-.45,.75)),0.),3.)*(vec3(.17,.2,.24)+k*vec3(.44,.41,.36));
float fg=1.-exp(-pow(z*.034,2.));o=mix(o,AIR(.036),fg);gl_FragColor=vec4(o,1.);}`),
      }),
    );
    s.position.z = 0.002;
    const i = new THREE.Mesh(islG, new THREE.MeshBasicMaterial({ color: '#000' }));
    i.position.set(0, PH / 2 - 0.24, 0.006);
    G.add(gl, s, i);
    return G;
  };
  const nz = `float h3(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  const det = makeDetective(parts);
  const world = () => {
    const W = new THREE.Group(),
      man = det.group,
      arm = det.torch;
    const ph = [phone('chat', 'clue', 'report'), phone('pa'), phone('pb'), phone('pc')];
    W.add(man, ...ph);
    W.man = man;
    W.arm = arm;
    W.ph = ph;
    return W;
  };
  const A = world();
  S.add(A);
  // the score on the report counts up, so it is drawn on its own small sheet over the screen
  const scoreC =
    typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1026, 690);
  scoreC.width = 1026;
  scoreC.height = 690;
  const scoreT = new THREE.CanvasTexture(scoreC),
    scoreM = new THREE.Mesh(
      new THREE.PlaneGeometry((342 / 390) * PW, (230 / 806) * PH),
      new THREE.MeshBasicMaterial({ map: scoreT, transparent: true, depthWrite: false, fog: false }),
    );
  scoreT.colorSpace = THREE.SRGBColorSpace;
  scoreT.anisotropy = 16;
  scoreM.position.set(0, (0.5 - 263 / 806) * PH, 0.004);
  A.ph[0].add(scoreM);
  let scoreNow = -1;
  const showScore = (part) => {
    const n = Math.round(SCORE * (1 - (1 - part) ** 3));
    if (n === scoreNow) return;
    scoreNow = n;
    const g = scoreC.getContext('2d');
    g.clearRect(0, 0, 1026, 690);
    g.font = '700 560px "ShadowTrace 3D"';
    g.letterSpacing = '-34px';
    g.textBaseline = 'alphabetic';
    g.fillStyle = LOOK.accent;
    g.fillText(n, 0, 480);
    g.fillStyle = '#2b3038';
    g.beginPath();
    g.roundRect(0, 590, 1026, 42, 21);
    g.fill();
    if (n) {
      g.fillStyle = LOOK.accent;
      g.beginPath();
      g.roundRect(0, 590, Math.max((1026 * n) / 100, 42), 42, 21);
      g.fill();
    }
    scoreT.needsUpdate = true;
  };
  // street of giant phones
  const ST = [
    [-5.4, -5, 1.05, 0.62, 'inbox'],
    [-8.6, -1.6, 1.25, 0.95, 'voice'],
    [-4.4, -13, 1.35, 0.5, 'chat'],
    [-8.8, -11, 1.8, 0.6, 'typing'],
    [-3.4, -20, 1.6, 0.35, 'chat'],
    [-9, -22, 2.4, 0.45, 'inbox'],
    [8.6, -6.4, 1.35, -0.8, 'inbox'],
    [6.2, -11, 1.5, -0.5, 'voice'],
    [11.4, -11, 2, -0.7, 'call'],
    [4.6, -19, 1.7, -0.35, 'typing'],
    [9.4, -21, 2.5, -0.45, 'who'],
    [0.6, -30, 2.6, 0.05, 'inbox'],
    [-14, -14, 2.3, 0.8, 'who'],
    [15, -15, 2.4, -0.8, 'chat'],
  ].map(([x, z, k, ry, t], i) => {
    const q = phone(t, null, 'secret');
    q.scale.setScalar(k);
    q.position.set(x, (PH / 2 + 0.12) * k - 0.5 * k * (i % 3) * 0.12, z);
    q.rotation.set(0, ry, ((i % 4) - 1.5) * 0.012);
    q.base = t == 'chat' || t == 'typing' ? 0.16 : 0.62;
    q.flick = i % 4 === 2;
    S.add(q);
    return q;
  });
  const BK = [
    [9.6, 3.2, 1.25, -1.75, 'inbox'],
    [12.5, 8.5, 1.7, -2.1, 'voice'],
    [7.2, 10.4, 1.3, -2.6, 'chat'],
    [3.0, 13.6, 1.7, -2.95, 'who'],
    [-1.6, 11.6, 1.3, 2.95, 'inbox'],
    [-6.0, 12.4, 1.7, 2.6, 'typing'],
    [-8.6, 8.2, 1.35, 2.15, 'voice'],
    [-10.4, 3.6, 1.6, 1.75, 'call'],
    [7.5, 18, 2.5, -2.7, 'inbox'],
    [-3.5, 20, 2.6, 2.9, 'chat'],
    [-13, 14, 2.4, 2.3, 'who'],
    [17, 4, 2.4, -1.7, 'chat'],
    [-16, 5, 2.4, 1.7, 'inbox'],
    [13, 16, 2.4, -2.4, 'typing'],
  ].map(([x, z, k, ry, t], i) => {
    const q = phone(t, null, 'secret');
    q.scale.setScalar(k);
    q.position.set(x, (PH / 2 + 0.12) * k - 0.5 * k * (i % 3) * 0.12, z);
    q.rotation.set(0, ry, ((i % 4) - 1.5) * 0.012);
    q.b = t == 'chat' || t == 'typing' ? 0.07 : 0.3;
    S.add(q);
    return q;
  });
  // 3D clue cards
  const cards = ['k1', 'k2', 'k3'].map((k, i) => {
    const G = new THREE.Group(),
      m = new THREE.Mesh(
        new THREE.PlaneGeometry(1.7, (1.7 * 330) / 680),
        new THREE.MeshBasicMaterial({
          map: T[k],
          color: new THREE.Color(0.5, 0.5, 0.5),
          transparent: true,
          side: 2,
          forceSinglePass: true,
          depthWrite: false,
        }),
      );
    m.renderOrder = 6;
    G.add(m);
    S.add(G);
    return G;
  });
  const beam = new THREE.Mesh(
    new THREE.CylinderGeometry(1, 0.035, 1, 64, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { o: { value: 1 }, tm: { value: 0 } },
      vertexShader:
        'varying float t;varying vec3 n,e;void main(){t=position.z;vec4 p=modelViewMatrix*vec4(position,1.);n=normalMatrix*normal;e=-p.xyz;gl_Position=projectionMatrix*p;}',
      fragmentShader:
        nz +
        paint(
          'varying float t;varying vec3 n,e;uniform float o,tm;void main(){float f=pow(max(abs(dot(normalize(n),normalize(e))),1e-4),1.6)*(.55+.9*n3(vec3(e.xy*2.2,t*3.-tm*.5)));gl_FragColor=vec4(LAMP(1.)*f*(.5*exp(-t*3.2)+.012)*o,1.);}',
        ),
    }),
  );
  S.add(beam);
  const fl = new Reflector(new THREE.PlaneGeometry(120, 120), {
    textureWidth: 512,
    textureHeight: 512,
    multisample: 0,
    clipBias: 0.002,
    shader: {
      name: 'wet',
      uniforms: {
        color: { value: null },
        tDiffuse: { value: null },
        textureMatrix: { value: null },
        tm: { value: 0 },
        lp: { value: 1 },
      },
      vertexShader:
        'uniform mat4 textureMatrix;varying vec4 u;varying vec3 w;void main(){u=textureMatrix*vec4(position,1.);w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader:
        nz +
        paint(`uniform sampler2D tDiffuse;uniform float tm,lp;varying vec4 u;varying vec3 w;
float fb(vec2 p){return n3(vec3(p,1.))*.55+n3(vec3(p*2.3,4.))*.3+n3(vec3(p*5.1,9.))*.15;}
vec2 rip(vec2 p){vec2 c=floor(p),o=vec2(0.);for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){vec2 q=c+vec2(i,j);float h=h3(vec3(q,2.)),t=fract(tm*(.8+h*.5)+h*7.);vec2 ce=q+vec2(h3(vec3(q,5.)),h3(vec3(q,8.)));vec2 d=p-ce;float l=length(d);o+=d/max(l,.01)*sin((l-t*.55)*42.)*smoothstep(.09,0.,abs(l-t*.55))*(1.-t);}return o;}
void main(){float D=length(w-cameraPosition);float pd=smoothstep(.46,.56,fb(w.xz*.42+3.));float gr=n3(vec3(w.xz*42.,1.));vec2 st=u.xy/u.w;vec2 off=(vec2(n3(vec3(w.xz*9.,2.)),n3(vec3(w.xz*9.,6.)))-.5)*mix(.035,.004,pd)+rip(w.xz*2.4)*.012*pd*exp(-D*.07);float bl=mix(.05,.006,pd);vec3 c=vec3(0.);float W=0.;for(int i=-3;i<=3;i++){float k=(float(i)+(gr-.5)*.8)/3.;float q=exp(-k*k*2.5);c+=min(texture2D(tDiffuse,st+off+vec2(gr-.5,0.)*bl*.35+vec2(0.,k*bl)).rgb,vec3(.95))*q;W+=q;}c/=W;
vec3 V=normalize(cameraPosition-w);float fr=.25+.75*pow(clamp(1.-V.y,0.,1.),3.);vec2 rel=w.xz-vec2(1.9,.9);float pool=exp(-dot(rel*vec2(.8,.55),rel*vec2(.8,.55))*.16);
vec3 as=AIR(.026)*(.5+gr)+LAMP(.08)*pool*(.35+.65*gr)*lp;vec3 o=as*(1.-.6*pd)+c*fr*mix(.42,.95,pd);float fg=1.-exp(-pow(D*.034,2.));o=mix(o,AIR(.036),fg);gl_FragColor=vec4(o,1.);}`),
    },
  });
  fl.rotation.x = -Math.PI / 2;
  // the phones' metal edges catch the studio lights, which showed up on the wet street as a pale block
  const reflect = fl.onBeforeRender;
  fl.onBeforeRender = (...args) => {
    metal.visible = false;
    reflect.apply(fl, args);
    metal.visible = true;
  };
  S.add(fl);
  // noir shadow, projected on the ground
  const shM = new THREE.MeshBasicMaterial({
      color: '#000',
      transparent: true,
      opacity: 0.8,
      depthWrite: true,
      depthFunc: THREE.LessDepth,
      fog: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    shG = new THREE.Group();
  shG.matrixAutoUpdate = false;
  det.shadow(shM).forEach((m) => {
    m.frustumCulled = false;
    shG.add(m);
  });
  S.add(shG);
  S.add(det.splash, det.drips);
  const steps = Array.from({ length: 4 }, () => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1.7, 1.7).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: { a: { value: 0 } },
        vertexShader:
          'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: paint(
          'varying vec2 u;uniform float a;void main(){float r=length(u),R=.12+a*.8,s=0.;for(int i=0;i<3;i++){float q=R-float(i)*.13;if(q>0.)s+=exp(-pow(abs(r-q)/.022,2.))*(1.-float(i)*.3);}float an=atan(u.y,u.x);float dr=exp(-pow(abs(r-.10-a*.5)/.05,2.))*step(.86,fract(sin(floor(an*9.)*12.98)*43758.5))*step(a,.35);gl_FragColor=vec4(AIR(1.2)*(s*.55+dr*1.2)*(1.-a)*(1.-a)*smoothstep(1.,.8,r),1.);}',
        ),
      }),
    );
    m.frustumCulled = false;
    S.add(m);
    return m;
  });
  const burst = Array.from({ length: 6 }, () => {
    const m = steps[0].clone();
    m.material = steps[0].material.clone();
    m.scale.setScalar(1.35);
    S.add(m);
    return m;
  });
  const PM = (e) => [L(-3.1, 0.35, e), L(6.3, 2.05, e)];
  const LP = v(2.3, 4.3, -0.5);
  const rain = makeRain(small);
  S.add(rain.falling, rain.landing);
  // Footprints that only glow near the detective's light: someone walked to this chat before the detective.
  const trail = new THREE.Group();
  {
    const g = new THREE.PlaneGeometry(0.2, 0.42).rotateX(-Math.PI / 2),
      m = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        uniforms: { man: { value: v() }, on: { value: 1 } },
        vertexShader:
          'varying vec2 u;varying vec3 w;void main(){u=uv*2.-1.;vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
        fragmentShader:
          nz +
          paint(
            'varying vec2 u;varying vec3 w;uniform vec3 man;uniform float on;void main(){float a=length((u-vec2(.06*u.y,.36))*vec2(1.25,1.75))-.92,b=length((u-vec2(0.,-.70))*vec2(1.55,3.5))-.9;float s=smoothstep(.10,-.06,min(a,b));float tread=.45+.55*smoothstep(.25,.6,abs(sin(u.y*19.+u.x*u.x*3.)));float worn=smoothstep(.25,.62,n3(vec3(w.xz*17.,3.)));float d=length(w.xz-man.xz);gl_FragColor=vec4(ACC(1.)*s*tread*worn*on*(.10+1.15*exp(-d*d*.11)),1.);}',
          ),
      });
    const route = [];
    for (let i = 0; i < 9; i++) route.push(v(-2.55 + i * 0.47, 0.034, 4.75 - i * 0.58));
    for (let i = 0; i < 9; i++) {
      const f = new THREE.Mesh(g, m),
        [a, b] = i < 8 ? [route[i], route[i + 1]] : [route[7], route[8]],
        way = b.clone().sub(a).normalize(),
        s = i % 2 ? 1 : -1;
      f.position.copy(route[i]).add(v(-way.z * 0.13 * s, 0, way.x * 0.13 * s));
      f.rotation.y = Math.atan2(-way.x, -way.z) - 0.12 * s;
      trail.add(f);
    }
    trail.glow = m.uniforms;
    S.add(trail);
  }
  // drifting fog banks
  const fogs = [-3.2, -7.5, -14, 4.4].map((z, i) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 9),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { tm: { value: 0 }, k: { value: [0.05, 0.085, 0.13, 0.018][i] }, s: { value: i * 7.3 } },
        vertexShader:
          'varying vec2 u;varying vec3 w;void main(){u=uv;w=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader:
          nz +
          paint(
            'uniform float tm,k,s;varying vec2 u;varying vec3 w;void main(){vec3 p=vec3(w.x*.28+s+tm*.12,w.y*.5,tm*.07+s);float f=n3(p)*.6+n3(p*2.4)*.28+n3(p*5.)*.12;f=smoothstep(.32,.85,f)*pow(max(1.-u.y,0.),1.6)*smoothstep(0.,.12,u.y)*smoothstep(0.,.2,u.x)*smoothstep(1.,.8,u.x);gl_FragColor=vec4(AIR(1.25)*f*k*(.7+.6*n3(vec3(w.x*7.,w.y*.8+tm*5.,s))),1.);}',
          ),
      }),
    );
    m.position.set(0, 4.2, z);
    S.add(m);
    return m;
  });
  const hz = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 26),
    new THREE.ShaderMaterial({
      depthWrite: false,
      vertexShader:
        'varying vec3 w;void main(){w=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}',
      fragmentShader: paint(
        'varying vec3 w;void main(){float d=length((w.xy-vec2(2.,2.6))*vec2(.75,1.));vec3 c=AIR(.012)+AIR(.15)*exp(-d*d*.0035);c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.)-.5)*.0016;gl_FragColor=vec4(c,1.);}',
      ),
    }),
  );
  hz.position.set(2, 13, -40);
  hz.scale.set(2.6, 2, 1);
  S.add(hz);
  const hzB = [
    [0, 40, Math.PI],
    [44, 0, -Math.PI / 2],
    [-44, 0, Math.PI / 2],
  ].map(([x, z, r]) => {
    const m = new THREE.Mesh(
      hz.geometry,
      new THREE.ShaderMaterial({
        depthWrite: false,
        vertexShader:
          'varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
        fragmentShader: paint(
          'varying vec2 u;void main(){float y=max(u.y-.0,0.);vec3 c=AIR(.012)+AIR(.15)*exp(-y*y*9.)*.9;c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9,78.2)))*43758.)-.5)*.0016;gl_FragColor=vec4(c,1.);}',
        ),
      }),
    );
    m.position.set(x, 13, z);
    m.rotation.y = r;
    m.scale.set(2.6, 2, 1);
    m.renderOrder = -1;
    S.add(m);
    return m;
  });
  const key = new THREE.PointLight('#eef2f8', 26, 14, 2);
  S.add(key);
  const warm = new THREE.PointLight(LOOK.lamp, 1.6, 4, 2);
  S.add(warm);
  const lamp = new THREE.PointLight(LOOK.air, 0, 9, 2),
    lamp2 = new THREE.PointLight(LOOK.lamp, 0, 7, 2);
  S.add(lamp, lamp2);
  const rim = new THREE.DirectionalLight(LOOK.air, 2.6);
  rim.position.set(-6, 5, 2.5);
  S.add(rim);
  const rim2 = new THREE.DirectionalLight(LOOK.lamp, 0.7);
  rim2.position.set(5, 6, 4);
  S.add(rim2);
  const co = new EffectComposer(r, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 0 }));
  co.addPass(new RenderPass(S, cam));
  const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.16, 0.7, 0.8);
  // The glow blurs: one broken pixel (not a number) would turn the whole picture black.
  bloom.materialHighPassFilter.fragmentShader = bloom.materialHighPassFilter.fragmentShader.replace(
    /vec4 texel = (.*?);/,
    'vec4 texel = $1; if (!(dot(texel, vec4(1.)) < 1e4)) texel = vec4(0., 0., 0., 1.);',
  );
  co.addPass(bloom);
  co.addPass(new OutputPass());
  const gp = new ShaderPass({
    uniforms: {
      tDiffuse: { value: null },
      tm: { value: 0 },
      dot1: { value: new THREE.Vector2() },
      crisp: { value: 0.3 },
      soft: { value: 0 },
    },
    vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:
      // without extra samples: smooth the stairs along edges, looking at the four corners first
      // sharpen against the four neighbours, never beyond them, so edges stay clean
      'uniform sampler2D tDiffuse;uniform float tm,crisp,soft;uniform vec2 dot1;varying vec2 u;float lu(vec3 c){return dot(c,vec3(.299,.587,.114));}vec3 edge(vec3 c){vec3 a=texture2D(tDiffuse,u-dot1).rgb,b=texture2D(tDiffuse,u+vec2(dot1.x,-dot1.y)).rgb,p=texture2D(tDiffuse,u+vec2(-dot1.x,dot1.y)).rgb,q=texture2D(tDiffuse,u+dot1).rgb;float A=lu(a),B=lu(b),P=lu(p),Q=lu(q),M=lu(c),lo=min(M,min(min(A,B),min(P,Q))),hi=max(M,max(max(A,B),max(P,Q)));if(hi-lo<max(.03,hi*.1))return c;vec2 k=vec2(P+Q-A-B,A+P-B-Q);k*=1./(min(abs(k.x),abs(k.y))+max((A+B+P+Q)*.03125,.0078));k=clamp(k,-6.,6.)*dot1;vec3 g=.5*(texture2D(tDiffuse,u-k/6.).rgb+texture2D(tDiffuse,u+k/6.).rgb),h=g*.5+.25*(texture2D(tDiffuse,u-k*.5).rgb+texture2D(tDiffuse,u+k*.5).rgb);float L=lu(h);return L<lo||L>hi?g:h;}void main(){vec2 d=u-.5;float q=dot(d,d);vec3 c=vec3(texture2D(tDiffuse,u+d*q*.003).r,texture2D(tDiffuse,u).g,texture2D(tDiffuse,u-d*q*.003).b);vec3 n=texture2D(tDiffuse,u+vec2(0.,dot1.y)).rgb,s=texture2D(tDiffuse,u-vec2(0.,dot1.y)).rgb,e=texture2D(tDiffuse,u+vec2(dot1.x,0.)).rgb,w=texture2D(tDiffuse,u-vec2(dot1.x,0.)).rgb;c=clamp(c+(c*4.-n-s-e-w)*crisp,min(c,min(min(n,s),min(e,w))),max(c,max(max(n,s),max(e,w))));if(soft>.5){vec3 z=texture2D(tDiffuse,u).rgb,y=edge(z);c+=y-z;}c=mix(c,c*c*(3.-2.*c),.35);c*=1.-q*.75;c+=(fract(sin(dot(gl_FragCoord.xy+tm*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.022;gl_FragColor=vec4(c,1.);}',
  });
  co.addPass(gp);
  // this may run in a worker, which doesn't share the page's fonts
  const font = await new FontFace('ShadowTrace 3D', `url(${fontUrl})`, { weight: '400 700' }).load();
  (self.fonts ?? document.fonts).add(font);
  const CX = 0.35,
    CZ = 2.05,
    RR = 4.3,
    th = (j) => -0.55 - (Math.PI * 2 * j) / 24,
    at = (t, R, y) => v(CX - Math.sin(t) * R, y, CZ - Math.cos(t) * R);
  const PER_HOUR = [
    1.2, 0.8, 0.5, 0.3, 0.2, 0.2, 0.4, 1.0, 1.7, 1.5, 1.2, 1.1, 1.5, 1.7, 1.3, 1.1, 1.3, 1.8, 2.5, 4.0, 4.7, 4.2, 2.6,
    1.9,
  ]; // messages by hour, tallest 7 to 10 pm
  const CL = new THREE.Group();
  S.add(CL);
  const colV =
    'varying vec3 q;varying vec3 nn;varying vec3 e;varying float z;uniform float H;void main(){q=position;vec3 p=position;p.y*=H;q.y=p.y;nn=normal;vec4 w=modelViewMatrix*vec4(p,1.);z=-w.z;gl_Position=projectionMatrix*w;}';
  const colF =
    nz +
    paint(`varying vec3 q;varying vec3 nn;varying float z;uniform float H,tm,hot,on;uniform vec3 c;void main(){vec2 s=abs(nn.y)>.5?q.xz:vec2(abs(nn.x)>.5?q.z:q.x,0.);float ed=smoothstep(.13,.2,abs(s.x));float top=exp(-(H-q.y)*3.2);
float cell=floor(q.y*7.-tm*1.6);float row=fract(q.y*7.-tm*1.6);float msg=step(.28,row)*step(row,.72)*step(abs(s.x),.05+.1*h3(vec3(cell,hot,q.x*0.+3.)))*step(.35,h3(vec3(cell,7.,2.)));
float lit=abs(nn.y)>.5?1.05:abs(nn.x)>.5?.34:.6;float up=q.y/max(H,.1);vec3 o=c*lit*(.10+.34*up)*(.86+.28*n3(q*vec3(9.,4.,9.)));o+=c*smoothstep(.185,.205,max(abs(s.x),abs(s.y)))*.22*(.3+up);o+=mix(c,LAMP(1.),.5)*msg*(1.-step(.5,abs(nn.y)))*mix(.16,.9,hot);if(hot>.5)o*=1.45;gl_FragColor=vec4(o*on,on);}`);
  const bars = PER_HOUR.map((_, j) => {
    const h = (22 + j) % 24,
      hot = h >= 19 && h <= 21 ? 1 : 0,
      m = new THREE.Mesh(
        new THREE.BoxGeometry(0.42, 1, 0.42).translate(0, 0.5, 0),
        new THREE.ShaderMaterial({
          transparent: true,
          uniforms: {
            H: { value: 0.01 },
            tm: { value: 0 },
            hot: { value: hot },
            on: { value: 1 },
            c: { value: new THREE.Color(hot ? LOOK.accent : LOOK.stone) },
          },
          vertexShader: colV,
          fragmentShader: colF,
        }),
      );
    m.position.copy(at(th(j), RR, 0));
    m.rotation.y = th(j);
    m.frustumCulled = false;
    m.h = PER_HOUR[h] * 0.74;
    CL.add(m);
    return m;
  });
  const txt = (t, col, px = 90) => {
    const c =
      typeof OffscreenCanvas === 'undefined' ? document.createElement('canvas') : new OffscreenCanvas(1024, 160);
    c.width = 1024;
    c.height = 160;
    const g = c.getContext('2d');
    g.font = `700 ${px}px "ShadowTrace 3D"`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = col;
    g.fillText(t, 512, 80);
    const x = new THREE.CanvasTexture(c);
    x.colorSpace = 'srgb';
    x.anisotropy = 16;
    return x;
  };
  const hours = [
    ['Midnight', 0],
    ['6 am', 6],
    ['Noon', 12],
    ['6 pm', 18],
  ].map(([t, h]) => {
    const j = (h + 2) % 24,
      m = new THREE.Mesh(
        new THREE.PlaneGeometry(2.4, 0.375).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ map: txt(t, LOOK.lamp), transparent: true, depthWrite: false, fog: false }),
      );
    m.position.copy(at(th(j), RR - 0.85, 0.02));
    m.renderOrder = 3;
    S.add(m);
    return m;
  });
  const rings = [RR - 0.42, RR + 0.42].map((R) => {
    const m = new THREE.Mesh(
      new THREE.RingGeometry(R - 0.012, R + 0.012, 160).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ color: LOOK.stone, transparent: true, depthWrite: false, fog: false }),
    );
    m.position.set(CX, 0.03, CZ);
    S.add(m);
    return m;
  });
  const tag = (t) => {
      const m = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: txt(t, '#fff', 104), transparent: true, depthTest: false, fog: false }),
      );
      m.scale.set(3.6, 0.5625, 1);
      m.renderOrder = 8;
      S.add(m);
      return m;
    },
    tag1 = tag('7 to 10 pm'),
    tag2 = tag('21 March');
  tag2.center.set(0.66, 0.5);
  // mood ribbon
  const mood = (u) => 3.15 + 0.42 * Math.sin(u * 11) + u * 0.9 - 2.15 * Math.exp(-(((u - 0.52) / 0.075) ** 2)),
    rth = (u) => 0.12 + (0.52 - u) * Math.PI * 2 * 0.6,
    rib = (u) => at(rth(u), RR - 0.15 + 0.35 * Math.sin(u * 7), mood(u));
  const RS = 420,
    rP = [],
    rU = [],
    rI = [];
  for (let i = 0; i <= RS; i++) {
    const u = i / RS,
      c = rib(u),
      t = rib(Math.min(u + 0.002, 1))
        .sub(rib(Math.max(u - 0.002, 0)))
        .normalize(),
      o = at(rth(u), 1, 0)
        .sub(v(CX, 0, CZ))
        .normalize(),
      b = t.clone().cross(o).normalize(),
      a = u * 13,
      d = b.multiplyScalar(Math.cos(a * 0.5)).addScaledVector(o, Math.sin(a * 0.5));
    for (let k = 0; k <= 6; k++) {
      const f = k / 6 - 0.5;
      rP.push(
        ...c
          .clone()
          .addScaledVector(d, f * 0.62)
          .toArray(),
      );
      rU.push(u, k / 6);
    }
    if (i < RS)
      for (let k = 0; k < 6; k++) {
        const n = i * 7 + k;
        rI.push(n, n + 7, n + 1, n + 1, n + 7, n + 8);
      }
  }
  const rG = new THREE.BufferGeometry();
  rG.setAttribute('position', new THREE.Float32BufferAttribute(rP, 3));
  rG.setAttribute('uv', new THREE.Float32BufferAttribute(rU, 2));
  rG.setIndex(rI);
  const ribbon = new THREE.Mesh(
    rG,
    new THREE.ShaderMaterial({
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
      uniforms: { g: { value: 0 }, tm: { value: 0 }, on: { value: 1 } },
      vertexShader:
        'varying vec2 w;uniform float tm;void main(){w=uv;vec3 p=position;p.y+=sin(uv.x*26.-tm*2.2)*.035;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}',
      fragmentShader:
        nz +
        paint(
          'varying vec2 w;uniform float g,tm,on;void main(){if(w.x>g)discard;float dq=(w.x-.52)/.07;float d=exp(-dq*dq);vec3 c=mix(STONE(1.1),ACC(1.),d);float ln=0.;for(int i=0;i<5;i++){float f=float(i);float y=.12+.19*f+.05*sin(w.x*(20.+f*7.)+f*2.-tm);ln+=smoothstep(.045,0.,abs(w.y-y))*(.35+.65*smoothstep(.35,.75,n3(vec3(w.x*24.-tm*(1.4+f*.3),f*5.,1.))));}float hd=exp(-max(g-w.x,0.)*42.)*step(g,.995);float ed=smoothstep(.06,0.,min(w.y,1.-w.y));float k=.22+ln*.85+ed*.9+hd*2.5;gl_FragColor=vec4(c*k,clamp(.35+k*.5,0.,1.)*on);}',
        ),
    }),
  );
  ribbon.frustumCulled = false;
  ribbon.renderOrder = 5;
  S.add(ribbon);
  const spark = new THREE.Mesh(
    new THREE.SphereGeometry(0.09, 20, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.4, 3.4), fog: false }),
  );
  S.add(spark);
  // people and the threads between them
  const PP = [
      [-3.7, -2.4, 0.4],
      [1.7, -4.6, -0.06],
      [6.3, -2.2, -0.5],
    ],
    PS = 0.88,
    anchor = (i) =>
      v(PP[i][0], PH * PS * 0.62, PP[i][1]).addScaledVector(v(Math.sin(PP[i][2]), 0, Math.cos(PP[i][2])), 0.25);
  const links = [
    [0, 1, 0.055],
    [1, 2, 0.04],
    [0, 2, 0.03],
  ].map(([a, b, w], i) => {
    const A0 = anchor(a),
      B0 = anchor(b),
      mid = A0.clone()
        .lerp(B0, 0.5)
        .add(v(0, i == 2 ? 0.2 : 1.1, i == 2 ? 3.1 : 1.6)),
      m = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(A0, mid, B0), 120, w, 10),
        new THREE.ShaderMaterial({
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          uniforms: { g: { value: 0 }, tm: { value: 0 }, s: { value: i * 3.1 } },
          vertexShader:
            'varying vec2 w;void main(){w=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
          fragmentShader: paint(
            'varying vec2 w;uniform float g,tm,s;void main(){if(w.x>g)discard;float a=pow(fract(w.x*3.-tm*.7+s),7.),b=pow(fract(-w.x*3.-tm*.55+s),7.);gl_FragColor=vec4(AIR(.08)+ACC(1.)*a*1.6+STONE(1.)*b*1.6+vec3(2.)*exp(-max(g-w.x,0.)*50.)*step(g,.99),1.);}',
          ),
        }),
      );
    m.renderOrder = 6;
    S.add(m);
    return m;
  });
  const OK = [
      [0, -38, 10.2, 1.0, 1.8],
      [0.16, -14, 11.6, 2.8, 1.7],
      [0.34, 12, 13.2, 6.0, 1.5],
      [0.5, 28, 12.4, 3.0, 2.3],
      [0.62, 16, 11.8, 1.5, 2.4],
      [1, -5, 14.4, 4.3, 2.1],
    ],
    orbit = (k) => {
      let i = 0;
      while (i < OK.length - 2 && k > OK[i + 1][0]) i++;
      const a = OK[Math.max(i - 1, 0)],
        b = OK[i],
        c = OK[i + 1],
        d = OK[Math.min(i + 2, OK.length - 1)],
        t = (k - b[0]) / (c[0] - b[0]),
        q = (n) => {
          const h = c[0] - b[0],
            m0 = i == 0 ? 0 : ((c[n] - a[n]) / (c[0] - a[0])) * h,
            m1 = i + 2 > OK.length - 1 ? 0 : ((d[n] - b[n]) / (d[0] - b[0])) * h;
          return (
            (2 * t ** 3 - 3 * t * t + 1) * b[n] +
            (t ** 3 - 2 * t * t + t) * m0 +
            (-2 * t ** 3 + 3 * t * t) * c[n] +
            (t ** 3 - t * t) * m1
          );
        };
      const f = (q(1) * Math.PI) / 180,
        R = q(2),
        of = -1.75;
      return {
        c: [CX + Math.sin(f) * R, q(3), CZ + Math.cos(f) * R],
        t: [CX + Math.cos(f) * of, q(4), CZ - Math.sin(f) * of],
      };
    };
  const Y = PH / 2 + 0.12,
    L = (a, b, t) => a + (b - a) * t,
    ss = (x) => {
      x = mn(mx(x, 0), 1);
      return x * x * (3 - 2 * x);
    };
  const K = [
      { c: [-1.3, 1.75, 10.8], t: [0.1, 2.75, 0] },
      { c: [-0.6, 1.72, 5.0], t: [1.45, 2.3, 0] },
      { c: [-0.05, 3.6, 17.2], t: [-0.05, 3.75, 0] },
      { c: [-0.25, 1.35, 8.7], t: [0.95, 2.75, 0] },
    ],
    hits = [
      [0.36, 0.585],
      [0.42, 0.42],
      [0.42, 0.42],
      [0.5, 0.5],
    ];
  const herm = (Q, k, n) => {
    let i = 0;
    while (i < Q.length - 2 && k > Q[i + 1][0]) i++;
    const a = Q[Math.max(i - 1, 0)],
      b = Q[i],
      c = Q[i + 1],
      d = Q[Math.min(i + 2, Q.length - 1)],
      h = c[0] - b[0],
      t = mn(mx((k - b[0]) / h, 0), 1),
      m0 = i == 0 ? 0 : ((c[n] - a[n]) / (c[0] - a[0])) * h,
      m1 = i + 2 > Q.length - 1 ? 0 : ((d[n] - b[n]) / (d[0] - b[0])) * h;
    return (
      (2 * t ** 3 - 3 * t * t + 1) * b[n] +
      (t ** 3 - 2 * t * t + t) * m0 +
      (-2 * t ** 3 + 3 * t * t) * c[n] +
      (t ** 3 - t * t) * m1
    );
  };
  // distance, camera height, look height, side offset, extra turn
  const PK = [
    [0, 3.3, 1.75, 1.78, -0.8, 0],
    [0.2, 3.5, 1.85, 1.95, -0.95, 0],
    [0.35, 14.0, 6.6, 1.7, -1.9, 6],
    [0.44, 9.4, 3.3, 2.2, -1.6, 34],
    [0.55, 5.5, 1.45, 2.3, -1.35, 26],
    [0.66, 8.0, 2.2, 2.3, -1.6, 12],
  ];
  const face = (i, D, s, y, ty) => {
    const [x, z, r] = PP[i],
      nx = Math.sin(r),
      nz = Math.cos(r),
      X = x - nz * s,
      Z = z + nx * s;
    return { c: [X + nx * D, y, Z + nz * D], t: [X, ty, Z] };
  };
  const wide = orbit(1),
    CK = [
      [0.73, face(0, 7.2, 1.6, 1.9, 2.62)],
      [0.785, face(0, 6.5, 1.5, 2.2, 2.68)],
      [0.835, face(1, 7.0, 1.6, 1.9, 2.62)],
      [0.87, face(1, 6.5, 1.5, 2.1, 2.68)],
      [0.915, face(2, 7.1, 1.6, 1.9, 2.62)],
      [0.94, face(2, 6.7, 1.55, 2.1, 2.68)],
      [1, wide],
    ];
  const path = (k) => {
    const q = mn(k, 0.66),
      f = ((-31.5 - 360 * ss((q - 0.022) / 0.33) * 0.9995 + herm(PK, q, 5)) * Math.PI) / 180,
      R = herm(PK, q, 1),
      of = herm(PK, q, 4),
      A = {
        c: [CX + Math.sin(f) * R, herm(PK, q, 2), CZ + Math.cos(f) * R],
        t: [CX + Math.cos(f) * of, herm(PK, q, 3), CZ - Math.sin(f) * of],
      };
    if (k <= 0.655) return A;
    let a = [0.655, A],
      b = CK[0];
    for (let i = 0; i < CK.length; i++)
      if (k >= CK[i][0]) {
        a = CK[i];
        b = CK[mn(i + 1, CK.length - 1)];
      }
    const t = a == b ? 1 : ss((k - a[0]) / (b[0] - a[0])),
      X = (n) => a[1][n].map((x, i) => L(x, b[1][n][i], t));
    return { c: X('c'), t: X('t') };
  };
  // Wide screens show the whole picture. Tall ones cut a window out of it around the subject.
  let vw = 16,
    vh = 9;
  const FOCUS = [
      [0, 0.59],
      [1, 0.59],
      [2, 0.55],
    ],
    FOCUSK = [
      [0, 0.55],
      [0.2, 0.6],
      [0.35, 0.5],
      [0.55, 0.55],
      [0.66, 0.57],
      [0.75, 0.655],
      [0.85, 0.62],
      [0.925, 0.62],
      [1, 0.56],
    ],
    pick = (Q, x) => {
      let i = 0;
      while (i < Q.length - 2 && x > Q[i + 1][0]) i++;
      return L(Q[i][1], Q[i + 1][1], ss((x - Q[i][0]) / (Q[i + 1][0] - Q[i][0])));
    };
  const frame = (p, k, wk) => {
    const a = vw / vh,
      W0 = 16 / 9;
    if (a >= 1.35) {
      cam.aspect = a;
      // The opening is always cut from the middle of one wide picture, so it lines up with the opening film.
      cam.fov = L(36, a < W0 ? (Math.atan((Math.tan(Math.PI / 10) * W0) / a) * 360) / Math.PI : 36, ss(p * 1.5));
      // slide the picture so the detective and the second phone keep clear of the text
      const slide =
        (p < 1 ? -0.15 * (1 - ss(wk * 1.1)) : 0) +
        (p === 2 ? 0.13 * ss((k - 0.86) * 20) * (1 - ss((k - 0.94) * 20)) : 0);
      cam.setViewOffset(vw, vh, slide * vh * W0, 0, vw, vh);
      return;
    }
    const f =
        p < 2
          ? L(0.47, pick(FOCUS, p), ss((wk - 0.1) * 1.6))
          : p > 2
            ? L(pick(FOCUSK, 1), 0.55, ss(p - 2))
            : pick(FOCUSK, k),
      full = vh * W0;
    cam.aspect = W0;
    cam.fov =
      L(56, 44, ss((a - 0.75) / 0.6)) +
      10 * mx(1 - Math.abs(p - 1) * 2, 0) + // room for the clue cards
      16 * ss((k - 0.93) / 0.07) * (1 - ss((p - 2) * 1.6)); // and for all three people
    cam.setViewOffset(full, vh, mn(mx(f * full - vw / 2, 0), full - vw), vh * 0.13, vw, vh);
  };
  let ds = {};
  const draw = (p, tm, wk = 1, k = p > 2 ? 1 : 0, mouse = { x: 0, y: 0 }, score = 1) => {
    showScore(score);
    frame(p, k, wk);
    K[2] = path(k);
    const inn = ss((p - 1.72) * 3.6),
      out = 1 - ss((p - 2) * 3),
      swp = ss(k / 0.33) * 0.999,
      sw = inn * out * (1 - ss((k - 0.6) * 14)),
      dipT = ss((k - 0.4) * 9),
      b1 = ss((k - 0.35) * 9),
      b3 = ss((k - 0.62) * 8);
    const a = mn(Math.floor(p), 2),
      f = p - a,
      t = ss(f),
      k0 = K[a],
      k1 = K[a + 1];
    cam.position.set(...k0.c.map((x, i) => L(x, k1.c[i], t)));
    {
      const q = 1 - ss(wk * 1.02),
        lk = v(...k0.t.map((x, i) => L(x, k1.t[i], t)));
      const we = mn(wk / 0.86, 1),
        ee = (we - (we > 0.7 ? (we - 0.7) ** 2 / 0.6 : 0)) / 0.85,
        [mx0, mz0] = PM(ee),
        g = ss(wk / 0.62),
        ca = L(1.02, 0.1, g),
        cr = L(1.75, 3.3, g),
        Fx = 0.63,
        Fz = -0.777,
        ox = -Fx * Math.cos(ca) + 0.777 * Math.sin(ca),
        oz = -Fz * Math.cos(ca) + 0.63 * Math.sin(ca),
        q2 = 1 - ss((wk - 0.34) / 0.66);
      cam.position.lerp(v(mx0 + ox * cr, L(1.72, 1.3, g), mz0 + oz * cr), q2);
      lk.lerp(
        v(mx0 + L(-0.12, 1.25, g) - ox * L(0.1, 1.2, g), L(1.66, 1.85, g), mz0 - oz * L(0.1, 1.2, g) - L(0, 1.4, g)),
        q2,
      );
      cam.position.x += Math.sin(tm * 0.7) * 0.03;
      cam.position.y += Math.sin(tm * 0.9) * 0.02;
      cam.lookAt(lk);
    }
    const sp = ss(1 - Math.abs(p - 2) * 1.25),
      hx = L(hits[a][0], hits[a + 1][0], t) + (mouse.x * 0.5 + Math.sin(tm * 1.3) * 0.05) * (1 - ss(p - 1.6)),
      hy = L(hits[a][1], hits[a + 1][1], t) + (mouse.y * 0.3 + Math.sin(tm * 0.9 + 0.6) * 0.05) * (1 - ss(p - 1.6)),
      up = ss((wk - 0.8) * 5),
      onP = (1 - ss((p - 1.55) * 3.5)) * up,
      on = mx(onP, sw),
      sink = ss((p - 1.45) * 2.4) * (1 - ss((p - 2.2) * 1.7)),
      solved = ss((p - 2.25) * 2.2);
    for (const W of [A]) {
      const [P, q1, q2, q3] = W.ph;
      P.visible = sink < 0.99;
      P.position.set(2.35, Y - 6.6 * sink, -1);
      P.rotation.y = -0.34 * (1 - sp * 0.8);
      P.u.hit.value.set(hx, hy);
      P.u.R.value = 0.34 * onP + 0.0001;
      P.u.dim.value = 0.05 + 0.05 * sp;
      P.u.m.value = solved;
      scoreM.visible = solved > 0.01;
      scoreM.material.opacity = solved;
      [q1, q2, q3].forEach((q, i) => {
        const u = ss((k - [0.63, 0.74, 0.81][i]) * 9) * out,
          b = 1 + Math.sin(u * Math.PI) * 0.0;
        q.visible = u > 0.005;
        q.scale.setScalar(PS);
        q.position.set(PP[i][0], Y * PS - 6 * (1 - u) * b, PP[i][1]);
        q.rotation.y = PP[i][2];
        q.u.dim.value = 0.35 + 0.6 * u;
      });
      const w = mn(wk / 0.86, 1),
        e = (w - (w > 0.7 ? (w - 0.7) ** 2 / 0.6 : 0)) / 0.85;
      W.man.position.set(L(-3.1, 0.35, e), 0, L(6.3, 2.05, e));
      W.man.rotation.y =
        L(-0.68, -0.55, e) +
        Math.sin(tm * 0.8) * 0.02 -
        swp * Math.PI * 2 * (p < 2.001 && k < 1 ? 1 : 0) +
        0.67 * dipT * sw;
      ds = {
        walk: ss((1 - w) * 4.5),
        ph: (e * 4.89) / 1.24 - 0.02,
        step: 0.75 * ss(swp * 10) * ss((1 - swp) * 10),
        sp: swp * 7,
      };
      det.sway.value.set(
        Math.sin(((e * 4.89) / 1.24) * Math.PI * 4) * 0.8 * ds.walk + Math.sin(swp * 60) * 0.4 * ds.step,
        Math.sin(tm * 1.1) * 0.1 + 0.5 * ds.walk,
      );
      W.man.scale.setScalar(1.12);
    }
    A.updateMatrixWorld(true);
    const h = A.ph[0].localToWorld(v((hx - 0.5) * PW, (hy - 0.5) * PH, 0.02)),
      H2 = at(th(swp * 24), RR, 1.1).lerp(rib(0.52), dipT),
      _ = h.lerp(H2, sw > 0 ? 1 : 0),
      aim = A.man.worldToLocal(h.clone());
    det.pose({ ...ds, tm, aim, aw: ss(on * 1.05), look: v(0.15, 1.55, -3).lerp(aim, ss(on * 1.2) * 0.9) });
    A.updateMatrixWorld(true);
    det.rainOn(tm, 1);
    {
      const P = ds.ph,
        n = Math.floor(P * 2);
      steps.forEach((m, i) => {
        const c = (n - i) / 2,
          a = (P - c) / 0.85,
          e1 = ((c + 0.02) * 1.24) / 4.89,
          [x, z] = PM(mn(e1, 1)),
          s = (((n - i) % 2) + 2) % 2 ? -1 : 1;
        m.visible = a >= 0 && a < 1 && e1 < 0.985 && e1 > -0.02 && wk < 1;
        m.material.uniforms.a.value = a;
        m.position.set(x + 0.63 * 0.3 + s * 0.777 * 0.11, 0.035, z - 0.777 * 0.3 + s * 0.63 * 0.11);
      });
    }
    const tip = A.arm.localToWorld(v(0, 0, 0.17));
    beam.visible = on > 0.02;
    beam.position.copy(tip);
    beam.lookAt(h);
    const D = tip.distanceTo(h);
    beam.scale.set(0.34 * PW * 0.98, 0.34 * PW * 0.98, D);
    beam.material.uniforms.o.value = on;
    key.position.set(1.9, 2.4, 0.7);
    {
      const m = A.man.position,
        o = 1 - 0.55 * ss(wk * 1.3);
      lamp.position.set(m.x - 1.5, 3.3, m.z + 1.1);
      lamp.intensity = 46 * o;
      lamp2.position.set(m.x + 1.5, 2.7, m.z + 0.5);
      lamp2.intensity = 9 * o;
    }
    key.intensity = L(16, 24, solved);
    warm.position.copy(tip).add(v(-0.1, 0.15, 0.25));
    warm.intensity = 1.6 * on;
    const Ly = LP.y,
      Lx = LP.x,
      Lz = LP.z;
    shG.matrix.set(Ly, -Lx, 0, 0, 0, 0.0, 0, 0.012 * Ly, 0, -Lz, Ly, 0, 0, -1, 0, Ly);
    shG.matrixWorldNeedsUpdate = true;
    for (const m of fogs) m.material.uniforms.tm.value = tm;
    fl.material.uniforms.tm.value = tm;
    clock.value = tm;
    rain.light.tm.value = tm;
    beam.material.uniforms.tm.value = tm;
    gp.uniforms.tm.value = tm % 7;
    rain.light.a.value.copy(tip);
    rain.light.b.value.copy(h);
    rain.light.on.value = on;
    rain.light.lamp.value.copy(lamp.position);
    rain.light.lampOn.value = lamp.intensity / 46;
    rain.ahead.copy(cam.getWorldDirection(v())).setY(0).normalize().multiplyScalar(6.5).add(cam.position);
    trail.visible = p < 1.95;
    trail.glow.man.value.copy(A.man.position);
    trail.glow.on.value = 1 - ss((p - 1.3) * 2);
    ST.forEach((q, i) => {
      const bm = q.children[0].material;
      bm.envMapIntensity = 5 * (1 - 0.9 * sp);
      bm.color.set('#9aa3a5').multiplyScalar(1 - 0.85 * sp);
      // now and then something hidden shows through one of the other phones, slowly enough not to flash
      const turn = (tm + i * 2.3) / 7.2,
        u = turn - Math.floor(turn);
      q.u.m.value = q.flick ? 0.42 * ss(u * 9) * (1 - ss((u - 0.16) * 9)) * (1 - sp) : 0;
      q.u.dim.value =
        q.base *
        (1 - 0.75 * sp) *
        (0.92 + 0.08 * Math.sin(tm * 2 + i * 2.1)) *
        (1 - 0.72 * sp) *
        L(1, q.position.x < 0 ? 0.3 : 0.55 - 0.42 * ss(1 - Math.abs(p - 1) * 1.6), up);
    });
    const cs = ss((p - 0.35) * 2.2) * (1 - ss((p - 1.35) * 2.6)),
      CP = (() => {
        const c = v(...K[1].c),
          f = v(...K[1].t)
            .sub(c)
            .normalize(),
          r = v(-f.z, 0, f.x).normalize(),
          u = r.clone().cross(f);
        return [
          [1.3, 0.8, 4.25],
          [1.4, 0.04, 4.15],
          [1.24, -0.72, 4.35],
        ].map(([x, y, d], i) => {
          const q = c.clone().addScaledVector(f, d).addScaledVector(r, x).addScaledVector(u, y);
          return [q.x, q.y, q.z, -0.5 + i * 0.03];
        });
      })(),
      C0 = [
        [1.9, 3.9, -0.7],
        [1.8, 2.7, -0.7],
        [1.9, 2.2, -0.7],
      ];
    cards.forEach((c, i) => {
      const k = ss(cs * 1.5 - i * 0.22);
      c.visible = k > 0.01;
      c.position.set(
        ...CP[i].slice(0, 3).map((x, j) => L(C0[i][j], x, k) + (j == 1 ? Math.sin(tm * 1.1 + i * 2) * 0.05 : 0)),
      );
      c.rotation.set(Math.sin(tm * 0.8 + i) * 0.03, CP[i][3] + Math.sin(tm * 0.6 + i) * 0.05, (i - 1) * -0.03);
      c.scale.setScalar(L(0.22, 0.66, k) * (1 + 0.35 * Math.sin(k * Math.PI)));
      c.children[0].material.opacity = ss(k * 2);
    });

    {
      const near =
        p > 1.95 &&
        p < 2.05 &&
        k > 0.72 &&
        Math.hypot(cam.position.x - A.man.position.x, cam.position.z - A.man.position.z) < 1.55;
      for (const o of [A.man, shG, det.splash, det.drips]) o.visible = !near;
    }
    const spin = p > 1.9 && p < 2.05 && k < 0.31 && k > 0.015;
    const cR = Math.hypot(cam.position.x - CX, cam.position.z - CZ),
      dn2 = ss((cR - 3.9) / 2.6);
    BK.forEach((q, i) => {
      q.y0 ??= q.position.y;
      q.position.y = q.y0 - dn2 * 6.6 * q.scale.x;
      q.visible = spin && dn2 < 0.995;
      q.u.dim.value = q.b * (0.92 + 0.08 * Math.sin(tm * 2 + i * 2.1));
      q.children[0].material.envMapIntensity = 1.6;
    });
    hzB.forEach((m) => {
      m.visible = spin;
    });
    bars.forEach((m, j) => {
      const q = mn(mx((swp * 24.4 - j) / 2.2, 0), 1),
        g = q <= 0 ? 0 : 1 + Math.pow(2, -9 * q) * Math.sin((q * 8 - 0.75) * 2.09) * (q < 1 ? 1 : 0);
      const H = m.h * mx(g, 0) * L(1, 0.26, b1) * inn * out;
      m.visible = H > 0.012;
      m.material.uniforms.H.value = H * (1 + 0.03 * Math.sin(tm * 2 + j));
      m.material.uniforms.tm.value = tm + j * 1.7;
      m.material.uniforms.on.value = L(1, 0.6, b1);
    });
    burst.forEach((m, i) => {
      const x = swp * 24.4,
        j = Math.floor(x) - i,
        a = (x - j) / 5.5;
      m.visible = j >= 0 && j < 24 && a < 1 && swp < 0.9985 && inn * out > 0.5;
      if (m.visible) {
        m.material.uniforms.a.value = a;
        m.position.copy(at(th(j), RR, 0.036));
      }
    });
    hours.forEach((m) => {
      m.material.opacity = inn * out * (1 - b1 * 0.75);
      m.visible = m.material.opacity > 0.01;
      m.rotation.y = Math.atan2(cam.position.x - CX, cam.position.z - CZ);
    });
    rings.forEach((m) => {
      m.material.opacity = 0.55 * inn * out;
      m.visible = inn * out > 0.01;
    });
    tag1.position.copy(at(th(22), RR, 4.0));
    tag1.material.opacity = ss((k - 0.27) * 16) * (1 - ss((k - 0.35) * 16)) * out;
    tag1.visible = tag1.material.opacity > 0.01;
    tag2.position.copy(rib(0.52)).add(v(0, 0.95, 0));
    tag2.scale.set(2.5, 0.39, 1);
    tag2.material.opacity = ss((k - 0.5) * 16) * (1 - ss((k - 0.62) * 16)) * out;
    tag2.visible = tag2.material.opacity > 0.01;
    const rg1 = ss((k - 0.35) / 0.21);
    ribbon.visible = rg1 > 0.001 && out > 0.01;
    ribbon.material.uniforms.g.value = rg1 * 1.001;
    ribbon.material.uniforms.tm.value = tm;
    ribbon.material.uniforms.on.value = out * L(1, 0.0, ss((k - 0.635) * 13));
    spark.visible = ribbon.visible && rg1 < 0.995;
    spark.position.copy(rib(rg1));
    links.forEach((m, i) => {
      const g = ss((k - [0.765, 0.855, 0.945][i]) * [12, 14, 20][i]) * out;
      m.visible = g > 0.01;
      m.material.uniforms.g.value = g * 1.001;
      m.material.uniforms.tm.value = tm;
    });
    co.render();
  };
  // Rain, splashes and floor marks are left out of the floor's reflection: too fine to see there.
  cam.layers.enable(1);
  for (const o of [rain.falling, rain.landing, trail, det.splash, det.drips, shG, ...steps, ...burst])
    o.traverse((x) => x.layers.set(1));
  // Prepare the graphics programs in the background, for the same kind of picture the effects draw into.
  const prepare = async (pause, walkOver) => {
    for (const t of Object.values(T)) {
      r.initTexture(t);
      await pause();
    }
    r.setRenderTarget(co.renderTarget1);
    const done = r.compileAsync(S, cam);
    r.setRenderTarget(null);
    await done;
    // the glow and the final picture are drawn as flat sheets with their own programs
    const sheets = new THREE.Scene();
    const flat = [bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial, gp.material];
    for (const m of flat) sheets.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m));
    r.setRenderTarget(co.renderTarget1);
    const glow = r.compileAsync(sheets, cam);
    r.setRenderTarget(null);
    await glow;
    await pause();
    await r.compileAsync(sheets, cam);
    // first use of each material is slow too: take them one at a time
    const all = [], seen = new Set(), one = []; // prettier-ignore
    S.traverse((o) => {
      if (!o.material) return;
      all.push([o, o.visible, o.frustumCulled]);
      const kind = o.material.type + (o.material.fragmentShader ?? '') + !!o.isSkinnedMesh;
      if (!seen.has(kind)) one.push(o);
      seen.add(kind);
    });
    for (const [o] of all) o.visible = false;
    one.sort((a, b) => !!a.isSkinnedMesh - !!b.isSkinnedMesh);
    for (const o of one) {
      if (o.isSkinnedMesh) await walkOver; // the detective is the heaviest
      const parents = [];
      o.traverseAncestors((a) => a !== S && parents.push([a, a.visible]) && (a.visible = true));
      o.visible = true;
      o.frustumCulled = false;
      r.setRenderTarget(co.renderTarget1);
      r.render(S, cam);
      finish();
      r.setRenderTarget(null);
      o.visible = false;
      for (const [a, was] of parents) a.visible = was;
      await pause();
    }
    for (const [o, was, culled] of all) [o.visible, o.frustumCulled] = [was, culled];
  };
  // full: pixels of the finished picture per CSS pixel. sharp: the part of them the 3D is drawn with.
  // extra: samples per pixel for smooth edges; with none, the last step smooths them
  const resize = (w, h, full, sharp = 1, extra = 0) => {
    const ratio = full * sharp;
    vw = w;
    vh = h;
    r.setPixelRatio(full);
    r.setSize(w, h, false);
    co.renderTarget1.samples = co.renderTarget2.samples = extra;
    co.setPixelRatio(ratio);
    co.setSize(w, h);
    co.renderTarget1.dispose(); // the number of samples only changes with a new picture
    co.renderTarget2.dispose();
    gp.uniforms.soft.value = extra ? 0 : 1;
    bloom.setSize((w * ratio) / 2, (h * ratio) / 2); // the glow is soft: half the detail looks the same
    const q = 0.5;
    fl.getRenderTarget().setSize(Math.round(w * ratio * q), Math.round(h * ratio * q));
    det.splash.material.uniforms.px.value = h * ratio * 2.4;
    rain.light.px.value = h * ratio;
    gp.uniforms.dot1.value.set(1 / (w * ratio), 1 / (h * ratio));
    gp.uniforms.crisp.value = 0.16 + 0.3 * (1 - sharp);
  };
  // how long the graphics card worked on a picture: milliseconds, 0 = not known yet, null = the browser won't say
  const stopwatch = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  let query = null;
  let waiting = false;
  const timed = (...moment) => {
    if (!stopwatch || waiting) return void draw(...moment);
    query ??= gl.createQuery();
    gl.beginQuery(stopwatch.TIME_ELAPSED_EXT, query);
    draw(...moment);
    gl.endQuery(stopwatch.TIME_ELAPSED_EXT);
    return (waiting = true);
  };
  const took = () => {
    if (!stopwatch) return null;
    if (!waiting || !gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return 0;
    waiting = false;
    return gl.getParameter(stopwatch.GPU_DISJOINT_EXT) ? 0 : gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
  };
  return { draw, timed, took, resize, prepare, finish, dispose: () => r.dispose() };
}
