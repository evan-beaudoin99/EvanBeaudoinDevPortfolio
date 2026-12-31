/*
 * Tony's face, drawn in SVG. The look tables and the per-frame step are ported from Tony's own firmware
 * (Tony-AI-Assistant: firmware/src/TonyFace.cpp, server/tony/static/face.js), whose eye engine is adapted
 * from the Rocky face in github.com/cgro00/desk-robot (MIT). Shapes are in Rocky's 128×64 "design pixels".
 * The firmware fills eyes pixel by pixel; here the same eye-shape test is traced into an outline instead.
 */

const DW = 128;
const DH = 64;
const FRAME_MS = 1000 / 30;
const NS = "http://www.w3.org/2000/svg";

const C = {
  eye: "#ffcc00", // taxi yellow, as on the device
  pupil: "#000",
  glint: "#fff",
  brow: "#ebebeb",
  blush: "#ff6464",
  white: "#fff",
};

const FX = { BLUSH: 1, POP: 8, DOTS: 4, SPARKLE: 256, BOUNCE: 512 } as const;

interface Eye {
  w: number; h: number; rt: number; rb: number; st: number; sb: number;
  lid: number; cheek: number; dx: number; dy: number; bh: number; bt: number;
}
interface Look {
  l: Eye; r: Eye; fx: number; pop: number; gazeX: number; gazeY: number; smile: number;
}
const KEYS: (keyof Eye)[] = ["w", "h", "rt", "rb", "st", "sb", "lid", "cheek", "dx", "dy", "bh", "bt"];

const eye = (w: number, h: number, rt: number, rb: number, st = 0, sb = 0, lid = 0, cheek = 0, dx = 0, dy = 0): Eye =>
  ({ w, h, rt, rb, st, sb, lid, cheek, dx, dy, bh: 0, bt: 0 });
const brow = (e: Eye, bh: number, bt: number): Eye => ({ ...e, bh, bt });
const both = (e: Eye, fx = 0, pop = 0.12, gazeX = 0, gazeY = 0): Look =>
  ({ l: { ...e }, r: { ...e }, fx, pop, gazeX, gazeY, smile: 0 });

// Values copied from tonyPack() in face.js.
function looks() {
  const L = {
    neutral: both(eye(34, 34, 12, 12)),
    happy: both(brow(eye(36, 36, 12, 12, 0, 0, 0, 16), 2, -1), FX.BLUSH),
    surprised: both(brow(eye(38, 44, 19, 19), 6, 0), FX.POP, 0.3),
    thinking: both(brow(eye(30, 30, 11, 11, 0, 0, 5), 1, 1), FX.DOTS, 0.12, 7, -5),
    curious: both(eye(30, 30, 11, 11), 0, 0.15, -5, -3),
    skeptical: both(brow(eye(34, 38, 13, 12, -3), 6, -2), 0, 0.12, 4, 0),
    excited: both(brow(eye(38, 40, 16, 16, 0, 0, 0, 10), 5, -1), FX.SPARKLE | FX.BOUNCE, 0.25),
  };
  L.neutral.smile = 1.0;
  L.happy.smile = 3.0;
  L.thinking.r = brow(eye(30, 30, 11, 11, 0, 0, 5), 5, -2);
  L.thinking.smile = -0.5;
  L.curious.r = brow(eye(38, 40, 15, 15, 0, 0, 0, 0, 0, -2), 5, -1);
  L.curious.smile = 0.5;
  L.skeptical.r = brow(eye(34, 34, 12, 12, 0, 0, 17), -3, 4);
  L.skeptical.smile = -1.0;
  L.excited.smile = 3.5;
  return L;
}
export type Emotion = keyof ReturnType<typeof looks>;

const GAP = 16;
const SMIRK = 1.5;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (f: number, t: number) => 1 - Math.pow(1 - f, t);
const approach = (cur: number, target: number, k: number) => cur + (target - cur) * k;
const rand = (a: number, b: number) => a + Math.floor(Math.random() * (b - a));

interface Geo {
  cx: number; w: number; left: number; right: number; top: number; bot: number;
  rt: number; rb: number; st: number; sb: number; lid: number; cheek: number; inner: number;
}

