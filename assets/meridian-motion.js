(() => {
  "use strict";
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const body = document.body;

  function revealTargets(root) {
    if (reduce || !root || !("IntersectionObserver" in window)) return;
    root.querySelectorAll(".signal-eyebrow,#homeTitle,#homeIntro,.signal-actions,.signal-proof,.signal-visual,.community-question,.card,.social-post,.session-row,.box").forEach((el) => {
      if (el.dataset.motionObserved) return;
      el.dataset.motionObserved = "1";
      el.classList.add("motion-target");
      if (el.id === "homeTitle") el.classList.add("motion-word");
      motionObserver.observe(el);
    });
  }

  let motionObserver;
  if (!reduce && "IntersectionObserver" in window) {
    body.classList.add("motion-ready");
    motionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("motion-in");
        motionObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -5% 0px" });
    revealTargets(document);
    new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
      if (node.nodeType === 1) revealTargets(node.matches?.(".community-question,.card,.social-post,.session-row,.box") ? node.parentElement || node : node);
    }))).observe(document.getElementById("top") || document.body, { childList: true, subtree: true });
  }

  // The app switches between hidden [data-v] views without a page reload.
  // A heading observed while its view is hidden may never get an intersecting
  // entry, so explicitly reveal the Find heading after its route is shown.
  function revealFindHeading() {
    if (!document.querySelector('[data-v~="home"]:not([hidden])')) return;
    ["homeTitle", "homeIntro"].forEach((id) => {
      const element = document.getElementById(id);
      if (!element || !element.getClientRects().length) return;
      element.classList.add("motion-in");
      motionObserver?.unobserve(element);
    });
  }
  document.addEventListener("meridian:view-change", (event) => {
    if (event.detail?.route === "home") requestAnimationFrame(revealFindHeading);
  });
  requestAnimationFrame(revealFindHeading);
})();
