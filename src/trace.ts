import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { reducedMotion } from "./time";

/*
 * The signal trace: one copper route down the left gutter, through a pad at every [data-node].
 * It draws itself as you scroll; when the tip reaches a pad the pad lights, its branch lights, and the
 * node's section gets .is-on. Nodes also receive a "power" CustomEvent (detail: boolean) so other modules
 * (the charge gauges) can react. Content is never hidden: without JS the page is simply unpowered.
 */

const NS = "http://www.w3.org/2000/svg";
const ENTRY = 18; // straight run into each pad after a 45° jog, so bends never land on a pad
const PAD_R = 5;
const SPARK_SPEED = 300; // px/s along the wire for the load-time current pulse
const SPARK_TAIL = [
  { cls: "spark-halo", len: 70 },
  { cls: "spark-tail", len: 150 },
  { cls: "spark-core", len: 34 },
];
const BRANCH_SPARK = 28;

interface Pt {
  x: number;
  y: number;
}
interface TraceNode {
  el: HTMLElement;
  host: HTMLElement | null;
  pt: Pt;
  len: number;
  on: boolean;
  pad: SVGCircleElement;
  branch: SVGPathElement;
  branchLive: SVGPathElement;
  branchSpark: SVGPathElement;
  branchLen: number;
  zapped: boolean;
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

export function initTrace() {
  const els = [...document.querySelectorAll<HTMLElement>("[data-node]")];
  if (!els.length) return;

  const svg = svgEl("svg", { class: "trace", "aria-hidden": "true", focusable: "false" });
  const ghost = svgEl("path", { class: "ghost" });
  const live = svgEl("path", { class: "live" });
  const branches = svgEl("g");
  const pads = svgEl("g");
  const gnd = svgEl("path", { class: "gnd" });
  const head = svgEl("circle", { class: "head", r: 3 });
  const sparks = svgEl("g", { class: "sparks" });
  const sparkTail = SPARK_TAIL.map((t) => ({ ...t, path: svgEl("path", { class: t.cls }) }));
  const sparkGlow = svgEl("circle", { class: "spark-glow", r: 7 });
  const sparkDot = svgEl("circle", { class: "spark-dot", r: 2.6 });
  sparks.append(...sparkTail.map((t) => t.path), sparkGlow, sparkDot);
  svg.append(ghost, branches, live, gnd, pads, sparks, head);
  document.body.prepend(svg);

  const nodes: TraceNode[] = els.map((el) => {
    const pad = svgEl("circle", { class: "pad", r: PAD_R });
    const branch = svgEl("path", { class: "branch" });
    const branchLive = svgEl("path", { class: "branch-live" });
    const branchSpark = svgEl("path", { class: "spark-branch" });
    branches.append(branch, branchLive);
    sparks.prepend(branchSpark);
    pads.append(pad, svgEl("circle", { class: "drill", r: 1.6 }));
    return {
      el,
      host: el.closest<HTMLElement>(".sec, .foot"),
      pt: { x: 0, y: 0 },
      len: 0,
      on: false,
      pad,
      branch,
      branchLive,
      branchSpark,
      branchLen: 0,
      zapped: false,
    };
  });

  let pts: Pt[] = [];
  let cum: number[] = [];
  let total = 0;
  let scale = 1; // scroll pixels per layout pixel (<html> has CSS zoom)
  const state = { drawn: 0 };
  const spark = { h: -1 };
  let ready = false;

  function layout() {
    const root = document.documentElement;
    const css = getComputedStyle(root);
    const laneA = parseFloat(css.getPropertyValue("--lane-a"));
    const laneB = parseFloat(css.getPropertyValue("--lane-b"));
    const bus = parseFloat(css.getPropertyValue("--bus"));
    const wrap = document.querySelector<HTMLElement>("main .wrap")!;
    // Size from the body, never from the root's scrollHeight: that includes this svg, so the page could only grow.
    // Positions are measured from the body's corner, which holds at any scroll offset and under the CSS zoom.
    const page = document.body.getBoundingClientRect();
    const docH = Math.ceil(page.height);
    const docW = Math.floor(page.width);
    scale = root.clientWidth / page.width || 1;
    const wrapLeft = wrap.getBoundingClientRect().left - page.left;
    svg.setAttribute("width", String(docW));
    svg.setAttribute("height", String(docH));
    svg.setAttribute("viewBox", `0 0 ${docW} ${docH}`);

    const navH = document.querySelector(".nav")?.getBoundingClientRect().height ?? 0;
    const start: Pt = { x: wrapLeft + laneA, y: navH + 16 };
    pts = [start];
    let prev = start;

    nodes.forEach((n, i) => {
      const r = n.el.getBoundingClientRect();
      const isGauge = n.el.classList.contains("gauge");
      const y = Math.round(r.top - page.top + (isGauge ? r.height / 2 : 0)) + 0.5;
      const lane = n.el.dataset.lane === "b" ? laneB : n.el.dataset.lane === "a" ? laneA : i % 2 ? laneB : laneA;
      const x = Math.round(wrapLeft + lane) + 0.5;
      const dx = Math.abs(x - prev.x);
      if (dx > 0.5) {
        const bendStart = Math.max(prev.y, y - ENTRY - dx);
        const bendEnd = Math.min(y - ENTRY, bendStart + dx);
        pts.push({ x: prev.x, y: bendStart }, { x, y: bendEnd });
      }
      n.pt = { x, y };
      pts.push(n.pt);
      prev = n.pt;

      // Branch: from the pad, right, into the content edge (section rule) or the gauge track.
      const target = isGauge ? n.el.querySelector(".gauge-track")!.getBoundingClientRect().left - page.left : wrapLeft + bus;
      const bx = Math.round(target);
      n.branchLen = Math.max(0, bx - x - PAD_R);
      const d = `M${x + PAD_R} ${y}H${bx}`;
      n.branch.setAttribute("d", d);
      n.branchLive.setAttribute("d", d);
      n.branchSpark.setAttribute("d", d);
      n.branchSpark.style.strokeDasharray = `${BRANCH_SPARK} ${n.branchLen + BRANCH_SPARK}`;
      n.branchLive.style.strokeDasharray = `${n.branchLen} ${n.branchLen}`;
      n.branchLive.style.strokeDashoffset = n.on ? "0" : String(n.branchLen);
      n.pad.setAttribute("cx", String(x));
      n.pad.setAttribute("cy", String(y));
      const drill = n.pad.nextElementSibling!;
      drill.setAttribute("cx", String(x));
      drill.setAttribute("cy", String(y));
    });

    // Terminate in a ground symbol under the last pad.
    const last = pts[pts.length - 1];
    const gy = last.y + 26;
    pts.push({ x: last.x, y: gy });
    gnd.setAttribute("d", `M${last.x - 9} ${gy}h18M${last.x - 6} ${gy + 5}h12M${last.x - 3} ${gy + 10}h6`);

    cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
    total = cum[cum.length - 1];
    nodes.forEach((n) => (n.len = cum[pts.indexOf(n.pt)]));

    const d = "M" + pts.map((p) => `${p.x} ${p.y}`).join("L");
    ghost.setAttribute("d", d);
    live.setAttribute("d", d);
    live.style.strokeDasharray = `${total} ${total}`;
    for (const t of sparkTail) {
      t.path.setAttribute("d", d);
      t.path.style.strokeDasharray = `${t.len} ${total + t.len}`;
    }
    render();
    renderSpark();
  }

  // The path only ever moves down, so y maps to length with one pass over the segments.
  function lengthAtY(y: number) {
    if (y <= pts[0].y) return 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      if (y <= b.y) {
        const f = b.y === a.y ? 1 : (y - a.y) / (b.y - a.y);
        return cum[i - 1] + f * (cum[i] - cum[i - 1]);
      }
    }
    return total;
  }

