// The 3D world: one BERT drawn as five slabs of 256 units, its 20 components,
// the tokens going in, the verdict coming out, and a wall of 20 fingerprints.
// Everything is generated from code; values come from data/story.json.
import * as THREE from "three";
THREE.ColorManagement.enabled = false;

export const PAL = {
  bg: 0x0f2a44, low: "#2a5680", high: "#f2f7fc", red: "#ff5a4e", amber: "#ffb547",
  ink: "#e8f1fa", plate: "#183b5e", slab: "#163757", unitInk: "#071422", comp: "#1d4670", dim: "#173a5c", tok: "#1d4670",
  neg: "#6f9cc4", stat: "#7fb0dc", sae: "#e8f1fa", causal: "#ffb547",
};

export const NL = 5, NU = 256, G = 0.2, SP = 3.6, X0 = -(NL - 1) * SP / 2;
export const slabX = (L) => X0 + L * SP;
export const unitPos = (L, k) => [slabX(L), (7.5 - Math.floor(k / 16)) * G, ((k % 16) - 7.5) * G];
export const TOK_X = X0 - 2.8, OUT_X = X0 + (NL - 1) * SP + 2.4;
export const compPos = (L, k) => [slabX(L) + SP / 2, 2.35, (k - 2) * 0.62];
export const WALL = { x: 0, y: 0.4, z: 45 };
export const platePos = (i) => [WALL.x + ((i % 5) - 2) * 3.5, WALL.y + (1.5 - Math.floor(i / 5)) * 3.7, WALL.z];
const PW = 3.0, PH = 2.5;
export const barX = (f) => { const fam = f < 30 ? 0 : f < 54 ? 1 : 2; return -1.42 + f * 0.042 + fam * 0.07; };

