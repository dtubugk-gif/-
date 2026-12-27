/* Glassfall world: everything drawn in 3D.
   Glass is two layers. The first multiplies whatever is behind it by the light that survives the trip through the
   tower (so overlaps mix like stage gels, in any draw order). The second adds reflections and edge light.
   The table shades itself: each point looks towards the sun and is tinted by every tower in the way. */
(function (root) {
  'use strict';
  const T3 = root.THREE, E = root.Engine, Track = root.Track, { DX, DZ, PIECES } = E;
  const S = 0.43, MAXB = 20, TAU = Math.PI * 2, lin = v => Math.pow(v, 2.2);
  const rgb = h => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255].map(lin);
  const GELS = [0xffd000, 0xff7d14, 0xf23d94, 0x8443ff, 0x2a62ff, 0x12b4ea, 0x0fc4a0, 0x8ccf12, 0xd357e4, 0xc98420, 0x00a562];
  const CLEAR = 0xc4d0d6, GOALS = { '-2': 0xe32b22, '-3': 0x1746d6 };
  const colorOf = p => p.color >= 0 ? GELS[p.color] : p.color === -1 ? CLEAR : GOALS[p.color];

  const THEMES = [
    { floor: 0xffab73, sky: 0xfff1dc, sun: 0xfff0d6, dir: [-.62, .95, -.42], ink: '#2a1420' },
    { floor: 0x6fd3dc, sky: 0xf2fdff, sun: 0xffffff, dir: [-.45, 1.15, -.5], ink: '#0c2a33' },
    { floor: 0xffcf33, sky: 0xffffff, sun: 0xffffff, dir: [-.2, 1.3, -.42], ink: '#2b2106' },
    { floor: 0xff8873, sky: 0xffeedd, sun: 0xffecc8, dir: [.62, 1, -.46], ink: '#31100f' },
    { floor: 0xb287ee, sky: 0xffe3f0, sun: 0xffe2c4, dir: [.85, .95, -.25], ink: '#1f1038' },
    { floor: 0x2a2a6e, sky: 0x8d93ff, sun: 0xfff3da, dir: [-.4, 1.25, -.3], ink: '#ffffff', night: 1 }
  ];

  const U = { // shared by every material
    uSun: { value: new T3.Vector3() }, uSunC: { value: new T3.Vector3() }, uFloor: { value: new T3.Vector3() }, uSky: { value: new T3.Vector3() }, uNight: { value: 0 }, uTime: { value: 0 },
    uBall: { value: [new T3.Vector4(0, -9, 0, 0), new T3.Vector4(0, -9, 0, 0)] }
  };

  const COMMON = `
    precision highp float;
    uniform vec3 uSun,uSunC,uFloor,uSky; uniform float uNight,uTime;
    vec3 srgb(vec3 c){ return pow(clamp(c,0.,1.),vec3(1./2.2)); }
    vec3 env(vec3 d){
      vec3 c=mix(uFloor*.7,uSky,smoothstep(-.12,.35,d.y));
      vec3 u=normalize(cross(vec3(0.,1.,0.),uSun)),v=cross(uSun,u);
      float k=dot(d,uSun); vec2 q=vec2(dot(d,u),dot(d,v))/max(k,.001),a=abs(q);
      float w=step(0.,k)*smoothstep(.60,.55,a.x)*smoothstep(.78,.73,a.y)*smoothstep(.02,.045,a.x)*smoothstep(.02,.045,abs(a.y-.27));
      return c*(1.-.35*uNight)+uSunC*w*2.4;
    }`;

  const glassVert = `
    attribute vec2 cuv; attribute vec3 fl;
    varying vec3 vL,vN,vC,vW,vA,vB; varying vec2 vQ; varying vec3 vF;
    void main(){ vL=position; vA=normalize(modelMatrix[0].xyz); vB=normalize(modelMatrix[2].xyz); vN=normal; vQ=cuv; vF=fl; vC=(inverse(modelMatrix)*vec4(cameraPosition,1.)).xyz;
      vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const glassFrag = pass => COMMON + `
    uniform vec3 uSig,uCol; uniform float uLift,uGlow,uClear; varying vec3 vL,vN,vC,vW,vA,vB; varying vec2 vQ; varying vec3 vF;
    void main(){
      float H=vF.z; vec3 hb=vec3(${S},H*.5,${S}),p=vL-vec3(0.,H*.5,0.),rd=normalize(vL-vC),inv=1./(rd+vec3(1e-5));
      vec3 tt=-inv*p+abs(inv)*hb; float ch=min(tt.x,min(tt.y,tt.z));
      float hole=vF.x>.5?length(vQ-vec2(0.,abs(vN.y)>.5?0.:-.13)):9.;
      float inside=1.-smoothstep(.245,.255,hole),rim=smoothstep(.235,.25,hole)*(1.-smoothstep(.285,.3,hole));
      vec3 g=hb-abs(p),an=abs(vN); vec3 e3=g+an*9.; float e=min(e3.x,min(e3.y,e3.z));
      float seam=abs(vN.y)>.5?1.:smoothstep(0.,.012,abs(fract(vL.y+.5)-.5)+step(H-.02,vL.y)+step(vL.y,.02));
      vec3 pe=p+rd*ch,ge=hb-abs(pe); float lo=min(ge.x,min(ge.y,ge.z)),hi=max(ge.x,max(ge.y,ge.z)),mid=ge.x+ge.y+ge.z-lo-hi;
      float back=(1.-smoothstep(.006,.022,mid))*smoothstep(.08,.3,ch);
    ` + (pass === 'mul' ? `
      vec3 t=exp(-uSig*ch*mix(1.,.45,inside)*(1.+vF.y*.5));
      t*=1.-.22*back; t*=mix(vec3(.80),vec3(1.),seam); t=mix(t,t*t*.9+.02,rim*(1.-uClear)); t*=1.-uClear*(.10+.35*rim);
      t=mix(t,vec3(1.),uLift*.12);
      gl_FragColor=vec4(srgb(t),1.); }` : `
      vec3 n=normalize(vN+(1.-smoothstep(0.,.055,g))*(1.-an)*sign(p)*.9),wn=normalize(vA*n.x+vec3(0.,n.y,0.)+vB*n.z),fn=normalize(vA*vN.x+vec3(0.,vN.y,0.)+vB*vN.z),V=normalize(vW-cameraPosition),R=reflect(V,fn);
      float f=pow(1.-max(0.,dot(-V,wn)),4.);
      float edge=1.-smoothstep(.008,.026,e);
      // each part is display colour x coverage, because blending happens after gamma
      float light=.62+.38*max(0.,dot(wn,uSun)),fr=(.045+.5*f)*(1.-inside);
      vec3 tint=mix(uCol,vec3(1.),.10+.5*uClear)*light*(1.-.3*uNight);
      float haze=(.10+.34*vF.y-.02*uClear+.12*uLift)*(1.-inside),eg=edge*(.42-.1*uNight),rm=rim*(.38+.3*uClear);
      vec3 add=srgb(env(R))*fr+srgb(tint)*haze+srgb(mix(uCol,vec3(1.),.6))*eg+srgb(mix(uCol,vec3(1.),.35+.3*uClear))*rm;
      vec3 e2=env(R); float hot=smoothstep(1.4,2.6,e2.g)*(1.-inside); add+=hot*.30;
      float gl=uGlow*(.30+.35*edge+.4*rim); add+=srgb(mix(uCol,vec3(1.),.3))*gl;
      float a=clamp(fr+haze+eg+rm+gl*.8,0.,1.);
      gl_FragColor=vec4(add,a); }`);

  const solidVert = `attribute vec3 color; varying vec3 vN,vW,vK; void main(){ vK=color; vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const solidFrag = COMMON + `varying vec3 vN,vW,vK; uniform float uShine; void main(){ vec3 V=normalize(cameraPosition-vW),n=normalize(vN); if(!gl_FrontFacing) n=-n;
      float d=max(0.,dot(n,uSun)); vec3 amb=mix(uFloor,uSky,.5+.5*n.y); float f=pow(1.-max(0.,dot(n,V)),4.);
      vec3 c=vK*(amb*.55+uSunC*d*.62+.10)+env(reflect(-V,n))*(.03+.3*f)*uShine; gl_FragColor=vec4(srgb(c),1.); }`;

  const groundVert = `varying vec3 vW,vN; void main(){ vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; vN=mat3(modelMatrix)*normal; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const groundFrag = COMMON + `
    varying vec3 vW,vN; uniform vec4 uBox[${MAXB}],uSg[${MAXB}],uBall[2],uHover,uRip,uPad; uniform vec3 uBase,uRipC; uniform vec2 uGrid; uniform int uN; uniform float uBoard,uFlat;
    float slab(vec3 o,vec3 d,vec3 h){ vec3 i=1./(d+vec3(1e-5)),n=i*o,k=abs(i)*h,a=-n-k,b=-n+k; float t0=max(max(a.x,a.y),max(a.z,0.)),t1=min(b.x,min(b.y,b.z)); return max(0.,t1-t0); }
    void main(){
      vec3 P=vW,n=normalize(vN),li=vec3(1.),ca=vec3(0.); float ao=1.;
      for(int i=0;i<${MAXB};i++){ if(i>=uN) break; vec4 b=uBox[i],s=uSg[i]; float c=cos(s.w),q=sin(s.w); vec3 o=P-vec3(b.x,b.z+b.w*.5,b.y);
        o=vec3(c*o.x-q*o.z,o.y,q*o.x+c*o.z); vec3 d=vec3(c*uSun.x-q*uSun.z,uSun.y,q*uSun.x+c*uSun.z);
        float ch=slab(o,d,vec3(${S},b.w*.5,${S})); vec3 t=exp(-s.rgb*ch*1.15); li*=t; ca+=t*smoothstep(.55,1.05,ch)*.16;
        vec2 g=max(abs(o.xz)-${S},0.); ao*=1.-.42*exp(-length(g)*7.)*step(b.z-.05,P.y)*exp(-b.z*4.); }
      for(int i=0;i<2;i++){ vec3 o=uBall[i].xyz-P; float k=dot(o,uSun),r=length(o-uSun*k); if(k>0.) li*=1.-.75*smoothstep(.19+k*.02,.12-k*.01,r); ao*=1.-.5*exp(-max(0.,length(o)-.17)*14.); }
      vec2 sd=normalize(uSun.xz),pp=vec2(dot(P.xz,vec2(-sd.y,sd.x)),dot(P.xz,sd)+P.y*length(uSun.xz)/uSun.y);
      if(uBoard<.5&&uFlat<.5){ // the board blocks light from the floor around it
        vec3 o=P-vec3(0.,-.21,0.); float ch=slab(o,uSun,vec3(uPad.x,.2,uPad.y)); li*=1.-smoothstep(0.,.10,ch); vec2 g=max(abs(P.xz)-uPad.xy,0.); ao*=1.-.4*exp(-length(g)*3.5); }
      float win=1.;
      if(uFlat<.5){ if(uNight>.5){ win=smoothstep(7.2,2.6,length(P.xz)); }
        else { vec2 a=abs(pp); float so=.12+.035*length(P.xz); float fr=max(smoothstep(4.55-so,4.55+so,a.x)*(1.-smoothstep(4.80-so,4.80+so,a.x)),smoothstep(4.75-so,4.75+so,a.y)*(1.-smoothstep(5.0-so,5.0+so,a.y)));
          fr=max(fr,max(smoothstep(12.-so,12.+so,a.x),smoothstep(12.6-so,12.6+so,a.y))); win=1.-fr*.42; } }
      float nl=max(0.,dot(n,uSun)); vec3 base=uBase;
      if(uBoard>.5&&n.y>.5&&uFlat<.5){ vec2 g=P.xz+uGrid*.5,c=floor(g),f=fract(g)-.5; float in_=step(0.,g.x)*step(0.,g.y)*step(g.x,uGrid.x)*step(g.y,uGrid.y),r=length(f),aa=.008;
        vec2 bx=abs(f); float sq=max(bx.x,bx.y); base*=1.-in_*.12*smoothstep(.445-aa,.445+aa,sq); base*=1.-in_*.22*(1.-smoothstep(.045,.055,r));
        if(uHover.z>.5&&all(lessThan(abs(c-uHover.xy),vec2(.5)))){ vec3 hc=uHover.z>1.5?vec3(.8,.06,.05):vec3(.02,.03,.05); float ring=smoothstep(.40,.41,sq)*(1.-smoothstep(.445,.455,sq)); base=mix(base,hc,ring*.85+.10*(1.-smoothstep(.44,.45,sq))); } }
      vec3 amb=mix(uSky,vec3(1.),.4)*mix(.40,.16,uNight),col=base*(amb*ao+uSunC*(li*win*(.35+.65*ao)+ca*win)*nl*.70);
      if(n.y<.5) col=base*(amb*.95+uSunC*nl*.55)*(.8+.2*smoothstep(-.42,0.,P.y));
      float rd=abs(length(P.xz-uRip.xy)-uRip.z*5.5); col+=uRipC*base*uRip.w*(1.-smoothstep(0.,.55,rd))*step(.5,n.y);
      col*=1.-.10*smoothstep(6.,16.,length(P.xz))*(1.-uFlat);
      gl_FragColor=vec4(srgb(col),1.); }`;

  const ballVert = `varying vec3 vN,vW,vP; void main(){ vP=position; vN=mat3(modelMatrix)*normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }`;
  const ballFrag = COMMON + `varying vec3 vN,vW,vP; uniform int uKind; uniform float uFade;
    float sw(vec3 p,float k){ return sin(p.x*k+3.*sin(p.y*k*.7+1.)+2.*sin(p.z*k*.9)); }
    void main(){ vec3 n=normalize(vN),V=normalize(cameraPosition-vW),R=reflect(-V,n),p=normalize(vP); float f=pow(1.-max(0.,dot(n,V)),4.),d=max(0.,dot(n,uSun)); vec3 e=env(R),c;
      vec3 amb=mix(uFloor,uSky,.5+.5*n.y);
      if(uKind==0){ float b=smoothstep(.10,.06,abs(p.y)); c=mix(e,vec3(dot(e,vec3(.33))),.55)*vec3(.92,.96,1.)*(1.-.55*b)*mix(.22,1.05,smoothstep(-.75,.35,n.y))*(.72+.5*f)+.015; }
      else if(uKind==1){ float b=smoothstep(.10,.06,abs(p.y)); c=e*vec3(1.,.62,.18)*(1.-.5*b)*(.6+.4*smoothstep(-.6,.5,n.y)); }
      else if(uKind==2){ float b=smoothstep(.2,.7,sw(p,2.6)); c=mix(vec3(.02,.10,.75),vec3(.95),b)*(amb*.5+uSunC*d*.7+.08)+e*(.05+.6*f); }
      else if(uKind==3){ float b=abs(sin(p.x*4.+p.y*3.+sin(p.z*5.))); c=mix(vec3(.95,.10,.05),vec3(1.,.72,.05),b)*(amb*.55+uSunC*d*.6+.1)+e*(.05+.6*f); }
      else if(uKind==4){ float b=smoothstep(-.2,.6,sw(p,3.4)); c=mix(vec3(.02,.33,.16),vec3(.35,.80,.45),b)*(amb*.55+uSunC*d*.6+.05)+e*(.04+.45*f); }
      else if(uKind==5){ vec3 q=.5+.5*cos(6.283*(vec3(0.,.33,.67)+dot(n,V)*.9+p.y*.25)); c=mix(vec3(.95),q,.55)*(amb*.55+uSunC*d*.55+.1)+e*(.08+.5*f); }
      else if(uKind==6){ float s=step(.965,fract(sin(dot(floor(p*13.),vec3(12.98,78.2,37.7)))*43758.5)); c=vec3(.012,.012,.06)+s*vec3(.9,.95,1.)+vec3(.10,.03,.25)*smoothstep(.1,1.,sw(p,2.))+e*(.05+.7*f); }
      else { vec2 k=floor(vec2(atan(p.z,p.x)*1.9099,p.y*3.+3.)); float b=mod(k.x+k.y,2.); c=mix(vec3(.03),vec3(.95),b)*(amb*.55+uSunC*d*.6+.06)+e*(.05+.5*f); }
      gl_FragColor=vec4(srgb(c),uFade); }`;

  /* ---------- Geometry ---------- */
  function shellGeo(P) {
    const pos = [], nor = [], cuv = [], fl = [], idx = [];
    const quad = (o, u, v, n, open, solid) => { // o centre, u/v half axes
      const b = pos.length / 3;
      for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(o[0] + u[0] * a + v[0] * c, o[1] + u[1] * a + v[1] * c, o[2] + u[2] * a + v[2] * c); nor.push(...n);
        cuv.push(a * Math.hypot(...u), c * Math.hypot(...v)); fl.push(open ? 1 : 0, solid ? 1 : 0, P.h);
      }
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    };
    P.cells.forEach((c, y) => {
      const op = E.openings(c[0], +c[1]), solid = c[0] === 'X';
      for (let d = 0; d < 4; d++) quad([DX[d] * S, y + .5, DZ[d] * S], [DZ[d] * S, 0, -DX[d] * S], [0, .5, 0], [DX[d], 0, DZ[d]], op.sides[d], solid);
      if (y === P.h - 1) quad([0, y + 1, 0], [S, 0, 0], [0, 0, -S], [0, 1, 0], op.T, solid);
    });
    const g = new T3.BufferGeometry(), at = (n, a, k) => g.setAttribute(n, new T3.Float32BufferAttribute(a, k));
    at('position', pos, 3); at('normal', nor, 3); at('cuv', cuv, 2); at('fl', fl, 3); g.setIndex(idx); return g;
  }

  class Mesher { // collects simple shapes into one mesh
    constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
    add(geo, m, col) {
      const g = geo.clone(); if (m) g.applyMatrix4(m); const b = this.p.length / 3, P = g.attributes.position, N = g.attributes.normal;
      for (let k = 0; k < P.count; k++) { this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(N.getX(k), N.getY(k), N.getZ(k)); this.c.push(...col); }
      if (g.index) for (let k = 0; k < g.index.count; k++) this.i.push(b + g.index.getX(k)); else for (let k = 0; k < P.count; k++) this.i.push(b + k);
      return this;
    }
    // half pipe that follows a marble path; side(t) gives the outward (support) direction
    trough(pts, side, col, r) {
      const b = this.p.length / 3, K = 10, R = r || .2;
      pts.forEach((q, i) => {
        const a = pts[Math.max(0, i - 1)], c = pts[Math.min(pts.length - 1, i + 1)], t = new T3.Vector3(c[0] - a[0], c[1] - a[1], c[2] - a[2]).normalize();
        const N = side(t), B = new T3.Vector3().crossVectors(t, N);
        for (let k = 0; k <= K; k++) { const f = (k / K - .5) * Math.PI * .98, nx = N.clone().multiplyScalar(Math.cos(f)).addScaledVector(B, Math.sin(f));
          this.p.push(q[0] + nx.x * R, q[1] + nx.y * R, q[2] + nx.z * R); this.n.push(-nx.x, -nx.y, -nx.z); this.c.push(...col); }
      });
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < K; k++) { const q = b + i * (K + 1) + k; this.i.push(q, q + 1, q + K + 1, q + 1, q + K + 2, q + K + 1); }
      return this;
    }
    build() {
      const g = new T3.BufferGeometry(); g.setAttribute('position', new T3.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new T3.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new T3.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g;
    }
  }
  const M = (x, y, z, rx, ry, rz) => new T3.Matrix4().compose(new T3.Vector3(x, y, z), new T3.Quaternion().setFromEuler(new T3.Euler(rx || 0, ry || 0, rz || 0)), new T3.Vector3(1, 1, 1));
  const down = () => new T3.Vector3(0, -1, 0);
  const WHITE = [.93, .93, .95];

  function insideGeo(P, ringColor) {
    const m = new Mesher(), ring = new T3.TorusGeometry(.225, .022, 8, 28);
    const lift = (pts, y) => pts.map(q => [q[0], q[1] + y, q[2]]), cut = (pts, a, b) => pts.slice(Math.floor(a * (pts.length - 1)), Math.ceil(b * (pts.length - 1)) + 1);
    const line = (d0, a, b, y) => { const o = []; for (let i = 0; i <= 6; i++) { const k = a + (b - a) * i / 6; o.push([DX[d0] * k, y + Track.PORT, DZ[d0] * k]); } return o; };
    P.cells.forEach((c, y) => {
      const t = c[0], o = +c[1];
      if (t === 'C') { const B = new T3.Vector3(-DZ[o], 0, DX[o]); m.trough(lift(Track.cellCurve('T', o), y), q => new T3.Vector3().crossVectors(q, B).normalize(), WHITE); }
      if (t === 'T' || t === 'F' || t === 'Y') m.trough(line(o, -.5, .5, y), down, WHITE);
      if (t === 'L') m.trough(lift(Track.cellCurve(o, (o + 1) % 4), y), down, WHITE);
      if (t === 'D' || t === 'E') m.trough(line(o, .5, .16, y), down, WHITE);
      if (t === 'I' || t === 'E') { m.add(ring, M(0, y + .72, 0, Math.PI / 2), WHITE); if (t === 'I') m.add(ring, M(0, y + .28, 0, Math.PI / 2), WHITE); }
      if (t === 'D' || t === 'E') m.add(ring, M(0, y + .10, 0, Math.PI / 2), WHITE);
      if (t === 'H') {
        for (let k = 0; k < 4; k++) m.add(new T3.TorusGeometry(.16, .02, 6, 22), M(0, y + .05 + k * .05, 0, Math.PI / 2 + .12), [.35, .36, .40]);
        m.add(new T3.CylinderGeometry(.27, .27, .05, 32), M(0, y + .25, 0), WHITE);
        const arrow = new T3.ConeGeometry(.12, .2, 4).applyMatrix4(new T3.Matrix4().makeScale(1, 1, .3)); // points along +y
        m.add(arrow, new T3.Matrix4().multiplyMatrices(M(DX[o] * .34, y + 1.02, DZ[o] * .34, 0, -o * Math.PI / 2, 0), M(0, 0, 0, Math.PI / 2, 0, -Math.PI / 2)), [.02, .02, .05]);
      }
      if (t === 'X' && y === 0 && P.color >= 0) m.add(new T3.BoxGeometry(.5, .04, .5), M(0, y + .06, 0), WHITE);
      if (t === 'G') {
        const col = rgb(GOALS[P.color]), pr = [[0, .04], [.20, .045], [.28, .09], [.335, .20], [.40, .235], [.43, .20], [.43, .0]].map(q => new T3.Vector2(...q));
        const lathe = new T3.LatheGeometry(pr, 44); lathe.scale(1, 1, 1); m.add(lathe, null, col);
        m.add(new T3.RingGeometry(.09, .15, 36), M(0, .052, 0, -Math.PI / 2), [.95, .95, .95]);
      }
    });
    if (ringColor) m.add(new T3.TorusGeometry(.28, .035, 10, 36), M(0, P.h + .01, 0, Math.PI / 2), ringColor);
    return m.build();
  }

  /* ---------- World ---------- */
  const W = root.World = { THEMES, GELS, colorOf };
  let ren, scene, cam, canvas, floor, board, theme = THEMES[0], level = null, towers = [], marbles = [], ghosts, spot, chips, dust, goalPins = [], quiet = false;
  const groundU = {
    uBox: { value: Array.from({ length: MAXB }, () => new T3.Vector4()) }, uSg: { value: Array.from({ length: MAXB }, () => new T3.Vector4()) }, uN: { value: 0 },
    uHover: { value: new T3.Vector4() }, uRip: { value: new T3.Vector4(0, 0, 0, 0) }, uRipC: { value: new T3.Vector3() }, uGrid: { value: new T3.Vector2(4, 4) }, uPad: { value: new T3.Vector4(2.3, 2.3, 0, 0) }
  };
  const view = { az: .62, el: .86, dist: 14, taz: .62, tel: .86, zoom: 1, tzoom: 1, look: new T3.Vector3(), tlook: new T3.Vector3(), inset: [0, 0, 0, 0], drift: 0 };
  const cache = {};
  const geoFor = (id, ring) => { const k = id + (ring || ''); return cache[k] || (cache[k] = { shell: PIECES[id].goal ? null : shellGeo(PIECES[id]), inside: insideGeo(PIECES[id], ring ? rgb(ring) : null) }); };

  function groundMat(own) { return new T3.ShaderMaterial({ vertexShader: groundVert, fragmentShader: groundFrag, uniforms: Object.assign({}, U, groundU, own) }); }
  let solidMat;
  function glassMats(color) {
    const c = rgb(color), u = Object.assign({}, U, { uSig: { value: new T3.Vector3(...c.map(v => -Math.log(Math.max(.035, Math.min(.97, v))) * 1.0)) }, uCol: { value: new T3.Vector3(...c) }, uLift: { value: 0 }, uGlow: { value: 0 }, uClear: { value: color === CLEAR ? 1 : 0 } });
    const common = { vertexShader: glassVert, uniforms: u, transparent: true, depthWrite: false, blending: T3.CustomBlending, blendEquation: T3.AddEquation };
    return { u, mul: new T3.ShaderMaterial(Object.assign({ fragmentShader: glassFrag('mul'), blendSrc: T3.ZeroFactor, blendDst: T3.SrcColorFactor }, common)),
      add: new T3.ShaderMaterial(Object.assign({ fragmentShader: glassFrag('add'), blendSrc: T3.OneFactor, blendDst: T3.OneMinusSrcAlphaFactor }, common)) };
  }

  class Tower {
    constructor(id, ring, parent) {
      this.id = id; this.P = PIECES[id]; this.g = new T3.Group(); const geo = geoFor(id, ring);
      this.inside = new T3.Mesh(geo.inside, solidMat); this.g.add(this.inside);
      if (geo.shell) {
        this.m = glassMats(colorOf(this.P));
        const a = new T3.Mesh(geo.shell, this.m.mul), b = new T3.Mesh(geo.shell, this.m.add); a.renderOrder = 1; b.renderOrder = 2; this.g.add(a, b);
      }
      this.flaps = {};
      this.P.cells.forEach((c, y) => { if (c[0] === 'Y') { // the tilting paddle inside a switch
        const f = new T3.Group(), plate = new T3.Mesh(new Mesher().add(new T3.BoxGeometry(.05, .5, .34), M(0, .25, 0), [.05, .05, .09]).add(new T3.CylinderGeometry(.045, .045, .5, 16), M(0, 0, 0, Math.PI / 2), [.05, .05, .09]).build(), solidMat);
        plate.rotation.y = 0; f.position.y = y + .3; f.rotation.y = -(+c[1]) * Math.PI / 2; const tilt = new T3.Group(); tilt.add(plate); f.add(tilt); this.g.add(f); this.flaps[y] = { tilt, a: 1, to: 1 };
        tilt.rotation.z = .62; } });
      this.pos = new T3.Vector3(); this.to = new T3.Vector3(); this.vel = new T3.Vector3(); this.ang = 0; this.tang = 0; this.av = 0; this.sc = 1; this.tsc = 1; this.lift = 0; this.tlift = 0; this.glow = 0; this.sig = colorOf(this.P);
      (parent || scene).add(this.g);
    }
    tick(dt) {
      const k = 320, d = 27, n = Math.max(1, Math.ceil(dt / .008)), h = dt / n;
      for (let i = 0; i < n; i++) {
        for (const a of ['x', 'y', 'z']) { this.vel[a] += ((this.to[a] - this.pos[a]) * k - this.vel[a] * d) * h; this.pos[a] += this.vel[a] * h; }
        this.av += ((this.tang - this.ang) * 380 - this.av * 25) * h; this.ang += this.av * h;
      }
      if (quiet) { this.pos.copy(this.to); this.ang = this.tang; }
      this.sc += (this.tsc - this.sc) * Math.min(1, dt * 16); this.lift += (this.tlift - this.lift) * Math.min(1, dt * 14); this.glow *= Math.exp(-dt * 3.2);
      this.g.position.copy(this.pos); this.g.rotation.y = -this.ang; this.g.scale.setScalar(Math.max(.001, this.sc));
      if (this.m) { this.m.u.uLift.value = this.lift; this.m.u.uGlow.value = this.glow; }
      for (const y in this.flaps) { const f = this.flaps[y]; f.a += (f.to - f.a) * Math.min(1, dt * 18); f.tilt.rotation.z = f.a * .62; }
    }
    snap() { this.pos.copy(this.to); this.vel.set(0, 0, 0); this.ang = this.tang; this.av = 0; }
    free() { this.g.parent && this.g.parent.remove(this.g); if (this.m) { this.m.mul.dispose(); this.m.add.dispose(); } }
  }

  class Ball {
    constructor(kind, color) {
      this.mat = new T3.ShaderMaterial({ vertexShader: ballVert, fragmentShader: ballFrag, uniforms: Object.assign({}, U, { uKind: { value: kind }, uFade: { value: 1 } }) });
      this.mesh = new T3.Mesh(ballGeo, this.mat); this.mesh.scale.setScalar(Track.R); this.kind = kind; this.color = color; this.p = new T3.Vector3(); this.home = new T3.Vector3(); this.v = null; this.show = 1; scene.add(this.mesh);
    }
    move(x, y, z) {
      const dx = x - this.p.x, dz = z - this.p.z, d = Math.hypot(dx, dz);
      if (d > 1e-5 && d < 1) this.mesh.quaternion.premultiply(new T3.Quaternion().setFromAxisAngle(new T3.Vector3(dz / d, 0, -dx / d), d / Track.R));
      this.p.set(x, y, z); this.mesh.position.copy(this.p);
    }
    free() { scene.remove(this.mesh); this.mat.dispose(); }
  }
  let ballGeo;

  W.init = (cv, opts) => {
    canvas = cv; quiet = !!(opts && opts.quiet);
    ren = new T3.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    ren.outputColorSpace = T3.LinearSRGBColorSpace; ren.autoClear = false;
    scene = new T3.Scene(); cam = new T3.PerspectiveCamera(24, 1, .5, 90);
    ballGeo = new T3.SphereGeometry(1, 40, 28);
    solidMat = new T3.ShaderMaterial({ vertexShader: solidVert, fragmentShader: solidFrag, uniforms: Object.assign({}, U, { uShine: { value: 1 } }), side: T3.DoubleSide });
    floor = new T3.Mesh(new T3.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), groundMat({ uBase: { value: new T3.Vector3(1, 1, 1) }, uBoard: { value: 0 }, uFlat: { value: 0 } })); floor.position.y = -.42; scene.add(floor);
    board = new T3.Mesh(new T3.BufferGeometry(), groundMat({ uBase: { value: new T3.Vector3(.93, .93, .94) }, uBoard: { value: 1 }, uFlat: { value: 0 } })); scene.add(board);
    // dotted line of the last run
    ghosts = new T3.InstancedMesh(new T3.SphereGeometry(.034, 10, 8), new T3.MeshBasicMaterial({ color: 0x14121c, transparent: true, opacity: .62, depthTest: false }), 260); ghosts.renderOrder = 6; ghosts.count = 0; ghosts.frustumCulled = false; scene.add(ghosts);
    spot = new T3.Mesh(new T3.TorusGeometry(.26, .035, 10, 40).rotateX(Math.PI / 2), new T3.MeshBasicMaterial({ color: new T3.Color(.76, .10, .06), transparent: true, depthTest: false })); spot.renderOrder = 7; spot.visible = false; scene.add(spot);
    // glass chips thrown on a win
    chips = new T3.InstancedMesh(new T3.PlaneGeometry(.11, .11), new T3.MeshBasicMaterial({ side: T3.DoubleSide, transparent: true, opacity: .9 }), 90); chips.count = 0; chips.frustumCulled = false; chips.renderOrder = 4; chips.list = []; scene.add(chips);
    const dp = new Float32Array(46 * 3), R = E.rng(9); for (let i = 0; i < dp.length; i += 3) { dp[i] = (R() - .5) * 11; dp[i + 1] = R() * 6.5; dp[i + 2] = (R() - .5) * 11; }
    dust = new T3.Points(new T3.BufferGeometry().setAttribute('position', new T3.BufferAttribute(dp, 3)), new T3.PointsMaterial({ color: 0xffffff, size: .035, transparent: true, opacity: .55, depthWrite: false })); dust.renderOrder = 5; scene.add(dust);
    initThumbs(); W.setTheme(0);
    return ren;
  };

  W.setTheme = i => {
    theme = THEMES[i % THEMES.length]; const v = (u, h) => u.value.set(...rgb(h));
    U.uSun.value.set(...theme.dir).normalize(); v(U.uSunC, theme.sun); v(U.uFloor, theme.floor); v(U.uSky, theme.sky); U.uNight.value = theme.night ? 1 : 0;
    U.uSunC.value.multiplyScalar(theme.night ? 1.15 : 1.18);
    v(floor.material.uniforms.uBase, theme.floor); ren.setClearColor(theme.floor, 1); dust.material.opacity = theme.night ? .35 : .55; return theme;
  };

  const roundBoard = (w, d) => {
    const r = .28, a = w / 2 + .26, b = d / 2 + .26, s = new T3.Shape();
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b); s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b);
    const g = new T3.ExtrudeGeometry(s, { depth: .36, bevelEnabled: true, bevelSize: .03, bevelThickness: .03, bevelSegments: 3, curveSegments: 8 }); g.rotateX(-Math.PI / 2); g.translate(0, -.39, 0); return g;
  };

  // L: a level. skins: marble kinds per marble.
  W.setLevel = (L, skins) => {
    level = L; towers.forEach(t => t.free()); towers = []; marbles.forEach(m => m.free()); marbles = []; goalPins = [];
    board.geometry.dispose(); board.geometry = roundBoard(L.w, L.d); groundU.uGrid.value.set(L.w, L.d); groundU.uPad.value.set(L.w / 2 + .28, L.d / 2 + .28, 0, 0);
    W.trail(null); chips.list = []; groundU.uRip.value.w = 0; playing = null; W.fixed(); W.resetMarbles(skins);
  };
  // (re)draws the fixed towers
  W.fixed = () => {
    towers.filter(t => t.fixed).forEach(t => t.free()); towers = towers.filter(t => !t.fixed);
    level.fixed.forEach((f, i) => { const mi = level.marbles.indexOf(i), t = new Tower(f.p, level.color && mi >= 0 ? (level.marbles.length > 1 && level.marbles[0] === level.marbles[1] ? null : [GOALS[-2], GOALS[-3]][mi]) : null);
      t.fixed = true; t.fi = i; t.to.set(f.x - (level.w - 1) / 2, 0, f.z - (level.d - 1) / 2); t.tang = f.r * Math.PI / 2; let y = 0; for (let k = 0; k < i; k++) if (level.fixed[k].x === f.x && level.fixed[k].z === f.z) y += PIECES[level.fixed[k].p].h; t.to.y = y; t.snap(); towers.push(t); });
  };
  W.resetMarbles = skins => {
    if (skins) { marbles.forEach(m => m.free()); marbles = level.marbles.map((_, i) => new Ball(skins[i], i)); }
    const n = {}; marbles.forEach((m, i) => { const f = level.fixed[level.marbles[i]], q = n[level.marbles[i]] = (n[level.marbles[i]] || 0) + 1;
      m.v = null; m.show = 1; m.mat.uniforms.uFade.value = 1; m.home.set(f.x - (level.w - 1) / 2, PIECES[f.p].h + .10 + (q - 1) * .42, f.z - (level.d - 1) / 2); m.p.copy(m.home); m.mesh.position.copy(m.home); m.mesh.visible = true; m.mesh.scale.setScalar(Track.R); });
    towers.forEach(t => { for (const y in t.flaps) t.flaps[y].to = 1; });
  };

  /* Matches the 3D towers to the placed list. Each placement has a stable key. */
  W.sync = placed => {
    const keep = new Set(placed.map(q => q.key));
    towers = towers.filter(t => { if (t.fixed || t.carried || keep.has(t.key)) return true; t.free(); return false; });
    placed.forEach((q, i) => {
      let t = towers.find(a => a.key === q.key); const isNew = !t;
      if (!t) { t = new Tower(q.p); t.key = q.key; towers.push(t); }
      t.pi = i; if (t.carried) return;
      t.to.set(q.x - (level.w - 1) / 2, E.baseOf(level, placed, i), q.z - (level.d - 1) / 2);
      const want = q.r * Math.PI / 2; let d = want - t.tang; d -= Math.round(d / TAU) * TAU; if (d < -Math.PI + .01) d += TAU; t.tang += d; t.tlift = 0;
      if (isNew) { t.pos.copy(t.to); t.pos.y += .8; t.ang = t.tang; t.sc = .6; }
    });
  };
  W.carry = (key, p, r, pos, hot) => { // a tower held by the player
    let t = towers.find(a => a.key === key);
    if (!t) { t = new Tower(p); t.key = key; t.tang = t.ang = r * Math.PI / 2; t.pos.copy(pos); t.sc = .5; towers.push(t); }
    t.carried = true; t.to.copy(pos); t.tlift = hot ? 0 : 1;
  };
  W.hideFixed = i => { towers = towers.filter(t => { if (t.fixed && t.fi === i) { t.free(); return false; } return true; }); marbles.forEach((m, k) => { if (level.marbles[k] === i) m.mesh.visible = false; }); };
  W.drop = key => { const t = towers.find(a => a.key === key); if (t) t.carried = false; };
  W.remove = key => { const t = towers.find(a => a.key === key); if (t) { t.free(); towers = towers.filter(a => a !== t); } };
  W.hover = (x, z, state) => groundU.uHover.value.set(x, z, state || 0, 0);
  W.glowAt = (key, v) => { const t = towers.find(a => a.key === key); if (t) t.glow = v; };

  /* ---------- Pointer ---------- */
  const ray = new T3.Raycaster(), v2 = new T3.Vector2();
  const aim = (px, py) => { const b = canvas.getBoundingClientRect(); v2.set((px - b.left) / b.width * 2 - 1, 1 - (py - b.top) / b.height * 2); cam.updateMatrixWorld(); ray.setFromCamera(v2, cam); return ray.ray; };
  W.pick = (px, py, all) => {
    const r = aim(px, py), box = new T3.Box3(), hit = new T3.Vector3(); let best = null, bd = 1e9; // fixed glass never blocks a tower the player can move
    for (const t of towers) { if (t.carried) continue; box.min.set(t.to.x - .47, t.to.y, t.to.z - .47); box.max.set(t.to.x + .47, t.to.y + (t.P.goal ? .3 : t.P.h), t.to.z + .47); if (r.intersectBox(box, hit)) { const d = hit.distanceTo(r.origin) + (t.fixed && !all ? 1000 : 0); if (d < bd) { bd = d; best = t; } } }
    const c = W.cellAt(px, py, 0);
    return best ? { gx: c.x, gz: c.z, tower: true, fixed: !!best.fixed, fi: best.fi, key: best.key, x: Math.round(best.to.x + (level.w - 1) / 2), z: Math.round(best.to.z + (level.d - 1) / 2) } : c;
  };
  W.cellAt = (px, py, y) => { const r = aim(px, py), k = ((y || 0) - r.origin.y) / r.direction.y, x = r.origin.x + r.direction.x * k, z = r.origin.z + r.direction.z * k; return { wx: x, wz: z, x: Math.floor(x + level.w / 2), z: Math.floor(z + level.d / 2) }; };
  W.toScreen = (x, y, z) => { const v = new T3.Vector3(x, y, z).project(cam), b = canvas.getBoundingClientRect(); return [b.left + (v.x + 1) / 2 * b.width, b.top + (1 - v.y) / 2 * b.height]; };
  W.cellScreen = (x, z, y) => W.toScreen(x - (level.w - 1) / 2, y || 0, z - (level.d - 1) / 2);
  W.orbit = (dx, dy) => { view.taz -= dx * .008; view.tel = Math.max(.22, Math.min(1.42, view.tel + dy * .006)); };
  W.turn = q => { view.taz += q * Math.PI / 2; };
  W.zoom = f => { view.tzoom = Math.max(.6, Math.min(1.9, view.tzoom * f)); };
  W.home = () => { view.taz = Math.round((view.taz - .62) / TAU) * TAU + .62; view.tel = .86; view.tzoom = 1; };
  W.inset = (t, r, b, l) => { view.inset = [t, r, b, l]; };
  W.azimuth = () => view.az; W.drift = v => { view.drift = v; }; W.view = view;

  /* ---------- Running a marble ---------- */
  let playing = null;
  W.play = (tracks, on) => { // on(type, data)
    W.resetMarbles(); W.trail(null); playing = { tracks, on, i: 0, t: -.12, mark: 0, cur: {}, rate: 1, tail: 0 };
  };
  W.stop = () => { playing = null; W.resetMarbles(); };
  W.playing = () => !!playing;
  function tickPlay(dt) {
    const P = playing, tr = P.tracks[P.i], m = marbles[P.i];
    if (P.tail > 0) { P.tail -= dt; if (P.tail <= 0) { if (P.i + 1 < P.tracks.length) { P.i++; P.t = -.05; P.mark = 0; P.cur = {}; } else { playing = null; P.on('done', tr); } } return; }
    const left = tr.total - P.t, slow = !quiet && tr.end === 'goal' && P.i === P.tracks.length - 1 && left < 1.5 && left > .75; P.rate += ((slow ? .38 : 1) - P.rate) * Math.min(1, dt * 12);
    P.t += dt * P.rate; const q = Track.at(tr, Math.max(0, P.t), P.cur); m.move(...q);
    while (P.mark < tr.marks.length && tr.marks[P.mark].t <= P.t) {
      const s = tr.marks[P.mark++].s, tw = s.cell && towers.find(t => s.cell.ref[0] === 'f' ? t.fixed && t.fi === +s.cell.ref.slice(1) : !t.fixed && t.pi === +s.cell.ref.slice(1));
      if (tw) { tw.glow = 1; if (tw.flaps[s.cell.i]) { const f = tw.flaps[s.cell.i]; setTimeout(() => { f.to = -f.to; }, 170); } }
      P.on('mark', s, tw && tw.sig);
    }
    P.on('speed', m, P.t);
    if (P.t >= tr.total) {
      if (tr.end !== 'goal') { m.v = new T3.Vector3(...tr.vel); if (tr.end === 'blocked') { const s = tr.marks[tr.marks.length - 1].s; if (s.face === 'T') m.v.set(.9 * Math.sin(P.i * 5 + 1), 2.6, .9); else if (typeof s.face === 'number') m.v.set(DX[s.face] * 1.6, 1.2, DZ[s.face] * 1.6); } m.life = 1.5; }
      P.on('land', tr, P.i); P.tail = tr.end === 'goal' ? (P.i + 1 < P.tracks.length ? .15 : .35) : .55;
    }
  }
  // Loose marble after a miss: bounces off towers, the board and the floor.
  function tickLoose(m, dt) {
    const n = 4, h = dt / n, r = Track.R;
    for (let i = 0; i < n; i++) {
      m.v.y -= Track.G * h; let x = m.p.x + m.v.x * h, y = m.p.y + m.v.y * h, z = m.p.z + m.v.z * h;
      const on = Math.abs(x) < level.w / 2 + .28 && Math.abs(z) < level.d / 2 + .28, g = (on ? 0 : -.42) + r;
      if (y < g) { if (y < g - .25) { x = m.p.x; z = m.p.z; m.v.x *= -.4; m.v.z *= -.4; } else { y = g; if (Math.abs(m.v.y) > .8) W.onBounce && W.onBounce(Math.abs(m.v.y)); m.v.y = Math.abs(m.v.y) > .8 ? -m.v.y * .42 : 0; m.v.x *= .985; m.v.z *= .985; } }
      for (const t of towers) { const px = x - t.to.x, pz = z - t.to.z, top = t.to.y + (t.P.goal ? .22 : t.P.h); if (Math.abs(px) < S + r && Math.abs(pz) < S + r && y < top + r && y > t.to.y - r) {
        const ax = S + r - Math.abs(px), az = S + r - Math.abs(pz), ay = top + r - y;
        if (ay < ax && ay < az) { y = top + r; m.v.y = Math.abs(m.v.y) * .45; m.v.x += px * .6; m.v.z += pz * .6; } else if (m.trap !== t) { if (ax < az) { x += Math.sign(px || 1) * ax; m.v.x *= -.5; } else { z += Math.sign(pz || 1) * az; m.v.z *= -.5; } } } }
      m.move(x, y, z);
    }
    m.life -= dt; if (m.life < .35) { m.mesh.scale.setScalar(Track.R * Math.max(.001, m.life / .35)); if (m.life <= 0) { m.v = null; m.mesh.visible = false; } }
  }

  W.trail = (track, miss) => {
    ghosts.count = 0; spot.visible = false; if (!track) return;
    const m = new T3.Matrix4(); let acc = 0, n = 0; const p = track.pts;
    for (let i = 1; i < p.length && n < 260; i++) { const ds = Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1], p[i][2] - p[i - 1][2]); acc += ds; if (acc > .16) { acc = 0; ghosts.setMatrixAt(n++, m.makeTranslation(...p[i])); } }
    ghosts.count = n; ghosts.instanceMatrix.needsUpdate = true; if (miss) { spot.visible = true; spot.position.set(...p[p.length - 1]); spot.position.y = Math.max(.03, spot.position.y - .1); }
  };

  W.celebrate = mi => {
    const g = level.fixed.find(f => f.p === (mi ? 'goalB' : 'goalA')) || level.fixed.find(f => PIECES[f.p].goal); if (!g) return;
    const x = g.x - (level.w - 1) / 2, z = g.z - (level.d - 1) / 2; groundU.uRip.value.set(x, z, 0, 1); groundU.uRipC.value.set(...rgb(mi ? 0x3f7bff : 0xff5a3c)).multiplyScalar(.9);
    if (quiet) return; const c = new T3.Color();
    for (let i = 0; i < 44; i++) { const a = Math.random() * TAU, s = .5 + Math.random() * 1.9; chips.list.push({ p: [x, .3, z], v: [Math.cos(a) * s, 3.4 + Math.random() * 3.6, Math.sin(a) * s], r: [Math.random() * 6, Math.random() * 6, 0], w: [(Math.random() - .5) * 12, (Math.random() - .5) * 12], l: 1.5 + Math.random() * 1.1, c: GELS[i % 9] }); }
    if (chips.list.length > 90) chips.list.splice(0, chips.list.length - 90);
    chips.list.forEach((q, i) => chips.setColorAt(i, c.setRGB(...rgb(q.c).map(srgb1))));
    chips.instanceColor.needsUpdate = true;
  };
  const srgb1 = v => Math.pow(v, 1 / 2.2);
  function tickChips(dt) {
    const m = new T3.Matrix4(), q = new T3.Quaternion(), e = new T3.Euler(), s = new T3.Vector3(), o = new T3.Vector3();
    chips.list.forEach((c, i) => { c.l -= dt; c.v[1] -= 8 * dt; for (let k = 0; k < 3; k++) { c.v[k] *= 1 - dt * 1.1; c.p[k] += c.v[k] * dt; } if (c.p[1] < .02) { c.p[1] = .02; c.v = [0, 0, 0]; c.w = [0, 0]; c.r[0] = Math.PI / 2; } c.r[0] += c.w[0] * dt; c.r[1] += c.w[1] * dt; s.setScalar(Math.max(.001, Math.min(1, c.l * 2))); m.compose(o.set(...c.p), q.setFromEuler(e.set(...c.r)), s); chips.setMatrixAt(i, m); });
    if (chips.list.length && chips.list.every(c => c.l < 0)) chips.list = [];
    chips.count = chips.list.length; chips.instanceMatrix.needsUpdate = true;
  }

  /* ---------- Frame ---------- */
  let cw = 0, chh = 0, dpr = 0, slowN = 0, cap = 2;
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(root.devicePixelRatio || 1, cap);
    if (w !== cw || h !== chh || d !== dpr) { cw = w; chh = h; dpr = d; ren.setPixelRatio(d); ren.setSize(w, h, false); thumbsDirty = true; }
  }
  function placeCam(dt) {
    const k = quiet ? 1 : Math.min(1, dt * 7), P = playing;
    if (view.drift) view.taz += view.drift * dt;
    view.az += (view.taz - view.az) * k; view.el += (view.tel - view.el) * k;
    let tall = 1; for (const t of towers) if (t.fixed || !t.carried) tall = Math.max(tall, t.to.y + t.P.h);
    const [it, ir, ib, il] = view.inset, w = Math.max(120, cw - il - ir), h = Math.max(120, chh - it - ib), asp = w / h;
    // fit a cylinder around the board and towers into the clear part of the screen
    const rad = Math.hypot(level.w, level.d) / 2 + .25, H = Math.max(2.2, tall), se = Math.sin(view.el), ce = Math.cos(view.el), needH = rad * .97 * se + H * ce * .5 + .12, tan = Math.tan(cam.fov * Math.PI / 360), full = chh / h;
    const dist = Math.max(needH / tan * full, rad * 1.03 / (tan * asp) * full) + rad * .5;
    let zoom = view.tzoom; view.tlook.set(0, H * .42, 0);
    if (view.drift) zoom *= .9; else if (P && !quiet && P.tail <= 0) { const m = marbles[P.i].p; view.tlook.lerp(m, .28); const wide = asp > 1; zoom *= P.rate < .8 ? (wide ? 1.28 : 1.14) : wide ? 1.07 : 1; }
    view.zoom += (zoom - view.zoom) * Math.min(1, dt * 3.5); view.look.lerp(view.tlook, quiet ? 1 : Math.min(1, dt * 4.5)); view.dist += (dist - view.dist) * (view.ready ? Math.min(1, dt * 6) : 1); view.ready = true;
    const D = view.dist / view.zoom; cam.position.set(view.look.x + Math.sin(view.az) * ce * D, view.look.y + se * D, view.look.z + Math.cos(view.az) * ce * D); cam.lookAt(view.look);
    cam.aspect = cw / chh; cam.setViewOffset(cw, chh, (ir - il) / 2, (ib - it) / 2, cw, chh);
  }
  function fillBoxes(list, u) {
    let n = 0; for (const t of list) { if (n >= MAXB) break; const c = t.P.goal ? [2.2, 2.2, 2.2] : (t.sigv || (t.sigv = rgb(t.sig).map(v => -Math.log(Math.max(.03, Math.min(.96, v))) + (t.sig === CLEAR ? .22 : .05))));
      u.uBox.value[n].set(t.pos.x, t.pos.z, t.pos.y, (t.P.goal ? .22 : t.P.h) * Math.max(.05, t.sc)); u.uSg.value[n].set(c[0], c[1], c[2], -t.ang); n++; } u.uN.value = n;
  }
  W.frame = dt => {
    resize(); if (!level || !cw) return; dt = Math.min(dt, .05); U.uTime.value += dt;
    if (playing) tickPlay(dt); marbles.forEach(m => { if (m.v) tickLoose(m, dt); });
    if (!playing) marbles.forEach((m, i) => { if (!m.v && m.mesh.visible && m.p.distanceTo(m.home) < .4 && !quiet) { m.mesh.position.y = m.home.y + Math.max(0, Math.sin(U.uTime.value * 2.2 + i)) * .05; } });
    towers.forEach(t => t.tick(dt)); fillBoxes(towers, groundU);
    marbles.forEach((m, i) => { if (i < 2) U.uBall.value[i].set(m.mesh.position.x, m.mesh.visible ? m.mesh.position.y : -9, m.mesh.position.z, 0); });
    const r = groundU.uRip.value; if (r.w > 0) { r.z += dt * .85; r.w = Math.max(0, 1 - r.z); }
    if (chips.list.length || chips.count) tickChips(dt);
    if (spot.visible) spot.scale.setScalar(1 + .12 * Math.sin(U.uTime.value * 5));
    dust.rotation.y += dt * .012; dust.position.y = Math.sin(U.uTime.value * .2) * .3;
    placeCam(dt); if (thumbsDirty) drawThumbs();
    ren.setScissorTest(false); ren.setViewport(0, 0, cw, chh); ren.clear(); ren.render(scene, cam);
  };
  // Drops the resolution a notch when frames stay slow.
  W.measure = ms => { slowN = ms > 26 ? slowN + 1 : Math.max(0, slowN - 2); if (slowN > 50 && cap > 1) { cap = Math.max(1, cap - .35); slowN = 0; } };

  /* ---------- Tray pictures ----------
     Drawn with the same materials, turned to match the camera, then copied to small 2D canvases. */
  let tScene, tCam, tGround, tU, thumbs = [], thumbsDirty = false;
  function initThumbs() {
    tScene = new T3.Scene(); tCam = new T3.PerspectiveCamera(20, 1, 1, 60);
    tU = { uBox: { value: Array.from({ length: MAXB }, () => new T3.Vector4()) }, uSg: { value: Array.from({ length: MAXB }, () => new T3.Vector4()) }, uN: { value: 0 }, uBall: { value: [new T3.Vector4(0, -9, 0, 0), new T3.Vector4(0, -9, 0, 0)] } };
    tGround = new T3.Mesh(new T3.PlaneGeometry(60, 60).rotateX(-Math.PI / 2), groundMat(Object.assign(tU, { uBase: { value: new T3.Vector3(1, 1, 1) }, uBoard: { value: 1 }, uFlat: { value: 1 } }))); tScene.add(tGround);
  }
  // list: [{ canvas, p, r }]
  W.thumbs = list => { thumbs = list; thumbsDirty = true; };
  W.redrawThumbs = () => { thumbsDirty = true; };
  function drawThumbs() {
    thumbsDirty = false; const keepN = U.uNight.value, keepS = U.uSunC.value.clone(), keepK = U.uSky.value.clone(); U.uNight.value = 0; U.uSunC.value.set(1.2, 1.2, 1.2); U.uSky.value.set(1, 1, 1);
    for (const q of thumbs) {
      const c = q.canvas, w = c.width, h = c.height; if (!w || !h) continue;
      if (q.ball !== undefined) { ballPic(q, c, w, h); continue; }
      const t = new Tower(q.p, null, tScene); t.tang = t.ang = (q.r || 0) * Math.PI / 2; t.tick(0);
      fillBoxes([t], tU); const H = t.P.goal ? .6 : t.P.h, D = Math.max(H + .85, 2.1) * 2.95; tCam.aspect = w / h; tCam.position.set(Math.sin(view.az) * D * .78, H * .47 + D * .62, Math.cos(view.az) * D * .78); tCam.lookAt(0, H * .47, 0); tCam.updateProjectionMatrix();
      ren.setViewport(0, 0, w / dpr, h / dpr); ren.setScissor(0, 0, w / dpr, h / dpr); ren.setScissorTest(true); ren.setClearColor(0xffffff, 1); ren.clear(); ren.render(tScene, tCam);
      const g = c.getContext('2d'); g.drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h); t.free();
    }
    ren.setScissorTest(false); ren.setClearColor(theme.floor, 1); U.uNight.value = keepN; U.uSunC.value.copy(keepS); U.uSky.value.copy(keepK);
  }
  function ballPic(q, c, w, h) {
    const m = new T3.Mesh(ballGeo, new T3.ShaderMaterial({ vertexShader: ballVert, fragmentShader: ballFrag, uniforms: Object.assign({}, U, { uKind: { value: q.ball }, uFade: { value: 1 } }) })); m.rotation.set(.5, .7, .3); m.position.y = 1; tScene.add(m); tU.uN.value = 0;
    const f = U.uFloor.value.clone(); U.uFloor.value.set(.55, .55, .6); tU.uBall.value[0].set(0, -9, 0, 0);
    tCam.aspect = w / h; tCam.position.set(2.2, 4.2, 5.4); tCam.lookAt(0, .95, 0); tCam.updateProjectionMatrix();
    ren.setViewport(0, 0, w / dpr, h / dpr); ren.setScissor(0, 0, w / dpr, h / dpr); ren.setScissorTest(true); ren.setClearColor(0xffffff, 1); ren.clear(); ren.render(tScene, tCam);
    c.getContext('2d').drawImage(canvas, 0, canvas.height - h, w, h, 0, 0, w, h); tScene.remove(m); m.material.dispose(); U.uFloor.value.copy(f);
  }
  W.debug = () => ({ towers, marbles, cam, ren, level });
})(self);