// The top/bottom slants shear each column of the eye; this inverts the firmware's per-pixel remap
// (yy = y − topCut·(bot−y)/h + botCut·(y−top)/h) so an outline point in "yy" space lands on screen.
function shearY(g: Geo, x: number, yy: number) {
  const u = ((x - g.cx) / (g.w * 0.5)) * g.inner;
  const topCut = g.st >= 0 ? (g.st * (u + 1)) * 0.5 : (-g.st * (1 - u)) * 0.5;
  const botCut = g.sb >= 0 ? (g.sb * (u + 1)) * 0.5 : (-g.sb * (1 - u)) * 0.5;
  const hh = g.bot - g.top;
  const a = topCut / hh;
  const b = botCut / hh;
  return (yy + a * g.bot + b * g.top) / (1 + a + b);
}

function eyeOutline(g: Geo): string {
  const { left, right, top, bot } = g;
  const pts: [number, number][] = [];
  const arc = (cx: number, cy: number, r: number, a0: number, a1: number) => {
    for (let k = 0; k <= 6; k++) {
      const a = a0 + ((a1 - a0) * k) / 6;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    for (let k = 1; k < 8; k++) pts.push([x0 + ((x1 - x0) * k) / 8, y0 + ((y1 - y0) * k) / 8]);
  };
  const P = Math.PI;
  arc(left + g.rt, top + g.rt, g.rt, P, 1.5 * P);
  edge(left + g.rt, top, right - g.rt, top);
  arc(right - g.rt, top + g.rt, g.rt, 1.5 * P, 2 * P);
  arc(right - g.rb, bot - g.rb, g.rb, 0, 0.5 * P);
  edge(right - g.rb, bot, left + g.rb, bot);
  arc(left + g.rb, bot - g.rb, g.rb, 0.5 * P, P);

  // Upper lid: a flat cut at yy = top + lid (Sutherland–Hodgman against one horizontal line).
  const cut = top + g.lid;
  let poly = pts;
  if (g.lid > 0.01) {
    const out: [number, number][] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const q = pts[(i + 1) % pts.length];
      const pin = p[1] >= cut;
      const qin = q[1] >= cut;
      if (pin) out.push(p);
      if (pin !== qin) {
        const f = (cut - p[1]) / (q[1] - p[1]);
        out.push([p[0] + (q[0] - p[0]) * f, cut]);
      }
    }
    poly = out;
  }
  if (poly.length < 3) return "";
  return "M" + poly.map(([x, yy]) => `${x.toFixed(2)} ${shearY(g, x, yy).toFixed(2)}`).join("L") + "Z";
}

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent?.append(e);
  return e;
}

interface EyeParts {
  shape: SVGPathElement;
  clip: SVGPathElement;
  cheek: SVGCircleElement;
  pupil: SVGCircleElement;
  glint: SVGRectElement;
  pupilGroup: SVGGElement;
  brow: SVGLineElement;
}

export class TonyFace {
  private L = looks();
  emotion: Emotion = "neutral";
  private curL: Eye = { ...this.L.neutral.l };
  private curR: Eye = { ...this.L.neutral.r };
  private smile = this.L.neutral.smile;
  private emotionSince = 0;
  private blinkAmount = 0;
  private blinkClosing = false;
  private nextBlink = performance.now() + 2500;
  private gazeX = 0; private gazeY = 0; private gazeTX = 0; private gazeTY = 0;
  private nextSaccade = performance.now() + 1500;
  private pupilX = 0; private pupilY = 0; private pupilTX = 0; private pupilTY = 0;
  private nextPupil = 0;
  private pop = 0;
  private squint = 0;
  private nextSquint = performance.now() + 9000;
  private thinkDots = 0;
  private nextDot = 0;
  private frames = 0;
  private talking = false;
  private mouth = 0;
  private followUntil = 0;
  idle = true;

  private eyes: [EyeParts, EyeParts];
  private smirk: SVGPolylineElement;
  private mouthOuter: SVGRectElement;
  private mouthInner: SVGRectElement;
  private blush: SVGLineElement[] = [];
  private bang: SVGGElement;
  private dots: SVGCircleElement[] = [];
  private sparks: SVGPathElement;