  function pointAt(len: number): Pt {
    for (let i = 1; i < cum.length; i++) {
      if (len <= cum[i]) {
        const f = (len - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
        return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * f, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * f };
      }
    }
    return pts[pts.length - 1];
  }

  function setPower(n: TraceNode, on: boolean) {
    if (n.on === on) return;
    n.on = on;
    n.pad.classList.toggle("is-on", on);
    n.branchLive.style.strokeDashoffset = on ? "0" : String(n.branchLen);
    n.host?.classList.toggle("is-on", on);
    if (n.el.dataset.node === "end") gnd.classList.toggle("is-on", on);
    n.el.dispatchEvent(new CustomEvent("power", { detail: on }));
  }

  function render() {
    const drawn = Math.min(state.drawn, total);
    live.style.strokeDashoffset = String(total - drawn);
    const p = pointAt(drawn);
    head.setAttribute("cx", String(p.x));
    head.setAttribute("cy", String(p.y));
    head.style.opacity = drawn > 1 && drawn < total - 1 ? "1" : "0";
    for (const n of nodes) setPower(n, drawn >= n.len - 0.5);
  }

  // The current pulse: a bright head with a fading tail, made of dashes of different lengths that all end at
  // the head position h. Each dash's gap is longer than the path, so only one copy is ever visible.
  function renderSpark() {
    const active = spark.h >= 0;
    sparks.style.opacity = active ? "1" : "0";
    if (!active) return;
    for (const t of sparkTail) t.path.style.strokeDashoffset = String(t.len - spark.h);
    const p = pointAt(Math.min(spark.h, total));
    const vis = spark.h <= total ? "visible" : "hidden";
    for (const c of [sparkGlow, sparkDot]) {
      c.setAttribute("cx", String(p.x));
      c.setAttribute("cy", String(p.y));
      c.style.visibility = vis;
    }
    for (const n of nodes) if (!n.zapped && spark.h >= n.len) zap(n);
    if (spark.h >= total) flash(gnd);
  }

