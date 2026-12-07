(() => {
  "use strict";
  const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const body = document.body;

  function revealTargets(root) {
    if (reduce || !root || !("IntersectionObserver" in window)) return;
    root.querySelectorAll(".signal-eyebrow,#homeTitle,#homeIntro,.signal-actions,.signal-proof,.signal-visual,.public-final-cta,.community-question,.card,.social-post,.session-row,.box,.rep").forEach((el) => {
      if (el.dataset.motionObserved) return;
      el.dataset.motionObserved = "1";
      el.classList.add("motion-target");
      if (el.id === "homeTitle") el.classList.add("motion-word");
      motionObserver.observe(el);
    });
  }

  let motionObserver;
  let discoveryObserver;
  let journeyObserver;
  function observeStoryTargets(root) {
    if (reduce || !root || !("IntersectionObserver" in window)) return;
    const includeRoot = (selector) => [...(root.matches?.(selector) ? [root] : []), ...root.querySelectorAll(selector)];
    includeRoot(".grid .card,.meridian-match-card").forEach((card) => {
      if (card.dataset.discoveryStoryObserved) return;
      card.dataset.discoveryStoryObserved = "1";
      discoveryObserver.observe(card);
    });
    includeRoot("[data-journey-stage]").forEach((stage) => {
      if (stage.dataset.journeyStoryObserved) return;
      stage.dataset.journeyStoryObserved = "1";
      journeyObserver.observe(stage);
    });
  }
  if (!reduce && "IntersectionObserver" in window) {
    body.classList.add("motion-ready");
    motionObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("motion-in");
        motionObserver.unobserve(entry.target);
      });
    }, { threshold: 0.12, rootMargin: "0px 0px -5% 0px" });
    discoveryObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
      entry.target.classList.toggle("is-story-current", entry.isIntersecting);
    }), { threshold: 0.45, rootMargin: "-28% 0px -28% 0px" });
    journeyObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        const stage = entry.target, list = stage.closest("[data-journey-story]");
        if (!list) return;
        stage.classList.toggle("is-story-current", entry.isIntersecting);
        if (entry.isIntersecting) {
          stage.setAttribute("aria-current", "step");
          const index = Number(stage.dataset.journeyIndex || 0);
          const count = list.querySelectorAll("[data-journey-stage]").length;
          list.style.setProperty("--journey-progress", `${count > 1 ? (index / (count - 1)) * 100 : 100}%`);
          const current = list.closest(".mentor-journey-story")?.querySelector("[data-journey-current]");
          if (current && current.dataset.currentIndex !== String(index)) {
            current.dataset.currentIndex = String(index);
            const title = stage.querySelector("b"), detail = stage.querySelector(".muted") || stage.querySelector("p");
            const countLabel = current.querySelector("[data-current-count]");
            if (countLabel) countLabel.textContent = `CURRENT BEARING · ${String(index + 1).padStart(2, "0")} / ${String(count).padStart(2, "0")}`;
            const titleLabel = current.querySelector("[data-current-title]");
            if (titleLabel) titleLabel.textContent = title?.textContent || "Journey stages not shared yet";
            const detailLabel = current.querySelector("[data-current-detail]");
            if (detailLabel) detailLabel.textContent = detail?.textContent || "A milestone in this Mentor’s path.";
          }
        } else stage.removeAttribute("aria-current");
      });
    }, { threshold: 0.35, rootMargin: "-38% 0px -38% 0px" });
    revealTargets(document);
    observeStoryTargets(document);
    new MutationObserver((records) => records.forEach((record) => record.addedNodes.forEach((node) => {
      if (node.nodeType === 1) {
        const targetRoot = node.matches?.(".community-question,.card,.social-post,.session-row,.box,.rep") ? node.parentElement || node : node;
        revealTargets(targetRoot);
        observeStoryTargets(targetRoot);
      }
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

  // A selected bearing draws one direct route from the Meridian mark.
  const journeyVisual = landing?.querySelector(".public-journey-visual");
  if (journeyVisual) {
    const nodes = Array.from(journeyVisual.querySelectorAll(".signal-node"));
    let pinnedBearing = null;
    function showBearing(node) {
      nodes.forEach((item) => {
        const active = item === node;
        item.classList.toggle("is-active", active);
        item.setAttribute("aria-pressed", String(active && item === pinnedBearing));
      });
      journeyVisual.classList.toggle("has-bearing", Boolean(node));
      if (!node) return;
      const frame = journeyVisual.getBoundingClientRect();
      const marker = node.querySelector("i").getBoundingClientRect();
      const dx = marker.left + marker.width / 2 - frame.left - frame.width / 2;
      const dy = marker.top + marker.height / 2 - frame.top - frame.height * 0.44;
      journeyVisual.style.setProperty("--bearing-length", `${Math.hypot(dx, dy)}px`);
      journeyVisual.style.setProperty("--bearing-angle", `${Math.atan2(dy, dx)}rad`);
    }
    journeyVisual.addEventListener("pointerover", (event) => {
      const node = event.target.closest(".signal-node");
      if (node && journeyVisual.contains(node)) showBearing(node);
    });
    journeyVisual.addEventListener("click", (event) => {
      const node = event.target.closest(".signal-node");
      if (node && journeyVisual.contains(node)) pinnedBearing = pinnedBearing === node ? null : node;
      else pinnedBearing = null;
      showBearing(pinnedBearing || node || null);
    });
    journeyVisual.addEventListener("focusin", (event) => {
      const node = event.target.closest(".signal-node");
      if (node && journeyVisual.contains(node)) showBearing(node);
    });
    journeyVisual.addEventListener("pointerleave", () => showBearing(pinnedBearing));
    journeyVisual.addEventListener("focusout", (event) => {
      if (!journeyVisual.contains(event.relatedTarget)) showBearing(pinnedBearing);
    });
  }

  // Pointer-led, low-contrast card lighting; no movement or continuous animation.
  const spotlightSelector = ".card,.social-post,.session-row,.meridian-match-card,.featured-mentor-spotlight,.social-side-card";
  const finePointer = window.matchMedia && window.matchMedia("(hover:hover) and (pointer:fine)").matches;
  if (finePointer) {
    document.addEventListener("pointermove", (event) => {
      const surface = event.target.closest?.(spotlightSelector);
      if (!surface) return;
      surface.classList.add("meridian-spotlight-surface");
      const rect = surface.getBoundingClientRect();
      surface.style.setProperty("--spot-x", `${((event.clientX - rect.left) / rect.width) * 100}%`);
      surface.style.setProperty("--spot-y", `${((event.clientY - rect.top) / rect.height) * 100}%`);
    }, { passive: true });
  }
  document.addEventListener("focusin", (event) => {
    const surface = event.target.closest?.(spotlightSelector);
    if (surface) surface.classList.add("meridian-spotlight-surface");
  });

  // Buttermax-inspired liquid displacement on the visual layer beneath the
  // pointer. The filter only animates while the pointer is moving, so it adds
  // no permanent GPU work and leaves navigation and card text crisp.
  const fluidDisplacement = document.getElementById("meridianFluidDisplacement");
  const fluidNoise = document.getElementById("meridianFluidNoise");
  if (!reduce && finePointer && fluidDisplacement && fluidNoise) {
    let fluidSurface = null;
    let fluidFrame = 0;
    let lastPointerX = null;
    let lastPointerY = null;
    let fluidSpeed = 0;
    let fluidSpeedTarget = 0;

    function findFluidSurface(target) {
      const visual = target.closest?.(".signal-visual,.public-story-stage,.mentor-orbit-stage canvas,.meridian-paper,.social-post img,.card .av img,.profile-page .av img");
      if (visual) return visual;
      const hero = target.closest?.(".meridian-signal-hero");
      return hero?.querySelector(".signal-canvas") || null;
    }

    function animateFluid() {
      fluidFrame = 0;
      fluidSpeed += (fluidSpeedTarget - fluidSpeed) * 0.24;
      fluidSpeedTarget *= 0.78;
      const scale = Math.min(34, fluidSpeed * 1.35);
      fluidDisplacement.setAttribute("scale", scale.toFixed(1));
      const frequency = 0.006 + Math.min(fluidSpeed, 28) * 0.00022;
      fluidNoise.setAttribute("baseFrequency", `${frequency.toFixed(4)} ${(frequency * 1.65).toFixed(4)}`);

      if (fluidSpeed > 0.35 || fluidSpeedTarget > 0.35) {
        fluidFrame = requestAnimationFrame(animateFluid);
      } else {
        fluidDisplacement.setAttribute("scale", "0");
        if (fluidSurface) fluidSurface.classList.remove("meridian-fluid-active");
        fluidSurface = null;
        lastPointerX = lastPointerY = null;
      }
    }

    function queueFluidFrame() {
      if (!fluidFrame) fluidFrame = requestAnimationFrame(animateFluid);
    }

    document.addEventListener("pointermove", (event) => {
      const nextSurface = findFluidSurface(event.target);
      if (!nextSurface) {
        fluidSpeedTarget = 0;
        queueFluidFrame();
        return;
      }
      if (fluidSurface !== nextSurface) {
        if (fluidSurface) fluidSurface.classList.remove("meridian-fluid-active");
        fluidSurface = nextSurface;
        fluidSurface.classList.add("meridian-fluid-active");
        lastPointerX = lastPointerY = null;
      }
      if (lastPointerX !== null && lastPointerY !== null) {
        const distance = Math.hypot(event.clientX - lastPointerX, event.clientY - lastPointerY);
        if (distance > 0) fluidSpeedTarget = Math.min(28, Math.max(fluidSpeedTarget, distance));
      }
      const hasPreviousPoint = lastPointerX !== null && lastPointerY !== null;
      lastPointerX = event.clientX;
      lastPointerY = event.clientY;
      if (hasPreviousPoint && fluidSpeedTarget > 0) queueFluidFrame();
    }, { passive: true });

    ["pointerup", "pointercancel"].forEach((eventName) => document.addEventListener(eventName, () => {
      fluidSpeedTarget = 0;
      queueFluidFrame();
    }, { passive: true }));
    document.addEventListener("pointerout", (event) => {
      if (event.relatedTarget === null) {
        fluidSpeedTarget = 0;
        queueFluidFrame();
      }
    }, { passive: true });
  }
})();
