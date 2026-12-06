(() => {
  "use strict";
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const body = document.body;

  function revealTargets(root) {
    if (reduce || !root || !("IntersectionObserver" in window)) return;
    root.querySelectorAll(".signal-eyebrow,#homeTitle,#homeIntro,.signal-actions,.signal-proof,.signal-visual,.public-final-cta,.community-question,.card,.social-post,.session-row,.box").forEach((el) => {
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

  // A restrained scroll-linked transition makes the public landing read as
  // one continuous story while preserving normal wheel and touch scrolling.
  const landing = document.getElementById("publicLanding");
  const storyHero = landing?.querySelector(".public-hero");
  const storyNext = landing?.querySelector(".public-how");
  const storyStage = landing?.querySelector(".public-story-stage");
  const storyStageCount = landing?.querySelector(".public-story-stage-count");
  const storyStageLabel = landing?.querySelector(".public-story-stage-label");
  const storyChapters = Array.from(landing?.querySelectorAll("[data-story-chapter]") || []);
  let storyFrame = 0;
  let activeStoryIndex = -1;
  function updateStoryScroll() {
    storyFrame = 0;
    if (reduce || !landing || landing.hidden || !storyHero || !storyNext) return;
    const heroRect = storyHero.getBoundingClientRect();
    const nextRect = storyNext.getBoundingClientRect();
    const heroProgress = Math.max(0, Math.min(1, -heroRect.top / Math.max(1, heroRect.height)));
    const nextProgress = Math.max(0, Math.min(1, (window.innerHeight - nextRect.top) / Math.max(1, nextRect.height * 0.72)));
    landing.style.setProperty("--story-exit", heroProgress.toFixed(3));
    landing.style.setProperty("--story-arrival", nextProgress.toFixed(3));
    const isSmallScreen = window.matchMedia("(max-width: 640px)").matches;
    landing.style.setProperty("--story-copy-y", `${-heroProgress * (isSmallScreen ? 12 : 22)}px`);
    landing.style.setProperty("--story-copy-scale", (1 - heroProgress * 0.012).toFixed(4));
    landing.style.setProperty("--story-copy-opacity", (1 - heroProgress * 0.28).toFixed(3));
    landing.style.setProperty("--story-visual-y", `${-heroProgress * (isSmallScreen ? 8 : 14)}px`);
    landing.style.setProperty("--story-visual-scale", (1 - heroProgress * (isSmallScreen ? 0.02 : 0.035)).toFixed(4));
    landing.style.setProperty("--story-visual-opacity", (1 - heroProgress * (isSmallScreen ? 0.14 : 0.2)).toFixed(3));
    landing.style.setProperty("--story-heading-y", `${(1 - nextProgress) * 20}px`);
    landing.style.setProperty("--story-heading-opacity", (0.35 + nextProgress * 0.65).toFixed(3));

    if (storyChapters.length) {
      const focusLine = window.innerHeight * 0.52;
      let nearestIndex = 0;
      let nearestDistance = Infinity;
      storyChapters.forEach((chapter, index) => {
        const rect = chapter.getBoundingClientRect();
        const distance = Math.abs(rect.top + rect.height * 0.5 - focusLine);
        if (distance < nearestDistance) { nearestDistance = distance; nearestIndex = index; }
      });
      if (nearestIndex !== activeStoryIndex) {
        activeStoryIndex = nearestIndex;
        storyChapters.forEach((chapter, index) => {
          const active = index === activeStoryIndex;
          chapter.classList.toggle("is-current", active);
          if (active) chapter.setAttribute("aria-current", "step");
          else chapter.removeAttribute("aria-current");
        });
        if (storyStage) storyStage.dataset.storyStep = String(nearestIndex + 1);
        if (storyStageCount) storyStageCount.textContent = `${String(nearestIndex + 1).padStart(2, "0")} / ${String(storyChapters.length).padStart(2, "0")}`;
        if (storyStageLabel) storyStageLabel.textContent = storyChapters[nearestIndex].dataset.storyLabel || "YOUR NEXT STEP";
      }
      const sectionTravel = Math.max(1, storyNext.offsetHeight - window.innerHeight * 0.72);
      const sectionProgress = Math.max(0, Math.min(1, (window.innerHeight * 0.72 - nextRect.top) / sectionTravel));
      landing.style.setProperty("--story-progress", sectionProgress.toFixed(3));
    }
  }
  function queueStoryScroll() {
    if (!storyFrame) storyFrame = requestAnimationFrame(updateStoryScroll);
  }
  window.addEventListener("scroll", queueStoryScroll, { passive: true });
  window.addEventListener("resize", queueStoryScroll, { passive: true });
  document.addEventListener("meridian:view-change", queueStoryScroll);
  document.addEventListener("meridian:public-mode-change", queueStoryScroll);
  requestAnimationFrame(updateStoryScroll);
})();