  constructor(root: SVGGElement) {
    root.replaceChildren();
    const defs = el("defs", {}, root);
    const makeEye = (side: "l" | "r"): EyeParts => {
      const clipEl = el("clipPath", { id: `tf-clip-${side}` }, defs);
      const clip = el("path", {}, clipEl);
      const mask = el("mask", { id: `tf-mask-${side}`, maskUnits: "userSpaceOnUse", x: -20, y: -20, width: DW + 40, height: DH + 40 }, defs);
      el("rect", { x: -20, y: -20, width: DW + 40, height: DH + 40, fill: "#fff" }, mask);
      const cheek = el("circle", { r: 0, cx: -100, cy: -100, fill: "#000" }, mask);
      const g = el("g", { mask: `url(#tf-mask-${side})` }, root);
      const shape = el("path", { fill: C.eye }, g);
      const pupilGroup = el("g", { "clip-path": `url(#tf-clip-${side})` }, g);
      const pupil = el("circle", { fill: C.pupil }, pupilGroup);
      const glint = el("rect", { width: 2, height: 2, fill: C.glint }, pupilGroup);
      const brow = el("line", { stroke: C.brow, "stroke-width": 2.8, "stroke-linecap": "round" }, root);
      return { shape, clip, cheek, pupil, glint, pupilGroup, brow };
    };
    this.eyes = [makeEye("l"), makeEye("r")];
    this.smirk = el("polyline", { fill: "none", stroke: C.eye, "stroke-width": 2, "stroke-linejoin": "round" }, root);
    this.mouthOuter = el("rect", { fill: C.eye }, root);
    this.mouthInner = el("rect", { fill: "#000" }, root);
    for (let i = 0; i < 4; i++) this.blush.push(el("line", { stroke: C.blush, "stroke-width": 1.2, "stroke-linecap": "round" }, root));
    this.bang = el("g", { fill: C.white }, root);
    el("rect", { x: 116, y: 4, width: 3, height: 7 }, this.bang);
    el("rect", { x: 116, y: 12, width: 3, height: 2 }, this.bang);
    for (let i = 0; i < 3; i++) this.dots.push(el("circle", { cx: DW - 16 + i * 6 + 0.5, cy: 5.5, r: 2.4, fill: C.white }, root));
    this.sparks = el("path", { stroke: C.white, "stroke-width": 1.2, fill: "none" }, root);
  }

  private look(): Look {
    return this.L[this.emotion];
  }

  setEmotion(name: Emotion) {
    if (name !== this.emotion) {
      this.pop = 1;
      this.emotionSince = performance.now();
      this.thinkDots = 0;
    }
    this.emotion = name;
    this.gazeTX = this.look().gazeX;
    this.gazeTY = this.look().gazeY;
  }

  blink() {
    this.blinkClosing = true;
  }

  setTalking(on: boolean) {
    this.talking = on;
  }

  // Pupils toward (x, y) in −1..1 of their room, held while the pointer keeps moving.
  follow(x: number, y: number) {
    this.followUntil = performance.now() + 1200;
    this.pupilTX = clamp(x, -1, 1);
    this.pupilTY = clamp(y, -1, 1) * 0.8;
    if (!this.look().gazeX && !this.look().gazeY) {
      this.gazeTX = clamp(x, -1, 1) * 7;
      this.gazeTY = clamp(y, -1, 1) * 3;
    }
  }

  // t is elapsed time in 30 fps frames, already multiplied by the global time scale.
  step(now: number, t: number) {
    this.frames += t;
    const look = this.look();
    const k = ease(0.25, t);
    for (const key of KEYS) {
      this.curL[key] = approach(this.curL[key], look.l[key], k);
      this.curR[key] = approach(this.curR[key], look.r[key], k);
    }
    this.smile = approach(this.smile, look.smile, k);
    this.pop *= Math.pow(0.82, t);
    this.squint *= Math.pow(0.85, t);

    if (this.blinkClosing) {
      this.blinkAmount += 0.45 * t;
      if (this.blinkAmount >= 1) { this.blinkAmount = 1; this.blinkClosing = false; }
    } else if (this.blinkAmount > 0) {
      this.blinkAmount = Math.max(0, this.blinkAmount - 0.28 * t);
    }

    const following = now < this.followUntil;
    if (this.idle) {
      if (now >= this.nextBlink) {
        this.blinkClosing = true;
        this.nextBlink = now + rand(2200, 6000);
        if (Math.random() < 0.2) this.nextBlink = now + 400;
      }
      const looksSomewhere = look.gazeX !== 0 || look.gazeY !== 0;
      if (!following && now >= this.nextSaccade && !looksSomewhere) {
        this.gazeTX = rand(-8, 9);
        this.gazeTY = rand(-4, 5);
        if (Math.random() < 0.4) this.gazeTX = this.gazeTY = 0;
        this.nextSaccade = now + rand(1200, 4000);
      }
      if (!following && now >= this.nextPupil) {
        const near = Math.random() < 0.35;
        this.pupilTX = rand(near ? -25 : -90, near ? 26 : 91) / 100;
        this.pupilTY = rand(near ? -20 : -60, near ? 21 : 61) / 100;
        this.nextPupil = now + rand(600, 2600);
      }
      if (now >= this.nextSquint && this.emotion === "neutral") {
        this.squint = 1;
        this.nextSquint = now + rand(8000, 16000);
      }
    }
    if (look.fx & FX.DOTS && now >= this.nextDot) {
      this.thinkDots = (this.thinkDots + 1) % 4;
      this.nextDot = now + 420;
    }

    // A loudness envelope stands in for his voice: syllable-rate bumps with a slower phrase swell.
    const level = this.talking ? Math.max(0, Math.sin(now * 0.019)) * (0.55 + 0.45 * Math.sin(now * 0.0047)) * 0.24 : 0;
    const mouthGoal = this.talking ? clamp(0.15 + level * 4, 0.15, 1) : 0;
    this.mouth = approach(this.mouth, mouthGoal, ease(this.talking ? 0.5 : 0.3, t));
    const g = ease(0.35, t);
    this.gazeX = approach(this.gazeX, this.gazeTX, g);
    this.gazeY = approach(this.gazeY, this.gazeTY, g);
    const p = ease(0.5, t);
    this.pupilX = approach(this.pupilX, this.pupilTX, p);
    this.pupilY = approach(this.pupilY, this.pupilTY, p);
  }

