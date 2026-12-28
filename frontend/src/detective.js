// The detective: skeleton, walking and torch poses, wet cloth, rain splashes.
// The shape itself is public/detective.bin, made by tools/bake-detective.mjs.
import * as THREE from 'three';
import { MeshoptDecoder } from 'meshoptimizer/decoder';

export const loadDetective = async (url) => {
  const res = await fetch(url);
  if (!res.ok) throw new Error('The detective could not be loaded.');
  const file = new Uint8Array(await res.arrayBuffer());
  await MeshoptDecoder.ready;
  const headLen = new DataView(file.buffer).getUint32(0, true),
    head = JSON.parse(new TextDecoder().decode(file.subarray(4, 4 + headLen)));
  let at = 4 + headLen;
  return head.map((h) => {
    const n = h.verts,
      b = new Uint8Array(n * 24),
      ix = new Uint8Array(h.indices * 4);
    MeshoptDecoder.decodeVertexBuffer(b, n, 24, file.subarray(at, (at += h.vb)));
    MeshoptDecoder.decodeIndexBuffer(ix, h.indices, 4, file.subarray(at, (at += h.ib)));
    const dv = new DataView(b.buffer),
      pos = new Float32Array(n * 3),
      nor = new Float32Array(n * 3),
      col = new Float32Array(n * 3),
      rg = new Float32Array(n),
      si = new Uint16Array(n * 4),
      sw = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const o = i * 24;
      for (let a = 0; a < 3; a++) {
        pos[i * 3 + a] = h.lo[a] + (dv.getUint16(o + a * 2, true) / 65535) * h.size;
        nor[i * 3 + a] = dv.getInt8(o + 8 + a) / 127;
        col[i * 3 + a] = (b[o + 12 + a] / 255) ** 2;
      }
      rg[i] = b[o + 11] / 255;
      for (let a = 0; a < 4; a++) {
        si[i * 4 + a] = b[o + 16 + a];
        sw[i * 4 + a] = b[o + 20 + a] / 255;
      }
    }
    const g = new THREE.BufferGeometry(),
      A = (k, x, s) => g.setAttribute(k, new THREE.BufferAttribute(x, s));
    A('position', pos, 3);
    A('normal', nor, 3);
    A('color', col, 3);
    A('rg', rg, 1);
    A('skinIndex', si, 4);
    A('skinWeight', sw, 4);
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(ix.buffer), 1));
    return g;
  });
};