  function flash(el: Element) {
    if (el.classList.contains("is-zap")) return;
    el.classList.add("is-zap");
    gsap.delayedCall(0.18, () => el.classList.remove("is-zap"));
  }

  // As the pulse passes a pad, the pad flashes and a short spark runs out along its branch.
  function zap(n: TraceNode) {
    n.zapped = true;
    flash(n.pad);
    if (n.branchLen < 1) return;
    // "current": linear. Electricity doesn't ease; it arrives at the speed of the wire.
    gsap.fromTo(
      n.branchSpark,
      { strokeDashoffset: BRANCH_SPARK, opacity: 1 },
      { strokeDashoffset: -n.branchLen, duration: (n.branchLen + BRANCH_SPARK) / SPARK_SPEED, ease: "none", overwrite: true,
        onComplete: () => gsap.set(n.branchSpark, { opacity: 0 }) },
    );
  }

  function runSpark(delay = 0) {
    for (const n of nodes) n.zapped = false;
    const tail = Math.max(...SPARK_TAIL.map((t) => t.len));
    // "current": linear, constant speed down the whole route, so a long page takes proportionally longer.
    gsap.fromTo(
      spark,
      { h: 0 },
      { h: total + tail, duration: (total + tail) / SPARK_SPEED, delay, ease: "none", overwrite: true,
        onUpdate: renderSpark, onComplete: () => { spark.h = -1; renderSpark(); } },
    );
  }

  // Where the tip should be: it rides from 30% down the viewport at the top of the page to 80% at the
  // bottom, so the first section is lit on load and the footer's pad is reachable at max scroll.
  function target(progress: number) {
    const tipY = (window.scrollY + window.innerHeight * (0.3 + 0.5 * progress)) / scale;
    return progress > 0.999 ? total : lengthAtY(tipY);
  }

  // "chase": power3.out. The tip lags the scroll slightly and settles, like a signal catching up.
  const chase = gsap.quickTo(state, "drawn", { duration: 0.45, ease: "power3.out", onUpdate: render });

  layout();

  if (reducedMotion.matches) {
    state.drawn = total;
    render();
    const relayout = () => {
      layout();
      state.drawn = total;
      render();
    };
    new ResizeObserver(relayout).observe(document.body);
    return;
  }

  // Collapse the svg while ScrollTrigger measures, so a stale height can't inflate the "max" scroll. onRefresh restores it.
  ScrollTrigger.addEventListener("refreshInit", () => svg.setAttribute("height", "0"));
  const st = ScrollTrigger.create({
    start: 0,
    end: "max",
    onUpdate: (self) => ready && chase(target(self.progress)),
    onRefresh: () => {
      layout();
      if (ready) chase(target(st.progress));
    },
  });

  // Power-on: draw from the source pad to the resting tip. "boot": power2.inOut, a deliberate start and
  // a soft landing, the only time the trace moves without being scrolled.
  gsap.to(state, {
    drawn: target(st.progress),
    duration: 1.1,
    delay: 0.15,
    ease: "power2.inOut",
    onUpdate: render,
    onComplete: () => {
      ready = true;
      chase(target(st.progress));
    },
  });

  // Every load sends a pulse of current through the wiring ahead of the red power-on draw, including when
  // the page comes back from the back/forward cache.
  runSpark(0.1);
  window.addEventListener("pageshow", (e) => e.persisted && runSpark(0.1));

  let pending = 0;
  new ResizeObserver(() => {
    cancelAnimationFrame(pending);
    pending = requestAnimationFrame(() => ScrollTrigger.refresh());
  }).observe(document.body);
}