  // Jump straight to the resting state of the current targets (reduced motion).
  settle() {
    this.blinkAmount = 0;
    this.blinkClosing = false;
    this.pop = 0;
    this.squint = 0;
    const idle = this.idle;
    this.idle = false;
    for (let i = 0; i < 40; i++) this.step(performance.now(), 3);
    this.idle = idle;
  }

  render(now: number) {
    const look = this.look();
    let bob = -this.mouth * 2;
    if (look.fx & FX.BOUNCE) bob -= Math.abs(Math.sin(this.frames * 0.18)) * 3;
    let cy = DH / 2 + this.gazeY + bob;
    if (this.talking) cy -= 2;
    const gx = this.gazeX;
    let hScale = 1 + this.pop * look.pop;
    hScale *= 1 - this.squint * 0.4;

    const lcx = DW / 2 - GAP / 2 - this.curL.w / 2 + gx;
    const rcx = DW / 2 + GAP / 2 + this.curR.w / 2 + gx;
    this.drawEye(this.eyes[0], this.curL, lcx, cy, 1, hScale);
    this.drawEye(this.eyes[1], this.curR, rcx, cy, -1, hScale);

    const leftOuter = Math.floor(lcx - this.curL.dx - this.curL.w / 2);
    const rightOuter = Math.floor(rcx + this.curR.dx + this.curR.w / 2);
    const eyeTop = Math.floor(cy - (this.curL.h * hScale) / 2);
    const eyeBottom = Math.floor(cy + (this.curL.h * hScale) / 2);

    const blush = (look.fx & FX.BLUSH) !== 0;
    this.blush.forEach((ln, i) => {
      const side = i < 2 ? leftOuter - 8 : rightOuter + 3;
      const x = side + (i % 2) * 3;
      ln.setAttribute("x1", String(x)); ln.setAttribute("y1", String(eyeBottom + 1));
      ln.setAttribute("x2", String(x + 3)); ln.setAttribute("y2", String(eyeBottom - 3));
      ln.style.display = blush ? "" : "none";
    });
    this.bang.style.display = look.fx & FX.POP && now - this.emotionSince < 900 ? "" : "none";
    this.dots.forEach((d, i) => (d.style.display = look.fx & FX.DOTS && i < this.thinkDots ? "" : "none"));
    if (look.fx & FX.SPARKLE) {
      const a = Math.floor(this.frames / 5) % 2 === 0;
      const s = [
        [a ? leftOuter - 6 : leftOuter - 5, a ? eyeTop + 3 : eyeBottom - 5],
        [a ? rightOuter + 6 : rightOuter + 5, a ? eyeBottom - 4 : eyeTop + 2],
      ];
      this.sparks.setAttribute("d", s.map(([x, y]) => `M${x - 2} ${y}h4M${x} ${y - 2}v4`).join(""));
      this.sparks.style.display = "";
    } else {
      this.sparks.style.display = "none";
    }
    this.drawMouth(DW / 2 + Math.floor(this.gazeX * 0.5), Math.floor(cy));
  }