export const makeDetective = (parts) => {
  const v = (...a) => new THREE.Vector3(...a),
    R2 = Math.PI / 180;
  const D0 = [0.5, -0.866025, 0],
    S = [0.186, 1.418, 0.006],
    E = [S[0] + 0.5 * 0.285, S[1] - 0.866 * 0.285, 0.006],
    W = [E[0] + 0.5 * 0.255, E[1] - 0.866 * 0.255, 0.006];
  const jp = [
      [0, 0.95, 0],
      [0, 1.08, 0],
      [0, 1.26, 0],
      [0, 1.5, 0.015],
      [0, 1.575, 0.012],
      S,
      E,
      W,
      [-S[0], S[1], S[2]],
      [-E[0], E[1], E[2]],
      [-W[0], W[1], W[2]],
      [0.094, 0.93, 0],
      [0.1, 0.5, -0.004],
      [0.1, 0.09, 0.012],
      [-0.094, 0.93, 0],
      [-0.1, 0.5, -0.004],
      [-0.1, 0.09, 0.012],
    ],
    par = [-1, 0, 1, 2, 3, 2, 5, 6, 2, 8, 9, 0, 11, 12, 0, 14, 15];
  const B = jp.map((p, i) => {
    const b = new THREE.Bone(),
      q = par[i] < 0 ? [0, 0, 0] : jp[par[i]];
    b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    return b;
  });
  B.forEach((b, i) => par[i] >= 0 && B[par[i]].add(b));
  const G = new THREE.Group();
  G.add(B[0]);
  G.updateMatrixWorld(true);
  const sk = new THREE.Skeleton(B);
  const nz = `float dh(vec3 p){return fract(sin(dot(p,vec3(127.1,311.7,74.7)))*43758.5453);}float dn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(dh(i),dh(i+vec3(1,0,0)),f.x),mix(dh(i+vec3(0,1,0)),dh(i+vec3(1,1,0)),f.x),f.y),mix(mix(dh(i+vec3(0,0,1)),dh(i+vec3(1,0,1)),f.x),mix(dh(i+vec3(0,1,1)),dh(i+vec3(1,1,1)),f.x),f.y),f.z);}`;
  const sway = { value: new THREE.Vector2() },
    gait = { value: new THREE.Vector3() },
    wet = { value: 1 };
  const mat = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color: '#c9d6dc',
    roughness: 1,
    sheen: 0.35,
    sheenRoughness: 0.55,
    sheenColor: '#7d8f92',
    envMapIntensity: 1.3,
    clearcoat: 0,
  });
  mat.onBeforeCompile = (q) => {
    q.uniforms.sway = sway;
    q.uniforms.gait = gait;
    q.uniforms.wet = wet;
    q.vertexShader =
      'attribute float rg;varying float vR;varying vec3 oP;varying vec3 wN;uniform vec2 sway;uniform vec3 gait;\n' +
      q.vertexShader
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\noP=position;vR=rg;{float k=clamp((1.0-position.y)/.6,0.,1.)*step(.8,rg)*step(rg,.87)*step(position.y,1.);float an=atan(position.x,position.z),bk=smoothstep(-.12,.16,position.z);vec2 rd=normalize(position.xz+1e-4);float wv=sin(gait.x*12.566-k*2.6+an*1.5)*.6+sin(gait.x*6.283-k*2.0+an)*.7;transformed.xz+=rd*wv*k*k*.030*gait.y;transformed.z+=k*k*(.035+.085*bk)*gait.y;transformed.x+=sin(gait.x*6.283-.9)*k*k*.028*gait.y;transformed.y+=k*k*bk*.018*gait.y;transformed.x+=sway.x*k*k*.05*sin(position.z*8.+1.);transformed.z+=(sway.y+sway.x*.4*sin(position.x*11.))*k*k*.09;}',
        )
        .replace(
          '#include <defaultnormal_vertex>',
          '#include <defaultnormal_vertex>\nwN=inverseTransformDirection(transformedNormal,viewMatrix);',
        );
    q.fragmentShader =
      'varying float vR;varying vec3 oP;varying vec3 wN;uniform float wet;' +
      nz +
      '\n' +
      q.fragmentShader
        .replace(
          '#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nfloat wt=wet*smoothstep(.15,.85,wN.y)*.75+wet*.5*smoothstep(.52,.75,dn(vec3(oP.x*38.,oP.y*7.,oP.z*38.)));wt=clamp(wt,0.,1.);roughnessFactor=mix(vR,vR>.8?.52:.26,wt*.8);diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11)))*vec3(1.12,1.,.84)*1.55,.68);diffuseColor.rgb*=1.-.42*wt;{float ck=step(.8,vR)*step(vR,.875),fd=smoothstep(5.5,1.8,length(vViewPosition));vec3 an=abs(normalize(wN));float hz2=an.x>an.z?oP.z:oP.x;float tw=sin((hz2+oP.y)*1500.)*.5+sin((hz2-oP.y)*620.+dn(oP*60.)*3.)*.35+(dn(oP*vec3(700.,240.,700.))-.5)*1.5;diffuseColor.rgb*=1.+ck*(fd*.15*tw+.34*(dn(oP*vec3(9.,5.,9.))-.5)+.16*(dn(oP*38.)-.5));}',
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
{float cl=step(.8,vR);vec3 b=oP*vec3(520.,520.,520.);float tw=sin((b.x+b.z+b.y)*.9)*.5;vec3 c=oP*vec3(430.,330.,430.);float hr=step(.762,vR)*step(vR,.778);if(hr>.5){vec3 q=vec3(oP.x*620.,oP.y*46.,oP.z*620.);vec2 h=vec2(.5,0.);float u=dn(q);normal=normalize(normal-vec3(dn(q+h.xyy)-u,(dn(q+h.yxy)-u)*.2,dn(q+h.yyx)-u)*.85);}vec2 e=vec2(.4,0.);float o=dn(c);vec3 g=vec3(dn(c+e.xyy)-o,dn(c+e.yxy)-o,dn(c+e.yyx)-o);normal=normalize(normal-g*(.10+.12*cl)*(1.-hr)-cl*.05*tw*vec3(1.,1.,0.));}`,
        );
  };
  const mk = (m) =>
    parts.map((g) => {
      const s = new THREE.SkinnedMesh(g, m);
      s.frustumCulled = false;
      return s;
    });
  mk(mat).forEach((s) => {
    G.add(s);
    s.bind(sk, new THREE.Matrix4());
  });
  const shadow = (m) =>
    mk(m).map((s) => {
      s.bindMode = 'detached';
      s.bind(sk, new THREE.Matrix4());
      return s;
    });
  // torch in the right hand
  const tA = v(...D0)
      .multiplyScalar(0.86)
      .addScaledVector(v(0, 0, -1), 0.51)
      .normalize(),
    torch = new THREE.Group();
  torch.position.set(D0[0] * 0.082 - 0.866 * 0.03, D0[1] * 0.082 - 0.5 * 0.03, 0);
  torch.quaternion.setFromUnitVectors(v(0, 0, 1), tA);
  const mt = new THREE.MeshStandardMaterial({ color: '#24282a', metalness: 0.85, roughness: 0.32, envMapIntensity: 4 }),
    cy = (a, b, l, z, m = mt) => {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(a, b, l, 32).rotateX(Math.PI / 2), m);
      c.position.z = z;
      torch.add(c);
    };
  cy(0.0145, 0.0145, 0.17, 0.02);
  cy(0.0165, 0.0165, 0.012, -0.066);
  cy(0.0165, 0.0165, 0.01, 0.07);
  cy(0.026, 0.0155, 0.045, 0.125);
  cy(0.027, 0.027, 0.022, 0.157);
  const lens = new THREE.Mesh(
    new THREE.CircleGeometry(0.0225, 32),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 7.2, 5.8) }),
  );
  lens.position.z = 0.1685;
  torch.add(lens);
  B[7].add(torch);
  const Q = () => new THREE.Quaternion(),
    basis = (d, h) => {
      const x = d.clone().normalize(),
        z = h.clone().addScaledVector(x, -h.dot(x)).normalize(),
        y = z.clone().cross(x);
      return new THREE.Matrix4().makeBasis(x, y, z);
    },
    turn = (d0, h0, d, h) => Q().setFromRotationMatrix(basis(d, h).multiply(basis(d0, h0).transpose()));
  const bump = (c, m, w) => {
      let d = Math.abs(c - m);
      d = Math.min(d, 1 - d);
      return Math.exp((-d * d) / (w * w));
    },
    key = (c, K) => {
      let i = 0;
      while (i < K.length - 2 && c > K[i + 1][0]) i++;
      let t = (c - K[i][0]) / (K[i + 1][0] - K[i][0]);
      t = t * t * (3 - 2 * t);
      return K[i][1] + (K[i + 1][1] - K[i][1]) * t;
    };
  const ik = (sh, hp, pole) => {
    const n = hp.clone().sub(sh),
      l = Math.min(n.length(), 0.535);
    n.normalize();
    const a = 0.285,
      b = 0.255,
      x = (a * a - b * b + l * l) / (2 * l),
      hh = Math.sqrt(Math.max(0, a * a - x * x));
    pole.addScaledVector(n, -pole.dot(n)).normalize();
    const e = n.clone().multiplyScalar(x).addScaledVector(pole, hh),
      du = e.clone().normalize(),
      df = n.clone().multiplyScalar(l).sub(e).normalize();
    return [du, df, du.clone().cross(df).normalize()];
  };
  const FT = [
    [0, 16],
    [0.09, 0],
    [0.36, 0],
    [0.58, -42],
    [0.72, -38],
    [0.88, 8],
    [1, 16],
  ];

  const pose = ({ ph = 0, walk = 0, step = 0, sp = 0, aim = null, aw = 0, tm = 0, look = null }) => {
    const TAU = Math.PI * 2,
      c = (x) => ((x % 1) + 1) % 1,
      br = Math.sin(tm * 1.5);
    B.forEach((b) => b.quaternion.identity());
    const s1 = Math.sin(ph * TAU),
      c1 = Math.cos(ph * TAU);
    const lag = Math.cos((ph - 0.05) * TAU),
      dip = Math.sin((ph * 2 + 0.12) * TAU);
    B[0].rotation.set(-0.02 * walk, 0.11 * c1 * walk, 0.05 * s1 * walk + (1 - walk) * 0.03);
    B[1].rotation.set(-0.055 * walk + 0.008 * br, -0.09 * lag * walk, -0.045 * s1 * walk - (1 - walk) * 0.022);
    B[2].rotation.set(
      -0.045 * walk - 0.02 + 0.014 * dip * walk + 0.012 * br + 0.03 * aw,
      -0.13 * lag * walk - 0.16 * aw,
      -0.03 * s1 * walk - 0.02 * aw - (1 - walk) * 0.012,
    );
    const leg = (o, q, sg) => {
      const u = c(q),
        hip = (7 + 20 * Math.cos(u * TAU)) * walk,
        kn = (4 + 13 * bump(u, 0.13, 0.08) + 56 * bump(u, 0.71, 0.12)) * walk,
        z = c(sp + (sg > 0 ? 0 : 0.5)),
        lf = step * Math.max(0, Math.sin(z * TAU)),
        h2 = hip + lf * 20 + (1 - walk) * (sg > 0 ? 3 : -3),
        k2 = kn + lf * 38 + (1 - walk) * 3,
        ft = key(u, FT) * walk - lf * 16;
      B[o].rotation.set(h2 * R2, sg * -0.1 * (1 - walk) - sg * 0.05, sg * 0.035 * (1 - walk));
      B[o + 1].rotation.set(-k2 * R2, 0, 0);
      B[o + 2].rotation.set((ft - h2 + k2) * R2, 0, -sg * 0.035 * (1 - walk));
      return u;
    };
    leg(11, ph, 1);
    leg(14, ph + 0.5, -1);
    B[0].position.set(-0.026 * s1 * walk + (1 - walk) * 0.014, 0.95, 0);
    G.updateMatrix();
    B[0].updateMatrix();
    // stand on the lowest foot
    const loc = (i, p) => {
      const r = v(...p);
      for (let b = i; b >= 0; b = par[b]) {
        r.applyQuaternion(B[b].quaternion).add(B[b].position);
      }
      return r;
    };
    let lo = 9;
    for (const o of [13, 16])
      for (const p of [
        [0, -0.09, 0.075],
        [0, -0.09, -0.1],
        [0, -0.085, -0.19],
      ])
        lo = Math.min(lo, loc(o, p).y + (p[2] < -0.15 ? 0.012 : 0));
    B[0].position.y -= lo;
    // arms
    const cq = Q();
    for (const i of [0, 1, 2]) cq.multiply(B[i].quaternion);
    const ci = cq.clone().invert();
    const nat = (sg, sw, fl) => {
      const du = v(sg * Math.sin(0.17), -Math.cos(0.17) * Math.cos(sw), -Math.cos(0.17) * Math.sin(sw)).normalize(),
        h = du
          .clone()
          .cross(v(-sg * 0.25, 0, -1))
          .normalize(),
        df = du.clone().applyAxisAngle(h, fl);
      return [du, h, df];
    };
    const d0 = (sg) => v(sg * D0[0], D0[1], 0),
      h0 = (sg) =>
        d0(sg)
          .cross(v(0, 0, -1))
          .normalize();
    const set = (o, sg, qu, qf, qh) => {
      B[o].quaternion.copy(ci).multiply(qu);
      B[o + 1].quaternion.copy(qu).invert().multiply(qf);
      B[o + 2].quaternion.copy(qf).invert().multiply(qh);
    };
    const arm = (o, sg, sw, fl) => {
      const [du, h, df] = nat(sg, sw, fl),
        qu = turn(d0(sg), h0(sg), du, h),
        qf = turn(d0(sg), h0(sg), df, h);
      return [qu, qf, qf.clone()].map((q) => cq.clone().multiply(q));
    };
    const L = arm(
      8,
      -1,
      0.3 * c1 * walk + 0.04 - 0.1 * aw,
      0.24 + 0.1 * walk + 0.14 * Math.max(0, c1) * walk + 0.25 * aw,
    );
    {
      const sh = loc(2, [-S[0], S[1] - 1.26, S[2]]),
        pk = v(-0.2, 0.965 - 0.95, -0.045)
          .applyQuaternion(B[0].quaternion)
          .add(B[0].position);
      pk.y += 0.006 * br;
      const [du, df, h] = ik(sh, pk, v(-0.22, 0, 1).applyQuaternion(B[0].quaternion)),
        hd = v(0.22, -0.95, -0.22).applyQuaternion(B[0].quaternion).normalize(),
        qh = Q().setFromUnitVectors(df, hd);
      const T0 = turn(d0(-1), h0(-1), du, h),
        T1 = turn(d0(-1), h0(-1), df, h);
      set(8, -1, T0, T1, qh.multiply(T1));
    }
    let Rr = arm(
      5,
      1,
      -0.27 * lag * walk + 0.03,
      0.2 + 0.1 * walk + 0.2 * Math.max(0, -Math.cos((ph - 0.1) * TAU)) * walk,
    );
    if (aim && aw > 0.001) {
      const sh = loc(2, [S[0], S[1] - 1.26, S[2]]),
        dir = aim.clone().sub(sh).normalize(),
        side = v(1, 0, 0).applyQuaternion(cq),
        hp = sh
          .clone()
          .addScaledVector(dir, 0.468)
          .add(v(0, -0.045, 0)),
        dv = hp.clone().sub(sh),
        l = Math.min(dv.length(), 0.535),
        n = dv.normalize(),
        a = 0.285,
        b = 0.255 + 0.0,
        x = (a * a - b * b + l * l) / (2 * l),
        hh = Math.sqrt(Math.max(0, a * a - x * x)),
        pole = v(0, -1, 0).addScaledVector(side, 0.45);
      pole.addScaledVector(n, -pole.dot(n)).normalize();
      const el = n.clone().multiplyScalar(x).addScaledVector(pole, hh),
        du = el.clone().normalize(),
        df = n.clone().multiplyScalar(l).sub(el).normalize(),
        h = du.clone().cross(df).normalize(),
        qu = turn(d0(1), h0(1), du, h),
        qf = turn(d0(1), h0(1), df, h);
      // hand turns so the torch points exactly at the target
      const cur = tA.clone().applyQuaternion(qf),
        dd = aim
          .clone()
          .sub(sh.clone().add(hp.clone().sub(sh)))
          .normalize(),
        qh = Q().setFromUnitVectors(cur, dd).multiply(qf);
      Rr = Rr.map((q, i) => q.slerp([qu, qf, qh][i], aw));
    }
    set(5, 1, ...Rr);
    // head follows the light
    const nk = Q();
    nk.copy(cq).multiply(B[3].quaternion);
    let hy = 0,
      hx = -0.13 * walk - 0.05 * (1 - walk);
    if (look) {
      const d = look
        .clone()
        .sub(v(0, 1.62, 0))
        .applyQuaternion(ci)
        .normalize();
      hy = Math.max(-0.9, Math.min(0.9, Math.atan2(-d.x, -d.z)));
      hx = Math.max(-0.45, Math.min(0.5, Math.asin(d.y))) * 0.75;
    }
    B[3].rotation.set(hx * 0.4, hy * 0.4, 0, 'YXZ');
    gait.value.set(ph, walk, 0);
    B[4].rotation.set(
      hx * 0.6 + 0.012 * Math.sin(tm * 0.9) - 0.01 * dip * walk,
      hy * 0.6 + 0.02 * Math.sin(tm * 0.6),
      0.02 * s1 * walk,
      'YXZ',
    );
    lens.visible = aw > 0.05;
  };
  const R = (i, k) => {
    const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
    return x - Math.floor(x);
  };
  let ms = null,
    sp = [],
    dr = [];
  const N = 520,
    D = 16,
    sg = new THREE.BufferGeometry(),
    sP = new Float32Array(N * 3),
    sA = new Float32Array(N),
    dg = new THREE.BufferGeometry(),
    dP = new Float32Array(D * 6);
  sg.setAttribute('position', new THREE.BufferAttribute(sP, 3));
  sg.setAttribute('a', new THREE.BufferAttribute(sA, 1));
  dg.setAttribute('position', new THREE.BufferAttribute(dP, 3));
  const splash = new THREE.Points(
      sg,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { px: { value: 1 } },
        vertexShader:
          'attribute float a;varying float A;uniform float px;void main(){A=a;vec4 p=viewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(px*.0034/-p.z,1.1,3.2);A*=clamp(5./-p.z,.15,1.);}',
        fragmentShader:
          'varying float A;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(vec3(.7,.76,.84)*A*smoothstep(.5,.1,d),1.);}',
      }),
    ),
    drips = new THREE.LineSegments(
      dg,
      new THREE.LineBasicMaterial({
        color: '#a3b0c2',
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
  splash.frustumCulled = drips.frustumCulled = false;
  const wetInit = () => {
    ms = G.children.filter((o) => o.isSkinnedMesh);
    const pick = (m, f, n, s) => {
      const p = m.geometry.attributes.position,
        q = m.geometry.attributes.normal,
        o = [];
      for (let t = 0; o.length < n && t < 4e5; t++) {
        const i = Math.floor(R(t, s) * p.count);
        if (f(p.getX(i), p.getY(i), p.getZ(i), q.getY(i))) o.push([m, i]);
      }
      return o;
    };
    sp = [
      ...pick(ms[0], (x, y, z, n) => n > 0.45 && y > 1.2 && Math.abs(x) < 0.34, 330, 1),
      ...pick(ms[2], (x, y, z, n) => n > 0.6 && y > 1.72, 190, 2),
    ];
    dr = pick(ms[2], (x, y, z, n) => y > 1.68 && y < 1.745 && Math.hypot(x, z * 0.85) > 0.137 && n < 0, D, 3);
  };
  const rainOn = (tm, k) => {
    if (!ms) wetInit();
    const p = v();
    sp.forEach(([m, i], j) => {
      const r = tm * (2.6 + R(j, 4)) + R(j, 5) * 9,
        c = Math.floor(r),
        t = r - c,
        a = R(j, c) * 6.283,
        d = 0.015 + 0.045 * R(j, c + 7);
      p.fromBufferAttribute(m.geometry.attributes.position, i);
      m.applyBoneTransform(i, p);
      m.localToWorld(p);
      sP[j * 3] = p.x + Math.cos(a) * d * t;
      sP[j * 3 + 1] = p.y + 0.004 + (0.075 + 0.07 * R(j, c + 3)) * t - 0.15 * t * t;
      sP[j * 3 + 2] = p.z + Math.sin(a) * d * t;
      sA[j] = (1 - t) * (1 - t) * k * 0.5 * (R(j, c + 11) > 0.25 ? 1 : 0);
    });
    dr.forEach(([m, i], j) => {
      const r = tm * (0.7 + 0.5 * R(j, 6)) + R(j, 8) * 5,
        t = r - Math.floor(r),
        f = Math.max(0, t - 0.45) * 1.3,
        y = 4.9 * f * f;
      p.fromBufferAttribute(m.geometry.attributes.position, i);
      m.applyBoneTransform(i, p);
      m.localToWorld(p);
      const l = 0.008 + f * 0.09;
      dP.set([p.x, Math.max(p.y - y, 0.01), p.z, p.x, Math.max(p.y - y - l, 0.0), p.z], j * 6);
    });
    sg.attributes.position.needsUpdate = sg.attributes.a.needsUpdate = dg.attributes.position.needsUpdate = true;
  };
  return { splash, drips, rainOn, group: G, pose, shadow, sway, wet, torch, bones: B, mat };
};
