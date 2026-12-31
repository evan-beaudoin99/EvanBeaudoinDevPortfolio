import { animate } from "motion";
import { SPRINGS, spring, track } from "./time";

/*
 * Review carousel, same design as barrhavenrepair.com/reviews. The rail is a native scroll-snap list, so touch
 * swipes, trackpads and no-JS all work. Its scroll position is the single source of truth: the card tilt, the
 * bike on the slider and the counter are all derived from it, and every control just moves the scroll position.
 */

const BIKE = 72; // px, width of the bike and of the slider's thumb (see .rv-slider)
const WHEEL_R = 13; // px, so the wheels turn exactly as far as the bike travels

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

// <html> has CSS zoom. Pointer events report screen pixels, but getBoundingClientRect and scrollLeft may be in
// pre-zoom pixels depending on the browser. This is the measured ratio between the two (1 where they agree).
const pointerScale = () => {
  const root = document.documentElement;
  return root.clientWidth / root.getBoundingClientRect().width || 1;
};

export function initReviews() {
  const root = document.querySelector<HTMLElement>(".reviews");
  const rail = root?.querySelector<HTMLElement>(".rv-rail");
  const ride = root?.querySelector<HTMLElement>(".rv-ride");
  const count = root?.querySelector<HTMLElement>(".rv-count");
  if (!root || !rail || !ride || !count) return;

  const road = ride.querySelector<HTMLElement>(".rv-road")!;
  const bike = ride.querySelector<HTMLElement>(".rv-bike")!;
  const wheels = [...bike.querySelectorAll<SVGGElement>(".w")];
  const slider = ride.querySelector<HTMLInputElement>(".rv-slider")!;
  const prev = ride.querySelector<HTMLButtonElement>(".rv-prev")!;
  const next = ride.querySelector<HTMLButtonElement>(".rv-next")!;
  const cards = [...rail.querySelectorAll<HTMLElement>(".rv-card")];
  const last = cards.length - 1;
  slider.max = String(last);
  ride.hidden = false;
  root.classList.add("is-live");

  let index = -1;
  let anim: { stop(): void } | null = null;
  let target: number | null = null;
  let held = false; // the slider is being dragged, so its value belongs to the user

  const step = () => cards[1].offsetLeft - cards[0].offsetLeft;
  const progress = () => clamp(rail.scrollLeft / step(), 0, last);

  function setOpen(card: HTMLElement, open: boolean) {
    const more = card.querySelector<HTMLButtonElement>(".rv-more")!;
    card.classList.toggle("is-open", open);
    more.setAttribute("aria-expanded", String(open));
    more.textContent = open ? "Show less" : "Read full review";
  }

  function render() {
    const p = progress();
    cards.forEach((card, k) => {
      const o = clamp(k - p, -1, 1);
      card.style.setProperty("--o", o.toFixed(3));
      card.style.setProperty("--d", Math.abs(o).toFixed(3));
    });
    const x = (p / last) * (road.clientWidth - BIKE);
    bike.style.transform = `translateX(${x.toFixed(2)}px)`;
    for (const w of wheels) w.style.transform = `rotate(${(x / WHEEL_R).toFixed(3)}rad)`;

    const i = Math.round(p);
    if (target === null && !held) slider.value = String(i);
    if (i === index) return;
    if (index >= 0) setOpen(cards[index], false);
    index = i;
    prev.setAttribute("aria-disabled", String(i === 0));
    next.setAttribute("aria-disabled", String(i === last));
    slider.setAttribute("aria-valuetext", `Review ${i + 1} of ${cards.length}, by ${cards[i].dataset.name}`);
    count!.innerHTML = `<span class="sr-only">Review </span>${i + 1} of ${cards.length}<span class="sr-only">, by ${cards[i].dataset.name}</span>`;
  }

  // Snapping fights any scripted scroll, so it is off while we drive the rail and back on once it lands.
  function halt() {
    anim?.stop();
    anim = null;
    target = null;
  }
  // Where we are headed, so quick repeated presses each count instead of restarting from the card in view.
  const heading = () => target ?? index;
  function grab() {
    halt();
    rail!.style.scrollSnapType = "none";
  }
  function go(i: number) {
    grab();
    target = clamp(i, 0, last);
    slider.value = String(target);
    const to = target * step();
    anim = track(
      animate(rail!.scrollLeft, to, {
        ...spring(SPRINGS.roll),
        onUpdate: (v) => (rail!.scrollLeft = v),
        onComplete: () => {
          rail!.scrollLeft = to;
          rail!.style.scrollSnapType = "";
          anim = null;
          target = null;
        },
      }),
    );
  }

  // Let go more than 12% of the way to a neighbour and it carries on to it; less than that and it falls back.
  function settle(from: number) {
    const p = progress();
    const moved = p - from;
    go(Math.abs(moved) < 0.12 ? Math.round(p) : moved > 0 ? Math.ceil(p) : Math.floor(p));
  }

  prev.addEventListener("click", () => go(heading() - 1));
  next.addEventListener("click", () => go(heading() + 1));
  slider.addEventListener("pointerdown", () => (held = true));
  for (const type of ["pointerup", "pointercancel"]) slider.addEventListener(type, () => (held = false));
  slider.addEventListener("input", () => go(Number(slider.value)));
  rail.addEventListener("scroll", render, { passive: true });
  rail.addEventListener("keydown", (e) => {
    if (e.target !== rail) return;
    const to = { ArrowLeft: heading() - 1, ArrowRight: heading() + 1, Home: 0, End: last }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    go(to);
  });

  // A touch or wheel on the rail takes over from any running animation; the browser does the rest.
  const handOver = () => {
    if (!anim) return;
    halt();
    rail.style.scrollSnapType = "";
  };
  rail.addEventListener("touchstart", handOver, { passive: true });
  rail.addEventListener("wheel", (e) => Math.abs(e.deltaX) > Math.abs(e.deltaY) && handOver(), { passive: true });

  // Mouse drag on the cards (touch already scrolls natively).
  let dragged = false;
  rail.addEventListener("pointerdown", (e) => {
    dragged = false;
    if (e.pointerType !== "mouse" || e.button !== 0 || (e.target as Element).closest("button, a")) return;
    const x0 = e.clientX;
    const s0 = rail.scrollLeft;
    const from = Math.round(progress());
    const scale = pointerScale();
    let dragging = false;
    const move = (m: PointerEvent) => {
      const dx = (m.clientX - x0) / scale;
      if (!dragging) {
        if (Math.abs(dx) < 6) return;
        dragging = dragged = true;
        grab();
        rail.setPointerCapture(e.pointerId);
        rail.classList.add("is-drag");
        getSelection()?.removeAllRanges();
      }
      rail.scrollLeft = s0 - dx;
    };
    const up = () => {
      rail.removeEventListener("pointermove", move);
      rail.removeEventListener("pointerup", up);
      rail.removeEventListener("pointercancel", up);
      rail.classList.remove("is-drag");
      if (dragging) settle(from);
    };
    rail.addEventListener("pointermove", move);
    rail.addEventListener("pointerup", up);
    rail.addEventListener("pointercancel", up);
  });

  cards.forEach((card, i) => {
    card.querySelector(".rv-more")!.addEventListener("click", () => setOpen(card, !card.classList.contains("is-open")));
    // A click on a card at the side brings it to the centre, rather than pressing whatever is under the pointer.
    card.addEventListener(
      "click",
      (e) => {
        if (!dragged && i === index) return;
        e.preventDefault();
        e.stopPropagation();
        if (!dragged) go(i);
      },
      true,
    );
  });

  // On resize: keep the same review in view, and only offer "Read full review" where the text is really cut off.
  let width = 0;
  new ResizeObserver(() => {
    if (rail.clientWidth === width) return;
    width = rail.clientWidth;
    halt();
    rail.style.scrollSnapType = "";
    rail.scrollLeft = Math.max(0, index) * step();
    for (const card of cards) {
      setOpen(card, false);
      const text = card.querySelector<HTMLElement>(".rv-text")!;
      const cut = text.scrollHeight > text.clientHeight + 2;
      card.classList.toggle("is-cut", cut);
      card.querySelector<HTMLElement>(".rv-more")!.hidden = !cut;
    }
    render();
  }).observe(rail);

  render();
}
