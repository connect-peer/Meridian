import React from "react";
import { createRoot } from "react-dom/client";
import { PredictiveArcCanvas } from "@designcodeio/threeui/components/PredictiveArcCanvas";
import "@designcodeio/threeui/style.css";

let predictiveRoot = null;

function syncPublicEffects() {
  const publicMode = document.body.classList.contains("public-mode")
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mount = document.getElementById("meridianPredictiveArc");

  if (publicMode) {
    if (mount && !predictiveRoot) {
      predictiveRoot = createRoot(mount);
      predictiveRoot.render(
        React.createElement(
          "div",
          { className: "shader-frame" },
          React.createElement(PredictiveArcCanvas, {
            variant: "predictive",
            mode: "dark",
            speed: 1.0,
            hue: 0,
            saturation: 1.0,
            brightness: 1.0,
          }),
        ),
      );
    }
    return;
  }

  if (predictiveRoot) {
    predictiveRoot.unmount();
    predictiveRoot = null;
  }
}

const schedulePublicEffects = () => requestAnimationFrame(syncPublicEffects);
document.addEventListener("meridian:public-mode-change", schedulePublicEffects);
window.addEventListener("resize", schedulePublicEffects, { passive: true });
requestAnimationFrame(syncPublicEffects);
