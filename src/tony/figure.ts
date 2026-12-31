import { animate } from "motion";
import { SPRINGS, reducedMotion, spring, timeScale, track } from "../time";
import { TonyFace, type Emotion } from "./face";

// Figure coordinates come from the SVG's viewBox (0 0 400 540); hit zones are placed in those units.
const VB = { w: 400, h: 540 };

interface Zone {
  id: string;
  label: string;
  box: [number, number, number, number]; // x, y, w, h in viewBox units
  mood: Emotion;
  then?: Emotion;
  line: string;
  talk?: boolean;
}

// Every line here is Tony's own, from server/tony/personality.py and the face's state captions.
const ZONES: Zone[] = [
  { id: "hat", label: "Tony's fedora", box: [36, 22, 328, 104], mood: "happy", line: "Tony's here. Everything's under control. Probably." },
  { id: "brow-l", label: "Tony's left eyebrow", box: [100, 184, 86, 32], mood: "skeptical", line: "Is that so. Tell me more." },
  { id: "brow-r", label: "Tony's right eyebrow", box: [214, 184, 86, 32], mood: "skeptical", line: "Is that so. Tell me more." },
  { id: "eye-l", label: "Tony's left eye", box: [100, 216, 86, 80], mood: "surprised", then: "skeptical", line: "What are you lookin' at, huh? Do I look funny or somethin'?" },
  { id: "eye-r", label: "Tony's right eye", box: [214, 216, 86, 80], mood: "surprised", then: "skeptical", line: "What are you lookin' at, huh? Do I look funny or somethin'?" },
  { id: "mouth", label: "Tony's mouth", box: [150, 296, 100, 40], mood: "happy", line: "Ah, there he is. Come in, sit down. Whaddaya need?", talk: true },
  { id: "bow", label: "Tony's bowtie", box: [160, 402, 80, 44], mood: "excited", line: "Fuhgeddaboudit." },
];

export function initTony() {
  const stage = document.querySelector<HTMLElement>(".tony-stage");
  const faceRoot = stage?.querySelector<SVGGElement>("#tony-face");
  const caption = stage?.querySelector<SVGTextElement>("#tony-caption");
  const said = document.querySelector<HTMLElement>("#tony-said");
  const hat = stage?.querySelector<SVGGElement>("#tony-hat");
  const bow = stage?.querySelector<SVGGElement>("#tony-bow");
  const screen = stage?.querySelector<SVGRectElement>("#tony-screen");
  if (!stage || !faceRoot || !caption || !hat || !bow || !screen) return;

  const face = new TonyFace(faceRoot);
  const still = reducedMotion.matches;
  let active: Zone | null = null;
  let thenTimer = 0;
  let resetTimer = 0;
  let talkTimer = 0;

  // The device truncates long captions; here they wrap onto two lines inside the 40 px caption strip.
  const setCaption = (text: string) => {
    caption.replaceChildren();
    if (said) said.textContent = text;
    if (!text) return;
    const words = text.split(" ");
    const line = (t: string, dy: string) => {
      const s = document.createElementNS("http://www.w3.org/2000/svg", "tspan");
      s.setAttribute("x", "160");
      s.setAttribute("dy", dy);
      s.textContent = t;
      caption.append(s);
      return s;
    };
    const one = line(text, "0");
    if (one.getComputedTextLength() <= 300) return;
    caption.replaceChildren();
    let split = Math.ceil(words.length / 2);
    while (split < words.length - 1 && words.slice(0, split).join(" ").length < text.length / 2 - 4) split++;
    line(words.slice(0, split).join(" "), "-0.6em");
    line(words.slice(split).join(" "), "1.2em");
  };

  const hatTo = (on: boolean) =>
    track(animate(hat, { rotate: on ? -9 : 0, y: on ? -16 : 0 }, spring(SPRINGS.tip)));

  const wiggle = () => {
    if (still) return;
    // "flick": easeOut over 70 ms, a fast knock to one side. Then the underdamped spring swings it home.
    track(animate(bow, { rotate: 14 }, { duration: 0.07, ease: "easeOut" })).then(() =>
      track(animate(bow, { rotate: 0 }, spring(SPRINGS.wiggle))),
    );
  };

  const refresh = () => {
    if (still) {
      face.settle();
      face.render(performance.now());
    }
  };

  function enter(z: Zone) {
    if (active === z) return;
    clearTimeout(thenTimer);
    clearTimeout(resetTimer);
    clearTimeout(talkTimer);
    if (active?.id === "hat" && z.id !== "hat") hatTo(false);
    active = z;
    face.setEmotion(z.mood);
    face.setTalking(!!z.talk && !still);
    if (z.talk && !still) talkTimer = window.setTimeout(() => face.setTalking(false), 2600 / timeScale());
    if (z.then) thenTimer = window.setTimeout(() => { face.setEmotion(z.then!); refresh(); }, 800 / timeScale());
    if (z.id === "hat") hatTo(true);
    if (z.id === "bow") wiggle();
    setCaption(z.line);
    refresh();
  }

  function leave() {
    clearTimeout(thenTimer);
    clearTimeout(talkTimer);
    if (active?.id === "hat") hatTo(false);
    active = null;
    face.setTalking(false);
    face.setEmotion("curious");
    setCaption("I'm listenin'...");
    refresh();
  }

  function rest() {
    leave();
    face.setEmotion("neutral");
    setCaption("");
    refresh();
  }

  for (const z of ZONES) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "tony-hit";
    b.setAttribute("aria-label", z.label);
    const [x, y, w, h] = z.box;
    Object.assign(b.style, { left: `${(x / VB.w) * 100}%`, top: `${(y / VB.h) * 100}%`, width: `${(w / VB.w) * 100}%`, height: `${(h / VB.h) * 100}%` });
    b.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && enter(z));
    b.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && leave());
    b.addEventListener("focus", () => enter(z));
    b.addEventListener("blur", leave);
    // Touch has no hover: a tap plays the reaction, then Tony relaxes on his own.
    b.addEventListener("click", () => {
      if (active === z) active = null;
      enter(z);
      clearTimeout(resetTimer);
      resetTimer = window.setTimeout(rest, 3200 / timeScale());
    });
    stage.append(b);
  }

  stage.addEventListener("pointerenter", (e) => {
    if (e.pointerType === "mouse" && !active) {
      face.setEmotion("curious");
      setCaption("I'm listenin'...");
      refresh();
    }
  });
  stage.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && rest());

  // Pupils follow the pointer anywhere over Tony's project, measured from the centre of his screen.
  const area = stage.closest<HTMLElement>(".proj") ?? stage;
  area.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse") return;
    const r = screen.getBoundingClientRect();
    const nx = (e.clientX - (r.left + r.width / 2)) / (r.width * 0.9);
    const ny = (e.clientY - (r.top + r.height * 0.45)) / (r.height * 0.9);
    face.follow(nx, ny);
    if (still) refresh();
  });

  if (still) {
    face.idle = false;
    refresh();
    return;
  }

  // Frame loop, paused while Tony is off screen. Time is measured in the firmware's 30 fps frames.
  let last = performance.now();
  let raf = 0;
  const frame = (now: number) => {
    const t = Math.min(3, (now - last) / TonyFace.frameMs) * timeScale();
    last = now;
    face.step(now, t);
    face.render(now);
    raf = requestAnimationFrame(frame);
  };
  new IntersectionObserver(([entry]) => {
    cancelAnimationFrame(raf);
    if (entry.isIntersecting) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  }).observe(stage);
}
