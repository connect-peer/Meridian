/* Lightweight proximity motion for the Meridian page dock. */
(function () {
  "use strict";
  var dock = document.querySelector(".meridian-top-dock");
  if (!dock || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  var items = Array.prototype.slice.call(dock.querySelectorAll("[data-dock-item]"));
  var frame = 0, point = null;
  function update() {
    frame = 0;
    if (!point) return;
    items.forEach(function (item) {
      var rect = item.getBoundingClientRect();
      var cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      var distance = Math.hypot(point.x - cx, point.y - cy);
      var strength = Math.max(0, 1 - distance / 122);
      item.style.setProperty("--dock-grow", (17 * strength).toFixed(1) + "px");
      item.style.setProperty("--dock-height-grow", (8 * strength).toFixed(1) + "px");
      item.style.setProperty("--dock-lift", (3.5 * strength).toFixed(1) + "px");
      item.style.setProperty("--dock-scale", (1 + .045 * strength).toFixed(3));
    });
  }
  dock.addEventListener("pointermove", function (event) {
    if (event.pointerType === "touch") return;
    point = { x: event.clientX, y: event.clientY };
    if (!frame) frame = requestAnimationFrame(update);
  }, { passive: true });
  dock.addEventListener("pointerleave", function () {
    point = null;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    items.forEach(function (item) {
      item.style.setProperty("--dock-grow", "0px");
      item.style.setProperty("--dock-height-grow", "0px");
      item.style.setProperty("--dock-lift", "0px");
      item.style.setProperty("--dock-scale", "1");
    });
  });
})();
