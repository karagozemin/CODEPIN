/**
 * The block and the key.
 *
 * A contract's code hash has 64 hex digits. Each digit is one column of an 8 × 8 block,
 * as tall as its value. A key is the mould of one hash: its pins are the block's gaps.
 * Nothing here decides whether a key fits: it falls until a pin meets a column. On the
 * same code every pin lands at once and the key sits flush; on other code it stops early.
 */
import {
  AmbientLight, CanvasTexture, Color, CylinderGeometry, DirectionalLight, Group, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, NeutralToneMapping, PCFShadowMap, PerspectiveCamera, PlaneGeometry,
  PMREMGenerator, Quaternion, Scene, ShadowMaterial, SRGBColorSpace, Vector3, WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { play } from "../ui/sound";

const INK = new Color("#24282d"), RED = new Color("#e2341d"), YELLOW = new Color("#ffbf0d");
const BASE = 2.9, LOW = 0.3, SPAN = 2.5, TOP = LOW + SPAN + 0.2; // a column rises LOW..LOW+SPAN above the base
const COL = LOW + SPAN + 0.05; // column length: always reaches into the base, never through it
const HOVER = BASE + TOP + 3.1;

const digit = (h: string | null, i: number) => (h ? parseInt(h[i], 16) / 15 : 0);
const rise = (h: string | null, i: number) => LOW + digit(h, i) * SPAN;
const cx = (i: number) => (i % 8) - 3.5, cz = (i: number) => Math.floor(i / 8) - 3.5;

class Spring {
  v = 0;
  constructor(public x: number, public to = x, public k = 120, public d = 14) {}
  step(dt: number) { this.v += ((this.to - this.x) * this.k - this.v * this.d) * dt; this.x += this.v * dt; }
  snap() { this.x = this.to; this.v = 0; }
  get still() { return Math.abs(this.to - this.x) < 0.0015 && Math.abs(this.v) < 0.003; }
}

export interface View { x: number; y: number; zoom: number }
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

export class BlockScene {
  private gl: WebGLRenderer;
  private scene = new Scene();
  private cam = new PerspectiveCamera(26, 1, 1, 500);
  private world = new Group();
  private cols: InstancedMesh;
  private pins: InstancedMesh;
  private key = new Group();
  private coins: InstancedMesh;
  private back: InstancedMesh;
  private label: CanvasTexture;
  private labelText = "";
  private digits: CanvasTexture;

  private code: string | null = null;
  private keyCode: string | null = null;
  private heights = Array.from({ length: 64 }, () => new Spring(0.02, 0.02, 150, 15));
  private reds = Array.from({ length: 64 }, () => new Spring(0, 0, 90, 18));
  private keyY = new Spring(HOVER + 9, HOVER + 9, 60, 12);
  private ext = new Spring(0, 0, 70, 13);
  private tiltX = new Spring(0, 0, 110, 9);
  private tiltZ = new Spring(0, 0, 110, 9);
  private thump = new Spring(0, 0, 260, 13);
  private vx = new Spring(0, 0, 40, 12.5);
  private vy = new Spring(0, 0, 40, 12.5);
  private zoom = new Spring(1, 1, 40, 12.5);
  private turn = new Spring(0, 0, 26, 9);
  private lean = new Spring(0, 0, 26, 9);
  private falling = false;
  private landed: ((fits: boolean) => void) | null = null;
  private ripple = -1;
  private coinAt: { p: Vector3; s: number; spin: number }[] = [];
  private backAt: { p: Vector3; s: number; spin: number }[] = [];
  private tweens = new Set<(now: number) => boolean>();
  private last = 0;
  private frame = 0;
  private t = 0;
  private size = { w: 0, h: 0 };
  private dirty = true;
  readonly still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(private canvas: HTMLCanvasElement) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.gl.outputColorSpace = SRGBColorSpace;
    this.gl.toneMapping = NeutralToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = PCFShadowMap;
    const env = new PMREMGenerator(this.gl);
    this.scene.environment = env.fromScene(new RoomEnvironment(), 0.03).texture;
    this.scene.environmentIntensity = 0.5;
    this.scene.add(new AmbientLight("#ffffff", 0.35), this.world);
    const sun = new DirectionalLight("#ffffff", 2.2);
    sun.position.set(-9, 19, 8);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    sun.shadow.normalBias = 0.06;
    Object.assign(sun.shadow.camera, { left: -15, right: 15, top: 15, bottom: -15, near: 1, far: 50 });
    this.scene.add(sun);

    const shade = (o: Mesh | InstancedMesh) => { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; return o; };
    const dark = new MeshPhysicalMaterial({ color: "#1b1e22", roughness: 0.5, metalness: 0.1, clearcoat: 0.25, clearcoatRoughness: 0.4 });
    const base = new Mesh(new RoundedBoxGeometry(8.7, BASE, 8.7, 5, 0.22), dark);
    base.position.y = BASE / 2;
    this.cols = new InstancedMesh(new RoundedBoxGeometry(0.93, COL, 0.93, 3, 0.07), new MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.42, metalness: 0.05, clearcoat: 0.4, clearcoatRoughness: 0.35 }), 64);
    for (let i = 0; i < 64; i++) this.cols.setColorAt(i, INK);

    const gold = new MeshPhysicalMaterial({ color: YELLOW, roughness: 0.5, metalness: 0, clearcoat: 0.18, clearcoatRoughness: 0.4 });
    const slab = new Mesh(new RoundedBoxGeometry(8.7, 0.9, 8.7, 5, 0.22), gold);
    slab.position.y = 0.45;
    const pin = new RoundedBoxGeometry(0.86, 1, 0.86, 2, 0.05);
    pin.translate(0, -0.5, 0);
    this.pins = new InstancedMesh(pin, gold, 64);
    const top = document.createElement("canvas");
    top.width = top.height = 1024;
    this.digits = new CanvasTexture(top);
    this.digits.colorSpace = SRGBColorSpace;
    this.digits.anisotropy = 8;
    const face = new Mesh(new PlaneGeometry(8.24, 8.24), new MeshBasicMaterial({ map: this.digits, transparent: true, toneMapped: false }));
    face.rotation.x = -Math.PI / 2;
    face.position.y = 0.906;
    this.key.add(shade(slab), shade(this.pins), face);

    const coin = (face: string, edge: string) => [edge, face, face].map((color) => new MeshPhysicalMaterial({ color, roughness: 0.45 }));
    const disc = new CylinderGeometry(0.92, 0.92, 0.26, 48);
    this.coins = new InstancedMesh(disc, coin("#ffffff", "#aab3b9"), 10);
    this.back = new InstancedMesh(disc, coin("#6f7a83", "#4a5258"), 2);
    this.coinAt = Array.from({ length: 10 }, (_, i) => ({ p: this.stack(i), s: 0, spin: 0 }));
    this.backAt = Array.from({ length: 2 }, () => ({ p: new Vector3(0, 1, 0), s: 0, spin: 0 }));

    const c = document.createElement("canvas");
    c.width = 1400; c.height = 190;
    this.label = new CanvasTexture(c);
    this.label.colorSpace = SRGBColorSpace;
    this.label.anisotropy = 8;
    const plate = new Mesh(new PlaneGeometry(7.9, 7.9 * (190 / 1400)), new MeshBasicMaterial({ map: this.label, transparent: true, toneMapped: false }));
    plate.position.set(0, 1.45, 4.356);

    const floor = new Mesh(new PlaneGeometry(90, 90), new ShadowMaterial({ opacity: 0.2, color: "#10161b" }));
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.world.add(shade(base), shade(this.cols), this.key, shade(this.coins), shade(this.back), plate, floor);

    addEventListener("pointermove", this.onPointer, { passive: true });
    document.addEventListener("visibilitychange", this.wake);
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.resize();
    this.wake();
  }

  // ---------------------------------------------------------------- what the pages ask for

  /** Shows a hash. Columns move in a wave from the corner nearest the viewer. `changed` paints them red. */
  setCode(code: string, changed = false, rows = 8) {
    const same = this.code === code;
    this.code = code;
    for (let i = 0; i < 64; i++) {
      const up = Math.floor(i / 8) >= 8 - rows;
      const delay = this.still || same ? 0 : ((cx(i) + 3.5) + (3.5 - cz(i))) * 34;
      const go = () => {
        if (this.code !== code) return;
        this.heights[i].to = up ? rise(code, i) : 0.02;
        this.reds[i].to = changed ? 1 : 0;
        if (this.still) { this.heights[i].snap(); this.reds[i].snap(); }
        this.wake();
      };
      if (delay) setTimeout(go, delay); else go();
    }
    this.wake();
  }

  /** Text on the front of the block: the contract's address, which stays when the code changes. */
  setLabel(text: string) {
    if (this.labelText === text) return;
    this.labelText = text;
    const draw = () => {
      const c = this.label.image as HTMLCanvasElement, g = c.getContext("2d")!;
      g.clearRect(0, 0, c.width, c.height);
      g.fillStyle = "#c9ced2";
      g.font = '500 84px "Commit Mono", monospace';
      g.textBaseline = "middle";
      g.fillText(this.labelText, 24, 98);
      this.label.needsUpdate = true;
      this.wake();
    };
    draw();
    void document.fonts.load('500 84px "Commit Mono"', text).then(draw);
  }

  setView(v: View, snap = false) {
    this.vx.to = v.x; this.vy.to = v.y; this.zoom.to = v.zoom;
    if (snap || this.still) [this.vx, this.vy, this.zoom].forEach((s) => s.snap());
    this.wake();
  }

  private printDigits(code: string) {
    const draw = () => {
      const c = this.digits.image as HTMLCanvasElement, g = c.getContext("2d")!;
      g.clearRect(0, 0, 1024, 1024);
      g.fillStyle = "#7d5300";
      g.font = '500 70px "Commit Mono", monospace';
      g.textAlign = "center"; g.textBaseline = "middle";
      [...code].forEach((d, i) => g.fillText(d, (i % 8) * 128 + 64, Math.floor(i / 8) * 128 + 68));
      this.digits.needsUpdate = true;
      this.wake();
    };
    draw();
    void document.fonts.load('500 70px "Commit Mono"', "0").then(draw);
  }

  /** A finished key, waiting above the block. */
  showKey(code: string) {
    if (this.keyCode !== code) this.printDigits(code);
    this.keyCode = code; this.falling = false;
    this.ext.to = 1; this.keyY.to = HOVER;
    if (this.keyY.x > HOVER + 6) this.ext.snap();
    this.level();
  }
  hideKey() { this.falling = false; this.keyY.to = HOVER + 12; this.level(); }
  liftKey() { this.falling = false; this.keyY.to = HOVER; this.level(); }
  /** Lowers the key to just above the block, while the network decides. */
  readyKey() { this.falling = false; this.keyY.to = BASE + TOP + SPAN * 0.62; this.level(); }

  /** Makes the key: a blank comes down, its pins run out until each one touches its column, and it lifts off. */
  async castKey(code: string) {
    this.printDigits(code);
    this.keyCode = code;
    this.ext.to = 0; this.ext.snap();
    this.keyY.to = BASE + TOP; this.level();
    await wait(this.still ? 0 : 720);
    play("tick");
    this.ext.to = 1;
    if (this.still) this.ext.snap();
    this.wake();
    await wait(this.still ? 0 : 620);
    this.thump.v = -5; play("fit");
    await wait(this.still ? 0 : 650);
    this.liftKey();
    await wait(this.still ? 0 : 500);
  }

  /** Drops the key. Resolves with whether it came to rest flush. */
  drop(): Promise<boolean> {
    if (this.still) {
      const rest = this.rest(), fits = rest < BASE + TOP + 0.02;
      this.keyY.to = rest; this.keyY.snap(); this.tiltZ.to = fits ? 0 : 0.06; this.tiltZ.snap(); this.wake();
      return Promise.resolve(fits);
    }
    this.falling = true; this.keyY.v = Math.min(this.keyY.v, 0);
    this.wake();
    return new Promise((r) => { this.landed = r; });
  }

  /** Stack of ten: the account's 1,000 test dollars, 100 a coin. */
  setCoins(n: number, back = 0) {
    this.coinAt.forEach((c, i) => { if (i < n) { c.p.copy(this.stack(i)); this.grow(c, 1, i * 45); } else this.grow(c, 0, 0); });
    this.backAt.forEach((c, i) => { if (i < back) c.p.copy(this.stack(i, true)); this.grow(c, i < back ? 1 : 0, 0); });
  }
  /** Lifts the top coin over the block and holds it there. */
  offerCoin(i: number) { return this.move(this.coinAt[i], new Vector3(6.4, BASE + TOP + 1.6, 2.2), 620, 2.2); }
  async takeCoin(i: number) {
    await this.move(this.coinAt[i], new Vector3(0, BASE + 4.6, 0), 420, 1);
    play("take");
    await this.move(this.coinAt[i], new Vector3(0, 0.9, 0), 300, 0);
    this.coinAt[i].s = 0; this.thump.v = -4; this.wake();
  }
  returnCoin(i: number) { return this.move(this.coinAt[i], this.stack(i), 620, 1.6); }

  dispose() { cancelAnimationFrame(this.frame); removeEventListener("pointermove", this.onPointer); document.removeEventListener("visibilitychange", this.wake); this.gl.dispose(); }

  // ---------------------------------------------------------------- motion

  private stack(i: number, back = false) { return new Vector3(7.2, 0.14 + i * 0.3, back ? -0.6 : 2.2); }
  private level() { this.tiltX.to = this.tiltZ.to = 0; if (this.still) [this.tiltX, this.tiltZ, this.keyY, this.ext].forEach((s) => s.snap()); this.wake(); }
  private pinLen(i: number) { return TOP - rise(this.keyCode, i); }
  /** Where the key must stop: the first pin that meets a column. */
  private rest() {
    let y = 0;
    for (let i = 0; i < 64; i++) y = Math.max(y, this.heights[i].x + this.pinLen(i) * this.ext.x);
    return BASE + Math.max(y, 0);
  }
  private grow(c: { s: number }, to: number, delay: number) {
    const from = c.s;
    if (from === to) return;
    if (this.still) { c.s = to; this.wake(); return; }
    this.tween(280, delay, (k) => { c.s = from + (to - from) * k; });
  }
  private move(c: { p: Vector3; spin: number }, to: Vector3, ms: number, arc: number) {
    const from = c.p.clone();
    if (this.still) { c.p.copy(to); this.wake(); return Promise.resolve(); }
    return this.tween(ms, 0, (k) => { c.p.lerpVectors(from, to, k); c.p.y += Math.sin(k * Math.PI) * arc; c.spin = k * Math.PI * 2 * (arc ? 1 : 0); });
  }
  private tween(ms: number, delay: number, f: (k: number) => void) {
    return new Promise<void>((done) => {
      const t0 = performance.now() + delay;
      this.tweens.add((now) => {
        if (now < t0) return true;
        const k = Math.min(1, (now - t0) / ms);
        f(1 - (1 - k) ** 3);
        if (k === 1) done();
        return k < 1;
      });
      this.wake();
    });
  }

  private onPointer = (e: PointerEvent) => {
    if (this.still || e.pointerType === "touch") return;
    this.turn.to = (e.clientX / innerWidth - 0.5) * 0.34;
    this.lean.to = (e.clientY / innerHeight - 0.5) * 0.12;
  };
  private wake = () => { this.dirty = true; if (!this.frame && !document.hidden) { this.last = performance.now(); this.frame = requestAnimationFrame(this.tick); } };
  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.size = { w, h };
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.gl.setSize(w, h, false);
    this.wake();
  }

  private tick = (now: number) => {
    this.frame = 0;
    const total = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.t += total;
    for (let left = total; left > 0; left -= 1 / 120) this.physics(Math.min(left, 1 / 120));
    this.tweens.forEach((f) => { if (!f(now)) this.tweens.delete(f); });
    this.draw();
    const moving = this.tweens.size > 0 || this.falling || [...this.heights, ...this.reds, this.keyY, this.ext, this.tiltX, this.tiltZ, this.thump, this.vx, this.vy, this.zoom].some((s) => !s.still);
    const again = !this.still || moving || this.dirty;
    this.dirty = false;
    if (again && !document.hidden) this.frame = requestAnimationFrame(this.tick);
  };

  private physics(dt: number) {
    for (const s of [...this.heights, ...this.reds, this.ext, this.tiltX, this.tiltZ, this.thump, this.vx, this.vy, this.zoom, this.turn, this.lean]) s.step(dt);
    if (!this.falling) { this.keyY.step(dt); return; }
    this.keyY.v -= 62 * dt;
    this.keyY.x += this.keyY.v * dt;
    const rest = this.rest();
    if (this.keyY.x > rest) return;
    const fits = rest < BASE + TOP + 0.05, speed = -this.keyY.v;
    this.falling = false;
    this.keyY.x = this.keyY.to = rest;
    this.keyY.v = fits ? 0 : speed * 0.22;
    this.thump.v = -speed * 0.42;
    this.ripple = this.t;
    if (!fits) { this.tiltZ.to = 0.075; this.tiltX.to = -0.05; this.tiltZ.v = 2.4; this.tiltX.v = -1.6; }
    play(fits ? "fit" : "jam");
    this.landed?.(fits);
    this.landed = null;
  }

  private m = new Matrix4();
  private q = new Quaternion();
  private up = new Vector3(1, 0, 0);
  private p = new Vector3();
  private s = new Vector3(1, 1, 1);
  private c = new Color();

  private draw() {
    const { w, h } = this.size;
    if (!w) return;
    const since = this.ripple < 0 ? 9 : this.t - this.ripple;
    for (let i = 0; i < 64; i++) {
      const r = Math.hypot(cx(i), cz(i));
      const wave = since < 1.6 ? Math.sin(r * 1.5 - since * 22) * 0.11 * Math.exp(-since * 4.2) : 0;
      this.cols.setMatrixAt(i, this.m.makeTranslation(cx(i) * 1.03, BASE - COL / 2 + this.heights[i].x + wave, cz(i) * 1.03));
      this.cols.setColorAt(i, this.c.lerpColors(INK, RED, Math.max(0, Math.min(1, this.reds[i].x))));
      const len = Math.max(0.02, this.pinLen(i) * this.ext.x);
      this.pins.setMatrixAt(i, this.m.compose(this.p.set(cx(i) * 1.03, 0.1, cz(i) * 1.03), this.q.identity(), this.s.set(1, len + 0.1, 1)));
    }
    this.cols.instanceMatrix.needsUpdate = this.pins.instanceMatrix.needsUpdate = true;
    this.cols.instanceColor!.needsUpdate = true;
    const put = (mesh: InstancedMesh, list: { p: Vector3; s: number; spin: number }[]) => {
      list.forEach((c, i) => mesh.setMatrixAt(i, this.m.compose(c.p, this.q.setFromAxisAngle(this.up, c.spin), this.s.setScalar(Math.max(c.s, 0.0001)))));
      mesh.instanceMatrix.needsUpdate = true;
    };
    put(this.coins, this.coinAt); put(this.back, this.backAt);

    const float = this.still || this.falling || Math.abs(this.keyY.x - HOVER) > 0.6 ? 0 : Math.sin(this.t * 1.5) * 0.13;
    this.key.position.y = this.keyY.x + float;
    this.key.visible = this.keyY.x < HOVER + 9;
    this.key.rotation.set(this.tiltX.x, 0, this.tiltZ.x);
    this.world.position.y = this.thump.x * 0.5;
    this.world.rotation.y = -0.62 + this.turn.x + (this.still ? 0 : Math.sin(this.t * 0.32) * 0.05);

    const a = 0.46 + this.lean.x, fit = Math.max(1, 1.12 / (w / h)); // keep the block in frame on narrow screens
    const dist = (40 * fit) / this.zoom.x;
    this.cam.aspect = w / h;
    this.cam.position.set(0, 4.1 + Math.sin(a) * dist, Math.cos(a) * dist);
    this.cam.lookAt(0, 4.1, 0);
    this.cam.setViewOffset(w, h, -this.vx.x * w, -this.vy.x * h, w, h);
    this.gl.render(this.scene, this.cam);
  }
}