const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function makeMaterials(renderer) {
  const LIGHT = new THREE.Vector3(-0.55, 0.78, 0.42).normalize();
  const fill = new THREE.ShaderMaterial({
    uniforms: { uLight: { value: LIGHT }, uShade: { value: new THREE.Vector3(0.8, 0.85, 0.95) } },
    vertexShader: `varying vec3 vN; varying vec3 vC;
      void main(){ mat4 im=mat4(1.0);
      #ifdef USE_INSTANCING
        im=instanceMatrix;
      #endif
        vec4 wp=modelMatrix*im*vec4(position,1.0); vN=normalize(mat3(modelMatrix*im)*normal); vC=vec3(1.0);
      #ifdef USE_INSTANCING_COLOR
        vC=instanceColor;
      #endif
        gl_Position=projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: `uniform vec3 uLight; uniform vec3 uShade; varying vec3 vN; varying vec3 vC;
      void main(){ float d=dot(normalize(vN),uLight); float w=fwidth(d)+1e-4;
        float hi=smoothstep(.42-w,.42+w,d), mid=smoothstep(.04-w,.04+w,d);
        gl_FragColor=vec4(vC*mix(uShade,vec3(1.0),.6+.2*mid+.2*hi),1.0); }`,
  });
  const hull = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { uPx: { value: 1 }, uRes: { value: new THREE.Vector2(1, 1) }, uInk: { value: new THREE.Color(PAL.ink) } },
    vertexShader: `uniform float uPx; uniform vec2 uRes;
      void main(){ mat4 im=mat4(1.0);
      #ifdef USE_INSTANCING
        im=instanceMatrix;
      #endif
        vec4 wp=modelMatrix*im*vec4(position,1.0); vec3 wn=normalize(mat3(modelMatrix*im)*normal);
        vec4 clip=projectionMatrix*viewMatrix*wp; vec2 cn=(projectionMatrix*viewMatrix*vec4(wn,0.0)).xy;
        if(length(cn)>1e-5) clip.xy+=normalize(cn)*uPx/uRes*2.0*clip.w; gl_Position=clip; }`,
    fragmentShader: `uniform vec3 uInk; void main(){ gl_FragColor=vec4(uInk,1.0); }`,
  });
  // units get a dark outline so 1,280 blocks read as shapes, not a white mesh
  const unitHull = hull.clone(); unitHull.uniforms = { uPx: hull.uniforms.uPx, uRes: hull.uniforms.uRes, uInk: { value: new THREE.Color(PAL.unitInk) } };
  return { fill, hull, unitHull };
}

const boxFill = new THREE.BoxGeometry(1, 1, 1);
const boxHull = (() => {
  const g = new THREE.BoxGeometry(1, 1, 1), p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
})();

class Boxes {
  constructor(scene, mats, n, withHull = true, hullMat = null) {
    this.n = n;
    this.fill = new THREE.InstancedMesh(boxFill, mats.fill, n);
    this.fill.frustumCulled = false;
    this.fill.setColorAt(0, new THREE.Color());
    scene.add(this.fill);
    if (withHull) { this.hull = new THREE.InstancedMesh(boxHull, hullMat || mats.hull, n); this.hull.frustumCulled = false; scene.add(this.hull); }
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._p = new THREE.Vector3(); this._s = new THREE.Vector3();
    this._c = new THREE.Color();
    // unplaced instances would be unit cubes at the origin: start them all at zero scale
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) { this.fill.setMatrixAt(i, zero); if (this.hull) this.hull.setMatrixAt(i, zero); }
  }
  set(i, p, s, col) {
    this._p.set(p[0], p[1], p[2]); this._s.set(Math.max(s[0], 1e-4), Math.max(s[1], 1e-4), Math.max(s[2], 1e-4));
    this._m.compose(this._p, this._q, this._s);
    this.fill.setMatrixAt(i, this._m); if (this.hull) this.hull.setMatrixAt(i, this._m);
    if (col !== undefined) this.fill.setColorAt(i, typeof col === "string" ? this._c.set(col) : col);
  }
  count(c) { this.fill.count = c; if (this.hull) this.hull.count = c; }
  commit() {
    this.fill.instanceMatrix.needsUpdate = true; this.fill.instanceColor.needsUpdate = true;
    if (this.hull) this.hull.instanceMatrix.needsUpdate = true;
  }
  visible(v) { this.fill.visible = v; if (this.hull) this.hull.visible = v; }
}

export class World {
  constructor(container) {
    this.W = innerWidth; this.H = innerHeight;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }));
    r.outputColorSpace = THREE.LinearSRGBColorSpace;
    r.setClearColor(0x000000, 0);
    container.prepend(r.domElement);
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(28, this.W / this.H, 0.1, 400);
    this.mats = makeMaterials(r);
    this.calm = false;
    this.busy = 0; this.dirty = true;
    this.onFrame = null;

    // floor grid continues the blueprint paper
    const grid = new THREE.GridHelper(160, 160, PAL.grid ?? 0x9fc0de, PAL.grid ?? 0x9fc0de);
    grid.position.set(0, -2.6, 20); grid.material.transparent = true; grid.material.opacity = PAL.gridA ?? 0.13;
    this.scene.add(grid);

    // network
    this.units = new Boxes(this.scene, this.mats, NL * NU, true, this.mats.unitHull);
    this.backs = new Boxes(this.scene, this.mats, NL);
    for (let L = 0; L < NL; L++) this.backs.set(L, [slabX(L) - 0.02, 0, 0], [0.04, 16 * G + 0.3, 16 * G + 0.3], PAL.slab);
    this.backs.commit();
    this.comps = new Boxes(this.scene, this.mats, 20);
    this.tokens = new Boxes(this.scene, this.mats, 64);
    this.outs = new Boxes(this.scene, this.mats, 2);
    this.links = new THREE.LineSegments(new THREE.BufferGeometry(),
      new THREE.LineBasicMaterial({ color: PAL.grid ?? 0x9fc0de, transparent: true, opacity: PAL.linkA ?? 0.1 }));
    this.scene.add(this.links);
    this.path = null; this.pathT = 1;

    // evidence wall
    this.plates = new Boxes(this.scene, this.mats, 20);
    this.bars = new Boxes(this.scene, this.mats, 20 * 62, false);

    // unit animation state
    const N = NL * NU;
    this.uFrom = new Float32Array(N); this.uTo = new Float32Array(N); this.uNow = new Float32Array(N);
    this.cFrom = Array.from({ length: N }, () => new THREE.Color(PAL.low));
    this.cTo = Array.from({ length: N }, () => new THREE.Color(PAL.low));
    this.cNow = Array.from({ length: N }, () => new THREE.Color(PAL.low));
    this.uT0 = -1e9;
    this.tokFrom = []; this.tokTo = []; this.tokT0 = -1e9;
    this.outFrom = [0.5, 0.5]; this.outTo = [0.5, 0.5]; this.outCol = PAL.neg; this.outT0 = -1e9;
    for (let i = 0; i < N; i++) this._placeUnit(i, 0, this.cTo[i]);
    this.units.commit();

    // camera
    this.view = { pos: new THREE.Vector3(-13.5, 8.5, 21.5), target: new THREE.Vector3(1, 0.2, 0), ox: 0, oy: 0 };
    this.fly = null; this.orbit = false; this.yaw = 0; this.tilt = 0; this.dragYaw = 0; this.dragTilt = 0;
    this._bindDrag(r.domElement);
    this.resize();
    addEventListener("resize", () => this.resize());
    this.last = performance.now(); this.lastAmbient = 0;
    const loop = (t) => { this._tick(t); requestAnimationFrame(loop); };
    requestAnimationFrame(loop);
  }

  resize() {
    this.W = innerWidth; this.H = innerHeight;
    let dpr = Math.min(devicePixelRatio || 1, 2);
    if (this.W * this.H * dpr * dpr > 4.2e6) dpr = Math.sqrt(4.2e6 / (this.W * this.H));
    this.renderer.setPixelRatio(dpr); this.renderer.setSize(this.W, this.H);
    this.mats.hull.uniforms.uPx.value = 1.1 * dpr;
    this.mats.hull.uniforms.uRes.value.set(this.W * dpr, this.H * dpr);
    this.cam.aspect = this.W / this.H; this.dirty = true;
  }

  // ---------- network ----------
  _placeUnit(i, v, col) {
    const L = Math.floor(i / NU), k = i % NU, p = unitPos(L, k);
    const a = Math.min(Math.abs(v), 1), th = 0.02 + 0.58 * a * a;
    p[0] += Math.sign(v) * th / 2;
    this.units.set(i, p, [th, G * 0.78, G * 0.78], col);
  }

  /** vals: signed values in [-1,1] per unit; cols: colour string per unit. */
  setUnits(vals, cols, wave = true) {
    const N = NL * NU;
    for (let i = 0; i < N; i++) {
      this.uFrom[i] = this.uNow[i]; this.uTo[i] = vals[i];
      this.cFrom[i].copy(this.cNow[i]); this.cTo[i].set(cols[i]);
    }
    this.uT0 = this.calm ? -1e9 : performance.now();
    this.wave = wave; this.busy = 1;
    this._units(performance.now());
  }

  _units(now) {
    const N = NL * NU, stag = this.wave ? 170 : 0, dur = 420;
    let done = true;
    for (let i = 0; i < N; i++) {
      const L = Math.floor(i / NU);
      let t = (now - this.uT0 - L * stag) / dur; if (t < 1) done = false;
      t = ease(Math.min(Math.max(t, 0), 1));
      const v = this.uFrom[i] + (this.uTo[i] - this.uFrom[i]) * t; this.uNow[i] = v;
      const c = this.cNow[i].copy(this.cFrom[i]).lerp(this.cTo[i], t);
      this._placeUnit(i, v, c);
    }
    this.units.commit();
    return done;
  }

  setTokens(list) { // list of {h, col}
    const n = list.length;
    this.tokFrom = this.tokTo.map((x) => x); this.tokTo = list; this.tokT0 = this.calm ? -1e9 : performance.now();
    this.tokens.count(n); this.busy = 1; this._tokens(performance.now());
  }

  _tokens(now) {
    const n = this.tokTo.length, t = ease(Math.min(Math.max((now - this.tokT0) / 500, 0), 1));
    for (let i = 0; i < n; i++) {
      const to = this.tokTo[i], h = 0.18 + 1.6 * to.h * t + 0.0;
      this.tokens.set(i, [TOK_X, -1.2 + h / 2, (i - (n - 1) / 2) * 0.3], [0.24, h, 0.22], to.col);
    }
    this.tokens.commit();
    return t >= 1;
  }

  setOutput(p0, p1, colPos) {
    this.outFrom = this.outNow ? [...this.outNow] : [0.5, 0.5]; this.outTo = [p0, p1]; this.outCol = colPos;
    this.outT0 = this.calm ? -1e9 : performance.now() + 4 * 170; this.busy = 1; this._outs(performance.now());
  }

  _outs(now) {
    const t = ease(Math.min(Math.max((now - this.outT0) / 500, 0), 1));
    const v = [0, 1].map((j) => this.outFrom[j] + (this.outTo[j] - this.outFrom[j]) * t); this.outNow = v;
    this.outs.set(0, [OUT_X, -1.6 + (0.05 + v[0] * 3.6) / 2, -0.55], [0.55, 0.05 + v[0] * 3.6, 0.55], PAL.neg);
    this.outs.set(1, [OUT_X, -1.6 + (0.05 + v[1] * 3.6) / 2, 0.55], [0.55, 0.05 + v[1] * 3.6, 0.55], this.outCol);
    this.outs.commit();
    return t >= 1;
  }

  setComps(list) { // {s, col}
    list.forEach((c, i) => { const L = Math.floor(i / 5), k = i % 5; const b = k === 4 ? 0.7 : 0.42;
      this.comps.set(i, compPos(L, k), [b * c.s, 0.42 * c.s, 0.42 * c.s], c.col); });
    this.comps.commit(); this.dirty = true;
  }

  setLinks(segs) { // flat array of xyz pairs
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(segs, 3));
    this.links.geometry.dispose(); this.links.geometry = g; this.dirty = true;
  }

  setPath(points, color = PAL.red) {
    if (this.path) { this.scene.remove(this.path); this.path.geometry.dispose(); this.path = null; }
    if (points) {
      const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, "centripetal");
      const geo = new THREE.TubeGeometry(curve, 200, 0.034, 8, false);
      this.path = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
      this.scene.add(this.path);
      this.pathT0 = this.calm ? -1e9 : performance.now() + 120; this.busy = 1; this._path(performance.now());
    }
    this.dirty = true;
  }

  _path(now) {
    if (!this.path) return true;
    const t = Math.min(Math.max((now - this.pathT0) / 1100, 0), 1);
    this.path.geometry.setDrawRange(0, Math.floor(ease(t) * this.path.geometry.index.count / 6) * 6);
    return t >= 1;
  }

  // ---------- wall ----------
  setWall(plates) { // [{z:[62], bars:[col], plate:col}]
    plates.forEach((pl, i) => {
      const [x, y, z] = platePos(i);
      this.plates.set(i, [x, y, z], [PW, PH, 0.08], pl.plate);
      pl.z.forEach((v, f) => {
        const a = Math.min(Math.abs(v), 3.2), h = 0.04 + a * 0.33;
        this.bars.set(i * 62 + f, [x + barX(f), y - 0.1 + Math.sign(v || 1) * h / 2, z + 0.08], [0.032, h, 0.04], pl.bars[f]);
      });
    });
    this.plates.commit(); this.bars.commit(); this.dirty = true;
  }

  // ---------- camera ----------
  /** v: {pos:[x,y,z], target:[x,y,z], ox, oy} with ox/oy as fractions of the screen. */
  flyTo(v, dur = 1400) {
    const to = { pos: new THREE.Vector3(...v.pos), target: new THREE.Vector3(...v.target), ox: v.ox || 0, oy: v.oy || 0 };
    this.dragYaw = 0; this.dragTilt = 0;
    if (this.calm || dur <= 0) { this.view = to; this.fly = null; this.dirty = true; return; }
    const from = { pos: this.view.pos.clone(), target: this.view.target.clone(), ox: this.view.ox, oy: this.view.oy };
    const far = from.target.distanceTo(to.target) > 12;
    this.fly = { from, to, t0: performance.now(), dur: far ? Math.max(dur, 2200) : dur, lift: far ? 9 : 0 };
    this.busy = 1;
  }

  _camera(now) {
    let done = true;
    if (this.fly) {
      const f = this.fly; let t = Math.min((now - f.t0) / f.dur, 1); const e = ease(t);
      this.view = {
        pos: f.from.pos.clone().lerp(f.to.pos, e).add(new THREE.Vector3(0, Math.sin(Math.PI * e) * f.lift, Math.sin(Math.PI * e) * f.lift * 1.4)),
        target: f.from.target.clone().lerp(f.to.target, e), ox: f.from.ox + (f.to.ox - f.from.ox) * e, oy: f.from.oy + (f.to.oy - f.from.oy) * e,
      };
      if (t >= 1) { this.view = f.to; this.fly = null; } else done = false;
    }
    const v = this.view, off = v.pos.clone().sub(v.target);
    // portrait phones: pull the camera back so the whole scene fits the narrow view, and lift it above the bottom sheet
    const aspect = this.W / this.H, portrait = aspect < 1, phone = this.W <= 820 || this.H <= 520;
    if (portrait) off.multiplyScalar(Math.min(3.6, 1.2 / aspect));
    const ox = phone ? (portrait ? 0.05 : 0.26) : v.ox, oy = phone ? (portrait ? -0.17 : 0.02) : v.oy;
    const yaw = this.yaw + this.dragYaw, tilt = this.dragTilt;
    off.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    const right = new THREE.Vector3().crossVectors(off, new THREE.Vector3(0, 1, 0)).normalize();
    off.applyAxisAngle(right, tilt);
    this.cam.position.copy(v.target).add(off); this.cam.lookAt(v.target);
    this.cam.setViewOffset(this.W, this.H, -this.W * ox, -this.H * oy, this.W, this.H);
    this.cam.updateProjectionMatrix();
    return done;
  }

  _bindDrag(el) {
    let down = null;
    el.addEventListener("pointerdown", (e) => { down = { x: e.clientX, y: e.clientY, yaw: this.dragYaw, tilt: this.dragTilt }; el.setPointerCapture(e.pointerId); });
    el.addEventListener("pointermove", (e) => {
      if (!down) return;
      this.dragYaw = Math.max(-0.7, Math.min(0.7, down.yaw - (e.clientX - down.x) * 0.004));
      this.dragTilt = Math.max(-0.25, Math.min(0.3, down.tilt + (e.clientY - down.y) * 0.003));
      this.dirty = true;
    });
    const up = () => { down = null; };
    el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
  }

  project(x, y, z) {
    const v = new THREE.Vector3(x, y, z).project(this.cam);
    return [(v.x + 1) / 2 * this.W, (1 - v.y) / 2 * this.H, v.z < 1 && v.z > -1];
  }

  // ---------- loop ----------
  _tick(now) {
    const dt = Math.min(now - this.last, 100); this.last = now;
    if (document.hidden) return;
    let animating = this.busy > 0;
    const ambient = this.orbit && !this.calm;
    if (!animating && !this.dirty && !ambient) return;
    if (!animating && !this.dirty && ambient && now - this.lastAmbient < 33) return;
    this.lastAmbient = now;
    if (ambient) this.yaw += dt * 0.00007;
    if (this.busy > 0) {
      const a = this._units(now), b = this._tokens(now), c = this._outs(now), d = this._path(now);
      if (a && b && c && d && !this.fly) this.busy = 0;
    }
    this._camera(now);
    this.renderer.render(this.scene, this.cam);
    this.dirty = false;
    if (this.onFrame) this.onFrame();
  }
}
