import React from "react";
import { createRoot } from "react-dom/client";
import { PredictiveArcCanvas } from "@designcodeio/threeui/components/PredictiveArcCanvas";
import { StructureFlowCollection } from "@designcodeio/threeui/components/StructureFlowCollection";
import "@designcodeio/threeui/style.css";

let predictiveRoot = null;
let dimensionalRoot = null;

function syncPublicEffects() {
  const publicMode = document.body.classList.contains("public-mode")
    && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderDimensionalField = publicMode && window.matchMedia("(min-width: 761px)").matches;
  const mount = document.getElementById("meridianPredictiveArc");
  const dimensionalMount = document.getElementById("meridianDimensionalField");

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
    if (renderDimensionalField && dimensionalMount && !dimensionalRoot) {
      dimensionalRoot = createRoot(dimensionalMount);
      dimensionalRoot.render(
        React.createElement(StructureFlowCollection, {
          variant: "dimensional-field",
          hue: 0,
          saturation: 1.0,
          brightness: 1.0,
          trackPointerHover: true,
        }),
      );
    }
    if (!renderDimensionalField && dimensionalRoot) {
      dimensionalRoot.unmount();
      dimensionalRoot = null;
    }
    return;
  }

  if (predictiveRoot) {
    predictiveRoot.unmount();
    predictiveRoot = null;
  }
  if (dimensionalRoot) {
    dimensionalRoot.unmount();
    dimensionalRoot = null;
  }
}

const schedulePublicEffects = () => requestAnimationFrame(syncPublicEffects);
document.addEventListener("meridian:public-mode-change", schedulePublicEffects);
window.addEventListener("resize", schedulePublicEffects, { passive: true });
requestAnimationFrame(syncPublicEffects);
