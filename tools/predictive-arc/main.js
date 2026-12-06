import React from "react";
import { createRoot } from "react-dom/client";
import { PredictiveArcCanvas } from "@designcodeio/threeui/components/PredictiveArcCanvas";
import { StructureFlowCollection } from "@designcodeio/threeui/components/StructureFlowCollection";
import "@designcodeio/threeui/style.css";

const mount = document.getElementById("meridianPredictiveArc");

if (mount) {
  createRoot(mount).render(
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

const dimensionalMount = document.getElementById("meridianDimensionalField");

if (dimensionalMount) {
  createRoot(dimensionalMount).render(
    React.createElement(StructureFlowCollection, {
      variant: "dimensional-field",
      hue: 0,
      saturation: 1.0,
      brightness: 1.0,
      trackPointerHover: true,
    }),
  );
}
