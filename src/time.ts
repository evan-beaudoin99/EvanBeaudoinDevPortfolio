import { gsap } from "gsap";

export const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

/*
 * Springs are specified the SwiftUI way and converted for Motion (mass = 1):
 *   response = period of the undamped oscillation, in seconds (lower = faster)
 *   damping  = damping ratio (1 = critically damped, no overshoot; < 1 overshoots)
 *   stiffness = (2π / response)²,  damping coefficient = 4π · ratio / response
 */
export interface SpringSpec {
  response: number;
  damping: number;
}

export const SPRINGS = {
  // Nav indicator: quick and almost flat, so it keeps up with a moving pointer without wobbling.
  snap: { response: 0.3, damping: 0.86 },
  // Button arrow: critically damped. A nudge, never a bounce.
  nudge: { response: 0.22, damping: 1 },
  // Tony tipping his fedora: one visible overshoot, then settles like a hat with some weight.
  tip: { response: 0.45, damping: 0.55 },
  // Tony's bowtie: underdamped, several swings before it comes to rest.
  wiggle: { response: 0.32, damping: 0.22 },
  // Review carousel: rides to the next review and stops dead, like a bike on well-set brakes.
  roll: { response: 0.55, damping: 1 },
} satisfies Record<string, SpringSpec>;

export function spring({ response, damping }: SpringSpec) {
  if (reducedMotion.matches) return { duration: 0 };
  return {
    type: "spring" as const,
    stiffness: (2 * Math.PI / response) ** 2,
    damping: (4 * Math.PI * damping) / response,
    mass: 1,
  };
}

// "capacitor charge": 1 − e^(−t/τ), normalised to end at exactly 1. Fast rise, long settle, like a cap on an RC
// circuit filling up. Used for every charge-level readout.
const TAU = 4.5;
export const capacitorCharge = (t: number) => (1 - Math.exp(-TAU * t)) / (1 - Math.exp(-TAU));

/* Global time scale for reviewing motion (Shift+S or ?slowmo toggles 10%). Reaches GSAP, Motion, CSS
   transitions (through --slow) and Tony's own frame loop. */
interface Speedable {
  speed: number;
}
let scale = 1;
const live = new Set<Speedable>();
const listeners = new Set<(s: number) => void>();

export const timeScale = () => scale;

export function track<T extends Speedable>(controls: T): T {
  controls.speed = scale;
  if (live.size > 64) live.clear();
  live.add(controls);
  return controls;
}

export function onTimeScale(fn: (s: number) => void) {
  listeners.add(fn);
}

export function setTimeScale(s: number) {
  scale = s;
  gsap.globalTimeline.timeScale(s);
  document.documentElement.style.setProperty("--slow", String(1 / s));
  for (const c of live) c.speed = s;
  for (const fn of listeners) fn(s);
}
