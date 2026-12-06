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

  // Pointer-driven liquid reveal: a dark film over the journey graphic is
  // cleared into a soft, fading trail. Touch input works on the visual area.
  const journeyVisual = landing?.querySelector(".public-journey-visual");
  const fluidMask = journeyVisual?.querySelector(".signal-fluid-mask");
  const fluidGlow = journeyVisual?.querySelector(".signal-fluid-glow");
  if (!reduce && journeyVisual && fluidMask && fluidGlow) {
    const maskContext = fluidMask.getContext("2d", { alpha: true });
    const glowContext = fluidGlow.getContext("2d", { alpha: true });
    const brushTrail = [];
    const trailLifetime = 1150;
    let fluidFrame = 0;
    let lastBrushPoint = null;
    let touchRevealing = false;
    let fluidWidth = 0;
    let fluidHeight = 0;
    let pixelRatio = 1;

    function paintVeil() {
      if (!maskContext) return;
      maskContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      maskContext.globalCompositeOperation = "source-over";
      maskContext.globalAlpha = 1;
      maskContext.clearRect(0, 0, fluidWidth, fluidHeight);
      maskContext.fillStyle = "rgba(8,8,9,.78)";
      maskContext.fillRect(0, 0, fluidWidth, fluidHeight);
      if (glowContext) glowContext.clearRect(0, 0, fluidGlow.width, fluidGlow.height);
    }

    function resizeFluidCanvases() {
      const rect = journeyVisual.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      fluidWidth = rect.width;
      fluidHeight = rect.height;
      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.35);
      [fluidMask, fluidGlow].forEach((canvas) => {
        canvas.width = Math.round(fluidWidth * pixelRatio);
        canvas.height = Math.round(fluidHeight * pixelRatio);
        canvas.style.width = `${fluidWidth}px`;
        canvas.style.height = `${fluidHeight}px`;
      });
      if (glowContext) glowContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      brushTrail.length = 0;
      lastBrushPoint = null;
      paintVeil();
    }

    function renderFluidTrail(now) {
      fluidFrame = 0;
      if (!fluidWidth || !fluidHeight || !maskContext || !glowContext) return;
      for (let i = brushTrail.length - 1; i >= 0; i--) {
        if (now - brushTrail[i].time > trailLifetime) brushTrail.splice(i, 1);
      }
      if (!brushTrail.length) { paintVeil(); return; }

      maskContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      maskContext.globalCompositeOperation = "source-over";
      maskContext.globalAlpha = 1;
      maskContext.fillStyle = "rgba(8,8,9,.78)";
      maskContext.fillRect(0, 0, fluidWidth, fluidHeight);
      maskContext.globalCompositeOperation = "destination-out";
      glowContext.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      glowContext.clearRect(0, 0, fluidWidth, fluidHeight);
      glowContext.globalCompositeOperation = "lighter";

      brushTrail.forEach((point) => {
        const life = Math.max(0, 1 - (now - point.time) / trailLifetime);
        const pulse = 1 + Math.sin((now - point.time) * 0.012 + point.seed) * 0.08;
        const radius = point.radius * pulse;
        const reveal = maskContext.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius * 1.9);
        reveal.addColorStop(0, `rgba(0,0,0,${life * 0.96})`);
        reveal.addColorStop(0.45, `rgba(0,0,0,${life * 0.82})`);
        reveal.addColorStop(0.78, `rgba(0,0,0,${life * 0.3})`);
        reveal.addColorStop(1, "rgba(0,0,0,0)");
        maskContext.fillStyle = reveal;
        maskContext.beginPath();
        maskContext.arc(point.x, point.y, radius * 1.9, 0, Math.PI * 2);
        maskContext.fill();

        const glow = glowContext.createRadialGradient(point.x, point.y, 0, point.x, point.y, radius * 1.35);
        glow.addColorStop(0, `rgba(255,196,0,${life * 0.14})`);
        glow.addColorStop(0.48, `rgba(255,196,0,${life * 0.08})`);
        glow.addColorStop(1, "rgba(255,196,0,0)");
        glowContext.fillStyle = glow;
        glowContext.beginPath();
        glowContext.arc(point.x, point.y, radius * 1.35, 0, Math.PI * 2);
        glowContext.fill();
      });
      maskContext.globalCompositeOperation = "source-over";
      glowContext.globalCompositeOperation = "source-over";
      fluidFrame = requestAnimationFrame(renderFluidTrail);
    }

    function addBrushPoint(event) {
      if (event.pointerType === "touch" && !touchRevealing) return;
      if (event.pointerType !== "touch" && event.pointerType !== "pen" && event.pointerType !== "mouse") return;
      const rect = journeyVisual.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      if (x < 0 || y < 0 || x > rect.width || y > rect.height) return;
      const dx = lastBrushPoint ? x - lastBrushPoint.x : 0;
      const dy = lastBrushPoint ? y - lastBrushPoint.y : 0;
      const distance = Math.hypot(dx, dy);
      const count = Math.max(1, Math.min(10, Math.ceil(distance / 9)));
      for (let i = 1; i <= count; i++) {
        const ratio = i / count;
        const speed = Math.min(24, distance / count);
        brushTrail.push({
          x: lastBrushPoint ? lastBrushPoint.x + dx * ratio : x,
          y: lastBrushPoint ? lastBrushPoint.y + dy * ratio : y,
          time: performance.now(),
          radius: 25 + speed * 0.55,
          seed: Math.random() * 6.28
        });
      }
      if (brushTrail.length > 160) brushTrail.splice(0, brushTrail.length - 160);
      lastBrushPoint = { x, y };
      if (!fluidFrame) fluidFrame = requestAnimationFrame(renderFluidTrail);
    }

    journeyVisual.addEventListener("pointerdown", (event) => {
      touchRevealing = event.pointerType === "touch";
      lastBrushPoint = null;
      addBrushPoint(event);
    });
    journeyVisual.addEventListener("pointermove", addBrushPoint);
    ["pointerup", "pointercancel", "pointerleave"].forEach((name) => journeyVisual.addEventListener(name, () => {
      touchRevealing = false;
      lastBrushPoint = null;
    }));
    if ("ResizeObserver" in window) new ResizeObserver(resizeFluidCanvases).observe(journeyVisual);
    else window.addEventListener("resize", resizeFluidCanvases, { passive: true });
    requestAnimationFrame(resizeFluidCanvases);
  }
})();
