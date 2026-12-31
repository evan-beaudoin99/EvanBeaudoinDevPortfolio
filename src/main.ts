import "./styles/main.css";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";
import { animate } from "motion";
import { initTrace } from "./trace";
import { SPRINGS, reducedMotion, setTimeScale, spring, timeScale, track } from "./time";

gsap.registerPlugin(ScrollTrigger);
ScrollTrigger.config({ ignoreMobileResize: true });

function initScroll() {
  if (reducedMotion.matches) return;
  // lerp 0.11: each frame closes 11% of the gap to the target scroll position. Smooth, but a flick of the
  // wheel still lands in well under half a second.
  const lenis = new Lenis({ lerp: 0.11, smoothWheel: true });
  lenis.on("scroll", ScrollTrigger.update);
  gsap.ticker.add((time) => lenis.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
}

// The red underline under the nav is one element whose position and width are animated between links
// (a FLIP-style layout animation on transform only), so it can be redirected mid-flight.
function initNav() {
  const wrap = document.querySelector<HTMLElement>(".nav-right");
  const ind = wrap?.querySelector<HTMLElement>(".nav-ind");
  if (!wrap || !ind) return;
  const links = [...wrap.querySelectorAll<HTMLAnchorElement>(".nav-links a")];
  const current = links.find((a) => a.getAttribute("aria-current") === "page");

  const place = (a: HTMLAnchorElement | undefined, instant: boolean) => {
    if (!a || a.offsetParent === null) {
      ind.classList.remove("is-ready");
      return;
    }
    const pad = parseFloat(getComputedStyle(a).paddingLeft);
    const x = a.getBoundingClientRect().left - wrap.getBoundingClientRect().left + pad;
    const w = a.getBoundingClientRect().width - pad * 2;
    ind.classList.add("is-ready");
    track(animate(ind, { x, scaleX: w }, instant ? { duration: 0 } : spring(SPRINGS.snap)));
  };

  place(current, true);
  for (const a of links) {
    a.addEventListener("pointerenter", () => place(a, false));
    a.addEventListener("focus", () => place(a, false));
  }
  wrap.addEventListener("pointerleave", () => place(current, false));
  wrap.addEventListener("focusout", (e) => {
    if (!wrap.contains(e.relatedTarget as Node)) place(current, false);
  });
  window.addEventListener("resize", () => place(current, true));
  document.fonts?.ready.then(() => place(current, true));
}

function initButtons() {
  for (const btn of document.querySelectorAll<HTMLElement>(".btn")) {
    const arr = btn.querySelector<HTMLElement>(".arr");
    if (!arr) continue;
    const dx = arr.textContent?.trim() === "↗" ? 2 : 4;
    const dy = dx === 2 ? -2 : 0;
    const go = (on: boolean) => track(animate(arr, { x: on ? dx : 0, y: on ? dy : 0 }, spring(SPRINGS.nudge)));
    btn.addEventListener("pointerenter", () => go(true));
    btn.addEventListener("pointerleave", () => go(false));
    btn.addEventListener("focus", () => go(true));
    btn.addEventListener("blur", () => go(false));
  }
}

// Photo slots: drop a file at the <img> src and it appears; until then the marked placeholder shows.
function initPhotos() {
  for (const img of document.querySelectorAll<HTMLImageElement>(".photo img")) {
    const hide = () => (img.hidden = true);
    if (img.complete && img.naturalWidth === 0) hide();
    img.addEventListener("error", hide);
  }
}

// Hidden: Shift+S (or ?slowmo in the URL) runs every animation at 10% speed for reviewing motion.
function initSlowmo() {
  let badge: HTMLElement | null = null;
  const toggle = () => {
    const slow = timeScale() === 1;
    setTimeScale(slow ? 0.1 : 1);
    if (slow) {
      badge = document.createElement("div");
      badge.className = "slowmo-badge";
      badge.textContent = "MOTION ×0.10 · SHIFT+S";
      document.body.append(badge);
    } else {
      badge?.remove();
    }
  };
  window.addEventListener("keydown", (e) => {
    if (e.key === "S" && e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey) toggle();
  });
  if (new URLSearchParams(location.search).has("slowmo")) toggle();
}

export function boot(page?: () => void) {
  initScroll();
  initNav();
  initButtons();
  initPhotos();
  initSlowmo();
  page?.();
  initTrace();
}
