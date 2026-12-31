import { gsap } from "gsap";
import { capacitorCharge, reducedMotion } from "./time";

// Each project's completion is a charge level on its branch of the trace. The bar charges when the trace
// powers the project and drains if you scroll back above it. The readout always states the real figure
// (dim until powered), so the status is never misreported mid-animation.
export function initGauges() {
  for (const g of document.querySelectorAll<HTMLElement>(".gauge[data-charge]")) {
    const charge = Number(g.dataset.charge);
    const fill = g.querySelector<HTMLElement>(".gauge-fill")!;
    if (reducedMotion.matches) continue;

    const level = { v: 0 };
    const draw = () => (fill.style.transform = `scaleX(${level.v / 100})`);
    g.classList.add("is-armed");
    fill.style.width = "100%";
    fill.style.transformOrigin = "0 50%";
    draw();

    g.addEventListener("power", (e) => {
      const on = (e as CustomEvent<boolean>).detail;
      g.classList.toggle("is-live", on);
      gsap.to(level, on
        // Charging uses the capacitor curve; a full charge takes longer than a partial one, like a real cap.
        ? { v: charge, duration: 0.5 + charge / 100, delay: 0.18, ease: capacitorCharge, onUpdate: draw, overwrite: true }
        // "drain": power2.in. It starts slowly and then drops out of the way.
        : { v: 0, duration: 0.35, ease: "power2.in", onUpdate: draw, overwrite: true });
    });
  }
}