  private drawEye(parts: EyeParts, e: Eye, cx: number, cy: number, inner: number, hScale: number) {
    const w = e.w;
    const h = Math.max(2, e.h * hScale * (1 - this.blinkAmount));
    const gcx = cx - inner * e.dx;
    const ecy = cy + e.dy;
    const g: Geo = {
      cx: gcx, w, left: gcx - w / 2, right: gcx + w / 2, top: ecy - h / 2, bot: ecy + h / 2,
      rt: Math.max(0, Math.min(e.rt, Math.min(w, h) / 2)), rb: Math.max(0, Math.min(e.rb, Math.min(w, h) / 2)),
      st: e.st, sb: e.sb, lid: e.lid, cheek: e.cheek, inner,
    };
    const d = eyeOutline(g);
    parts.shape.setAttribute("d", d);
    parts.clip.setAttribute("d", d);
    if (g.cheek > 0.5) {
      parts.cheek.setAttribute("cx", String(g.cx));
      parts.cheek.setAttribute("cy", String(g.bot + g.w - g.cheek));
      parts.cheek.setAttribute("r", String(g.w));
    } else {
      parts.cheek.setAttribute("r", "0");
    }

    // Brow: sits on the eye's un-blinked top, so blinking doesn't drag the eyebrows down.
    const top = cy + e.dy - e.h * hScale * 0.5 + e.lid * 0.6;
    const by = top - 4.5 - e.bh;
    const half = e.w * 0.42;
    parts.brow.setAttribute("x1", String(gcx - inner * half));
    parts.brow.setAttribute("y1", String(Math.max(by - e.bt * 0.5, 1.5)));
    parts.brow.setAttribute("x2", String(gcx + inner * half));
    parts.brow.setAttribute("y2", String(Math.max(by + e.bt * 0.5, 1.5)));

    if (h <= 12) {
      parts.pupilGroup.style.display = "none";
      return;
    }
    parts.pupilGroup.style.display = "";
    const r = clamp(w * 0.14, 3, 6);
    const vTop = shearY(g, g.cx, g.top + g.lid);
    let vBot = shearY(g, g.cx, g.bot);
    if (g.cheek > 0.5) vBot = Math.min(vBot, g.bot - g.cheek);
    const vcy = (vTop + vBot) / 2;
    const roomX = Math.max(0, w / 2 - r - 2);
    const roomY = Math.max(0, (vBot - vTop) / 2 - r - 1.5);
    const px = clamp(this.pupilX + this.gazeX / 12, -1, 1);
    const py = clamp(this.pupilY + this.gazeY / 8, -1, 1);
    const pcx = g.cx + px * roomX;
    const pcy = vcy + py * roomY;
    parts.pupil.setAttribute("cx", pcx.toFixed(2));
    parts.pupil.setAttribute("cy", pcy.toFixed(2));
    parts.pupil.setAttribute("r", r.toFixed(2));
    parts.glint.style.display = r >= 4 ? "" : "none";
    parts.glint.setAttribute("x", String(Math.floor(pcx - r * 0.5)));
    parts.glint.setAttribute("y", String(Math.floor(pcy - r * 0.55)));
  }

  private drawMouth(cx: number, cy: number) {
    const my0 = Math.floor(cy + this.curL.h * 0.5);
    if (this.mouth >= 0.05) {
      const mh = 2 + Math.floor(this.mouth * 9);
      const mw = 20 + Math.floor(this.mouth * 8);
      let my = my0 + 4;
      if (my + mh > DH - 1) my = DH - 1 - mh;
      const x = cx - Math.trunc(mw / 2);
      Object.entries({ x, y: my, width: mw, height: mh, rx: Math.min(Math.trunc(mh / 2), 4) })
        .forEach(([k, v]) => this.mouthOuter.setAttribute(k, String(v)));
      this.mouthOuter.style.display = "";
      this.mouthInner.style.display = mh > 6 ? "" : "none";
      Object.entries({ x: x + 3, y: my + 2, width: mw - 6, height: Math.max(0, mh - 4), rx: 2 })
        .forEach(([k, v]) => this.mouthInner.setAttribute(k, String(v)));
      this.smirk.style.display = "none";
      return;
    }
    this.mouthOuter.style.display = "none";
    this.mouthInner.style.display = "none";
    this.smirk.style.display = "";
    const mw = 14;
    const my = Math.min(my0 + 6, DH - 4);
    const pts: string[] = [];
    for (let i = 0; i <= mw; i++) {
      const u = (i - mw * 0.5) / (mw * 0.5);
      const lift = this.smile > -0.5 ? (SMIRK * (u + 1)) * 0.5 : 0;
      pts.push(`${(cx - mw / 2 + i).toFixed(2)} ${(my + this.smile * (1 - u * u) - lift + 1).toFixed(2)}`);
    }
    this.smirk.setAttribute("points", pts.join(" "));
  }

  static frameMs = FRAME_MS;
}
